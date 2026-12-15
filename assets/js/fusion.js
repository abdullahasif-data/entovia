// FUSION: one answer from a photo and a recording of the same mosquito. Same rule as ml/fusion/fuse.py.

// The rule: log(photo) + weight x log(sound). The weight shrinks when no mosquito was heard.
function combinePhotoAndSound(photoChances, soundAverage) {
  // the sound's chances of the three genera, made to add up to 1, then calibrated
  const genusTotal = soundAverage[0] + soundAverage[1] + soundAverage[2];
  const soundLogs = [];
  for (let i = 0; i < 3; i++) {
    soundLogs.push(Math.log(soundAverage[i] / genusTotal + 1e-9));
  }
  const soundChances = softmax(soundLogs, AUDIO_TEMPERATURE);

  // soundAverage[3] is the chance of "no mosquito"
  const weight = AUDIO_WEIGHT * (1 - soundAverage[3]);
  const scores = [];
  for (let i = 0; i < 3; i++) {
    scores.push(Math.log(photoChances[i] + 1e-9) + weight * Math.log(soundChances[i] + 1e-9));
  }
  return { genus: GENUS_NAMES[indexOfMax(scores)], chances: softmax(scores), soundChances: soundChances };
}

// Run the photo model and the sound model. photo and sound are files.
async function runFusion(photo, sound) {
  const classifier = await getModel("classifier");
  const audioModel = await getModel("audio");
  const photoAnswer = await nameGenus(classifier, await openPhoto(photo));
  const recording = await openRecording(sound);
  const soundAnswer = await listen(audioModel, recording.wave);
  return { photoAnswer: photoAnswer, soundAnswer: soundAnswer };
}

// A test pair is a photo and a recording from samples.json, see FUSION_PAIRS in settings.js
function makeFusionPairs() {
  const pairs = [];
  for (const pair of FUSION_PAIRS) {
    const photo = samples.photo[pair.photo];
    const sound = samples.audio[pair.sound];
    pairs.push({
      file: photo.file,
      soundFile: sound.file,
      truth: shortLabel(photo.truth),
      set: pair.note,
      credit: "Photo: " + photo.credit + ". Sound: " + sound.credit,
    });
  }
  return pairs;
}
