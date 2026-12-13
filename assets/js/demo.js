// DEMO: connects the page (demo.html) to the models. Start reading here.
//
// The path of one photo: a sample, an upload or the camera -> runPhoto -> findBoxes -> nameGenus -> showPhotoResult
//
// Other files: settings.js (labels, limits), models.js (download), image.js and sound.js (the model steps),
// fusion.js (photo and sound together),
// results.js (what is shown), camera.js (taking a photo), microphone.js (recording a sound).

let samples = null; // the list in samples/samples.json

// ---------- 1. run a model on one file ----------
// `sample` is the entry from samples.json, or undefined for the visitor's own file.
// Each run gets a number: if the visitor clicks something else meanwhile, the older answer is thrown away.

let photoRun = 0;
async function runPhoto(file, sample) {
  const thisRun = ++photoRun;
  const busy = byId("photoBusy");
  busy.hidden = false;
  busy.textContent = readyModels.has("detector") && readyModels.has("classifier") ? "Finding mosquitoes…" : "Loading models (34 MB, once)…";
  try {
    const detector = await getModel("detector");
    const classifier = await getModel("classifier");
    busy.textContent = "Finding mosquitoes…";
    const photo = await openPhoto(file);
    const start = performance.now();

    const mosquitoes = await findBoxes(detector, photo, DETECTOR_SIZE, MOSQUITO_BOX_LIMIT);
    for (const mosquito of mosquitoes) {
      Object.assign(mosquito, await nameGenus(classifier, photo, squareAround(photo, mosquito.box)));
    }
    const whole = await nameGenus(classifier, photo);

    if (thisRun !== photoRun) return;
    showPhotoResult(photo, mosquitoes, whole, performance.now() - start, sample);
  } catch (error) {
    showError("photoOut", error.message);
  } finally {
    if (thisRun === photoRun) busy.hidden = true;
  }
}

let siteRun = 0;
async function runSites(file, sample) {
  const thisRun = ++siteRun;
  const busy = byId("siteBusy");
  busy.hidden = false;
  busy.textContent = readyModels.has("breeding") ? "Looking for breeding sites…" : "Loading model (13 MB, once)…";
  try {
    const detector = await getModel("breeding");
    busy.textContent = "Looking for breeding sites…";
    const photo = await openPhoto(file);
    const start = performance.now();
    const sites = await findBoxes(detector, photo, SITE_SIZE, SITE_BOX_LIMIT);
    if (thisRun !== siteRun) return;
    showSiteResult(photo, sites, performance.now() - start, sample);
  } catch (error) {
    showError("siteOut", error.message);
  } finally {
    if (thisRun === siteRun) busy.hidden = true;
  }
}

let soundRun = 0;
async function runSound(file, sample) {
  const thisRun = ++soundRun;
  byId("player").src = URL.createObjectURL(file);
  byId("soundOut").className = "muted";
  byId("soundOut").textContent = readyModels.has("audio") ? "Listening…" : "Loading model (5 MB, once)…";
  try {
    const model = await getModel("audio");
    const { wave, seconds } = await openRecording(file);
    const start = performance.now();
    const heard = await listen(model, wave);
    if (thisRun !== soundRun) return;
    showSoundResult(heard, seconds, performance.now() - start, sample);
  } catch (error) {
    showError("soundOut", "Could not read this recording: " + error.message);
  }
}

// ---------- 2. sample buttons ----------

// Remove the green border from all sample buttons in a list
function unselectSamples(list) {
  for (const button of list.children) button.setAttribute("aria-pressed", "false");
}

// On phones the result is below the samples and buttons, so scroll down to it
function scrollToResult(listId) {
  if (listId === "pairList" && !(fusionFiles.photo && fusionFiles.sound)) return; // the other half is still missing
  if (window.innerWidth <= 820) {
    byId(listId).closest(".grid").querySelector(".bench").scrollIntoView({ behavior: "smooth" });
  }
}

// className is "thumb" (photos) or "clip" (recordings); makeInside returns the HTML inside one button
function addSampleButtons(listId, items, className, makeInside, run) {
  const list = byId(listId);
  for (const sample of items) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.title = `${sample.truth}. ${sample.credit}`;
    button.innerHTML = makeInside(sample);
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", async event => {
      unselectSamples(list);
      button.setAttribute("aria-pressed", "true");
      const response = await fetch("samples/" + sample.file + SAMPLE_VERSION);
      await run(await response.blob(), sample);
      if (event.isTrusted) scrollToResult(listId); // only after a real tap, not when the page opens a sample itself
    });
    list.appendChild(button);
  }
}

// The short text on a sample photo: "Aedes (Aedes japonicus)" -> "Aedes", "7 by hand count" -> "7 mosquitoes"
function shortLabel(truth) {
  if (truth.endsWith(" by hand count")) {
    const number = parseInt(truth);
    return number === 1 ? "1 mosquito" : `${number} mosquitoes`;
  }
  return truth.replace(/ \(.*\)$/, "");
}

function photoButton(sample) {
  return `<img src="samples/${sample.file}${SAMPLE_VERSION}" alt="${escapeHtml(sample.truth)}" loading="lazy">
    <span>${escapeHtml(shortLabel(sample.truth))}</span>`;
}

function soundButton(sample) {
  return `<span><b>${escapeHtml(sample.truth)}</b><em>${escapeHtml(sample.set)}</em></span>`;
}

// ---------- 3. the visitor's own files: choose, drop, take a photo or record a sound ----------

function setUpUpload(dropId, inputId, listId, run) {
  const drop = byId(dropId);
  const input = byId(inputId);
  if (!drop || !input) return; // the upload box was removed from the page
  const useFile = file => {
    if (!file) return;
    unselectSamples(byId(listId));
    run(file);
    scrollToResult(listId);
  };
  input.addEventListener("change", () => {
    useFile(input.files[0]);
    input.value = ""; // so the same file can be chosen twice
  });
  drop.addEventListener("dragover", event => {
    event.preventDefault(); // without this the browser opens the file instead
    drop.classList.add("over");
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", event => {
    event.preventDefault();
    drop.classList.remove("over");
    useFile(event.dataTransfer.files[0]);
  });
}

// `open` is openCamera or openMicrophone; `run` gets the new photo or recording
function setUpLiveButton(buttonId, open, listId, run) {
  onClick(buttonId, () => open(file => {
    unselectSamples(byId(listId));
    run(file);
    scrollToResult(listId);
  }));
}

// ---------- 4. tabs ----------

const openedTabs = new Set();
function showTab() {
  let name = location.hash.slice(1); // demo.html#sites -> "sites"
  if (!["photo", "sites", "sound", "fusion"].includes(name)) name = "photo";
  for (const panel of document.querySelectorAll("[data-panel]")) panel.hidden = panel.dataset.panel !== name;
  for (const link of document.querySelectorAll("nav.tabs a")) {
    if (link.dataset.tab === name) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  // The first time a tab opens, run one sample so it is never empty
  if (openedTabs.has(name)) return;
  openedTabs.add(name);
  const listId = { photo: "photoThumbs", sites: "siteThumbs", sound: "clipList", fusion: "pairList" }[name];
  byId(listId).children[FIRST_SAMPLE[name]].click();
}

// ---------- 5. start ----------

async function startDemo() {
  if (!window.ort) throw new Error("the AI engine did not load. Check the internet connection and reload.");
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { "ort-wasm-simd.wasm": new URL("vendor/ort/ort-wasm-simd.wasm", document.baseURI).href };
  showStatus("Downloading models…", 0);

  samples = await (await fetch("samples/samples.json" + SAMPLE_VERSION)).json();
  addSampleButtons("photoThumbs", samples.photo, "thumb", photoButton, runPhoto);
  addSampleButtons("siteThumbs", samples.breeding, "thumb", photoButton, runSites);
  addSampleButtons("clipList", samples.audio, "clip", soundButton, runSound);
  addSampleButtons("pairList", makeFusionPairs(), "clip", soundButton, runFusionPair);

  setUpUpload("photoDrop", "photoFile", "photoThumbs", runPhoto);
  setUpUpload("siteDrop", "siteFile", "siteThumbs", runSites);
  setUpUpload("soundDrop", "soundFile", "clipList", runSound);
  setUpUpload("fusionPhotoDrop", "fusionPhotoFile", "pairList", photo => runFusion({ photo }));
  setUpUpload("fusionSoundDrop", "fusionSoundFile", "pairList", sound => runFusion({ sound }));
  setUpCamera();
  setUpMicrophone();
  setUpLiveButton("photoCamera", openCamera, "photoThumbs", runPhoto);
  setUpLiveButton("siteCamera", openCamera, "siteThumbs", runSites);
  setUpLiveButton("soundMicrophone", openMicrophone, "clipList", runSound);
  setUpLiveButton("fusionCamera", openCamera, "pairList", photo => runFusion({ photo }));
  setUpLiveButton("fusionMicrophone", openMicrophone, "pairList", sound => runFusion({ sound }));

  showTab();
  window.addEventListener("hashchange", showTab);

  // Load the models one after another in the background, so the other tabs answer at once
  for (const name of ["detector", "classifier", "breeding", "audio"]) await getModel(name);
}

startDemo().catch(error => {
  if (byId("status").classList.contains("err")) return; // models.js has already explained the problem
  showStatus("Start-up failed: " + error.message, null, "err");
});
