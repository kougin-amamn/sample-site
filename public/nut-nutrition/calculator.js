const form = document.querySelector('#calculator-form');
const nut = document.querySelector('#nut');
const basis = document.querySelector('#basis');
const weight = document.querySelector('#weight');
const note = document.querySelector('#note');
const weightFormat = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 3 });
const gramsFormat = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 2 });
const energyFormat = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 1 });

const metrics = [
  { id: 'energy', unit: 'kcal', format: energyFormat },
  { id: 'protein', unit: 'g', format: gramsFormat },
  { id: 'fat', unit: 'g', format: gramsFormat },
  { id: 'carbs', unit: 'g', format: gramsFormat },
  { id: 'fiber', unit: 'g', format: gramsFormat },
];

function update() {
  const row = document.getElementById(nut.value);
  const shellPercent = Number(row.dataset.shellPercent || 0);
  const shellOption = basis.options[1];
  shellOption.disabled = shellPercent === 0;
  if (shellOption.disabled) basis.value = 'edible';

  const validWeight = weight.validity.valid;
  const usingShell = basis.value === 'shell';
  const edible = weight.valueAsNumber * (1 - (usingShell ? shellPercent : 0) / 100);

  if (!validWeight) {
    note.textContent = '0〜1,000,000 gの範囲で重さを入力してください。';
  } else if (usingShell) {
    note.textContent = `ピスタチオの殻の割合は${shellPercent}％が目安です。`;
  } else {
    note.textContent = '入力した重さをそのまま可食部として計算します。';
  }

  document.querySelector('#edible').textContent = validWeight ? `${weightFormat.format(edible)} g` : '—';
  metrics.forEach(({ id, unit, format }, index) => {
    const per100 = Number(row.cells[index + 1].textContent);
    document.getElementById(id).textContent = validWeight ? `${format.format(per100 * edible / 100)} ${unit}` : '—';
  });
}

form.addEventListener('submit', (event) => event.preventDefault());
form.addEventListener('input', update);
update();
