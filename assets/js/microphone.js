// MICROPHONE: record a sound in a pop-up and hand it to the same function that handles uploaded recordings.
// Like the camera, it only works on https:// pages and on localhost, and the browser asks the visitor first.

let micStream = null;         // the live sound while the microphone is open
let micRecorder = null;       // the browser's own recorder
let micContext = null;        // measures the loudness for the moving bar
let micTimer = null;          // updates the seconds and the bar 10 times per second
let afterRecording = null;    // what to do with the recording: chooseSound or chooseFusionSound

function stopMicrophone() {
  clearInterval(micTimer);
  if (micStream) {
    for (const track of micStream.getTracks()) {
      track.stop(); // also turns the microphone light off
    }
  }
  if (micContext) {
    micContext.close();
  }
  micStream = null;
  micContext = null;
  micRecorder = null;
}

async function startMicrophone() {
  byId("micStop").disabled = true;
  byId("micLevel").style.width = "0";
  byId("micMessage").textContent = "Starting the microphone… Allow it if the browser asks.";
  try {
    if (!navigator.mediaDevices) {
      throw new Error("the page must be opened over https or on localhost");
    }
    // Browsers clean up sound for phone calls. That can remove the hum of a mosquito, so all of it is switched off.
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    stopMicrophone();
    micStream = stream;
    if (!byId("microphone").open) {
      stopMicrophone(); // closed while the browser was still asking
      return;
    }
    micRecorder = new MediaRecorder(stream, { audioBitsPerSecond: 128000 });
    micRecorder.start();
    showLevelAndTime(stream);
  } catch (error) {
    const reasons = {
      NotAllowedError: "Microphone blocked. Allow the microphone for this site in the browser settings, or choose a recording instead.",
      NotFoundError: "No microphone found on this device. Choose a recording instead.",
      NotReadableError: "Another app is using the microphone. Close it and try again.",
    };
    byId("micMessage").textContent = reasons[error.name] || "The microphone could not start: " + error.message;
  }
}

// Show the seconds and a bar that moves with the loudness, so the visitor sees that the microphone hears something
function showLevelAndTime(stream) {
  micContext = new AudioContext();
  const meter = micContext.createAnalyser();
  micContext.createMediaStreamSource(stream).connect(meter);
  const wave = new Float32Array(meter.fftSize);
  const start = performance.now();
  micTimer = setInterval(function () {
    meter.getFloatTimeDomainData(wave);
    let loudest = 0;
    for (const value of wave) {
      loudest = Math.max(loudest, Math.abs(value));
    }
    byId("micLevel").style.width = percent(Math.min(1, Math.sqrt(loudest))); // the root makes quiet sounds visible
    const seconds = (performance.now() - start) / 1000;
    byId("micMessage").textContent = "Recording: " + seconds.toFixed(0) + " s. Hold the microphone close to the mosquito, for 5 seconds or more.";
    byId("micStop").disabled = seconds < 2; // the model listens in 2-second pieces
    if (seconds >= MAX_SECONDS) {
      finishRecording();
    }
  }, 100);
}

function openMicrophone(whatToDoNext) {
  afterRecording = whatToDoNext;
  byId("microphone").showModal();
  startMicrophone();
}

// Stop, close the pop-up and hand over the recording (Analyze runs the model)
function finishRecording() {
  const useRecording = afterRecording;
  micRecorder.addEventListener("dataavailable", function (event) {
    useRecording(event.data);
  });
  micRecorder.stop(); // the browser now hands over the whole recording
  byId("microphone").close();
}

function closeMicrophone() {
  byId("microphone").close();
}

function setUpMicrophone() {
  onClick("micStop", finishRecording);
  onClick("micClose", closeMicrophone); // closing without "Stop" throws the recording away
  byId("microphone").addEventListener("close", stopMicrophone); // runs for every way of closing, the Esc key too
}
