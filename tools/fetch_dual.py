#!/usr/bin/env python3
"""上下線が分かれた区間の、上り・下りの車道の中心の間隔 (Overture Maps Foundation の transportation/segment: OpenStreetMap ほか, ODbL)
 → js/data/route-dual.js

 ルートに直交する線と、逆向きの幹線道路 (trunk・primary) の交点までの距離を 50 m おきに測る。1.35 km (Tiger Brennan Drive へ入る所) から、逆向きの線が無くなる所まで。
 使い方: python3 tools/fetch_dual.py   (キャッシュ: tools/real-cache/overture/)
"""
import json, math, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.argv = [sys.argv[0], "0", "60"]
src = open(os.path.join(HERE, "fetch_crossings.py"), encoding="utf-8").read()
exec(compile(src[:src.index("def at_rules")], "fetch_crossings.py", "exec"))   # 道の座標 (RX, RY, RK) と parts() を使う
import pyarrow.parquet as pq, shapely

lines = []
for p in parts():
    for r in pq.read_table(p, columns=["geometry", "bbox", "class"]).to_pylist():
        b = r["bbox"]
        if r["class"] not in ("trunk", "primary") or b["xmin"] > RO.max() or b["xmax"] < RO.min() or b["ymin"] > RA.max() or b["ymax"] < RA.min(): continue
        c = np.array(shapely.from_wkb(r["geometry"]).coords); lines.append(shapely.LineString(np.c_[xy(c[:, 1], c[:, 0])]))
tree = shapely.STRtree(lines)
def pos(k): return np.interp(k, RK, RX), np.interp(k, RK, RY)
ks, sep = np.arange(1.35, 60, 0.05), []
for k in ks:
    (x, y), (xa, ya), (xb, yb) = pos(k), pos(k - 0.03), pos(k + 0.03)
    h = math.atan2(xb - xa, yb - ya); rx, ry = math.cos(h), -math.sin(h); own, opp = [], []
    cut = shapely.LineString([(x - 8 * rx, y - 8 * ry), (x + 60 * rx, y + 60 * ry)])
    for j in tree.query(cut):
        q = lines[j].intersection(cut)
        for g in getattr(q, "geoms", [q]):
            if g.geom_type != "Point": continue
            f = lines[j].project(g); a, b = lines[j].interpolate(max(0, f - 3)), lines[j].interpolate(f + 3)
            d = (b.x - a.x) * math.sin(h) + (b.y - a.y) * math.cos(h); o = (g.x - x) * rx + (g.y - y) * ry
            if d > 4 and abs(o) < 6: own.append(o)
            if d < -4 and o > 7: opp.append(o)
    sep.append(min(opp) - (min(own, key=abs) if own else 0) if opp else np.nan)
sep = np.array(sep)
miss = np.isnan(sep); end = next(i for i in range(len(sep)) if miss[i:i + 20].all())   # 1 km 続けて無ければ終わり
ks, sep = ks[:end], sep[:end]; ok = ~np.isnan(sep); sep = np.interp(ks, ks[ok], sep[ok])
sep = np.array([np.median(sep[max(0, i - 3):i + 4]) for i in range(len(sep))]); sep = np.convolve(np.pad(sep, 2, "edge"), np.ones(5) / 5, "valid")
line = shapely.LineString(np.c_[ks * 20, sep]).simplify(0.6)   # 0.6 m 以内に間引く
out = [[round(x / 20, 2), round(y, 1)] for x, y in line.coords]
open(os.path.join(ROOT, "js", "data", "route-dual.js"), "w", encoding="utf-8").write(
    '"use strict";\n/* 上下線が分かれた区間の車道の中心の間隔 [km, m] (tools/fetch_dual.py が作成。Overture Maps Foundation の transportation: © OpenStreetMap contributors ほか, ODbL) */\n'
    "const ROUTE_DUAL=" + json.dumps(out, separators=(",", ":")) + ";\n")
print(len(out), "点", ks[0], "-", round(ks[-1], 2), "km 間隔", round(sep.min(), 1), "〜", round(sep.max(), 1), "m")
