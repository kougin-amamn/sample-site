import { createChoiceGroup } from './choice-group.js';
import { el, emitChange, uid } from './dom.js';

/* C06 分類→品目の2段選択。親を変えたとき、新しい候補にない子の選択は外す */
export function createDependentChoice(host, { name = uid('dependent'), parentLegend, childLegend, parents, value = null, childColumn = '11rem' }) {
  const parentOf = (v) => parents.find((p) => p.children.some((c) => c.value === v));
  const root = el('div', { class: 'tui-stack' });
  const parent = createChoiceGroup(root, { legend: parentLegend, look: 'segment', options: parents.map(({ value: v, label }) => ({ value: v, label })), value: parentOf(value)?.value ?? null });
  const child = createChoiceGroup(root, { legend: childLegend, options: [], value: null });
  child.el.style.setProperty('--tui-col', childColumn);
  function sync() {
    const p = parents.find((x) => x.value === parent.value);
    child.setOptions(p ? p.children : []);
    child.el.hidden = !p;
  }
  root.addEventListener('tui:change', (e) => {
    if (e.target === root) return;
    e.stopPropagation();
    const before = child.value;
    if (e.target === parent.el) sync();
    if (e.target === child.el || before !== child.value) emitChange(root, name, child.value);
  });
  sync();
  child.value = value;
  host.append(root);
  return {
    el: root, name,
    get value() { return child.value; },
    set value(v) { parent.value = parentOf(v)?.value ?? null; sync(); child.value = v; },
    setError(m) { (parent.value ? child : parent).setError(m); },
    focus() { (parent.value ? child : parent).focus(); },
    reset() { this.value = value; parent.setError(''); child.setError(''); },
    destroy() { root.remove(); },
  };
}
