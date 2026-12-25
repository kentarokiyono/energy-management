#!/usr/bin/env python3
"""Darwin のスタート地点 (State Square) のまわり → js/data/darwin-start.js と assets/darwin-far.jpg

 座標: スタート (km 0) を原点に、東 x・北 y [m]。
  ・near: 建物の輪郭・芝・公園・林・広場・駐車場・道・木 (Overture Maps。中身は OpenStreetMap ほか, ODbL)
  ・dem : 40 m おきの地面の高さ [m] (Copernicus DEM GLO-30。建物・木を含む高さなので、狭い出っ張りを削る)
  ・far : 一辺 4 km の地面の色 (Contains modified Copernicus Sentinel data 2026)。海の部分は dem を海の下へ
 キャッシュ: tools/real-cache/darwin/
 使い方: pip install pyarrow fsspec aiohttp shapely numpy rasterio pyproj pillow scipy && python3 tools/fetch_state_square.py
"""
import base64, concurrent.futures as cf, json, math, os, pickle, re, urllib.request
import numpy as np, shapely
from shapely import affinity
from scipy import ndimage as nd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", "real-cache", "darwin"); os.makedirs(CACHE, exist_ok=True)
REL = "2026-11-18.0"; S3 = "https://overturemaps-us-west-2.s3.amazonaws.com/"
S2 = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/52/L/FM/2026/10/S2B_52LFM_20261010_0_L2A/TCI.tif"
DEM = "https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_S13_00_E130_00_DEM/Copernicus_DSM_COG_10_S13_00_E130_00_DEM.tif"
LA0, LO0 = -12.4657864, 130.8425254
KX, KY = 111320 * math.cos(math.radians(LA0)), 110620
NEAR, FAR, STEP, N_IMG = 500, 2000, 40, 640   # near の半分の幅・far の半分の幅・標高の間隔 [m]、far の画像の画素数


def overture(name, B, jobs):
    dst = os.path.join(CACHE, name + ".pkl")
    if os.path.exists(dst): return pickle.load(open(dst, "rb"))
    import fsspec, pyarrow.parquet as pq
    fs = fsspec.filesystem("https", client_kwargs={"trust_env": True})
    COLS = ["geometry", "bbox", "subtype", "class", "names", "height", "num_floors"]

    def one(j):
        pfx = f"release/{REL}/theme={j[0]}/type={j[1]}/"
        keys = [k for k in re.findall(r"<Key>([^<]*)", urllib.request.urlopen(S3 + "?list-type=2&prefix=" + pfx).read().decode()) if k.endswith("parquet")]

        def groups(k):
            m = pq.ParquetFile(fs.open(S3 + k, block_size=1 << 17)).metadata; ix = {m.schema.column(i).path: i for i in range(m.num_columns)}; o = []
            for g in range(m.num_row_groups):
                q = lambda n: m.row_group(g).column(ix["bbox." + n]).statistics
                if q("xmin").min <= B[2] and q("xmax").max >= B[0] and q("ymin").min <= B[3] and q("ymax").max >= B[1]: o.append((k, g))
            return o

        def read(a):
            f = pq.ParquetFile(fs.open(S3 + a[0], block_size=4 << 20))
            rows = f.read_row_group(a[1], columns=[c for c in COLS if c in f.schema_arrow.names]).to_pylist()
            return [r for r in rows if r["bbox"]["xmin"] < B[2] and r["bbox"]["xmax"] > B[0] and r["bbox"]["ymin"] < B[3] and r["bbox"]["ymax"] > B[1]]
        with cf.ThreadPoolExecutor(32) as ex: job = sum(ex.map(groups, keys), [])
        with cf.ThreadPoolExecutor(4) as ex: return j[1], sum(ex.map(read, job), [])
    with cf.ThreadPoolExecutor(4) as ex: R = dict(ex.map(one, jobs))
    pickle.dump(R, open(dst, "wb")); return R


def loc(g): return affinity.affine_transform(shapely.from_wkb(g) if isinstance(g, bytes) else g, [KX, 0, 0, KY, -LO0 * KX, -LA0 * KY])
def name(q): return ((q.get("names") or {}).get("primary")) or ""
def polys(g): return [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and p.area > 4]
def lines(g): return [p for p in getattr(g, "geoms", [g]) if p.geom_type == "LineString" and p.length > 1]
def xy(c, k=10): return [round(v * k) for p in c for v in p[:2]]     # 0.1 m 単位の整数


near = overture("near", (130.834, -12.4715, 130.8475, -12.4600), [("buildings", "building"), ("base", "land_use"), ("base", "land"), ("base", "water"), ("base", "infrastructure"), ("transportation", "segment")])
wide = overture("wide", (130.822, -12.486, 130.864, -12.444), [("base", "land_use"), ("base", "land"), ("base", "water"), ("transportation", "segment")])
box = shapely.box(-NEAR, -NEAR, NEAR, NEAR)
port = overture("port", (130.840, -12.474, 130.864, -12.444), [("base", "infrastructure"), ("buildings", "building")])

# ---- 地面の区画 (塗る順) ----
AREA = {"grass": 0, "garden": 0, "recreation_ground": 0, "pitch": 0, "park": 1, "wood": 2, "scrub": 2, "beach": 3, "sand": 3, "pedestrian": 4, "construction": 5, "parking": 6, "swimming_pool": 7}
area = []
for ty in ("land_use", "land", "infrastructure", "water"):
    for q in near.get(ty, []):
        t = AREA.get(q.get("class"))
        if t is None: continue
        for p in polys(loc(q["geometry"]).intersection(box)): area.append((t, p.area, [t] + xy(p.simplify(0.4).exterior.coords[:-1])))
ORDER = [1, 0, 2, 3, 5, 6, 4, 7]
area.sort(key=lambda a: (ORDER.index(a[0]), -a[1]))

# ---- 道 (幅 m) ----
WID = {"primary": 14, "secondary": 13, "tertiary": 11, "residential": 9, "unclassified": 8.5, "service": 5.5, "pedestrian": 6, "cycleway": 2.6, "footway": 2, "path": 1.6, "steps": 2}
KIND = {"pedestrian": 2, "cycleway": 1, "footway": 1, "path": 1, "steps": 1}
line = []
for q in near["segment"]:
    w = WID.get(q.get("class"))
    if q.get("subtype") != "road" or not w: continue
    for p in lines(loc(q["geometry"]).intersection(box)): line.append([KIND.get(q["class"], 0), round(w * 10)] + xy(p.simplify(0.3).coords))
line.sort(key=lambda a: ({1: 0, 0: 1, 2: 2}[a[0]], a[1]))

# ---- 建物 ----
MARK = {"NT Parliament House": 1, "Supreme Court of the Northern Territory": 2, "Paspaley": 4}
bld = []
for q in near["building"]:
    g = loc(q["geometry"])
    for p in polys(g):
        c = p.centroid
        if abs(c.x) > NEAR or abs(c.y) > NEAR or p.area < 12: continue
        mark = MARK.get(name(q), 0)
        if math.hypot(c.x - 2, c.y - 62) < 9 and p.area > 1200: mark = 3   # NT House
        h = q.get("height") or (q.get("num_floors") or 0) * 3.4 or 0
        bld.append([mark, round(h * 10), 1 if q.get("class") in ("roof", "shelter") else 2 if q.get("class") in ("hotel", "apartments") else 0] + xy(p.simplify(0.3).exterior.coords[:-1]))
tree = []
for q in near["land"]:
    if q.get("class") == "tree":
        p = loc(q["geometry"]).centroid
        if abs(p.x) < NEAR and abs(p.y) < NEAR: tree += [round(p.x * 10), round(p.y * 10)]

# ---- 港 (スタートの東: Frances Bay・Stokes Hill): 桟橋・タンク・細長い埠頭・コンテナ置き場・船だまり ----
pier, tank, quay = [], [], []
for q in port["infrastructure"]:
    g, k = loc(q["geometry"]), q.get("class")
    if k == "pier":
        pier += [[0] + xy(p.simplify(0.5).exterior.coords[:-1], 1) for p in polys(g) if p.area > 60] + [[1] + xy(p.simplify(0.5).coords, 1) for p in lines(g) if p.length > 9]
    elif k == "breakwater": quay += [xy(p.simplify(1.5).exterior.coords[:-1], 1) for p in polys(g)]
    elif k == "storage_tank":
        for p in polys(g): tank.append([round(p.centroid.x), round(p.centroid.y), round(math.sqrt(p.area / math.pi), 1)])
bay = shapely.box(300, -900, 1400, 2100)
coast = shapely.unary_union([shapely.make_valid(loc(q["geometry"])).intersection(bay) for q in wide["land"] if q["class"] == "land"])
quay += [xy(p.simplify(1.5).exterior.coords[:-1], 1) for p in polys(coast.difference(coast.buffer(-17).buffer(19))) if p.area > 600]   # 幅 34 m より細い陸 = 埠頭・堤防
yard = max((p for q in wide["land_use"] for p in polys(loc(q["geometry"])) if q["class"] == "commercial" and p.centroid.x > 500 and p.centroid.y < 640), key=lambda p: p.area)   # 貨物の置き場
solid = shapely.unary_union([loc(q["geometry"]).buffer(7) for q in port["building"]] + [loc(q["geometry"]).buffer(5) for q in wide["segment"] if q.get("subtype") == "road" and q["bbox"]["xmin"] < 130.853 and q["bbox"]["xmax"] > 130.846])
free, rng, cont = yard.buffer(-14).difference(solid), np.random.default_rng(7), []
r = np.array(yard.minimum_rotated_rectangle.exterior.coords); e = max(r[1] - r[0], r[2] - r[1], key=lambda v: math.hypot(*v)); an = math.atan2(e[1], e[0]); ux, uy = math.cos(an), math.sin(an)
for i in range(-20, 21):
    for j in range(-14, 15):
        x, y = yard.centroid.x + ux * i * 15 - uy * j * 13, yard.centroid.y + uy * i * 15 + ux * j * 13
        if rng.random() < 0.42 and free.contains(shapely.Point(x, y).buffer(7)): cont.append([round(x), round(y), int(rng.integers(1, 4)), int(rng.integers(0, 6))])
port_out = {"pier": pier, "tank": tank, "quay": quay, "cont": cont, "ang": round(an, 3)}

# ---- 遠く: 色と高さ ----
import rasterio
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_origin
os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
CRS = f"+proj=eqc +lat_0={LA0} +lat_ts={LA0} +lon_0={LO0} +ellps=WGS84 +units=m"   # 原点のまわりの平面 (4 km なら KX・KY との差は 1 m 未満)


def warp(url, half, px, bands, rs, dst):
    dst = os.path.join(CACHE, dst)
    if os.path.exists(dst): return np.load(dst)
    n = round(2 * half / px); out = np.zeros((len(bands), n, n), np.float32)
    with rasterio.open("/vsicurl/" + url) as d:
        for i, b in enumerate(bands): reproject(rasterio.band(d, b), out[i], dst_transform=from_origin(-half, half, px, px), dst_crs=CRS, resampling=rs)
    np.save(dst, out); return out


tci = warp(S2, FAR, 2 * FAR / N_IMG, [1, 2, 3], Resampling.cubic, "tci.npy")
n = 2 * FAR // STEP + 1
dem10 = warp(DEM, FAR + STEP / 2, 10, [1], Resampling.bilinear, "dem.npy")[0]
flat = nd.gaussian_filter(nd.grey_opening(dem10, size=(9, 9)), 1.2)          # 90 m より狭い出っ張り (建物・木) を削る
c = STEP // 10; gz = flat[c // 2::c, c // 2::c][:n, :n]                            # 上 (北) から下、左 (西) から右
from rasterio.features import rasterize
sea_g = [loc(q["geometry"]) for q in wide["water"] if q.get("subtype") in ("ocean", "physical") or q.get("class") in ("ocean", "bay", "water", "dock")]
frame = shapely.box(-FAR - 100, -FAR - 100, FAR + 100, FAR + 100)
sea_g = [g.intersection(frame) for g in sea_g]; sea_g = [g for g in sea_g if g.area > 400]
sea10 = rasterize(sea_g, out_shape=dem10.shape, transform=from_origin(-FAR - STEP / 2, FAR + STEP / 2, 10, 10), fill=0, default_value=1, all_touched=False) if sea_g else np.zeros(dem10.shape, np.uint8)
sea = nd.uniform_filter(sea10.astype(np.float32), 3)[c // 2::c, c // 2::c][:n, :n] > 0.5
z = np.where(sea, -4, np.maximum(gz, 1.5))
from PIL import Image
land = np.array(Image.fromarray((sea10 * 255).astype(np.uint8)).resize((N_IMG, N_IMG), Image.BILINEAR)) < 128
tone = np.array([92, 88, 70], np.float32)[:, None, None]
tci = np.where(land, tone + (np.minimum(tci, 215) - tone) * 0.6, tci); luma = tci.mean(0, keepdims=True); tci = np.where(land, luma + (tci - luma) * 0.6, tci)   # 陸は明暗の差を弱める (屋根の白・日陰の黒が地面の色むらになるため)
im = Image.fromarray(np.clip(tci, 0, 255).astype(np.uint8).transpose(1, 2, 0)); im.save(os.path.join(ROOT, "assets", "darwin-far.jpg"), quality=82)

out = {"half": NEAR, "farHalf": FAR, "step": STEP, "n": n, "dem": base64.b64encode((np.clip(np.round(z * 2), -128, 127)).astype(np.int8).tobytes()).decode(), "area": [a[2] for a in area], "line": line, "bld": bld, "tree": tree, "port": port_out}
dst = os.path.join(ROOT, "js", "data", "darwin-start.js")
open(dst, "w", encoding="utf-8").write(
    "\"use strict\";\n/* Darwin のスタート地点のまわり (tools/fetch_state_square.py)。スタートを原点に東 x・北 y、0.1 m 単位\n"
    " area: [種類 0 芝 1 公園 2 林 3 砂 4 広場 5 工事 6 駐車場 7 プール, x, y, …]  line: [種類 0 車道 1 歩道 2 広場, 幅, x, y, …]\n"
    " bld: [目印の建物 1 議事堂 2 最高裁 3 NT House 4 Charles Darwin Centre 0 ほか, 高さ (0 = 不明), 0 建物 1 屋根だけ 2 ホテル・集合住宅, x, y, …]  dem: 地面の高さ 0.5 m 単位 (北西の角から)\n"
    " port: 港 (1 m 単位) pier [0 面 1 線, x, y, …] tank [x, y, 半径] quay [x, y, …] cont コンテナ [x, y, 段, 色] (置き場の中の並びは決まりで作ったもの) ang 置き場の向き\n"
    " 出典: Overture Maps Foundation / OpenStreetMap contributors (ODbL)、Copernicus DEM GLO-30 (© DLR, © Airbus)、Contains modified Copernicus Sentinel data 2026 */\n"
    "const DARWIN_START=" + json.dumps(out, separators=(",", ":")) + ";\n")
print("港", {k: len(v) for k, v in port_out.items() if isinstance(v, list)})
print("区画", len(area), "道", len(line), "建物", len(bld), "目印", [b[0] for b in bld if b[0]], "木", len(tree) // 2, "海の割合", round(float(sea.mean()), 2), "データ KB", os.path.getsize(dst) // 1024, "画像 KB", os.path.getsize(os.path.join(ROOT, "assets", "darwin-far.jpg")) // 1024)
print(np.round(z[n // 2 - 12:n // 2 + 13:2, n // 2 - 12:n // 2 + 22:2]).astype(int))
