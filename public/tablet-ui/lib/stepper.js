import { el, emitChange, uid } from './dom.js';

const HOLD_DELAY = 450;
const HOLD_EVERY = 90;

/* C04 数の入力。＋／−、長押しの連続変更、よく使う数、直接入力のどれでも同じ値を変える */
export function createStepper(host, { name = uid('number'), label, min = 0, max = 100, step = 1, value = min, presets = [], unit = '', editable = true, buttons = true } = {}) {
  const id = uid('step');
  const initial = value;
  let current = value;
  const input = el('input', { class: 'tui-input', id, type: 'text', inputmode: 'numeric', autocomplete: 'off', readonly: !editable, 'aria-describedby': `${id}-e` });
  const minus = el('button', { class: 'tui-btn', type: 'button', 'aria-label': `${label}を減らす`, text: '−' });
  const plus = el('button', { class: 'tui-btn', type: 'button', 'aria-label': `${label}を増やす`, text: '＋' });
  const error = el('p', { class: 'tui-error', role: 'alert', id: `${id}-e` });
  const presetRow = presets.length ? el('div', { class: 'tui-row tui-presets' }, presets.map((p) =>
    el('button', { class: 'tui-btn', type: 'button', text: `${p}${unit}`, onclick: () => change(p) }))) : null;
  const root = el('div', { class: 'tui-field' },
    el('label', { class: 'tui-label', for: id, text: unit ? `${label}（${unit}）` : label }),
    buttons ? el('div', { class: 'tui-stepper' }, minus, input, plus) : input, presetRow, error);

  const clamp = (n) => Math.min(max, Math.max(min, n));
  function show() {
    input.value = current ?? '';
    /* 端の値では押せないことを示す。disabled にするとフォーカスが飛ぶため使わない */
    minus.setAttribute('aria-disabled', String(current !== null && current <= min));
    plus.setAttribute('aria-disabled', String(current !== null && current >= max));
  }
  function change(n) {
    const next = clamp(n);
    error.textContent = '';
    if (next !== current) { current = next; show(); emitChange(root, name, current); } else show();
  }
  const bump = (dir) => change((current ?? min - (dir > 0 ? step : 0)) + dir * step);

  function hold(button, dir) {
    let timer = 0;
    let held = false;
    const stop = () => { clearTimeout(timer); timer = 0; };
    button.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      held = false;
      const tick = () => { held = true; bump(dir); timer = setTimeout(tick, HOLD_EVERY); };
      timer = setTimeout(tick, HOLD_DELAY);
    });
    ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach((t) => button.addEventListener(t, stop));
    button.addEventListener('contextmenu', (e) => e.preventDefault());
    button.addEventListener('click', (e) => { if (held && e.detail) { held = false; return; } bump(dir); });
  }
  hold(minus, -1);
  hold(plus, 1);
  input.addEventListener('focus', () => { if (editable) input.select(); });
  input.addEventListener('change', () => {
    const text = input.value.normalize('NFKC').trim();
    if (!/^-?\d+$/.test(text)) { error.textContent = `${min}〜${max} の数字で入力してください`; show(); return; }
    const n = Number(text);
    change(n);
    if (n !== clamp(n)) error.textContent = `${min}〜${max} の範囲に直しました`;
  });
  show();
  host.append(root);
  return {
    el: root,
    name,
    get value() { return current; },
    set value(v) { current = v === null ? null : clamp(v); show(); },
    setError(m) { error.textContent = m; },
    focus() { input.focus(); },
    reset() { current = initial; error.textContent = ''; show(); },
    destroy() { root.remove(); },
  };
}
