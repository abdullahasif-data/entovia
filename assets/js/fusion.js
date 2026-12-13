// FUSION: one answer from a photo and a recording of the same mosquito. Same rule as ml/fusion/fuse.py.

// The rule: log(photo) + weight x log(sound). The weight shrinks when no mosquito was heard.
function combinePhotoAndSound(photoChances, soundAverage) {
  const genusTotal = soundAverage[0] + soundAverage[1] + soundAverage[2];
  const soundLogs = [0, 1, 2].map(i => Math.log(soundAverage[i] / genusTotal + 1e-9));
  const soundChances = softmax(soundLogs, AUDIO_TEMPERATURE);
  const weight = AUDIO_WEIGHT * (1 - soundAverage[3]);
  const scores = [0, 1, 2].map(i => Math.log(photoChances[i] + 1e-9) + weight * Math.log(soundChances[i] + 1e-9));
  return { genus: GENUS_NAMES[indexOfMax(scores)], chances: softmax(scores), soundChances };
}

// The files in use now: photo, sound, and `pair` when they are one of our test pairs
let fusionFiles = {};
let fusionRun = 0;

// Call it with a new photo, a new sound, or a whole test pair:
// runFusion({ photo }), runFusion({ sound }) or runFusion({ photo, sound, pair })
async function runFusion(newFiles) {
  const thisRun = ++fusionRun;
  // The visitor's photo is added to the visitor's sound (or the other way round), but never mixed with a test pair
  fusionFiles = newFiles.pair || fusionFiles.pair ? newFiles : { ...fusionFiles, ...newFiles };
  const { photo, sound, pair } = fusionFiles;
  showFusionFiles(photo, sound);
  try {
    const photoAnswer = photo ? await nameGenus(await getModel("classifier"), await openPhoto(photo)) : null;
    const soundAnswer = sound ? await listen(await getModel("audio"), (await openRecording(sound)).wave) : null;
    if (thisRun === fusionRun) showFusionResult(photoAnswer, soundAnswer, pair);
  } catch (error) {
    if (thisRun !== fusionRun) return;
    fusionFiles = {};
    showError("fusionOut", "Could not read this file, please choose the photo and the sound again: " + error.message);
  }
}

// A test pair is a photo and a recording from samples.json, see FUSION_PAIRS in settings.js
function makeFusionPairs() {
  return FUSION_PAIRS.map(pair => {
    const photo = samples.photo[pair.photo];
    const sound = samples.audio[pair.sound];
    return {
      file: photo.file,
      soundFile: sound.file,
      truth: shortLabel(photo.truth),
      set: pair.note,
      credit: `Photo: ${photo.credit}. Sound: ${sound.credit}`,
    };
  });
}

async function runFusionPair(photo, pair) {
  const response = await fetch("samples/" + pair.soundFile + SAMPLE_VERSION);
  runFusion({ photo, sound: await response.blob(), pair });
}
