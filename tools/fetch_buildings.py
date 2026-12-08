#!/usr/bin/env python3
"""道の近くの建物 (Microsoft Global ML Building Footprints: 衛星画像から機械学習で取り出した建物の形, ODbL)
 → js/data/route-buildings.js

 1. 一覧 (dataset-links.csv) から、道 (js/data/route-shape.js) が通る区画 (quadkey 9: 約 70 km 四方) のファイルを落とす
 2. 建物の形を、道 (町の区間は OSM の町の経路: tools/fetch_osm_towns.py --frames tools/town-frames.json で作る始点・方位から) から 600 m 以内のものだけ残し、「道の km・道からの横の距離 (左が負)・幅・奥行き・道に対する向き・高さ」の四角形にする
    (向き・幅・奥行きは、形の点の主軸から)
 使い方: python3 tools/fetch_buildings.py [--adelaide-tail: km 2998 から先だけ作り直す]   (キャッシュ: tools/real-cache/buildings/)
"""
import csv, gzip, io, json, math, os, re, sys, urllib.request
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", "real-cache", "buildings"); os.makedirs(CACHE, exist_ok=True)
LIST = "https://minedbuildings.z5.web.core.windows.net/global-buildings/dataset-links.csv"
MAXOFF = 600
MAXFIN = 150   # ゴールの公園のまわり (km 3025.5 から先) は道の近くだけ。遠くは tools/fetch_skyline.py が緯度・経度で入れる (カーブの近くで横の距離が大きいと位置が崩れる)
UA = {"User-Agent": "bwsc-sim-data-tool/1.0 (buildings)"}

def get(url, name):
    p = os.path.join(CACHE, name)
    if not os.path.exists(p):
        for k in range(6):   # 途中で切れたら少し待ってやり直す
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300) as r: data = r.read()
                break
            except Exception as e:
                print(f"  再試行 {k + 1}: {e}", file=sys.stderr); import time; time.sleep(5 * (k + 1))
        else: raise SystemExit("取れません: " + url[:100])
        open(p, "wb").write(data)
    return open(p, "rb").read()

# ---- 道の位置 (100 m ごと) ----
src = open(os.path.join(ROOT, "js", "data", "route-shape.js"), encoding="utf-8").read()
def arr(name): return [int(x) for x in re.search(name + r":\[([-\d,]*)\]", src).group(1).split(",")]
LA, LO = np.cumsum(arr("lat")) / 1e5, np.cumsum(arr("lon")) / 1e5
STEP = float(re.search(r"step:([\d.]+)", src).group(1))
lat0 = LA.mean(); KX = 111320 * math.cos(math.radians(lat0))   # (区画ごとに緯度で直す)

def quadkey(lat, lon, z=9):
    s = math.sin(math.radians(lat)); x = (lon + 180) / 360; y = 0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)
    n = 2 ** z; tx, ty = min(n - 1, int(x * n)), min(n - 1, int(y * n)); q = ""
    for i in range(z, 0, -1):
        d = 0; m = 1 << (i - 1)
        if tx & m: d += 1
        if ty & m: d += 2
        q += str(d)
    return q

# --adelaide-tail: km 2998 から先 (Adelaide) だけ作り直す。道は tools/fix_adelaide_tail.py --line の線 (2 m ごと)、ほかの区間の建物はそのまま
TAIL = None
if "--adelaide-tail" in sys.argv:
    TAIL = json.load(open(os.path.join(ROOT, "tools", "real-cache", "adelaide-tail", "line.json")))
    LA, LO = np.array([r[1] for r in TAIL]), np.array([r[2] for r in TAIL])
need = set()
for la, lo in zip(LA, LO):
    for dla in (-0.008, 0, 0.008):
        for dlo in (-0.008, 0, 0.008): need.add(quadkey(la + dla, lo + dlo))
rows = list(csv.DictReader(io.StringIO(get(LIST, "dataset-links.csv").decode())))
files = [r for r in rows if r["Location"] == "Australia" and r["QuadKey"] in need]
print(f"道の区画 {len(need)} 個・ファイル {len(files)} 個")

# ---- 投影に使う道 (ゲームの道と同じ形): 町の区間は OSM の町の経路 (js/data/route-osm.js の prog を、
#  tools/town-frames.json の始点・方位から積分)。始点が無い町は建物を出さない (ゲームは今の決まりの家のまま)。それ以外は route-shape ----
osm = open(os.path.join(ROOT, "js", "data", "route-osm.js"), encoding="utf-8").read()
TOWNS = json.loads(re.search(r"OSM_TOWNS=(\[.*\]);", osm, re.S).group(1))
fp = os.path.join(ROOT, "tools", "town-frames.json")
FR = json.load(open(fp, encoding="utf-8")) if os.path.exists(fp) else {}
pieces, skip = [], []   # pieces: [(lat[], lon[], km[])]
for t in ([] if TAIL else TOWNS):
    km0, km1, f = t["km0"], t["km0"] + t["len"] / 1000, FR.get(t["name"])
    if not f or abs(f["len"] - t["len"]) > 1.0 or abs(f["km0"] - km0) > 0.002:
        print(f"  町 {t['name']}: 始点・方位なし (または経路が今のデータと違う) → 建物を出さない"); skip.append([round(km0, 4), round(km1, 4)]); continue
    la, lo, th = f["lat"], f["lon"], f["b0"]; kx = 111320 * math.cos(math.radians(la)); d = 0.0
    A, O, K = [la], [lo], [km0]; pg = t["prog"]
    for i in range(0, len(pg), 2):
        L, k = pg[i], pg[i + 1]; n = max(1, int(L / 2))
        for _ in range(n):
            th += k * L / n / 2; la += math.cos(th) * L / n / 110540; lo += math.sin(th) * L / n / kx; th += k * L / n / 2; d += L / n
            A.append(la); O.append(lo); K.append(km0 + d / 1000)
    pieces.append((A, O, K)); print(f"  町 {t['name']}: OSM の経路 {len(A)} 点")
rng = [(t["km0"], t["km0"] + t["len"] / 1000) for t in TOWNS]
cur = None
if TAIL: pieces.append(([r[1] for r in TAIL], [r[2] for r in TAIL], [r[0] for r in TAIL])); LA = []
for i in range(len(LA)):
    km = i * STEP
    if any(a <= km <= b for a, b in rng):
        if cur: pieces.append(cur); cur = None
        continue
    if cur is None: cur = ([], [], [])
    cur[0].append(LA[i]); cur[1].append(LO[i]); cur[2].append(km)
if cur: pieces.append(cur)
SA, SB, KA, KB = [], [], [], []   # 線分 (緯度, 経度) の両端と km
for A, O, K in pieces:
    for j in range(len(A) - 1):
        SA.append((A[j], O[j])); SB.append((A[j + 1], O[j + 1])); KA.append(K[j]); KB.append(K[j + 1])
SA, SB, KA, KB = np.array(SA), np.array(SB), np.array(KA), np.array(KB)

def project(lat, lon, cand):
    """(距離, km, 横の距離 (右 +), 道の方位) — cand: 線分の番号"""
    c = math.cos(math.radians(lat))
    ax, ay = (SA[cand, 1] - lon) * 111320 * c, (SA[cand, 0] - lat) * 111320
    bx, by = (SB[cand, 1] - lon) * 111320 * c, (SB[cand, 0] - lat) * 111320
    dx, dy = bx - ax, by - ay; L2 = dx * dx + dy * dy + 1e-9
    t = np.clip(-(ax * dx + ay * dy) / L2, 0, 1); px, py = ax + dx * t, ay + dy * t
    dist = np.hypot(px, py); j = int(np.argmin(dist))
    side = 1 if (dx[j] * (-ay[j]) - dy[j] * (-ax[j])) < 0 else -1   # 進む向きの右 = +
    return dist[j], KA[cand[j]] + (KB[cand[j]] - KA[cand[j]]) * t[j], side * dist[j], math.atan2(dx[j], dy[j])

out = []
for f in files:
    qk = f["QuadKey"]; raw = gzip.decompress(get(f["Url"], f"q{qk}.csv.gz")).decode()
    # 区画の範囲の近くの道の点だけ
    feats = [json.loads(l) for l in raw.splitlines() if l.strip()]
    if not feats: continue
    lons = [p[0] for ft in feats for p in ft["geometry"]["coordinates"][0]]; lats = [p[1] for ft in feats for p in ft["geometry"]["coordinates"][0]]
    bb = (min(lats) - 0.01, max(lats) + 0.01, min(lons) - 0.01, max(lons) + 0.01)
    cand = np.nonzero((SA[:, 0] >= bb[0]) & (SA[:, 0] <= bb[1]) & (SA[:, 1] >= bb[2]) & (SA[:, 1] <= bb[3]))[0]
    if not len(cand): continue
    n0 = len(out)
    for ft in feats:
        pts = np.array(ft["geometry"]["coordinates"][0][:-1], dtype=float)
        if len(pts) < 3: continue
        cx, cy = pts[:, 0].mean(), pts[:, 1].mean()
        pr = project(cy, cx, cand)
        if pr[0] > (MAXFIN if TAIL and pr[1] >= 3025.5 else MAXOFF): continue
        if TAIL and pr[1] >= TAIL[-1][0] - 0.001: continue   # 線の終わりより先 (横に並べると重なる) は tools/fetch_skyline.py が緯度・経度で入れる
        c = math.cos(math.radians(cy)); xy = np.c_[(pts[:, 0] - cx) * 111320 * c, (pts[:, 1] - cy) * 111320]
        w, v = np.linalg.eigh(np.cov(xy.T)); ax = v[:, 1]; ang = math.atan2(ax[0], ax[1])   # 主軸の向き (北から東回り)
        u = xy @ v[:, 1]; s = xy @ v[:, 0]; L, Wd = u.max() - u.min(), s.max() - s.min()
        ar = 0.5 * abs(np.dot(xy[:, 0], np.roll(xy[:, 1], 1)) - np.dot(xy[:, 1], np.roll(xy[:, 0], 1)))   # 形の面積
        if L * Wd > 0: kk = math.sqrt(min(1.0, ar / (L * Wd))); L, Wd = L * kk, Wd * kk   # L 字などは四角形を面積に合わせて縮める (隣と重ならない)
        if L < 3 or Wd < 2 or L > 200: continue
        rel = (ang - pr[3] + math.pi) % math.pi   # 道に対する向き (0〜π)
        h = ft.get("properties", {}).get("height", -1)
        out.append([round(pr[1], 3), round(pr[2], 1), round(L, 1), round(Wd, 1), round(rel, 2), round(h, 1) if h and h > 0 else -1])
    print(f"  区画 {qk}: 建物 {len(feats)} → 道の近く {len(out) - n0}", flush=True)
dst = os.path.join(ROOT, "js", "data", "route-buildings.js")
if TAIL:   # 今のファイルの km 2998 より前と、Adelaide 以外の「建物なし」の町を残す
    k0 = TAIL[0][0] + 0.01; out = [r for r in out if r[0] >= k0]
    old = open(dst, encoding="utf-8").read()
    out += [r for r in json.loads(re.search(r"ROUTE_BUILDINGS=(\[.*?\]);", old, re.S).group(1)) if r[0] < k0]
    skip = [r for r in json.loads(re.search(r"ROUTE_BUILDINGS_SKIP=(\[.*?\]);", old, re.S).group(1)) if r[1] < k0]
out.sort()
with open(dst, "w", encoding="utf-8") as fo:
    fo.write('"use strict";\n/* 道の近く (600 m 以内) の建物 (tools/fetch_buildings.py が作成)\n'
             ' 出典: Microsoft Global ML Building Footprints (衛星画像から機械学習で取り出した建物の形, ODbL)\n'
             ' [道の km, 道からの横の距離 m (左が負), 長さ m, 幅 m, 道に対する向き rad, 高さ m (-1 = 不明)] */\n')
    fo.write("const ROUTE_BUILDINGS=" + json.dumps(out, separators=(",", ":")) + ";\n")
    fo.write("/* 建物を出していない町の区間 (km): ゲームは今の決まりで家を置く */\nconst ROUTE_BUILDINGS_SKIP=" + json.dumps(skip) + ";\n")
print("書き出し:", dst, os.path.getsize(dst) // 1024, "KB・建物", len(out))
