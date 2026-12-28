import { el, uid } from './dom.js';
import { createTabs } from './tabs.js';

/*
  1画面に収めるための部品。どれも要素を作り直さず、見せ方だけを変えるので、
  向きを変えても入力した内容やフォーカスは残る。
*/

const TYPING = 'textarea, input:not([type="radio"], [type="checkbox"], [type="range"], [type="button"])';
/* 文字を入れている間はキーボードで高さが急に変わる。そのたびに並びを変えると入力欄を見失うので待つ */
const typingIn = (root) => root.contains(document.activeElement) && document.activeElement.matches(TYPING);

/* 中でスクロールする場所。上下に続きがあるときだけ端に印を出す */
export function createScrollBox(props = {}) {
  const inner = el('div', { class: 'tui-scroll-inner', ...props });
  const box = el('div', { class: 'tui-scroll' }, inner);
  const update = () => {
    box.toggleAttribute('data-above', inner.scrollTop > 2);
    box.toggleAttribute('data-below', inner.scrollTop + inner.clientHeight < inner.scrollHeight - 2);
  };
  inner.addEventListener('scroll', update, { passive: true });
  return { el: box, inner, update };
}

/*
  縦に並ぶ項目を、割り当てられた高さに収める。
  overflow: 'auto'   全部入れば並べる。入らなければタブ。タブの中でも長ければ、その中でスクロール
            'scroll' 入らなければ中でスクロール
            'tabs'   いつもタブ
  sections: [{ id, label, content }]
*/
export function createFitPanel(host, { label, sections, overflow = 'auto', onmode } = {}) {
  let rule = overflow;
  let mode = '';
  const scroll = createScrollBox();
  const parts = new Map(sections.map((s) => {
    const node = el('section', { class: 'tui-fit-section', id: uid('section') }, s.content);
    scroll.inner.append(node);
    return [s.id, node];
  }));
  const tabs = createTabs({ label, items: sections.map((s) => ({ ...s, panel: parts.get(s.id) })), onselect: () => { paint(); scroll.inner.scrollTop = 0; scroll.update(); } });
  const root = el('div', { class: 'tui-fit' }, tabs.el, scroll.el);

  function paint() {
    const on = mode === 'tabs';
    root.dataset.mode = mode;
    tabs.el.hidden = !on;
    parts.forEach((node, id) => {
      node.hidden = on && id !== tabs.value;
      if (on) { node.setAttribute('role', 'tabpanel'); node.setAttribute('aria-labelledby', tabs.idOf(id)); } else { node.removeAttribute('role'); node.removeAttribute('aria-labelledby'); }
    });
  }
  function layout() {
    if (!root.clientHeight) return;
    if (mode && typingIn(root)) { document.activeElement.scrollIntoView({ block: 'nearest' }); scroll.update(); return; }
    const before = mode;
    const held = [...parts].find(([, node]) => node.contains(document.activeElement))?.[0];
    /* いったん全部並べて、入りきるかを実際に測る */
    mode = 'stack';
    paint();
    if (rule === 'tabs') mode = 'tabs';
    else if (scroll.inner.scrollHeight > scroll.inner.clientHeight + 1) mode = rule === 'auto' ? 'tabs' : 'scroll';
    if (mode === 'tabs' && held) tabs.select(held); else paint();
    scroll.update();
    if (mode !== before) onmode?.(mode);
  }
  const watch = new ResizeObserver(layout);
  watch.observe(root);
  host.append(root);
  return {
    el: root,
    layout,
    get mode() { return mode; },
    set overflow(v) { rule = v; layout(); },
    mark: tabs.mark,
    /* その項目が見える状態にする。タブなら切り替え、並んでいればそこまで動かす */
    show(id) { if (mode === 'tabs') tabs.select(id); else parts.get(id).scrollIntoView({ block: 'nearest' }); scroll.update(); },
    destroy() { watch.disconnect(); root.remove(); },
  };
}

/*
  長い一覧を、割り当てられた高さに収める。
  overflow: 'scroll' 中でスクロール　'pages' 入る件数ずつページ送り
  items は li の配列。どれも同じ高さを前提にする
*/
export function createFitList(host, { label, items, overflow = 'scroll', onpage } = {}) {
  let rule = overflow;
  let page = 0;
  let per = items.length;
  const scroll = createScrollBox();
  const list = el('ul', { class: 'tui-fit-list', 'aria-label': label }, items);
  scroll.inner.append(list);
  const count = el('span', { role: 'status' });
  const move = (d) => { page += d; paint(); };
  const prev = el('button', { class: 'tui-btn', type: 'button', text: '前へ', onclick: () => move(-1) });
  const next = el('button', { class: 'tui-btn', type: 'button', text: '次へ', onclick: () => move(1) });
  const pager = el('div', { class: 'tui-pager' }, prev, count, next);
  const root = el('div', { class: 'tui-fit' }, scroll.el, pager);
  const pages = () => Math.ceil(items.length / per);

  function paint() {
    page = Math.min(Math.max(page, 0), pages() - 1);
    items.forEach((li, i) => { li.hidden = rule === 'pages' && Math.floor(i / per) !== page; });
    prev.setAttribute('aria-disabled', String(page === 0));
    next.setAttribute('aria-disabled', String(page === pages() - 1));
    count.textContent = `${page + 1} / ${pages()}`;
    scroll.update();
    onpage?.();
  }
  function layout() {
    if (!root.clientHeight) return;
    const top = page * per;
    pager.hidden = rule !== 'pages';
    items.forEach((li) => { li.hidden = false; });
    per = items.length;
    if (rule === 'pages') {
      const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
      const row = Math.max(...items.map((li) => li.offsetHeight));
      per = Math.max(1, Math.floor((scroll.inner.clientHeight + gap) / (row + gap)));
      page = Math.floor(top / per);
    }
    paint();
  }
  const watch = new ResizeObserver(layout);
  watch.observe(root);
  host.append(root);
  return {
    el: root,
    layout,
    get pages() { return rule === 'pages' ? pages() : 1; },
    set overflow(v) { rule = v; page = 0; layout(); },
    show(i) {
      if (rule === 'pages') { page = Math.floor(i / per); paint(); return; }
      const li = items[i];
      const box = scroll.inner;
      if (li.offsetTop < box.scrollTop) box.scrollTop = li.offsetTop;
      else if (li.offsetTop + li.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = li.offsetTop + li.offsetHeight - box.clientHeight;
      scroll.update();
    },
    destroy() { watch.disconnect(); root.remove(); },
  };
}

/*
  画面の列。幅が足りる並べ方のうち、最初のものを使う。1列に2つ以上入るときはタブで切り替える。
  panes: [{ id, label, content }]
  arrangements: [{ min: 1000, columns: '1fr 2fr 1fr', groups: [['list'], ['input'], ['summary']] }, ...] 最後は min: 0
*/
export function createFitScreen(host, { panes, arrangements, onarrange } = {}) {
  let current = null;
  let columns = [];
  const nodes = new Map(panes.map((p) => [p.id, el('div', { class: 'tui-screen-pane', id: uid('pane') }, p.content)]));
  const root = el('div', { class: 'tui-screen' }, [...nodes.values()]);
  function paint() {
    columns.forEach(({ ids, tabs }, i) => ids.forEach((id) => {
      const node = nodes.get(id);
      node.hidden = Boolean(tabs) && tabs.value !== id;
      node.style.gridArea = tabs ? `2 / ${i + 1}` : `1 / ${i + 1} / 3`;
      if (tabs) { node.setAttribute('role', 'tabpanel'); node.setAttribute('aria-labelledby', tabs.idOf(id)); } else { node.removeAttribute('role'); node.removeAttribute('aria-labelledby'); }
    }));
  }
  function arrange() {
    const next = arrangements.find((a) => root.clientWidth >= a.min);
    if (!root.clientWidth || next === current) return;
    const shown = columns.flatMap((c) => (c.tabs ? [c.tabs.value] : []));
    const held = [...nodes].find(([, n]) => n.contains(document.activeElement))?.[0];
    columns.forEach((c) => c.tabs?.el.remove());
    current = next;
    root.style.gridTemplateColumns = next.columns;
    columns = next.groups.map((ids, i) => {
      if (ids.length < 2) return { ids };
      const items = ids.map((id) => ({ id, label: panes.find((p) => p.id === id).label, panel: nodes.get(id) }));
      const tabs = createTabs({ label: '画面の切り替え', items, value: ids.includes(held) ? held : ids.find((id) => shown.includes(id)) ?? next.first ?? ids[0], onselect: paint });
      tabs.el.style.gridArea = `1 / ${i + 1}`;
      root.prepend(tabs.el);
      return { ids, tabs };
    });
    paint();
    onarrange?.(next);
  }
  const watch = new ResizeObserver(arrange);
  host.append(root);
  watch.observe(root);
  arrange();
  return {
    el: root,
    get arrangement() { return current; },
    /* そのペインが別の画面とタブで切り替わる状態か */
    tabbed: (id) => Boolean(columns.find((c) => c.ids.includes(id))?.tabs),
    show(id) { columns.find((c) => c.ids.includes(id))?.tabs?.select(id); },
    destroy() { watch.disconnect(); root.remove(); },
  };
}

/*
  画面の高さに合わせ続ける。ソフトウェアキーボードが出ると、見えている高さまで縮める。
  指で拡大している間は見えている範囲が変わるだけなので何もしない。
*/
export function followViewport(node) {
  const view = window.visualViewport;
  if (!view) return () => {};
  const update = () => {
    if (Math.abs(view.scale - 1) > 0.01) return;
    const covered = window.innerHeight - view.height > 80;
    node.style.setProperty('--tui-view-height', covered ? `${view.height}px` : '100dvh');
    node.style.setProperty('--tui-view-top', covered ? `${view.offsetTop}px` : '0px');
  };
  view.addEventListener('resize', update);
  view.addEventListener('scroll', update);
  update();
  return () => { view.removeEventListener('resize', update); view.removeEventListener('scroll', update); };
}
