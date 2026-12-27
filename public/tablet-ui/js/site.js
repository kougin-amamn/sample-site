import { applyNumbers, decisions, json } from './store.js';

/* 全ページ共通。基準ページで決めた大きさを反映する */
export const ready = json('data/numbers.json').then((defs) => { applyNumbers(decisions().numbers, defs); return defs; });
export function showLoadError(e) {
  console.error(e);
  const p = document.createElement('p');
  p.className = 'load-error';
  p.setAttribute('role', 'alert');
  p.textContent = 'データを読み込めませんでした。通信を確かめて、ページを開き直してください。';
  document.querySelector('main').prepend(p);
}
ready.catch(showLoadError);
