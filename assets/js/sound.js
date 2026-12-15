// SOUND: everything the wingbeat model needs. Same steps as ml/audio/export.py.

// Open a recording, change it to 8,000 measurements per second and mix all channels into one
async function openRecording(file) {
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const audio = await context.decodeAudioData(await file.arrayBuffer());
  const length = Math.min(audio.length, SAMPLE_RATE * MAX_SECONDS);
  const wave = new Float32Array(length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const channel = audio.getChannelData(c);
    for (let i = 0; i < length; i++) {
      wave[i] += channel[i] / audio.numberOfChannels;
    }
  }
  return { wave: wave, seconds: audio.duration };
}

// A recording shorter than 2 seconds is played forwards and backwards until it fills the window
function mirrorToLength(wave, length) {
  const longer = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const place = i % (2 * wave.length);
    if (place < wave.length) {
      longer[i] = wave[place];
    } else {
      longer[i] = wave[2 * wave.length - 1 - place];
    }
  }
  return longer;
}

// Cut the sound into 2-second windows, one starting every second, and bring each to the same loudness
function cutWindows(wave) {
  if (wave.length < WINDOW_LENGTH) {
    wave = mirrorToLength(wave, WINDOW_LENGTH);
  }
  const count = Math.floor((wave.length - WINDOW_LENGTH) / (WINDOW_LENGTH / 2)) + 1;
  const numbers = new Float32Array(count * WINDOW_LENGTH);
  for (let w = 0; w < count; w++) {
    const start = w * WINDOW_LENGTH / 2;
    // the average and the spread of this window
    let sum = 0;
    for (let i = 0; i < WINDOW_LENGTH; i++) {
      sum += wave[start + i];
    }
    const mean = sum / WINDOW_LENGTH;
    let squares = 0;
    for (let i = 0; i < WINDOW_LENGTH; i++) {
      squares += (wave[start + i] - mean) ** 2;
    }
    const spread = Math.sqrt(squares / WINDOW_LENGTH) + 1e-6;
    for (let i = 0; i < WINDOW_LENGTH; i++) {
      numbers[w * WINDOW_LENGTH + i] = (wave[start + i] - mean) / spread;
    }
  }
  return { numbers: numbers, count: count };
}

// Average a list of window answers, number by number
function averageOf(windows, howMany) {
  const average = [];
  for (let i = 0; i < howMany; i++) {
    let total = 0;
    for (const chances of windows) {
      total += chances[i];
    }
    average.push(total / windows.length);
  }
  return average;
}

// Score every window, then summarise. Each window gives 4 chances: Aedes, Anopheles, Culex, no mosquito.
async function listen(model, wave) {
  const cut = cutWindows(wave);
  const output = await runModel(model, cut.numbers, [cut.count, WINDOW_LENGTH]);
  const windows = [];
  const withMosquito = [];
  for (let w = 0; w < cut.count; w++) {
    const scores = Array.from(output.data.slice(4 * w, 4 * w + 4));
    const chances = softmax(scores);
    windows.push(chances);
    if (indexOfMax(chances) < 3) {
      withMosquito.push(chances); // a genus beat "no mosquito"
    }
  }
  const result = {
    windows: windows,
    mosquitoWindows: withMosquito.length,
    average: averageOf(windows, 4),
    genus: null,
    confidence: 0,
  };
  if (withMosquito.length > 0) {
    const genusAverage = averageOf(withMosquito, 3); // only the windows where a mosquito was heard decide the genus
    const best = indexOfMax(genusAverage);
    result.genus = GENUS_NAMES[best];
    result.confidence = genusAverage[best] / (genusAverage[0] + genusAverage[1] + genusAverage[2]);
  }
  return result;
}
