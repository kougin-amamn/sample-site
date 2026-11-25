/* 郵便番号と地方の画面。data/postal-codes.json から地方のカード・表・並び方の説明を作る。
   入力した番号は、上 3 桁がどの都道府県の範囲に入るかで地域を答える */
(function () {
  'use strict';
  var $ = function (id) {
    return document.getElementById(id);
  };
  var D = null,
    byRegion = {};

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  /* 全角数字・ハイフン・〒・空白を取り除いて半角数字だけにする */
  function digits(s) {
    return s
      .replace(/[０-９]/g, function (c) {
        return String.fromCharCode(c.charCodeAt(0) - 0xfee0);
      })
      .replace(/[^0-9]/g, '');
  }
  function rangeText(p) {
    return p.ranges
      .map(function (r) {
        return r[0] + '〜' + r[1];
      })
      .join('、');
  }
  /* 都道府県の範囲が、入力した数字で始まる番号を含むか */
  function matches(p, num) {
    var head = num.slice(0, 3);
    return p.ranges.some(function (r) {
      var lo = r[0].slice(0, head.length),
        hi = r[1].slice(0, head.length);
      return head >= lo && head <= hi;
    });
  }
  function prefsOf(id) {
    return D.prefs.filter(function (p) {
      return p.ranges[0][0].charAt(0) === id;
    });
  }

  /* 地方のカード */
  function renderRegions() {
    var box = $('regionList');
    D.regions.forEach(function (r) {
      var ex = prefsOf(r.id)
        .map(function (p) {
          return p.ranges[0][0].slice(0, 2) + ' ' + p.pref;
        })
        .join('、');
      var b = el('button', 'region');
      b.type = 'button';
      b.style.setProperty('--c', r.color);
      b.setAttribute('aria-pressed', 'false');
      b.dataset.id = r.id;
      var txt = el('span');
      txt.append(el('b', '', r.name), el('small', 'ex', ex));
      b.append(el('span', 'head-num', r.id), txt);
      b.addEventListener('click', function () {
        var sel = $('region');
        sel.value = sel.value === r.id ? '' : r.id;
        renderCodes();
        if (sel.value) $('search').scrollIntoView({ behavior: 'smooth' });
      });
      var li = el('li');
      li.appendChild(b);
      box.appendChild(li);

      var o = el('option', '', r.id + ' ' + r.name);
      o.value = r.id;
      $('region').appendChild(o);
    });
  }

  /* 番号から地域を答える */
  function guess(num, hits) {
    var out = $('guess');
    out.textContent = '';
    if (!num) return;
    var r = byRegion[num.charAt(0)];
    if (num.length >= 3 && hits.length === 1) {
      out.textContent =
        '〒' + num.slice(0, 3) + ' は ' + hits[0].pref + 'の番号です。地方は「' + r.name + '」です。';
    } else if (r) {
      out.textContent = num.charAt(0) + ' で始まるので「' + r.name + '」の番号です。';
    }
  }

  function highlight(td, text, q) {
    var i = q ? text.indexOf(q) : -1;
    if (i < 0) {
      td.textContent = text;
      return;
    }
    td.append(text.slice(0, i), el('mark', '', text.slice(i, i + q.length)), text.slice(i + q.length));
  }

  /* 表 */
  function renderCodes() {
    var raw = $('q').value.trim(),
      num = digits(raw),
      isNum = num.length > 0 && /^[〒0-9０-９\s\-ー－]+$/.test(raw),
      rid = $('region').value,
      body = $('codeBody'),
      hits = [];
    body.textContent = '';
    D.prefs.forEach(function (p) {
      var id = p.ranges[0][0].charAt(0);
      if (rid && id !== rid) return;
      if (raw) {
        if (isNum) {
          if (!matches(p, num)) return;
        } else if ((p.pref + p.city).indexOf(raw) < 0) return;
      }
      hits.push(p);
      var tr = el('tr'),
        t1 = el('td'),
        t2 = el('td'),
        t3 = el('td'),
        t4 = el('td', 'tel', p.tel);
      tr.style.setProperty('--c', byRegion[id].color);
      t1.appendChild(el('span', 'dot'));
      t1.appendChild(document.createTextNode(rangeText(p)));
      highlight(t2, p.pref, isNum ? '' : raw);
      highlight(t3, p.city, isNum ? '' : raw);
      t3.appendChild(el('span', 'sub', '〒' + p.cityCode + '-'));
      tr.append(t1, t2, t3, t4);
      body.appendChild(tr);
    });
    $('count').textContent = hits.length + ' 件';
    guess(isNum ? num : '', hits);
    document.querySelectorAll('.region').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.id === rid));
    });
  }

  function renderTips() {
    var box = $('tipList');
    D.tips.forEach(function (t) {
      var c = el('div', 'card');
      c.append(el('h4', '', t.title), el('p', '', t.text));
      box.appendChild(c);
    });
  }

  fetch('data/postal-codes.json')
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (data) {
      D = data;
      D.regions.forEach(function (r) {
        byRegion[r.id] = r;
      });
      $('intro').textContent = D.intro;
      $('dataNote').textContent = D.note;
      renderRegions();
      renderTips();
      renderCodes();
      $('q').addEventListener('input', renderCodes);
      $('region').addEventListener('change', renderCodes);
      ['regions', 'search', 'tips'].forEach(function (id) {
        $(id).hidden = false;
      });
      $('status').hidden = true;
    })
    .catch(function () {
      $('status').textContent =
        'データ(data/postal-codes.json)を読み込めませんでした。https で配信したページで開いてください。';
    });
})();
