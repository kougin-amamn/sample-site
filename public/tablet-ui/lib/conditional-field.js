/*
  C05 条件つきの項目。test() が真のときだけ見せる。
  隠す間は fieldset を disabled にするので、値は残るがフォームの送信対象からは外れる。
  data() のように自分で値を集めるときは active を見る。
*/
export function bindConditional(root, fieldset, test) {
  const update = () => {
    const on = Boolean(test());
    fieldset.hidden = !on;
    fieldset.disabled = !on;
  };
  root.addEventListener('tui:change', update);
  root.addEventListener('change', update);
  update();
  return {
    update,
    get active() { return !fieldset.disabled; },
    destroy() { root.removeEventListener('tui:change', update); root.removeEventListener('change', update); },
  };
}
