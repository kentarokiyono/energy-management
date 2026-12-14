#!/usr/bin/env python3
"""道の両側の起伏 (Copernicus DEM GLO-30) → js/data/route-relief.bin

 道 (js/data/route-shape.js) に沿って 100 m ごと、道の横 ±38〜900 m の 10 か所 (左右 20 点) の地面の高さを、道の高さとの差で書く
 (道の高さ = 道の中心 ±15 m の 3 点の平均。DEM の誤差・木の高さを減らすため、各点は ±30 m の 5 点の平均)
 出典: Copernicus DEM GLO-30 (© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA)
 ファイルの形: "REL1", u32 行の数 R, u16 行の間隔 m, u8 横の点の数 K, u8 0, K × u16 横の距離 m (右側。左は同じ距離の負)
   続けて R 行 × 2K バイト (int8、1 m 単位。左 K 点 (近い順)、右 K 点 (近い順))
 使い方: pip install rasterio numpy && python3 tools/fetch_relief.py   (タイルは tools/real-cache/dem30/ にあれば使う)
"""
import math, os, re, struct, sys, urllib.request
import numpy as np
import rasterio

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", "real-cache", "dem30"); os.makedirs(CACHE, exist_ok=True)
OFFS = [38, 55, 80, 115, 165, 235, 330, 460, 640, 900]
ROW = 100

src = open(os.path.join(ROOT, "js", "data", "route-shape.js"), encoding="utf-8").read()
def arr(name): return [int(x) for x in re.search(name + r":\[([-\d,]*)\]", src).group(1).split(",")]
la, lo = np.cumsum(arr("lat")) / 1e5, np.cumsum(arr("lon")) / 1e5
step = float(re.search(r"step:([\d.]+)", src).group(1))
TOTAL = (len(la) - 1) * step; kms = np.arange(len(la)) * step
R = int(TOTAL * 1000 / ROW) + 1; rk = np.arange(R) * ROW / 1000
plat, plon = np.interp(rk, kms, la), np.interp(rk, kms, lo)
a_la, a_lo = np.interp(rk - 0.2, kms, la), np.interp(rk - 0.2, kms, lo)
b_la, b_lo = np.interp(rk + 0.2, kms, la), np.interp(rk + 0.2, kms, lo)
c = np.cos(np.radians(plat)); fy, fx = (b_la - a_la), (b_lo - a_lo) * c; L = np.hypot(fx, fy); L[L == 0] = 1; fy, fx = fy / L, fx / L

def tile_name(a, b):
    a, b = math.floor(a), math.floor(b)
    return f"Copernicus_DSM_COG_10_{'S' if a < 0 else 'N'}{abs(a):02d}_00_{'W' if b < 0 else 'E'}{abs(b):03d}_00_DEM"
cache = {}
def tile(name):
    if name in cache: return cache[name]
    p = os.path.join(CACHE, name + ".tif")
    if not os.path.exists(p):
        print("  落とす", name, flush=True)
        urllib.request.urlretrieve(f"https://copernicus-dem-30m.s3.amazonaws.com/{name}/{name}.tif", p + ".part"); os.replace(p + ".part", p)
    with rasterio.open(p) as d: cache[name] = (d.read(1).astype(np.float32), d.transform)
    return cache[name]

def sample(lat, lon):
    out = np.full(lat.shape, np.nan, np.float32)
    nm = np.array([tile_name(a, b) for a, b in zip(lat.ravel(), lon.ravel())]).reshape(lat.shape)
    for name in set(nm.ravel()):
        m = nm == name; a, T = tile(name)
        cc = (lon[m] - T.c) / T.a - 0.5; rr = (lat[m] - T.f) / T.e - 0.5
        c0 = np.clip(np.floor(cc).astype(int), 0, a.shape[1] - 2); r0 = np.clip(np.floor(rr).astype(int), 0, a.shape[0] - 2)
        u = np.clip(cc - c0, 0, 1); v = np.clip(rr - r0, 0, 1)
        out[m] = a[r0, c0] * (1 - u) * (1 - v) + a[r0, c0 + 1] * u * (1 - v) + a[r0 + 1, c0] * (1 - u) * v + a[r0 + 1, c0 + 1] * u * v
    return out

def at(off, along=0.0):
    """道の横 off m (左が負)・前後 along m の点の高さ"""
    y = plat + (fy * along + (-fx) * off) / 111320; x = plon + (fx * along + fy * off) / (111320 * c)
    return sample(y, x)

z0 = (at(-15) + at(0) + at(15)) / 3
K = len(OFFS); rel = np.zeros((R, 2 * K), np.float32)
for i, o in enumerate(OFFS):
    for side, sg in ((0, -1), (1, 1)):
        z = np.mean([at(sg * (o + dd), al) for dd, al in ((0, 0), (0, -30), (0, 30), (-min(15, o * 0.3), 0), (min(30, o * 0.3), 0))], axis=0)
        rel[:, side * K + i] = z - z0
    print(f"  横 {o} m", flush=True)
q = np.clip(np.rint(np.nan_to_num(rel)), -127, 127).astype(np.int8)
p = os.path.join(ROOT, "js", "data", "route-relief.bin")
with open(p, "wb") as f:
    f.write(b"REL1" + struct.pack("<IHBB", R, ROW, K, 0) + struct.pack(f"<{K}H", *OFFS)); f.write(q.tobytes())
print("書き出し:", p, os.path.getsize(p) // 1024, "KB")
for lab, sl in (("左", slice(0, K)), ("右", slice(K, 2 * K))):
    print(lab, "横ごとの |差| の平均 (m):", " ".join(f"{x:.1f}" for x in np.abs(rel[:, sl]).mean(0)))
