import { el, uid } from './dom.js';

/*
  タブの見出し。中身の要素は動かさず、見せる・隠すだけを onselect に任せる。
  左右の矢印キーで移れる。mark(id, text) で見出しに印（件数や「済」）を付けられる。
*/
export function createTabs({ label, items, value = items[0].id, onselect }) {
  let current = value;
  const list = el('div', { class: 'tui-tabs', role: 'tablist', 'aria-label': label });
  const tabs = new Map(items.map((item) => {
    const mark = el('span', { class: 'tui-tab-mark' });
    const tab = el('button', { class: 'tui-tab', type: 'button', role: 'tab', id: uid('tab'), 'aria-controls': item.panel?.id, onclick: () => select(item.id, true) }, item.label, mark);
    list.append(tab);
    return [item.id, { tab, mark }];
  }));
  function paint() {
    tabs.forEach(({ tab }, id) => { tab.setAttribute('aria-selected', String(id === current)); tab.tabIndex = id === current ? 0 : -1; });
  }
  function select(id, byUser = false) {
    current = id;
    paint();
    onselect?.(id, byUser);
  }
  list.addEventListener('keydown', (e) => {
    const ids = items.map((i) => i.id);
    const at = ids.indexOf(current);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: ids.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    select(ids[(to + ids.length) % ids.length], true);
    tabs.get(current).tab.focus();
  });
  paint();
  return {
    el: list,
    get value() { return current; },
    select,
    idOf: (id) => tabs.get(id).tab.id,
    mark(id, text) { tabs.get(id).mark.textContent = text; },
  };
}
