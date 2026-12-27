import { median } from './store.js';

/*
  操作の数え方。画面の中で起きた「押した回数」「キーを打った回数」「文字を入れる欄に入った回数」を数える。
  端末が出す選択メニューやキーボードの中の操作は、ページからは見えないので数えられない。
*/
export function createMeter(area) {
  let c;
  const reset = () => { c = { taps: 0, keys: 0, keyboard: 0 }; };
  const isText = (n) => n.matches?.('textarea, input:not([type="radio"], [type="checkbox"], [type="range"], [type="date"], [type="button"])') && !n.readOnly;
  const on = [['pointerdown', () => { c.taps += 1; }], ['input', (e) => { if (isText(e.target)) c.keys += 1; }], ['focusin', (e) => { if (isText(e.target)) c.keyboard += 1; }]];
  on.forEach(([t, f]) => area.addEventListener(t, f, true));
  reset();
  return { reset, read: () => ({ ...c }), stop: () => on.forEach(([t, f]) => area.removeEventListener(t, f, true)) };
}
export const seconds = (ms) => (ms === null || ms === undefined ? '—' : `${(ms / 1000).toFixed(ms < 9950 ? 2 : 1)}秒`);

/* 同じ条件の記録をまとめる。時間などは各回の中央値の中央値 */
export function summarize(rows) {
  const map = new Map();
  rows.forEach((r) => { map.set(r.key, [...(map.get(r.key) ?? []), r]); });
  const mid = (list, k) => median(list.map((r) => r[k] ?? 0));
  const sum = (list, k) => list.reduce((a, r) => a + r[k], 0);
  return [...map.values()].map((l) => ({ ...l[0], runs: l.length, trials: sum(l, 'trials'), miss: sum(l, 'miss'), ms: mid(l, 'ms'), taps: mid(l, 'taps'), keyboard: mid(l, 'keyboard'), scroll: mid(l, 'scroll'), shots: l.flatMap((r) => r.shots ?? []) }));
}
