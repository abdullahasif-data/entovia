// CAMERA: open the device camera in a pop-up, take a photo, and hand it to the same function that handles uploads.
// Browsers only allow the camera on https:// pages and on localhost, and they ask the visitor first.

let cameraStream = null;             // the live video while the camera is open
let cameraFacing = "environment";    // "environment" = back camera, "user" = front camera
let afterPhotoTaken = null;          // what to do with the photo: choosePhoto, chooseSite or chooseFusionPhoto

function stopCamera() {
  if (cameraStream) {
    for (const track of cameraStream.getTracks()) {
      track.stop(); // also turns the camera light off
    }
  }
  cameraStream = null;
}

async function startCamera() {
  stopCamera();
  byId("cameraTake").disabled = true;
  byId("cameraMessage").textContent = "Starting the camera… Allow it if the browser asks.";
  try {
    if (!navigator.mediaDevices) {
      throw new Error("the page must be opened over https or on localhost");
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: cameraFacing, width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
    stopCamera(); // a quick double tap on "Switch camera" can start two
    cameraStream = stream;
    if (!byId("camera").open) {
      stopCamera(); // closed while the browser was still asking
      return;
    }
    byId("cameraVideo").srcObject = stream;
    await byId("cameraVideo").play();
    byId("cameraTake").disabled = false;
    byId("cameraMessage").textContent = "Get close, keep the mosquito or the container in focus, then take the photo.";
  } catch (error) {
    const reasons = {
      NotAllowedError: "Camera blocked. Allow the camera for this site in the browser settings, or choose a photo instead.",
      NotFoundError: "No camera found on this device. Choose a photo instead.",
      NotReadableError: "Another app is using the camera. Close it and try again.",
    };
    byId("cameraMessage").textContent = reasons[error.name] || "The camera could not start: " + error.message;
  }
}

function openCamera(whatToDoNext) {
  afterPhotoTaken = whatToDoNext;
  byId("camera").showModal();
  startCamera();
}

// Copy the current video picture, close the camera and hand over the photo (Analyze runs the models)
function takePhoto() {
  const video = byId("cameraVideo");
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext("2d").drawImage(video, 0, 0);
  // PNG keeps every pixel; JPG compression can change what the detector finds
  canvas.toBlob(afterPhotoTaken, "image/png");
  byId("camera").close();
}

function closeCamera() {
  byId("camera").close();
}

// Back camera <-> front camera
function switchCamera() {
  if (cameraFacing === "environment") {
    cameraFacing = "user";
  } else {
    cameraFacing = "environment";
  }
  startCamera();
}

function setUpCamera() {
  onClick("cameraTake", takePhoto);
  onClick("cameraClose", closeCamera);
  onClick("cameraSwitch", switchCamera);
  byId("camera").addEventListener("close", stopCamera); // runs for every way of closing, the Esc key too
}
