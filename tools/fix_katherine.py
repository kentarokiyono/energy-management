#!/usr/bin/env python3
"""Katherine の町なかの道を、本線 (Katherine Terrace → Stuart Highway) に直す → js/data/route-shape.js・route-dual.js

 OSRM の経路は 314.7 km で 1 本裏の First Street へ外れ、Chambers Drive を回って 315.5 km で戻っていた (ルートノートは直進)。
 上り車線の線 (Overture Maps Foundation の transportation: © OpenStreetMap contributors, ODbL) をつないで置き換える。
 本線の方が約 0.2 km 短いので、前後の km を動かさないように KA〜KB km の中で均等に伸ばす。標高・天気用の位置 (route-geo.js) は変えない。
 上下線の間隔 (route-dual.js) も同じ線から測る。
 この後に: python3 tools/fetch_buildings.py --range 313.9 316.5 / python3 tools/fetch_town_streets.py
"""
import json, math, os, re, sys
import numpy as np, shapely
import pyarrow.parquet as pq

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); REL = "2026-11-18.0"
CACHE = os.path.join(HERE, "real-cache", "overture")
KA, KB, STEP = 314.4, 316.0, 0.1
LAT0, LON0 = -14.4783394, 132.3100253; KX, KY = 111320 * math.cos(math.radians(LAT0)), 110540
F = os.path.join(ROOT, "js", "data", "route-shape.js"); src = open(F, encoding="utf-8").read()
def arr(n): return [int(x) for x in re.search(n + r":\[([-\d,]*)\]", src).group(1).split(",")]
la, lo = np.cumsum(arr("lat")), np.cumsum(arr("lon"))
xy = lambda a, o: np.c_[(np.asarray(o) - LON0) * KX, (np.asarray(a) - LAT0) * KY]
ia, ib = round(KA / STEP), round(KB / STEP); P = xy(la / 1e5, lo / 1e5)

stats = json.load(open(os.path.join(CACHE, f"rgstats-seg-{REL}.json"))); segs = []
for k, v in stats.items():
    for g, x0, x1, y0, y1 in v:
        if not (x0 - .09 < LON0 < x1 + .09 and y0 - .09 < LAT0 < y1 + .09): continue
        for r in pq.read_table(os.path.join(CACHE, f"town-{os.path.basename(k)[:10]}_{g}.parquet")).to_pylist():
            if r["subtype"] != "road" or r["class"] != "trunk": continue
            c = np.array(shapely.from_wkb(r["geometry"]).coords)[:, :2]; q = xy(c[:, 1], c[:, 0])
            if q[:, 0].min() > -6700 and q[:, 0].max() < 0: segs.append(((r["names"] or {}).get("primary"), q))
# 端の点をつないで、KA の近くから KB の近くへの最短の道 (線の向きどおりにだけ進む)
import heapq
key = lambda p: (round(p[0], 0), round(p[1], 0)); G = {}
allp = np.vstack([q for _, q in segs])
for n, q in segs:
    cost = float(np.hypot(*np.diff(q, axis=0).T).sum())
    for a in range(len(q) - 1): G.setdefault(key(q[a]), []).append((key(q[a + 1]), float(np.hypot(*(q[a + 1] - q[a]))), q[a + 1]))
near = lambda p: key(allp[np.hypot(*(allp - p).T).argmin()])
A, B = near(P[ia] - (P[ia + 1] - P[ia]) * 2), near(P[ib] + (P[ib + 1] - P[ib]) * 3)
D, prev, H = {A: 0.0}, {}, [(0.0, A)]
while H:
    d, u = heapq.heappop(H)
    if u == B: break
    if d > D[u]: continue
    for v, w, _ in G.get(u, []):
        if d + w < D.get(v, 1e18): D[v] = d + w; prev[v] = u; heapq.heappush(H, (d + w, v))
if B not in D: sys.exit(f"道がつながらない {A} → {B} ({len(D)} 点まで)")
path = [B]
while path[-1] != A: path.append(prev[path[-1]])
line = shapely.LineString(np.array(path[::-1], float))
sa, sb = line.project(shapely.Point(P[ia])), line.project(shapely.Point(P[ib]))
print(f"本線 {KA}〜{KB} km: 実際の長さ {sb - sa:.0f} m → {(KB - KA) * 1000:.0f} m に伸ばす ({(KB - KA) * 1000 / (sb - sa):.3f} 倍)")
print("端のずれ", round(line.distance(shapely.Point(P[ia])), 1), round(line.distance(shapely.Point(P[ib])), 1), "m")
N = ib - ia
for i in range(1, N):
    # 上下線が分かれた所の車は自分側の車道 [-7 m, 0] を走る → 線を車道の右端 (分離帯の左端) に置く。端では車道の中心に戻す
    s = sa + (sb - sa) * i / N; p, a, b = (line.interpolate(v) for v in (s, max(0, s - 8), s + 8)); k = KA + i * STEP; n = math.hypot(b.x - a.x, b.y - a.y)
    w = 3.5 * min(1, max(0, (k - KA) / 0.2), max(0, (KB - k) / 0.4)); p = shapely.Point(p.x + (b.y - a.y) / n * w, p.y - (b.x - a.x) / n * w); la[ia + i] = round((p.y / KY + LAT0) * 1e5); lo[ia + i] = round((p.x / KX + LON0) * 1e5)
d1 = lambda v: ",".join(str(int(x)) for x in np.diff(v, prepend=0))
src = re.sub(r"lat:\[[-\d,]*\]", "lat:[" + d1(la) + "]", src); src = re.sub(r"lon:\[[-\d,]*\]", "lon:[" + d1(lo) + "]", src)
if "fix_katherine" not in src: src = src.replace(" に合わせ直した。 */", " に合わせ直した。Katherine の町なか (314.4〜316 km) は tools/fix_katherine.py で本線に直した */")
open(F, "w", encoding="utf-8").write(src)

# ---- 上下線の間隔: 逆向きの幹線までの横の距離 ----
P = xy(la / 1e5, lo / 1e5); K = np.arange(len(P)) * STEP; L = [shapely.LineString(q) for _, q in segs if len(q) > 1]
ks = np.arange(314.35, 319.05, 0.05); sep = []
for k in ks:
    at = lambda s: np.array([np.interp(s, K, P[:, 0]), np.interp(s, K, P[:, 1])]); p = at(k); t = at(k + .03) - at(k - .03); t /= np.hypot(*t); r = np.array([t[1], -t[0]])
    cut = shapely.LineString([p - 8 * r, p + 60 * r]); best = np.nan
    for l in L:
        q = l.intersection(cut)
        for g in getattr(q, "geoms", [q]):
            if g.geom_type != "Point": continue
            f = l.project(g); a, b = l.interpolate(max(0, f - 3)), l.interpolate(f + 3); o = float((np.array([g.x, g.y]) - p) @ r)
            if (b.x - a.x) * t[0] + (b.y - a.y) * t[1] < -4 and o > 7: best = np.nanmin([best, o + 3.5 * min(1, max(0, (k - KA) / 0.2), max(0, (KB - k) / 0.4))])
    sep.append(best)
sep = np.array(sep); ok = ~np.isnan(sep); print("間隔", [(round(float(k), 2), None if np.isnan(s) else round(float(s), 1)) for k, s in zip(ks, sep)][::2])
out, i = [], 0
while i < len(ks):   # 0.3 km 以上続けて無い所で区切る
    if not ok[i]: i += 1; continue
    j = i
    while j + 1 < len(ks) and ok[j + 1:j + 7].any(): j += 1
    k, s = ks[i:j + 1], np.interp(ks[i:j + 1], ks[ok], sep[ok])
    if len(k) >= 6:
        s = np.array([np.median(s[max(0, n - 2):n + 3]) for n in range(len(s))]); q = shapely.LineString(np.c_[k * 20, s]).simplify(0.6); out.append([[round(x / 20, 2), round(y, 1)] for x, y in q.coords])
    i = j + 1
F2 = os.path.join(ROOT, "js", "data", "route-dual.js"); t2 = open(F2, encoding="utf-8").read()
old = json.loads(t2.split("ROUTE_DUAL=")[1].rstrip(";\n")); new = sorted([q for q in old if not 313 < q[0][0] < 320] + out, key=lambda q: q[0][0])
open(F2, "w", encoding="utf-8").write(t2.split("ROUTE_DUAL=")[0] + "ROUTE_DUAL=" + json.dumps(new, separators=(",", ":")) + ";\n"); print("上下線", out)
