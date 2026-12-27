import { el, emitChange, uid } from './dom.js';

/*
  C02 単一選択・C03 複数選択・C08 画像選択
  options: [{ value, label, note?, image?, disabled? }]
  type: 'radio' | 'checkbox'   look: 'tile' | 'list' | 'segment' | 'chip' | 'image'
  exclusive: ほかと同時に選べない値（「該当なし」など）
  value: 単一選択は文字列または null、複数選択は文字列の配列
*/
export function createChoiceGroup(host, { name = uid('choice'), legend, hint, type = 'radio', look = 'tile', options = [], value = null, exclusive = [], hideLegend = false } = {}) {
  const box = el('div', { class: 'tui-choices', 'data-look': look });
  const error = el('p', { class: 'tui-error', role: 'alert', id: uid('err') });
  const field = el('fieldset', { class: 'tui-field' },
    legend && el('legend', { text: legend, class: hideLegend ? 'visually-hidden' : undefined }),
    hint && el('p', { class: 'tui-hint', text: hint }), box, error);
  /* 同じ name のラジオが画面に2組あっても混ざらないよう、組ごとに名前を分ける */
  const inputName = uid(name);
  const initial = value;

  function picture(o) {
    const holder = el('span', { class: 'tui-choice-image', 'aria-hidden': 'true' });
    const img = el('img', { src: o.image, alt: '' });
    img.addEventListener('error', () => { holder.dataset.missing = ''; holder.textContent = '画像なし'; });
    holder.append(img);
    return holder;
  }
  function render(list) {
    box.replaceChildren(...list.map((o) => el('label', { class: 'tui-choice' },
      el('input', { type, name: inputName, value: o.value, disabled: o.disabled }),
      look === 'image' && picture(o),
      el('span', {}, o.label, o.note && el('small', { text: o.note })))));
  }
  const inputs = () => [...box.querySelectorAll('input')];
  function read() {
    const on = inputs().filter((i) => i.checked).map((i) => i.value);
    return type === 'radio' ? on[0] ?? null : on;
  }
  function write(v) {
    const set = new Set(Array.isArray(v) ? v : v === null || v === undefined ? [] : [String(v)]);
    inputs().forEach((i) => { i.checked = set.has(i.value); });
  }
  function onChange(e) {
    if (type === 'checkbox' && e.target.checked) {
      const alone = exclusive.includes(e.target.value);
      inputs().forEach((i) => { if (i !== e.target && (alone || exclusive.includes(i.value))) i.checked = false; });
    }
    api.setError('');
    emitChange(field, name, read());
  }
  const api = {
    el: field,
    name,
    get value() { return read(); },
    set value(v) { write(v); },
    /* 候補を入れ替える。新しい候補にない値は未選択に戻る */
    setOptions(list) { const keep = read(); render(list); write(keep); },
    setError(message) {
      error.textContent = message;
      field.toggleAttribute('data-invalid', Boolean(message));
      if (message) field.setAttribute('aria-describedby', error.id); else field.removeAttribute('aria-describedby');
    },
    set disabled(v) { field.disabled = v; },
    focus() { (inputs().find((i) => i.checked) ?? inputs()[0])?.focus(); },
    reset() { write(initial); api.setError(''); },
    destroy() { box.removeEventListener('change', onChange); field.remove(); },
  };
  box.addEventListener('change', onChange);
  render(options);
  write(value);
  host.append(field);
  return api;
}
