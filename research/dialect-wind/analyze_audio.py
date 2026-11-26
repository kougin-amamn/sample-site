"""方言談話資料の会話音声を自動で測る(public/dialect-wind の「群馬の会話音声の自動測定」の元)。
書き起こしなしで測れる量(有声区間の長さ・F0・スペクトル傾斜・無音)だけを扱う。

使い方:
  ffmpeg -i 音声.mp3 -ac 2 -ar 16000 -f s16le - | python3 -c "import sys,numpy as np; \
    np.save('in.npy', (np.frombuffer(sys.stdin.buffer.read(), np.int16).reshape(-1, 2) / 32768).astype(np.float32))"
  python3 analyze_audio.py in.npy out.json
必要: numpy
"""
import json
import sys

import numpy as np

SR = 16000
HOP = 160  # 10ms
WIN = 640  # 40ms
FMIN, FMAX = 60, 450

x = np.load(sys.argv[1]).astype(np.float64)
if x.ndim == 1:
    x = np.stack([x, x], 1)
L, R = x[:, 0], x[:, 1]
m = x.mean(1)
n = (len(m) - WIN) // HOP
tmax = SR // FMIN
tmin = SR // FMAX
W = WIN - tmax  # YIN の積分窓
TH = 0.15
db = np.empty(n)
lr = np.empty(n)
f0 = np.full(n, np.nan)
conf = np.ones(n)
taus = np.arange(tmax + 1)
BLK = 4000  # メモリに収まるよう 40 秒ずつ処理する


def frames(sig, i0, k):
    return sig[np.arange(WIN)[None, :] + HOP * np.arange(i0, i0 + k)[:, None]]


for i0 in range(0, n, BLK):
    k = min(BLK, n - i0)
    fm = frames(m, i0, k)
    db[i0 : i0 + k] = 20 * np.log10(np.sqrt(((fm * np.hanning(WIN)) ** 2).mean(1)) + 1e-12)
    fl, fr_ = frames(L, i0, k), frames(R, i0, k)
    lr[i0 : i0 + k] = 20 * np.log10((np.sqrt((fl ** 2).mean(1)) + 1e-9) / (np.sqrt((fr_ ** 2).mean(1)) + 1e-9))
    # YIN の差分関数 d(tau) = e(0) + e(tau) - 2 r(tau)(窓 W)
    fr = fm - fm.mean(1, keepdims=True)
    cs = np.concatenate([np.zeros((k, 1)), np.cumsum(fr ** 2, 1)], 1)
    e0 = cs[:, W] - cs[:, 0]
    et = cs[:, taus + W] - cs[:, taus]
    r = np.empty((k, tmax + 1))
    for t in range(tmax + 1):
        r[:, t] = np.einsum('ij,ij->i', fr[:, :W], fr[:, t : t + W])
    d = e0[:, None] + et - 2 * r
    cm = np.ones_like(d)
    cm[:, 1:] = d[:, 1:] * np.arange(1, tmax + 1) / (np.cumsum(d[:, 1:], 1) + 1e-12)
    for i in range(k):
        c = cm[i, tmin:]
        below = np.where(c < TH)[0]
        if below.size:
            j = below[0]
            while j + 1 < c.size and c[j + 1] < c[j]:
                j += 1
        else:
            j = int(np.argmin(c))
        t = j + tmin
        conf[i0 + i] = cm[i, t]
        tt = t
        if 1 <= t < tmax:  # 放物線補間
            a_, b_, c_ = cm[i, t - 1], cm[i, t], cm[i, t + 1]
            den = a_ - 2 * b_ + c_
            if den:
                tt = t + 0.5 * (a_ - c_) / den
        f0[i0 + i] = SR / tt

# 発話区間: 録音全体の雑音レベル(下位 10%)から 15dB 以上大きい所
floor = np.percentile(db[db > -100], 10)
speech = db > floor + 15
voiced = speech & (conf < 0.25) & (db > floor + 20)
f0v = np.where(voiced, f0, np.nan)


def runs(mask):
    """True が続く区間 [始, 終) の一覧"""
    dm = np.diff(np.concatenate([[0], mask.astype(int), [0]]))
    return list(zip(np.where(dm == 1)[0], np.where(dm == -1)[0]))


# 短い穴(30ms 以下)を埋めてから有声区間を作る
def close(mask, gap):
    out = mask.copy()
    for s, e in runs(~mask):
        if e - s <= gap and s > 0 and e < len(mask):
            out[s:e] = True
    return out


vmask = close(voiced, 3)
vruns = [(s, e) for s, e in runs(vmask) if e - s >= 5]  # 50ms 未満は除く

# 発話のまとまり: 300ms 以上の無音で区切る
smask = close(speech, 30)
utts = [(s, e) for s, e in runs(smask) if e - s >= 30]

final, nonfinal = [], []
f0end = []
for us, ue in utts:
    inside = [(s, e) for s, e in vruns if s >= us and e <= ue]
    if len(inside) < 2:
        continue
    *mid, last = inside
    final.append((last[1] - last[0]) * 10)
    nonfinal += [(e - s) * 10 for s, e in mid]
    seg = f0v[last[0] : last[1]]
    seg = seg[~np.isnan(seg)]
    if seg.size >= 6:  # 最後の有声区間の前半と後半で上昇・下降を見る(半音)
        h = seg.size // 2
        f0end.append(12 * np.log2(np.median(seg[h:]) / np.median(seg[:h])))
final, nonfinal, f0end = map(np.array, (final, nonfinal, f0end))

# 長時間平均スペクトル(有声フレーム)とスペクトル傾斜(dB/oct, 100Hz〜5kHz の回帰)
vi = np.where(voiced)[0]
psum = np.zeros(513)
for j0 in range(0, vi.size, BLK):
    sel = vi[j0 : j0 + BLK]
    fm = m[np.arange(WIN)[None, :] + HOP * sel[:, None]]
    psum += (np.abs(np.fft.rfft(fm * np.hanning(WIN), 1024)) ** 2).sum(0)
pmean = psum / vi.size
ltas = 10 * np.log10(pmean + 1e-20)
freqs = np.fft.rfftfreq(1024, 1 / SR)
band = (freqs >= 100) & (freqs <= 5000)
slope, icpt = np.polyfit(np.log2(freqs[band]), ltas[band], 1)
# グラフ用: 1/3 オクターブごとの値(最大を 0dB に)
centers = 100 * 2 ** (np.arange(0, 19) / 3)
centers = centers[centers <= 7000]
ltas_pts = []
for c in centers:
    sel = (freqs >= c / 2 ** (1 / 6)) & (freqs < c * 2 ** (1 / 6))
    ltas_pts.append(10 * np.log10(pmean[sel].mean() + 1e-20))
ltas_pts = np.array(ltas_pts) - max(ltas_pts)

pauses = []
for (s1, e1), (s2, e2) in zip(utts, utts[1:]):
    pauses.append((s2 - e1) * 10)
pauses = np.array(pauses)

allv = f0v[~np.isnan(f0v)]
semis = 12 * np.log2(allv / np.median(allv))


def q(a, p):
    return round(float(np.percentile(a, p)), 1)


def hist(a, edges):
    h, _ = np.histogram(a, edges)
    return [int(v) for v in h]


edges = list(range(0, 1050, 50))
out = {
    'duration_s': round(len(m) / SR, 1),
    'speech_s': round(float(smask.sum()) * 0.01, 1),
    'voiced_s': round(float(vmask.sum()) * 0.01, 1),
    'utterances': len(utts),
    'utterances_used': int(final.size),
    'voiced_runs': len(vruns),
    'runs_per_speech_s': round(len(vruns) / (smask.sum() * 0.01), 2),
    'f0': {'median': round(float(np.median(allv)), 1), 'p10': q(allv, 10), 'p90': q(allv, 90),
           'range_semitones_p10_p90': round(float(np.percentile(semis, 90) - np.percentile(semis, 10)), 1)},
    'final_ms': {'median': q(final, 50), 'p25': q(final, 25), 'p75': q(final, 75), 'n': int(final.size)},
    'nonfinal_ms': {'median': q(nonfinal, 50), 'p25': q(nonfinal, 25), 'p75': q(nonfinal, 75), 'n': int(nonfinal.size)},
    'final_ratio': round(float(np.median(final) / np.median(nonfinal)), 2),
    'final_over_300ms_pct': round(float((final >= 300).mean() * 100), 1),
    'nonfinal_over_300ms_pct': round(float((nonfinal >= 300).mean() * 100), 1),
    'hist_edges_ms': edges,
    'hist_final': hist(np.clip(final, 0, 999), edges),
    'hist_nonfinal': hist(np.clip(nonfinal, 0, 999), edges),
    'final_f0_change': {'n': int(f0end.size), 'fall_pct': round(float((f0end < -1).mean() * 100), 1),
                        'flat_pct': round(float((abs(f0end) <= 1).mean() * 100), 1),
                        'rise_pct': round(float((f0end > 1).mean() * 100), 1)},
    'tilt_db_per_oct': round(float(slope), 2),
    'ltas': {'hz': [round(float(c)) for c in centers], 'db': [round(float(v), 1) for v in ltas_pts]},
    'pause_ms': {'median': q(pauses, 50), 'p25': q(pauses, 25), 'p75': q(pauses, 75), 'n': int(pauses.size)},
    'noise_floor_db': round(float(floor), 1),
}
json.dump(out, open(sys.argv[2], 'w'), ensure_ascii=False, indent=1)
