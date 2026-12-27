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
    this.geo = new FaceGeometry(cfg.track); this.pool = []; this.pending = null; this.step = 'gpu'; this.count = 0; this.focalK = 1; this.on = false;
    this.stat = { cam: [], det: [], ms: [], lag: [], imu: [] }; this.delegate = ''; this.lagKnown = false; this.lastSeen = 0; this.state = '';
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
    const o = { w, delegate, busy: false };
    w.onerror = null; w.onmessage = e => { if (this.pool.includes(o)) { o.busy = false; this.next(); this.result(e.data); } };
    return o;
  }
  clearRates() { ['ms', 'lag', 'det'].forEach(k => { this.stat[k].length = 0; }); this.count = 0; }
  use(o) { this.pool.forEach(x => x.w.terminate()); this.pool = [o]; this.delegate = o.delegate; this.clearRates(); }
  async startWorker() {
    if (this.pool.length) return;
    let r; try { r = await this.makeWorker('GPU'); } catch { r = await this.makeWorker('CPU'); }
    this.use(r);
  }
  /* 端末に合う動かし方を選ぶ。1) GPU が遅ければ CPU と比べる  2) まだ足りなければ2本並行にし、増えなければ戻す */
  async tune() {
    if (this.step === 'done' || this.step === 'wait') return;
    this.count++;
    const med = () => this.stat.ms.slice(3).sort((x, y) => x - y)[2], c = this.cfg.camera;
    if (this.step === 'gpu' && this.count >= 8) {
      if (this.delegate !== 'GPU' || med() < c.slowMs) { this.step = 'rate'; return; }
      this.gpuMs = med(); this.step = 'wait';
      try { this.use(await this.makeWorker('CPU')); this.step = 'cpu'; } catch { this.step = 'rate'; }
    } else if (this.step === 'cpu' && this.count >= 8) {
      this.step = 'wait';
      if (med() > this.gpuMs) try { this.use(await this.makeWorker('GPU')); } catch { /* CPU のまま続ける */ }
      this.clearRates(); this.step = 'rate';
    } else if (this.step === 'rate' && this.count >= 40) {
      this.oneRate = rate(this.stat.det);
      if (this.oneRate >= Math.min(this.cfg.targets.fps, rate(this.stat.cam) * .92) || (navigator.hardwareConcurrency || 4) < 4) { this.step = 'done'; return; }
      this.step = 'wait';
      try { this.pool.push(await this.makeWorker(this.delegate)); this.clearRates(); this.step = 'two'; } catch { this.step = 'done'; }
    } else if (this.step === 'two' && this.count >= 60) {
      if (rate(this.stat.det) < this.oneRate * c.secondWorkerGain) this.pool.pop().w.terminate();
      this.step = 'done';
    }
  }
  async startCamera() {
    const c = this.cfg.camera;
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: c.width }, height: { ideal: c.height }, frameRate: { ideal: c.fps } } });
    this.video.srcObject = this.stream; await this.video.play(); this.on = true; this.run = (this.run || 0) + 1; this.loop(this.run);
  }
  loop(run) {
    const v = this.video;
    if (v.requestVideoFrameCallback) {
      const f = (now, m) => { if (!this.on || run !== this.run) return; v.requestVideoFrameCallback(f); this.feed(now, m); };
      v.requestVideoFrameCallback(f);
    } else {
      let last = -1; const f = now => { if (!this.on || run !== this.run) return; requestAnimationFrame(f); if (v.currentTime !== last) { last = v.currentTime; this.feed(now, null); } };
      requestAnimationFrame(f);
    }
  }
  async feed(now, meta) {
    push(this.stat.cam, now);
    if (now - (this.lumaAt || 0) > 1000) { this.lumaAt = now; this.readLuma(); }
    if (!this.pool.length) return;
    // 撮影時刻。わからないブラウザでは、届いた時刻から見込みの遅れを引く
    this.lagKnown = !!(meta && meta.captureTime);
    const tc = this.lagKnown ? meta.captureTime : now - this.cfg.camera.assumedLagMs;
    let frame; try { frame = await createImageBitmap(this.video); } catch { return; }
    if (this.pending) this.pending.frame.close();
    this.pending = { frame, tc }; this.next();
  }
  /* 空いているスレッドに、待たせていた最新の1枚を渡す */
  next() {
    const o = this.pending && this.pool.find(x => !x.busy); if (!o) return;
    const { frame, tc } = this.pending; this.pending = null; o.busy = true;
    o.w.postMessage({ type: 'frame', frame, tc, stamp: performance.now() }, [frame]);
  }
  readLuma() {
    if (!this.lc) { this.lc = document.createElement('canvas'); this.lc.width = 16; this.lc.height = 12; this.lg = this.lc.getContext('2d', { willReadFrequently: true }); }
    this.lg.drawImage(this.video, 0, 0, 16, 12); const d = this.lg.getImageData(0, 0, 16, 12).data;
    let t = 0; for (let i = 0; i < d.length; i += 4) t += d[i] * .21 + d[i + 1] * .72 + d[i + 2] * .07;
    this.luma = t / (d.length / 4);
  }
  result(m) {
    if (!this.on) return;
    const now = performance.now(), s = this.stat;
    push(s.det, now); push(s.ms, m.ms); push(s.lag, now - m.tc);
    const g = m.L && this.geo.read(m.L, m.W, m.H, focalPx(m.W, m.H, this.cfg.camera.longFovDeg) * this.focalK);
    this.state = g ? (g.whole ? 'ok' : 'near') : 'none';
    if (g) { this.lastSeen = now; this.onFace(g, m.tc / 1000); }
    if (this.onResult) this.onResult({ valid: !!g, ms: m.ms, lag: now - m.tc, t: m.tc / 1000 });
    this.tune();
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
  stop() { this.on = false; if (this.pending) { this.pending.frame.close(); this.pending = null; } this.stream && this.stream.getTracks().forEach(t => t.stop()); this.stream = null; this.video.srcObject = null; }
}
