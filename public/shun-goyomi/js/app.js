const categories = {
  all: {label:'すべて'},
  fish: {label:'魚',mark:'魚'},
  fruit: {label:'果物',mark:'実'},
  veg: {label:'野菜',mark:'菜'},
  seafood: {label:'貝・イカ・エビなど',mark:'海'},
  mountain: {label:'山菜・きのこ',mark:'山'}
};
const seasons = ['冬','冬','春','春','春','夏','夏','夏','秋','秋','秋','冬'];
const getCurrentMonth = () => Number(new Intl.DateTimeFormat('en-US', {
  timeZone:'Asia/Tokyo', month:'numeric'
}).format(new Date()));

let month = getCurrentMonth();
let category = 'all';
// data/foods.json から読み込む。from・to は旬の最初と最後の月で、年をまたぐ場合もある。
let ingredients = {};
let monthlyFeatures = [];
const monthButtons = new Map();
const filterButtons = new Map();
const byId = id => document.getElementById(id);

function button(label, onClick) {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = label;
  element.addEventListener('click', onClick);
  return element;
}

for (let number = 1; number <= 12; number += 1) {
  const element = button(number + '月', () => {
    month = number;
    render();
  });
  monthButtons.set(number, element);
  byId('months').append(element);
}

for (const [key, option] of Object.entries(categories)) {
  const element = button(option.label, () => {
    category = key;
    render();
  });
  filterButtons.set(key, element);
  byId('filters').append(element);
}

function goToCurrent() {
  month = getCurrentMonth();
  category = 'all';
  render();
}

function isInSeason(selectedMonth, from, to) {
  return from <= to
    ? selectedMonth >= from && selectedMonth <= to
    : selectedMonth >= from || selectedMonth <= to;
}

function monthRange(from, to) {
  return from === to ? from + '月' : from + '月〜' + (from > to ? '翌' : '') + to + '月';
}

function makeCard(key, {name, from, to, description}) {
  const {label, mark} = categories[key];
  const card = document.createElement('article');
  card.className = 'food ' + key;
  card.innerHTML = '<div class="card-top"><span class="kind"></span><span class="range"></span></div>'
    + '<h3></h3><p></p><span class="mark" aria-hidden="true"></span>';
  card.querySelector('.kind').textContent = label;
  card.querySelector('.range').textContent = '目安 ' + monthRange(from, to);
  card.querySelector('h3').textContent = name;
  card.querySelector('p').textContent = description;
  card.querySelector('.mark').textContent = mark;
  return card;
}

function renderHero() {
  const image = byId('hero-image');
  const nextSource = './months/' + String(month).padStart(2, '0') + '.webp';
  if (image.getAttribute('src') !== nextSource) image.setAttribute('src', nextSource);
  const download = byId('hero-download');
  download.href = nextSource;
  download.download = 'shun-goyomi-' + String(month).padStart(2, '0') + '.webp';
  download.setAttribute('aria-label', month + '月の画像を保存');
  byId('hero-month').textContent = month + '月の食材';
  byId('hero-foods').textContent = monthlyFeatures[month - 1];
  byId('hero-current').textContent = month + '月の一覧へ';
}

function render() {
  if (monthlyFeatures.length === 0) return;
  const now = getCurrentMonth();
  renderHero();
  byId('season').textContent = month === now ? seasons[month - 1] + ' · 今月' : seasons[month - 1];
  byId('month-title').textContent = month + '月の旬';
  byId('today').disabled = month === now && category === 'all';
  for (const [number, element] of monthButtons) {
    element.setAttribute('aria-pressed', String(month === number));
    if (number === now) element.setAttribute('aria-current', 'date');
    else element.removeAttribute('aria-current');
  }
  for (const [key, element] of filterButtons) {
    element.setAttribute('aria-pressed', String(category === key));
  }

  const list = [];
  const keys = category === 'all' ? Object.keys(ingredients) : [category];
  const groups = keys.map(key => ingredients[key]
    .filter(({from, to}) => isInSeason(month, from, to))
    .map(entry => makeCard(key, entry)));
  // Interleave categories so the first cards show a variety of foods.
  for (let row = 0; row < Math.max(...groups.map(group => group.length)); row += 1) {
    for (const group of groups) {
      if (group[row]) list.push(group[row]);
    }
  }

  if (list.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'この月の掲載食材はありません。別の月か食材の種類を選んでください。';
    list.push(empty);
  }
  byId('cards').replaceChildren(...list);
  byId('status').textContent = month + '月 · ' + categories[category].label + ' · ' + groups.reduce((count, group) => count + group.length, 0) + '品';
}

byId('today').addEventListener('click', () => {
  goToCurrent();
  monthButtons.get(month).focus({preventScroll:true});
});

fetch('./data/foods.json')
  .then(response => {
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response.json();
  })
  .then(data => {
    ({ingredients, monthlyFeatures} = data);
    render();
  })
  .catch(() => {
    byId('status').textContent = '食材のデータを読み込めませんでした。ページを再読み込みしてください。';
  });
