#!/usr/bin/env python3
"""道沿いの木 (Meta / WRI High Resolution Canopy Height Maps: 衛星画像から推定した 1 m ごとの木の高さ, CC BY 4.0)
 → js/data/trees/t000.bin 〜 (100 km ごと)

 1. 道 (js/data/route-shape.js) が通る区画 (quadkey 9: 約 75 km 四方) の高さ地図を落とす (キャッシュ: 使い終わったら消す)
 2. 道から 2 km ずつ、まわりの範囲を読み、木の頂点 (周りより高い点) を探す。高い木の樹冠の中の低い頂点は消す
 3. 道から 150 m 以内の木: 道の km・横の距離 (左が負)・高さ・樹冠の半径
    150〜600 m: 100 m ごと・左右ごとに、木 (2 m 以上) が覆う割合と平均の高さ
 ファイルの形 (little endian):
   "TRE1", u32 区間の始めの km, u16 区画の数 (100 m ごと) B
   B × [u16 その区画の木の数, u8 左の遠くの覆う割合 (0〜255), u8 右, u8 左の遠くの平均の高さ (0.25 m), u8 右]
   木 (区画の順に) × [u8 区画の中の位置 (100/256 m), i16 横の距離 (0.1 m, 左が負), u8 高さ (0.25 m), u8 樹冠の半径 (0.1 m)]
 使い方: pip install rasterio numpy scipy && python3 tools/fetch_trees.py [km0 km1]
"""
import math, os, re, struct, sys, urllib.request
import numpy as np
import rasterio
from rasterio.windows import Window
from scipy import ndimage as nd
from scipy.spatial import cKDTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for k in ("SSL_CERT_FILE", "REQUESTS_CA_BUNDLE"):
    if os.environ.get(k) and not os.environ.get("CURL_CA_BUNDLE"): os.environ["CURL_CA_BUNDLE"] = os.environ[k]
URL = "https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/{}.tif"
CACHE = os.path.join(ROOT, "tools", "real-cache", "chm")
OUT = os.path.join(ROOT, "js", "data", "trees")
NEAR, FAR = 150.0, 600.0   # m
FILE_KM, BLK = 100, 0.1    # km
PIECE = 2.0                # km
HMIN = 2                   # m (これより低いのは草・低木として数えない)
R = 6378137.0

# ---- 道の位置 ----
src = open(os.path.join(ROOT, "js", "data", "route-shape.js"), encoding="utf-8").read()
def arr(name): return [int(x) for x in re.search(name + r":\[([-\d,]*)\]", src).group(1).split(",")]
la, lo = np.cumsum(arr("lat")) / 1e5, np.cumsum(arr("lon")) / 1e5
step = float(re.search(r"step:([\d.]+)", src).group(1))
TOTAL = (len(la) - 1) * step
mx_all = R * np.radians(lo); my_all = R * np.log(np.tan(np.pi / 4 + np.radians(la) / 2))

def qk(lat, lon, z=9):
    n = 2 ** z; x = int((lon + 180) / 360 * n); s = math.sin(math.radians(lat))
    y = int((0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n)
    return "".join(str(((x >> i) & 1) + 2 * ((y >> i) & 1)) for i in range(z - 1, -1, -1))
def inv_merc(x, y): return math.degrees(2 * math.atan(math.exp(y / R)) - math.pi / 2), math.degrees(x / R)

# ---- 区画のファイル (使う順に落とし、4 個より多くなったら古いものを消す) ----
os.makedirs(CACHE, exist_ok=True)
opened = {}   # name → rasterio dataset or None
def tile(name):
    if name in opened:
        d = opened.pop(name); opened[name] = d; return d
    p = os.path.join(CACHE, name + ".tif")
    if not os.path.exists(p):
        try:
            print(f"  落とす {name}", flush=True)
            urllib.request.urlretrieve(URL.format(name), p + ".part"); os.replace(p + ".part", p)
        except Exception as e:
            print("  区画なし:", name, e, file=sys.stderr); opened[name] = None; return None
    opened[name] = rasterio.open(p)
    while len(opened) > 4:
        old = next(iter(opened)); d = opened.pop(old)
        if d is not None: d.close(); os.remove(os.path.join(CACHE, old + ".tif"))
    return opened[name]

def detect(a):
    """高さ地図 (m) → 木の頂点 (行, 列, 高さ, 樹冠の半径 m)"""
    s = nd.gaussian_filter(a.astype(np.float32), 0.8)
    pk = (s == nd.maximum_filter(s, size=5)) & (a >= HMIN)
    rr, cc = np.nonzero(pk); h = s[rr, cc]
    o = np.argsort(-h, kind="stable"); rr, cc, h = rr[o], cc[o], h[o]
    rad = np.clip(0.9 + 0.28 * h, 1.5, 7.0) / PX
    keep = np.zeros(len(h), bool); grid = {}; G = 8
    for i in range(len(h)):
        r, c = rr[i], cc[i]; gx, gy = int(c // G), int(r // G); ok = True
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for j in grid.get((gx + dx, gy + dy), ()):
                    if (rr[j] - r) ** 2 + (cc[j] - c) ** 2 < (0.75 * rad[j]) ** 2: ok = False; break
                if not ok: break
            if not ok: break
        if ok: grid.setdefault((gx, gy), []).append(i); keep[i] = True
    rr, cc = rr[keep], cc[keep]; h = a[rr, cc].astype(np.float32)
    rc = np.clip(0.9 + 0.28 * h, 1.2, 7.0)
    if len(rr) > 1:   # 隣の木が近いときは樹冠を小さく (重ならない)
        d, _ = cKDTree(np.c_[rr, cc]).query(np.c_[rr, cc], k=2)
        rc = np.minimum(rc, np.maximum(0.8, d[:, 1] * PX * 0.6))
    return rr, cc, h, rc

# ---- 2 km ずつ処理 ----
km_from = float(sys.argv[1]) if len(sys.argv) > 2 else 0.0
km_to = float(sys.argv[2]) if len(sys.argv) > 2 else TOTAL
nblk = int(math.ceil(TOTAL / BLK))
trees = [[] for _ in range(nblk)]
far = np.zeros((nblk, 2, 3))   # [左右][点の数, 木の点の数, 木の点の高さの合計]
PX = None
k0 = math.floor(km_from / PIECE) * PIECE
while k0 < km_to:
    k1 = min(k0 + PIECE, TOTAL)
    i0, i1 = int(k0 / step), min(len(la) - 1, int(math.ceil(k1 / step)))
    # 5 m ごとの道の点 (メルカトルの m。本当の m = ×cos(緯度))
    ja, jb = max(0, i0 - 2), min(len(la) - 1, i1 + 2)
    kms = np.arange(ja, jb + 1) * step
    fine = np.arange(kms[0], kms[-1], 0.005)
    rx = np.interp(fine, kms, mx_all[ja:jb + 1]); ry = np.interp(fine, kms, my_all[ja:jb + 1])
    sc = 1 / math.cos(math.radians(la[i0]))   # 本当の m → メルカトルの m
    W = (FAR + 20) * sc
    corners = [(rx.min() - W, ry.min() - W), (rx.max() + W, ry.max() + W), (rx.min() - W, ry.max() + W), (rx.max() + W, ry.min() - W)]
    names = sorted({qk(*inv_merc(x, y)) for x, y in corners})
    kd = cKDTree(np.c_[rx, ry]); dfx, dfy = np.gradient(rx), np.gradient(ry)
    def project(px, py):
        d, j = kd.query(np.c_[px, py])
        f = fine[j]; tx, ty = dfx[j], dfy[j]; L = np.hypot(tx, ty) + 1e-9
        cr = (tx * (py - ry[j]) - ty * (px - rx[j])) / L   # 左が正 (外積)
        al = (tx * (px - rx[j]) + ty * (py - ry[j])) / L
        return f + al / sc / 1000, -cr / sc, d / sc
    for name in names:
        t = tile(name)
        if t is None: continue
        T = t.transform; PX = T.a / sc
        c0 = int((rx.min() - W - T.c) / T.a); c1 = int((rx.max() + W - T.c) / T.a) + 1
        r0 = int((ry.max() + W - T.f) / T.e); r1 = int((ry.min() - W - T.f) / T.e) + 1
        c0, r0 = max(0, c0), max(0, r0); c1, r1 = min(t.width, c1), min(t.height, r1)
        if c1 - c0 < 8 or r1 - r0 < 8: continue
        a = t.read(1, window=Window(c0, r0, c1 - c0, r1 - r0))
        a = np.where(a > 100, 0, a)   # 100 m を超える値は無し (雲・水面の外れ値)
        # 近くの木
        rr, cc, h, rc = detect(a)
        if len(rr):
            px = T.c + (cc + c0 + 0.5) * T.a; py = T.f + (rr + r0 + 0.5) * T.e
            km, off, d = project(px, py)
            m = (km >= k0) & (km < k1) & (np.abs(off) <= NEAR) & (np.abs(off) >= 3) & (np.abs(np.abs(off) - d) < 30)
            for kk, oo, hh, cr in zip(km[m], off[m], h[m], rc[m]):
                b = int(kk / BLK)
                if 0 <= b < nblk: trees[b].append((kk - b * BLK, oo, hh, cr))
        # 遠くの覆う割合 (4 画素ごと)
        sr, sc_ = np.mgrid[0:a.shape[0]:4, 0:a.shape[1]:4]
        hv = a[sr, sc_].ravel(); px = T.c + (sc_.ravel() + c0 + 0.5) * T.a; py = T.f + (sr.ravel() + r0 + 0.5) * T.e
        km, off, d = project(px, py)
        m = (km >= k0) & (km < k1) & (np.abs(off) > NEAR) & (np.abs(off) <= FAR) & (np.abs(np.abs(off) - d) < 50)
        b = (km[m] / BLK).astype(int); sd = (off[m] > 0).astype(int); hm = hv[m]; isT = hm >= HMIN
        ok = (b >= 0) & (b < nblk)
        np.add.at(far, (b[ok], sd[ok], 0), 1)
        np.add.at(far, (b[ok], sd[ok], 1), isT[ok])
        np.add.at(far, (b[ok], sd[ok], 2), np.where(isT[ok], hm[ok], 0))
    n = sum(len(trees[b]) for b in range(int(k0 / BLK), min(nblk, int(k1 / BLK))))
    print(f"km {k0:.0f}-{k1:.0f}: 木 {n} 本  区画 {','.join(names)}", flush=True)
    k0 = k1

# ---- 書き出し (100 km ごと) ----
os.makedirs(OUT, exist_ok=True)
per = int(FILE_KM / BLK)
for fi in range(int(km_from // FILE_KM), int(math.ceil(km_to / FILE_KM))):
    b0, b1 = fi * per, min(nblk, (fi + 1) * per)
    if b0 >= nblk: break
    head = bytearray(b"TRE1") + struct.pack("<IH", fi * FILE_KM, b1 - b0); body = bytearray()
    for b in range(b0, b1):
        tl = sorted(trees[b]); cnt = far[b, :, 0]
        cov = [int(round(255 * far[b, s, 1] / cnt[s])) if cnt[s] else 0 for s in (0, 1)]
        mh = [int(min(255, round(4 * far[b, s, 2] / far[b, s, 1]))) if far[b, s, 1] else 0 for s in (0, 1)]
        head += struct.pack("<HBBBB", len(tl), cov[0], cov[1], mh[0], mh[1])
        for al, oo, hh, cr in tl:
            body += struct.pack("<BhBB", min(255, int(al / BLK * 256)), int(round(oo * 10)), min(255, int(round(hh * 4))), min(255, int(round(cr * 10))))
    p = os.path.join(OUT, f"t{fi:03d}.bin")
    with open(p, "wb") as f: f.write(head + body)
    print("書き出し:", p, (len(head) + len(body)) // 1024, "KB")
for d in opened.values():
    if d is not None: d.close()
