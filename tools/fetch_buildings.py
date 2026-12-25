#!/usr/bin/env python3
"""道の近くの建物 (Overture Maps Foundation の buildings: OpenStreetMap + Microsoft ML Building Footprints などをまとめたもの, ODbL)
 → js/data/route-buildings.js

 1. Overture の S3 (公開・匿名) の建物の parquet の区切り (row group) の範囲 (bbox) を調べ、道 (js/data/route-shape.js) に掛かる区切りだけ落とす
 2. 建物の形を、道 (町の区間は OSM の町の経路: tools/fetch_osm_towns.py --frames で作る始点・方位から) から 600 m 以内のものだけ残し、
    「道の km・道からの横の距離 (左が負)・長さ・幅・道に対する向き・高さ・種類・屋根」にする (向き・長さ・幅は形の点の主軸から)
    L 字・T 字などの四角でない形は、主軸に沿った四角 (最大 5 つ) に分け、それぞれの中心を道の km・横の距離で持つ
 使い方: python3 tools/fetch_buildings.py [--frames tools/town-frames.json] [--adelaide-tail: km 2998 から先だけ作り直す] [--range A B: A〜B km だけ作り直す]
 (キャッシュ: tools/real-cache/overture/。pip install pyarrow fsspec aiohttp shapely)
"""
import json, math, os, re, sys, urllib.request
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", "real-cache", "overture"); os.makedirs(CACHE, exist_ok=True)
REL = "2026-11-18.0"
S3 = "https://overturemaps-us-west-2.s3.amazonaws.com/"
PFX = f"release/{REL}/theme=buildings/type=building/"
MAXOFF = 600
FAROFF, FARH = 900, 12   # 600〜900 m は、高さ 12 m 以上の建物だけ (町の遠景)
MAXFIN = 150   # ゴールの公園のまわり (km 3025.5 から先) は道の近くだけ。遠くは tools/fetch_skyline.py が緯度・経度で入れる (カーブの近くで横の距離が大きいと位置が崩れる)
COLS = ["id", "geometry", "bbox", "height", "num_floors", "roof_shape", "class", "is_underground"]
# ---- 道の位置 (100 m ごと) ----
src = open(os.path.join(ROOT, "js", "data", "route-shape.js"), encoding="utf-8").read()
def arr(name): return [int(x) for x in re.search(name + r":\[([-\d,]*)\]", src).group(1).split(",")]
LA, LO = np.cumsum(arr("lat")) / 1e5, np.cumsum(arr("lon")) / 1e5
STEP = float(re.search(r"step:([\d.]+)", src).group(1))
lat0 = LA.mean(); KX = 111320 * math.cos(math.radians(lat0))   # (区画ごとに緯度で直す)


# --adelaide-tail: km 2998 から先 (Adelaide) だけ作り直す。道は tools/fix_adelaide_tail.py --line の線 (2 m ごと)、ほかの区間の建物はそのまま
TAIL = None
if "--adelaide-tail" in sys.argv:
    TAIL = json.load(open(os.path.join(ROOT, "tools", "real-cache", "adelaide-tail", "line.json")))
    LA, LO = np.array([r[1] for r in TAIL]), np.array([r[2] for r in TAIL])
# --range A B: その範囲だけ作り直し、ほかの行と遠景は今のファイルのまま
RANGE = [float(x) for x in sys.argv[sys.argv.index("--range") + 1:][:2]] if "--range" in sys.argv else None
def overture_parts():
    """道に掛かる区切りを落として (キャッシュ) そのファイル名の一覧を返す"""
    import fsspec, pyarrow.parquet as pq, concurrent.futures as cf
    fs = fsspec.filesystem("https", client_kwargs={"trust_env": True})
    sp = os.path.join(CACHE, f"rgstats-{REL}.json")
    if os.path.exists(sp): st = json.load(open(sp))
    else:
        keys = re.findall(r"<Key>([^<]*)", urllib.request.urlopen(S3 + "?list-type=2&prefix=" + PFX).read().decode())
        def stats(k):
            m = pq.ParquetFile(fs.open(S3 + k, block_size=1 << 16)).metadata
            nm = [m.schema.column(i).path for i in range(m.num_columns)]; ix = [nm.index("bbox." + n) for n in ("xmin", "xmax", "ymin", "ymax")]
            return k, [[g] + [(m.row_group(g).column(i).statistics.min if j % 2 == 0 else m.row_group(g).column(i).statistics.max) for j, i in enumerate(ix)]
                       for g in range(m.num_row_groups)]
        with cf.ThreadPoolExecutor(16) as ex: st = dict(ex.map(stats, keys))
        json.dump(st, open(sp, "w"))
    LA_, LO_ = (LA, LO) if not RANGE else (a[int((RANGE[0] - 1) / STEP):int((RANGE[1] + 1) / STEP)] for a in (LA, LO))
    out = []
    for k, v in st.items():
        for g, x0, x1, y0, y1 in v:
            if ((LO_ > x0 - 0.008) & (LO_ < x1 + 0.008) & (LA_ > y0 - 0.008) & (LA_ < y1 + 0.008)).any():
                p = os.path.join(CACHE, f"{os.path.basename(k)[:10]}_{g}.parquet")
                if not os.path.exists(p):
                    pq.write_table(pq.ParquetFile(fs.open(S3 + k, block_size=8 << 20)).read_row_group(g, columns=COLS), p); print("  落とした:", p, flush=True)
                out.append(p)
    return out
files = overture_parts()
print(f"Overture の区切り {len(files)} 個")

# ---- 投影に使う道 (ゲームの道と同じ形): 町の区間は OSM の町の経路 (js/data/route-osm.js の prog を、
#  tools/town-frames.json の始点・方位から積分)。始点が無い町は建物を出さない (ゲームは今の決まりの家のまま)。それ以外は route-shape ----
osm = open(os.path.join(ROOT, "js", "data", "route-osm.js"), encoding="utf-8").read()
TOWNS = json.loads(re.search(r"OSM_TOWNS=(\[.*\]);", osm, re.S).group(1))
fp = sys.argv[sys.argv.index("--frames") + 1] if "--frames" in sys.argv else os.path.join(ROOT, "tools", "town-frames.json")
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

# 種類: 1 家 2 物置・車庫 3 倉庫・工場・農場 4 店・事務所 5 学校・教会・役所など 6 集合住宅 7 屋根だけ (ひさし・給油所)
CLS = {**dict.fromkeys("house residential detached semidetached_house terrace bungalow cabin hut farm static_caravan dormitory".split(), 1),
       **dict.fromkeys("shed garage garages carport storage_tank toilets kiosk".split(), 2),
       **dict.fromkeys("industrial warehouse greenhouse hangar farm_auxiliary barn service manufacture cowshed stable silo transportation".split(), 3),
       **dict.fromkeys("commercial retail supermarket office hotel motel".split(), 4),
       **dict.fromkeys("school church public hospital civic university college government sports_hall community_centre fire_station police train_station kindergarten chapel religious museum".split(), 5),
       **dict.fromkeys("apartments".split(), 6), **dict.fromkeys("roof".split(), 7)}
ROOF = {"flat": 1, "gabled": 2, "hipped": 3, "half-hipped": 3, "skillion": 4, "pyramidal": 3, "dome": 1, "round": 1}

def rect_parts(u, w, poly):
    """四角でない形を、主軸に沿った四角 (最大 5 つ) に分ける。u, w: 主軸と横の座標 (m)。[(中心 u, 中心 w, 長さ, 幅)]"""
    import shapely
    U0, U1, W0, W1 = u.min(), u.max(), w.min(), w.max(); c = max(0.5, max(U1 - U0, W1 - W0) / 80)
    nu, nw = max(1, int(math.ceil((U1 - U0) / c))), max(1, int(math.ceil((W1 - W0) / c)))
    gu, gw = U0 + (np.arange(nu) + 0.5) * c, W0 + (np.arange(nw) + 0.5) * c
    GU, GW = np.meshgrid(gu, gw, indexing="ij")
    free = shapely.contains_xy(poly, GU, GW)
    tot = free.sum()
    if tot < 8: return None
    def edges(v, n):   # 候補の辺: 頂点の座標 (近いものはまとめる) → 格子の番号
        e = np.unique(np.clip(np.round((np.sort(v) - (U0 if n == nu else W0)) / c).astype(int), 0, n))
        e = e[np.r_[True, np.diff(e) > 1]]
        if len(e) > 16: e = np.unique(np.r_[0, n, e[np.linspace(0, len(e) - 1, 16).astype(int)]])
        return np.unique(np.r_[0, n, e])
    eu, ew = edges(u, nu), edges(w, nw)
    A = np.array([(a, b, d, e) for i, a in enumerate(eu) for b in eu[i + 1:] for j, d in enumerate(ew) for e in ew[j + 1:]])
    parts, got = [], 0
    for _ in range(5):
        S = np.zeros((nu + 1, nw + 1)); S[1:, 1:] = free.cumsum(0).cumsum(1)
        n = S[A[:, 1], A[:, 3]] - S[A[:, 0], A[:, 3]] - S[A[:, 1], A[:, 2]] + S[A[:, 0], A[:, 2]]
        area = (A[:, 1] - A[:, 0]) * (A[:, 3] - A[:, 2]); ok = (n >= area * 0.94) & (area * c * c >= 9) & (np.minimum(A[:, 1] - A[:, 0], A[:, 3] - A[:, 2]) * c >= 2.5)
        if not ok.any(): break
        k = int(np.argmax(np.where(ok, n, -1))); a, b, d, e = A[k]
        if n[k] < tot * 0.06: break
        parts.append(((U0 + (a + b) / 2 * c), (W0 + (d + e) / 2 * c), (b - a) * c, (e - d) * c)); got += n[k]; free[a:b, d:e] = False
        if got >= tot * 0.93: break
    return parts if len(parts) >= 2 else None

out, nparts = [], 0
for fpq in files:
    import pyarrow.parquet as pq, shapely
    T = pq.read_table(fpq, columns=COLS).to_pydict()
    bbs = T["bbox"]
    xs = [b["xmin"] for b in bbs] + [b["xmax"] for b in bbs]; ys = [b["ymin"] for b in bbs] + [b["ymax"] for b in bbs]
    bb = (min(ys) - 0.01, max(ys) + 0.01, min(xs) - 0.01, max(xs) + 0.01)
    cand = np.nonzero((SA[:, 0] >= bb[0]) & (SA[:, 0] <= bb[1]) & (SA[:, 1] >= bb[2]) & (SA[:, 1] <= bb[3]))[0]
    if not len(cand): continue
    # 道の点から遠い建物は先に落とす (速さ)
    cx0 = np.array([(b["xmin"] + b["xmax"]) / 2 for b in bbs]); cy0 = np.array([(b["ymin"] + b["ymax"]) / 2 for b in bbs])
    from scipy.spatial import cKDTree
    c0 = math.cos(math.radians(cy0.mean())); P = np.r_[SA[cand], SB[cand]]
    near = cKDTree(np.c_[P[:, 1] * c0, P[:, 0]]).query(np.c_[cx0 * c0, cy0], distance_upper_bound=0.012)[0] < 1
    n0 = len(out)
    for i in np.nonzero(near)[0]:
        if T["is_underground"][i]: continue
        g = shapely.from_wkb(T["geometry"][i])
        for poly in (g.geoms if g.geom_type == "MultiPolygon" else [g] if g.geom_type == "Polygon" else []):
            pts = np.array(poly.exterior.coords[:-1], dtype=float)
            if len(pts) < 3: continue
            ct = poly.centroid; cx, cy = ct.x, ct.y
            pr = project(cy, cx, cand)
            if pr[0] > (MAXFIN if TAIL and pr[1] >= 3025.5 else MAXOFF):
                hh = T["height"][i] or (T["num_floors"][i] or 0) * 3.2
                if pr[0] > FAROFF or hh < FARH or (TAIL and pr[1] >= 3025.5): continue
            if TAIL and pr[1] >= TAIL[-1][0] - 0.001: continue   # 線の終わりより先 (横に並べると重なる) は tools/fetch_skyline.py が緯度・経度で入れる
            c = math.cos(math.radians(cy)); xy = np.c_[(pts[:, 0] - cx) * 111320 * c, (pts[:, 1] - cy) * 111320]
            wv, v = np.linalg.eigh(np.cov(xy.T)); ang = math.atan2(v[0, 1], v[1, 1])   # 主軸の向き (北から東回り)
            u = xy @ v[:, 1]; w = xy @ v[:, 0]; L, Wd = u.max() - u.min(), w.max() - w.min()
            ar = abs(poly.area) * (111320 ** 2) * c   # 形の面積 (m2)
            rect = ar / (L * Wd) if L * Wd > 0 else 1
            if L < 3 or Wd < 2 or L > 200: continue
            parts = None
            if rect < 0.86 and ar > 40:
                parts = rect_parts(u, w, shapely.Polygon(np.c_[u, w]))
            if L * Wd > 0: kk = math.sqrt(min(1.0, rect)); L, Wd = L * kk, Wd * kk   # 四角形を面積に合わせて縮める (隣と重ならない)
            rel = (ang - pr[3] + math.pi) % math.pi   # 道に対する向き (0〜π)
            h = T["height"][i]; nf = T["num_floors"][i]
            if not (h and h > 0) and nf: h = nf * 3.2
            row = [round(pr[1], 3), round(pr[2], 1), round(L, 1), round(Wd, 1), round(rel, 2), round(h, 1) if h and h > 0 else -1,
                   CLS.get(T["class"][i] or "", 0), ROOF.get(T["roof_shape"][i] or "", 0)]
            if parts:   # 部分の中心 → 道の km・横の距離 (建物の中心からの差: m)
                pp = []
                for pu, pw, pl, pwd in parts:
                    ex, ny = pu * v[0, 1] + pw * v[0, 0], pu * v[1, 1] + pw * v[1, 0]   # 東・北 (m)
                    q = project(cy + ny / 111320, cx + ex / (111320 * c), cand)
                    pp += [round((q[1] - pr[1]) * 1000, 1), round(q[2] - pr[2], 1), round(pl, 1), round(pwd, 1)]
                row.append(pp); nparts += 1
            while len(row) > 6 and row[-1] == 0: row.pop()
            out.append(row)
    print(f"  {os.path.basename(fpq)}: 建物 {len(bbs)} → 道の近く {len(out) - n0}", flush=True)
print("四角に分けた建物:", nparts)
dst = os.path.join(ROOT, "js", "data", "route-buildings.js")
if TAIL:   # 今のファイルの km 2998 より前と、Adelaide 以外の「建物なし」の町を残す
    k0 = TAIL[0][0] + 0.01; out = [r for r in out if r[0] >= k0]
    old = open(dst, encoding="utf-8").read()
    out += [r for r in json.loads(re.search(r"ROUTE_BUILDINGS=(\[.*?\]);", old, re.S).group(1)) if r[0] < k0]
    sky = re.search(r"/\* ゴールから見える遠くの建物.*?\nconst ROUTE_SKYLINE=.*?;\n", old, re.S)
    skip = [r for r in json.loads(re.search(r"ROUTE_BUILDINGS_SKIP=(\[.*?\]);", old, re.S).group(1)) if r[1] < k0]
if RANGE:
    old = open(dst, encoding="utf-8").read(); A, B = RANGE
    out = [r for r in out if A <= r[0] < B] + [r for r in json.loads(re.search(r"ROUTE_BUILDINGS=(\[.*?\]);", old, re.S).group(1)) if not A <= r[0] < B]
    sky = re.search(r"/\* ゴールから見える遠くの建物.*?\nconst ROUTE_SKYLINE=.*?;\n", old, re.S)
    skip = json.loads(re.search(r"ROUTE_BUILDINGS_SKIP=(\[.*?\]);", old, re.S).group(1))
out.sort()
with open(dst, "w", encoding="utf-8") as fo:
    fo.write('"use strict";\n/* 道の近く (600 m 以内。高さ 12 m 以上は 900 m 以内) の建物 (tools/fetch_buildings.py が作成)\n'
             ' 出典: Overture Maps Foundation (buildings ' + REL + ': OpenStreetMap contributors・Microsoft ML Building Footprints ほか, ODbL)\n'
             ' [道の km, 道からの横の距離 m (左が負), 長さ m, 幅 m, 道に対する向き rad, 高さ m (-1 = 不明), 種類, 屋根, 部分]\n'
             ' 種類 (無い = 0 不明): 1 家 2 物置・車庫 3 倉庫・工場・農場 4 店・事務所 5 学校・教会など 6 集合住宅 7 屋根だけ\n'
             ' 屋根 (無い = 0 形から): 1 平 2 切妻 3 寄棟 4 片流れ。部分: L 字などを分けた四角 [km の差 m, 横の距離の差 m, 長さ m, 幅 m, ...] */\n')
    fo.write("const ROUTE_BUILDINGS=" + json.dumps(out, separators=(",", ":")) + ";\n")
    fo.write("/* 建物を出していない町の区間 (km): ゲームは今の決まりで家を置く */\nconst ROUTE_BUILDINGS_SKIP=" + json.dumps(skip) + ";\n")
    if (TAIL or RANGE) and sky: fo.write(sky.group(0))   # fetch_skyline.py の分は残す
    elif not TAIL: print("この後に --adelaide-tail と tools/fetch_skyline.py も実行する")
print("書き出し:", dst, os.path.getsize(dst) // 1024, "KB・建物", len(out))
