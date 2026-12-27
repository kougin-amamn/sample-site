import { el, emitChange, uid } from './dom.js';

/* 大型テンキー。番号の先頭のゼロを落とさないよう、値は文字列のまま扱う */
export function createKeypad(host, { name = uid('keypad'), label, maxLength = 8, value = '', empty = '未入力' } = {}) {
  let current = value;
  const out = el('output', { 'data-empty': empty, 'aria-live': 'polite' });
  const key = (text, action, word) => el('button', { class: 'tui-btn', type: 'button', text, 'data-word': word, onclick: action });
  const set = (v) => { current = v.slice(0, maxLength); out.textContent = current; emitChange(root, name, current); };
  const root = el('div', { class: 'tui-keypad', role: 'group', 'aria-label': label },
    el('span', { class: 'tui-label', text: label }), out,
    el('div', { class: 'tui-keypad-keys' },
      ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => key(n, () => set(current + n))),
      key('全部消す', () => set(''), true), key('0', () => set(`${current}0`)), key('1つ消す', () => set(current.slice(0, -1)), true)));
  root.addEventListener('keydown', (e) => {
    if (/^\d$/.test(e.key)) set(current + e.key);
    else if (e.key === 'Backspace') { e.preventDefault(); set(current.slice(0, -1)); }
  });
  out.textContent = current;
  host.append(root);
  return {
    el: root, name,
    get value() { return current; },
    set value(v) { current = String(v ?? '').slice(0, maxLength); out.textContent = current; },
    reset() { current = value; out.textContent = current; },
    destroy() { root.remove(); },
  };
}
