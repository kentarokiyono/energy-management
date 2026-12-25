#!/usr/bin/env python3
"""Adelaide の市内の投影用の線 (tools/real-cache/adelaide-tail/line.json) を、実際に走る側の車道の中央へ横にずらす

 line.json はゲームの道の形を 2 点で合わせたもので、Main North Road では実際の車道から 11〜20 m 左にずれていた (店が道に重なって消え、反対側は空き地になる)。
 同じ向きの車道 (Overture の道の名前で選ぶ) までの横の距離を 10 m ごとに測り、ならしてから線をずらす。km はそのまま。元の線は line-raw.json に残す
 順番: tools/fix_adelaide_town.py → tools/fix_adelaide_tail.py --line → これ → fetch_buildings.py --adelaide-tail → fetch_skyline.py → fetch_adelaide_streets.py → fetch_veg10.py --adelaide
"""
import json, os, shutil, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(HERE, "real-cache", "adelaide-tail"); LN, RAW = os.path.join(D, "line.json"), os.path.join(D, "line-raw.json")
if not os.path.exists(RAW) or os.path.getmtime(LN) > os.path.getmtime(RAW) + 1 and "--again" not in sys.argv: shutil.copy(LN, RAW)   # fix_adelaide_tail.py --line を実行した後。続けて 2 回目は --again
sys.argv = [sys.argv[0], "3017.9", "3028"]
src = open(os.path.join(HERE, "fetch_crossings.py"), encoding="utf-8").read()
exec(compile(src[:src.index("def at_rules")], "fetch_crossings.py", "exec"))   # xy()・parts()
import pyarrow.parquet as pq, shapely

ROAD = [(3019.03, 3022.28, "Main North Road"), (3022.34, 3023.33, "Robe Terrace"), (3023.5, 3024.25, "Park Road"),
        (3024.33, 3025.45, "Hackney Road"), (3025.5, 3026.62, "Dequetteville Terrace")]
T = np.array(json.load(open(RAW))); k = T[:, 0]; P = np.c_[xy(T[:, 1], T[:, 2])]
t = np.gradient(P, axis=0); t /= np.hypot(t[:, 0], t[:, 1])[:, None] + 1e-9
lo, hi = P.min(0) - 100, P.max(0) + 100; seg = {}
for f in parts():
    for r in pq.read_table(f, columns=["geometry", "class", "subtype", "names"]).to_pylist():
        nm = (r["names"] or {}).get("primary")
        if r["subtype"] != "road" or nm not in {a[2] for a in ROAD} or r["class"] not in ("motorway", "trunk", "primary", "secondary", "tertiary"): continue
        c = np.array(shapely.from_wkb(r["geometry"]).coords); q = np.c_[xy(c[:, 1], c[:, 0])]
        if (q.max(0) < lo).any() or (q.min(0) > hi).any(): continue
        seg.setdefault(nm, []).append(shapely.LineString(q))
def measure(P1, show):
    """P1 (線) から同じ向きの車道までの横の距離 (右 +) を km ごとに"""
    KS, DS = [3018.95, 3026.72], [0.0, 0.0]
    for a, b, nm in ROAD:
        ks = np.arange(a, b, 0.01); v = []
        for kk in ks:
            i = int(np.searchsorted(k, kk)); p, d = P1[i], t[i]; o = []
            for g in seg.get(nm, []):
                s = g.project(shapely.Point(p)); q = np.array(g.interpolate(s).coords[0]) - p
                e = np.array(g.interpolate(min(g.length, s + 3)).coords[0]) - np.array(g.interpolate(max(0, s - 3)).coords[0]); e /= np.hypot(*e) or 1
                if np.hypot(*q) < 32 and e @ d > 0.9 and abs(q @ d) < 3: o.append(float(q[0] * d[1] - q[1] * d[0]))
            v.append(min(o, key=abs) if o else np.nan)
        v = np.array(v); ok = np.isfinite(v)
        if ok.sum() < 5: print("測れない:", nm); continue
        v = np.interp(ks, ks[ok], v[ok]); n = len(v); v = np.array([np.median(v[max(0, i - 6):i + 7]) for i in range(n)]); v = np.array([v[max(0, i - 4):i + 5].mean() for i in range(n)])
        show and print(f"{nm}: {ok.sum()}/{n} 点, ずれ {v.min():.1f}〜{v.max():.1f} m"); KS += list(ks); DS += list(v)
    j = np.argsort(KS); return np.interp(k, np.array(KS)[j], np.array(DS)[j], left=0, right=0)
rt = np.c_[t[:, 1], -t[:, 0]]   # 右
# 道に沿ったずれ: Main North Road → Robe Terrace の左折の角 (km 3022.30) が実際の角に重なるように (前後の道の横のずれ 2 つから解く)。先は Park Road までに 0 へ
o = measure(P, False); at = lambda kk: int(np.searchsorted(k, kk))
i1, i2 = at(3022.18), at(3022.42); v = np.linalg.solve(np.array([rt[i1], rt[i2]]), np.array([o[at(3022.10):at(3022.2)].mean(), o[at(3022.38):at(3022.48)].mean()]))
al = np.interp(k, [3018.95, 3019.15, 3022.28, 3022.34, 3023.5], [0, v @ t[i1], v @ t[i1], v @ t[i2], 0], left=0, right=0)
print(f"角のずれ {np.hypot(*v):.1f} m")
P1 = P + t * al[:, None]; off = measure(P1, True); print(f"道に沿ったずれ {al.min():.1f}〜{al.max():.1f} m")
Q = P1 + rt * off[:, None]
A = np.polyfit(P[:, 0], T[:, 2], 1); B = np.polyfit(P[:, 1], T[:, 1], 1)
out = [[round(float(a), 4), round(float(la + (y1 - y0) * B[0]), 7), round(float(lo_ + (x1 - x0) * A[0]), 7)] for (a, la, lo_), (x0, y0), (x1, y1) in zip(T, P, Q)]
json.dump(out, open(LN, "w")); os.utime(RAW); print("書き出し:", LN)
