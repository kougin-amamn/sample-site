/* 顔検出を画面とは別のスレッドで動かす。描画と取り合いにならない。
   MediaPipe は1つのスレッドで作り直せないので、GPU と CPU の切り替えはスレッドごと入れ替える（tracker.js） */
import { FaceLandmarker, FilesetResolver } from '../vendor/mediapipe/vision_bundle.mjs';
let lm = null, lastTs = 0;
const base = new URL('../vendor/mediapipe/', import.meta.url).href;
onmessage = async e => {
  const m = e.data;
  if (m.type === 'init') {
    try {
      const files = await FilesetResolver.forVisionTasks(base.replace(/\/$/, ''), true);
      lm = await FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: base + 'face_landmarker.task', delegate: m.delegate }, runningMode: 'VIDEO', numFaces: 1, ...(m.delegate === 'GPU' ? { canvas: new OffscreenCanvas(1, 1) } : {}) });
      postMessage({ type: 'ready' });
    } catch (err) { postMessage({ type: 'error', message: String(err && err.message || err) }); }
    return;
  }
  const f = m.frame, t0 = performance.now();
  try {
    lastTs = Math.max(lastTs + 1, m.stamp);
    const L = lm.detectForVideo(f, lastTs).faceLandmarks[0] || null;
    postMessage({ type: 'face', L, W: f.width, H: f.height, tc: m.tc, ms: performance.now() - t0 });
  } catch (err) { postMessage({ type: 'face', L: null, W: 1, H: 1, tc: m.tc, ms: 0, message: String(err) }); }
  finally { f.close(); }
};
