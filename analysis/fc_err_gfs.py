#!/usr/bin/env python3
"""予報のずれ (日ごとの日射) を、実際の過去の予報 (NOAA GFS、AWS の公開データ) で測る

使い方: python3 analysis/fc_err_gfs.py [--years 2021-2025] [--threads 8] [--out analysis/out/fc-err-gfs.json] [--table analysis/out/gfs-table.json (過去再現用)]
 必要: pip install pygrib numpy。GFS は noaa-gfs-bdp-pds.s3.amazonaws.com から必要な部分 (地表の下向き短波・平均) だけ取る (analysis/out/gfs-fc/ に保存)
 予報: 前の日 12 UTC の GFS (1°)。ACST の早朝 1:30 ごろには出ている → 「その日の朝の予報」。リード L = 何日先か (0 = 当日)
   T 日 (ACST) の 6:30〜18:30 = 12 UTC 初期値の +9〜+21 h (+24L)。6 時間ごとに平均がやり直しになるので 6f12 − 3f09 + 6f18 + 3f21 [Wh/m²]
 実際: 天気データ (js/data/weather-hist-fine.bin、ひまわり) の同じ日・同じ時間の全天日射
 地点: ルート上 約 50 km ごと。1 日に走る距離ぶん (既定 500 km) の平均でも比べる (傾向の速い計算は、予報のずれを日ごとに 1 つの倍率でかける)
 出すもの: リードごとの ln(予報/実際) の平均 (かたより) と標準偏差 (かたよりを引いた後)、地点ごと・500 km 平均ごと
   傾向タブの「予報のずれ」fcLv (2 日先の大きさ) と leadK(L) = 0.5 + 0.3 L に当てはめた値
"""
import json, math, os, subprocess, sys, urllib.request, concurrent.futures as cf
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = {"years": "2021-2025", "threads": "8", "detail": "", "out": os.path.join(ROOT, "analysis", "out", "fc-err-gfs.json"), "win": "500", "step": "10"}
it = iter(sys.argv[1:])
for x in it:
    if x in ("-h", "--help"): print(__doc__); sys.exit(0)
    if x.startswith("--"): A[x[2:]] = next(it)
a, b = (A["years"].split("-") + [None])[:2]; YEARS = list(range(int(a), int(b or a) + 1))
CACHE = os.path.join(ROOT, "analysis", "out", "gfs-fc"); os.makedirs(CACHE, exist_ok=True)
LEADS = range(0, 6); D2R = math.pi / 180; BASE = "https://noaa-gfs-bdp-pds.s3.amazonaws.com"

# 天気データ: 地点と、各年の直達・散乱 (8/22 0 時 ACST から 1 時間ごと。k = (k−1, k] の平均)
js = r'''const fs=require("fs"),W=require("./js/wx-fine.js");const b=fs.readFileSync("js/data/weather-hist-fine.bin");const H=W.decode(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));
const Y=JSON.parse(process.argv[1]),st=+process.argv[2],idx=[];for(let i=0;i<H.loc.length;i+=st) idx.push(i);
const o={hours:H.hours,loc:idx.map(i=>H.loc[i]),y:{}};for(const y of Y){ const d=H.years[y]; if(!d) continue; o.y[y]=idx.map(i=>({dni:Array.from(d.dni[i]),dhi:Array.from(d.dhi[i])})); }
process.stdout.write(JSON.stringify(o));'''
F = json.loads(subprocess.run(["node", "-e", js, json.dumps(YEARS), A["step"]], cwd=ROOT, check=True, capture_output=True, text=True).stdout)
LOC = F["loc"]; NP = len(LOC); NDAY = F["hours"] // 24


def sin_alt(lat, lon, doy, h):   # check_bom.py と同じ式 (h = ACST)
    B = 2 * math.pi * (doy - 81) / 364; eot = 9.87 * math.sin(2 * B) - 7.53 * math.cos(B) - 1.5 * math.sin(B); g = 2 * math.pi / 365 * (doy - 1)
    dl = 0.006918 - 0.399912 * math.cos(g) + 0.070257 * math.sin(g) - 0.006758 * math.cos(2 * g) + 0.000907 * math.sin(2 * g) - 0.002697 * math.cos(3 * g) + 0.00148 * math.sin(3 * g)
    return math.sin(lat * D2R) * math.sin(dl) + math.cos(lat * D2R) * math.cos(dl) * math.cos(((h + (4 * (lon - 142.5) + eot) / 60) - 12) * 15 * D2R)


def act_day(y, dd):   # 実際: 6:30〜18:30 の全天 [Wh/m²]、地点ごと
    from datetime import date
    doy = (date(y, 8, 22) - date(y, 1, 1)).days + 1 + dd; out = np.zeros(NP)
    for p, (km, lat, lon, *_) in enumerate(LOC):
        d = F["y"][str(y)][p]; s = 0.0
        for h in range(6, 19):   # 区間 (h, h+1] → k = dd*24 + h + 1
            k = dd * 24 + h + 1; w = 0.5 if h in (6, 18) else 1.0   # 6:30〜18:30 にそろえる
            s += w * (d["dni"][k] * max(0, sin_alt(lat, lon, doy, h + 0.5)) + d["dhi"][k])
        out[p] = s
    return out


def get(url, rng=None):
    for t in range(4):
        try:
            r = urllib.request.Request(url, headers={"Range": f"bytes={rng[0]}-{rng[1]}"} if rng else {})
            return urllib.request.urlopen(r, timeout=60).read()
        except Exception as e:
            err = e
    raise err


def field(ymd, fh):   # 12 UTC 初期値の fh 時間の DSWRF (平均) → 地点ごと (双一次補間)。保存して使い回す
    fn = os.path.join(CACHE, f"{ymd}_f{fh:03d}.npy")
    if os.path.exists(fn): return np.load(fn)
    u = f"{BASE}/gfs.{ymd}/12/atmos/gfs.t12z.pgrb2.1p00.f{fh:03d}"
    ix = get(u + ".idx").decode().splitlines(); i = next(j for j, l in enumerate(ix) if ":DSWRF:surface:" in l)
    s = int(ix[i].split(":")[1]); e = int(ix[i + 1].split(":")[1]) - 1
    import pygrib
    g = pygrib.fromstring(get(u, (s, e))); v = g.values; la, lo = g.latlons(); la = la[:, 0]; lo = lo[0]
    out = np.zeros(NP)
    for p, (km, lat, lon, *_) in enumerate(LOC):
        fi = (la[0] - lat) / (la[0] - la[1]); fj = (lon - lo[0]) / (lo[1] - lo[0]); i0, j0 = int(fi), int(fj); di, dj = fi - i0, fj - j0
        out[p] = (v[i0, j0] * (1 - di) * (1 - dj) + v[i0 + 1, j0] * di * (1 - dj) + v[i0, j0 + 1] * (1 - di) * dj + v[i0 + 1, j0 + 1] * di * dj)
    np.save(fn, out); return out


from datetime import date, timedelta
jobs = []
for y in YEARS:
    if str(y) not in F["y"]: print(f"{y}: 天気データなし"); continue
    for dd in range(NDAY):
        T = date(y, 8, 22) + timedelta(days=dd)
        for L in LEADS:
            I = (T - timedelta(days=1 + L)).strftime("%Y%m%d")
            for fh in (9, 12, 18, 21): jobs.append((I, fh + 24 * L))
jobs = sorted(set(jobs)); print(f"GFS: {len(jobs)} 個 (保存済みは取らない)", file=sys.stderr)
with cf.ThreadPoolExecutor(int(A["threads"])) as ex:
    for n, _ in enumerate(ex.map(lambda j: field(*j), jobs)):
        if n % 100 == 0: print(f"  {n}/{len(jobs)}", file=sys.stderr)

win = max(1, round(float(A["win"]) / (LOC[1][0] - LOC[0][0]))); R = {L: {"pt": [], "win": []} for L in LEADS}; rows = []
for y in YEARS:
    if str(y) not in F["y"]: continue
    for dd in range(NDAY):
        T = date(y, 8, 22) + timedelta(days=dd); act = act_day(y, dd)
        for L in LEADS:
            I = (T - timedelta(days=1 + L)).strftime("%Y%m%d"); f = lambda h: field(I, h + 24 * L)
            fc = 6 * f(12) - 3 * f(9) + 6 * f(18) + 3 * f(21)
            ok = (act > 1000) & (fc > 1000)
            R[L]["pt"] += list(np.log(fc[ok] / act[ok]))
            for s in range(0, NP - win + 1, win):
                a_, f_ = act[s:s + win].mean(), fc[s:s + win].mean()
                R[L]["win"].append(math.log(f_ / a_)); rows.append([y, dd, L, s, a_, f_])
rep = {"years": YEARS, "win_km": win * (LOC[1][0] - LOC[0][0]), "lead": {}}
print(f"\nln(予報/実際) の日ごとの全天日射 (6:30〜18:30)。{YEARS[0]}〜{YEARS[-1]} 年の 8/22〜9/1、GFS 1°・前日 12 UTC")
print("リード  かたより(地点)  ばらつき(地点)   かたより(500 km 平均)  ばらつき(500 km 平均)  n")
for L in LEADS:
    p, w = np.array(R[L]["pt"]), np.array(R[L]["win"])
    rep["lead"][L] = {"biasPt": float(p.mean()), "sdPt": float(p.std()), "biasWin": float(w.mean()), "sdWin": float(w.std()), "nWin": int(len(w)), "nPt": int(len(p))}
    print(f"  {L}    {p.mean():+.3f}         {p.std():.3f}            {w.mean():+.3f}                {w.std():.3f}             {len(w)}")
# 傾向の速い計算への当てはめ: sd(L) = fcLv × (0.5 + 0.3 L) (最小二乗、L = 0..5)
Ls = np.array(list(LEADS)); sd = np.array([rep["lead"][L]["sdWin"] for L in LEADS]); k = 0.5 + 0.3 * Ls
fc = float((sd * k).sum() / (k * k).sum()); rep["fit"] = {"fcLv": fc, "leadK": "0.5+0.3L"}
# 自由な当てはめ: sd(L) = a + b L
bb, aa = np.polyfit(Ls, sd, 1); rep["fitLin"] = {"a": float(aa), "b": float(bb)}
print(f"\n当てはめ (500 km 平均): fcLv = {fc:.3f} (leadK = 0.5 + 0.3 L のまま)   直線: sd = {aa:.3f} + {bb:.3f} L   → leadK 相当 = {aa/(aa+2*bb):.2f} + {bb/(aa+2*bb):.2f} L (2 日先 = 1)")
json.dump(rep, open(A["out"], "w"), ensure_ascii=False, indent=1); print(f"書き出し: {os.path.relpath(A['out'], ROOT)}")
if A.get("table"):   # 過去再現用 (analysis/gfs-replay.js): 年・日 (8/22 = 0)・リード・500 km 区間ごとの 予報/実際
    T = {}
    for y, dd, L, s0, a_, f_ in rows: T.setdefault(str(y), {}).setdefault(str(dd), {}).setdefault(str(L), []).append(round(f_ / a_, 4) if a_ > 0 else 1.0)
    json.dump({"win_km": rep["win_km"], "day0": "08-22", "ratio": T}, open(A["table"], "w")); print(f"書き出し: {A['table']}")

# ---- 内訳 (--detail): 地域・晴れ/曇り・過大/過小・地点どうし・日どうし・午前/午後の相関 ----
if A.get("detail"):
    km = np.array([l[0] for l in LOC]); reg = [("北 (〜1000 km)", km < 1000), ("中央 (1000〜2200 km)", (km >= 1000) & (km < 2200)), ("南 (2200 km〜)", km >= 2200)]
    E = {}; ACT = {}; AM = {}
    for y in YEARS:
        if str(y) not in F["y"]: continue
        for dd in range(NDAY):
            T = date(y, 8, 22) + timedelta(days=dd); act = act_day(y, dd); ACT[(y, dd)] = act
            for L in LEADS:
                I = (T - timedelta(days=1 + L)).strftime("%Y%m%d"); f = lambda h: field(I, h + 24 * L)
                fc = 6 * f(12) - 3 * f(9) + 6 * f(18) + 3 * f(21); E[(y, dd, L)] = np.log(np.maximum(fc, 1) / np.maximum(act, 1))
                AM[(y, dd, L)] = (6 * f(12) - 3 * f(9), 6 * f(18) + 3 * f(21))   # 午前 (6:30〜12:30)・午後 (12:30〜18:30) の予報
    clr = np.max(np.array(list(ACT.values())), axis=0)   # 晴天の目安: 地点ごとの期間中の最大
    print("\n内訳 (地点ごと、かたよりを引かない)")
    for L in (0, 2, 5):
        e = np.array([E[k] for k in E if k[2] == L]); a = np.array([ACT[k[:2]] for k in E if k[2] == L]) / clr
        print(f" リード {L}:")
        for lab, m in reg: x = e[:, m].ravel(); print(f"   {lab:16s} かたより {x.mean():+.3f}  ばらつき {x.std():.3f}")
        for lab, m in (("晴れ (最大の 85 % 以上)", a >= 0.85), ("やや曇り (60〜85 %)", (a >= 0.6) & (a < 0.85)), ("曇り (60 % 未満)", a < 0.6)):
            x = e[m]; print(f"   {lab:22s} {m.mean()*100:4.0f} %  かたより {x.mean():+.3f}  ばらつき {x.std():.3f}")
        x = e.ravel(); print(f"   過大 (予報 > 実際 +5 %) {np.mean(x > 0.05)*100:.0f} %・過小 (< −5 %) {np.mean(x < -0.05)*100:.0f} %・大きく過大 (> +20 %) {np.mean(x > 0.2)*100:.0f} %・大きく過小 (< −20 %) {np.mean(x < -0.2)*100:.0f} %")
        c = [np.corrcoef(e[:, i], e[:, j])[0, 1] for i in range(NP) for j in range(NP) if j > i]; dk = [abs(km[j] - km[i]) for i in range(NP) for j in range(NP) if j > i]; c, dk = np.array(c), np.array(dk)
        print("   地点どうしの相関: " + "  ".join(f"{a_}〜{b_} km {c[(dk >= a_) & (dk < b_)].mean():.2f}" for a_, b_ in ((0, 150), (150, 300), (300, 600), (600, 1200), (1200, 3100))))
        ks = sorted(k for k in E if k[2] == L); dc = [np.corrcoef(E[k1], E[k2])[0, 1] for k1, k2 in zip(ks, ks[1:]) if k1[0] == k2[0] and k2[1] == k1[1] + 1]
        print(f"   次の日との相関 (同じ地点の並び): {np.mean(dc):.2f}")
        am = []; pm = []
        for k in ks:
            y, dd, _ = k; fa, fp = AM[k]; d = F["y"][str(y)]
            # 実際の午前・午後
            from datetime import date as _d
            doy = (_d(y, 8, 22) - _d(y, 1, 1)).days + 1 + dd; ra = np.zeros(NP); rp = np.zeros(NP)
            for p, (kk, lat, lon, *_) in enumerate(LOC):
                for h in range(6, 19):
                    kx = dd * 24 + h + 1; w = 0.5 if h in (6, 18) else 1.0; g = w * (d[p]["dni"][kx] * max(0, sin_alt(lat, lon, doy, h + 0.5)) + d[p]["dhi"][kx])
                    if h < 12 or (h == 12 and False): ra[p] += g
                    elif h == 12: ra[p] += g / 2; rp[p] += g / 2
                    else: rp[p] += g
            ok = (ra > 300) & (rp > 300) & (fa > 300) & (fp > 300); am += list(np.log(fa[ok] / ra[ok])); pm += list(np.log(fp[ok] / rp[ok]))
        print(f"   午前と午後の誤差の相関: {np.corrcoef(am, pm)[0, 1]:.2f}")
