/* 年齢・和暦・干支の計算。画面に依存しないので Node からも読み込んで確かめられる。
   日付は時差の影響を受けないよう、{ y, m, d } の数字で扱う */
(function () {
  'use strict';

  function parse(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
  }
  function fromDate(dt) {
    return { y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate() };
  }
  function toStr(a) {
    return a.y + '-' + String(a.m).padStart(2, '0') + '-' + String(a.d).padStart(2, '0');
  }
  function cmp(a, b) {
    return a.y - b.y || a.m - b.m || a.d - b.d;
  }
  /* 日数の差。UTC で数えるので夏時間の影響を受けない */
  function days(a, b) {
    return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000);
  }

  /* 満年齢。誕生日の月日を迎えていなければ 1 を引く。2月29日生まれは平年だと3月1日に1つ増える */
  function age(birth, base) {
    var n = base.y - birth.y;
    if (base.m < birth.m || (base.m === birth.m && base.d < birth.d)) n--;
    return n;
  }
  function kazoe(birthYear, baseYear) {
    return baseYear - birthYear + 1;
  }

  /* 干支。西暦4年が甲子なので、西暦から4を引いた余りで決まる */
  function eto(year) {
    return { stem: (((year - 4) % 10) + 10) % 10, branch: (((year - 4) % 12) + 12) % 12 };
  }

  /* 和暦。eras は start(YYYY-MM-DD)の古い順 */
  function eraOf(date, eras) {
    for (var i = eras.length - 1; i >= 0; i--) {
      var s = parse(eras[i].start);
      if (cmp(date, s) >= 0) return { name: eras[i].name, year: date.y - s.y + 1 };
    }
    return null;
  }
  /* その年に使われた元号をすべて返す(改元の年は2つ) */
  function erasOfYear(year, eras) {
    var out = [];
    eras.forEach(function (e, i) {
      var s = parse(e.start),
        next = eras[i + 1] ? parse(eras[i + 1].start) : null;
      var endsBefore = next && cmp(next, { y: year, m: 1, d: 1 }) <= 0;
      if (s.y <= year && !endsBefore) out.push({ name: e.name, year: year - s.y + 1 });
    });
    return out;
  }
  function eraYearText(n) {
    return n === 1 ? '元' : String(n);
  }

  /* 次の誕生日。2月29日生まれは平年だと3月1日になる(Date が繰り上げる) */
  function nextBirthday(birth, base) {
    function on(y) {
      return fromDate(new Date(y, birth.m - 1, birth.d));
    }
    var b = on(base.y);
    if (cmp(b, base) < 0) b = on(base.y + 1);
    return b;
  }

  var AgeCalc = {
    parse: parse,
    fromDate: fromDate,
    toStr: toStr,
    cmp: cmp,
    days: days,
    age: age,
    kazoe: kazoe,
    eto: eto,
    eraOf: eraOf,
    erasOfYear: erasOfYear,
    eraYearText: eraYearText,
    nextBirthday: nextBirthday,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = AgeCalc;
  if (typeof window !== 'undefined') window.AgeCalc = AgeCalc;
})();
