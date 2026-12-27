/* カメラと傾きセンサー。いちばん新しいフレームだけを検出に回し、古いフレームは溜めずに捨てる */
import { FaceGeometry, focalPx, screenToEarth } from './pose.js';

export const screenAngle = () => {
  const a = (screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0;
  return ((a % 360) + 360) % 360;
};
const push = (a, v, n = 40) => { a.push(v); if (a.length > n) a.shift(); };
export const mean = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);
export const rate = a => a.length > 1 ? (a.length - 1) * 1000 / (a[a.length - 1] - a[0]) : 0;

export class Tracker {
  constructor(cfg, video, est, onFace) {
    this.cfg = cfg; this.video = video; this.est = est; this.onFace = onFace;
    this.geo = new FaceGeometry(cfg.track); this.busy = false; this.focalK = 1; this.on = false;
    this.stat = { det: [], ms: [], lag: [], imu: [] }; this.delegate = ''; this.lagKnown = false; this.lastSeen = 0; this.state = '';
  }
  async makeWorker(delegate) {
    const w = new Worker(new URL('./tracker-worker.js', import.meta.url), { type: 'module' });
    try {
      await new Promise((ok, ng) => {
        w.onerror = e => ng(new Error(e.message || '検出の準備に失敗しました'));
        w.onmessage = e => e.data.type === 'ready' ? ok() : ng(new Error(e.data.message));
        w.postMessage({ type: 'init', delegate });
      });
    } catch (e) { w.terminate(); throw e; }
    w.onerror = null; w.onmessage = e => { if (w === this.worker) this.result(e.data); };
    return { w, delegate };
  }
  use({ w, delegate }) { if (this.worker) this.worker.terminate(); this.worker = w; this.delegate = delegate; this.busy = false; ['ms', 'lag', 'det'].forEach(k => { this.stat[k].length = 0; }); this.count = 0; }
  async startWorker() {
    if (this.worker) return;
    let r; try { r = await this.makeWorker('GPU'); } catch { r = await this.makeWorker('CPU'); }
    this.use(r);
  }
  /* GPU のほうが遅い端末もあるので、遅ければ CPU も試して速いほうを使う */
  async pickFaster() {
    const med = () => this.stat.ms.slice(3).sort((a, b) => a - b)[2];
    if (this.picked || ++this.count < 8) return;
    const ms = med();
    if (this.delegate === 'GPU' && this.gpuMs === undefined) {
      if (ms < this.cfg.camera.slowMs) { this.picked = true; return; }
      this.gpuMs = ms; this.count = -1e9;
      try { this.use(await this.makeWorker('CPU')); } catch { this.picked = true; }
    } else { this.picked = true; if (ms > this.gpuMs) try { this.use(await this.makeWorker('GPU')); } catch { /* CPU のまま続ける */ } }
  }
  async startCamera() {
    const c = this.cfg.camera;
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: c.width }, height: { ideal: c.height }, frameRate: { ideal: c.fps } } });
    this.video.srcObject = this.stream; await this.video.play(); this.on = true; this.loop();
  }
  loop() {
    const v = this.video;
    if (v.requestVideoFrameCallback) {
      const f = (now, m) => { if (!this.on) return; v.requestVideoFrameCallback(f); this.feed(now, m); };
      v.requestVideoFrameCallback(f);
    } else {
      let last = -1; const f = now => { if (!this.on) return; requestAnimationFrame(f); if (v.currentTime !== last) { last = v.currentTime; this.feed(now, null); } };
      requestAnimationFrame(f);
    }
  }
  async feed(now, meta) {
    if (this.busy || !this.worker) return;
    this.busy = true;
    // 撮影時刻。わからないブラウザでは、届いた時刻から見込みの遅れを引く
    this.lagKnown = !!(meta && meta.captureTime);
    const tc = this.lagKnown ? meta.captureTime : now - this.cfg.camera.assumedLagMs;
    try {
      const frame = await createImageBitmap(this.video);
      this.worker.postMessage({ type: 'frame', frame, tc, stamp: performance.now() }, [frame]);
    } catch { this.busy = false; }
  }
  result(m) {
    this.busy = false; const now = performance.now(), s = this.stat;
    push(s.det, now); push(s.ms, m.ms); push(s.lag, now - m.tc);
    const g = m.L && this.geo.read(m.L, m.W, m.H, focalPx(m.W, m.H, this.cfg.camera.longFovDeg) * this.focalK);
    this.state = g ? (g.whole ? 'ok' : 'near') : 'none';
    if (g) { this.lastSeen = now; this.onFace(g, m.tc / 1000); }
    this.pickFaster();
  }
  /* iOS では押した直後に許可を求める必要があるので、最初に呼ぶ */
  async startImu() {
    if (this.imuOn || typeof DeviceOrientationEvent === 'undefined') return;
    if (DeviceOrientationEvent.requestPermission) { try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') return; } catch { return; } }
    this.imuOn = true;
    addEventListener('deviceorientation', e => {
      if (e.beta == null || e.gamma == null) return;
      const now = performance.now(), t = Math.min(now, e.timeStamp > 0 && e.timeStamp <= now ? e.timeStamp : now);
      push(this.stat.imu, now); this.est.imu(screenToEarth(e.alpha || 0, e.beta, e.gamma, screenAngle()), t / 1000);
    });
  }
  stop() { this.on = false; this.stream && this.stream.getTracks().forEach(t => t.stop()); this.stream = null; this.video.srcObject = null; }
}
