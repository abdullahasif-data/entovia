// MODELS: download the four model files once and start them with ONNX Runtime Web.

const modelPromises = {};     // model name -> promise of the started model
const readyModels = new Set(); // names of the models that have started
const bytesReceived = {};     // model name -> bytes downloaded so far

// The pill at the top right of the page. style is "", "ready" or "err".
function showStatus(text, progress = null, style = "") {
  byId("statusText").textContent = text;
  byId("status").className = "status " + style;
  byId("statusBar").parentElement.hidden = progress === null;
  byId("statusBar").style.width = 100 * (progress || 0) + "%";
}

function showDownloadProgress() {
  const total = Object.values(MODELS).reduce((sum, model) => sum + model.mb, 0);
  const done = Object.values(bytesReceived).reduce((sum, bytes) => sum + bytes, 0) / 1e6;
  showStatus(`Downloading models ${done.toFixed(1)} of ${total.toFixed(1)} MB`, Math.min(1, done / total));
}

// Download one model file piece by piece, so the progress bar can move
async function downloadModel(name) {
  const response = await fetch(MODELS[name].file);
  if (!response.ok) throw new Error(MODELS[name].file + " returned " + response.status);
  const reader = response.body.getReader();
  const pieces = [];
  bytesReceived[name] = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    pieces.push(value);
    bytesReceived[name] += value.length;
    showDownloadProgress();
  }
  return new Uint8Array(await new Blob(pieces).arrayBuffer());
}

async function startModel(name) {
  const bytes = await downloadModel(name);
  const model = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  readyModels.add(name);
  if (readyModels.size === Object.keys(MODELS).length) showStatus("Ready. Running offline in this tab", null, "ready");
  return model;
}

// Get a model by name. The first call downloads it, later calls reuse it.
function getModel(name) {
  if (!modelPromises[name]) {
    modelPromises[name] = startModel(name).catch(error => {
      delete modelPromises[name]; // so the next click tries again
      showStatus("Could not load the models: " + error.message, null, "err");
      throw error;
    });
  }
  return modelPromises[name];
}

// Give numbers to a model and get its answer back
async function runModel(model, numbers, shape) {
  const input = new ort.Tensor("float32", numbers, shape);
  const outputs = await model.run({ [model.inputNames[0]]: input });
  return outputs[model.outputNames[0]];
}
