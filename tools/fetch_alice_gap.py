#!/usr/bin/env python3
"""Alice Springs の南: 線路・トッド川の砂の川床・ヒービツリー・ギャップの岩山 → js/data/alice-gap.js

 線路: Overture の transportation/segment (Adelaide-Darwin Railway Line)、川床: Overture の base/water (どちらも © OpenStreetMap contributors, ODbL)。
 岩山: Copernicus DEM GLO-30 (© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA)。
 座標は js/data/town-streets.js の Alice Springs と同じ (町の始点からの東・北 m)。先に tools/fetch_town_streets.py を動かす
 使い方: python3 tools/fetch_alice_gap.py   (キャッシュ: tools/real-cache/)
"""
import glob, json, math, os, re, urllib.request, concurrent.futures as cf
import numpy as np, shapely, rasterio, pyarrow.parquet as pq

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); CACHE = os.path.join(ROOT, "tools", "real-cache", "overture")
REL = "2026-11-18.0"; S3 = "https://overturemaps-us-west-2.s3.amazonaws.com/"; BOX = (133.850, -23.745, 133.900, -23.690)
D = next(d for d in json.loads(re.search(r"TOWN_STREETS=(\[.*\]);", open(os.path.join(ROOT, "js/data/town-streets.js"), encoding="utf-8").read(), re.S).group(1)) if d["name"] == "Alice Springs")
F = json.load(open(os.path.join(ROOT, "tools/town-frames.json"), encoding="utf-8"))["Alice Springs"]; KX, KY = 111320 * math.cos(math.radians(F["lat"])), 110540
N0 = np.array(D["node"]); K = np.arange(N0[0, 0], N0[-1, 0], 0.002); G = np.c_[K, [np.interp(K, N0[:, 0], N0[:, i]) for i in (1, 2)][0], np.interp(K, N0[:, 0], N0[:, 2]), np.interp(K, N0[:, 0], N0[:, 3])]
en = lambda c: np.c_[(c[:, 0] - F["lon"]) * KX, (c[:, 1] - F["lat"]) * KY]

def rel(p):   # [km, 横 m (左が負)]
    d = np.hypot(G[:, 1] - p[0], G[:, 2] - p[1]); j = int(d.argmin()); o = (p[0] - G[j, 1]) * math.cos(G[j, 3]) - (p[1] - G[j, 2]) * math.sin(G[j, 3]); return G[j, 0], math.copysign(d[j], o)

def water():
    p = os.path.join(CACHE, "alice-water.json")
    if os.path.exists(p): return [shapely.from_wkt(w) for w in json.load(open(p))]
    import fsspec
    fs = fsspec.filesystem("https", client_kwargs={"trust_env": True}); hit = lambda b: b["xmin"] <= BOX[2] and b["xmax"] >= BOX[0] and b["ymin"] <= BOX[3] and b["ymax"] >= BOX[1]
    ks = re.findall(r"<Key>([^<]+)</Key>", urllib.request.urlopen(f"{S3}?list-type=2&prefix=release/{REL}/theme=base/type=water/").read().decode())
    def job(k):
        f = pq.ParquetFile(fs.open(S3 + k, block_size=4 << 20)); md = f.metadata; ix = {md.schema.column(i).path: i for i in range(md.num_columns)}; o = []
        for g in range(md.num_row_groups):
            s = lambda c: md.row_group(g).column(ix["bbox." + c]).statistics
            if s("xmin").min <= BOX[2] and s("xmax").max >= BOX[0] and s("ymin").min <= BOX[3] and s("ymax").max >= BOX[1]:
                o += [r["geometry"] for r in f.read_row_group(g, columns=["geometry", "class", "bbox"]).to_pylist() if r["class"] == "river" and hit(r["bbox"])]
        return o
    with cf.ThreadPoolExecutor(8) as ex: w = [shapely.from_wkb(x) for v in ex.map(job, ks) for x in v]
    json.dump([shapely.to_wkt(x) for x in w], open(p, "w")); return w

road = shapely.LineString(G[:, 1:3]); clip = shapely.box(*(en(np.array([BOX[:2]]))[0]), *(en(np.array([BOX[2:]]))[0]))
# 線路 (本線だけ)
rail = []
for p in glob.glob(os.path.join(CACHE, "town-part-00101_25.parquet")):
    for r in pq.read_table(p, columns=["geometry", "subtype", "names"]).to_pylist():
        if r["subtype"] == "rail" and "Railway" in ((r["names"] or {}).get("primary") or ""):
            g = shapely.LineString(en(np.array(shapely.from_wkb(r["geometry"]).coords))).intersection(clip)
            rail += [x for x in getattr(g, "geoms", [g]) if x.length > 60]
rail = shapely.line_merge(shapely.MultiLineString(rail)); rail = list(getattr(rail, "geoms", [rail]))
RL = []
for g in rail:
    q = np.array(g.simplify(0.3).segmentize(14).coords); RL.append([round(v, 1) if i < 2 else (round(v, 3) if i == 2 else round(v)) for p in q for i, v in enumerate((*p, *rel(p)))])
# 川床: 40 m のマスで切って三角形に
bed = shapely.union_all([shapely.Polygon(en(np.array(w.exterior.coords))).buffer(0) for w in water() if w.geom_type == "Polygon"]).intersection(clip).simplify(1.5).difference(road.buffer(26, cap_style="flat"))
bed = shapely.union_all([g for g in getattr(bed, "geoms", [bed]) if g.area > 8000 and g.distance(road) < 520])
V, ix, T = [], {}, []
def vid(p):
    k = (round(p[0], 1), round(p[1], 1))
    if k not in ix: ix[k] = len(V); a = rel(k); V.append([k[0], k[1], round(a[0], 3), round(a[1])])
    return ix[k]
x0, y0, x1, y1 = bed.bounds
for x in np.arange(x0, x1, 40):
    for y in np.arange(y0, y1, 40):
        c = bed.intersection(shapely.box(x, y, x + 40, y + 40))
        for g in getattr(c, "geoms", [c]):
            if g.geom_type != "Polygon" or g.area < 2 or g.distance(road) > 460: continue
            for t in shapely.constrained_delaunay_triangles(g).geoms: T += [vid(p) for p in list(t.exterior.coords)[:3]]
# 岸のユーカリ (リバーレッドガム): 川床の縁の内外 12 m に
rng = np.random.default_rng(7); gum = []
for g in getattr(bed, "geoms", [bed]):
    b = g.exterior
    for d in np.arange(0, b.length, 13):
        p = np.array(b.interpolate(d + rng.uniform(0, 9)).coords[0]) + rng.uniform(-11, 11, 2); r = rel(p)
        if abs(r[1]) > 440 or road.distance(shapely.Point(p)) < 24 or any(g2.distance(shapely.Point(p)) < 7 for g2 in rail): continue
        gum.append([round(p[0]), round(p[1]), round(r[0], 3), round(r[1])])
# 岩山: 道が抜ける所を挟む東西の稜線。30 m のマスの高さ (道との差)。道・線路・川床の近くは 0 へ
tif = glob.glob(os.path.join(ROOT, "tools/real-cache/dem30/*S24_00_E133*.tif"))[0]
with rasterio.open(tif) as r: Z = r.read(1).astype(float); A = r.transform
def dem(e, n):
    c = (F["lon"] + e / KX - A.c) / A.a - .5; r = (F["lat"] + n / KY - A.f) / A.e - .5; c0, r0 = np.floor(c).astype(int), np.floor(r).astype(int); u, v = c - c0, r - r0
    return (Z[r0, c0] * (1 - u) + Z[r0, c0 + 1] * u) * (1 - v) + (Z[r0 + 1, c0] * (1 - u) + Z[r0 + 1, c0 + 1] * u) * v
g0 = G[(G[:, 0] > 1497.9) & (G[:, 0] < 1499.6)]; KZ = [round(float(z), 1) for z in dem(g0[:, 1], g0[:, 2])[::50]]; print("道の高さ", KZ)
c = G[np.argmin(abs(G[:, 0] - 1498.75))]; e = np.arange(c[1] - 1800, c[1] + 1801, 30); n = np.arange(c[2] - 700, c[2] + 1301, 30); E, NN = np.meshgrid(e, n); base = float(np.median(KZ))
H = dem(E, NN) - base; keep = shapely.union_all([road, *rail]); P = shapely.points(E, NN); dr = shapely.distance(P, keep); db = shapely.distance(P, bed)
H = np.clip(H - 5, 0, None) * np.clip((dr - 26) / 45, 0, 1) * np.clip((db - 4) / 30, 0, 1)
edge = np.minimum.reduce([E - e[0], e[-1] - E, NN - n[0], n[-1] - NN]); H *= np.clip(edge / 210, 0, 1); print("岩山", H.shape, "最高", H.max().round(), "道から 150 m 以内の最高", H[dr < 150].max().round())
out = {"rail": RL, "bedV": [v for p in V for v in p], "bedT": T, "gum": [v for p in gum for v in p],
       "hill": {"e0": round(float(e[0]), 1), "n0": round(float(n[0]), 1), "d": 30, "nx": len(e), "h": [int(round(v)) for v in H.ravel()]}}
s = ('"use strict";\n/* Alice Springs の南の線路・トッド川の川床・ヒービツリー・ギャップの岩山 (tools/fetch_alice_gap.py が作成)\n'
     ' 線路・川床: Overture Maps Foundation, © OpenStreetMap contributors (ODbL)。岩山: Copernicus DEM GLO-30 (© DLR e.V. / Airbus, COPERNICUS, EU・ESA)\n'
     ' 座標は TOWN_STREETS の Alice Springs と同じ。rail・bedV・gum: (東 m, 北 m, km, 横 m (左が負)) の並び、bedT: 三角形、hill: 30 m のマスの高さ m (行は南から北) */\n'
     "const ALICE_GAP=" + json.dumps(out, separators=(",", ":")) + ";\n")
open(os.path.join(ROOT, "js/data/alice-gap.js"), "w", encoding="utf-8").write(s); print("線路", [len(r) // 4 for r in RL], "川床", len(V), len(T) // 3, "木", len(gum), len(s) // 1024, "KB")
