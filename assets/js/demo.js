// DEMO: connects the page (demo.html) to the models. Start reading here.
//
// Every tab works in two steps:
//   1. choose  a test sample, your own file, the camera or the microphone -> the file is shown, nothing is analyzed yet
//   2. Analyze the button runs the models on the chosen file and shows the result
//
// The path of one photo: choosePhoto -> (click Analyze) -> analyzePhoto -> findBoxes -> nameGenus -> showPhotoResult
//
// Other files: settings.js (labels, limits), models.js (download), image.js and sound.js (the model steps),
// fusion.js (photo and sound together), results.js (what is shown), camera.js (taking a photo),
// microphone.js (recording a sound).

let samples = null; // the list in samples/samples.json

// What the visitor has chosen in each tab. `sample` is the entry from samples.json, or null for the visitor's own file.
const chosen = {
  photo: { file: null, sample: null },
  sites: { file: null, sample: null },
  sound: { file: null, sample: null },
  fusion: { photo: null, sound: null, pair: null },
};

// Each choice gets a number. If the visitor chooses something else while a model is still busy,
// the older answer is thrown away instead of being shown.
const choiceNumber = { photo: 0, sites: 0, sound: 0, fusion: 0 };

// ---------- 1. choose a file (nothing is analyzed yet) ----------

// Photo tab and breeding-site tab: show the photo without boxes, then wait for Analyze
async function choosePhotoFor(tab, canvasId, outputId, buttonId, file, sample) {
  choiceNumber[tab] += 1;
  chosen[tab] = { file: file, sample: sample };
  byId(buttonId).disabled = false;
  try {
    const photo = await openPhoto(file);
    drawBoxes(byId(canvasId), photo, []);
    showMessage(outputId, "Photo chosen. Click Analyze.");
  } catch (error) {
    byId(buttonId).disabled = true;
    showError(outputId, "Could not open this photo: " + error.message);
  }
}

function choosePhoto(file, sample = null) {
  choosePhotoFor("photo", "photoCanvas", "photoOut", "photoAnalyze", file, sample);
}

function chooseSite(file, sample = null) {
  choosePhotoFor("sites", "siteCanvas", "siteOut", "siteAnalyze", file, sample);
}

// Sound tab: put the recording in the player, then wait for Analyze
function chooseSound(file, sample = null) {
  choiceNumber.sound += 1;
  chosen.sound = { file: file, sample: sample };
  byId("player").src = URL.createObjectURL(file);
  byId("soundAnalyze").disabled = false;
  showMessage("soundOut", "Recording chosen. Click Analyze.");
}

// Fusion tab: the visitor's photo is added to the visitor's sound (or the other way round),
// but never mixed with half of a test pair
function chooseFusionPhoto(file) {
  if (chosen.fusion.pair) {
    chosen.fusion = { photo: null, sound: null, pair: null };
  }
  chosen.fusion.photo = file;
  updateFusionChoice();
}

function chooseFusionSound(file) {
  if (chosen.fusion.pair) {
    chosen.fusion = { photo: null, sound: null, pair: null };
  }
  chosen.fusion.sound = file;
  updateFusionChoice();
}

function chooseFusionPair(photo, sound, pair) {
  chosen.fusion = { photo: photo, sound: sound, pair: pair };
  updateFusionChoice();
}

function updateFusionChoice() {
  choiceNumber.fusion += 1;
  const fusion = chosen.fusion;
  showFusionChoice(fusion.photo, fusion.sound);
  byId("fusionAnalyze").disabled = !(fusion.photo && fusion.sound); // both are needed
}

// ---------- 2. Analyze: run the models on the chosen file ----------

// The grey "Working…" cover over the photo
function showBusy(busyId, text) {
  byId(busyId).hidden = false;
  byId(busyId).textContent = text;
}

async function analyzePhoto() {
  const myNumber = choiceNumber.photo;
  const file = chosen.photo.file;
  const sample = chosen.photo.sample;
  if (isReady("detector") && isReady("classifier")) {
    showBusy("photoBusy", "Finding mosquitoes…");
  } else {
    showBusy("photoBusy", "Loading models (34 MB, once)…");
  }
  try {
    const detector = await getModel("detector");
    const classifier = await getModel("classifier");
    showBusy("photoBusy", "Finding mosquitoes…");
    const photo = await openPhoto(file);
    const start = performance.now();

    // find every mosquito, then name the genus of each one, then of the whole photo
    const mosquitoes = await findBoxes(detector, photo, DETECTOR_SIZE, MOSQUITO_BOX_LIMIT);
    for (const mosquito of mosquitoes) {
      const answer = await nameGenus(classifier, photo, squareAround(photo, mosquito.box));
      mosquito.genus = answer.genus;
      mosquito.confidence = answer.confidence;
      mosquito.chances = answer.chances;
    }
    const whole = await nameGenus(classifier, photo);

    if (myNumber === choiceNumber.photo) {
      showPhotoResult(photo, mosquitoes, whole, performance.now() - start, sample);
    }
  } catch (error) {
    showError("photoOut", error.message);
  }
  byId("photoBusy").hidden = true;
}

async function analyzeSites() {
  const myNumber = choiceNumber.sites;
  const file = chosen.sites.file;
  const sample = chosen.sites.sample;
  if (isReady("breeding")) {
    showBusy("siteBusy", "Looking for breeding sites…");
  } else {
    showBusy("siteBusy", "Loading model (13 MB, once)…");
  }
  try {
    const detector = await getModel("breeding");
    showBusy("siteBusy", "Looking for breeding sites…");
    const photo = await openPhoto(file);
    const start = performance.now();
    const sites = await findBoxes(detector, photo, SITE_SIZE, SITE_BOX_LIMIT);
    if (myNumber === choiceNumber.sites) {
      showSiteResult(photo, sites, performance.now() - start, sample);
    }
  } catch (error) {
    showError("siteOut", error.message);
  }
  byId("siteBusy").hidden = true;
}

async function analyzeSound() {
  const myNumber = choiceNumber.sound;
  const file = chosen.sound.file;
  const sample = chosen.sound.sample;
  if (isReady("audio")) {
    showMessage("soundOut", "Listening…");
  } else {
    showMessage("soundOut", "Loading model (5 MB, once)…");
  }
  try {
    const model = await getModel("audio");
    const recording = await openRecording(file);
    const start = performance.now();
    const heard = await listen(model, recording.wave);
    if (myNumber === choiceNumber.sound) {
      showSoundResult(heard, recording.seconds, performance.now() - start, sample);
    }
  } catch (error) {
    showError("soundOut", "Could not read this recording: " + error.message);
  }
}

async function analyzeFusion() {
  const myNumber = choiceNumber.fusion;
  const fusion = chosen.fusion;
  showMessage("fusionOut", "Working…");
  try {
    const answers = await runFusion(fusion.photo, fusion.sound);
    if (myNumber === choiceNumber.fusion) {
      showFusionResult(answers.photoAnswer, answers.soundAnswer, fusion.pair);
    }
  } catch (error) {
    showError("fusionOut", "Could not read this file, please choose the photo and the sound again: " + error.message);
  }
}

// ---------- 3. sample buttons ----------

// Remove the green border from all sample buttons in a list
function unselectSamples(listId) {
  for (const button of byId(listId).children) {
    button.setAttribute("aria-pressed", "false");
  }
}

// On phones the Analyze button is below the samples, so scroll down to it
function scrollToBench(listId) {
  if (window.innerWidth <= 820) {
    byId(listId).closest(".grid").querySelector(".bench").scrollIntoView({ behavior: "smooth" });
  }
}

// Download one file from the samples folder
async function fetchSample(fileName) {
  const response = await fetch("samples/" + fileName + SAMPLE_VERSION);
  return await response.blob();
}

// The short text on a sample photo: "Aedes (Aedes japonicus)" -> "Aedes", "7 by hand count" -> "7 mosquitoes"
function shortLabel(truth) {
  if (truth.endsWith(" by hand count")) {
    return plural(parseInt(truth), "mosquito", "mosquitoes");
  }
  return truth.replace(/ \(.*\)$/, ""); // remove the part in brackets
}

// The inside of a photo button: the small photo and its label
function photoButton(sample) {
  return '<img src="samples/' + sample.file + SAMPLE_VERSION + '" alt="' + escapeHtml(sample.truth) + '" loading="lazy">' +
    "<span>" + escapeHtml(shortLabel(sample.truth)) + "</span>";
}

// The inside of a recording button: its label and where it comes from
function soundButton(sample) {
  return "<span><b>" + escapeHtml(sample.truth) + "</b><em>" + escapeHtml(sample.set) + "</em></span>";
}

// One button per sample. className is "thumb" (photos) or "clip" (recordings).
// makeInside returns the HTML inside the button; whenClicked(sample) is run on a click.
function addSampleButtons(listId, items, className, makeInside, whenClicked) {
  const list = byId(listId);
  for (const sample of items) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.title = sample.truth + ". " + sample.credit;
    button.innerHTML = makeInside(sample);
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", async function () {
      unselectSamples(listId);
      button.setAttribute("aria-pressed", "true");
      await whenClicked(sample);
      scrollToBench(listId);
    });
    list.appendChild(button);
  }
}

async function clickPhotoSample(sample) {
  choosePhoto(await fetchSample(sample.file), sample);
}

async function clickSiteSample(sample) {
  chooseSite(await fetchSample(sample.file), sample);
}

async function clickSoundSample(sample) {
  chooseSound(await fetchSample(sample.file), sample);
}

async function clickFusionPair(pair) {
  const photo = await fetchSample(pair.file);
  const sound = await fetchSample(pair.soundFile);
  chooseFusionPair(photo, sound, pair);
}

// ---------- 4. the visitor's own files: choose, drop, take a photo or record a sound ----------

// whenChosen(file) is run with the visitor's file
function setUpUpload(dropId, inputId, listId, whenChosen) {
  const drop = byId(dropId);
  const input = byId(inputId);
  if (!drop || !input) {
    return; // the upload box was removed from the page
  }

  function useFile(file) {
    if (!file) {
      return;
    }
    unselectSamples(listId);
    whenChosen(file);
    scrollToBench(listId);
  }

  input.addEventListener("change", function () {
    useFile(input.files[0]);
    input.value = ""; // so the same file can be chosen twice
  });
  drop.addEventListener("dragover", function (event) {
    event.preventDefault(); // without this the browser opens the file instead
    drop.classList.add("over");
  });
  drop.addEventListener("dragleave", function () {
    drop.classList.remove("over");
  });
  drop.addEventListener("drop", function (event) {
    event.preventDefault();
    drop.classList.remove("over");
    useFile(event.dataTransfer.files[0]);
  });
}

// open is openCamera or openMicrophone; whenChosen(file) gets the new photo or recording
function setUpLiveButton(buttonId, open, listId, whenChosen) {
  onClick(buttonId, function () {
    open(function (file) {
      unselectSamples(listId);
      whenChosen(file);
      scrollToBench(listId);
    });
  });
}

// ---------- 5. tabs ----------

function showTab() {
  let name = location.hash.slice(1); // demo.html#sites -> "sites"
  if (!["photo", "sites", "sound", "fusion"].includes(name)) {
    name = "photo";
  }
  for (const panel of document.querySelectorAll("[data-panel]")) {
    panel.hidden = panel.dataset.panel !== name;
  }
  for (const link of document.querySelectorAll("nav.tabs a")) {
    if (link.dataset.tab === name) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  }
}

// ---------- 6. start ----------

async function startDemo() {
  if (!window.ort) {
    throw new Error("the AI engine did not load. Check the internet connection and reload.");
  }
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { "ort-wasm-simd.wasm": new URL("vendor/ort/ort-wasm-simd.wasm", document.baseURI).href };
  showStatus("Downloading models…", 0);

  const response = await fetch("samples/samples.json" + SAMPLE_VERSION);
  samples = await response.json();
  addSampleButtons("photoThumbs", samples.photo, "thumb", photoButton, clickPhotoSample);
  addSampleButtons("siteThumbs", samples.breeding, "thumb", photoButton, clickSiteSample);
  addSampleButtons("clipList", samples.audio, "clip", soundButton, clickSoundSample);
  addSampleButtons("pairList", makeFusionPairs(), "clip", soundButton, clickFusionPair);

  setUpUpload("photoDrop", "photoFile", "photoThumbs", choosePhoto);
  setUpUpload("siteDrop", "siteFile", "siteThumbs", chooseSite);
  setUpUpload("soundDrop", "soundFile", "clipList", chooseSound);
  setUpUpload("fusionPhotoDrop", "fusionPhotoFile", "pairList", chooseFusionPhoto);
  setUpUpload("fusionSoundDrop", "fusionSoundFile", "pairList", chooseFusionSound);
  setUpCamera();
  setUpMicrophone();
  setUpLiveButton("photoCamera", openCamera, "photoThumbs", choosePhoto);
  setUpLiveButton("siteCamera", openCamera, "siteThumbs", chooseSite);
  setUpLiveButton("soundMicrophone", openMicrophone, "clipList", chooseSound);
  setUpLiveButton("fusionCamera", openCamera, "pairList", chooseFusionPhoto);
  setUpLiveButton("fusionMicrophone", openMicrophone, "pairList", chooseFusionSound);

  onClick("photoAnalyze", analyzePhoto);
  onClick("siteAnalyze", analyzeSites);
  onClick("soundAnalyze", analyzeSound);
  onClick("fusionAnalyze", analyzeFusion);

  showTab();
  window.addEventListener("hashchange", showTab);

  // Load the models one after another in the background, so Analyze answers at once
  for (const name of ["detector", "classifier", "breeding", "audio"]) {
    await getModel(name);
  }
}

startDemo().catch(function (error) {
  if (byId("status").classList.contains("err")) {
    return; // models.js has already explained the problem
  }
  showStatus("Start-up failed: " + error.message, null, "err");
});
