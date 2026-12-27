import { HeadEstimator } from './pose.js';
import { Display } from './display.js';
import { Tracker, mean, rate, screenAngle } from './tracker.js';
import { Recorder } from './record.js';

const $ = id => document.getElementById(id);
const json = p => fetch(p).then(r => { if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); });
const [CFG, DEV, SCENE] = await Promise.all(['config', 'devices', 'scene'].map(n => json(`data/${n}.json`)));
const T = CFG.track, KEY = 'pseudo3d.v1';

/* ---------- 保存する設定 ---------- */
let S = { mode: 'mono', eye: 'both', scene: 'torii', v: 2, depth: CFG.view.depth, near: CFG.near.mode, zoom: CFG.near.zoom, walk: CFG.near.walk, glasses: false, glassFace: 0, eyeGap: 1, gain: 1, focalK: 1, front: {}, sizes: {}, lens: { ...CFG.lens }, meter: false, cam: false };
try { const o = JSON.parse(localStorage.getItem(KEY)); if (o) {
  if (!o.v) { if (o.depth === 1) delete o.depth; if (o.zoom === 1) delete o.zoom; }   // 前の標準のままなら、控えめにした新しい標準に合わせる
  S = { ...S, ...o, v: 2, lens: { ...S.lens, ...o.lens } };
} } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
let test = '0';

/* ---------- 画面の実寸 ---------- */
const ua = navigator.userAgent, isPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const osName = isPad ? 'iPad' : (ua.match(/iPhone|Android/) || [''])[0], phone = osName === 'iPhone' || osName === 'Android';
function guessCmPerPx() {
  const dpr = Math.round(devicePixelRatio), short = Math.min(screen.width, screen.height);
  const d = DEV.find(d => osName === d.match && (!d.dpr || d.dpr === dpr) && (!d.shortSide || d.shortSide === short)) || DEV.find(d => d.match === osName && d.cssPpi) || DEV[DEV.length - 1];
  return 2.54 / (d.cssPpi || d.ppi / d.dpr);
}
/* ブラウザの表示倍率（PC）。窓の外側と内側の幅の比から、よく使う倍率に当てはめる */
function pageZoom() {
  if (osName || window.top !== window) return 1;
  const r = outerWidth / innerWidth, z = [.5, .67, .75, .8, .9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3].find(z => Math.abs(r / z - 1) < .035);
  return z || 1;
}
/* 実寸は画面ごとに覚える。表示倍率が変わったら、そのぶん換算する */
const sizeKey = () => [screen.width, screen.height].sort((a, b) => a - b).join('x');
function measureCm() {
  const s = S.sizes[sizeKey()]; if (!s) return guessCmPerPx() * pageZoom();
  return s.cm * (Math.abs(devicePixelRatio / s.dpr - 1) > .01 ? devicePixelRatio / s.dpr : pageZoom() / s.zoom);
}
const keepCm = cm => { S.sizes[sizeKey()] = { cm, dpr: devicePixelRatio, zoom: pageZoom() }; };
if (S.cmPerPx) { keepCm(S.cmPerPx); delete S.cmPerPx; }                            // 前の版の設定を引き継ぐ
if (S.bias) { if (osName && (S.bias[0] || S.bias[1])) S.front[0] = { off: [0, 0], tilt: S.bias, pts: [] }; delete S.bias; }
let cmPerPx = measureCm();
const HOME = osName ? T.defaultHead : T.defaultHeadPc;

/* ---------- 部品 ---------- */
const est = new HeadEstimator(CFG.filter); est.setGain(S.gain);
const view = $('view'), video = $('cam');
let disp;
try { disp = new Display(view, CFG, SCENE); }
catch (e) { $('intro').querySelector('p').textContent = 'この端末では3D（WebGL）を表示できませんでした。'; throw e; }
let Ws = 1, Hs = 1, running = 'idle', touch = null, collect = null;
const head = HOME.slice(); let half = [T.defaultIpdCm / 2, 0, 0];

/* カメラは画面の中央から見てどこにあるか（cm）。ずれは「正面にする」で最後に合わせる */
function camOffset() {
  const a = osName ? screenAngle() : 0;
  if (a === 90) return [-Ws / 2, 0]; if (a === 270) return [Ws / 2, 0]; if (a === 180) return [0, -Hs / 2];
  if (osName || window.top !== window) return [0, Hs / 2 + (osName ? 0.2 : 1)];
  // PC：画面の上端中央にカメラがあるとみて、ウィンドウの位置から差を出す
  const cm = cmPerPx / pageZoom(), x = screenX - (screen.availLeft || 0) + outerWidth / 2, y = screenY - (screen.availTop || 0) + outerHeight - innerHeight * pageZoom() / 2;
  return [(screen.width / 2 - x) * cm, y * cm + 1];
}
/* 正面の補正。off はカメラ位置のずれ（cm）、tilt はカメラの傾き。画面の向きごとに持つ */
const NO_FRONT = { off: [0, 0], tilt: [0, 0], pts: [] };
const frontKey = () => osName ? screenAngle() : 0, front = () => S.front[frontKey()] || NO_FRONT;
const tracker = new Tracker(CFG, video, est, (g, t) => {
  if (collect) collect.push(g.z);
  if (!refZ && (refBuf.push(g.z), refBuf.length >= 20)) refZ = refBuf.sort((a, b) => a - b)[10];
  const off = camOffset(), z = Math.min(Math.max(g.z, T.minZ), T.maxZ), k = z / g.z;
  const raw = [g.head[0] * k + off[0], g.head[1] * k + off[1], z], f = front();
  if (frontBuf) frontBuf.push(raw);
  est.measure([raw[0] - f.off[0] - f.tilt[0] * z, raw[1] - f.off[1] - f.tilt[1] * z, z], g.half, t);
});
tracker.focalK = S.focalK;
const applyGlasses = () => { tracker.geo.fixed = S.glasses ? S.glassFace : 0; }; applyGlasses();
let frontBuf = null, refZ = 0, refBuf = [];                          // 近づいた・離れたの基準にする距離

let toastT; const toast = (s, ms = 3500) => { const t = $('toast'); t.textContent = s; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms); };

/* ---------- 大きさ ---------- */
let devSize = null;
function layout() {
  const w = view.clientWidth, h = view.clientHeight, dw = devSize ? devSize[0] : Math.round(w * devicePixelRatio), dh = devSize ? devSize[1] : Math.round(h * devicePixelRatio);
  if (!w || !h) return;
  cmPerPx = measureCm(); Ws = w * cmPerPx; Hs = h * cmPerPx; disp.resize(dw, dh, Ws, Hs);
}
let lt; const ro = new ResizeObserver(es => {
  const b = es[0].devicePixelContentBoxSize; devSize = b ? [b[0].inlineSize, b[0].blockSize] : null; // レンズ用に実画素とぴったり合わせる
  clearTimeout(lt); lt = setTimeout(layout, 120);
});
try { ro.observe(view, { box: 'device-pixel-content-box' }); } catch { ro.observe(view); }

/* ---------- 設定の画面 ---------- */
const NOTE = {
  mono: 'ふつうの画面で使う方式です。頭や端末を動かすと立体に見えます。',
  anaglyph: '左が赤、右が青緑のメガネをかけて見ます。両目でも立体に見えます。',
  lens: '画面に貼った縦筋のレンズシートで、左右の目に別の絵を届けます。シートごとに下の調整が必要です。',
  sbs: '左右の絵を並べて出します。3Dモニターの「サイド・バイ・サイド」で使います。'
};
const NEAR = {
  zoom: '景色全体が、そのままの形で大きくなります。',
  walk: '鳥居をくぐって、景色の中へ進みます。',
  window: '本物の窓と同じです。近づくほど広く見え、物は小さくなります。'
};
function sync() {
  const val = { mode: S.mode, eye: S.eye, scene: S.scene, near: S.near, subpixel: S.lens.subpixel, test };
  document.querySelectorAll('.seg').forEach(s => s.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === val[s.dataset.key]))));
  document.querySelectorAll('[data-num]').forEach(i => { i.value = S[i.dataset.num]; i.nextElementSibling.textContent = '×' + S[i.dataset.num].toFixed(2); });
  document.querySelectorAll('[data-lens]').forEach(i => { const k = i.dataset.lens; i.value = S.lens[k]; i.nextElementSibling.textContent = S.lens[k].toFixed(k === 'pitchMm' ? 4 : 2) + (k === 'slantDeg' ? '°' : 'mm'); });
  $('modeNote').textContent = NOTE[S.mode]; $('eyeSet').hidden = S.mode !== 'mono'; $('gapRow').hidden = S.mode === 'mono'; $('lensSet').hidden = S.mode !== 'lens';
  $('showMeter').checked = S.meter; $('showCam').checked = S.cam; $('glasses').checked = S.glasses; $('meter').hidden = !(S.meter && running !== 'idle'); video.hidden = !(S.cam && tracker.on);
  $('calNote').textContent = `画面 ${Ws.toFixed(1)} × ${Hs.toFixed(1)} cm（${S.sizes[sizeKey()] ? '合わせ済み' : '推定'}）・距離 ${S.glasses ? (S.glassFace ? '眼鏡用に補正済み' : '眼鏡用は未補正（「距離」で合わせてください）') : S.focalK !== 1 ? '補正済み' : '未補正'}・正面 ${front().pts.length > 1 ? '2か所で補正済み' : front() !== NO_FRONT ? '1か所で補正済み' : '未補正'}`; $('stopCam').hidden = running !== 'camera'; $('goRec').hidden = running !== 'camera';
  disp.setMode(S.mode); $('zoomRow').hidden = S.near !== 'zoom'; $('walkRow').hidden = S.near !== 'walk'; $('nearNote').textContent = NEAR[S.near]; disp.depthGain = S.depth; disp.eyeGap = S.eyeGap; disp.u.test.value = S.mode === 'lens' ? +test : 0; est.setGain(S.gain);
}
document.querySelectorAll('.seg').forEach(s => s.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const k = s.dataset.key, v = b.dataset.v;
  if (k === 'test') test = v; else if (k === 'subpixel') S.lens.subpixel = v; else S[k] = v;
  if (k === 'scene') { disp.kind = v; disp.rebuild(); }
  save(); sync();
}));
document.querySelectorAll('[data-num]').forEach(i => i.addEventListener('input', () => { S[i.dataset.num] = +i.value; save(); sync(); }));
document.querySelectorAll('[data-lens]').forEach(i => i.addEventListener('input', () => { S.lens[i.dataset.lens] = +i.value; save(); sync(); }));
const panel = on => { $('panel').hidden = !on; $('open').hidden = on; $('open').setAttribute('aria-expanded', String(on)); if (on) { sync(); $('close').focus({ preventScroll: true }); } };
$('open').onclick = () => panel(true); $('close').onclick = () => panel(false);
$('showMeter').onchange = e => { S.meter = e.target.checked; save(); sync(); };
$('glasses').onchange = e => { S.glasses = e.target.checked; save(); applyGlasses(); tracker.geo.resetPerson(); est.reset(); sync(); if (S.glasses && !S.glassFace) toast('眼鏡をかけたまま「距離」を合わせると、正しく測れます', 5000); };
$('showCam').onchange = e => { S.cam = e.target.checked; save(); sync(); };
if (!document.documentElement.requestFullscreen) $('full').hidden = true;
$('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => toast('この画面では全画面にできませんでした'));

/* ---------- 始める ---------- */
let startedAt = 0;
function begin(kind) { running = kind; startedAt = performance.now(); refZ = kind === 'camera' ? 0 : HOME[2]; refBuf = []; $('intro').hidden = true; $('open').hidden = false; est.reset(); sync(); }
$('startTouch').onclick = () => { begin('touch'); toast('画面をなぞると頭の向き、マウスのホイールで距離が変わります'); };
$('startCam').onclick = async () => {
  const b = $('startCam'); b.disabled = true; b.textContent = '準備しています';
  try {
    await tracker.startImu();                       // 許可の確認は押した直後だけ出せる
    if (window.claude && claude.use) {               // claude.ai の公開ページで開いたとき
      const p = await Promise.race([claude.use('permissions'), new Promise(r => setTimeout(r, 1500, null))]);
      if (p) await p.request(['camera', 'motion']).catch(() => {});
    }
    await Promise.all([tracker.startCamera(), tracker.startWorker()]);
    begin('camera'); toast('頭を左右に、または端末をゆっくり傾けてみてください');
  } catch (e) {
    tracker.stop(); console.warn(e);
    const no = e && (e.name === 'NotAllowedError' || e.name === 'NotFoundError' || !navigator.mediaDevices);
    toast(no ? 'カメラを使えませんでした。ブラウザでカメラを許可するか、「指で試す」を使ってください' : '目の検出を準備できませんでした。通信を確かめて、もう一度押してください', 7000);
  }
  b.disabled = false; b.textContent = 'カメラで始める';
};
function stopCam(why) {
  tracker.stop(); running = 'idle'; refZ = 0; est.reset(); panel(false); $('open').hidden = true; $('intro').hidden = false; $('lost').hidden = true; sync(); if (why) toast(why);
}
$('stopCam').onclick = () => stopCam('カメラを止めました');
/* 別のタブに移ったら少し待って止め、戻ったら再開する */
let hideT = 0, resume = false;
document.addEventListener('visibilitychange', async () => {
  clearTimeout(hideT);
  if (document.hidden) { if (running === 'camera') hideT = setTimeout(() => { resume = true; tracker.stop(); }, T.hiddenStopMs); return; }
  if (running !== 'camera') return;
  if (resume || !tracker.stream || tracker.stream.getTracks().every(t => t.readyState === 'ended')) {
    resume = false; tracker.stop();
    try { await tracker.startCamera(); startedAt = performance.now(); } catch { stopCam('カメラを再開できませんでした。もう一度「カメラで始める」を押してください'); }
  }
});
addEventListener('pointermove', e => {
  if (running === 'camera' || e.target !== view || (e.pointerType !== 'mouse' && !e.isPrimary)) return;
  touch = [(e.clientX / innerWidth - .5) * 1.1 * HOME[2] * .8, -(e.clientY / innerHeight - .5) * HOME[2] * .6, touch ? touch[2] : HOME[2]];
});
addEventListener('wheel', e => {
  if (running !== 'touch' || e.target !== view) return;
  touch = touch || HOME.slice(); touch[2] = Math.min(HOME[2] * 1.6, Math.max(HOME[2] * .35, touch[2] * Math.exp(e.deltaY * .001)));
}, { passive: true });

/* ---------- 合わせる ---------- */
const cardSide = () => Ws < 10 ? CFG.calibrate.cardShortMm : CFG.calibrate.cardMm;       // スマホの幅には長い辺が入らない
const setCard = w => { w = Math.round(Math.min(+$('cardW').max, Math.max(120, w))); $('cardW').value = w; $('card').style.width = w + 'px'; };
$('goSize').onclick = () => {
  const short = cardSide() !== CFG.calibrate.cardMm; $('cardSideName').textContent = short ? '短い辺' : '長い辺'; $('card').style.aspectRatio = short ? '54/40' : '85.6/54';
  $('dlgSize').showModal(); $('cardW').max = Math.min(900, $('dlgSize').clientWidth - 12); setCard(cardSide() / 10 / cmPerPx);
};
$('cardW').oninput = () => setCard(+$('cardW').value); $('cardM').onclick = () => setCard(+$('cardW').value - 1); $('cardP').onclick = () => setCard(+$('cardW').value + 1);
$('sizeNo').onclick = () => $('dlgSize').close();
$('sizeOk').onclick = () => { keepCm(cardSide() / 10 / +$('cardW').value); save(); $('dlgSize').close(); layout(); sync(); };
$('goFront').onclick = () => {
  if (running !== 'camera' || !est.ready) return toast('カメラで始めてから使ってください');
  if (frontBuf) return; toast('そのまま、画面の中央を見ていてください'); frontBuf = [];
  setTimeout(() => {
    const b = frontBuf; frontBuf = null; if (b.length < 5) return toast('目を読み取れませんでした。もう一度押してください');
    const p = [0, 1, 2].map(i => b.map(v => v[i]).sort((x, y) => x - y)[b.length >> 1]), old = front();
    const far = old.pts.filter(q => Math.abs(q[2] - p[2]) > Math.max(q[2], p[2]) * CFG.calibrate.frontStep).pop();
    let f = { off: [0, 0], tilt: [p[0] / p[2], p[1] / p[2]], pts: [p] };
    if (far) { // 距離の違う2か所から、位置のずれと傾きを分ける
      const tilt = [0, 1].map(i => (p[i] - far[i]) / (p[2] - far[2])), off = [0, 1].map(i => p[i] - tilt[i] * p[2]);
      if (tilt.every(v => Math.abs(v) < .7) && off.every(v => Math.abs(v) < 25)) f = { off, tilt, pts: [far, p] };
    }
    S.front[frontKey()] = f; save(); est.reset(); refZ = p[2]; sync();
    toast(f.pts.length > 1 ? '2か所で正面を合わせました' : '正面を合わせました。距離を変えてもう一度押すと、さらに正確になります', 5000);
  }, 700);
};
let rows = [];
const C = CFG.calibrate, NAMES = { 21: 'A4の短い辺', 29.7: 'A4の長い辺', 42: '短い辺2枚分' };
C.checksCm.forEach(d => { const b = document.createElement('button'); b.textContent = `${NAMES[d] || ''} ${d}cm`; b.onclick = () => measureAt(d); $('distBtns').append(b); });
function renderRows() {
  $('distRows').replaceChildren(...rows.map(r => { const tr = document.createElement('tr'), ok = Math.abs(r.pct) <= C.tolerancePct; [r.d.toFixed(1) + ' cm', r.m.toFixed(1) + ' cm', (r.pct >= 0 ? '+' : '') + r.pct.toFixed(1) + '%', ok ? '合っている' : 'ずれている'].forEach((s, i) => { const td = document.createElement('td'); td.textContent = s; if (i === 3) td.className = ok ? 'ok' : 'ng'; tr.append(td); }); return tr; }));
  $('distFit').disabled = !rows.length;
}
async function measureAt(d) {
  if (collect) return; $('distMsg').textContent = '測っています。そのまま動かないでください';
  await new Promise(r => setTimeout(r, 600)); collect = []; await new Promise(r => setTimeout(r, 1500));
  const v = collect.sort((a, b) => a - b); collect = null;
  if (v.length < 8) { $('distMsg').textContent = '目を読み取れませんでした。明るい場所で、顔が映る向きにしてもう一度押してください'; return; }
  const m = v[v.length >> 1]; rows = rows.filter(r => r.d !== d).concat({ d, m, pct: (m / d - 1) * 100 }).sort((a, b) => a.d - b.d);
  $('distMsg').textContent = `合っている目安は ±${C.tolerancePct}% です`; renderRows();
}
$('goDist').onclick = () => { if (running !== 'camera') return toast('カメラで始めてから使ってください'); $('distMsg').textContent = ''; renderRows(); $('dlgDist').showModal(); };
$('distFit').onclick = () => { const k = rows.map(r => r.d / r.m).sort((a, b) => a - b)[rows.length >> 1]; if (S.glasses) { S.glassFace = (tracker.geo.fixed || tracker.geo.faceCm) * k; applyGlasses(); } else { S.focalK *= k; tracker.focalK = S.focalK; } refZ = 0; refBuf = []; save(); rows = []; est.reset(); renderRows(); $('distMsg').textContent = '補正しました。もう一度測って確かめられます'; sync(); };
$('distOk').onclick = () => $('dlgDist').close();

/* ---------- 精度の記録 ---------- */
const rec = new Recorder(CFG.record, $, {
  now: t => est.at(t), device: osName || 'PC', state: () => ({ mode: S.mode, glasses: S.glasses, fps: rate(tracker.stat.det), draw: mean(drawMs), imuAge: est.hist.length ? performance.now() - est.hist[est.hist.length - 1].t * 1000 : '' }), toast
});
tracker.onResult = r => rec.add(r);
$('goRec').onclick = () => rec.open();

/* ---------- 計測値 ---------- */
const trail = [], drawMs = []; let meterAt = 0;
function meter(now) {
  if (!S.meter || running === 'idle' || now - meterAt < 300) return; meterAt = now;
  const t = CFG.targets, st = tracker.stat, out = [], ln = (ok, k, v) => out.push([ok, k, v]);
  ln(null, '距離', `${head[2].toFixed(1)} cm${S.near === 'zoom' ? `（${disp.zoom.toFixed(2)}倍）` : ''}`); const deg = (a, b) => (Math.atan2(a, b) * 180 / Math.PI).toFixed(0) + '°';
  ln(null, '角度', `横 ${deg(head[0], head[2])}・縦 ${deg(head[1], head[2])}`);
  ln(null, '視野角', `横 ${(2 * Math.atan(Ws / 2 / head[2]) * 180 / Math.PI).toFixed(0)}°`);
  if (running === 'camera') {
    const dr = rate(st.det); ln(dr >= t.fps ? true : dr >= t.fpsOk ? 'mid' : false, '検出の速さ', `${dr.toFixed(0)} 回/秒（${mean(st.ms).toFixed(0)}ms・${tracker.delegate}${tracker.pool.length > 1 ? '×2' : ''}）`);
    const cr = rate(st.cam); ln(cr >= t.fpsOk, 'カメラ', `${cr.toFixed(0)} コマ/秒${tracker.luma < CFG.camera.darkLuma ? '（暗い）' : ''}`);
    ln(mean(st.lag) <= t.lagMs, '遅れ', `${mean(st.lag).toFixed(0)} ms${tracker.lagKnown ? '' : '（見込み）'}`);
    ln(est.useImu ? true : null, '傾き', est.useImu ? `${rate(st.imu).toFixed(0)} 回/秒` : '使っていない');
    const mx = mean(trail), sd = Math.sqrt(mean(trail.map(v => (v - mx) ** 2))) * 10; ln(sd <= t.jitterMm ? true : null, 'ゆれ', `${sd.toFixed(1)} mm（止まっているとき）`);
    ln(tracker.state !== 'none', '目', { ok: '見えている', near: '近い（虹彩で計測）', none: '見つからない', '': '準備中' }[tracker.state]);
  }
  ln(mean(drawMs) <= t.drawMs, '描画', `${mean(drawMs).toFixed(0)} ms`);
  $('meter').replaceChildren(...out.map(([ok, k, v]) => { const d = document.createElement('div'); [ok === null ? '' : ok === 'mid' ? '△' : ok ? '○' : '×', k, v].forEach((s, i) => { const e = document.createElement('span'); e.textContent = s; if (!i && ok !== null) e.className = ok === 'mid' ? 'mid' : ok ? 'ok' : 'ng'; d.append(e); }); return d; }));
}

/* 近づいた・離れたときの見え方 */
function nearBy(z) {
  if (!refZ || S.near === 'window') return {};
  if (S.near === 'walk') return { fwd: S.walk * (refZ - z) };
  return { z: refZ, zoom: Math.min(CFG.near.maxScale, Math.max(CFG.near.minScale, (refZ / z) ** S.zoom)) };
}

/* ---------- 毎フレーム ---------- */
let prev = performance.now(), paused = false, slow = 0, tune = 0, idleT = 0, darkTold = false, seen = 0, gap = null;
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
function frame(now) {
  requestAnimationFrame(frame); if (paused || !disp.world) { prev = now; return; }
  const raw = now - prev, dt = Math.min(raw / 1000, .1); prev = now; drawMs.push(raw); if (drawMs.length > 40) drawMs.shift();
  let to = HOME;
  if (running === 'camera') {
    const n = performance.now(), age = n - tracker.lastSeen;
    // 描く瞬間ではなく、画面に出る瞬間の位置を予測する
    if (est.ready && age < T.lostHoldMs) {
      const h = est.at((n + CFG.camera.displayLagMs) / 1000); h[2] = Math.min(Math.max(h[2], T.minZ), T.maxZ);
      // 位置が連続しなくなったとき（見つけ直した直後など）は、差を少しずつ消して寄せる
      if (seen !== est.epoch) { seen = est.epoch; gap = head.map((v, i) => v - h[i]); }
      const q = Math.exp(-dt / CFG.filter.blendSec);
      for (let i = 0; i < 3; i++) { if (gap) gap[i] *= q; head[i] = h[i] + (gap ? gap[i] : 0); }
      half = est.half; to = null;
    } else seen = -1;
    const lost = n - Math.max(tracker.lastSeen, startedAt) > T.lostHoldMs;
    if ($('lost').hidden === lost) $('lost').hidden = !lost;
    if (lost) $('lost').textContent = tracker.luma < CFG.camera.darkLuma ? '目を見失いました。部屋を明るくしてください' : '目を見失いました。カメラに顔を向けてください';
  } else if (touch) to = touch;
  else if (!calm) { idleT += dt; to = [Math.sin(idleT * .6) * HOME[2] * .22, Math.sin(idleT * .43) * HOME[2] * .06, HOME[2]]; } // 始める前は、ゆっくり見回す
  if (to) { const k = 1 - Math.exp(-dt / (running === 'camera' ? T.returnSec : .09)); for (let i = 0; i < 3; i++) head[i] += (to[i] - head[i]) * k; }
  trail.push(head[0]); if (trail.length > 40) trail.shift();
  if (!calm) disp.update(dt);
  if (running === 'camera' && !darkTold && tracker.luma < CFG.camera.darkLuma) { darkTold = true; toast('部屋が暗く、カメラが遅くなっています。明るくすると滑らかになります', 6000); }
  disp.draw(head, half, S.eye, S.lens, nearBy(head[2])); meter(now);
  // 重い端末では、描く細かさを段階的に下げる
  if (raw < 200 && ++tune > 45) { tune = 0; const m = mean(drawMs); slow = m > CFG.render.slowMs ? slow + 1 : 0; if (slow >= 2 && disp.scale > CFG.render.minScale) { slow = 0; disp.setScale(Math.max(CFG.render.minScale, disp.scale - .15)); } }
}
if (window.claude) document.querySelector('.back').hidden = true;
disp.kind = S.scene; layout(); sync(); requestAnimationFrame(frame);
addEventListener('pagehide', e => { tracker.stop(); if (!e.persisted) disp.dispose(); });

window.__pseudo3d = {
  ready: true, est, tracker, disp, S, head, renderer: disp.r, scene: disp.scene, camera: disp.cams[0],
  pause() { paused = true; }, resume() { paused = false; },
  advance(s) { disp.update(s); }, sync,
  shot(h, hf = [T.defaultIpdCm / 2, 0, 0], near) { disp.draw(h, hf, S.eye, S.lens, near); }, nearBy,
  set refZ(v) { refZ = v; },
  get screenCm() { return [Ws, Hs]; }
};
