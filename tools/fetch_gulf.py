#!/usr/bin/env python3
"""Port Augusta の橋 (Joy Baluch AM Bridge) が渡る海峡 (Spencer Gulf の奥) の岸の線 → js/data/gulf.js

 Overture の base/water (© OpenStreetMap contributors, ODbL)。座標は js/data/town-streets.js の Port Augusta と同じ (町の始点からの東・北 m)。
 使い方: python3 tools/fetch_gulf.py   (キャッシュ: tools/real-cache/)
"""
import json, math, os, re, urllib.request, concurrent.futures as cf
import numpy as np, shapely, pyarrow.parquet as pq

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); CACHE = os.path.join(ROOT, "tools", "real-cache", "overture")
REL = "2026-11-18.0"; S3 = "https://overturemaps-us-west-2.s3.amazonaws.com/"; BOX = (137.745, -32.505, 137.785, -32.470)
D = next(d for d in json.loads(re.search(r"TOWN_STREETS=(\[.*\]);", open(os.path.join(ROOT, "js/data/town-streets.js"), encoding="utf-8").read(), re.S).group(1)) if d["name"] == "Port Augusta")
F = json.load(open(os.path.join(ROOT, "tools/town-frames.json"), encoding="utf-8"))["Port Augusta"]; KX, KY = 111320 * math.cos(math.radians(F["lat"])), 110540
N = np.array(D["node"]); en = lambda c: np.c_[(c[:, 0] - F["lon"]) * KX, (c[:, 1] - F["lat"]) * KY]

def water():
    p = os.path.join(CACHE, "port-augusta-water.json")
    if os.path.exists(p): return [shapely.from_wkt(w) for w in json.load(open(p))]
    import fsspec
    fs = fsspec.filesystem("https", client_kwargs={"trust_env": True}); hit = lambda b: b["xmin"] <= BOX[2] and b["xmax"] >= BOX[0] and b["ymin"] <= BOX[3] and b["ymax"] >= BOX[1]
    ks = re.findall(r"<Key>([^<]+)</Key>", urllib.request.urlopen(f"{S3}?list-type=2&prefix=release/{REL}/theme=base/type=water/").read().decode())
    def job(k):
        f = pq.ParquetFile(fs.open(S3 + k, block_size=4 << 20)); md = f.metadata; ix = {md.schema.column(i).path: i for i in range(md.num_columns)}; o = []
        for g in range(md.num_row_groups):
            s = lambda c: md.row_group(g).column(ix["bbox." + c]).statistics
            if s("xmin").min <= BOX[2] and s("xmax").max >= BOX[0] and s("ymin").min <= BOX[3] and s("ymax").max >= BOX[1]:
                o += [r["geometry"] for r in f.read_row_group(g, columns=["geometry", "class", "bbox"]).to_pylist() if r["class"] in ("ocean", "water") and hit(r["bbox"])]
        return o
    with cf.ThreadPoolExecutor(8) as ex: w = [shapely.make_valid(shapely.from_wkb(x)).intersection(shapely.box(*BOX)) for v in ex.map(job, ks) for x in v]
    os.makedirs(CACHE, exist_ok=True); json.dump([shapely.to_wkt(x) for x in w], open(p, "w")); return w

mid = [np.interp(2718.65, N[:, 0], N[:, i]) for i in (1, 2)]
U = shapely.union_all([shapely.transform(g, en) for g in water()]).buffer(4).buffer(-4).intersection(shapely.Point(mid).buffer(1300, quad_segs=6)).simplify(2.5)
U = max(getattr(U, "geoms", [U]), key=lambda g: g.area)
rings = [[round(v, 1) for p in r.coords[:-1] for v in p] for r in [U.exterior, *[i for i in U.interiors if shapely.Polygon(i).area > 400]]]
# 水面: 岸の斜面の下まで 10 m 広げ、80 m のマスで切って三角形に。km: 受け持つ区画 (一番近い道。橋の前後に収める)
W = U.buffer(10, quad_segs=2).simplify(1.5); V, ix, T = [], {}, []
def vid(p):
    k = (round(p[0], 1), round(p[1], 1))
    if k not in ix: ix[k] = len(V); j = np.hypot(N[:, 1] - k[0], N[:, 2] - k[1]).argmin(); V.append([*k, round(float(np.clip(N[j, 0], 2718.35, 2718.85)), 2)])
    return ix[k]
x0, y0, x1, y1 = W.bounds
for x in np.arange(x0, x1, 80):
    for y in np.arange(y0, y1, 80):
        c = W.intersection(shapely.box(x, y, x + 80, y + 80))
        for g in getattr(c, "geoms", [c]):
            if g.geom_type != "Polygon" or g.area < .5: continue
            for t in shapely.constrained_delaunay_triangles(g).geoms:
                q = [vid(p) for p in t.exterior.coords[:3]]
                if len(set(q)) == 3: T += q
js = ('"use strict";\n/* Port Augusta の橋が渡る海峡の岸の線と水面 (tools/fetch_gulf.py で作成)。Overture Maps Foundation の base/water: © OpenStreetMap contributors, ODbL。\n'
      ' 座標は TOWN_STREETS の Port Augusta と同じ。ring: 岸の線 (東 m, 北 m の並び。2 つ目以降は中の島)、v: (東, 北, 受け持ちの km)、t: 三角形 */\n'
      "const GULF=" + json.dumps({"ring": rings, "v": [a for p in V for a in p], "t": T}, separators=(",", ":")) + ";\n")
open(os.path.join(ROOT, "js/data/gulf.js"), "w", encoding="utf-8").write(js); print("岸の点", sum(len(r) for r in rings) // 2, "三角形", len(T) // 3, "KB", len(js) // 1024)
