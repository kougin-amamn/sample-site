/* 年齢早見表の画面。data/age-table.json から表を作り、計算は calc.js(AgeCalc)を使う。
   基準日は開いた日。開いたまま日付が変わったら表も変える */
(function () {
  'use strict';
  var C = window.AgeCalc;
  var $ = function (id) {
    return document.getElementById(id);
  };
  var D = null,
    base = C.fromDate(new Date()),
    followToday = true,
    cols = 0;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function etoText(y) {
    var e = C.eto(y);
    return D.stems[e.stem].k + D.branches[e.branch].k;
  }
  function gajuOf(kz) {
    return D.gaju.filter(function (g) {
      return g.age === kz;
    })[0];
  }
  function label(a) {
    var era = C.eraOf(a, D.eras);
    var w = ['日', '月', '火', '水', '木', '金', '土'][new Date(a.y, a.m - 1, a.d).getDay()];
    return (
      a.y +
      '年' +
      a.m +
      '月' +
      a.d +
      '日(' +
      w +
      ')' +
      (era ? ' / ' + era.name + C.eraYearText(era.year) + '年' : '')
    );
  }

  /* 早見表
     元号の見出し行と年の行を1列に並べ、画面の幅に合わせて1〜3つの表に分ける */
  function rows() {
    var out = [],
      last = '';
    for (var y = base.y - D.range.past; y <= base.y + D.range.future; y++) {
      C.erasOfYear(y, D.eras).forEach(function (e) {
        if (e.name !== last) out.push({ era: e.name });
        last = e.name;
        out.push({ y: y, eraYear: e.year });
      });
    }
    return out;
  }
  function colCount() {
    return innerWidth >= 900 ? 3 : innerWidth >= 560 ? 2 : 1;
  }
  function renderTable() {
    var list = rows(),
      n = colCount(),
      per = Math.ceil(list.length / n),
      box = $('ageTables'),
      myBranch = C.eto(base.y).branch;
    cols = n;
    box.textContent = '';
    box.style.setProperty('--cols', n);
    for (var c = 0; c < n; c++) {
      var part = list.slice(c * per, (c + 1) * per);
      /* 列の先頭が年の行なら、どの元号の続きか分かるように見出しを足す */
      if (part[0] && !part[0].era) {
        for (var k = c * per - 1; k >= 0; k--)
          if (list[k].era) {
            part.unshift({ era: list[k].era, cont: true });
            break;
          }
      }
      var t = el('table', 'age-table'),
        hd = el('thead'),
        hr = el('tr');
      ['和暦', '西暦', '年齢', '干支'].forEach(function (h) {
        var th = el('th', '', h);
        th.scope = 'col';
        hr.append(th);
      });
      hd.append(hr);
      var tb = el('tbody');
      part.forEach(function (r) {
        var tr = el('tr');
        if (r.era) {
          tr.className = 'era-row';
          var th = el('th', '', r.era + (r.cont ? '(続き)' : ''));
          th.colSpan = 4;
          th.scope = 'rowgroup';
          tr.append(th);
        } else {
          var a = base.y - r.y,
            g = a >= 0 ? gajuOf(a + 1) : null,
            ageTd = el('td', 'num age');
          if (r.y === base.y) tr.className = 'now';
          if (a < 0) ageTd.textContent = '—';
          else {
            ageTd.append(el('b', '', a));
            if (g) ageTd.append(el('span', 'gj', g.name));
          }
          var etoTd = el('td', 'eto', etoText(r.y));
          if (C.eto(r.y).branch === myBranch) {
            etoTd.classList.add('mine');
            etoTd.title = '今年の干支';
          }
          tr.append(el('td', 'num ey', C.eraYearText(r.eraYear)), el('td', 'num', r.y), ageTd, etoTd);
        }
        tb.append(tr);
      });
      t.append(hd, tb);
      box.append(t);
    }
  }

  /* 生年月日から調べる */
  function renderLookup() {
    var out = $('lkOut'),
      b = C.parse($('birth').value);
    out.textContent = '';
    if (!b) {
      out.append(el('p', 'note', '生年月日を入れると、基準日での年齢・和暦・干支などを表示します。'));
      return;
    }
    if (C.cmp(b, base) > 0) {
      out.append(el('p', 'note', '基準日より後の日付です。'));
      return;
    }
    var era = C.eraOf(b, D.eras),
      e = C.eto(b.y),
      nb = C.nextBirthday(b, base),
      left = C.days(base, nb),
      kz = C.kazoe(b.y, base.y),
      g = gajuOf(kz);
    var items = [
      ['満年齢', C.age(b, base) + ' 歳'],
      ['数え年', kz + ' 歳' + (g ? '(' + g.name + 'の年)' : '')],
      ['和暦', era ? era.name + C.eraYearText(era.year) + '年' + b.m + '月' + b.d + '日' : '—'],
      [
        '干支',
        D.stems[e.stem].k +
          D.branches[e.branch].k +
          '(' +
          D.stems[e.stem].yomi +
          D.branches[e.branch].yomi +
          '・' +
          D.branches[e.branch].animal +
          '年)',
      ],
      ['次の誕生日', left === 0 ? '今日です!' : 'あと ' + left + ' 日(' + nb.m + '月' + nb.d + '日)'],
      ['生まれてから', C.days(b, base).toLocaleString('ja-JP') + ' 日目'],
    ];
    var dl = el('dl', 'lk-list');
    items.forEach(function (it) {
      var w = el('div', 'card');
      w.append(el('dt', '', it[0]), el('dd', '', it[1]));
      dl.append(w);
    });
    out.append(dl);
  }

  /* 長寿のお祝い */
  function renderGaju() {
    var body = $('gjBody');
    body.textContent = '';
    D.gaju.forEach(function (g) {
      var by = base.y - g.age + 1,
        tr = el('tr'),
        th = el('th', '');
      th.scope = 'row';
      th.append(el('b', '', g.name), el('br'), el('small', 'note', g.yomi));
      tr.append(
        th,
        el('td', 'num', g.age + ' 歳'),
        el('td', 'num', g.age - 1 + ' 歳'),
        el('td', 'num', by + '年生まれ(' + etoText(by) + ')'),
        el('td', '', g.desc),
      );
      body.append(tr);
    });
  }

  function renderEto() {
    var s = $('stemBody'),
      b = $('branchBody');
    D.stems.forEach(function (x) {
      var tr = el('tr');
      tr.append(el('th', '', x.k), el('td', '', x.yomi));
      s.append(tr);
    });
    D.branches.forEach(function (x) {
      var tr = el('tr');
      tr.append(el('th', '', x.k), el('td', '', x.yomi + '(' + x.animal + ')'));
      b.append(tr);
    });
  }

  function renderAll() {
    $('baseLabel').textContent = label(base);
    $('baseDate').value = C.toStr(base);
    $('baseToday').hidden = followToday;
    renderTable();
    renderLookup();
    renderGaju();
  }

  function build(d) {
    D = d;
    $('intro').textContent = d.intro;
    $('tableNote').textContent = d.notes.table;
    $('gjNote').textContent = d.notes.gaju;
    renderEto();
    renderAll();
    ['base', 'table', 'lookup', 'gaju', 'eto'].forEach(function (id) {
      $(id).hidden = false;
    });
    $('status').remove();

    $('baseDate').addEventListener('change', function () {
      var v = C.parse(this.value);
      if (!v) return;
      base = v;
      followToday = C.cmp(v, C.fromDate(new Date())) === 0;
      renderAll();
    });
    $('baseToday').addEventListener('click', function () {
      base = C.fromDate(new Date());
      followToday = true;
      renderAll();
    });
    $('birth').addEventListener('input', renderLookup);
    addEventListener('resize', function () {
      if (colCount() !== cols) renderTable();
    });
    /* 開いたまま日付が変わった時(スリープ明けも含む)に基準日を今日へ進める */
    function tick() {
      var t = C.fromDate(new Date());
      if (followToday && C.cmp(t, base) !== 0) {
        base = t;
        renderAll();
      }
    }
    setInterval(tick, 60000);
    document.addEventListener('visibilitychange', tick);
  }

  fetch('data/age-table.json')
    .then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    })
    .then(build)
    .catch(function (e) {
      $('status').textContent = 'データを読み込めませんでした(' + e.message + ')';
    });
})();
