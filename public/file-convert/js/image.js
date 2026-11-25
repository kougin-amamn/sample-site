/* 画像の変換。ブラウザで画像を読み込んで canvas に描き、選んだ形式で書き出す。
   BMP はブラウザが書き出せないので、ここで組み立てる */
(function () {
  'use strict';

  /* 画像を読み込む。写真の向き(Exif)はブラウザに合わせてもらう。
     SVG は createImageBitmap で読めないブラウザがあるので img 要素で読む */
  function decode(file) {
    var isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
    if (!isSvg && window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () {
        return viaImg(file);
      });
    }
    return viaImg(file);
  }
  function viaImg(file) {
    return new Promise(function (ok, ng) {
      var url = URL.createObjectURL(file),
        img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        ok(img);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        ng(new Error('この画像はお使いのブラウザでは読み込めません'));
      };
      img.src = url;
    });
  }
  /* SVG は拡大しても粗くならないので、長辺が 1024px より小さければ 1024px として扱う。
     大きさの指定がない SVG はブラウザが 300×150 などの仮の大きさにするため */
  var SVG_MIN = 1024;
  function sizeOf(src, isSvg) {
    var w = src.naturalWidth || src.width || SVG_MIN,
      h = src.naturalHeight || src.height || SVG_MIN;
    if (isSvg && Math.max(w, h) < SVG_MIN) {
      var k = SVG_MIN / Math.max(w, h);
      w = Math.round(w * k);
      h = Math.round(h * k);
    }
    return { w: w, h: h };
  }

  function toBlob(canvas, mime, q) {
    return new Promise(function (ok) {
      canvas.toBlob(ok, mime, q);
    });
  }

  /* BMP(24 ビット・下の行から順に並べる形)。1 行の長さは 4 バイトの倍数にそろえる */
  function bmp(ctx, w, h) {
    var px = ctx.getImageData(0, 0, w, h).data,
      row = Math.ceil((w * 3) / 4) * 4,
      size = 54 + row * h,
      buf = new ArrayBuffer(size),
      v = new DataView(buf),
      out = new Uint8Array(buf);
    v.setUint8(0, 0x42);
    v.setUint8(1, 0x4d);
    v.setUint32(2, size, true);
    v.setUint32(10, 54, true);
    v.setUint32(14, 40, true);
    v.setInt32(18, w, true);
    v.setInt32(22, h, true);
    v.setUint16(26, 1, true);
    v.setUint16(28, 24, true);
    v.setUint32(34, row * h, true);
    v.setInt32(38, 2835, true); /* 72dpi = 2835 ドット/m */
    v.setInt32(42, 2835, true);
    for (var y = 0; y < h; y++) {
      var o = 54 + (h - 1 - y) * row;
      for (var x = 0; x < w; x++) {
        var i = (y * w + x) * 4;
        out[o++] = px[i + 2];
        out[o++] = px[i + 1];
        out[o++] = px[i];
      }
    }
    return new Blob([buf], { type: 'image/bmp' });
  }

  /* opt: { fmt: formats.json の出力形式, quality: 0〜1, bg: '#rrggbb', scale: % } */
  function convert(file, opt) {
    var isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
    return decode(file).then(function (src) {
      var s = sizeOf(src, isSvg),
        w = Math.max(1, Math.round((s.w * opt.scale) / 100)),
        h = Math.max(1, Math.round((s.h * opt.scale) / 100)),
        cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      var ctx = cv.getContext('2d');
      /* 透明を持てない形式は、先に背景色で塗っておく(塗らないと黒になる) */
      if (!opt.fmt.alpha) {
        ctx.fillStyle = opt.bg;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src, 0, 0, w, h);
      if (src.close) src.close();
      var done =
        opt.fmt.id === 'bmp'
          ? Promise.resolve(bmp(ctx, w, h))
          : toBlob(cv, opt.fmt.mime, opt.fmt.lossy ? opt.quality : undefined);
      return done.then(function (blob) {
        /* 書き出せない形式を指定すると、ブラウザは黙って PNG にするので確かめる */
        if (!blob || blob.type !== opt.fmt.mime)
          throw new Error(opt.fmt.label + ' はこのブラウザでは書き出せません');
        return { blob: blob, w: w, h: h, srcW: s.w, srcH: s.h };
      });
    });
  }

  /* このブラウザが書き出せる形式か(AVIF などはブラウザによって書き出せない) */
  function canWrite(fmt) {
    if (fmt.id === 'bmp') return Promise.resolve(true);
    var cv = document.createElement('canvas');
    cv.width = cv.height = 1;
    return toBlob(cv, fmt.mime, 0.8).then(function (b) {
      return !!b && b.type === fmt.mime;
    });
  }

  window.ImageConvert = { convert: convert, canWrite: canWrite };
})();
