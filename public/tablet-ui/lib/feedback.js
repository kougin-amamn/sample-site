import { el } from './dom.js';

/* C10 入力結果の確認。rows: [{ label, value, onedit? }] */
export function renderReview(host, rows) {
  const list = el('dl', { class: 'tui-review' }, rows.map((r) => el('div', {},
    el('dt', { text: r.label }),
    el('dd', { text: r.value || '未入力', 'data-empty': !r.value }),
    r.onedit ? el('button', { class: 'tui-btn', type: 'button', 'data-kind': 'quiet', 'aria-label': `${r.label}を直す`, text: '直す', onclick: r.onedit }) : null)));
  host.replaceChildren(list);
}

let bar;
let timer;
/* 画面下の知らせ。取り消しなどの操作をつけたときは長めに残す */
export function toast(message, { action, onaction } = {}) {
  if (!bar) { bar = el('div', { class: 'tui-toast', role: 'status' }); document.body.append(bar); }
  clearTimeout(timer);
  const close = () => bar.replaceChildren();
  bar.replaceChildren(el('span', { text: message }), ...(action ? [el('button', { class: 'tui-btn', type: 'button', text: action, onclick: () => { close(); onaction(); } })] : []));
  timer = setTimeout(close, action ? 10000 : 4000);
}

/* 処理中は二重に実行しない。終わるまでボタンの文言も変える */
export async function runBusy(button, busyText, task) {
  if (button.getAttribute('aria-busy') === 'true') return undefined;
  const label = button.textContent;
  button.setAttribute('aria-busy', 'true');
  button.setAttribute('aria-disabled', 'true');
  button.textContent = busyText;
  try { return await task(); } finally {
    button.removeAttribute('aria-busy');
    button.removeAttribute('aria-disabled');
    button.textContent = label;
  }
}

/* 取り返しのつかない操作の確認。閉じると、開く前のボタンへフォーカスが戻る（dialog の標準の動き） */
export function confirmDialog({ title, body, ok, cancel = 'やめる', danger = false }) {
  return new Promise((resolve) => {
    const dialog = el('dialog', { class: 'tui-dialog', 'aria-label': title }, el('h2', { text: title }), el('p', { text: body }),
      el('div', { class: 'tui-row' },
        el('button', { class: 'tui-btn', type: 'button', text: cancel, onclick: () => dialog.close('') }),
        el('button', { class: 'tui-btn', type: 'button', 'data-kind': danger ? 'danger' : 'primary', text: ok, onclick: () => dialog.close('ok') })));
    dialog.addEventListener('close', () => { dialog.remove(); resolve(dialog.returnValue === 'ok'); });
    document.body.append(dialog);
    dialog.showModal();
  });
}
