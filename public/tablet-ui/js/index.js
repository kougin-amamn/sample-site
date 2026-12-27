import { el } from '../lib/tablet-ui.js';
import { showLoadError } from './site.js';
import { decisions, json, results } from './store.js';

const SIZES = [36, 48, 56, 64, 72];
const out = document.getElementById('padResult');

document.getElementById('pads').append(...SIZES.map((size) => {
  const pad = el('button', { class: 'pad', type: 'button', 'aria-label': `${size}ピクセルの四角`, style: `width:${size}px;height:${size}px` });
  const record = (dx, dy) => {
    pad.append(el('span', { class: 'mark', 'aria-hidden': 'true', style: `left:${size / 2 + dx}px;top:${size / 2 + dy}px` }));
    if (pad.children.length > 8) pad.firstChild.remove();
    out.textContent = `${size}px の四角：中心から ${Math.round(Math.hypot(dx, dy))}px。端まで残り ${Math.max(0, Math.round(size / 2 - Math.max(Math.abs(dx), Math.abs(dy))))}px でした。`;
  };
  pad.addEventListener('click', (e) => {
    const box = pad.getBoundingClientRect();
    /* キーボードで押したときは座標がないので中心とみなす */
    if (e.detail === 0) record(0, 0); else record(e.clientX - box.left - size / 2, e.clientY - box.top - size / 2);
  });
  return el('figure', {}, pad, el('figcaption', { text: `${size}px` }));
}));

json('data/rules.json').then(({ groups }) => {
  const d = decisions();
  const all = groups.flatMap((g) => g.rules);
  const done = all.filter((r) => d.rules[r.id]?.decision).length;
  document.getElementById('nRules').textContent = `規定 ${all.length} 件のうち ${done} 件を決定`;
}).catch(showLoadError);
const n = results().length;
document.getElementById('nResults').textContent = n ? `記録 ${n} 件` : 'まだ記録がありません';
