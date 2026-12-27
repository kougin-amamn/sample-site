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
const freshDecisions = () => ({ numbers: {}, fixed: {}, rules: {} });
export function decisions() {
  const d = load('decisions', freshDecisions());
  return { numbers: { ...d.numbers }, fixed: { ...d.fixed }, rules: { ...d.rules } };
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
/* 決めた大きさを CSS に反映する。文字だけは端末の文字サイズ設定が効くよう rem にする */
export function applyNumbers(numbers, defs) {
  for (const { id, cssVar } of defs.groups.flatMap((g) => g.items)) {
    if (!cssVar) continue;
    const v = numbers[id];
    if (Number.isFinite(v)) document.documentElement.style.setProperty(cssVar, id.startsWith('font') ? `${v / 16}rem` : `${v}px`);
    else document.documentElement.style.removeProperty(cssVar);
  }
}
