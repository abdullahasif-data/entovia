// MODELS: download the four model files once and start them with ONNX Runtime Web.

const startedModels = {};  // model name -> the started model (filled in when it is ready)
const loadingModels = {};  // model name -> a promise, while the model is still downloading
const bytesReceived = {};  // model name -> bytes downloaded so far

// Is this model already downloaded and started?
function isReady(name) {
  return startedModels[name] !== undefined;
}

// The pill at the top right of the page. style is "", "ready" or "err".
function showStatus(text, progress = null, style = "") {
  byId("statusText").textContent = text;
  byId("status").className = "status " + style;
  byId("statusBar").parentElement.hidden = progress === null;
  byId("statusBar").style.width = 100 * (progress || 0) + "%";
}

function showDownloadProgress() {
  let totalMB = 0;
  for (const name in MODELS) {
    totalMB += MODELS[name].mb;
  }
  let doneMB = 0;
  for (const name in bytesReceived) {
    doneMB += bytesReceived[name] / 1e6;
  }
  showStatus("Downloading models " + doneMB.toFixed(1) + " of " + totalMB.toFixed(1) + " MB", Math.min(1, doneMB / totalMB));
}

// Download one model file piece by piece, so the progress bar can move
async function downloadModel(name) {
  const response = await fetch(MODELS[name].file);
  if (!response.ok) {
    throw new Error(MODELS[name].file + " returned " + response.status);
  }
  const reader = response.body.getReader();
  const pieces = [];
  bytesReceived[name] = 0;
  while (true) {
    const piece = await reader.read();
    if (piece.done) {
      break;
    }
    pieces.push(piece.value);
    bytesReceived[name] += piece.value.length;
    showDownloadProgress();
  }
  const whole = await new Blob(pieces).arrayBuffer();
  return new Uint8Array(whole);
}

async function startModel(name) {
  const bytes = await downloadModel(name);
  const model = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  startedModels[name] = model;
  if (Object.keys(startedModels).length === Object.keys(MODELS).length) {
    showStatus("Ready. Running offline in this tab", null, "ready");
  }
  return model;
}

// Get a model by name. The first call downloads it, later calls reuse it.
async function getModel(name) {
  if (isReady(name)) {
    return startedModels[name];
  }
  if (loadingModels[name] === undefined) {
    loadingModels[name] = startModel(name);
  }
  try {
    return await loadingModels[name];
  } catch (error) {
    delete loadingModels[name]; // so the next click tries again
    showStatus("Could not load the models: " + error.message, null, "err");
    throw error;
  }
}

// Give numbers to a model and get its answer back
async function runModel(model, numbers, shape) {
  const input = new ort.Tensor("float32", numbers, shape);
  const feeds = {};
  feeds[model.inputNames[0]] = input;
  const outputs = await model.run(feeds);
  return outputs[model.outputNames[0]];
}
