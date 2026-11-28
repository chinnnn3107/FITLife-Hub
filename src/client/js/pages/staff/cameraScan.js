/**
 * Camera mode of the check-in page (UC 2.20): the computer's camera (for example a laptop webcam) reads
 * member QR codes one after another, for a desk without a USB QR scanner.
 *
 *   const scanner = createCameraScanner({ video, onCode, onStatus });
 *   await scanner.start();   // opens the camera; onCode('FL-00128') is called for every QR code it reads
 *   scanner.stop();          // turns the camera off
 *
 * onStatus(key) gets 'starting', 'hint', 'denied' or 'unavailable' (texts staff.checkin.camera.<key>).
 * The browser cannot read QR codes by itself on Windows, so jsQR does it: pages/staff/checkin.html loads
 * js/vendor/jsQR.js with a <script> tag, which sets window.jsQR.
 * The camera only opens on https or localhost, and the browser asks the Receptionist for permission once.
 */
const READ_EVERY_MS = 200; // about 5 pictures a second is enough and keeps the page fast

export function createCameraScanner({ video, onCode, onStatus }) {
  const canvas = document.createElement('canvas');
  video.muted = true;
  video.playsInline = true;
  let stream = null;
  let timer = null;
  let wanted = false; // false once stop() is called, also while the browser is still asking for permission

  // Takes one picture from the video and looks for a QR code in it.
  function readFrame() {
    if (!stream) {
      return;
    }
    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      const width = video.videoWidth;
      const height = video.videoHeight;
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(video, 0, 0, width, height);
      const picture = context.getImageData(0, 0, width, height);
      const code = window.jsQR(picture.data, width, height, { inversionAttempts: 'dontInvert' });
      if (code && code.data) {
        onCode(code.data);
      }
    }
    timer = setTimeout(readFrame, READ_EVERY_MS);
  }

  function stopTracks(cameraStream) {
    for (const track of cameraStream.getTracks()) {
      track.stop();
    }
  }

  /** Opens the camera. Returns true when it is running. */
  async function start() {
    wanted = true;
    if (stream) {
      return true;
    }
    if (!window.jsQR || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onStatus('unavailable');
      return false;
    }
    onStatus('starting');
    let cameraStream;
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
    } catch (err) {
      if (err && err.name === 'NotAllowedError') {
        onStatus('denied');
      } else {
        onStatus('unavailable');
      }
      return false;
    }
    // stop() was called while the browser was asking for permission.
    if (!wanted || stream) {
      stopTracks(cameraStream);
      return Boolean(stream);
    }
    stream = cameraStream;
    video.srcObject = cameraStream;
    try {
      await video.play();
    } catch (err) {
      // play() is refused when stop() came first; the camera is already off then.
    }
    onStatus('hint');
    readFrame();
    return true;
  }

  function stop() {
    wanted = false;
    clearTimeout(timer);
    timer = null;
    if (stream) {
      stopTracks(stream);
      stream = null;
    }
    video.srcObject = null;
  }

  return { start, stop };
}

/** true when this site may already use the camera, so it can be opened without a permission prompt. */
export async function cameraAlreadyAllowed() {
  try {
    const permission = await navigator.permissions.query({ name: 'camera' });
    return permission.state === 'granted';
  } catch (err) {
    // Some browsers cannot answer for 'camera': the Receptionist turns the camera on with the button.
    return false;
  }
}
