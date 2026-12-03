#!/usr/bin/env python3
"""オーストラリア気象局の領域再解析 BARRA-C2 (約 4.4 km 格子、1979 年〜) から、ルート上の地点の値を抜き出す
 → tools/real-cache/barra2/{項目}_{年}.npz  (tools/fetch_hist_weather_fine.py --wx barra2 が使う)

 出典: Bureau of Meteorology Atmospheric high-resolution Regional Reanalysis for Australia, version 2 (BARRA2), BARRA-C2
       AWS Open Data s3://bom-opendata-climate/BARRA2/ (CC BY 4.0)
 項目: 日射 rsdsdir (水平面の直達)・rsdsdif (散乱) は 20 分ごと → ACST の 1 時間 (その前の 1 時間) の平均に。
       気温 tas・風 uas/vas (10 m)・最大瞬間風速 wsgsmax (10 m、その 1 時間の最大)・雲量 clt は 1 時間ごと
 地点: 日射は --rad-km (既定 5 km)、気象は --wx-km (既定 10 km) ごと。位置は js/data/route-geo.js
 期間: 各年 8/22 0 時〜9/1 24 時 (ACST, 264 時間)。--years 2005-2025
 取り方: NetCDF4 (HDF5) を HTTP の範囲指定で、ルート沿いの区画 (時間 21 × 緯度 99 × 経度 126) だけ読む。1 項目・1 年で数十 MB
 使い方: pip install h5py && python3 tools/fetch_barra2.py [--years 2005-2025] [--jobs 4]
"""
import io, json, os, subprocess, sys, time, urllib.request, multiprocessing as mp
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", "real-cache", "barra2"); os.makedirs(CACHE, exist_ok=True)
BASE = "https://bom-opendata-climate.s3.ap-southeast-2.amazonaws.com/BARRA2/output/reanalysis/AUST-04/BOM/ERA5/historical/hres/BARRA-C2/v1"
VERSION = "v20250528"
A = {"rad-km": 5.0, "wx-km": 10.0, "years": "2005-2025", "jobs": "4"}; it = iter(sys.argv[1:])
for x in it:
    if x in ("-h", "--help"): print(__doc__); sys.exit(0)
    if x.startswith("--"): A[x[2:]] = next(it)
y = A["years"]; YEARS = list(range(int(y[:4]), int(y[5:]) + 1)) if "-" in y else [int(v) for v in y.split(",")]
H = 264
JOBS = [("20min", "rsdsdir", "R"), ("20min", "rsdsdif", "R"), ("1hr", "tas", "W"), ("1hr", "uas", "W"), ("1hr", "vas", "W"), ("1hr", "wsgsmax", "W"), ("1hr", "clt", "W")]


def grids():
    g = json.loads(subprocess.run(["node", "-e", 'const fs=require("fs"),vm=require("vm"),b={};vm.runInNewContext(fs.readFileSync("js/data/route-geo.js","utf8").replace("const ROUTE_GEO","this.G"),b);'
                                   'const G=b.G,u=(d)=>{let v=0;return d.map(x=>(v+=x)/1e5);};process.stdout.write(JSON.stringify({step:G.stepPos,lat:u(G.lat),lon:u(G.lon)}))'], cwd=ROOT, check=True, capture_output=True, text=True).stdout)
    la, lo = np.array(g["lat"]), np.array(g["lon"]); km = np.arange(len(la)) * g["step"]; total = 3026.9
    def grid(step):
        k = list(np.arange(0, total, step)) + [total]
        return [[round(float(x), 2), round(float(np.interp(x, km, la)), 4), round(float(np.interp(x, km, lo)), 4)] for x in k]
    return {"R": grid(float(A["rad-km"])), "W": grid(float(A["wx-km"]))}


class HttpFile(io.RawIOBase):
    """HTTP の範囲指定で読むファイル (h5py に渡す)"""
    def __init__(s, url):
        s.url = url; s.pos = 0; s.bytes = 0
        for t in range(6):
            try: s.size = int(urllib.request.urlopen(urllib.request.Request(url, method="HEAD"), timeout=60).headers["Content-Length"]); break
            except Exception as e:
                if t == 5: raise
                time.sleep(3 * (t + 1))
    def readable(s): return True
    def seekable(s): return True
    def seek(s, o, w=0): s.pos = o if w == 0 else (s.pos + o if w == 1 else s.size + o); return s.pos
    def tell(s): return s.pos
    def readinto(s, b):
        n = len(b)
        if s.pos >= s.size: return 0
        e = min(s.size, s.pos + n) - 1
        for t in range(8):
            try: d = urllib.request.urlopen(urllib.request.Request(s.url, headers={"Range": f"bytes={s.pos}-{e}"}), timeout=120).read(); break
            except Exception:
                if t == 7: raise
                time.sleep(2 * (t + 1))
        b[:len(d)] = d; s.pos += len(d); s.bytes += len(d); return len(d)


def url(freq, var, ym): return f"{BASE}/{freq}/{var}/{VERSION}/{var}_AUST-04_ERA5_historical_hres_BOM_BARRA-C2_v1_{freq}_{ym}-{ym}.nc"


def one(job):
    """1 項目・1 年 → [地点, 264 時間] (ACST の各時の「その前の 1 時間」の値)"""
    freq, var, g, year, locs = job
    out = os.path.join(CACHE, f"{var}_{year}.npz")
    if os.path.exists(out): return out, 0, 0.0
    import h5py
    t0 = time.time(); got = 0
    # 欲しい時刻 (UTC, 1949-12-01 からの日数): ACST 8/22 0 時 = UTC 8/21 14:30。1 時間 h の区間は (h−1, h] (ACST)
    from datetime import datetime, timedelta
    ep = datetime(1949, 12, 1); a0 = datetime(year, 8, 21, 14, 30) - ep; a0 = a0.days + a0.seconds / 86400
    ends = a0 + np.arange(H) / 24.0   # 各時の区間の終わり (UTC の日数)
    series = {}
    for ym in (f"{year}08", f"{year}09"):
        f = HttpFile(url(freq, var, ym)); h = h5py.File(io.BufferedReader(f, buffer_size=1 << 20), "r", rdcc_nbytes=1 << 30, rdcc_nslots=200003)
        tt = h["time"][:]; la = h["lat"][:]; lo = h["lon"][:]; d = h[var]; sc = float(d.attrs.get("scale_factor", [1.0])[0]); of = float(d.attrs.get("add_offset", [0.0])[0]); fv = d.attrs.get("_FillValue", [None])[0]
        m = np.where((tt > ends[0] - 1 / 24 - 1e-6) & (tt <= ends[-1] + 1 / 24 + 1e-6))[0]
        if len(m):
            i0, i1 = m.min(), m.max() + 1
            for p, (km, a, b) in enumerate(locs):
                i = int(np.argmin(abs(la - a))); j = int(np.argmin(abs(lo - b)))
                v = d[i0:i1, i, j].astype(np.float64); v = np.where(v == fv, np.nan, v * sc + of)
                series.setdefault(p, []).append((tt[i0:i1], v))
        got += f.bytes; h.close()
    arr = np.full((len(locs), H), np.nan)
    for p, parts in series.items():
        t = np.concatenate([x[0] for x in parts]); v = np.concatenate([x[1] for x in parts]); o = np.argsort(t); t, v = t[o], v[o]
        if freq == "20min":   # 区間 (end−1h, end] の 20 分値の平均
            for k, e in enumerate(ends):
                s = (t > e - 1 / 24 + 1e-6) & (t <= e + 1e-6)
                if s.any(): arr[p, k] = np.nanmean(v[s])
        else:   # 1 時間ごとの値を区間の終わりの時刻へ直線補間 (UTC の正時と ACST の正時は 30 分ずれる)
            arr[p] = np.interp(ends, t, v, left=np.nan, right=np.nan)
            if var == "wsgsmax":   # 最大瞬間風速は、区間にかかる 2 つの時の大きい方
                arr[p] = np.maximum(np.interp(ends, t, v), np.interp(ends - 1 / 24, t, v))
    np.savez_compressed(out, v=arr.astype(np.float32), km=np.array([l[0] for l in locs]))
    return out, got, time.time() - t0


if __name__ == "__main__":
    G = grids(); jobs = [(f, v, g, yr, G[g]) for yr in YEARS for (f, v, g) in JOBS]
    json.dump(G, open(os.path.join(CACHE, "grids.json"), "w"))
    print(f"地点: 日射 {len(G['R'])}・気象 {len(G['W'])}、{len(jobs)} 件 (項目 × 年)", file=sys.stderr)
    tot = 0; t0 = time.time()
    with mp.Pool(int(A["jobs"])) as pool:
        for k, (out, b, dt) in enumerate(pool.imap_unordered(one, jobs)):
            tot += b; print(f"  {k + 1}/{len(jobs)} {os.path.basename(out)}  {b / 1048576:.0f} MB {dt:.0f} 秒 (合計 {tot / 1073741824:.2f} GB・{(time.time() - t0) / 60:.0f} 分)", file=sys.stderr, flush=True)
    print("完了")
