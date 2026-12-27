import { fluidSize } from '../lib/fluid.js';

/* 決めた数値・採否・計測結果をこの端末に保存する。保存できない環境では開いている間だけ覚える */
const memory = new Map();
export function load(key, fallback) {
  if (memory.has(key)) return memory.get(key);
  try {
    const v = JSON.parse(localStorage.getItem(`tablet-ui:${key}`));
    if (v !== null && typeof v === typeof fallback && Array.isArray(v) === Array.isArray(fallback)) return v;
  } catch { /* 読めないときは初期値 */ }
  return fallback;
}
export function save(key, value) {
  memory.set(key, value);
  try { localStorage.setItem(`tablet-ui:${key}`, JSON.stringify(value)); return true; } catch { return false; }
}
const freshDecisions = () => ({ numbers: {}, ranges: {}, mode: {}, fixed: {}, rules: {} });
export function decisions() {
  const d = load('decisions', freshDecisions());
  return { numbers: { ...d.numbers }, ranges: { ...d.ranges }, mode: { ...d.mode }, fixed: { ...d.fixed }, rules: { ...d.rules } };
}
export const results = () => load('results', []);
export function addResult(r) { save('results', [...results(), { ...r, at: new Date().toISOString(), device: device() }].slice(-300)); }
export const device = () => ({ width: innerWidth, height: innerHeight, ratio: devicePixelRatio, touch: matchMedia('(any-pointer: coarse)').matches, agent: navigator.userAgent });

export async function json(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}
export function median(list) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
/* その項目の今の設定。以前の版で値だけを決めた項目は固定とみなす */
export function setting(item, d) {
  const value = d.numbers[item.id] ?? item.initial;
  const auto = Boolean(item.fluid) && (d.mode[item.id] ?? (item.id in d.numbers ? 'fixed' : 'auto')) === 'auto';
  return { auto, value, ...item.fluid, ...d.ranges[item.id] };
}
const fixedSize = (item, v) => (item.id.startsWith('font') ? `${v / 16}rem` : `${v}px`);
/* 決めた大きさを CSS の変数と値の組にする。固定にした項目は1つの値になる */
export function cssSizes(d, defs, { fixed = false } = {}) {
  const items = defs.groups.flatMap((g) => g.items);
  const width = (id) => d.numbers[id] ?? items.find((i) => i.id === id).initial;
  return items.filter((i) => i.cssVar).map((item) => {
    const s = setting(item, d);
    const name = item.fluid ? item.cssVar.replace('--ui-', '--ui-range-') : item.cssVar;
    return [name, s.auto && !fixed ? fluidSize({ min: s.min, max: s.max, from: width('fluid-from'), to: width('fluid-to') }) : fixedSize(item, s.value)];
  });
}
export function applyNumbers(d, defs) {
  cssSizes(d, defs).forEach(([name, value]) => document.documentElement.style.setProperty(name, value));
}
