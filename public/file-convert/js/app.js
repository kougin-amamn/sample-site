/* 拡張子変換の画面。data/formats.json で選択肢を作り、変換は image.js(ImageConvert)と audio.js(AudioConvert)に任せる。
   ファイルは 1 つずつ順番に変換する(まとめて変換するとメモリが足りなくなるため) */
(function () {
  'use strict';
  var $ = function (id) {
    return document.getElementById(id);
  };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function opt(sel, value, text) {
    var o = el('option', '', text);
    o.value = value;
    sel.append(o);
  }
  function kb(n) {
    return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  }
  function time(sec) {
    var m = Math.floor(sec / 60),
      s = Math.round(sec % 60);
    return m + ':' + String(s).padStart(2, '0');
  }
  function newName(name, ext) {
    return name.replace(/\.[^./\\]+$/, '') + '.' + ext;
  }

  /* 画像と音楽で共通の一覧。kind ごとの違い(設定の読み取り・変換・結果の表示)は spec で渡す */
  function Panel(p, spec) {
    var items = [],
      queue = Promise.resolve();

    function add(files) {
      [].forEach.call(files, function (f) {
        var it = { file: f, li: el('li', 'file'), url: null };
        items.push(it);
        $(p + 'List').append(it.li);
        run(it);
      });
      head();
    }
    function head() {
      $(p + 'Head').hidden = !items.length;
      var done = items.filter(function (i) {
        return i.out;
      });
      var before = done.reduce(function (a, i) {
          return a + i.file.size;
        }, 0),
        after = done.reduce(function (a, i) {
          return a + i.out.size;
        }, 0);
      $(p + 'Sum').textContent =
        items.length +
        ' 件' +
        (done.length ? '(変換済み ' + done.length + ' 件: ' + kb(before) + ' → ' + kb(after) + ')' : '');
    }
    function run(it) {
      var o = spec.options();
      if (it.url) URL.revokeObjectURL(it.url);
      it.url = null;
      it.out = null;
      draw(it, { state: 'wait' });
      queue = queue.then(function () {
        if (items.indexOf(it) < 0) return;
        draw(it, { state: 'busy', pct: 0 });
        return spec
          .convert(it.file, o, function (r) {
            draw(it, { state: 'busy', pct: r });
          })
          .then(function (res) {
            it.out = res.blob;
            it.url = URL.createObjectURL(res.blob);
            it.name = newName(it.file.name, o.fmt.ext);
            draw(it, { state: 'done', res: res });
          })
          .catch(function (e) {
            draw(it, { state: 'error', msg: e.message });
          })
          .then(head);
      });
    }
    function draw(it, st) {
      var li = it.li;
      li.textContent = '';
      li.className = 'file ' + st.state;
      var pv = el('div', 'pv');
      var body = el('div', 'fbody');
      var nm = el('p', 'fname');
      nm.append(el('span', 'from', it.file.name));
      if (st.state === 'done') nm.append(el('span', 'arrow', '→'), el('b', 'to', it.name));
      body.append(nm);
      var info = el('p', 'finfo');
      if (st.state === 'wait') info.textContent = '順番を待っています…';
      else if (st.state === 'busy') {
        info.textContent = '変換しています… ' + (st.pct ? Math.round(st.pct * 100) + '%' : '');
        var bar = el('progress');
        bar.max = 1;
        if (st.pct) bar.value = st.pct;
        body.append(bar);
      } else if (st.state === 'error') {
        info.textContent = '変換できませんでした: ' + st.msg;
        pv.textContent = '⚠';
      } else {
        info.textContent = kb(it.file.size) + ' → ' + kb(it.out.size) + ' / ' + spec.detail(st.res);
        spec.preview(pv, it.url, body);
      }
      body.append(info);
      li.append(pv, body);
      if (st.state === 'done') {
        var a = el('a', 'save', '保存');
        a.href = it.url;
        a.download = it.name;
        li.append(a);
      }
    }

    function clear() {
      items.forEach(function (i) {
        if (i.url) URL.revokeObjectURL(i.url);
      });
      items = [];
      $(p + 'List').textContent = '';
      head();
    }

    var input = $(p + 'File'),
      drop = $(p + 'Drop');
    input.addEventListener('change', function () {
      add(input.files);
      input.value = '';
    });
    ['dragenter', 'dragover'].forEach(function (t) {
      drop.addEventListener(t, function (e) {
        e.preventDefault();
        drop.classList.add('over');
      });
    });
    ['dragleave', 'drop'].forEach(function (t) {
      drop.addEventListener(t, function () {
        drop.classList.remove('over');
      });
    });
    drop.addEventListener('drop', function (e) {
      e.preventDefault();
      add(e.dataTransfer.files);
    });
    $(p + 'Clear').addEventListener('click', clear);
    $(p + 'Redo').addEventListener('click', function () {
      items.forEach(run);
    });
    /* まとめて保存。続けて保存するとブラウザが「複数のファイルを保存しますか」と聞くことがある */
    $(p + 'All').addEventListener('click', function () {
      items
        .filter(function (i) {
          return i.url;
        })
        .forEach(function (i, n) {
          setTimeout(function () {
            i.li.querySelector('.save').click();
          }, n * 300);
        });
    });
  }

  function imageSetup(d) {
    var sel = $('imgFmt'),
      fmts = {};
    $('imgFile').accept = d.accept;
    $('imgNote').textContent = d.note;
    d.scales.forEach(function (s) {
      opt($('imgScale'), s, s === 100 ? 'そのまま' : s + '%');
    });
    /* 書き出せない形式(AVIF など)は選択肢に出さない */
    return Promise.all(d.outputs.map(window.ImageConvert.canWrite)).then(function (ok) {
      d.outputs.forEach(function (f, i) {
        fmts[f.id] = f;
        if (ok[i]) opt(sel, f.id, f.label + '(.' + f.ext + ')');
      });
      function sync() {
        var f = fmts[sel.value];
        $('imgQWrap').hidden = !f.lossy;
        $('imgBgWrap').hidden = f.alpha;
      }
      sel.addEventListener('change', sync);
      $('imgQ').addEventListener('input', function () {
        $('imgQOut').textContent = this.value;
      });
      sync();
      Panel('img', {
        options: function () {
          return {
            fmt: fmts[sel.value],
            quality: $('imgQ').value / 100,
            bg: $('imgBg').value,
            scale: +$('imgScale').value,
          };
        },
        convert: function (file, o) {
          return window.ImageConvert.convert(file, o);
        },
        detail: function (r) {
          return (r.w !== r.srcW ? r.srcW + '×' + r.srcH + ' → ' : '') + r.w + '×' + r.h;
        },
        preview: function (pv, url) {
          var img = el('img');
          img.src = url;
          img.alt = '';
          pv.append(img);
        },
      });
    });
  }

  function audioSetup(d) {
    var sel = $('audFmt'),
      fmts = {};
    $('audFile').accept = d.accept;
    $('audNote').textContent = d.note;
    d.outputs.forEach(function (f) {
      fmts[f.id] = f;
      opt(sel, f.id, f.label + '(.' + f.ext + ')');
    });
    d.bitrates.forEach(function (b) {
      opt($('audBr'), b, b + ' kbps' + (b === 192 ? '(標準)' : ''));
    });
    $('audBr').value = 192;
    d.rates.forEach(function (r) {
      opt(
        $('audRate'),
        r,
        r / 1000 + ' kHz' + (r === 44100 ? '(CD と同じ)' : ''),
      );
    });
    sel.value = 'mp3';
    function sync() {
      $('audBrWrap').hidden = !fmts[sel.value].lossy;
    }
    sel.addEventListener('change', sync);
    sync();
    Panel('aud', {
      options: function () {
        return {
          fmt: fmts[sel.value],
          kbps: +$('audBr').value,
          ch: +$('audCh').value,
          rate: +$('audRate').value,
        };
      },
      convert: function (file, o, progress) {
        return window.AudioConvert.convert(file, o, progress);
      },
      detail: function (r) {
        return time(r.sec) + ' / ' + (r.ch === 1 ? 'モノラル' : 'ステレオ') + ' / ' + r.rate / 1000 + ' kHz';
      },
      preview: function (pv, url, body) {
        pv.textContent = '♪';
        var a = el('audio');
        a.controls = true;
        a.preload = 'none';
        a.src = url;
        body.append(a);
      },
    });
  }

  function guide(rows) {
    var b = $('guideBody');
    rows.forEach(function (r) {
      var tr = el('tr'),
        th = el('th', '', r.ext);
      th.scope = 'row';
      tr.append(el('td', '', r.kind), th, el('td', '', r.comp), el('td', '', r.alpha), el('td', '', r.use));
      b.append(tr);
    });
  }

  fetch('data/formats.json')
    .then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    })
    .then(function (d) {
      $('intro').textContent = d.intro;
      $('renameNote').textContent = d.renameNote;
      guide(d.guide);
      audioSetup(d.audio);
      return imageSetup(d.image);
    })
    .then(function () {
      ['image', 'audio', 'guide'].forEach(function (id) {
        $(id).hidden = false;
      });
      $('status').remove();
    })
    .catch(function (e) {
      $('status').textContent = 'データを読み込めませんでした(' + e.message + ')';
    });
})();
