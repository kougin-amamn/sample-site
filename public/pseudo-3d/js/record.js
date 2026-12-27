/* 精度の記録。正解の位置と条件を入れて一定時間測り、ずれ・ゆれ・遅れをまとめる。データは端末の外へ送らない */
const HEAD = 'timestamp_ms,mode,device,glasses,condition,true_x_cm,true_y_cm,true_z_cm,est_x_cm,est_y_cm,est_z_cm,face_valid,sensor_age_ms,inference_ms,lag_ms,render_ms,fps';
const avg = a => a.reduce((s, v) => s + v, 0) / (a.length || 1), sd = a => { const m = avg(a); return Math.sqrt(avg(a.map(v => (v - m) ** 2))); };
const pct = (a, p) => a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : NaN;

export class Recorder {
  constructor(cfg, $, app) {
    this.cfg = cfg; this.$ = $; this.app = app; this.rows = []; this.sums = []; this.cur = null;
    $('recCond').replaceChildren(...cfg.conditions.map(c => new Option(c, c)));
    $('recGo').textContent = `${cfg.seconds}秒測る`; $('recGo').onclick = () => this.start();
    $('recOk').onclick = () => { this.cancel(); $('dlgRec').close(); }; $('dlgRec').addEventListener('cancel', () => this.cancel());
    $('recClear').onclick = () => { this.rows = []; this.sums = []; this.render(); };
    if (window.claude) $('recSave').hidden = true;      // claude.ai のページ内ではダウンロードできない
    $('recSave').onclick = () => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + this.csv()], { type: 'text/csv' }));
      a.download = 'pseudo-3d-record.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    $('recCopy').onclick = () => navigator.clipboard.writeText(this.summaryText()).then(() => { $('recMsg').textContent = '結果をコピーしました'; }, () => { $('recMsg').textContent = 'コピーできませんでした'; });
    this.render();
  }
  open() { this.render(); this.$('recMsg').textContent = ''; this.$('dlgRec').showModal(); }
  cancel() { clearInterval(this.tick); this.cur = null; this.$('recGo').disabled = false; }
  start() {
    const n = id => +this.$(id).value, truth = [n('recX'), n('recY'), n('recZ')];
    if (truth.some(v => !Number.isFinite(v)) || truth[2] < 10 || truth[2] > 160) { this.$('recMsg').textContent = '距離は 10〜160cm で入れてください'; return; }
    const lead = 2, t0 = performance.now(); this.$('recGo').disabled = true;
    this.cur = { truth, cond: this.$('recCond').value, from: t0 + lead * 1000, got: [] };
    this.tick = setInterval(() => {
      const s = (performance.now() - t0) / 1000 - lead;
      this.$('recMsg').textContent = s < 0 ? '位置を合わせて、止まってください' : `測っています（あと ${Math.max(0, Math.ceil(this.cfg.seconds - s))}秒）`;
      if (s >= this.cfg.seconds) this.finish();
    }, 200);
  }
  add(r) {
    const c = this.cur, now = performance.now(); if (!c || now < c.from) return;
    c.got.push({ now, p: r.valid ? this.app.now(r.t) : null, ms: r.ms, lag: r.lag, ...this.app.state() });
  }
  finish() {
    const c = this.cur, all = c.got, ok = all.filter(g => g.p); this.cancel();
    if (ok.length < 5) { this.$('recMsg').textContent = '目を読み取れませんでした。もう一度測ってください'; return; }
    const e = i => ok.map(g => g.p[i] - c.truth[i]), err = ok.map(g => Math.hypot(g.p[0] - c.truth[0], g.p[1] - c.truth[1]));
    this.sums.push({ cond: c.cond + (all[0].glasses ? '・眼鏡' : ''), truth: c.truth, dx: avg(e(0)), dy: avg(e(1)), dz: avg(e(2)), xy: avg(err), jit: Math.max(sd(e(0)), sd(e(1))) * 10, lag: [pct(all.map(g => g.lag), .5), pct(all.map(g => g.lag), .95)], fps: avg(all.map(g => g.fps)), rate: ok.length / all.length * 100 });
    const f = (v, d = 2) => typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : '';
    for (const g of all) this.rows.push([f(g.now, 0), g.mode, this.app.device, g.glasses ? 1 : 0, c.cond, ...c.truth, ...(g.p || ['', '', '']).map(v => f(v)), g.p ? 1 : 0, f(g.imuAge, 0), f(g.ms, 1), f(g.lag, 1), f(g.draw, 1), f(g.fps, 1)].join(','));
    if (this.rows.length > this.cfg.maxRows) this.rows.splice(0, this.rows.length - this.cfg.maxRows);
    this.$('recMsg').textContent = '測りました'; this.render();
  }
  cells(s) { const p = v => (v >= 0 ? '+' : '') + v.toFixed(1); return [s.cond, s.truth.join(' / '), `${p(s.dx)} / ${p(s.dy)} / ${p(s.dz)}`, s.jit.toFixed(1), `${s.lag[0].toFixed(0)} / ${s.lag[1].toFixed(0)}`, s.fps.toFixed(0), s.rate.toFixed(0) + '%']; }
  render() {
    this.$('recRows').replaceChildren(...this.sums.map(s => { const tr = document.createElement('tr'); this.cells(s).forEach(v => { const td = document.createElement('td'); td.textContent = v; tr.append(td); }); return tr; }));
    this.$('recTable').hidden = !this.sums.length; ['recSave', 'recCopy', 'recClear'].forEach(k => { this.$(k).disabled = !this.sums.length; });
  }
  csv() { return HEAD + '\n' + this.rows.join('\n') + '\n'; }
  summaryText() { return ['条件\t正解 左右/上下/距離(cm)\tずれ(cm)\tゆれ(mm)\t遅れ 中央/95%(ms)\t検出(回/秒)\t検出できた割合', ...this.sums.map(s => this.cells(s).join('\t'))].join('\n'); }
}
