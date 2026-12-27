import { bindConditional, confirmDialog, createChoiceGroup, createStepper, el, toast } from '../lib/tablet-ui.js';
import { toMarkdown } from './export.js';
import { seconds, summarize } from './meter.js';
import { ready, showLoadError } from './site.js';
import { applyNumbers, cssSizes, decisions, json, results, save, setting } from './store.js';

const $ = (id) => document.getElementById(id);
const DECISIONS = [{ value: '', label: '未定' }, { value: 'adopt', label: '採用' }, { value: 'cond', label: '条件つき' }, { value: 'drop', label: '見送り' }];
const button = (text, onclick, kind) => el('button', { class: 'tui-btn', type: 'button', 'data-kind': kind, text, onclick });

function start(numbers, rules) {
  let d = decisions();
  let filter = 'all';
  const all = rules.groups.flatMap((g) => g.rules);
  const numberItems = numbers.groups.flatMap((g) => g.items);
  const keep = () => { if (!save('decisions', d)) toast('この端末に保存できません。閉じる前に書き出してください'); meter(); };

  function meter() {
    const r = all.filter((x) => d.rules[x.id]?.decision).length;
    const n = numberItems.filter((x) => d.fixed[x.id]).length;
    $('meter').replaceChildren(el('p', { style: 'margin:0', role: 'status', text: `規定 ${r} / ${all.length} 件、数値 ${n} / ${numberItems.length} 件を決定` }), el('progress', { max: all.length + numberItems.length, value: r + n, 'aria-label': '決定した割合' }));
  }

  function numberRow(item) {
    const row = el('div', { class: 'number-row' });
    const state = el('p', { class: 'state' });
    const side = el('div', { class: 'number-side' });
    const fix = button('', () => {
      const s = setting(item, d);
      d.fixed[item.id] = !d.fixed[item.id];
      if (item.fluid) d.mode[item.id] = s.auto ? 'auto' : 'fixed';
      if (s.auto) d.ranges[item.id] = { min: s.min, max: s.max }; else d.numbers[item.id] = s.value;
      keep(); paint();
    });
    const changed = () => { delete d.fixed[item.id]; applyNumbers(d, numbers); keep(); paint(); };
    const words = (s) => (s.auto ? `${s.min}〜${s.max}${item.unit}で自動` : `${s.value}${item.unit}${item.fluid ? 'で固定' : ''}`);
    function paint() {
      const on = Boolean(d.fixed[item.id]);
      state.toggleAttribute('data-decided', on);
      const first = item.fluid ? `${item.fluid.min}〜${item.fluid.max}${item.unit}で自動` : `${item.initial}${item.unit}`;
      state.textContent = `${on ? '決定' : '検討中'}：${words(setting(item, d))}（最初の案 ${first}）`;
      fix.textContent = on ? '検討中に戻す' : 'この値に決める';
    }
    function build() {
      const s = setting(item, d);
      const field = (text, value, onset) => {
        const box = el('div', { class: 'number-field' }, text && el('span', { 'aria-hidden': 'true', text }));
        const part = createStepper(box, { ...item, label: `${item.label}${text ? `の${text}` : ''}`, value });
        part.el.addEventListener('tui:change', () => { onset(part.value); changed(); });
        side.append(box);
        return part;
      };
      side.replaceChildren();
      if (item.fluid) {
        const mode = createChoiceGroup(side, { legend: `${item.label}の決め方`, hideLegend: true, look: 'segment', value: s.auto ? 'auto' : 'fixed', options: [{ value: 'auto', label: '自動' }, { value: 'fixed', label: '固定' }] });
        mode.el.addEventListener('tui:change', () => { d.mode[item.id] = mode.value; changed(); build(); side.querySelector('input:checked').focus(); });
      }
      if (s.auto) {
        /* 下限が上限を超えたら、もう一方も同じ値までそろえる */
        const range = { min: s.min, max: s.max };
        const low = field('下限', s.min, (v) => { range.min = v; range.max = Math.max(v, range.max); high.value = range.max; d.ranges[item.id] = { ...range }; });
        const high = field('上限', s.max, (v) => { range.max = v; range.min = Math.min(v, range.min); low.value = range.min; d.ranges[item.id] = { ...range }; });
      } else field('', s.value, (v) => { d.numbers[item.id] = v; if (item.fluid) d.mode[item.id] = 'fixed'; });
      side.append(fix);
    }
    row.append(el('div', {}, el('p', {}, el('b', { text: item.label })), item.use && el('p', { class: 'sub', style: 'margin:0', text: item.use }), state), side);
    build();
    paint();
    return row;
  }

  function ruleRow(r) {
    const mine = d.rules[r.id] ?? {};
    const side = el('div');
    const choice = createChoiceGroup(side, { legend: `${r.id}の採否`, hideLegend: true, look: 'segment', options: DECISIONS, value: mine.decision ?? '' });
    const memo = el('textarea', { class: 'tui-input', id: `memo-${r.id}`, rows: 2 });
    memo.value = mine.memo ?? '';
    const why = el('fieldset', { class: 'tui-field', style: 'margin-top:12px' }, el('label', { class: 'tui-label', for: `memo-${r.id}`, text: '条件や理由' }), memo);
    side.append(why);
    bindConditional(side, why, () => choice.value === 'cond' || choice.value === 'drop');
    const put = () => { d.rules[r.id] = { decision: choice.value, memo: memo.value }; keep(); };
    choice.el.addEventListener('tui:change', put);
    memo.addEventListener('input', put);
    return el('div', { class: 'rule', id: r.id }, el('div', {}, el('p', { class: 'head' }, el('b', { text: r.id }), `　${r.level}`), el('p', { text: r.text }), r.see && el('a', { class: 'see', href: r.see, text: '見本で確かめる' })), side);
  }

  function drawRules() {
    const root = $('rules');
    root.replaceChildren(el('h2', { text: '規定' }), el('p', { class: 'sub', text: '必須の規定を見送るときや条件をつけるときは、理由を残します。' }));
    const f = createChoiceGroup(root, { legend: '表示する規定', look: 'segment', value: filter, options: [{ value: 'all', label: 'すべて' }, { value: 'open', label: '未定だけ' }, { value: '必須', label: '必須' }, { value: '推奨', label: '推奨' }] });
    f.el.addEventListener('tui:change', () => { filter = f.value; drawRules(); $('rules').querySelector('input:checked').focus(); });
    const match = (r) => filter === 'all' || (filter === 'open' ? !d.rules[r.id]?.decision : r.level === filter);
    for (const g of rules.groups) {
      const shown = g.rules.filter(match);
      const adopt = () => {
        const before = structuredClone(d.rules);
        const targets = shown.filter((r) => !d.rules[r.id]?.decision);
        if (!targets.length) { toast('未定の規定はありません'); return; }
        targets.forEach((r) => { d.rules[r.id] = { decision: 'adopt', memo: '' }; });
        keep(); drawRules();
        toast(`${g.title}の${targets.length}件を採用にしました`, { action: '元に戻す', onaction: () => { d.rules = before; keep(); drawRules(); } });
      };
      root.append(el('div', { class: 'panel', style: 'margin-top:20px' }, el('h3', { text: `${g.title}（${shown.length}件）` }),
        shown.length ? [button('未定をまとめて採用にする', adopt), ...shown.map(ruleRow)] : el('p', { text: '当てはまる規定はありません。' })));
    }
  }

  function drawNumbers() {
    $('numbers').replaceChildren(...numbers.groups.map((g) => el('div', { class: 'panel' }, el('h3', { text: g.title }), g.items.map(numberRow))));
  }
  function drawEvidence() {
    const rows = ['size', 'choice', 'number', 'workflow'].flatMap((t) => summarize(results().filter((r) => r.test === t)).sort((a, b) => a.miss / a.trials - b.miss / b.trials || a.ms - b.ms).map((r) => ({ ...r, name: { size: '大きさと間隔', choice: '選び方', number: '数の入れ方', workflow: '実用例' }[t] })));
    $('evidence').replaceChildren(rows.length ? el('table', {}, el('thead', {}, el('tr', {}, ['テスト', '条件', '回数', '間違い', '時間'].map((h, i) => el('th', { scope: 'col', class: i > 1 ? 'num' : undefined, text: h })))), el('tbody', {}, rows.map((r) => el('tr', {}, [r.name, r.label, r.trials, r.miss, seconds(r.ms)].map((v, i) => el('td', { class: i > 1 ? 'num' : undefined, text: String(v) }))))))
      : el('p', {}, 'まだ記録がありません。', el('a', { href: 'compare.html', text: '比較テスト' }), 'か', el('a', { href: 'workflow.html', text: '実用例' }), 'で測ると、ここに並びます。'));
  }

  const markdown = () => toMarkdown({ d, numbers, rules, results: results() });
  const download = (name, type, text) => {
    const url = URL.createObjectURL(new Blob([text], { type }));
    el('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  file.addEventListener('change', async () => {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    try {
      const v = JSON.parse(await f.text());
      const plain = (x) => x && typeof x === 'object' && !Array.isArray(x);
      if (v.kind !== 'tablet-ui' || !plain(v.decisions?.numbers) || !plain(v.decisions?.rules) || !Array.isArray(v.results)) throw new Error('形式が違う');
      if (!await confirmDialog({ title: '読み込んで置き換えますか', body: 'この端末にある採否と計測の記録を、ファイルの内容に置き換えます。', ok: '置き換える', danger: true })) return;
      save('decisions', v.decisions); save('results', v.results);
      d = decisions(); applyNumbers(d, numbers); drawAll(); toast('読み込みました');
    } catch { toast('読み込めませんでした。このページで保存したJSONを選んでください'); }
  });
  $('export').append(
    button('基準書をコピー', async () => { try { await navigator.clipboard.writeText(markdown()); toast('基準書をコピーしました'); } catch { toast('コピーできませんでした。「基準書を保存」を使ってください'); } }, 'primary'),
    button('基準書を保存', () => download('tablet-ui-guidelines.md', 'text/markdown', markdown())),
    button('CSSをコピー', async () => { try { await navigator.clipboard.writeText(`:root {\n${cssSizes(d, numbers).map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}\n`); toast('大きさのCSSをコピーしました'); } catch { toast('コピーできませんでした。「基準書を保存」にも同じCSSが入っています'); } }),
    button('記録を保存（JSON）', () => download('tablet-ui-record.json', 'application/json', JSON.stringify({ kind: 'tablet-ui', version: rules.version, decisions: d, results: results() }, null, 1))),
    button('記録を読み込む', () => file.click()), file);

  function drawAll() { meter(); drawNumbers(); drawRules(); drawEvidence(); }
  drawAll();
}
Promise.all([ready, json('data/rules.json')]).then(([n, r]) => start(n, r)).catch(showLoadError);
