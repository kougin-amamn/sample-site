import { bindConditional, confirmDialog, createChoiceGroup, createDependentChoice, createHistory, createStepper, el, renderReview, runBusy, toast } from '../lib/tablet-ui.js';
import { createMeter, seconds, summarize } from './meter.js';
import { ready, showLoadError } from './site.js';
import { addResult, json, median, results, save } from './store.js';

const $ = (id) => document.getElementById(id);
const MODES = { classic: '従来のフォーム', tap: 'タップ中心' };
const DAYS = { today: '今日', yesterday: '昨日' };
const iso = (day) => { const d = new Date(); if (day === 'yesterday') d.setDate(d.getDate() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function start(items, s) {
  const names = new Map(items.flatMap((c) => c.children).map((i) => [i.value, i.label]));
  const label = (list, v) => list.find((o) => o.value === v)?.label ?? '';
  const history = createHistory('tablet-ui:returns', { limit: 4 });
  const screen = $('screen');
  let onsave = null; /* 計測中だけ入る。保存した内容を課題と照らす */
  let mode = 'tap';
  let session = null;

  const describe = (v) => [['品目', names.get(v.item) ?? ''], ['数量', v.count ? `${v.count}個` : ''], ['状態', label(s.results, v.result)], ...(v.result && v.result !== 'ok' ? [['理由', label(s.reasons, v.reason)]] : []), ['返却日', v.day ? DAYS[v.day] ?? v.day : '']];

  /* 比べる相手。標準の部品をそのまま縦に並べた、よくあるフォーム */
  function classic() {
    const options = (list) => [el('option', { value: '', text: '選択してください' }), ...list.map((o) => el('option', { value: o.value, text: o.label }))];
    const item = el('select', { name: 'item', required: true }, el('option', { value: '', text: '選択してください' }), items.map((c) => el('optgroup', { label: c.label }, c.children.map((o) => el('option', { value: o.value, text: o.label })))));
    const count = el('input', { name: 'count', type: 'number', min: 1, max: 200, required: true, inputmode: 'numeric' });
    const result = el('select', { name: 'result', required: true }, options(s.results));
    const reason = el('select', { name: 'reason' }, options(s.reasons));
    const day = el('input', { name: 'day', type: 'date', required: true });
    const message = el('p', { class: 'tui-error', role: 'alert' });
    const form = el('form', { class: 'classic' }, el('label', {}, '品目', item), el('label', {}, '数量（個）', count), el('label', {}, '状態', result), el('label', {}, '理由（正常以外のとき）', reason), el('label', {}, '返却日', day), message, el('button', { type: 'submit', text: '保存' }));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const dayKey = Object.keys(DAYS).find((k) => iso(k) === day.value) ?? day.value;
      const v = { item: item.value, count: Number(count.value), result: result.value, reason: result.value === 'ok' ? null : reason.value || null, day: dayKey };
      if (v.result !== 'ok' && !v.reason) { message.textContent = '理由を選んでください'; reason.focus(); return; }
      const wrong = onsave?.(v);
      if (wrong) { message.textContent = wrong; return; }
      message.textContent = '';
      form.reset();
      if (!onsave) toast('保存しました');
    });
    screen.replaceChildren(el('div', { class: 'panel' }, form));
  }

  function tap() {
    const main = el('div', { class: 'tui-pane tui-stack' });
    const recentBox = el('div');
    const recentIds = history.recent.filter((i) => names.has(i));
    const recent = recentIds.length ? createChoiceGroup(recentBox, { legend: '最近の品目', look: 'chip', options: recentIds.map((i) => ({ value: i, label: names.get(i) })) }) : null;
    if (recent) main.append(recentBox);
    const item = createDependentChoice(main, { parentLegend: '品目の分類', childLegend: '品目', parents: items, childColumn: '10rem' });
    const count = createStepper(main, { label: '数量', unit: '個', min: 1, max: 200, value: 1, presets: [5, 10, 20, 50] });
    const result = createChoiceGroup(main, { legend: '返却時の状態', options: s.results });
    const why = el('fieldset', { class: 'tui-field' });
    const reason = createChoiceGroup(why, { legend: '理由', look: 'chip', options: s.reasons });
    main.append(why);
    const cond = bindConditional(main, why, () => result.value && result.value !== 'ok');
    const day = createChoiceGroup(main, { legend: '返却日', look: 'segment', value: 'today', options: Object.entries(DAYS).map(([value, l]) => ({ value, label: l })) });
    const read = () => ({ item: item.value, count: count.value, result: result.value, reason: cond.active ? reason.value : null, day: day.value });
    const summary = el('div');
    const message = el('p', { class: 'tui-error', role: 'alert' });
    const parts = { 品目: item, 数量: count, 状態: result, 理由: reason, 返却日: day };
    const goTo = (part) => { part.el.scrollIntoView({ block: 'center' }); part.focus(); };
    const paint = () => renderReview(summary, describe(read()).map(([l, value]) => ({ label: l, value, onedit: () => goTo(parts[l]) })));
    main.addEventListener('tui:change', (e) => {
      if (recent && e.target === recent.el) item.value = recent.value;
      if (recent && e.target === item.el) recent.value = item.value;
      message.textContent = '';
      item.setError('');
      paint();
    });
    const store = el('button', { class: 'tui-btn', type: 'button', 'data-kind': 'primary', text: '保存する' });
    store.addEventListener('click', () => {
      const v = read();
      const missing = [[item, v.item, '品目を選んでください'], [result, v.result, '状態を選んでください'], [reason, !cond.active || v.reason, '理由を選んでください']].filter((x) => !x[1]);
      if (missing.length) { missing.forEach(([p, , m]) => p.setError(m)); goTo(missing[0][0]); return; }
      const finish = () => {
        const wrong = onsave?.(v);
        if (wrong) { message.textContent = wrong; return; }
        history.push(v.item);
        const wasMeasuring = Boolean(onsave);
        tap();
        if (!wasMeasuring) { screen.scrollIntoView({ block: 'start' }); toast('保存しました'); }
      };
      /* 計測中は両方の画面の条件をそろえるため、保存の待ち時間を入れない */
      if (onsave) finish(); else runBusy(store, '保存しています', () => new Promise((r) => { setTimeout(r, 600); })).then(finish);
    });
    const side = el('div', { class: 'tui-pane', style: 'position:sticky;top:80px' }, el('h3', { text: '記録する内容' }), summary, message, el('div', { class: 'actions', 'data-pos': 'wide' }, store));
    paint();
    screen.replaceChildren(el('div', { class: 'tui-frame' }, el('div', { class: 'tui-panes', 'data-layout': 'supporting' }, main, side)));
  }
  const draw = () => (mode === 'classic' ? classic() : tap());

  function endSession() { session?.stop(); session = null; onsave = null; $('task').hidden = true; }

  function measure() {
    endSession();
    const tasks = s.tasks.map((t) => [Math.random(), t]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const times = [];
    let miss = 0;
    let i = 0;
    let since = 0;
    let scrolled = 0;
    let y = scrollY;
    const onscroll = () => { scrolled += Math.abs(scrollY - y); y = scrollY; };
    const meter = createMeter(screen);
    addEventListener('scroll', onscroll);
    session = { stop() { meter.stop(); removeEventListener('scroll', onscroll); } };
    const show = () => {
      $('task').hidden = false;
      $('task').replaceChildren(el('h2', { text: `課題 ${i + 1} / ${tasks.length}` }), el('dl', { class: 'order-card' }, describe(tasks[i]).map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', { text: v })))),
        el('div', { class: 'actions' }, el('button', { class: 'tui-btn', type: 'button', text: '計測をやめる', onclick: () => { endSession(); draw(); } })));
      $('task').scrollIntoView({ block: 'start' });
      y = scrollY;
      since = performance.now();
    };
    onsave = (v) => {
      const want = describe(tasks[i]);
      const got = new Map(describe(v));
      const wrong = want.filter(([k, x]) => got.get(k) !== x).map(([k]) => k);
      if (wrong.length) { miss += 1; return `課題と違います：${wrong.join('、')}`; }
      times.push(performance.now() - since);
      i += 1;
      if (i < tasks.length) { queueMicrotask(show); return ''; }
      const m = meter.read();
      const n = tasks.length;
      addResult({ test: 'workflow', key: mode, label: MODES[mode], trials: n, miss, ms: Math.round(median(times)), taps: m.taps / n, keys: m.keys / n, keyboard: m.keyboard / n, scroll: scrolled / innerHeight / n });
      queueMicrotask(() => { endSession(); draw(); drawResults(); $('wr').scrollIntoView(); toast('3件の計測が終わりました'); });
      return '';
    };
    draw();
    show();
  }

  function drawResults() {
    const rows = summarize(results().filter((r) => r.test === 'workflow'));
    const box = $('table');
    if (!rows.length) { box.replaceChildren(el('p', { text: 'まだ記録がありません。上の「3件の課題で測る」を押すと始まります。' })); return; }
    const heads = ['画面', '件数', '間違い', '1件の時間', '押した回数', '文字入力', 'スクロール'];
    box.replaceChildren(el('table', {}, el('thead', {}, el('tr', {}, heads.map((h, i) => el('th', { scope: 'col', class: i ? 'num' : undefined, text: h })))),
      el('tbody', {}, rows.map((r) => el('tr', {}, [r.label, r.trials, r.miss, seconds(r.ms), `${r.taps.toFixed(1)}回`, r.keyboard ? `${r.keyboard.toFixed(1)}回` : 'なし', `${r.scroll.toFixed(1)}画面`].map((v, i) => el('td', { class: i ? 'num' : undefined, text: String(v) })))))),
      el('p', { class: 'sub', text: '時間は1件あたりの中央値、ほかは1件あたりの平均です。標準のメニューやカレンダーの中で押した回数は、ページから見えないため含みません。先に使った画面は不慣れなぶん遅くなるので、順番を入れ替えてもう一度測ってください。' }),
      el('div', { class: 'actions' }, el('button', { class: 'tui-btn', type: 'button', 'data-kind': 'danger', text: '記録を消す', onclick: async () => { if (await confirmDialog({ title: '記録を消しますか', body: '実用例の記録をすべて消します。消した記録は戻せません。', ok: '記録を消す', danger: true })) { save('results', results().filter((r) => r.test !== 'workflow')); drawResults(); } } })));
  }

  const picker = createChoiceGroup($('mode'), { legend: '使う画面', look: 'segment', value: mode, options: Object.entries(MODES).map(([value, l]) => ({ value, label: l })) });
  picker.el.addEventListener('tui:change', () => { endSession(); mode = picker.value; draw(); });
  $('mode').append(el('div', { class: 'tui-row' }, el('button', { class: 'tui-btn', type: 'button', text: '3件の課題で測る', onclick: measure })));
  draw();
  drawResults();
}
ready.then(() => Promise.all([json('data/items.json'), json('data/scenario.json')])).then(([i, s]) => start(i, s)).catch(showLoadError);
