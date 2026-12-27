/* 窓の奥の景色。長さは cm。K は画面の短い辺が 7cm のとき 1 になる倍率 */
import * as THREE from 'three';

let seed = 1;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d', { willReadFrequently: true }), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
function speckle(g, w, h, amt) {
  const d = g.getImageData(0, 0, w, h), a = d.data;
  for (let i = 0; i < a.length; i += 4) { const n = (rnd() - .5) * amt; a[i] += n; a[i + 1] += n; a[i + 2] += n; }
  g.putImageData(d, 0, 0);
}
/* 縦の筋（木の幹・塗りの柱）。明暗だけを持ち、色は素材側で付ける */
const grainTex = (lines, dark) => canvasTex(128, 512, (g, w, h) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < lines; i++) {
    const x = rnd() * w, y = rnd() * h, l = 60 + rnd() * 260;
    g.strokeStyle = `rgba(0,0,0,${rnd() * dark})`; g.lineWidth = .6 + rnd() * 2.4;
    for (const oy of [0, -h]) { g.beginPath(); g.moveTo(x, y + oy); g.bezierCurveTo(x + 3, y + oy + l * .3, x - 3, y + oy + l * .7, x + 1, y + oy + l); g.stroke(); }
  }
  speckle(g, w, h, 26);
});
/* 上端が反った笠木 */
function curvedBeam(w, h, d, rise) {
  const geo = new THREE.BoxGeometry(w, h, d, 28, 1, 1), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / (w / 2), top = p.getY(i) > 0;
    p.setY(i, p.getY(i) + rise * Math.abs(u) ** 2.6);
    if (top) p.setX(i, p.getX(i) * 1.025);
  }
  geo.computeVertexNormals(); return geo;
}

export function buildScene(kind, Ws, Hs, S) {
  seed = 20261227;
  const K = Math.min(Ws, Hs) / 7, D = S.depth * K, root = new THREE.Group(), win = new THREE.Group(), junk = [], moving = [];
  const keep = o => (junk.push(o), o);
  const std = o => keep(new THREE.MeshStandardMaterial(o));
  const mesh = (geo, mat, name) => { const m = new THREE.Mesh(keep(geo), mat); m.name = name; m.castShadow = m.receiveShadow = true; root.add(m); return m; };
  const inst = (geo, mat, list, name, shadow = true) => {
    const m = new THREE.InstancedMesh(keep(geo), mat, list.length), o = new THREE.Object3D();
    list.forEach((f, i) => { o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); f(o); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.name = name; m.castShadow = m.receiveShadow = shadow; m.frustumCulled = false; root.add(m); keep(m); return m;
  };

  /* 窓枠：縁に厚みを見せて「画面は窓」という手がかりにする */
  const fd = 1.5 * K, ft = .16 * K, fm = std({ color: S.frame, roughness: .72 });
  for (const [w, h, x, y] of [[ft, Hs, -Ws / 2 + ft / 2, 0], [ft, Hs, Ws / 2 - ft / 2, 0], [Ws, ft, 0, Hs / 2 - ft / 2], [Ws, ft, 0, -Hs / 2 + ft / 2]]) {
    const m = mesh(new THREE.BoxGeometry(w, h, fd), fm, '窓枠'); m.position.set(x, y, -fd / 2); m.castShadow = m.receiveShadow = false; win.add(m);
  }
  let aim = null; root.add(win); const back = kind === 'grid' ? 0 : D * .25; // 離れたときに見える、窓より手前の地面
  if (kind === 'grid') buildGrid(); else buildTorii();

  /* ---------- 千本鳥居 ---------- */
  function buildTorii() {
    const floor = -Hs / 2 + ft, G = S.gates;
    const gh = Math.min(Hs * .84, Ws * 1.32), gw = Math.min(Ws * .86, gh * .8), pr = gw * G.pillar;
    const zs = Array.from({ length: G.count }, (_, i) => (G.first + (G.last - G.first) * i / (G.count - 1)) * K);
    const paint = keep(grainTex(170, .2));
    const red = std({ color: G.red, roughness: .5, map: paint, bumpMap: paint, bumpScale: .6 }), beam = std({ color: G.red, roughness: .5 }), black = std({ color: G.black, roughness: .55 });
    aim = { x: 0, y: floor + gh * .4, at: -G.first * K * 1.6, keep: .55 };
    const px = gw / 2 - pr, both = f => zs.flatMap(z => [-1, 1].map(s => o => f(o, s, z)));
    const lean = .02;
    inst(new THREE.CylinderGeometry(pr * .9, pr, gh * .9, 28), red, both((o, s, z) => { o.position.set(s * px, floor + gh * .45, z); o.rotation.z = s * lean; }), '柱');
    inst(new THREE.CylinderGeometry(pr * 1.16, pr * 1.2, gh * .1, 28), black, both((o, s, z) => o.position.set(s * (px + gh * .008), floor + gh * .05, z)), '根巻き');
    const row = f => zs.map(z => o => f(o, z));
    inst(new THREE.BoxGeometry(gw * 1.03, gh * .042, pr * 1.0), beam, row((o, z) => o.position.set(0, floor + gh * .74, z)), '貫');
    inst(new THREE.BoxGeometry(pr * 1.1, gh * .1, pr * .9), beam, row((o, z) => o.position.set(0, floor + gh * .81, z)), '額束');
    inst(curvedBeam(gw * 1.1, gh * .045, pr * 1.7, gh * .022), beam, row((o, z) => o.position.set(0, floor + gh * .885, z)), '島木');
    inst(curvedBeam(gw * 1.16, gh * .03, pr * 2.1, gh * .026), black, row((o, z) => o.position.set(0, floor + gh * .922, z)), '笠木');

    /* 参道 */
    const P = S.path, pathTex = keep(canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = P.joint; g.fillRect(0, 0, w, h);
      const base = new THREE.Color(P.stone);
      for (let r = 0; r < 4; r++) for (let c = -1; c < 3; c++) {
        const x = c * w / 2 + (r % 2) * w / 4, y = r * h / 4, k = .78 + rnd() * .4, col = base.clone().multiplyScalar(k);
        g.fillStyle = '#' + col.getHexString();
        for (const ox of [0, w]) { g.beginPath(); g.roundRect(x + 5 + ox, y + 5, w / 2 - 10, h / 4 - 10, 9); g.fill(); }
      }
      speckle(g, w, h, 34);
    }));
    pathTex.repeat.set(2, (D + back) / (gw * .8) * 1.4);
    const path = mesh(new THREE.BoxGeometry(gw * .8, .12 * K, D + back), std({ map: pathTex, bumpMap: pathTex, bumpScale: 2.2, roughness: .86 }), '石畳');
    path.position.set(0, floor + .06 * K, (back - D) / 2);
    const mossTex = keep(canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = P.moss; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${40 + rnd() * 70},${60 + rnd() * 70},${20 + rnd() * 30},.35)`; g.beginPath(); g.arc(rnd() * w, rnd() * h, 1 + rnd() * 5, 0, 7); g.fill(); }
      speckle(g, w, h, 30);
    }));
    mossTex.repeat.set(10, 10);
    const wide = Ws + D * 1.6, moss = mesh(new THREE.PlaneGeometry(wide * 1.6, D * 1.35 + back), std({ map: mossTex, bumpMap: mossTex, bumpScale: 3, roughness: 1 }), '苔');
    moss.rotation.x = -Math.PI / 2; moss.position.set(0, floor - .04 * K, (back - D * 1.35) / 2); // 窓枠の底板と同じ高さにすると面がちらつくので、わずかに下げる

    /* 杉木立 */
    const tall = Hs * 3.2 + D * .5, bark = keep(grainTex(420, .4)); bark.repeat.set(3, 2);
    inst(new THREE.CylinderGeometry(.8, 1, 1, 14), std({ color: S.trees.color, map: bark, roughness: .95 }),
      Array.from({ length: S.trees.count }, (_, i) => o => {
        const s = i % 2 ? 1 : -1, r = (.55 + rnd() * .7) * K, z = -(5 + rnd() * 39) * K;
        o.position.set(s * (gw / 2 + r + (.7 + rnd() * 16) * K), floor + tall / 2, z); o.scale.set(r, tall, r); o.rotation.y = rnd() * 6;
      }), '杉');

    /* 吊り灯籠 */
    const Ln = S.lanterns, lr = Ln.radius * K * Math.min(1.5, gw / (6 * K)) * .8, lx = gw * .27, lz = zs.filter((_, i) => i % Ln.every === 1);
    const pts = [[.0, -1], [.62, -1], [.86, -.72], [1, -.25], [1, .25], [.86, .72], [.62, 1], [0, 1]].map(([x, y]) => new THREE.Vector2(x * lr, y * lr * 1.25));
    const paper = keep(canvasTex(64, 256, (g, w, h) => {
      const v = g.createLinearGradient(0, 0, 0, h); v.addColorStop(0, '#a5602a'); v.addColorStop(.5, '#fff3d0'); v.addColorStop(1, '#b56a2c'); g.fillStyle = v; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(90,40,10,.35)'; for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 2);
    }));
    const ly = floor + gh * .74 - gh * .021 - lr * 1.9;
    inst(new THREE.LatheGeometry(pts, 28), std({ color: '#3a1d0c', emissive: Ln.color, emissiveMap: paper, emissiveIntensity: 1.7, roughness: .8 }), lz.flatMap(z => [-1, 1].map(q => o => o.position.set(q * lx, ly, z))), '灯籠', false);
    inst(new THREE.CylinderGeometry(lr * .66, lr * .66, lr * .2, 24), black, lz.flatMap(z => [-1, 1].flatMap(q => [-1, 1].map(s => o => o.position.set(q * lx, ly + s * lr * 1.3, z)))), '灯籠の輪', false);
    lz.slice(0, 3).forEach(z => { const p = new THREE.PointLight(Ln.color, 26 * K * K, 16 * K, 2); p.position.set(0, ly - lr * 1.6, z + .6 * K); root.add(p); });

    /* 奥の明かり */
    const glow = keep(canvasTex(128, 128, g => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,222,165,.95)'); r.addColorStop(.35, 'rgba(255,190,110,.5)'); r.addColorStop(1, 'rgba(255,170,90,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }));
    const flat = (geo, o, name, x, y, z, order) => { const m = new THREE.Mesh(keep(geo), keep(new THREE.MeshBasicMaterial({ depthWrite: false, fog: false, ...o }))); m.position.set(x, y, z); m.name = name; m.renderOrder = order; root.add(m); };
    const far = D * 1.35, sky = keep(canvasTex(4, 256, (g, w, h) => { const v = g.createLinearGradient(0, 0, 0, h); S.skyStops.forEach(([p, c]) => v.addColorStop(p, c)); g.fillStyle = v; g.fillRect(0, 0, w, h); }));
    sky.wrapT = THREE.ClampToEdgeWrapping;
    flat(new THREE.PlaneGeometry(wide * 2.4, tall), { map: sky }, '空', 0, floor + tall / 2 - tall * .12, -far, -2);
    flat(new THREE.PlaneGeometry(gw * 2.6, gh * 1.8), { map: glow, transparent: true }, '奥の明かり', 0, floor + gh * .3, -far + .1 * K, -1);

    /* 舞う葉：一部は画面より手前に出る。縁で切れると錯覚が壊れるので、手前ほど中央に寄せる */
    const Lf = S.leaves, sh = new THREE.Shape();
    for (let i = 0; i <= 20; i++) { const a = i / 20 * Math.PI * 2, q = .42 + .58 * Math.abs(Math.cos(a * 2.5)) ** 1.5; sh[i ? 'lineTo' : 'moveTo'](Math.sin(a) * q, Math.cos(a) * q); }
    const lg = new THREE.ShapeGeometry(sh); lg.scale(Lf.size * K, Lf.size * K, 1);
    { const p = lg.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, (p.getX(i) ** 2 + p.getY(i) ** 2) * .5 / K); lg.computeVertexNormals(); }
    const lm = new THREE.InstancedMesh(keep(lg), std({ side: THREE.DoubleSide, roughness: .6, emissive: '#5a2408', emissiveIntensity: .55 }), Lf.count); keep(lm);
    lm.frustumCulled = false; lm.name = '葉'; win.add(lm); // 葉は窓のまわりに舞わせるので、窓と一緒に動かす
    const data = Array.from({ length: Lf.count }, (_, i) => { lm.setColorAt(i, new THREE.Color(Lf.colors[i % Lf.colors.length])); return { x: rnd() - .5, y: rnd(), z: i < 9 ? .8 + rnd() * (Lf.front - .8) : -rnd() * -Lf.back, p: rnd() * 6.28, v: .7 + rnd() * .6 }; });
    const o = new THREE.Object3D();
    moving.push(t => {
      data.forEach((d, i) => {
        const near = d.z > 0, w = near ? Ws * .55 : gw * 1.2, h = near ? Hs * .62 : gh;
        const f = (d.y - t * Lf.fall * d.v * K / h) % 1, y = (f + 1) % 1, edge = Math.min(1, Math.min(y, 1 - y) * 8);
        o.position.set(d.x * w + Math.sin(t * .8 + d.p) * .5 * K, near ? (y - .5) * h : floor + y * h, d.z * K);
        o.rotation.set(t * .9 * d.v + d.p, t * .7 + d.p * 2, Math.sin(t + d.p)); o.scale.setScalar(near ? edge : 1); o.updateMatrix(); lm.setMatrixAt(i, o.matrix);
      });
      lm.instanceMatrix.needsUpdate = true;
    });
  }

  /* ---------- 方眼の箱（見え方と合わせ具合の確認用） ---------- */
  function buildGrid() {
    const C = S.grid, d = 20 * K, cell = C.cell * K;
    const tex = (w, h) => { const t = keep(canvasTex(128, 128, g => { g.fillStyle = C.wall; g.fillRect(0, 0, 128, 128); g.strokeStyle = C.line; g.lineWidth = 5; g.strokeRect(0, 0, 128, 128); })); t.repeat.set(Math.round(w / cell), Math.round(h / cell)); return t; };
    for (const [w, h, p, r] of [[Ws, Hs, [0, 0, -d], [0, 0]], [Ws, d, [0, -Hs / 2, -d / 2], [-Math.PI / 2, 0]], [Ws, d, [0, Hs / 2, -d / 2], [Math.PI / 2, 0]], [d, Hs, [-Ws / 2, 0, -d / 2], [0, Math.PI / 2]], [d, Hs, [Ws / 2, 0, -d / 2], [0, -Math.PI / 2]]]) {
      const m = mesh(new THREE.PlaneGeometry(w, h), std({ map: tex(w, h), roughness: .95 }), '方眼'); m.position.set(...p); m.rotation.set(r[0], r[1], 0); m.castShadow = false;
    }
    [[-.25, .22, -16], [.26, -.02, -11], [-.2, -.2, -6], [.18, .3, -2], [0, -.04, 3]].forEach(([x, y, z], i) => {
      mesh(new THREE.SphereGeometry(.75 * K, 48, 32), std({ color: C.ball[i], roughness: .35 }), '球').position.set(x * Ws, y * Hs, z * K);
    });
  }

  /* 光 */
  const L = S.light, grid = kind === 'grid';
  root.add(new THREE.HemisphereLight(grid ? '#ffffff' : L.skyColor, grid ? '#b8b2a6' : L.groundColor, grid ? 2.2 : L.hemi));
  const sun = new THREE.DirectionalLight(grid ? '#ffffff' : L.sunColor, grid ? 1.8 : L.sun), dir = new THREE.Vector3(...L.sunDir).normalize();
  const span = Math.max(Ws, Hs, D * .55);
  sun.position.copy(dir).multiplyScalar(span * 2).add(new THREE.Vector3(0, 0, -D * .35)); sun.target.position.set(0, 0, -D * .35);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .03 * K; sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: .1, far: span * 5 }); sun.shadow.camera.updateProjectionMatrix();
  root.add(sun, sun.target);

  return {
    root, win, aim, fogNear: S.fog.near * K, fogFar: S.fog.far * K, K, back, front: (grid ? 20 * K : D) * .62, depth: grid ? 20 * K : D, far: grid ? 20 * K : D * 1.35,
    background: new THREE.Color(grid ? '#d9d6cd' : S.sky),
    fog: grid ? null : new THREE.Fog(S.fog.color, S.fog.near * K, S.fog.far * K),
    update: t => moving.forEach(f => f(t)),
    dispose: () => { root.traverse(o => o.isLight && o.dispose && o.dispose()); junk.forEach(o => o.dispose()); }
  };
}
