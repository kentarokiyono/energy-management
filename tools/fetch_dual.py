#!/usr/bin/env python3
"""上下線が分かれた区間の、上り・下りの車道の中心の間隔 (Overture Maps Foundation の transportation/segment: OpenStreetMap ほか, ODbL)
 → js/data/route-dual.js

 ルートに直交する線と、逆向きの幹線道路 (trunk・primary) の交点までの距離を 50 m おきに測る。
 1.35 km (Tiger Brennan Drive へ入る所) から逆向きの線が無くなる所までと、2926 km (Port Wakefield の先) から Adelaide の町の道幅のデータが始まる 3019 km まで。
 使い方: python3 tools/fetch_dual.py            (両方を測って書く) / 引数 0 か 1 で片方だけ測り、もう片方は今の値のまま
   (キャッシュ: tools/real-cache/overture/)
"""
import json, math, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
PART = int(sys.argv[1]) if len(sys.argv) > 1 else None
if PART is None:
    import subprocess
    for i in "01": subprocess.run([sys.executable, __file__, i], check=True)
    sys.exit()
A, B = ((1.35, 60), (2895, 3018.99))[PART]
sys.argv = [sys.argv[0], str(int(A)), str(int(B) + 1)]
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
ks, sep = np.arange(A, B, 0.05), []
for k in ks:
    (x, y), (xa, ya), (xb, yb) = pos(k), pos(k - 0.03), pos(k + 0.03)
    h = math.atan2(xb - xa, yb - ya); rx, ry = math.cos(h), -math.sin(h); own, opp = [], []
    cut = shapely.LineString([(x - 8 * rx, y - 8 * ry), (x + (120 if PART else 60) * rx, y + (120 if PART else 60) * ry)])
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
miss = np.isnan(sep); beg = next(i for i in range(len(sep)) if not miss[i:i + 6].any())
end = next((i for i in range(beg, len(sep) - 20) if miss[i:i + 20].all()), len(sep))   # 1 km 続けて無ければ終わり
ks, sep = ks[beg:end], sep[beg:end]; ok = ~np.isnan(sep); sep = np.interp(ks, ks[ok], sep[ok])
sep = np.array([np.median(sep[max(0, i - 3):i + 4]) for i in range(len(sep))]); sep = np.convolve(np.pad(sep, 2, "edge"), np.ones(5) / 5, "valid")
line = shapely.LineString(np.c_[ks * 20, sep]).simplify(1.5 if PART else 0.6)   # 0.6 m (南は 1.5 m) 以内に間引く
out = [[round(x / 20, 2), round(y, 1)] for x, y in line.coords]
F = os.path.join(ROOT, "js", "data", "route-dual.js")
old = json.loads(open(F, encoding="utf-8").read().split("ROUTE_DUAL=")[1].rstrip(";\n")) if os.path.exists(F) else []
if old and not isinstance(old[0][0], list): old = [old]
all_ = [q for q in old if (q[0][0] > 1000) != bool(PART)] + [out]; all_.sort(key=lambda q: q[0][0])
open(F, "w", encoding="utf-8").write(
    '"use strict";\n/* 上下線が分かれた区間ごとの、車道の中心の間隔 [[km, m], ...] (tools/fetch_dual.py が作成。Overture Maps Foundation の transportation: © OpenStreetMap contributors ほか, ODbL) */\n'
    "const ROUTE_DUAL=" + json.dumps(all_, separators=(",", ":")) + ";\n")
print(len(out), "点", round(ks[0], 2), "-", round(ks[-1], 2), "km 間隔", round(sep.min(), 1), "〜", round(sep.max(), 1), "m", "測れなかった割合", round(float((~ok).mean()), 3))
