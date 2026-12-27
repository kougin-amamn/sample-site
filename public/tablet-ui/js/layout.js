import { bindConditional, createChoiceGroup, el, renderReview, toast } from '../lib/tablet-ui.js';
import { ready, showLoadError } from './site.js';
import { cssSizes, decisions, json } from './store.js';

const $ = (id) => document.getElementById(id);
const frame = $('frame');
const stage = $('stage');
const FRAME_EDGE = 30; /* 枠線と内側の余白 */
const button = (text, onclick, kind, cls = '') => el('button', { class: `tui-btn ${cls}`, type: 'button', 'data-kind': kind, text, onclick });

function start(s, defs) {
  /* 並べ方を変えても同じ内容を使うため、入力はここに1つだけ持つ */
  const records = Object.fromEntries(s.targets.map((t) => [t.id, { result: null, findings: [], memo: '' }]));
  const state = { current: s.targets[0].id, view: 'list', step: 0, layout: 'list-detail', pos: 'right' };
  const target = () => s.targets.find((t) => t.id === state.current);
  const labelOf = (list, v) => list.find((o) => o.value === v)?.label ?? '';
  const statusText = (id) => labelOf(s.inspect, records[id].result) || '未点検';
  const doneCount = () => s.targets.filter((t) => records[t.id].result).length;
  const step = (dir) => { const i = s.targets.findIndex((t) => t.id === state.current); state.current = s.targets[(i + dir + s.targets.length) % s.targets.length].id; };
  const nextOpen = () => {
    const i = s.targets.findIndex((t) => t.id === state.current);
    const order = [...s.targets.slice(i + 1), ...s.targets.slice(0, i + 1)];
    return order.find((t) => !records[t.id].result);
  };
  const actions = (...nodes) => el('div', { class: 'actions', 'data-pos': state.pos }, nodes);

  function form(host, onchange = () => {}) {
    const r = records[state.current];
    const box = el('div', { class: 'tui-stack' });
    const result = createChoiceGroup(box, { legend: '点検結果', options: s.inspect, value: r.result });
    const more = el('fieldset', { class: 'tui-field tui-stack' });
    const findings = createChoiceGroup(more, { legend: '見つけた異常', hint: 'いくつでも選べます', type: 'checkbox', look: 'chip', options: s.findings, value: r.findings });
    const memo = el('input', { class: 'tui-input', id: 'memo', type: 'text', autocomplete: 'off', value: r.memo });
    more.append(el('div', {}, el('label', { class: 'tui-label', for: 'memo', text: '補足（なくてもよい）' }), memo));
    box.append(more);
    bindConditional(box, more, () => result.value === 'review');
    const keep = () => { Object.assign(r, { result: result.value, findings: findings.value, memo: memo.value }); onchange(); };
    box.addEventListener('tui:change', keep);
    box.addEventListener('input', keep);
    host.append(box);
    return result;
  }
  function targetList(onpick) {
    return el('ul', { class: 'items' }, s.targets.map((t) => el('li', {}, el('button', { type: 'button', 'data-id': t.id, 'aria-current': t.id === state.current ? 'true' : null, onclick: () => { state.current = t.id; onpick(); } },
      el('b', { text: t.name }), el('small', { text: t.place }), el('span', { text: statusText(t.id) })))));
  }
  const refreshStatus = (root) => root.querySelectorAll('.items button').forEach((b) => { b.querySelector('span').textContent = statusText(b.dataset.id); });
  const rows = () => { const r = records[state.current]; return [
    { label: '対象', value: `${target().name}（${target().place}）` }, { label: '結果', value: labelOf(s.inspect, r.result) },
    ...(r.result === 'review' ? [{ label: '異常', value: r.findings.map((f) => labelOf(s.findings, f)).join('、') }, { label: '補足', value: r.memo }] : [])]; };
  const heading = (text) => el('h2', { tabindex: -1, text });
  const focusHeading = () => frame.querySelector('[data-pane="detail"] h2, h2')?.focus({ preventScroll: true });

  const layouts = {
    'list-detail'() {
      const go = () => { state.view = 'detail'; draw(); focusHeading(); };
      const root = el('div', { class: 'tui-panes', 'data-layout': 'list-detail', 'data-view': state.view });
      const list = el('div', { class: 'tui-pane', 'data-pane': 'list' }, el('h3', { text: `点検する設備（${s.targets.length}件）` }), targetList(go));
      const detail = el('div', { class: 'tui-pane', 'data-pane': 'detail' }, button('一覧へ戻る', () => { state.view = 'list'; draw(); }, 'quiet', 'tui-only-narrow'), heading(target().name), el('p', { class: 'sub', text: target().place }));
      form(detail, () => refreshStatus(root));
      detail.append(actions(button('次の設備へ', () => { step(1); go(); }, 'primary')));
      root.append(list, detail);
      return root;
    },
    supporting() {
      const side = el('div', { class: 'tui-pane' });
      const summary = el('div');
      const total = el('p', { class: 'sub' });
      const paint = () => { renderReview(summary, rows()); total.textContent = `${s.targets.length}件のうち${doneCount()}件を点検済み`; };
      side.append(el('h3', { text: '入力した内容' }), summary, total);
      const main = el('div', { class: 'tui-pane' }, heading(target().name), el('p', { class: 'sub', text: target().place }));
      form(main, paint);
      const move = (d) => { step(d); draw(); focusHeading(); };
      main.append(actions(button('前の設備', () => move(-1)), button('次の設備へ', () => move(1), 'primary')));
      paint();
      return el('div', { class: 'tui-panes', 'data-layout': 'supporting' }, main, side);
    },
    steps() {
      const names = ['設備を選ぶ', '結果を入れる', '内容を確かめる'];
      const go = (n) => { state.step = n; draw(); focusHeading(); };
      const pane = el('div', { class: 'tui-pane' }, el('p', { class: 'sub', text: `${names.length}段階のうち${state.step + 1}番目` }), heading(names[state.step]));
      if (state.step === 0) pane.append(targetList(() => go(1)));
      if (state.step === 1) {
        pane.append(el('p', { text: `${target().name}（${target().place}）` }));
        const result = form(pane);
        pane.append(actions(button('戻る', () => go(0)), button('内容を確かめる', () => { if (!result.value) { result.setError('点検結果を選んでください'); result.focus(); return; } go(2); }, 'primary')));
      }
      if (state.step === 2) {
        const box = el('div');
        renderReview(box, rows().map((r, i) => ({ ...r, onedit: () => go(i === 0 ? 0 : 1) })));
        pane.append(box, actions(button('戻る', () => go(1)), button('記録して次の設備へ', () => { const name = target().name; const n = nextOpen(); state.current = n?.id ?? state.current; toast(n ? `${name}を記録しました` : 'すべての設備を記録しました'); go(n ? 1 : 0); }, 'primary')));
      }
      return pane;
    },
    repeat() {
      const root = el('div', { class: 'tui-panes', 'data-layout': 'supporting' });
      const main = el('div', { class: 'tui-pane' }, el('p', { class: 'sub', text: `${s.targets.length}件のうち${doneCount()}件を点検済み` }), heading(target().name), el('p', { class: 'sub', text: target().place }));
      const record = (value) => {
        const id = state.current;
        const before = { ...records[id] };
        const name = target().name;
        records[id].result = value;
        if (value === 'review') { draw(); return; }
        const n = nextOpen();
        if (n) state.current = n.id;
        draw(); focusHeading();
        toast(`${name}を「${labelOf(s.inspect, value)}」で記録しました`, { action: '元に戻す', onaction: () => { records[id] = before; state.current = id; draw(); focusHeading(); } });
      };
      if (records[state.current].result === 'review') {
        form(main);
        main.append(actions(button('記録して次へ', () => { const n = nextOpen(); if (n) state.current = n.id; toast(n ? '記録しました' : 'すべての設備を記録しました'); draw(); focusHeading(); }, 'primary')));
      } else {
        const now = records[state.current].result;
        main.append(el('p', { text: now ? `「${labelOf(s.inspect, now)}」で記録済みです。押すと変えられます。` : '結果を押すと、記録して次の設備へ進みます。' }),
          el('div', { class: 'tui-choices' }, s.inspect.map((o) => button(o.label, () => record(o.value), o.value === 'ok' ? 'primary' : undefined))));
      }
      root.append(main, el('div', { class: 'tui-pane' }, targetList(() => { draw(); focusHeading(); })));
      return root;
    },
  };
  function draw() { frame.replaceChildren(layouts[state.layout]()); }

  const controls = $('controls');
  const kind = createChoiceGroup(controls, { legend: '並べ方', look: 'segment', value: state.layout, options: [{ value: 'list-detail', label: '一覧と詳細' }, { value: 'supporting', label: '入力と確認' }, { value: 'steps', label: '1段階ずつ' }, { value: 'repeat', label: '続けて記録' }] });
  const width = createChoiceGroup(controls, { legend: '画面の幅', look: 'segment', value: 'full', options: [] });
  const pos = createChoiceGroup(controls, { legend: '主なボタンの位置', look: 'segment', value: 'right', options: [{ value: 'right', label: '右下' }, { value: 'left', label: '左下' }, { value: 'wide', label: '下いっぱい' }] });
  kind.el.addEventListener('tui:change', () => { state.layout = kind.value; draw(); });
  pos.el.addEventListener('tui:change', () => { state.pos = pos.value; draw(); });
  const sizing = createChoiceGroup(controls, { legend: '部品の大きさ', look: 'segment', value: 'auto', options: [{ value: 'auto', label: '幅に合わせる' }, { value: 'fixed', label: '固定して比べる' }] });
  const slider = el('input', { class: 'tui-range', id: 'frame-width', type: 'range', min: 320, step: 1 });
  controls.append(el('div', {}, el('label', { class: 'tui-label', for: 'frame-width', text: '幅を少しずつ変える' }), slider));

  /* 「固定して比べる」は、この枠の中だけ式を1つの値に置き換える。基準の記録は変えない */
  sizing.el.addEventListener('tui:change', () => {
    cssSizes(decisions(), defs, { fixed: true }).forEach(([k, v]) => { if (sizing.value === 'fixed') frame.style.setProperty(k, v); else frame.style.removeProperty(k); });
    readSizes();
  });

  let wanted = null; /* null は「いっぱい」 */
  const room = () => controls.clientWidth - FRAME_EDGE;
  const size = () => {
    const now = wanted === null ? room() : Math.min(wanted, room());
    stage.style.width = wanted === null ? '' : `${now + FRAME_EDGE}px`;
    slider.max = room();
    slider.value = now;
    slider.setAttribute('aria-valuetext', `${now}ピクセル`);
    width.setOptions([...[360, 600, 768, 1024].map((w) => ({ value: String(w), label: String(w), disabled: w > room() })), { value: 'full', label: 'いっぱい' }]);
    width.value = wanted === null ? 'full' : String(wanted);
  };
  width.el.addEventListener('tui:change', () => { const keep = width.value; wanted = keep === 'full' ? null : Number(keep); size(); width.focus(); });
  slider.addEventListener('input', () => { wanted = Number(slider.value); size(); });

  const auto = defs.groups.flatMap((g) => g.items).filter((i) => i.fluid);
  function readSizes() {
    const style = getComputedStyle(frame.firstElementChild);
    $('sizes').replaceChildren(...auto.map((i) => {
      const v = parseFloat(style.getPropertyValue(i.cssVar));
      return el('div', {}, el('dt', { text: i.label }), el('dd', { text: `${(Math.round(v * 10) / 10).toFixed(1)}px` }));
    }));
  }
  let last = 0;
  new ResizeObserver(() => { if (controls.clientWidth !== last) { last = controls.clientWidth; size(); } }).observe(controls);
  new ResizeObserver(() => { $('fit').textContent = `いまの枠の内側は ${Math.round(frame.clientWidth)}px です。画面より広い幅は選べません。`; readSizes(); }).observe(frame);
  draw();
}
Promise.all([json('data/scenario.json'), ready]).then(([s, defs]) => start(s, defs)).catch(showLoadError);
