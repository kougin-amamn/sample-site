/* 描画と、左右の目への分け方（片目用・赤青メガネ・レンズシート・左右ならび） */
import * as THREE from 'three';
import { windowFrustum, comfortScale } from './pose.js';
import { buildScene } from './scene.js';

const FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tL, tR;
uniform int mode, sub, test;
uniform float sat, pitch, slant, gap, lensOff, exposureFix;
uniform vec2 cm, px;      // 画面の大きさ（cm）と画素数
uniform vec3 eL, eR;      // 目の位置（cm）
vec3 grade(vec3 c){ return toneMapping(c); }
vec3 leftAt(vec2 u){ if(test==1) return vec3(1.); if(test==2) return vec3(1.,.02,.02); return grade(texture2D(tL,u).rgb); }
vec3 rightAt(vec2 u){ if(test==1) return vec3(0.); if(test==2) return vec3(.02,.02,1.); return grade(texture2D(tR,u).rgb); }
/* その画素が、目 e から見てレンズの中心にどれだけ近いか（0 = 中心、.5 = 境目） */
float lensDist(vec2 p, vec3 e){
  vec2 h = p + (e.xy - p) * gap / (e.z + gap);
  float f = fract((h.x + h.y * slant - lensOff) / pitch);
  return abs(f - .5);
}
float side(vec2 p){ return lensDist(p,eL) <= lensDist(p,eR) ? 0. : 1.; }
void main(){
  vec3 c;
  if(mode==0) c = leftAt(vUv);
  else if(mode==1){
    vec3 l = leftAt(vUv), r = rightAt(vUv);
    l = mix(vec3(dot(l,vec3(.2126,.7152,.0722))), l, sat); r = mix(vec3(dot(r,vec3(.2126,.7152,.0722))), r, sat);
    // Dubois の最小二乗法による赤・青緑の係数（LCD 用）
    c = mat3(.4154,-.0458,-.0547, .4710,-.0484,-.0615, .1669,-.0257,.0128) * l
      + mat3(-.0109,.3756,-.0651, -.0364,.7333,-.1287, -.0060,.0111,1.2971) * r;
    c = clamp(c,0.,1.);
  } else if(mode==2){
    vec2 p = (vUv-.5)*cm, s = vec2(cm.x/px.x/3.,0.);
    vec3 l = leftAt(vUv), r = rightAt(vUv);
    if(sub==0){ c = mix(l,r,side(p)); }
    else { float d = sub==1 ? 1. : -1.; c = vec3(mix(l.r,r.r,side(p-s*d)), mix(l.g,r.g,side(p)), mix(l.b,r.b,side(p+s*d))); }
  } else { c = vUv.x<.5 ? leftAt(vec2(vUv.x*2.,vUv.y)) : rightAt(vec2(vUv.x*2.-1.,vUv.y)); }
  gl_FragColor = linearToOutputTexel(vec4(c,1.));
}`;

export const MODES = { mono: 0, anaglyph: 1, lens: 2, sbs: 3 };

export class Display {
  constructor(canvas, cfg, sceneCfg) {
    this.cfg = cfg; this.sceneCfg = sceneCfg; this.canvas = canvas;
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.r.toneMapping = THREE.NeutralToneMapping; this.r.toneMappingExposure = sceneCfg.exposure;
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap; this.r.shadowMap.autoUpdate = false;
    this.r.info.autoReset = false;
    this.scene = new THREE.Scene(); this.cams = [0, 1].map(() => { const c = new THREE.PerspectiveCamera(); c.matrixAutoUpdate = true; return c; });
    this.rt = [0, 1].map(() => new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: cfg.render.samples }));
    const u = v => ({ value: v });
    this.u = { tL: u(this.rt[0].texture), tR: u(this.rt[1].texture), mode: u(0), sub: u(0), test: u(0), sat: u(cfg.stereo.saturation), pitch: u(.05), slant: u(0), gap: u(.05), lensOff: u(0), cm: u(new THREE.Vector2()), px: u(new THREE.Vector2()), eL: u(new THREE.Vector3()), eR: u(new THREE.Vector3()) };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: FRAG.replace(', exposureFix', ''), depthTest: false, depthWrite: false });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false;
    this.post = new THREE.Scene(); this.post.add(this.quad); this.pc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mode = 'mono'; this.depthGain = 1; this.eyeGap = 1; this.scale = 1; this.kind = 'torii'; this.t = 0; this.fwd = this.dx = this.dy = 0;
  }
  resize(devW, devH, Ws, Hs) {
    this.Ws = Ws; this.Hs = Hs; this.dw = devW; this.dh = devH;
    this.r.setPixelRatio(1); this.r.setSize(devW, devH, false); this.fitTargets(); this.rebuild();
  }
  fitTargets() {
    const cap = Math.min(1, Math.sqrt(this.cfg.render.maxPixels / (this.dw * this.dh))) * this.scale;
    this.rt.forEach(t => t.setSize(Math.max(2, Math.round(this.dw * cap)), Math.max(2, Math.round(this.dh * cap))));
  }
  rebuild() {
    if (this.world) { this.scene.remove(this.world.root); this.world.dispose(); }
    this.world = buildScene(this.kind, this.Ws, this.Hs, this.sceneCfg);
    this.scene.add(this.world.root); this.scene.background = this.world.background; this.scene.fog = this.world.fog;
    this.r.shadowMap.needsUpdate = true; this.world.update(this.t);
  }
  setCam(cam, e) {
    const n = e[2] * .12, f = windowFrustum(e, this.Ws, this.Hs, n);
    cam.position.set(e[0] + this.dx, e[1] + this.dy, e[2] - this.fwd); cam.updateMatrixWorld();
    cam.projectionMatrix.makePerspective(f.l, f.r, f.t, f.b, n, e[2] + this.world.far * 1.1 + Math.max(0, -this.fwd));
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }
  /* head: 両目の中点、half: 中点から右目への向き、eye: 片目用のときに使う目 */
  /* fwd: 景色の中へ進む距離（cm）。景色は動かさず、目と窓を進める */
  draw(head, half, eye, lens, fwd = 0) {
    const w = this.world; this.fwd = Math.min(Math.max(fwd, -w.back), w.front); 
    // 進むほど、目の通り道を鳥居の開口部の中央へ寄せる（梁や柱にぶつからないように）
    const p = w.aim ? Math.min(Math.max(this.fwd / w.aim.at, 0), 1) : 0, q = p * p * (3 - 2 * p);
    this.dx = w.aim ? (w.aim.x - head[0] * w.aim.keep) * q : 0; this.dy = w.aim ? (w.aim.y - head[1]) * q : 0;
    w.win.position.set(this.dx, this.dy, -this.fwd);
    if (this.scene.fog) { const o = Math.max(0, -this.fwd); this.scene.fog.near = w.fogNear + o; this.scene.fog.far = w.fogFar + o; }
    const g = this.depthGain, z = head[2], two = this.mode !== 'mono';
    this.r.info.reset();
    let k = 1;
    if (two) { this.ipdScale = comfortScale(2 * Math.hypot(...half), z, this.world.depth, this.cfg.stereo.comfortDeg) * this.eyeGap; k = Math.min(1.2, this.ipdScale); }
    const s = eye === 'right' ? 1 : eye === 'left' ? -1 : 0;
    const at = q => [(head[0] + half[0] * q) * g, (head[1] + half[1] * q) * g, z];
    if (two) { this.setCam(this.cams[0], at(-k)); this.setCam(this.cams[1], at(k)); } else this.setCam(this.cams[0], at(s));
    for (let i = 0; i < (two ? 2 : 1); i++) { this.r.setRenderTarget(this.rt[i]); this.r.render(this.scene, this.cams[i]); }
    this.r.setRenderTarget(null);
    const u = this.u; u.mode.value = MODES[this.mode];
    u.cm.value.set(this.Ws, this.Hs); u.px.value.set(this.dw, this.dh);
    // レンズの振り分けは、見え方の強さとは関係なく本当の目の位置で行う
    u.eL.value.set(head[0] - half[0], head[1] - half[1], z); u.eR.value.set(head[0] + half[0], head[1] + half[1], z);
    if (lens) { u.pitch.value = lens.pitchMm / 10; u.slant.value = Math.tan(lens.slantDeg * Math.PI / 180); u.gap.value = lens.gapMm / 10; u.lensOff.value = lens.offsetMm / 10; u.sub.value = { none: 0, rgb: 1, bgr: 2 }[lens.subpixel]; }
    this.r.render(this.post, this.pc);
  }
  update(dt) { this.t += dt; this.world.update(this.t); }
  setScale(s) { this.scale = s; this.fitTargets(); }
  dispose() { this.world && this.world.dispose(); this.rt.forEach(t => t.dispose()); this.mat.dispose(); this.quad.geometry.dispose(); this.r.dispose(); }
}
