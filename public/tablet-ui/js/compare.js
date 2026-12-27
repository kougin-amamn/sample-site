import { confirmDialog, createChoiceGroup, createDependentChoice, createKeypad, createSearchChoice, createStepper, el } from '../lib/tablet-ui.js';
import { createMeter, seconds, summarize } from './meter.js';
import { ready, showLoadError } from './site.js';
import { addResult, json, median, results, save } from './store.js';

const $ = (id) => document.getElementById(id);
const setup = $('setup');
const arena = $('arena');
const SIZES = [36, 48, 56, 64, 72];
const TRIALS = { size: 12, choice: 5, number: 5 };
const SVG = 'http://www.w3.org/2000/svg';
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const shuffle = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
/* 途中で別のテストに移ったら、前のテストの続きを動かさないための番号 */
let run = 0;

function idle(text) {
  run += 1;
  arena.replaceChildren(el('p', { class: 'ask', text }));
}
function finished(text) { arena.replaceChildren(el('p', { class: 'ask', role: 'status', text })); drawResults(); }
const startButton = (text, onclick) => el('button', { class: 'tui-btn', type: 'button', 'data-kind': 'primary', text, onclick });

/* ---- S01 大きさと間隔 ---- */
function sizeRun(size, gap, id) {
  return new Promise((resolve) => {
    const shots = [];
    const times = [];
    let miss = 0;
    let target = null;
    let since = 0;
    const progress = el('p', { class: 'progress' });
    const buttons = Array.from({ length: 12 }, (_, i) => el('button', { type: 'button', tabindex: -1, text: String(i + 1), style: `width:${size}px;height:${size}px` }));
    const keys = el('div', { class: 'keys', style: `gap:${gap}px` }, buttons);
    const next = () => {
      const n = pick(buttons.filter((b) => b !== target));
      target?.removeAttribute('data-target');
      target = n;
      target.dataset.target = '';
      progress.textContent = `${size}px・間隔${gap}px　${shots.length + 1} / ${TRIALS.size}`;
      since = performance.now();
    };
    keys.addEventListener('pointerdown', (e) => {
      if (id !== run || !e.isPrimary) return;
      const b = target.getBoundingClientRect();
      const x = e.clientX - b.left - b.width / 2;
      const y = e.clientY - b.top - b.height / 2;
      const hit = Math.abs(x) <= size / 2 && Math.abs(y) <= size / 2;
      if (!hit) miss += 1;
      shots.push({ x: Math.round(x), y: Math.round(y), hit });
      times.push(performance.now() - since);
      if (shots.length === TRIALS.size) {
        addResult({ test: 'size', key: `${size}-${gap}`, label: `${size}px・間隔${gap}px`, size, gap, trials: TRIALS.size, miss, ms: Math.round(median(times)), shots });
        resolve();
      } else next();
    });
    arena.replaceChildren(el('p', { class: 'ask', text: '色のついた四角を、できるだけ早く押してください。' }), keys, progress);
    next();
  });
}
function sizeSetup() {
  const size = createChoiceGroup(setup, { legend: '大きさ（36pxは比較用）', look: 'segment', value: '48', options: SIZES.map((v) => ({ value: String(v), label: String(v) })) });
  const gap = createChoiceGroup(setup, { legend: '間隔', look: 'segment', value: '8', options: ['0', '8', '12', '16'].map((v) => ({ value: v, label: v })) });
  setup.append(
    startButton('全部の大きさを測る', async () => { const id = ++run; for (const s of shuffle(SIZES)) { await sizeRun(s, Number(gap.value), id); if (id !== run) return; } finished('5種類を測り終えました。下の記録で比べてください。'); }),
    el('button', { class: 'tui-btn', type: 'button', text: 'この大きさだけ測る', onclick: async () => { const id = ++run; await sizeRun(Number(size.value), Number(gap.value), id); if (id === run) finished('測り終えました。'); } }));
  idle('間隔を選んで始めてください。大きさの順番は毎回入れ替わります。1種類12回です。');
}

/* ---- 選び方・数 共通の進め方 ---- */
async function trials({ test, key, label, count, prompt, mount, needsConfirm }) {
  const id = ++run;
  const times = [];
  const totals = { taps: 0, keys: 0, keyboard: 0 };
  let miss = 0;
  for (let i = 0; i < count; i += 1) {
    const goal = prompt(i);
    const work = el('div');
    const ask = el('p', { class: 'ask' }, goal.before, el('b', { text: goal.name }), goal.after);
    const warn = el('p', { class: 'tui-error', role: 'alert' });
    arena.replaceChildren(ask, work, el('div', {}, warn, el('p', { class: 'progress', text: `${label}　${i + 1} / ${count}` })));
    const meter = createMeter(work);
    const since = performance.now();
    await new Promise((resolve) => {
      const judge = (value) => {
        if (id !== run) return;
        if (goal.ok(value)) resolve(); else { miss += 1; warn.textContent = `違います。${goal.name}${needsConfirm ? 'にしてください' : 'を選んでください'}`; }
      };
      mount(work, goal, judge);
      if (id !== run) resolve();
    });
    meter.stop();
    if (id !== run) return;
    times.push(performance.now() - since);
    const m = meter.read();
    Object.keys(totals).forEach((k) => { totals[k] += m[k]; });
    await new Promise((r) => { setTimeout(r, 250); });
    if (id !== run) return;
  }
  addResult({ test, key, label, trials: count, miss, ms: Math.round(median(times)), taps: totals.taps / count, keys: totals.keys / count, keyboard: totals.keyboard / count });
  finished('測り終えました。別の方法でも測って比べてください。');
}

/* ---- S02 選び方 ---- */
function choiceSetup(items, scenario) {
  const all = items.flatMap((c) => c.children);
  const sets = { 3: scenario.inspect, 8: items[1].children.slice(0, 8), 20: items[2].children, 100: all };
  const native = (h, options, judge) => {
    const s = el('select', { class: 'tui-input', 'aria-label': '候補' }, el('option', { value: '', text: '選んでください' }), options.map((o) => el('option', { value: o.value, text: o.label })));
    s.addEventListener('change', () => judge(s.value));
    h.append(s);
  };
  const group = (look) => (h, options, judge) => { createChoiceGroup(h, { legend: '候補', look, options }); h.addEventListener('tui:change', (e) => judge(e.detail.value)); };
  const methods = {
    select: { label: '標準のメニュー', fits: () => true, mount: native },
    list: { label: '縦の一覧', fits: () => true, mount: group('list') },
    tile: { label: 'タイル', fits: () => true, mount: group('tile') },
    segment: { label: '切り替え', fits: (n) => n <= 4, mount: group('segment') },
    category: { label: '分類から', fits: (n) => n === 100, mount: (h, o, judge) => { createDependentChoice(h, { parentLegend: '分類', childLegend: '品目', parents: items }); h.addEventListener('tui:change', (e) => e.detail.value && judge(e.detail.value)); } },
    search: { label: '検索つき一覧', fits: (n) => n >= 20, mount: (h, options, judge) => { createSearchChoice(h, { legend: '候補', options }); h.addEventListener('tui:change', (e) => judge(e.detail.value)); } },
  };
  const count = createChoiceGroup(setup, { legend: '候補の数', look: 'segment', value: '8', options: Object.keys(sets).map((n) => ({ value: n, label: `${n}件` })) });
  const method = createChoiceGroup(setup, { legend: '選び方', look: 'tile', value: 'tile', options: [] });
  const sync = () => { method.setOptions(Object.entries(methods).map(([value, m]) => ({ value, label: m.label, disabled: !m.fits(Number(count.value)) }))); const now = methods[method.value]; if (!now?.fits(Number(count.value))) method.value = 'tile'; };
  sync();
  if (!method.value) method.value = 'tile';
  count.el.addEventListener('tui:change', sync);
  setup.append(startButton('測り始める', () => {
    const n = Number(count.value);
    const m = methods[method.value];
    const order = shuffle(sets[n]);
    trials({ test: 'choice', key: `${n}-${method.value}`, label: `${n}件・${m.label}`, count: TRIALS.choice,
      prompt: (i) => { const g = order[i % order.length]; return { before: '「', name: g.label, after: '」を選んでください', ok: (v) => v === g.value }; },
      mount: (h, g, judge) => m.mount(h, sets[n], judge) });
  }));
  idle('候補の数と選び方を選んで始めてください。1回の計測で5つ選びます。');
}

/* ---- S03 数の入れ方 ---- */
function numberSetup() {
  const base = { label: '数量', unit: '個', min: 0, max: 100 };
  const slider = (h, value) => {
    const r = el('input', { class: 'tui-range', type: 'range', min: 0, max: 100, value, 'aria-label': 'おおよその数量' });
    h.append(r);
    const s = createStepper(h, { ...base, value });
    r.addEventListener('input', () => { s.value = Number(r.value); });
    s.el.addEventListener('tui:change', () => { r.value = s.value; });
    return s;
  };
  const methods = {
    keyboard: ['キーボード', (h, value) => createStepper(h, { ...base, value, buttons: false })],
    stepper: ['＋／−', (h, value) => createStepper(h, { ...base, value, editable: false })],
    preset: ['＋／−とよく使う数', (h, value) => createStepper(h, { ...base, value, editable: false, presets: [10, 20, 30, 50, 80] })],
    slider: ['つまみと微調整', slider],
    keypad: ['テンキー', (h) => createKeypad(h, { label: '数量', maxLength: 3 })],
  };
  const amount = createChoiceGroup(setup, { legend: '変える量', look: 'segment', value: 'small', options: [{ value: 'small', label: '少し' }, { value: 'large', label: '大きく' }] });
  const method = createChoiceGroup(setup, { legend: '入れ方', value: 'stepper', options: Object.entries(methods).map(([value, [label]]) => ({ value, label })) });
  setup.append(startButton('測り始める', () => {
    const [label, make] = methods[method.value];
    const small = amount.value === 'small';
    let from = 0;
    trials({ test: 'number', key: `${amount.value}-${method.value}`, label: `${small ? '少し' : '大きく'}・${label}`, count: TRIALS.number, needsConfirm: true,
      prompt: () => { from = small ? 3 + Math.floor(Math.random() * 6) : 1; const to = small ? from + pick([-3, -2, 2, 3]) : 21 + Math.floor(Math.random() * 78); return { before: `いま${from}個です。`, name: `${to}個`, after: 'にして「決定」を押してください', ok: (v) => Number(v) === to && v !== '' }; },
      mount: (h, g, judge) => { const part = make(h, from); h.append(el('div', { class: 'actions' }, el('button', { class: 'tui-btn', 'data-kind': 'primary', type: 'button', text: '決定', onclick: () => judge(part.value) }))); } });
  }));
  idle('変える量と入れ方を選んで始めてください。1回の計測で5問です。');
}

/* ---- 記録 ---- */
const notes = {
  size: '点は、四角の中心を基準にした触れた場所です。時間は中央値で、1種類12回の結果なので傾向として見てください。',
  choice: '時間は、課題が出てから正しく選ぶまでの中央値です。標準のメニューは端末の画面で選ぶため、その中で押した回数は含みません。',
  number: '時間は、課題が出てから正しい数で決定するまでの中央値です。',
};
function shotFigure(r) {
  const view = r.size + 56;
  const svg = document.createElementNS(SVG, 'svg');
  const add = (tag, attrs) => { const n = document.createElementNS(SVG, tag); Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v)); svg.append(n); };
  svg.setAttribute('viewBox', `${-view / 2} ${-view / 2} ${view} ${view}`);
  svg.setAttribute('width', view); svg.setAttribute('height', view); svg.setAttribute('aria-hidden', 'true');
  add('rect', { x: -r.size / 2, y: -r.size / 2, width: r.size, height: r.size, rx: 8, fill: 'var(--ui-selected)', stroke: 'var(--ui-accent)', 'stroke-width': 2 });
  const edge = view / 2 - 4;
  const clip = (v) => Math.max(-edge, Math.min(edge, v));
  r.shots.forEach((s) => add('circle', { cx: clip(s.x), cy: clip(s.y), r: 4, fill: s.hit ? 'var(--ui-mark)' : 'none', stroke: 'var(--ui-mark)', 'stroke-width': 2 }));
  return el('figure', {}, svg, el('figcaption', {}, `${r.size}px・間隔${r.gap}px`, el('br'), `はずれ ${r.miss} / ${r.trials}`));
}
let active = 'size';
function drawResults() {
  const rows = summarize(results().filter((r) => r.test === active));
  $('note').textContent = notes[active];
  const num = active === 'size';
  rows.sort((a, b) => (num ? a.gap - b.gap || a.size - b.size : a.label.localeCompare(b.label, 'ja', { numeric: true }) && (parseInt(a.key, 10) - parseInt(b.key, 10) || a.key.split('-')[0].localeCompare(b.key.split('-')[0]) || a.ms - b.ms)));
  $('shots').replaceChildren(...(num ? rows.map(shotFigure) : []));
  if (!rows.length) { $('table').replaceChildren(el('p', { text: 'まだ記録がありません。上で測ると、ここに並びます。' })); return; }
  const heads = ['条件', '回数', num ? 'はずれ' : '間違い', '時間', ...(num ? [] : ['押した回数', '文字入力'])];
  $('table').replaceChildren(el('table', {}, el('thead', {}, el('tr', {}, heads.map((h, i) => el('th', { scope: 'col', class: i ? 'num' : undefined, text: h })))),
    el('tbody', {}, rows.map((r) => el('tr', {}, el('td', { text: r.label }), [r.trials, r.miss, seconds(r.ms), ...(num ? [] : [`${r.taps.toFixed(1)}回`, r.keyboard ? `${r.keyboard.toFixed(1)}回` : 'なし'])].map((v) => el('td', { class: 'num', text: String(v) })))))),
    el('div', { class: 'actions' }, el('button', { class: 'tui-btn', type: 'button', 'data-kind': 'danger', text: 'このテストの記録を消す', onclick: async () => {
      if (await confirmDialog({ title: '記録を消しますか', body: 'このテストの記録をすべて消します。消した記録は戻せません。', ok: '記録を消す', danger: true })) { save('results', results().filter((r) => r.test !== active)); drawResults(); }
    } })));
}

ready.then(() => Promise.all([json('data/items.json'), json('data/scenario.json')])).then(([items, scenario]) => {
  const open = { size: sizeSetup, choice: () => choiceSetup(items, scenario), number: numberSetup };
  const from = location.hash.slice(1);
  if (from in open) active = from;
  const tabs = createChoiceGroup($('tests'), { legend: '比べるもの', look: 'segment', value: active, options: [{ value: 'size', label: '大きさと間隔' }, { value: 'choice', label: '選び方' }, { value: 'number', label: '数の入れ方' }] });
  const show = () => { setup.replaceChildren(); open[active](); drawResults(); };
  tabs.el.addEventListener('tui:change', () => { active = tabs.value; history.replaceState(null, '', `#${active}`); show(); });
  show();
}).catch(showLoadError);
