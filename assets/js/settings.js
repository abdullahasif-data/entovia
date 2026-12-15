// SETTINGS: every label, limit and colour the demo uses. Change a value here and the whole demo follows.

// Names, in the same order as the numbers the models return
const GENUS_NAMES = ["Aedes", "Anopheles", "Culex"];
const SITE_NAMES = ["tire", "bottle", "pot", "drain", "coconut", "water"];
const SITE_COLOURS = ["#7b61ff", "#16a34a", "#f97316", "#0ea5e9", "#a16207", "#2563eb"];

// Limits (all chosen on validation data, never on the test data)
const MOSQUITO_BOX_LIMIT = 0.30; // hide mosquito boxes the detector is less than 30% sure of
const SITE_BOX_LIMIT = 0.30;     // the same for breeding sites
const UNSURE_LIMIT = 0.5;        // below 50% the genus answer becomes "unsure"
const PHOTO_TEMPERATURE = 0.76;  // makes "90% sure" mean right about 90% of the time
const AUDIO_TEMPERATURE = 0.72;
const AUDIO_WEIGHT = 0.25;       // how much the sound counts when photo and sound are combined

// Input sizes the models were trained with
const DETECTOR_SIZE = 960;   // pixels
const SITE_SIZE = 640;       // pixels
const CLASSIFIER_SIZE = 224; // pixels
const SAMPLE_RATE = 8000;    // sound measurements per second
const WINDOW_LENGTH = 16000; // 2 seconds of sound
const MAX_SECONDS = 60;      // longer recordings are cut

// The four model files and their size in MB (for the progress bar)
const MODELS = {
  detector: { file: "models/detector.onnx", mb: 13.0 },
  classifier: { file: "models/classifier.onnx", mb: 20.7 },
  breeding: { file: "models/breeding.onnx", mb: 12.8 },
  audio: { file: "models/audio.onnx", mb: 5.1 },
};

// The test pairs of the Fusion tab: positions in the photo list and the audio list of samples.json (0 = the first one)
const FUSION_PAIRS = [
  { photo: 0, sound: 0, note: "Aedes photo + Aedes sound" },
  { photo: 2, sound: 1, note: "Anopheles photo + Anopheles sound" },
  { photo: 4, sound: 2, note: "Culex photo + Culex sound" },
  { photo: 3, sound: 4, note: "Sound from a phone never used in training" },
  { photo: 5, sound: 3, note: "No mosquito in the recording: the photo decides" },
];

// Raise this number when a file in samples/ changes: browsers keep old copies for 30 days
const SAMPLE_VERSION = "?v=3";

// ---------- small helpers used by every file ----------

// Find an element by its id
function byId(id) {
  return document.getElementById(id);
}

// Run `action` when a button is clicked. If the button was removed from the page, nothing happens and nothing breaks.
function onClick(id, action) {
  const button = byId(id);
  if (button) {
    button.addEventListener("click", action);
  }
}

// Read a colour from the top of site.css, for example cssColour("line")
function cssColour(name) {
  return getComputedStyle(document.documentElement).getPropertyValue("--" + name).trim();
}

// "Aedes" -> the Aedes colour
function genusColour(genus) {
  return cssColour(genus.toLowerCase());
}

// 0.887 -> "89%"
function percent(value) {
  return (100 * value).toFixed(0) + "%";
}

// Make text safe to place inside HTML
function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// Position of the largest number in a list
function indexOfMax(list) {
  let best = 0;
  for (let i = 1; i < list.length; i++) {
    if (list[i] > list[best]) {
      best = i;
    }
  }
  return best;
}

// Add up all numbers in a list
function sumOf(list) {
  let total = 0;
  for (let i = 0; i < list.length; i++) {
    total += list[i];
  }
  return total;
}

// Turn raw model scores into probabilities that add up to 1
function softmax(scores, temperature = 1) {
  const scaled = [];
  for (let i = 0; i < scores.length; i++) {
    scaled.push(scores[i] / temperature);
  }
  const largest = Math.max(...scaled);
  const powers = [];
  for (let i = 0; i < scaled.length; i++) {
    powers.push(Math.exp(scaled[i] - largest)); // minus the largest, so the numbers never get too big
  }
  const total = sumOf(powers);
  const chances = [];
  for (let i = 0; i < powers.length; i++) {
    chances.push(powers[i] / total);
  }
  return chances;
}
