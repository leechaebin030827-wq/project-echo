import { WEBCAM_VIDEO_CONSTRAINTS } from './webcamConstraints.js';
import { captureOrientedWebcam, observeWebcamPreview } from './webcamOrientation.js';

export class WebcamCapture {
  constructor(video) {
    this.video = video;
    this.stream = null;
    this.generation = 0;
  }

  async start() {
    this.stop();
    const token = this.generation;
    const stream = await navigator.mediaDevices.getUserMedia({
      video: WEBCAM_VIDEO_CONSTRAINTS,
      audio: false,
    });
    if (token !== this.generation) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    this.stream = stream;
    this.video.srcObject = stream;
    await this.video.play();
    this.stopPreviewObserver = observeWebcamPreview(this.video);
  }

  capture() {
    if (!this.stream || this.video.readyState < 2) {
      throw new Error('카메라가 준비될 때까지 잠시 기다려 주세요.');
    }
    return captureOrientedWebcam(this.video);
  }

  stop() {
    this.stopPreviewObserver?.();
    this.stopPreviewObserver = null;
    this.generation += 1;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.video.pause();
    this.video.srcObject = null;
  }
}
