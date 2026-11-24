// オーロラ：細い縦の光の筋を何百本も「加算合成」で重ね、波打つ幕にする。縮めて広げる「ぼかし」で光をにじませる
Effects.add({
  id: "aurora", name: "オーロラ", file: "js/effects/aurora.js",
  hint: "タップするとそこが明るく燃え上がり、左右になぞると幕が流れます",
  about: "幅2pxの縦の光をたくさん並べ、根元（下）を緑、上を紫にして、重なるほど明るくなる加算合成（lighter）で描いています。根元の線と光の強さは、速さの違うサイン波を足した「ゆらぎ」で揺らします。仕上げに、描いた絵を1/4に縮めてから引き伸ばしたもの（ぼかし）を重ねて、光をにじませています。",
  create() {
    let w = 0, h = 0, stars = [], drift = 0, wind = 0, target = 0, surges = [];
    // 描いた光を置く紙と、ぼかし用の小さな紙（縦横1/4）
    const off = document.createElement("canvas"), oc = off.getContext("2d");
    const small = document.createElement("canvas"), sc = small.getContext("2d");
    // 速さの違うサイン波を足したゆらぎ（-1〜1 くらい）
    const sway = (x, t, s) => Math.sin(x * .011 * s + t * .7) * .5 + Math.sin(x * .023 * s - t * 1.1 + 1.7) * .3 + Math.sin(x * .047 * s + t * .4 + 4) * .2;
    // 幕：根元の高さ（画面の割合）・伸びる長さ・色・波の細かさ・流れる向き
    const curtains = [
      { y: .62, len: .5, hue: 140, s: 1, sp: 1 },
      { y: .55, len: .42, hue: 165, s: 1.4, sp: -.8 },
      { y: .66, len: .3, hue: 125, s: .8, sp: .6 }
    ];
    return {
      resize(W, H) {
        w = W; h = H;
        // 光の紙は画面と同じ細かさ（高解像度画面ではくっきり）。描くときは CSS ピクセルで描ける
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        off.width = Math.max(1, Math.round(w * dpr)); off.height = Math.max(1, Math.round(h * dpr));
        oc.setTransform(dpr, 0, 0, dpr, 0, 0);
        small.width = Math.max(1, off.width >> 2); small.height = Math.max(1, off.height >> 2);
        stars = Array.from({ length: 110 }, () => ({ x: rand(0, w), y: rand(0, h * .8), r: rand(.4, 1.4), p: rand(0, 6.28) }));
      },
      frame(ctx, dt, t, power) {
        const strength = power / 10;
        wind += (target - wind) * .03 * dt * 60;
        drift += (.15 + wind) * dt;
        // 燃え上がり（タップ）は少しずつ消える
        surges = surges.filter(s => (s.life -= dt * .6) > 0);

        // 1) 光の幕を紙に描く
        oc.clearRect(0, 0, w, h);
        oc.globalCompositeOperation = "lighter";
        for (const c of curtains) {
          const g = oc.createLinearGradient(0, h * (c.y - c.len - .15), 0, h * c.y);
          // 本物のように、根元は緑、上へ行くほど紫〜赤紫に
          g.addColorStop(0, `hsla(${c.hue + 160},90%,62%,0)`);
          g.addColorStop(.3, `hsla(${c.hue + 150},85%,60%,.28)`);
          g.addColorStop(.6, `hsla(${c.hue + 30},90%,60%,.4)`);
          g.addColorStop(.9, `hsla(${c.hue},95%,62%,.9)`);
          g.addColorStop(1, `hsla(${c.hue},95%,70%,0)`);
          oc.fillStyle = g;
          const tt = t * c.sp + drift * c.sp * 3;
          for (let x = 0; x < w; x += 2) {
            const base = h * (c.y + .06 * sway(x, tt, c.s) + .03 * Math.sin(x * .005 + t * .5));
            const ray = Math.max(0, sway(x * 3.1, tt * 1.7, 1.3) + .25); // 筋のちらつき
            const surge = surges.reduce((a, s) => a + s.life * Math.exp(-((x - s.x) ** 2) / (2 * (w * .08) ** 2)), 0);
            const top = base - h * c.len * (.55 + .35 * ray + surge * .6 + strength * .2);
            oc.globalAlpha = Math.min(1, .06 + ray * (.15 + strength * .35) + surge * .5);
            oc.fillRect(x, top, 2, base - top);
          }
        }
        oc.globalAlpha = 1;
        oc.globalCompositeOperation = "source-over";

        // 2) 夜空と星
        ctx.fillStyle = "#050a14"; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#cfe3ff";
        for (const s of stars) {
          ctx.globalAlpha = .4 + .4 * Math.sin(t * 1.5 + s.p);
          ctx.fillRect(s.x, s.y, s.r, s.r);
        }

        // 3) ぼかした光と、くっきりした光を重ねる
        sc.clearRect(0, 0, small.width, small.height);
        sc.drawImage(off, 0, 0, small.width, small.height);
        ctx.globalCompositeOperation = "lighter";
        ctx.imageSmoothingEnabled = true;
        ctx.globalAlpha = .9; ctx.drawImage(small, 0, 0, w, h);
        ctx.globalAlpha = .55; ctx.drawImage(off, 0, 0, w, h);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      },
      pointer(x, y, kind) {
        if (kind === "down") surges.push({ x, life: 1 });
        if (kind === "drag") target = (x / w - .5) * 1.5;
      }
    };
  }
});
