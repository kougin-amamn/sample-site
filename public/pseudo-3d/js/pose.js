/* 頭の位置の計算。three.js にも DOM にも頼らないので、Node でそのまま検証できる */

/* ---------- 四元数 [x, y, z, w] ---------- */
export const qMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qInv = q => [-q[0], -q[1], -q[2], q[3]];
export function qRot(q, v) {
  const [x, y, z, w] = q, [a, b, c] = v;
  const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a);
  return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx];
}
const axisQ = (i, deg) => { const h = deg * Math.PI / 360, q = [0, 0, 0, Math.cos(h)]; q[i] = Math.sin(h); return q; };
/* 傾きセンサーの値（Z-X'-Y'' の順）と画面の回転から「画面の座標 → 地面の座標」の回転を作る */
export const screenToEarth = (alpha, beta, gamma, screenAngle) =>
  qMul(qMul(qMul(axisQ(2, alpha), axisQ(0, beta)), axisQ(1, gamma)), axisQ(2, -screenAngle));
export function qSlerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (d < 0) { b = b.map(v => -v); d = -d; }
  const q = a.map((v, i) => v + (b[i] - v) * t), n = Math.hypot(...q); // 差が小さいので正規化線形補間で足りる
  return q.map(v => v / n);
}

/* ---------- 等速モデルのカルマンフィルタ（1軸） ---------- */
export class Kalman1 {
  constructor(sigmaA, sigmaM) { this.sa = sigmaA; this.sm = sigmaM; this.t = null; this.p = 0; this.v = 0; this.m = 0; }
  update(z, t) {
    if (this.t === null || t - this.t > 0.6) { this.p = z; this.v = 0; this.a = this.sm ** 2; this.b = 0; this.c = 400; this.t = t; return; }
    const dt = t - this.t; if (dt <= 0) return;
    this.t = t; this.p += this.v * dt;
    // 止まっているときは加速度の見込みを小さくしてブレを消し、動き出したらすぐ大きくする
    const act = Math.max(Math.abs(this.v) / 12, (Math.abs(z - this.p) / this.sm - 2.5) / 3);
    this.m += (Math.min(Math.max(act, 0), 1) - this.m) * (act > this.m ? 1 : 0.12);
    const q = (this.sa * (0.04 + 0.96 * this.m * this.m)) ** 2;
    let a = this.a + 2 * dt * this.b + dt * dt * this.c + q * dt ** 4 / 4;
    let b = this.b + dt * this.c + q * dt ** 3 / 2, c = this.c + q * dt * dt;
    const s = a + this.sm ** 2, k = a / s, l = b / s, e = z - this.p;
    this.p += k * e; this.v += l * e;
    this.a = (1 - k) * a; this.c = c - l * b; this.b = (1 - k) * b;
  }
  /* 先読み。長く外挿するほど速度を信用しない（tau 秒で減衰） */
  at(t, maxAhead, tau = 0.25) {
    const d = Math.min(Math.max(t - this.t, 0), maxAhead);
    const v = this.v * this.v * this.v / (this.v * this.v + 4); // 毎秒 2cm より遅い動きは誤差とみて先読みしない
    return this.p + v * tau * (1 - Math.exp(-d / tau));
  }
}

/* ---------- 頭の位置の推定 ----------
   傾きセンサーがあるときは「地面に対して動かない座標」で頭を追い、描く瞬間の端末の向きで画面の座標へ戻す。
   カメラが遅れても、端末を傾けた分はセンサーの速さで反映される。 */
export class HeadEstimator {
  constructor(cfg) { this.cfg = cfg; this.hist = []; this.useImu = false; this.gain = 1; this.epoch = 0; this.reset(); }
  /* epoch: 位置が連続しなくなった回数。表示側はこれが変わったら、急にとばさず寄せる */
  reset() {
    this.epoch++; this.held = null;
    const c = this.cfg, g = this.gain;
    this.k = [new Kalman1(c.sigmaA * g, c.sigmaXY), new Kalman1(c.sigmaA * g, c.sigmaXY), new Kalman1(c.sigmaA * g, c.sigmaZ)];
    this.half = null;
  }
  setGain(g) { this.gain = g; this.k.forEach(k => { k.sa = this.cfg.sigmaA * g; }); }
  imu(q, t) {
    this.hist.push({ q, t }); while (this.hist.length > 90) this.hist.shift();
  }
  imuAlive(t) { const h = this.hist; return h.length > 1 && t - h[h.length - 1].t < 0.3; }
  rotAt(t) {
    const h = this.hist, n = h.length;
    if (t >= h[n - 1].t) { // 最後の値より先は、直近の回る速さで伸ばす（最大 imuAhead 秒）
      const b = h[n - 1]; let i = n - 2; while (i > 0 && b.t - h[i].t < 0.03) i--;
      const a = h[i], dt = b.t - a.t;
      return dt > 0.005 ? qSlerp(a.q, b.q, 1 + Math.min(t - b.t, this.cfg.imuAhead) / dt) : b.q;
    }
    for (let i = n - 2; i >= 0; i--) if (h[i].t <= t) return qSlerp(h[i].q, h[i + 1].q, (t - h[i].t) / (h[i + 1].t - h[i].t || 1));
    return h[0].q;
  }
  /* head: 両目の中点 [x,y,z]（cm、画面中央が原点）、half: 中点から右目への向き、t: 撮影時刻（秒） */
  measure(head, half, t) {
    const imu = this.imuAllowed !== false && this.imuAlive(t);
    if (imu !== this.useImu) { this.useImu = imu; this.reset(); }
    const w = imu ? qRot(this.rotAt(t), head) : head;
    const last = this.k[0].t;
    if (last !== null && t <= last) return;               // 並行検出で順番が前後した古い結果
    if (last !== null && t - last > 0.6) this.epoch++;     // 見失ったあとの再検出
    else if (last !== null && this.isJump(w, t)) return;   // 1回だけの誤検出かもしれないので、次を待つ
    this.k.forEach((k, i) => k.update(w[i], t)); this.held = null;
    this.half = this.half ? this.half.map((v, i) => v + (half[i] - v) * 0.2) : half.slice();
  }
  /* 予測から物理的に無理なほど離れているか。2回続けて同じ所に出たら、本当に動いたとみなす */
  isJump(w, t) {
    const c = this.cfg, dt = t - this.k[0].t, gate = c.gateCm + c.gateAccel * dt * dt / 2;
    const far = this.k.some((k, i) => Math.abs(w[i] - (k.p + k.v * dt)) > gate * (i === 2 ? 2.5 : 1));
    if (!far) return false;
    const h = this.held; this.held = { w, t };
    if (!h) return true;
    const g2 = c.gateCm + c.gateAccel * (t - h.t) ** 2 / 2 + 40 * (t - h.t);
    if (w.some((v, i) => Math.abs(v - h.w[i]) > g2 * (i === 2 ? 2.5 : 1))) return true;
    this.k.forEach((k, i) => k.update(h.w[i], h.t)); return false;
  }
  get ready() { return this.k[0].t !== null; }
  age(t) { return this.ready ? t - this.k[0].t : Infinity; }
  at(t) {
    const w = this.k.map(k => k.at(t, this.cfg.maxAhead));
    return this.useImu && this.hist.length ? qRot(qInv(this.rotAt(t)), w) : w;
  }
}

/* ---------- 顔の点から、目の位置と距離を出す ----------
   顔全体の大きさは虹彩よりずっと大きく写るのでブレが小さい。ただし実寸は人によって違う。
   そこで虹彩（実寸がほぼ同じ）で「この人の顔の大きさ」を少しずつ学び、距離は顔全体から出す。 */
export class FaceGeometry {
  constructor(cfg) { this.cfg = cfg; this.n = 0; this.faceCm = 0; this.fixed = 0; } // fixed: 距離合わせで決めた顔の実寸（眼鏡用）
  resetPerson() { this.n = 0; }
  read(L, W, H, focal) {
    if (!L || L.length < 478) return null;
    const p = i => [L[i].x * W, L[i].y * H, L[i].z * W];
    const d = (a, b) => { const A = p(a), B = p(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };
    const inside = i => L[i].x > .005 && L[i].x < .995 && L[i].y > .005 && L[i].y < .995;
    const r = inside(468), l = inside(473);
    if (!r && !l) return null;
    const iris = r && l ? (d(469, 471) + d(474, 476)) / 2 : r ? d(469, 471) : d(474, 476);
    const face = (d(33, 263) + d(127, 356) + d(10, 152) + 2 * d(168, 2)) / 5;
    const whole = [10, 152, 127, 356].every(i => L[i].x > 0 && L[i].x < 1 && L[i].y > 0 && L[i].y < 1);
    const now = face / iris * this.cfg.irisCm;
    if (this.n === 0) { this.faceCm = now; this.n = 1; }
    else if (whole) { this.n = Math.min(this.n + 1, this.cfg.learnFrames); this.faceCm += (now - this.faceCm) / this.n; }
    // 顔がはみ出すほど近いときは、虹彩が大きく写って精度が上がるので虹彩で測る
    const own = this.fixed || this.faceCm;
    const z = whole ? focal * own / face : focal * this.cfg.irisCm * (own / this.faceCm) / iris;
    const at = i => { const q = p(i); return [-(q[0] - W / 2) * z / focal, -(q[1] - H / 2) * z / focal, z]; };
    const R = at(468), Lf = at(473);
    // 本人の右目は画面に向かって右（+x）
    const mid = r && l ? R.map((v, i) => (v + Lf[i]) / 2) : null;
    let half = [(R[0] - Lf[0]) / 2, (R[1] - Lf[1]) / 2, 0];
    if (!mid) half = [this.cfg.defaultIpdCm / 2, 0, 0];
    return { head: mid || (r ? [R[0] - half[0], R[1], z] : [Lf[0] + half[0], Lf[1], z]), half, z, whole, irisPx: iris, facePx: face };
  }
}
/* 焦点距離（画素）。画角は映像の「長い辺」に対して決まるので、縦持ちでも長い辺から計算する */
export const focalPx = (W, H, longFovDeg) => Math.max(W, H) / 2 / Math.tan(longFovDeg * Math.PI / 360);

/* ---------- 画面を窓とみなす投影（軸ずらし） ---------- */
export function windowFrustum(eye, Ws, Hs, near) {
  const k = near / eye[2];
  return { l: (-Ws / 2 - eye[0]) * k, r: (Ws / 2 - eye[0]) * k, b: (-Hs / 2 - eye[1]) * k, t: (Hs / 2 - eye[1]) * k };
}
/* 近づいたときの倍率 want を、手前の物（fit）が画面からはみ出さない範囲に抑える。上限の手前から滑らかに効かせる */
export function zoomInFrame(want, eye, fit, Ws, Hs) {
  const z = eye[2], at = (p, e) => Math.abs(p * z + e * fit.d) / (z + fit.d);
  const w = Math.max(at(fit.x, eye[0]), at(-fit.x, eye[0])), h = Math.max(at(fit.top, eye[1]), at(fit.bottom, eye[1]));
  const cap = Math.max(1, Math.min(Ws / 2 / w, Hs / 2 / h) * .97), knee = 1 + (cap - 1) * .6;
  return want <= knee ? want : knee + (cap - knee) * (1 - Math.exp(-(want - knee) / (cap - knee || 1e-6)));
}
/* 奥行き depth cm までの物を両目で見たときの視差（度）が limitDeg を超えない、両目の差の倍率 */
export function comfortScale(ipd, z, depth, limitDeg) {
  const full = ipd * (1 / z - 1 / (z + depth)) * 180 / Math.PI;
  return Math.min(1, limitDeg / full);
}
