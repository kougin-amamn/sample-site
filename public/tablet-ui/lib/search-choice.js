import { createChoiceGroup } from './choice-group.js';
import { el, uid } from './dom.js';

/* ひらがな・カタカナ・全角半角の違いを無視して探す */
export const normalize = (s) => s.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/\s+/g, '');

/* P07 検索つき一覧。検索しなくても一覧から選べる。options には kana を足せる */
export function createSearchChoice(host, { legend, options, value = null, name }) {
  const id = uid('search');
  const input = el('input', { class: 'tui-input', id, type: 'search', inputmode: 'search', autocomplete: 'off', enterkeyhint: 'done' });
  const count = el('p', { class: 'tui-hint', role: 'status' });
  const root = el('div', {}, el('label', { class: 'tui-label', for: id, text: '名前や読みで絞り込む' }), input, count);
  const group = createChoiceGroup(root, { name, legend, look: 'list', options, value });
  const index = options.map((o) => ({ o, key: normalize(`${o.label} ${o.kana ?? ''}`) }));
  const filter = () => {
    const q = normalize(input.value);
    const hit = index.filter((x) => x.key.includes(q)).map((x) => x.o);
    const chosen = options.find((o) => o.value === group.value);
    /* 選んだ物が絞り込みで消えないよう、先頭に残す */
    group.setOptions(chosen && !hit.includes(chosen) ? [chosen, ...hit] : hit);
    count.textContent = hit.length ? `${hit.length}件` : '見つかりません。別の言葉で探すか、欄を空にして一覧から選んでください。';
  };
  input.addEventListener('input', filter);
  count.textContent = `${options.length}件`;
  host.append(root);
  return { el: root, name, get value() { return group.value; }, set value(v) { group.value = v; }, setError: group.setError, focus: () => input.focus(), reset() { input.value = ''; filter(); group.reset(); }, destroy() { root.remove(); } };
}
