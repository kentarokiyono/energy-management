#!/usr/bin/env python3
"""標高の確かめ: ゲームの標高 (js/data/route-geo.js、Copernicus GLO-30 から作ったもの) を、別の地形データ SRTM 1 秒 (約 30 m、NASA/USGS、パブリックドメイン) と比べる

使い方: python3 analysis/check_dem.py   (SRTM のタイルは tools/real-cache/srtm1/ に保存。AWS の公開データ elevation-tiles-prod/skadi から)
 SRTM にも同じ処理 (幅 800 m 未満の凹凸を除く・半幅 100 m でならす) をして、25 m ごとの勾配を比べる
 出すもの: 標高の差 (平均・ばらつき)、勾配の差の RMS、200 m の平均で 1.5 % 以上食い違う所と、そこのノートの行 (橋など)
 結果 (2026-12): 勾配の差 RMS 0.47 %。食い違いは橋・クリークの前後が多く、GLO-30 は橋の補正をしてある分なだらか
"""
import gzip, json, math, os, subprocess, sys, urllib.request
import numpy as np
from numpy.lib.stride_tricks import sliding_window_view as sw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
C = os.path.join(ROOT, "tools", "real-cache", "srtm1"); os.makedirs(C, exist_ok=True)
if "-h" in sys.argv or "--help" in sys.argv: print(__doc__); sys.exit(0)
g = json.loads(subprocess.run(["node", "-e", 'const fs=require("fs"),vm=require("vm"),b={};vm.runInNewContext(fs.readFileSync("js/data/route-shape.js","utf8").replace("const ROUTE_SHAPE","this.S")+";"+fs.readFileSync("js/data/route-geo.js","utf8").replace("const ROUTE_GEO","this.G")+";"+fs.readFileSync("js/data/route-2025.js","utf8").replace(/const (RN_\\w+)=/g,"this.$1="),b);'
                               'const u=(d)=>{let v=0;return d.map(x=>(v+=x)/1e5);};let v=0;process.stdout.write(JSON.stringify({la:u(b.S.lat),lo:u(b.S.lon),st:b.S.step,el:b.G.elev.map(x=>(v+=x)/10),se:b.G.stepElev,rn:b.RN_ROWS}))'],
                              cwd=ROOT, capture_output=True, text=True, check=True).stdout)
la0, lo0 = np.array(g["la"]), np.array(g["lo"]); km0 = np.arange(len(la0)) * g["st"]; e = np.array(g["el"]); st = g["se"]
km = np.arange(len(e)) * st; lat = np.interp(km, km0, la0); lon = np.interp(km, km0, lo0); s = np.full(len(km), np.nan)
for a, b in sorted({(math.floor(x), math.floor(y)) for x, y in zip(lat, lon)}):
    nm = ("S%02d" % (-a) if a < 0 else "N%02d" % a) + ("E%03d" % b); p = os.path.join(C, nm + ".hgt")
    if not os.path.exists(p):
        open(p, "wb").write(gzip.decompress(urllib.request.urlopen(f"https://elevation-tiles-prod.s3.amazonaws.com/skadi/{nm[:3]}/{nm}.hgt.gz", timeout=300).read())); print("  取得", nm, file=sys.stderr)
    A = np.fromfile(p, dtype=">i2").reshape(3601, 3601).astype(float); A[A < -1000] = np.nan
    m = (np.floor(lat) == a) & (np.floor(lon) == b); r = (a + 1 - lat[m]) * 3600; c = (lon[m] - b) * 3600   # 北西の角が (a+1, b)
    r0 = np.clip(np.floor(r).astype(int), 0, 3599); c0 = np.clip(np.floor(c).astype(int), 0, 3599); u = r - r0; v = c - c0
    s[m] = A[r0, c0] * (1 - u) * (1 - v) + A[r0, c0 + 1] * (1 - u) * v + A[r0 + 1, c0] * u * (1 - v) + A[r0 + 1, c0 + 1] * u * v
H = int(round(400 / (st * 1000))); mx = lambda a: sw(np.pad(a, H, mode="edge"), 2 * H + 1).max(1); mn = lambda a: sw(np.pad(a, H, mode="edge"), 2 * H + 1).min(1)
f = mx(mn(mn(mx(s)))); W = int(round(100 / (st * 1000))); w = (W + 1 - np.abs(np.arange(-W, W + 1))).astype(float); w /= w.sum(); ss = np.convolve(np.pad(f, W, mode="edge"), w, mode="valid")
ge, gs = np.gradient(e, st * 1000), np.gradient(ss, st * 1000); d = ge - gs; off = e - ss
print(f"標高の差 (ゲーム − SRTM): 平均 {off.mean():+.2f} m・ばらつき {off.std():.2f} m")
print(f"勾配の差: RMS {np.sqrt(np.mean(d ** 2)) * 100:.2f} %・2 % を超える点 {np.mean(abs(d) > 0.02) * 100:.2f} %")
k = max(1, int(round(200 / (st * 1000)))); dm = np.convolve(d, np.ones(k) / k, mode="same"); seen = []
print("200 m の平均で 1.5 % 以上食い違う所:")
for i in np.argsort(-abs(dm)):
    if abs(dm[i]) < 0.015 or len(seen) >= 20: break
    if any(abs(km[i] - q) < 2 for q in seen): continue
    seen.append(km[i]); near = " / ".join(f"{r[0]} {r[1][:28]}" for r in g["rn"] if abs(r[0] - km[i]) <= 1)[:120]
    print(f"  {km[i]:7.2f} km: ゲーム {ge[i] * 100:+.1f} % / SRTM {gs[i] * 100:+.1f} %  | {near}")
