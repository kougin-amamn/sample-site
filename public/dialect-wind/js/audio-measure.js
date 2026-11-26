/* 群馬の会話音声の自動測定の表示。data/gunma-audio.json を読み、要約・表・グラフ(SVG)を作る。
   ページ本体のスクリプトとは独立して動く */
(function () {
  'use strict';
  var box = document.getElementById('audio-measure-body');
  if (!box) return;
  var NS = 'http://www.w3.org/2000/svg';

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function svg(tag, attrs, text) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  function fill(t, r) {
    var v = {
      final: r.final_ms.median,
      nonfinal: r.nonfinal_ms.median,
      ratio: r.final_ratio,
      f300: r.final_over_300ms_pct,
      n300: r.nonfinal_over_300ms_pct,
      flat: r.final_f0_change.flat_pct,
      fall: r.final_f0_change.fall_pct,
      rise: r.final_f0_change.rise_pct,
      tilt: r.tilt_db_per_oct,
    };
    return t.replace(/\{(\w+)\}/g, function (_, k) {
      return v[k];
    });
  }
  function mmss(s) {
    return Math.floor(s / 60) + '分' + Math.round(s % 60) + '秒';
  }

  function summary(r) {
    var rows = [
      ['録音の長さ', mmss(r.duration_s)],
      ['発話していた時間', mmss(r.speech_s) + '(' + Math.round((r.speech_s / r.duration_s) * 100) + '%)'],
      ['発話のまとまり', r.utterances + ' 個(語末の比較に使えたのは ' + r.utterances_used + ' 個)'],
      [
        '有声区間',
        r.voiced_runs.toLocaleString('ja-JP') + ' 個(発話 1 秒あたり ' + r.runs_per_speech_s + ' 個)',
      ],
      [
        '語末の有声区間',
        '中央値 ' +
          r.final_ms.median +
          ' ms(半数が ' +
          r.final_ms.p25 +
          '〜' +
          r.final_ms.p75 +
          ' ms / ' +
          r.final_ms.n +
          ' 個)',
      ],
      [
        '語中の有声区間',
        '中央値 ' +
          r.nonfinal_ms.median +
          ' ms(半数が ' +
          r.nonfinal_ms.p25 +
          '〜' +
          r.nonfinal_ms.p75 +
          ' ms / ' +
          r.nonfinal_ms.n.toLocaleString('ja-JP') +
          ' 個)',
      ],
      ['語末 ÷ 語中(中央値)', r.final_ratio + ' 倍'],
      [
        '声の高さ(F0)',
        '中央値 ' +
          r.f0.median +
          ' Hz(10〜90% の範囲 ' +
          r.f0.p10 +
          '〜' +
          r.f0.p90 +
          ' Hz、' +
          r.f0.range_semitones_p10_p90 +
          ' 半音)',
      ],
      [
        '語末の F0 の動き',
        '平ら ' +
          r.final_f0_change.flat_pct +
          '% / 下降 ' +
          r.final_f0_change.fall_pct +
          '% / 上昇 ' +
          r.final_f0_change.rise_pct +
          '%(' +
          r.final_f0_change.n +
          ' 個、±1 半音で判定)',
      ],
      ['スペクトル傾斜', r.tilt_db_per_oct + ' dB/オクターブ(100Hz〜5kHz)'],
      [
        '発話の間の無音',
        '中央値 ' +
          Math.round(r.pause_ms.median) +
          ' ms(半数が ' +
          Math.round(r.pause_ms.p25) +
          '〜' +
          Math.round(r.pause_ms.p75) +
          ' ms)',
      ],
    ];
    var wrap = el('div', 'tablewrap am-table'),
      t = el('table'),
      tb = el('tbody');
    rows.forEach(function (row) {
      var tr = el('tr'),
        th = el('th', '', row[0]);
      th.scope = 'row';
      tr.append(th, el('td', '', row[1]));
      tb.append(tr);
    });
    t.append(tb);
    wrap.append(t);
    return wrap;
  }

  /* 語末と語中の有声区間の長さの分布(数が違うので割合で比べる) */
  function histChart(r) {
    var W = 640,
      H = 260,
      L = 44,
      B = 40,
      T = 14,
      edges = r.hist_edges_ms,
      n = edges.length - 1,
      sum = function (a) {
        return a.reduce(function (x, y) {
          return x + y;
        }, 0);
      },
      fa = sum(r.hist_final),
      na = sum(r.hist_nonfinal),
      pf = r.hist_final.map(function (v) {
        return (v / fa) * 100;
      }),
      pn = r.hist_nonfinal.map(function (v) {
        return (v / na) * 100;
      }),
      max = Math.ceil(Math.max.apply(null, pf.concat(pn)) / 5) * 5,
      cw = (W - L - 8) / n,
      y = function (v) {
        return H - B - (v / max) * (H - B - T);
      };
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart am-chart', role: 'img' });
    s.append(
      svg(
        'title',
        {},
        '有声区間の長さの分布。語末 ' +
          fa +
          ' 個と語中 ' +
          na +
          ' 個を、それぞれの合計に対する割合で比べたグラフ',
      ),
    );
    for (var g = 0; g <= max; g += 5) {
      s.append(svg('line', { x1: L, x2: W - 8, y1: y(g), y2: y(g), class: 'am-grid' }));
      s.append(svg('text', { x: L - 6, y: y(g) + 4, 'text-anchor': 'end', class: 'am-tick' }, g + '%'));
    }
    for (var i = 0; i < n; i++) {
      var x = L + i * cw,
        bw = cw / 2 - 1;
      s.append(svg('rect', { x: x + 1, y: y(pn[i]), width: bw, height: y(0) - y(pn[i]), class: 'am-non' }));
      s.append(
        svg('rect', { x: x + cw / 2, y: y(pf[i]), width: bw, height: y(0) - y(pf[i]), class: 'am-fin' }),
      );
      if (i % 2 === 0)
        s.append(svg('text', { x: x, y: H - B + 16, 'text-anchor': 'middle', class: 'am-tick' }, edges[i]));
    }
    s.append(svg('text', { x: L + n * cw, y: H - B + 16, 'text-anchor': 'end', class: 'am-tick' }, '1000+'));
    s.append(
      svg(
        'text',
        { x: (L + W) / 2, y: H - 4, 'text-anchor': 'middle', class: 'am-label' },
        '有声区間の長さ(ms)',
      ),
    );
    return s;
  }

  /* 長時間平均スペクトルと回帰直線 */
  function ltasChart(r) {
    var W = 640,
      H = 240,
      L = 44,
      B = 40,
      T = 14,
      hz = r.ltas.hz,
      db = r.ltas.db,
      lo = Math.log2(90),
      hi = Math.log2(7200),
      min = Math.floor(Math.min.apply(null, db) / 10) * 10,
      x = function (f) {
        return L + ((Math.log2(f) - lo) / (hi - lo)) * (W - L - 8);
      },
      y = function (v) {
        return T + (-v / -min) * (H - B - T);
      };
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart am-chart', role: 'img' });
    s.append(
      svg('title', {}, '有声部分の長時間平均スペクトル。傾斜は ' + r.tilt_db_per_oct + ' dB/オクターブ'),
    );
    for (var g = 0; g >= min; g -= 10) {
      s.append(svg('line', { x1: L, x2: W - 8, y1: y(g), y2: y(g), class: 'am-grid' }));
      s.append(svg('text', { x: L - 6, y: y(g) + 4, 'text-anchor': 'end', class: 'am-tick' }, g));
    }
    [100, 200, 500, 1000, 2000, 5000].forEach(function (f) {
      s.append(
        svg(
          'text',
          { x: x(f), y: H - B + 16, 'text-anchor': 'middle', class: 'am-tick' },
          f >= 1000 ? f / 1000 + 'k' : f,
        ),
      );
    });
    /* 回帰直線: 最も強い帯域(0dB)付近から傾きで引く。位置は見やすさのための目安 */
    var a = 300,
      b = 5000,
      oct = Math.log2(b / a);
    s.append(svg('line', { x1: x(a), y1: y(0), x2: x(b), y2: y(r.tilt_db_per_oct * oct), class: 'am-fit' }));
    s.append(
      svg('polyline', {
        points: hz
          .map(function (f, i) {
            return x(f).toFixed(1) + ',' + y(db[i]).toFixed(1);
          })
          .join(' '),
        class: 'am-line',
      }),
    );
    s.append(
      svg(
        'text',
        { x: (L + W) / 2, y: H - 4, 'text-anchor': 'middle', class: 'am-label' },
        '周波数(Hz、対数目盛)',
      ),
    );
    s.append(svg('text', { x: 4, y: T - 2, class: 'am-tick' }, 'dB'));
    return s;
  }

  /* 狭い画面では文字が小さくなりすぎないよう、グラフを横にスクロールさせる */
  function scroll(chart) {
    var d = el('div', 'am-scroll');
    d.append(chart);
    return d;
  }
  function list(items, cls) {
    var ul = el('ul', cls);
    items.forEach(function (t) {
      ul.append(el('li', '', t));
    });
    return ul;
  }

  function build(d) {
    var r = d.result;
    box.textContent = '';
    box.append(el('p', '', d.source));
    var f = el('div', 'am-find');
    f.append(
      el('h3', '', '測定結果'),
      list(
        d.findings.map(function (t) {
          return fill(t, r);
        }),
        '',
      ),
    );
    box.append(f, summary(r));

    var h1 = el('figure', 'am-fig');
    var leg = el('p', 'am-legend');
    leg.innerHTML = '<span class="am-key am-key-non"></span>語中 <span class="am-key am-key-fin"></span>語末';
    h1.append(
      el('figcaption', '', '有声区間の長さの分布(それぞれの合計に対する割合)'),
      leg,
      scroll(histChart(r)),
    );
    var h2 = el('figure', 'am-fig');
    h2.append(
      el(
        'figcaption',
        '',
        '有声部分の長時間平均スペクトル(最も強い帯域を 0dB、点線は傾斜 ' +
          r.tilt_db_per_oct +
          ' dB/オクターブの目安)',
      ),
      scroll(ltasChart(r)),
    );
    box.append(h1, h2);

    var c = el('div', 'am-caution');
    c.append(el('h3', '', 'この結果から言えないこと'), list(d.cautions, ''));
    box.append(c);
    var m = el('details', 'am-method');
    m.append(el('summary', '', '測り方'), list(d.method, ''));
    box.append(m, el('p', 'hint', '次の一歩: ' + d.next));
  }

  fetch('data/gunma-audio.json')
    .then(function (res) {
      if (!res.ok) throw new Error(res.status);
      return res.json();
    })
    .then(build)
    .catch(function (e) {
      box.textContent = '測定データを読み込めませんでした(' + e.message + ')';
    });
})();
