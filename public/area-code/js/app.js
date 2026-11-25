/* 市外局番と地方の画面。data/area-codes.json から地方のカード・表・コツを作る。
   入力した番号は、表の中でいちばん長く先頭が一致する市外局番を探して地域を答える */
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
  /* 全角数字・ハイフン・空白を取り除いて半角数字だけにする */
  function digits(s) {
    return s
      .replace(/[０-９]/g, function (c) {
        return String.fromCharCode(c.charCodeAt(0) - 0xfee0);
      })
      .replace(/[^0-9]/g, '');
  }
  function regionOf(code) {
    return byRegion[code.charAt(1)];
  }

  /* 地方のカード */
  function renderRegions() {
    var box = $('regionList');
    D.regions.forEach(function (r) {
      var ex = D.codes
        .filter(function (c) {
          return c.code.charAt(1) === r.id && c.code.length <= 3;
        })
        .slice(0, 4)
        .map(function (c) {
          return c.code + ' ' + c.city.split('・')[0];
        })
        .join('、');
      var b = el('button', 'region');
      b.type = 'button';
      b.style.setProperty('--c', r.color);
      b.setAttribute('aria-pressed', 'false');
      b.dataset.id = r.id;
      var txt = el('span');
      txt.append(el('b', '', r.name), el('small', '', r.prefs), el('small', 'ex', ex));
      b.append(el('span', 'head-num', r.head), txt);
      b.addEventListener('click', function () {
        var sel = $('region');
        sel.value = sel.value === r.id ? '' : r.id;
        renderCodes();
        if (sel.value) $('search').scrollIntoView({ behavior: 'smooth' });
      });
      var li = el('li');
      li.appendChild(b);
      box.appendChild(li);

      var o = el('option', '', r.head + ' ' + r.name);
      o.value = r.id;
      $('region').appendChild(o);
    });
  }

  /* 番号から地域を当てる */
  function guess(num) {
    var out = $('guess');
    out.textContent = '';
    if (num.length < 2 || num.charAt(0) !== '0') return;
    var sp = D.special.filter(function (s) {
      return s.code.split('・').some(function (c) {
        return num.indexOf(c) === 0;
      });
    })[0];
    if (sp) {
      out.textContent = sp.code + ' は ' + sp.name + ' の番号です。' + sp.note;
      return;
    }
    var hit = null;
    D.codes.forEach(function (c) {
      if (num.indexOf(c.code) === 0 && (!hit || c.code.length > hit.code.length)) hit = c;
    });
    var r = regionOf(num);
    if (hit) {
      out.textContent =
        hit.code + ' は ' + hit.city + '(' + hit.pref + ')の市外局番です。' + (r ? '地方は「' + r.name + '」です。' : '');
    } else if (r) {
      out.textContent = '0' + r.id + ' で始まるので「' + r.name + '」の番号です。';
    }
  }

  /* 表 */
  function highlight(td, text, q) {
    var i = q ? text.indexOf(q) : -1;
    if (i < 0) {
      td.textContent = text;
      return;
    }
    td.append(text.slice(0, i), el('mark', '', text.slice(i, i + q.length)), text.slice(i + q.length));
  }
  function renderCodes() {
    var raw = $('q').value.trim(),
      num = digits(raw),
      isNum = num.length > 0 && /^[0-9０-９\s\-ー－()（）]+$/.test(raw),
      rid = $('region').value,
      body = $('codeBody'),
      n = 0;
    body.textContent = '';
    D.codes.forEach(function (c) {
      if (rid && c.code.charAt(1) !== rid) return;
      if (raw) {
        if (isNum) {
          /* 入力が局番より長いときは「局番で始まる」、短いときは「入力で始まる」を残す */
          if (num.indexOf(c.code) !== 0 && c.code.indexOf(num) !== 0) return;
        } else if ((c.city + c.pref).indexOf(raw) < 0) return;
      }
      var r = regionOf(c.code),
        tr = el('tr'),
        t1 = el('td'),
        t2 = el('td'),
        t3 = el('td');
      tr.style.setProperty('--c', r.color);
      t1.appendChild(el('span', 'dot'));
      t1.appendChild(document.createTextNode(c.code));
      highlight(t2, c.city, isNum ? '' : raw);
      if (c.split) t2.appendChild(el('span', 'split', '同じ番号'));
      highlight(t3, c.pref, isNum ? '' : raw);
      tr.append(t1, t2, t3);
      body.appendChild(tr);
      n++;
    });
    $('count').textContent = n + ' 件';
    guess(isNum ? num : '');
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
    var sb = $('specialBody');
    D.special.forEach(function (s) {
      var tr = el('tr');
      tr.append(el('td', '', s.code), el('td', '', s.name), el('td', '', s.note));
      sb.appendChild(tr);
    });
  }

  fetch('data/area-codes.json')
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
      ['regions', 'search', 'tips', 'special'].forEach(function (id) {
        $(id).hidden = false;
      });
      $('status').hidden = true;
    })
    .catch(function () {
      $('status').textContent =
        'データ(data/area-codes.json)を読み込めませんでした。https で配信したページで開いてください。';
    });
})();
