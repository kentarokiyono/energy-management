#!/usr/bin/env python3
"""ゴール (Victoria Park) から見える市の中心部・まわりの町の建物 → js/data/route-buildings.js の ROUTE_SKYLINE
 道の km・横の距離で表せない建物 (km 3025.5 から先は道から 150 m より先、その手前は 600 m より先、またはゴールの先の線の終わりより先。ゴールから 2.4 km 以内。900 m より先は 350 m² 以上) を、緯度・経度のまま入れる
 出典: Microsoft Global ML Building Footprints (高さも同じデータの推定値。市の中心部の高いビルは低めに出る)
 使い方: python3 tools/fetch_skyline.py   (tools/fetch_buildings.py --adelaide-tail の後。キャッシュ: tools/real-cache/buildings/)
"""
import gzip, json, math, os, re
import numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FIN = (-34.93056, 138.62128); RMAX = 2400; AMIN = 350
L = json.load(open(os.path.join(ROOT, "tools", "real-cache", "adelaide-tail", "line.json")))
LA, LO = np.array([r[1] for r in L]), np.array([r[2] for r in L])
KX, KY = 111320 * math.cos(math.radians(FIN[0])), 110950
out = []
for f in sorted(os.listdir(os.path.join(ROOT, "tools", "real-cache", "buildings"))):
    if not f.endswith(".csv.gz"): continue
    for l in gzip.open(os.path.join(ROOT, "tools", "real-cache", "buildings", f), "rt"):
        if not l.strip(): continue
        ft = json.loads(l); c = np.array(ft["geometry"]["coordinates"][0][:-1], dtype=float)
        if len(c) < 3: continue
        lo, la = c[:, 0].mean(), c[:, 1].mean()
        dF = math.hypot((lo - FIN[1]) * KX, (la - FIN[0]) * KY)
        if dF > RMAX: continue
        d = np.hypot((LO - lo) * KX, (LA - la) * KY); j = int(np.argmin(d))
        if j < len(L) - 1 and d[j] <= (150 if L[j][0] >= 3025.5 else 600): continue   # ROUTE_BUILDINGS (道の km・横の距離) にあるもの
        xy = np.c_[(c[:, 0] - lo) * KX, (c[:, 1] - la) * KY]
        ar = 0.5 * abs(np.dot(xy[:, 0], np.roll(xy[:, 1], 1)) - np.dot(xy[:, 1], np.roll(xy[:, 0], 1)))
        if ar < (AMIN if dF > 900 else 60): continue   # 900 m より先は大きめの建物だけ
        w, v = np.linalg.eigh(np.cov(xy.T)); ang = math.atan2(v[0, 1], v[1, 1])
        u = xy @ v[:, 1]; s = xy @ v[:, 0]; Ln, Wd = u.max() - u.min(), s.max() - s.min()
        k = math.sqrt(min(1.0, ar / (Ln * Wd))); Ln, Wd = Ln * k, Wd * k
        h = ft.get("properties", {}).get("height", -1)
        out.append([round(la, 6), round(lo, 6), round(Ln, 1), round(Wd, 1), round(ang, 2), round(h, 1) if h and h > 0 else -1])
dst = os.path.join(ROOT, "js", "data", "route-buildings.js"); src = open(dst, encoding="utf-8").read()
src = re.sub(r"/\* ゴールから見える遠くの建物.*?\nconst ROUTE_SKYLINE=.*?;\n", "", src, flags=re.S)
src += ("/* ゴールから見える遠くの建物 (tools/fetch_skyline.py): [緯度, 経度, 長さ m, 幅 m, 長い向き (北から東回り rad), 高さ m (-1 = 不明)] */\n"
        "const ROUTE_SKYLINE=" + json.dumps(out, separators=(",", ":")) + ";\n")
open(dst, "w", encoding="utf-8").write(src)
print("建物", len(out), "・高さあり", sum(1 for r in out if r[5] > 0), "・最高", max(r[5] for r in out), "m")
