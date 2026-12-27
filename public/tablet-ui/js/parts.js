import { bindConditional, confirmDialog, createChoiceGroup, createDependentChoice, createHistory, createKeypad, createStepper, el, emitChange, renderReview, runBusy, toast } from '../lib/tablet-ui.js';
import { showLoadError } from './site.js';
import { json } from './store.js';

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const btn = (text, onclick, kind) => el('button', { class: 'tui-btn', type: 'button', 'data-kind': kind, text, onclick });

/* 部品の値が変わるたびに、保存される値を下に出す */
function showValue(host, part) {
  const b = el('b');
  const p = el('p', { class: 'value' }, '保存される値：', b);
  const update = () => { b.textContent = JSON.stringify(part.value); };
  part.el.addEventListener('tui:change', update);
  update();
  host.append(p);
}
const withValue = (make) => (host) => { const part = make(host); showValue(host, part); };

function floorPlan(host) {
  const rooms = [['lobby', '玄関', 8, 8, 120, 90], ['office', '事務室', 136, 8, 176, 90], ['store', '倉庫', 8, 106, 90, 86], ['meeting', '会議室', 106, 106, 120, 86], ['kitchen', '給湯室', 234, 106, 78, 86]];
  const ns = 'http://www.w3.org/2000/svg';
  const make = (tag, attrs, text) => { const n = document.createElementNS(ns, tag); Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v)); if (text) n.textContent = text; return n; };
  const svg = make('svg', { viewBox: '0 0 320 200', class: 'plan', 'aria-hidden': 'true' });
  const wrap = el('div', { class: 'stack' });
  wrap.append(svg);
  /* 図は指で選ぶため、下の一覧はキーボードや読み上げで選ぶため。どちらも同じ値を変える */
  const list = createChoiceGroup(wrap, { legend: '場所を名前で選ぶ', look: 'chip', options: rooms.map(([value, label]) => ({ value, label })) });
  const areas = rooms.map(([id, label, x, y, width, height]) => {
    const g = make('g', { class: 'tui-region' });
    g.append(make('rect', { x, y, width, height, rx: 4 }), make('text', { x: x + width / 2, y: y + height / 2 + 5 }, label));
    g.addEventListener('click', () => { list.value = id; paint(); emitChange(list.el, list.name, id); });
    svg.append(g);
    return [id, g];
  });
  const paint = () => areas.forEach(([id, g]) => g.toggleAttribute('data-on', id === list.value));
  list.el.addEventListener('tui:change', paint);
  host.append(wrap);
  showValue(host, list);
}

function ordering(host) {
  const ul = el('ol', { class: 'order' });
  const say = el('p', { class: 'visually-hidden', role: 'status' });
  const move = (li, dir, button) => {
    const other = dir < 0 ? li.previousElementSibling : li.nextElementSibling;
    if (!other) return;
    if (dir < 0) other.before(li); else other.after(li);
    button.focus();
    refresh();
    say.textContent = `${li.dataset.name}を${[...ul.children].indexOf(li) + 1}番目に移しました`;
  };
  const refresh = () => [...ul.children].forEach((li, i, all) => {
    li.querySelector('[data-up]').setAttribute('aria-disabled', String(i === 0));
    li.querySelector('[data-down]').setAttribute('aria-disabled', String(i === all.length - 1));
  });
  for (const name of ['玄関を見る', '廊下を見る', '会議室を見る', '倉庫を見る']) {
    const grip = el('span', { class: 'grip', 'aria-hidden': 'true', text: '≡' });
    const up = el('button', { class: 'tui-btn', type: 'button', 'data-up': true, 'aria-label': `${name}を上へ`, text: '上へ' });
    const down = el('button', { class: 'tui-btn', type: 'button', 'data-down': true, 'aria-label': `${name}を下へ`, text: '下へ' });
    const li = el('li', { 'data-name': name }, grip, el('span', { text: name }), up, down);
    up.addEventListener('click', () => move(li, -1, up));
    down.addEventListener('click', () => move(li, 1, down));
    grip.addEventListener('pointerdown', (e) => { grip.setPointerCapture(e.pointerId); li.dataset.drag = ''; });
    grip.addEventListener('pointermove', (e) => {
      if (!('drag' in li.dataset)) return;
      const prev = li.previousElementSibling;
      const next = li.nextElementSibling;
      const middle = (n) => { const b = n.getBoundingClientRect(); return b.top + b.height / 2; };
      /* 並べ替えると要素がいったん外れて指の追跡が切れるので、動かすのは隣のほう */
      if (prev && e.clientY < middle(prev)) li.after(prev);
      else if (next && e.clientY > middle(next)) li.before(next);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => grip.addEventListener(t, () => { delete li.dataset.drag; refresh(); }));
    ul.append(li);
  }
  refresh();
  host.append(ul, say);
}

function datePicker(host) {
  const iso = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
  const box = el('div', { class: 'stack' });
  const quick = createChoiceGroup(box, { legend: '返却日', look: 'chip', options: [{ value: iso(0), label: '今日' }, { value: iso(-1), label: '昨日' }, { value: 'pick', label: '別の日' }] });
  const input = el('input', { class: 'tui-input', type: 'date', id: 'demo-date', max: iso(0) });
  const other = el('fieldset', { class: 'tui-field' }, el('label', { class: 'tui-label', for: 'demo-date', text: '日付' }), input);
  box.append(other);
  bindConditional(box, other, () => quick.value === 'pick');
  host.append(box);
  const b = el('b', { text: 'null' });
  box.addEventListener('change', () => { b.textContent = JSON.stringify(quick.value === 'pick' ? input.value || null : quick.value); });
  host.append(el('p', { class: 'value' }, '保存される値：', b));
}

function start(items, s) {
  const names = new Map(items.flatMap((c) => c.children).map((i) => [i.value, i.label]));
  const list = [
    { id: 'c01', name: 'ボタン', ids: 'C01', use: '主な操作は画面に1つだけ塗りつぶします。処理中は文言が変わり、続けて押しても1回しか実行しません。', code: "import { runBusy } from './lib/tablet-ui.js';\n\nbutton.addEventListener('click', () =>\n  runBusy(button, '保存しています', () => save(data)));",
      make(h) {
        const save = btn('保存する', () => runBusy(save, '保存しています', async () => { await wait(1500); toast('保存しました'); }), 'primary');
        h.append(el('div', { class: 'tui-row' }, save, btn('下書きにする', () => toast('下書きにしました')), btn('破棄する', () => toast('見本なので何も消していません'), 'danger'), el('button', { class: 'tui-btn', type: 'button', disabled: true, text: '押せない状態' })));
      } },
    { id: 'c02', name: '1つ選ぶ', ids: 'C02、P01', use: '点検結果や同意のような大事な項目は、未選択から始めます。文字の部分も押せます。', code: "const result = createChoiceGroup(host, {\n  legend: '点検結果',\n  options: [\n    { value: 'ok', label: '正常' },\n    { value: 'review', label: '要確認' },\n    { value: 'na', label: '対象外' },\n  ],\n});\nresult.value; // 'ok' または null",
      make: withValue((h) => createChoiceGroup(h, { legend: '点検結果', options: s.inspect })) },
    { id: 'segment', name: '切り替え', ids: 'P01', use: '2〜4個の短い言葉から選び、いつも必ず1つが選ばれている設定に向きます。', code: "createChoiceGroup(host, { legend: '表示', look: 'segment', options, value: 'day' });",
      make: withValue((h) => createChoiceGroup(h, { legend: '表示する期間', look: 'segment', value: 'day', options: [{ value: 'day', label: '日' }, { value: 'week', label: '週' }, { value: 'month', label: '月' }] })) },
    { id: 'c03', name: 'いくつも選ぶ', ids: 'C03、P02', use: '「該当なし」は、ほかの選択と同時に選べません。「不明」や「その他」とは意味を分けます。', code: "createChoiceGroup(host, {\n  type: 'checkbox', look: 'chip', options,\n  exclusive: ['none'], value: [],\n});",
      make: withValue((h) => createChoiceGroup(h, { legend: '見つけた異常', type: 'checkbox', look: 'chip', value: [], exclusive: ['none'], options: [...s.findings.slice(0, 5), { value: 'none', label: '該当なし' }] })) },
    { id: 'c04', name: '数を入れる', ids: 'C04、P03', use: '少しの変更は＋／−、大きな変更はよく使う数か直接入力で行えます。＋／−は押し続けると続けて変わります。', code: "createStepper(host, {\n  label: '数量', unit: '個', min: 0, max: 200,\n  value: 1, presets: [5, 10, 20, 50],\n});",
      make: withValue((h) => createStepper(h, { label: '数量', unit: '個', min: 0, max: 200, value: 1, presets: [5, 10, 20, 50] })) },
    { id: 'keypad', name: 'テンキー', ids: 'P15', use: '会員番号や棚番号など、番号を入れる欄に使います。先頭の0も残ります。', code: "createKeypad(host, { label: '棚番号', maxLength: 6 });",
      make: withValue((h) => createKeypad(h, { label: '棚番号', maxLength: 6 })) },
    { id: 'date', name: '日付', ids: 'P05、C05', use: 'よく選ぶ日はすぐ押せるようにし、ほかの日は端末のカレンダーで選びます。', code: "bindConditional(form, dateField, () => day.value === 'pick');", make: datePicker },
    { id: 'c05', name: '条件つきの項目', ids: 'C05、P16', use: '「破損」を選んだときだけ理由を聞きます。選び直すと、理由は送る内容から外れます。', code: "bindConditional(form, reasonFieldset,\n  () => result.value === 'broken');",
      make(h) {
        const form = el('div', { class: 'stack' });
        const r = createChoiceGroup(form, { legend: '返却時の状態', options: s.results });
        const fs = el('fieldset', { class: 'tui-field' });
        const why = createChoiceGroup(fs, { legend: '破損の内容', look: 'chip', options: s.reasons });
        const noteInput = el('input', { class: 'tui-input', id: 'other-note', type: 'text', autocomplete: 'off' });
        const other = el('fieldset', { class: 'tui-field' }, el('label', { class: 'tui-label', for: 'other-note', text: 'その他の内容' }), noteInput);
        form.append(fs, other);
        const c1 = bindConditional(form, fs, () => r.value === 'broken');
        const c2 = bindConditional(form, other, () => r.value === 'broken' && why.value === 'other');
        const b = el('b');
        const show = () => { const v = { result: r.value }; if (c1.active) v.reason = why.value; if (c2.active) v.note = noteInput.value; b.textContent = JSON.stringify(v); };
        form.addEventListener('tui:change', show); form.addEventListener('input', show); show();
        h.append(form, el('p', { class: 'value' }, '送る内容：', b));
      } },
    { id: 'c06', name: '分類から選ぶ', ids: 'C06、P06', use: '候補が十数個を超えるときに使います。分類を変えると、前の品目の選択は外れます。', code: "createDependentChoice(host, {\n  parentLegend: '分類', childLegend: '品目',\n  parents: [{ value, label, children: [...] }],\n});",
      make: withValue((h) => createDependentChoice(h, { parentLegend: '分類', childLegend: '品目', parents: items.map((c) => ({ ...c, children: c.children.slice(0, 8) })) })) },
    { id: 'c07', name: '最近使ったもの・お気に入り', ids: 'C07、P14', use: '繰り返し選ぶ物を先に出します。名前ではなくIDで覚えるので、名前が変わっても使えます。', code: "const history = createHistory('my-app:items', { limit: 6 });\nhistory.push('av-04');\nhistory.recent;     // ['av-04', ...]\nhistory.persistent; // false なら保存できていない",
      make(h) {
        const hist = createHistory('tablet-ui:demo-history', { limit: 4 });
        const sample = ['cable-02', 'av-04', 'tool-01', 'furniture-03', 'outdoor-15'];
        const recent = el('p', { class: 'value', role: 'status' });
        const rows = el('div', { class: 'stack' });
        const draw = () => {
          const fav = hist.favorite;
          rows.replaceChildren(...[...sample].sort((a, b) => fav.includes(b) - fav.includes(a)).map((id) => {
            const on = fav.includes(id);
            return el('div', { class: 'with-star' }, btn(names.get(id), () => { hist.push(id); draw(); }),
              el('button', { class: 'tui-btn', type: 'button', 'data-id': id, 'aria-pressed': String(on), 'aria-label': `${names.get(id)}をお気に入りにする`, text: on ? '★ 登録済み' : '☆ 登録', onclick: () => { hist.toggleFavorite(id); draw(); rows.querySelector(`[data-id="${id}"]`).focus(); } }));
          }));
          recent.textContent = hist.recent.length ? `最近使ったもの：${hist.recent.map((i) => names.get(i) ?? '（なくなった品目）').join('、')}` : '品目を押すと、最近使ったものに入ります。';
          if (!hist.persistent) recent.textContent += '（この端末には保存できないため、閉じると消えます）';
        };
        draw();
        h.append(rows, recent);
      } },
    { id: 'c08', name: '絵で選ぶ', ids: 'C08、P08', use: '名前が分からなくても、実物と見比べて選べます。最後の1つは、画像が読めなかったときの見え方です。', code: "createChoiceGroup(host, {\n  look: 'image', legend: '端子の形',\n  options: [{ value: 'usbc', label: '小さい楕円', image: 'usbc.svg' }],\n});",
      make: withValue((h) => createChoiceGroup(h, { legend: '端子の形', look: 'image', options: [...s.plugs, { value: 'unknown', label: '分からない', note: '写真を撮って確認', image: 'thumbs/none.svg' }] })) },
    { id: 'area', name: '図の上で選ぶ', ids: 'P09', use: '場所の名前を知らなくても選べます。図が見えない人や小さい場所のために、名前の一覧も必ず置きます。', make: floorPlan },
    { id: 'order', name: '順番を変える', ids: 'P13', use: '左の印を引っ張るか、「上へ」「下へ」で動かします。引っ張る操作だけにはしません。', make: ordering },
    { id: 'phrase', name: '定型文', ids: 'P18', use: '決まった文を押して入れ、足りない所だけ書き足します。', make(h) {
      const t = el('textarea', { class: 'tui-input', id: 'memo' });
      const add = (x) => { t.value += (t.value && !t.value.endsWith('\n') ? '\n' : '') + x; };
      h.append(el('label', { class: 'tui-label', for: 'memo', text: '申し送り' }), el('div', { class: 'tui-row', style: 'margin-block-end:12px' }, ['部品を注文済みです。', '次回も確認してください。', '使用を止めています。'].map((x) => btn(x, () => add(x)))), t);
    } },
    { id: 'c10', name: '確認・知らせ・取り消し', ids: 'C10', use: '保存の前に内容を見せ、項目ごとに直せるようにします。取り消せる操作は確認を出さず、消すと戻せない操作だけ確認します。', code: "renderReview(host, [{ label: '品目', value: '延長コード 5m', onedit }]);\ntoast('削除しました', { action: '元に戻す', onaction: restore });\nif (await confirmDialog({ title, body, ok: '削除する', danger: true })) remove();",
      make(h) {
        const review = el('div');
        renderReview(review, [{ label: '品目', value: '延長コード 5m', onedit: () => toast('品目の入力欄へ戻ります') }, { label: '数量', value: '3個', onedit: () => toast('数量の入力欄へ戻ります') }, { label: '理由', value: '' }]);
        h.append(review, el('div', { class: 'actions' },
          btn('一覧から外す', () => toast('一覧から外しました', { action: '元に戻す', onaction: () => toast('元に戻しました') })),
          btn('記録を消す', async () => { if (await confirmDialog({ title: '記録を消しますか', body: '消した記録は戻せません。', ok: '記録を消す', danger: true })) toast('見本なので何も消していません'); }, 'danger')));
      } },
  ];
  document.getElementById('jump').append(...list.map((p) => el('li', {}, el('a', { href: `#${p.id}`, text: p.name }))));
  document.getElementById('parts').append(...list.map((p) => {
    const demo = el('div', { class: 'panel' });
    p.make(demo);
    return el('section', { class: 'part', id: p.id }, el('div', { class: 'about' }, el('h2', { text: p.name }), el('p', { class: 'ids', text: `基準案の ${p.ids}` }), el('p', { text: p.use }), p.code && el('details', {}, el('summary', { text: '使い方のコード' }), el('pre', { tabindex: 0, 'aria-label': `${p.name}のコード` }, el('code', { text: p.code })))), demo);
  }));
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}
Promise.all([json('data/items.json'), json('data/scenario.json')]).then(([i, s]) => start(i, s)).catch(showLoadError);
