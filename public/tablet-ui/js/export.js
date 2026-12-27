import { seconds, summarize } from './meter.js';
import { cssSizes, setting } from './store.js';

const NAMES = { adopt: '採用', cond: '条件つき', drop: '見送り' };
const TESTS = { size: '大きさと間隔', choice: '選び方', number: '数の入れ方', workflow: '実用例' };
const words = (i, s) => (s.auto ? `${s.min}〜${s.max}${i.unit}（自動）` : `${s.value}${i.unit}`);
const cell = (v) => String(v).replace(/\|/g, '｜').replace(/\s*\n\s*/g, ' ');
const table = (heads, rows) => [`| ${heads.join(' | ')} |`, `|${heads.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`)].join('\n');

/* 決めた内容を基準書（Markdown）にする */
export function toMarkdown({ d, numbers, rules, results }) {
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const all = rules.groups.flatMap((g) => g.rules);
  const open = all.filter((r) => !d.rules[r.id]?.decision).length;
  const out = ['# タブレットUI 規約・基準', `- 版：${rules.version}\n- 書き出した日：${date}\n- 元の案：${rules.source}\n- 規定：${all.length}件（未定 ${open}件）`, '## 数値の基準'];
  for (const g of numbers.groups) {
    out.push(`### ${g.title}`, table(['項目', '値', '状態', '最初の案', 'CSS変数'], g.items.map((i) => [i.label, words(i, setting(i, d)), d.fixed[i.id] ? '決定' : '検討中', words(i, { auto: Boolean(i.fluid), value: i.initial, ...i.fluid }), i.cssVar || 'なし'])));
  }
  out.push('### 大きさのCSS', `\`\`\`css\n:root {\n${cssSizes(d, numbers).map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}\n\`\`\``, '## 規定');
  for (const g of rules.groups) {
    out.push(`### ${g.title}`, table(['ID', '強さ', '規定', '採否', '条件や理由'], g.rules.map((r) => { const m = d.rules[r.id] ?? {}; return [r.id, r.level, r.text, NAMES[m.decision] ?? '未定', m.decision === 'cond' || m.decision === 'drop' ? m.memo || '（未記入）' : '']; })));
  }
  out.push('## 計測の結果');
  const rows = Object.keys(TESTS).flatMap((t) => summarize(results.filter((r) => r.test === t)).map((r) => [TESTS[t], r.label, r.trials, r.miss, seconds(r.ms), t === 'size' ? '—' : r.taps.toFixed(1), t === 'size' ? '—' : r.keyboard.toFixed(1)]));
  out.push(rows.length ? table(['テスト', '条件', '回数', '間違い', '時間の中央値', '押した回数', '文字入力の回数'], rows) : '計測はまだありません。');
  const devices = [...new Set(results.map((r) => r.device && `${r.device.width}×${r.device.height} CSS px、画素比 ${r.device.ratio}、${r.device.agent}`).filter(Boolean))];
  if (devices.length) out.push('### 計測した端末', devices.map((x) => `- ${x}`).join('\n'));
  return `${out.join('\n\n')}\n`;
}
