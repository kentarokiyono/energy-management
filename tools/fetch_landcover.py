#!/usr/bin/env python3
"""道の両側の土地の種類 (ESA WorldCover 10 m 2021 v200: Sentinel-1/2 衛星画像から作られた土地被覆図, CC BY 4.0)
 → js/data/route-landcover.js

 道の位置は js/data/route-shape.js (tools/fetch_route_shape.py) を使う。500 m ごとに、道の左右それぞれ 2 つの帯
 (近く: 道から 20〜150 m / 遠く: 150〜800 m) の中の点を拾い、6 種類の割合を 0〜9 の数字にする:
   木 (樹林・マングローブ) / 低木 / 草 (草地・畑) / 裸地 (裸地・コケ地衣) / 建物 / 水 (水面・湿地)
 タイル (3 度四方の Cloud Optimized GeoTIFF) は必要な部分だけを HTTP の範囲指定で読む (全部は落とさない)
 使い方: pip install rasterio numpy && python3 tools/fetch_landcover.py
"""
import json, math, os, re, sys
import numpy as np
import rasterio
from rasterio.windows import Window

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
for k in ("SSL_CERT_FILE", "REQUESTS_CA_BUNDLE"):
    if os.environ.get(k) and not os.environ.get("CURL_CA_BUNDLE"): os.environ["CURL_CA_BUNDLE"] = os.environ[k]
URL = "/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{}_Map.tif"
GROUP = {10: 0, 95: 0, 20: 1, 30: 2, 40: 2, 60: 3, 100: 3, 70: 3, 50: 4, 80: 5, 90: 5}   # → 木・低木・草・裸地・建物・水
STEP = 0.5   # km
NEAR = list(range(20, 151, 26)); FAR = list(range(175, 801, 75)); ALONG = [-200, -100, 0, 100, 200]

# ---- 道の位置 (100 m ごと) ----
src = open(os.path.join(ROOT, "js", "data", "route-shape.js"), encoding="utf-8").read()
def arr(name): return [int(x) for x in re.search(name + r":\[([-\d,]*)\]", src).group(1).split(",")]
la, lo = np.cumsum(arr("lat")) / 1e5, np.cumsum(arr("lon")) / 1e5
step = float(re.search(r"step:([\d.]+)", src).group(1))
TOTAL = (len(la) - 1) * step
def pos(km):
    x = min(max(km, 0), TOTAL) / step; i = min(len(la) - 2, int(x)); t = x - i
    return la[i] + (la[i + 1] - la[i]) * t, lo[i] + (lo[i + 1] - lo[i]) * t
def tile_name(lat, lon):
    a = math.floor(lat / 3) * 3; b = math.floor(lon / 3) * 3
    return f"{'S' if a < 0 else 'N'}{abs(a):02d}{'W' if b < 0 else 'E'}{abs(b):03d}"

# ---- 拾う点 (km の位置ごとに、左右・帯ごとの点の緯度経度) ----
N = int(TOTAL / STEP) + 1
samples = []   # [(i, side, band, lat, lon)]
for i in range(N):
    km = i * STEP; a, b = pos(km - 0.1), pos(km + 0.1)
    c = math.cos(math.radians(a[0])); dy, dx = (b[0] - a[0]), (b[1] - a[1]) * c; L = math.hypot(dx, dy) or 1
    fy, fx = dy / L, dx / L                      # 進む向き (北・東)
    for side, sg in (("L", -1), ("R", 1)):
        ry, rx = -fx * sg, fy * sg               # 右 = (北,東) で (-東, 北)。左は逆
        for band, offs in ((0, NEAR), (1, FAR)):
            for along in ALONG:
                for d in offs:
                    py = pos(km)[0] + (fy * along + ry * d) / 111320
                    px = pos(km)[1] + (fx * along + rx * d) / (111320 * c)
                    samples.append((i, 0 if side == "L" else 1, band, py, px))
print(f"道 {TOTAL:.1f} km・{N} か所・点 {len(samples)} 個")

# ---- タイルごとに、まとまった範囲を読んで点の種類を引く ----
counts = np.zeros((N, 2, 2, 6), dtype=np.int32)
by_tile = {}
for s in samples: by_tile.setdefault(tile_name(s[3], s[4]), []).append(s)
for name, pts in sorted(by_tile.items()):
    try:
        r = rasterio.open(URL.format(name))
    except Exception as e:
        print("  タイルなし:", name, e, file=sys.stderr); continue
    with r:
        pts.sort(key=lambda s: s[0])
        for k in range(0, len(pts), 4000):   # 道に沿って少しずつ (読む範囲を小さく)
            grp = pts[k:k + 4000]
            rows, cols = zip(*[r.index(s[4], s[3]) for s in grp])
            r0, r1, c0, c1 = max(0, min(rows)), min(r.height - 1, max(rows)), max(0, min(cols)), min(r.width - 1, max(cols))
            a = r.read(1, window=Window(c0, r0, c1 - c0 + 1, r1 - r0 + 1))
            for s, rr, cc in zip(grp, rows, cols):
                if r0 <= rr <= r1 and c0 <= cc <= c1:
                    g = GROUP.get(int(a[rr - r0, cc - c0]))
                    if g is not None: counts[s[0], s[1], s[2], g] += 1
    print(f"  {name}: 点 {len(pts)} 個", flush=True)

tot = counts.sum(axis=3, keepdims=True)
frac = np.where(tot > 0, counts / np.maximum(tot, 1), 0)
digits = np.rint(frac * 9).astype(int).reshape(N, -1)   # [L近 6, L遠 6, R近 6, R遠 6]
s = "".join("".join(map(str, row)) for row in digits)
out = os.path.join(ROOT, "js", "data", "route-landcover.js")
with open(out, "w", encoding="utf-8") as f:
    f.write('"use strict";\n/* 道の両側の土地の種類 (tools/fetch_landcover.py が作成)\n'
            ' 出典: ESA WorldCover 10m 2021 v200 (© ESA WorldCover project / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, CC BY 4.0)\n'
            ' 500 m ごと。1 か所 24 文字 = 左 近く (20〜150 m)・左 遠く (150〜800 m)・右 近く・右 遠く × 6 種類 (木・低木・草・裸地・建物・水) の割合 (0〜9) */\n')
    f.write(f'const ROUTE_LANDCOVER={{step:{STEP},n:{N},d:"{s}"}};\n')
print("書き出し:", out, os.path.getsize(out) // 1024, "KB")
avg = frac.reshape(N, 4, 6).mean(axis=(0, 1))
print("全体の平均 (木・低木・草・裸地・建物・水):", " ".join(f"{x:.2f}" for x in avg))
