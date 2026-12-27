/* 部品どうしで使う小さな道具 */
let serial = 0;
export const uid = (prefix) => `${prefix}-${++serial}`;

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

/* 全部品で共通の変更通知。detail は { name, value }。利用者の操作のときだけ出す */
export function emitChange(node, name, value) {
  node.dispatchEvent(new CustomEvent('tui:change', { bubbles: true, detail: { name, value } }));
}
