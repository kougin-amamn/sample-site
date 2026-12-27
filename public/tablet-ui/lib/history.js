/* C07 最近使ったもの・お気に入り。保存できない環境でも、開いている間は同じように使える */
export function createHistory(key, { limit = 6 } = {}) {
  let data = { recent: [], favorite: [] };
  let persistent = true;
  const ids = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}') ?? {};
    data = { recent: ids(saved.recent), favorite: ids(saved.favorite) };
  } catch { /* 壊れた値は捨てて空から始める */ }
  const save = () => { try { localStorage.setItem(key, JSON.stringify(data)); persistent = true; } catch { persistent = false; } };
  return {
    get recent() { return [...data.recent]; },
    get favorite() { return [...data.favorite]; },
    get persistent() { return persistent; },
    push(id) { data.recent = [id, ...data.recent.filter((x) => x !== id)].slice(0, limit); save(); },
    toggleFavorite(id) { data.favorite = data.favorite.includes(id) ? data.favorite.filter((x) => x !== id) : [...data.favorite, id]; save(); },
    clear() { data = { recent: [], favorite: [] }; save(); },
  };
}
