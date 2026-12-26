#!/usr/bin/env python3
"""町の裏通り (Katherine / Tennant Creek / Alice Springs / Coober Pedy / Glendambo / Port Augusta) → js/data/town-streets.js

 Overture Maps Foundation の transportation/segment (© OpenStreetMap contributors, ODbL)。町の経路 (js/data/route-osm.js の prog を
 tools/town-frames.json の始点・方位から積分した線 = ゲームの道と同じ形) から 420 m 以内の道を、14 m 以下の間隔の点にする。
 座標は町の始点からの東・北 (m)。ゲームは本線の線 (node) の位置・向きに合わせて回して置く (js/render/scenery.js の cityStreets)
 使い方: python3 tools/fetch_town_streets.py   (キャッシュ: tools/real-cache/overture/)
"""
import json, math, os, re, sys, urllib.request, concurrent.futures as cf
import numpy as np, shapely, pyarrow.parquet as pq

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
CACHE = os.path.join(HERE, "real-cache", "overture"); REL = "2026-11-18.0"; S3 = "https://overturemaps-us-west-2.s3.amazonaws.com/"
TOWN = {"Katherine": (313.6, 322.68), "Tennant Creek": (984.2, 988.9), "Alice Springs": (1490.5, 1499.6), "Coober Pedy": (2178.4, 2182.22),
        "Glendambo": (2432.49, 2435.28), "Port Augusta": (2715.5, 2724.6)}   # 作る範囲 (km)。町の経路の外は js/data/route-shape.js の線
W = {"motorway": 7, "trunk": 7, "primary": 7, "secondary": 9, "tertiary": 9, "unclassified": 7.4, "residential": 7.4, "living_street": 6, "service": 5}
OFF = 420
APART = {"Alice Springs": (1498.03, 1498.45)}   # 反対車線が本線から大きく (最大 60 m) 離れて走る所: 本線に近い部分も残して、合流までつなぐ (km)
osm = open(os.path.join(ROOT, "js", "data", "route-osm.js"), encoding="utf-8").read()
TOWNS = {t["name"]: t for t in json.loads(re.search(r"OSM_TOWNS=(\[.*\]);", osm, re.S).group(1))}
FR = json.load(open(os.path.join(HERE, "town-frames.json"), encoding="utf-8"))
stats = json.load(open(os.path.join(CACHE, f"rgstats-seg-{REL}.json")))   # 区切りの範囲 (tools/fetch_crossings.py が作る)

shp = open(os.path.join(ROOT, "js", "data", "route-shape.js"), encoding="utf-8").read()
arr = lambda n: np.cumsum([int(x) for x in re.search(n + r":\[([-\d,]*)\]", shp).group(1).split(",")]) / 1e5
SLA, SLO = arr("lat"), arr("lon"); SK = np.arange(len(SLA)) * float(re.search(r"step:([\d.]+)", shp).group(1))

def full_line(t, f, a, b):   # 町の経路の前後を route-shape で a 〜 b km まで延ばす
    G = line_of(t, f); kx = 111320 * math.cos(math.radians(f["lat"])); add = []
    for lo, hi in ((a, G[0, 0]), (G[-1, 0], b)):
        k = np.arange(lo, hi - 1e-6, 0.004); la, ln = np.interp(k, SK, SLA), np.interp(k, SK, SLO)
        e, n = (ln - f["lon"]) * kx, (la - f["lat"]) * 110540; add.append(np.c_[k, e, n, np.arctan2(np.gradient(e), np.gradient(n))] if len(k) > 2 else np.zeros((0, 4)))
    G = np.r_[add[0], G, add[1]]; G[:, 3] = np.unwrap(G[:, 3]); G = G[(G[:, 0] >= a) & (G[:, 0] <= b)]; return G[np.argsort(G[:, 0], kind="stable")]

def line_of(t, f):   # [km, 東, 北, 向き]
    th, e, n, d = f["b0"], 0.0, 0.0, 0.0; out = [(t["km0"], 0.0, 0.0, th)]; pg = t["prog"]
    for i in range(0, len(pg), 2):
        m = max(1, int(pg[i] / 2)); s = pg[i] / m
        for _ in range(m):
            th += pg[i + 1] * s / 2; e += math.sin(th) * s; n += math.cos(th) * s; th += pg[i + 1] * s / 2; d += s; out.append((t["km0"] + d / 1000, e, n, th))
    return np.array(out)

def group(k, g):
    p = os.path.join(CACHE, f"town-{os.path.basename(k)[:10]}_{g}.parquet")
    if not os.path.exists(p):
        import fsspec
        fs = fsspec.filesystem("https", client_kwargs={"trust_env": True})
        pq.write_table(pq.ParquetFile(fs.open(S3 + k, block_size=8 << 20)).read_row_group(g, columns=["id", "geometry", "bbox", "subtype", "class", "subclass_rules", "names", "level_rules"]), p + ".tmp"); os.replace(p + ".tmp", p)
    return p

out, need = [], {}
for name in TOWN:
    f = FR[name]; dy = 0.09
    need[name] = [(k, g) for k, v in stats.items() for g, x0, x1, y0, y1 in v if x0 - dy < f["lon"] < x1 + dy and y0 - dy < f["lat"] < y1 + dy]
with cf.ThreadPoolExecutor(6) as ex: files = dict(zip(sorted({x for v in need.values() for x in v}), ex.map(lambda a: group(*a), sorted({x for v in need.values() for x in v}))))
for name in TOWN:
    t, f = TOWNS[name], FR[name]; A, B = TOWN[name]; G = full_line(t, f, A, B); kx, ky = 111320 * math.cos(math.radians(f["lat"])), 110540
    lines = []
    for key in need[name]:
        for r in pq.read_table(files[key], columns=["geometry", "subtype", "class", "subclass_rules", "level_rules"]).to_pylist():
            c = r["class"]
            if r["subtype"] != "road" or c not in W or any((l.get("value") or 0) and not ((name in APART or W[c] != 7) and l.get("between")) for l in r["level_rules"] or []): continue   # 全体が高架の道は除く。一部だけが橋 (小川を渡るなど) の道は残す (幹線は APART の町だけ)
            if c == "service" and any((s.get("value") or "") in ("parking_aisle", "driveway") for s in r["subclass_rules"] or []): continue
            q = np.array(shapely.from_wkb(r["geometry"]).coords)[:, :2]; q = np.c_[(q[:, 0] - f["lon"]) * kx, (q[:, 1] - f["lat"]) * ky]
            if (q.max(0) < G[:, 1:3].min(0) - OFF).any() or (q.min(0) > G[:, 1:3].max(0) + OFF).any(): continue
            g0 = shapely.LineString(q)
            if g0.length < 45 and W[c] in (7, 9): continue   # 交差点の中の短い渡り線
            if g0.length < 30: continue
            q = np.array(g0.simplify(0.4).segmentize(14).coords); cur = []
            def flush():
                if len(cur) > 1: lines.append([round(W[c] * 10)] + [round(v) for a in cur for v in a])
                cur.clear()
            for i, p in enumerate(q):
                d = np.hypot(G[:, 1] - p[0], G[:, 2] - p[1]); j = int(d.argmin()); th = G[j, 3]; v = p - G[j, 1:3]
                o = float(v[0] * math.cos(th) - v[1] * math.sin(th)); e = q[min(i + 1, len(q) - 1)] - q[max(0, i - 1)]; e = e / (np.hypot(*e) or 1)
                along = abs(e[0] * math.sin(th) + e[1] * math.cos(th))
                if j in (0, len(G) - 1) or d[j] > OFF or d[j] < 4 or (d[j] < 32 and along > 0.93 and W[c] == 7 and not (name in APART and APART[name][0] < G[j, 0] < APART[name][1])): flush(); continue   # 町の外・本線そのもの・対向車線
                cur.append((p[0] * 10, p[1] * 10, (G[j, 0] - A) * 1000, math.copysign(d[j], o)))
            flush()
    lines.sort(key=lambda a: a[3]); ks = np.arange(A, B, 0.05)
    node = [[round(float(np.interp(k, G[:, 0], G[:, i])), 3 if i < 3 else 4) for i in range(4)] for k in ks]
    out.append({"name": name, "km0": round(A, 4), "km1": round(B, 4), "node": node, "line": lines}); print(name, len(lines), "本", sum((len(a) - 1) // 4 for a in lines), "点")
s = ('"use strict";\n/* 町の裏通り (tools/fetch_town_streets.py が作成。Overture Maps Foundation の transportation: © OpenStreetMap contributors, ODbL)\n'
     ' node: 本線の線 [km, 東 m, 北 m, 向き (北から東回り rad)]。line: [道幅 0.1 m, (東 0.1 m, 北 0.1 m, km0 からの距離 m, 横の距離 m (左が負)), ...] */\n'
     'const TOWN_STREETS=' + json.dumps(out, separators=(",", ":")) + ";\n")
open(os.path.join(ROOT, "js", "data", "town-streets.js"), "w", encoding="utf-8").write(s); print(len(s) // 1024, "KB")
