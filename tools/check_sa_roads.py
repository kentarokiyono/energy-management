#!/usr/bin/env python3
"""SA 州の道路網 (DIT の Roads、CC BY 3.0 AU) で、道の線 (js/data/route-shape.js) の SA 区間を確かめる

 1. https://www.dptiapps.com.au/dataportal/Roads_shp.zip を落として tools/real-cache/sa-roads/ に展開 (Roads_GDA2020.*)
 2. pip install pyshp
 3. python3 tools/check_sa_roads.py [--max 15]
 道の線の点ごとに、いちばん近い州の道路の中心線までの距離と道路名を出す。--max m を超える所 (線が道から外れている) を km の範囲でまとめる
 出力: analysis/out/sa_roads_check.json (点ごとの距離・道路名・道路の種別) と画面の要約
"""
import json, math, os, re, sys
try: import shapefile
except ImportError: raise SystemExit("pip install pyshp が要ります")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHP = os.path.join(ROOT, "tools", "real-cache", "sa-roads", "Roads_GDA2020")
MAX = float(sys.argv[sys.argv.index("--max") + 1]) if "--max" in sys.argv else 15.0
if not os.path.exists(SHP + ".shp"): raise SystemExit("Roads_GDA2020.shp がありません (手順は -h)")
if "-h" in sys.argv or "--help" in sys.argv: print(__doc__); sys.exit(0)

src = open(os.path.join(ROOT, "js", "data", "route-shape.js"), encoding="utf-8").read()
def arr(key):
    v = 0; out = []
    for x in re.search(r"\b" + key + r":\[([^\]]*)\]", src).group(1).split(","):
        v += int(x); out.append(v / 1e5)
    return out
LA, LO = arr("lat"), arr("lon"); STEP = float(re.search(r"\bstep:([\d.]+)", src).group(1))
IDX = [i for i, a in enumerate(LA) if a <= -25.99]   # SA の区間 (州境 26°S より南)
print(f"道の線: {len(LA)} 点 (間隔 {STEP} km)、SA の区間 {len(IDX)} 点 (km {IDX[0]*STEP:.1f}〜{IDX[-1]*STEP:.1f})")

CELL = 0.005   # 約 500 m
grid = {}
for i in IDX: grid.setdefault((int(math.floor(LA[i] / CELL)), int(math.floor(LO[i] / CELL))), []).append(i)
def cells_near(lat, lon, r=1):
    ci, cj = int(math.floor(lat / CELL)), int(math.floor(lon / CELL))
    return [(ci + a, cj + b) for a in range(-r, r + 1) for b in range(-r, r + 1)]

# 道の線の近く (約 1 km 以内) を通る道路の線分だけを集める
R = shapefile.Reader(SHP); F = [f[0] for f in R.fields[1:]]; iN, iT, iS, iC, iR, iW = (F.index(k) for k in ("name", "roadtype", "class", "surface", "routenum", "cwy_code"))
seg = {}   # 升目 → [(lat1, lon1, lat2, lon2, 名前)]
la0, la1, lo0, lo1 = min(LA[i] for i in IDX) - 0.02, max(LA[i] for i in IDX) + 0.02, min(LO[i] for i in IDX) - 0.02, max(LO[i] for i in IDX) + 0.02
n = 0
for sr in R.iterShapeRecords():
    b = sr.shape.bbox
    if b[2] < lo0 or b[0] > lo1 or b[3] < la0 or b[1] > la1: continue
    pts = sr.shape.points
    if not any(c in grid for (x, y) in pts[::max(1, len(pts) // 20)] + [pts[-1]] for c in cells_near(y, x, 2)): continue
    rec = sr.record; nm = " ".join(str(rec[k]) for k in (iN, iT) if rec[k]).strip() or "(名前なし)"
    info = (nm, rec[iS], rec[iC], rec[iR], rec[iW])
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        k = max(1, int(max(abs(y2 - y1), abs(x2 - x1)) / (CELL / 2)))   # 長い直線 (奥地は点の間隔が数 km) も途中の升目に入れる
        for c in {(int(math.floor((y1 + (y2 - y1) * j / k) / CELL)), int(math.floor((x1 + (x2 - x1) * j / k) / CELL))) for j in range(k + 1)}:
            seg.setdefault(c, []).append((y1, x1, y2, x2, info))
    n += 1
print(f"近くの道路: {n} 本")

def dist(lat, lon, s):
    c = math.cos(math.radians(lat)); ax, ay = (s[1] - lon) * 111320 * c, (s[0] - lat) * 110574; bx, by = (s[3] - lon) * 111320 * c, (s[2] - lat) * 110574
    ex, ey = bx - ax, by - ay; L2 = ex * ex + ey * ey or 1e-9; t = max(0.0, min(1.0, -(ax * ex + ay * ey) / L2))
    return math.hypot(ax + ex * t, ay + ey * t)

out = []
for i in IDX:
    best = (1e9, None)
    for c in cells_near(LA[i], LO[i], 1):
        for s in seg.get(c, ()):
            d = dist(LA[i], LO[i], s)
            if d < best[0]: best = (d, s[4])
    out.append({"km": round(i * STEP, 2), "lat": LA[i], "lon": LO[i], "d": round(best[0], 1) if best[1] else None, "road": best[1][0] if best[1] else None, "surface": best[1][1] if best[1] else None, "class": best[1][2] if best[1] else None, "route": best[1][3] if best[1] else None})

ds = sorted(o["d"] for o in out if o["d"] is not None)
q = lambda p: ds[min(len(ds) - 1, int(p * len(ds)))]
print(f"道路の中心線までの距離: 中央値 {q(0.5):.1f} m・90 % {q(0.9):.1f} m・99 % {q(0.99):.1f} m・最大 {ds[-1]:.1f} m (道路が 1 km 以内に無い点 {sum(o['d'] is None for o in out)})")
runs = []
for o in out:
    bad = o["d"] is None or o["d"] > MAX
    if bad and runs and o["km"] - runs[-1]["km1"] <= STEP * 1.5: runs[-1]["km1"] = o["km"]; runs[-1]["dmax"] = max(runs[-1]["dmax"], o["d"] or 9e9); runs[-1]["roads"].add(o["road"])
    elif bad: runs.append({"km0": o["km"], "km1": o["km"], "dmax": o["d"] or 9e9, "roads": {o["road"]}})
print(f"{MAX:.0f} m を超える所: {len(runs)} か所")
for r in runs: print(f"  km {r['km0']:7.1f}〜{r['km1']:7.1f}  最大 {r['dmax']:7.1f} m  {', '.join(sorted(x for x in r['roads'] if x))}")
names = {}
for o in out: names[o["road"]] = names.get(o["road"], 0) + 1
print("道路名 (点の数): " + ", ".join(f"{k} {v}" for k, v in sorted(names.items(), key=lambda kv: -kv[1])[:12]))
os.makedirs(os.path.join(ROOT, "analysis", "out"), exist_ok=True)
json.dump({"max": MAX, "points": out, "runs": [{**r, "roads": sorted(x for x in r["roads"] if x)} for r in runs]}, open(os.path.join(ROOT, "analysis", "out", "sa_roads_check.json"), "w"), ensure_ascii=False)
