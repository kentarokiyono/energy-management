#!/usr/bin/env python3
"""道沿いの植生の 10 m マス目 (ESA WorldCover 10m 2021 v200, CC BY 4.0) → js/data/veg/v000.bin 〜 (100 km ごと)

 道 (js/data/route-shape.js) に沿って 10 m ごと、道の横 -150〜+150 m を 10 m ごと (31 マス) に、その点の土地の種類を拾う:
   0 = 裸地・建物・水など / 1 = 木 / 2 = 低木 / 3 = 草地・畑
 ファイルの形: "VEG1", u32 始めの km, u32 行の数 R, u8 マスの数 C, u8 マスの幅 m, u8 行の間隔 m, u8 0
   続けて R 行 × 8 バイト (2 ビット × 31 マス、左 (-150 m) から。下位ビットから詰める)
 使い方: pip install rasterio numpy && python3 tools/fetch_veg10.py [--adelaide: km 3018.95〜3026.7 だけ、tools/snap_adelaide_line.py の線で取り直す]
"""
import math, os, re, struct, sys
import numpy as np
import rasterio
from rasterio.windows import Window

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
for k in ("SSL_CERT_FILE", "REQUESTS_CA_BUNDLE"):
    if os.environ.get(k) and not os.environ.get("CURL_CA_BUNDLE"): os.environ["CURL_CA_BUNDLE"] = os.environ[k]
URL = "/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{}_Map.tif"
CLS = np.zeros(256, np.uint8)
for v, c in {10: 1, 95: 1, 20: 2, 30: 3, 40: 3}.items(): CLS[v] = c
ROW, CELL, NC, FILE_KM = 10, 10, 31, 100
OUT = os.path.join(ROOT, "js", "data", "veg")

src = open(os.path.join(ROOT, "js", "data", "route-shape.js"), encoding="utf-8").read()
def arr(name): return [int(x) for x in re.search(name + r":\[([-\d,]*)\]", src).group(1).split(",")]
la, lo = np.cumsum(arr("lat")) / 1e5, np.cumsum(arr("lon")) / 1e5
step = float(re.search(r"step:([\d.]+)", src).group(1))
TOTAL = (len(la) - 1) * step
kms = np.arange(len(la)) * step
R = int(TOTAL * 1000 / ROW) + 1
rk = np.arange(R) * ROW / 1000
plat, plon = np.interp(rk, kms, la), np.interp(rk, kms, lo)
# 進む向き: ±50 m の差 (100 m ごとの折れ線の角でぶれない)
a_la, a_lo = np.interp(rk - 0.05, kms, la), np.interp(rk - 0.05, kms, lo)
b_la, b_lo = np.interp(rk + 0.05, kms, la), np.interp(rk + 0.05, kms, lo)
c = np.cos(np.radians(plat)); fy, fx = (b_la - a_la), (b_lo - a_lo) * c; L = np.hypot(fx, fy); L[L == 0] = 1; fy, fx = fy / L, fx / L
AD = None
if "--adelaide" in sys.argv:
    import json
    T = np.array(json.load(open(os.path.join(ROOT, "tools", "real-cache", "adelaide-tail", "line.json"))))
    AD = np.nonzero((rk >= 3018.95) & (rk <= 3026.7))[0]; ak = rk[AD]
    f = lambda k: (np.interp(k, T[:, 0], T[:, 1]), np.interp(k, T[:, 0], T[:, 2]))
    plat, plon = f(ak); a_la, a_lo = f(ak - 0.03); b_la, b_lo = f(ak + 0.03)
    c = np.cos(np.radians(plat)); fy, fx = (b_la - a_la), (b_lo - a_lo) * c; L = np.hypot(fx, fy); fy, fx = fy / L, fx / L
offs = (np.arange(NC) - NC // 2) * CELL                      # 左が負
ry, rx = -fx, fy                                             # 右 (北, 東)
LAT = plat[:, None] + ry[:, None] * offs[None, :] / 111320
LON = plon[:, None] + rx[:, None] * offs[None, :] / (111320 * c[:, None])
print(f"道 {TOTAL:.1f} km・{R} 行 × {NC} マス", flush=True)

def tile_name(lat, lon):
    a = math.floor(lat / 3) * 3; b = math.floor(lon / 3) * 3
    return f"{'S' if a < 0 else 'N'}{abs(a):02d}{'W' if b < 0 else 'E'}{abs(b):03d}"
names = np.array([tile_name(a, b) for a, b in zip(LAT.ravel(), LON.ravel())]).reshape(LAT.shape)
cls = np.zeros(LAT.shape, np.uint8)
for name in sorted(set(names.ravel())):
    m = names == name
    try: r = rasterio.open(URL.format(name))
    except Exception as e: print("  タイルなし:", name, e, file=sys.stderr); continue
    rows_i = np.nonzero(m.any(axis=1))[0]
    with r:
        for k in range(0, len(rows_i), 3000):   # 道に沿って少しずつ読む
            ri = rows_i[k:k + 3000]; mm = m[ri]
            yy, xx = LAT[ri][mm], LON[ri][mm]
            rr, cc = rasterio.transform.rowcol(r.transform, xx, yy)
            rr, cc = np.asarray(rr), np.asarray(cc)
            r0, r1, c0, c1 = max(0, rr.min()), min(r.height - 1, rr.max()), max(0, cc.min()), min(r.width - 1, cc.max())
            a = r.read(1, window=Window(c0, r0, c1 - c0 + 1, r1 - r0 + 1))
            ok = (rr >= r0) & (rr <= r1) & (cc >= c0) & (cc <= c1); v = np.zeros(len(rr), np.uint8)
            v[ok] = CLS[a[rr[ok] - r0, cc[ok] - c0]]
            sub = cls[ri]; sub[mm] = v; cls[ri] = sub
    print(f"  {name}: {m.sum()} マス", flush=True)

if AD is not None:   # 今のファイルの、その行だけ書き換える
    w = np.zeros(len(AD), np.uint64)
    for j in range(NC): w |= cls[:, j].astype(np.uint64) << np.uint64(2 * j)
    p = os.path.join(OUT, "v030.bin"); b = bytearray(open(p, "rb").read()); i0 = int(AD[0]) - 30 * int(FILE_KM * 1000 / ROW)
    old = np.frombuffer(bytes(b[16 + i0 * 8:16 + (i0 + len(AD)) * 8]), "<u8"); print("変わった行", int((old != w).sum()), "/", len(AD))
    b[16 + i0 * 8:16 + (i0 + len(AD)) * 8] = w.astype("<u8").tobytes(); open(p, "wb").write(b); sys.exit(0)
os.makedirs(OUT, exist_ok=True)
per = int(FILE_KM * 1000 / ROW)
packed = np.zeros(R, np.uint64)
for j in range(NC): packed |= cls[:, j].astype(np.uint64) << np.uint64(2 * j)
for fi in range(int(math.ceil(R / per))):
    a, b = fi * per, min(R, (fi + 1) * per)
    with open(os.path.join(OUT, f"v{fi:03d}.bin"), "wb") as f:
        f.write(b"VEG1" + struct.pack("<IIBBBB", fi * FILE_KM, b - a, NC, CELL, ROW, 0)); f.write(packed[a:b].astype("<u8").tobytes())
tot = np.bincount(cls.ravel(), minlength=4) / cls.size
print("書き出し:", OUT, f"{int(math.ceil(R / per))} ファイル  裸地 {tot[0]:.2f} 木 {tot[1]:.2f} 低木 {tot[2]:.2f} 草 {tot[3]:.2f}")
