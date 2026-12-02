#!/usr/bin/env python3
"""ルートの標高を細かく: Copernicus DEM GLO-30 (30 m 格子) → js/data/route-geo.js の elev を 25 m ごとに書き換える (位置 lat/lon はそのまま)

 出典: Copernicus DEM GLO-30 (© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA)。AWS Open Data (copernicus-dem-30m)
 位置: 道の形は js/data/route-shape.js (100 m ごと)、公式 km との対応は js/data/route-geo.js (町・CS で合わせ込み済み) を正とする
 処理: 各点で DEM を双一次補間 → ノートの橋・跨線橋の前後 ±0.5 km をまっすぐに → 橋・切り通しの補正 (幅 --fix m 未満の凹凸を closing / opening で除く。既定 800 m = 今までと同じ)
       → ならし (三角窓、半幅 --smooth m。既定 100 m: DEM の誤差 (1〜2 m) が勾配に出にくい最小の幅。今までは 500 m)
 使い方: pip install tifffile imagecodecs && python3 tools/fetch_dem30.py [--step 25] [--smooth 200] [--fix 800] [--dry]
 タイル (1°×1°, 1 枚 20〜40 MB) は tools/real-cache/dem30/ に保存 (git 管理外)
"""
import os, re, sys, json, subprocess, urllib.request, time, math
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", "real-cache", "dem30"); os.makedirs(CACHE, exist_ok=True)
A = {"step": 25.0, "smooth": 100.0, "fix": 800.0}; it = iter(sys.argv[1:])
for x in it:
    if x in ("-h", "--help"): print(__doc__); sys.exit(0)
    if x == "--dry": A["dry"] = True
    elif x.startswith("--"): A[x[2:]] = float(next(it))

shape = json.loads(subprocess.run(["node", "-e", 'const fs=require("fs"),vm=require("vm"),b={};vm.runInNewContext(fs.readFileSync("js/data/route-shape.js","utf8").replace("const ROUTE_SHAPE","this.ROUTE_SHAPE"),b);'
                                   'const S=b.ROUTE_SHAPE,u=(d)=>{let v=0;return d.map(x=>(v+=x)/1e5);};process.stdout.write(JSON.stringify({step:S.step,lat:u(S.lat),lon:u(S.lon)}))'],
                                  cwd=ROOT, check=True, capture_output=True, text=True).stdout)
la0, lo0, s0 = np.array(shape["lat"]), np.array(shape["lon"]), shape["step"]
src = open(os.path.join(ROOT, "js", "data", "route-geo.js"), encoding="utf-8").read()
geo = json.loads(subprocess.run(["node", "-e", 'const fs=require("fs"),vm=require("vm"),b={};vm.runInNewContext(fs.readFileSync("js/data/route-geo.js","utf8").replace("const ROUTE_GEO","this.ROUTE_GEO"),b);'
                                 'const G=b.ROUTE_GEO,u=(d)=>{let v=0;return d.map(x=>(v+=x)/1e5);};process.stdout.write(JSON.stringify({step:G.stepPos,lat:u(G.lat),lon:u(G.lon)}))'],
                                cwd=ROOT, check=True, capture_output=True, text=True).stdout)
# km の対応は route-geo.js (町・CS で合わせ込み済み、500 m ごと) を正とし、道の形は route-shape.js (100 m ごと) から取る:
# route-geo の各点を route-shape の線に投影 → 公式 km と線上の位置の対応 (単調) → 25 m ごとに線上の位置を出す
def xy(la, lo, la_ref): return np.stack([lo * 111320 * np.cos(np.radians(la_ref)), la * 110574], 1)
gla, glo, gs = np.array(geo["lat"]), np.array(geo["lon"]), geo["step"]; gkm = np.arange(len(gla)) * gs
Ps = xy(la0, lo0, -23.0); Pg = xy(gla, glo, -23.0); seglen = np.linalg.norm(np.diff(Ps, axis=0), axis=1); cum = np.concatenate([[0], np.cumsum(seglen)])
spos = np.zeros(len(Pg)); j0 = 0
for i, q in enumerate(Pg):   # 近くだけ探す (前の点から先へ)
    lo_, hi_ = max(0, j0 - 50), min(len(Ps) - 1, j0 + 400); A_ = Ps[lo_:hi_]; B_ = Ps[lo_ + 1:hi_ + 1]; d = B_ - A_
    t = np.clip(((q - A_) * d).sum(1) / np.maximum((d * d).sum(1), 1e-9), 0, 1); pr = A_ + d * t[:, None]; e = np.linalg.norm(pr - q, axis=1); k = int(np.argmin(e))
    spos[i] = cum[lo_ + k] + t[k] * seglen[lo_ + k]; j0 = lo_ + k
    if e[k] > 300: print(f"  注意: {gkm[i]:.1f} km で道の形から {e[k]:.0f} m 離れている", file=sys.stderr)
spos = np.maximum.accumulate(spos)
total = (len(la0) - 1) * s0   # 公式の全長 (route-shape と同じ)
st = A["step"] / 1000; N = int(round(total / st)) + 1; km = np.minimum(total, np.arange(N) * st)
s = np.interp(km, gkm, spos) + np.maximum(0, km - gkm[-1]) * 1000; lat = np.interp(s, cum, la0); lon = np.interp(s, cum, lo0)
print(f"ルート {total:.1f} km、{A['step']:.0f} m ごと {N:,} 点", file=sys.stderr)


def tile_name(la, lo):
    a, b = math.floor(la), math.floor(lo)
    return f"Copernicus_DSM_COG_10_{'S' if a < 0 else 'N'}{abs(a):02d}_00_{'W' if b < 0 else 'E'}{abs(b):03d}_00_DEM"


def tile(name):
    p = os.path.join(CACHE, name + ".tif")
    if not os.path.exists(p):
        url = f"https://copernicus-dem-30m.s3.amazonaws.com/{name}/{name}.tif"
        for k in range(6):
            try:
                urllib.request.urlretrieve(url, p + ".part"); os.replace(p + ".part", p); break
            except Exception as e:
                print(f"  再試行 {k}: {name} {e}", file=sys.stderr); time.sleep(3 * 2 ** k)
        else: raise SystemExit("取得できませんでした: " + url)
    import tifffile
    with tifffile.TiffFile(p) as t:
        a = t.pages[0].asarray().astype(np.float32); tags = t.pages[0].tags
        tp = tags["ModelTiepointTag"].value; sc = tags["ModelPixelScaleTag"].value
    return a, tp[3], tp[4], sc[0], sc[1]   # 左上の経度・緯度 (画素の角)、画素の大きさ


elev = np.full(N, np.nan); names = sorted({tile_name(a, b) for a, b in zip(lat, lon)})
print(f"タイル {len(names)} 枚", file=sys.stderr)
if A.get("dry"): print("\n".join(names)); sys.exit(0)
for k, nm in enumerate(names):
    a, x0, y0, dx, dy = tile(nm); m = np.array([tile_name(p, q) == nm for p, q in zip(lat, lon)])
    c = (lon[m] - x0) / dx - 0.5; r = (y0 - lat[m]) / dy - 0.5   # 画素の中心で双一次補間
    c0 = np.clip(np.floor(c).astype(int), 0, a.shape[1] - 2); r0 = np.clip(np.floor(r).astype(int), 0, a.shape[0] - 2); u = np.clip(c - c0, 0, 1); v = np.clip(r - r0, 0, 1)
    elev[m] = (a[r0, c0] * (1 - u) * (1 - v) + a[r0, c0 + 1] * u * (1 - v) + a[r0 + 1, c0] * (1 - u) * v + a[r0 + 1, c0 + 1] * u * v)
    print(f"  {k + 1}/{len(names)} {nm}: {m.sum():,} 点", file=sys.stderr)
if np.isnan(elev).any(): raise SystemExit(f"標高の無い点 {np.isnan(elev).sum()}")


def run_max(a, h):
    from numpy.lib.stride_tricks import sliding_window_view as sw
    p = np.pad(a, h, mode="edge"); return sw(p, 2 * h + 1).max(1)


def run_min(a, h):
    from numpy.lib.stride_tricks import sliding_window_view as sw
    p = np.pad(a, h, mode="edge"); return sw(p, 2 * h + 1).min(1)


H = max(1, int(round(A["fix"] / 2 / A["step"])))
fil = run_max(run_min(run_min(run_max(elev, H), H), H), H)   # closing (凹みを埋める) → opening (細い出っ張りを削る)
# ノートに載っている橋・跨線橋: 前後 ±BR km を、両端を結ぶまっすぐな線に (地形データは橋の下の谷・跨線橋の盛り土を拾う)。
# 両端の点は、地形が線から 2 m 以上離れているときだけ直す (ノートの km は ±0.5 km の誤差があるので幅は ±0.5 km)
RN = json.loads(subprocess.run(["node", "-e", 'const fs=require("fs"),vm=require("vm"),b={};vm.runInNewContext(fs.readFileSync("js/data/route-2025.js","utf8").replace(/const (\\w+)=/g,"this.$1="),b);process.stdout.write(JSON.stringify(b.RN_ROWS))'], cwd=ROOT, check=True, capture_output=True, text=True).stdout)
BR = A.get("bridge", 0.5); nb = 0
for k, t in RN:
    if not re.search(r"bridge|overpass|flyover|over ?pass", t, re.I) or re.search(r"rest area", t, re.I) and not re.search(r"bridge", t, re.I): continue
    i0, i1 = int(max(0, (k - BR) / st)), int(min(N - 1, (k + BR) / st))
    if i1 - i0 < 4: continue
    chord = np.linspace(fil[i0], fil[i1], i1 - i0 + 1)
    if np.abs(fil[i0:i1 + 1] - chord).max() >= 2.0: fil[i0:i1 + 1] = chord; nb += 1
print(f"ノートの橋・跨線橋で直した所: {nb}", file=sys.stderr)
print(f"橋・切り通しの補正: 最大 {np.abs(elev - fil).max():.1f} m、5 m 以上直した点 {(np.abs(elev - fil) >= 5).sum():,}", file=sys.stderr)
W = max(1, int(round(A["smooth"] / A["step"]))); w = (W + 1 - np.abs(np.arange(-W, W + 1))).astype(float); w /= w.sum()
sm = np.convolve(np.pad(fil, W, mode="edge"), w, mode="valid")
g = np.gradient(sm, A["step"])
# 今の値との比較
oldv = json.loads(subprocess.run(["node", "-e", 'const fs=require("fs"),vm=require("vm"),b={};vm.runInNewContext(fs.readFileSync("js/data/route-geo.js","utf8").replace("const ROUTE_GEO","this.ROUTE_GEO"),b);'
                                  'const G=b.ROUTE_GEO;let v=0;process.stdout.write(JSON.stringify({s:G.stepElev,e:G.elev.map(x=>(v+=x)/10)}))'], cwd=ROOT, check=True, capture_output=True, text=True).stdout)
oe = np.interp(km, np.arange(len(oldv["e"])) * oldv["s"], oldv["e"]); og = np.gradient(oe, A["step"])
climb = lambda e: np.maximum(np.diff(e), 0).sum()
print(f"標高 {sm.min():.0f}〜{sm.max():.0f} m、勾配 最大 {g.max() * 100:.1f} % / 最小 {g.min() * 100:.1f} %、登りの合計 {climb(sm):.0f} m (今まで {climb(oe):.0f} m)")
print(f"今までとの差: 標高 RMS {np.sqrt(((sm - oe) ** 2).mean()):.1f} m・最大 {np.abs(sm - oe).max():.1f} m、勾配 RMS {np.sqrt(((g - og) ** 2).mean()) * 100:.2f} %")
q = [round(v * 10) for v in sm]; d = [q[0]] + [q[i] - q[i - 1] for i in range(1, len(q))]
i0 = src.index("stepElev:"); i1 = src.index(",", i0); src = src[:i0] + f"stepElev:{A['step'] / 1000:g}" + src[i1:]
e0 = src.index(" elev:["); e1 = src.index("]", e0); src = src[:e0] + " elev:[" + ",".join(map(str, d)) + src[e1:]
src = src.replace(" 標高: Copernicus DEM GLO-90 (Open-Meteo Elevation API 経由)。橋・切り通しの凹凸 (幅 800 m 未満) を除き、500 m 幅でならしたもの",
                  f" 標高: Copernicus DEM GLO-30 (tools/fetch_dem30.py)。橋・切り通しの凹凸 (幅 {A['fix']:.0f} m 未満) を除き、半幅 {A['smooth']:.0f} m の三角窓でならしたもの")
src = src.replace("標高は 100 m ごと (0.1 m の差分)", f"標高は {A['step']:.0f} m ごと (0.1 m の差分)")
open(os.path.join(ROOT, "js", "data", "route-geo.js"), "w", encoding="utf-8").write(src)
print(f"書き出し: js/data/route-geo.js {os.path.getsize(os.path.join(ROOT, 'js', 'data', 'route-geo.js')) // 1024} KB")
