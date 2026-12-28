import { createChoiceGroup, createFitList, createFitPanel, createFitScreen, createStepper, el, followViewport, renderReview, toast } from '../lib/tablet-ui.js';
import { ready, showLoadError } from './site.js';
import { json, load, save } from './store.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
const SIZES = [[1280, 800], [1024, 768], [768, 1024], [600, 960], [360, 740]];
const MODE_TEXT = { stack: '入力は全部並ぶ', tabs: '入力はタブで切り替え', scroll: '入力は中でスクロール' };

function start(s) {
  const targets = s.screenTargets;
  const blank = () => ({ result: null, findings: [], years: 5, memo: '', done: false });
  const records = new Map(targets.map((t) => [t.id, blank()]));
  const options = { overflow: 'auto', list: 'scroll', ...load('screen', {}) };
  let at = 0;
  const now = () => records.get(targets[at].id);
  const name = (list, v) => list.find((o) => o.value === v)?.label ?? '';

  /* 一覧 */
  const statusText = (r) => (r.done ? name(s.inspect, r.result) : r.result ? '入力中' : '未点検');
  const rows = targets.map((t, i) => el('li', {}, el('button', { type: 'button', onclick: () => { go(i); screen.show('input'); } }, el('b', { text: t.name }), el('small', { text: t.place }), el('span'))));
  const listPane = el('div', { class: 'tui-fit items' });
  const list = createFitList(listPane, { label: '点検する設備', items: rows, overflow: options.list, onpage: () => describe() });

  /* 入力。答えで項目が増減すると画面の組み方が変わってしまうため、異常の欄は消さずに押せなくする */
  const box = () => el('div');
  const [b1, b2, b3, b4] = [box(), box(), box(), box()];
  const result = createChoiceGroup(b1, { legend: '点検結果', options: s.inspect });
  result.el.style.setProperty('--tui-col', '7rem');
  const findings = createChoiceGroup(b2, { legend: '見つけた異常', hint: '「要確認」のときに選べます', type: 'checkbox', look: 'chip', options: s.findings, value: [] });
  const years = createStepper(b3, { label: '使用年数', unit: '年', min: 0, max: 30, value: 5, presets: [1, 5, 10, 15] });
  const memo = el('textarea', { class: 'tui-input', id: 'memo', rows: 2 });
  const addPhrase = (p) => { memo.value += (memo.value && !memo.value.endsWith('\n') ? '\n' : '') + p; keep(); };
  b4.append(el('label', { class: 'tui-label', for: 'memo', text: '補足（なくてもよい）' }), memo,
    el('div', { class: 'tui-row', style: 'margin-top:8px' }, s.phrases.map((p) => el('button', { class: 'tui-btn', type: 'button', text: p, onclick: () => addPhrase(p) }))));
  const title = el('h2', { class: 'now', tabindex: -1 });
  const inputPane = el('div', { class: 'tui-fit' }, title);
  const panel = createFitPanel(inputPane, { label: '入力する項目', overflow: options.overflow, onmode: () => describe(), sections: [
    { id: 'result', label: '結果', content: b1 }, { id: 'findings', label: '異常', content: b2 }, { id: 'years', label: '年数', content: b3 }, { id: 'memo', label: '補足', content: b4 }] });

  /* 確認 */
  const review = el('div');
  const summaryPane = el('div', { class: 'tui-fit' }, el('h2', { class: 'now', text: '入力した内容' }));
  const summary = createFitPanel(summaryPane, { label: '確認', overflow: 'scroll', sections: [{ id: 'all', label: '確認', content: review }] });

  const screen = createFitScreen($('body'), {
    panes: [{ id: 'list', label: '一覧', content: listPane }, { id: 'input', label: '入力', content: inputPane }, { id: 'summary', label: '確認', content: summaryPane }],
    arrangements: [
      { min: 960, name: '3列', columns: 'minmax(0, 3fr) minmax(0, 5fr) minmax(0, 3fr)', groups: [['list'], ['input'], ['summary']] },
      { min: 600, name: '2列', columns: 'minmax(0, 2fr) minmax(0, 3fr)', groups: [['list'], ['input', 'summary']] },
      { min: 0, name: '1列', columns: 'minmax(0, 1fr)', groups: [['list', 'input', 'summary']], first: 'input' }],
    onarrange: () => queueMicrotask(applyRule),
  });
  /* 列をタブで切り替えているときに中もタブにすると2段になるので、中はスクロールにする */
  function applyRule() {
    panel.overflow = screen.tabbed('input') ? 'scroll' : options.overflow;
    describe();
  }

  function describe() {
    if (!screen?.arrangement) return;
    const cols = { '3列': '3列に並ぶ', '2列': '2列。入力と確認はタブ', '1列': '1列。3つの画面をタブで切り替え' }[screen.arrangement.name];
    const text = `${cols}／${MODE_TEXT[panel.mode] ?? ''}`;
    if ($('how').textContent !== text) $('how').textContent = text;
  }

  function keep() {
    const r = now();
    r.result = result.value;
    r.findings = findings.value;
    r.years = years.value;
    r.memo = memo.value;
    paint();
  }
  const edit = (id) => () => { screen.show('input'); panel.show(id); };
  function paint() {
    const r = now();
    const bad = r.result === 'review';
    findings.disabled = !bad;
    rows.forEach((li, i) => {
      const b = li.firstChild;
      b.lastChild.textContent = statusText(records.get(targets[i].id));
      if (i === at) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
    renderReview(review, [{ label: '結果', value: name(s.inspect, r.result), onedit: edit('result') },
      ...(bad ? [{ label: '異常', value: r.findings.map((f) => name(s.findings, f)).join('、'), onedit: edit('findings') }] : []),
      { label: '年数', value: `${r.years}年`, onedit: edit('years') }, { label: '補足', value: r.memo, onedit: edit('memo') }]);
    panel.mark('result', r.result ? '済' : '');
    panel.mark('findings', bad && r.findings.length ? `${r.findings.length}` : '');
    panel.mark('memo', r.memo ? '済' : '');
    summary.layout();
    const n = [...records.values()].filter((x) => x.done).length;
    $('done').textContent = `${targets.length}件中 ${n}件済み`;
  }
  function go(i) {
    at = (i + targets.length) % targets.length;
    const r = now();
    result.reset(); findings.reset();
    result.value = r.result; findings.value = r.findings; years.value = r.years; memo.value = r.memo;
    title.replaceChildren(targets[at].name, el('small', { text: targets[at].place }));
    paint();
    list.show(at);
    panel.show('result');
  }
  inputPane.addEventListener('tui:change', keep);
  memo.addEventListener('input', keep);

  $('prev').addEventListener('click', () => go(at - 1));
  $('save').addEventListener('click', () => {
    const r = now();
    const problem = !r.result ? [result, 'result', '点検結果を選んでください'] : r.result === 'review' && !r.findings.length ? [findings, 'findings', '見つけた異常を選んでください'] : null;
    if (problem) {
      const [part, id, text] = problem;
      screen.show('input'); part.setError(text); panel.show(id); part.focus();
      return;
    }
    const was = at;
    const before = r.done;
    r.done = true;
    if (r.result !== 'review') r.findings = [];
    const order = targets.map((_, i) => (at + 1 + i) % targets.length);
    const next = order.find((i) => !records.get(targets[i].id).done);
    go(next ?? at);
    toast(next === undefined ? 'すべての設備を記録しました' : `${targets[was].name}（${targets[was].place}）を記録しました`, { action: '元に戻す', onaction: () => { r.done = before; go(was); } });
    if (next !== undefined) title.focus({ preventScroll: true });
  });

  /* 収め方の設定 */
  const dialog = el('dialog', { class: 'tui-dialog', 'aria-label': '収め方' });
  const body = el('div', { class: 'dialog-body' });
  const overflow = createChoiceGroup(body, { legend: '入力の項目が入りきらないとき', look: 'segment', value: options.overflow, options: [{ value: 'auto', label: '自動' }, { value: 'tabs', label: 'いつもタブ' }, { value: 'scroll', label: 'スクロール' }] });
  const note = el('p', { class: 'sub', style: 'margin:-8px 0 0', text: '自動は、全部入れば並べ、入らなければタブにします。1列の画面ではタブが2段にならないよう、中でスクロールします。' });
  body.append(note);
  const how = createChoiceGroup(body, { legend: '長い一覧', look: 'segment', value: options.list, options: [{ value: 'scroll', label: 'スクロール' }, { value: 'pages', label: 'ページ送り' }] });
  const size = createChoiceGroup(body, { legend: '画面の大きさを試す', look: 'segment', value: 'full', options: [] });
  body.append(el('p', { class: 'sub', style: 'margin:-8px 0 0', text: 'いまの画面より大きいものは選べません。' }));
  dialog.append(el('h2', { text: '収め方' }), body, el('div', { class: 'tui-row' }, el('button', { class: 'tui-btn', type: 'button', 'data-kind': 'primary', text: '閉じる', onclick: () => dialog.close() })));
  document.body.append(dialog);
  $('open').addEventListener('click', () => {
    size.setOptions([{ value: 'full', label: 'いっぱい' }, ...SIZES.map(([w, h]) => ({ value: `${w}x${h}`, label: `${w}×${h}`, disabled: w > innerWidth || h > innerHeight }))]);
    dialog.showModal();
  });
  overflow.el.addEventListener('tui:change', () => { options.overflow = overflow.value; save('screen', options); applyRule(); });
  how.el.addEventListener('tui:change', () => { options.list = how.value; save('screen', options); list.overflow = how.value; list.show(at); });
  function resize() {
    const [w, h] = size.value === 'full' || !size.value ? [] : size.value.split('x').map(Number);
    /* 画面を回したあとなど、選んだ大きさが入らなくなったら「いっぱい」に戻す */
    const ok = w && w <= innerWidth && h <= innerHeight;
    app.toggleAttribute('data-sized', Boolean(ok));
    app.style.width = ok ? `${w}px` : '';
    app.style.height = ok ? `${h}px` : '';
    if (!ok) size.value = 'full';
  }
  size.el.addEventListener('tui:change', resize);
  addEventListener('resize', resize);

  followViewport(app);
  /* 低い画面で文字を入れている間は、上の帯を隠して入力欄を広くする */
  const typing = () => app.toggleAttribute('data-typing', app.clientHeight < 480 && document.activeElement.matches('#memo, .tui-stepper input'));
  document.addEventListener('focusin', typing);
  document.addEventListener('focusout', () => setTimeout(() => { typing(); panel.layout(); }));
  new ResizeObserver(typing).observe(app);

  go(0);
  applyRule();
  /* 文字の形が後から読み込まれると高さが変わるので、測り直す */
  document.fonts.ready.then(() => { panel.layout(); list.layout(); });
}
ready.then(() => json('data/scenario.json')).then(start).catch(showLoadError);
