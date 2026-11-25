/* 音楽の変換。ブラウザで音を読み込み(Web Audio)、WAV はここで組み立て、MP3 は lamejs で作る。
   lamejs(js/lib/lame.min.js)は MP3 を選んだ時だけ読み込む */
(function () {
  'use strict';

  /* 読み込み。decodeAudioData は使う AudioContext の周波数に合わせて変換するので、
     書き出したい周波数の OfflineAudioContext で読み込む */
  function decode(file, rate) {
    var Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    return file.arrayBuffer().then(function (ab) {
      var ctx = new Off(2, 1, rate);
      return new Promise(function (ok, ng) {
        /* 古い Safari は Promise を返さずコールバックだけなので両方に対応する */
        var p = ctx.decodeAudioData(ab, ok, function () {
          ng(new Error('この音楽ファイルはお使いのブラウザでは読み込めません'));
        });
        if (p && p.catch) p.catch(function () {});
      });
    });
  }

  /* チャンネルをそろえる。モノラルは全チャンネルの平均、3 チャンネル以上は先頭の 2 つを使う */
  function channels(buf, want) {
    var n = buf.numberOfChannels,
      out = [];
    if (want === 1 && n > 1) {
      var m = new Float32Array(buf.length);
      for (var c = 0; c < n; c++) {
        var d = buf.getChannelData(c);
        for (var i = 0; i < m.length; i++) m[i] += d[i] / n;
      }
      return [m];
    }
    for (var k = 0; k < Math.min(n, 2); k++) out.push(buf.getChannelData(k));
    return out;
  }

  function to16(x) {
    var s = Math.max(-1, Math.min(1, x));
    return s < 0 ? s * 0x8000 : s * 0x7fff;
  }

  /* WAV(16 ビット PCM。左右の音を交互に並べる) */
  function wav(chs, rate) {
    var n = chs.length,
      len = chs[0].length,
      size = 44 + len * n * 2,
      buf = new ArrayBuffer(size),
      v = new DataView(buf);
    function str(o, s) {
      for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
    }
    str(0, 'RIFF');
    v.setUint32(4, size - 8, true);
    str(8, 'WAVE');
    str(12, 'fmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, n, true);
    v.setUint32(24, rate, true);
    v.setUint32(28, rate * n * 2, true);
    v.setUint16(32, n * 2, true);
    v.setUint16(34, 16, true);
    str(36, 'data');
    v.setUint32(40, len * n * 2, true);
    var o = 44;
    for (var i = 0; i < len; i++)
      for (var c = 0; c < n; c++) {
        v.setInt16(o, to16(chs[c][i]), true);
        o += 2;
      }
    return new Blob([buf], { type: 'audio/wav' });
  }

  var lameLoad = null;
  function loadLame() {
    if (window.lamejs) return Promise.resolve();
    if (!lameLoad)
      lameLoad = new Promise(function (ok, ng) {
        var s = document.createElement('script');
        s.src = 'js/lib/lame.min.js';
        s.onload = ok;
        s.onerror = function () {
          lameLoad = null;
          ng(new Error('MP3 の変換部品を読み込めませんでした'));
        };
        document.head.appendChild(s);
      });
    return lameLoad;
  }

  /* MP3。長い曲で画面が固まらないよう、少しずつ変換して合間に画面へ処理を返す */
  function mp3(chs, rate, kbps, progress) {
    return loadLame().then(function () {
      var enc = new lamejs.Mp3Encoder(chs.length, rate, kbps),
        len = chs[0].length,
        FRAME = 1152,
        STEP = FRAME * 400,
        /* 16 ビットへの変換は 1 コマ分ずつ行う(曲全体を写すと長い曲でメモリが足りなくなる) */
        bufs = chs.map(function () {
          return new Int16Array(FRAME);
        }),
        parts = [],
        pos = 0;
      function frame(c, from, n) {
        var d = chs[c],
          a = n === FRAME ? bufs[c] : new Int16Array(n);
        for (var i = 0; i < n; i++) a[i] = to16(d[from + i]);
        return a;
      }
      return new Promise(function (ok) {
        (function step() {
          var end = Math.min(len, pos + STEP);
          for (; pos < end; pos += FRAME) {
            var n = Math.min(FRAME, len - pos),
              l = frame(0, pos, n);
            var out = chs[1] ? enc.encodeBuffer(l, frame(1, pos, n)) : enc.encodeBuffer(l);
            if (out.length) parts.push(new Uint8Array(out));
          }
          progress(pos / len);
          if (pos < len) return setTimeout(step, 0);
          var last = enc.flush();
          if (last.length) parts.push(new Uint8Array(last));
          ok(new Blob(parts, { type: 'audio/mpeg' }));
        })();
      });
    });
  }

  /* opt: { fmt: formats.json の出力形式, rate: Hz, ch: 0=そのまま / 1=モノラル, kbps } */
  function convert(file, opt, progress) {
    progress = progress || function () {};
    return decode(file, opt.rate).then(function (buf) {
      var chs = channels(buf, opt.ch),
        info = { sec: buf.duration, ch: chs.length, srcCh: buf.numberOfChannels, rate: opt.rate };
      var done =
        opt.fmt.id === 'mp3' ? mp3(chs, opt.rate, opt.kbps, progress) : Promise.resolve(wav(chs, opt.rate));
      return done.then(function (blob) {
        info.blob = blob;
        return info;
      });
    });
  }

  window.AudioConvert = { convert: convert };
})();
