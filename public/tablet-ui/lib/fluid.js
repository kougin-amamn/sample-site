/* 枠の幅 from で min、to で max になる大きさの式を作る。文字の拡大設定が効くよう rem で書く */
export function fluidSize({ min, max, from = 600, to = 1200 }) {
  const n = (v) => String(Number(v.toFixed(4)));
  if (min === max) return `${n(min / 16)}rem`;
  const slope = (max - min) / (to - from);
  return `clamp(${n(min / 16)}rem, ${n((min - slope * from) / 16)}rem + ${n(slope * 100)}cqi, ${n(max / 16)}rem)`;
}
