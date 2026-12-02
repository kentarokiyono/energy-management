#!/usr/bin/env python3
"""過去 21 年 (2005〜2025 年) の大会時期の天気を細かく → js/data/weather-hist-fine.bin (傾向タブ・コマンドの解析で使う)

 日射 (直達 dni・散乱 dhi): ルート上 5 km ごと
   2015〜2025 年: 衛星 (Himawari-8/9, 約 5 km 格子, 1 時間平均) — Open-Meteo Satellite Radiation API (JMA/JAXA のデータから)
   2005〜2014 年: ERA5 (25 km) をルート上の位置で補間し、衛星と重なる 2015〜2025 年で求めた倍率 (地点 × 時刻 (時) ごと、直達・散乱別) で補正
                  (再解析の系統的な差を衛星にそろえる。日ごとの変動は ERA5 のまま)
   衛星の欠け (夜明け・夕方の一部など) も同じ補正した ERA5 で埋める
 気温 t・風速 ws・風向 wd・最大瞬間風速 wg・雲量 cc: ERA5 (Open-Meteo, models=era5)、ルート上 25 km ごと (ERA5 の格子 0.25° とほぼ同じ)。全年同じモデル
 期間: 各年 8/22 0 時から 264 時間 (ACST, 毎正時。値はその前の 1 時間の平均 = Open-Meteo の約束)。weather-hist.js と同じ
 位置: js/data/route-geo.js (公式 km)
 あわせて js/data/weather-2025.js (ゲームの本戦の天気) も同じ細かさで書き直す (日射 5 km・衛星、気温・風 25 km)
 出典: Open-Meteo (CC BY 4.0) — ERA5 (Copernicus Climate Change Service)、衛星日射 (JMA Himawari, JAXA P-Tree)
 使い方: python3 tools/fetch_hist_weather_fine.py [--rad-km 5] [--wx-km 25]   (取得は tools/real-cache/wx-fine/ に保存。途中で止めても続きから)
  Open-Meteo の無料の上限 (1 日 1 万回相当) に当たると、待ってから続ける

 形式 (little endian): "WXF1" + uint32 ヘッダー長 + ヘッダー (JSON: hours, years, locR, locW, vars{名前: {grid, type, scale}}) + 年ごと・項目ごとに [地点][時間] の値
"""
import json, os, sys, time, struct, subprocess, urllib.request, urllib.parse
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", "real-cache", "wx-fine"); os.makedirs(CACHE, exist_ok=True)
UA = {"User-Agent": "solar-data-tool/1.0"}
A = {"rad-km": 5.0, "wx-km": 25.0}; it = iter(sys.argv[1:])
for x in it:
    if x in ("-h", "--help"): print(__doc__); sys.exit(0)
    if x.startswith("--"): A[x[2:]] = float(next(it))
YEARS = list(range(2005, 2026)); SAT0 = 2015; H = 264

geo = json.loads(subprocess.run(["node", "-e", 'const fs=require("fs"),vm=require("vm"),b={};vm.runInNewContext(fs.readFileSync("js/data/route-geo.js","utf8").replace("const ROUTE_GEO","this.ROUTE_GEO"),b);'
                                 'const G=b.ROUTE_GEO,u=(d)=>{let v=0;return d.map(x=>(v+=x)/1e5);};process.stdout.write(JSON.stringify({step:G.stepPos,lat:u(G.lat),lon:u(G.lon)}))'],
                                cwd=ROOT, check=True, capture_output=True, text=True).stdout)
gla, glo = np.array(geo["lat"]), np.array(geo["lon"]); gkm = np.arange(len(gla)) * geo["step"]
TOTAL = 3026.9
def grid(step):
    k = list(np.arange(0, TOTAL, step)) + [TOTAL]
    return [[round(float(x), 2), round(float(np.interp(x, gkm, gla)), 4), round(float(np.interp(x, gkm, glo)), 4)] for x in k]
locR, locW = grid(A["rad-km"]), grid(A["wx-km"])
print(f"日射 {len(locR)} 地点 ({A['rad-km']:g} km ごと)・気象 {len(locW)} 地点 ({A['wx-km']:g} km ごと)", file=sys.stderr)


def get(url, path):
    if os.path.exists(path): return json.load(open(path))
    for k in range(40):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300) as r: b = r.read()
            d = json.loads(b)
            if isinstance(d, dict) and d.get("error"): raise RuntimeError(d.get("reason"))
            open(path + ".part", "wb").write(b); os.replace(path + ".part", path); time.sleep(1.0); return d
        except urllib.error.HTTPError as e:
            wait = 3700 if e.code == 429 else min(300, 5 * 2 ** k)
            print(f"  {e.code}: {'上限。' if e.code == 429 else ''}{wait} 秒待つ ({os.path.basename(path)})", file=sys.stderr); time.sleep(wait)
        except Exception as e:
            print(f"  再試行 {k}: {os.path.basename(path)} {e}", file=sys.stderr); time.sleep(min(300, 5 * 2 ** k))
    raise SystemExit("取得できませんでした: " + url)


def fetch(base, locs, y, hourly, tag, extra=None, chunk=50):
    """locs を chunk 地点ずつ。戻り値: {項目: ndarray [地点, 264]}"""
    out = {v: np.full((len(locs), H), np.nan) for v in hourly}
    for c0 in range(0, len(locs), chunk):
        L = locs[c0:c0 + chunk]
        prm = {"latitude": ",".join(f"{l[1]:.4f}" for l in L), "longitude": ",".join(f"{l[2]:.4f}" for l in L), "start_date": f"{y}-08-22", "end_date": f"{y}-09-01",
               "hourly": ",".join(hourly), "timezone": "Australia/Darwin", "wind_speed_unit": "ms"}
        if extra: prm.update(extra)
        D = get(base + "?" + urllib.parse.urlencode(prm), os.path.join(CACHE, f"{tag}_{y}_{A['rad-km'] if tag.startswith('hima') else A['wx-km']:g}_{c0:04d}.json"))
        D = D if isinstance(D, list) else [D]
        for j, d in enumerate(D):
            for v in hourly:
                a = np.array([np.nan if x is None else x for x in d["hourly"][v][:H]], float); out[v][c0 + j, :len(a)] = a
    return out


WXV = ["direct_normal_irradiance", "diffuse_radiation", "temperature_2m", "wind_speed_10m", "wind_direction_10m", "wind_gusts_10m", "cloud_cover"]
era, sat = {}, {}
for y in YEARS:
    era[y] = fetch("https://archive-api.open-meteo.com/v1/archive", locW, y, WXV, "era5", {"models": "era5"}, chunk=40)
    print(f"ERA5 {y} ok", file=sys.stderr)
for y in range(SAT0, YEARS[-1] + 1):
    sat[y] = fetch("https://satellite-api.open-meteo.com/v1/archive", locR, y, ["direct_normal_irradiance", "diffuse_radiation"], "hima", {"models": "jma_jaxa_himawari"})   # 必ず衛星を指定 (指定しないと数値モデルの値が返る)
    print(f"衛星 {y} ok (欠け {np.isnan(sat[y]['direct_normal_irradiance']).mean() * 100:.1f} %)", file=sys.stderr)

kmR = np.array([l[0] for l in locR]); kmW = np.array([l[0] for l in locW])
def to_r(a):   # ERA5 (25 km) → 日射の地点 (km で直線補間)
    return np.stack([np.interp(kmR, kmW, a[:, t]) for t in range(H)], 1)
# 補正の倍率: 地点 × 時刻 (時) ごと、2015〜2025 年の衛星の平均 ÷ ERA5 の平均 (両方そろっている時間だけ)
hod = np.arange(H) % 24; K = {}
for v in ["direct_normal_irradiance", "diffuse_radiation"]:
    num = np.zeros((len(locR), 24)); den = np.zeros((len(locR), 24))
    for y in sat:
        e = to_r(era[y][v]); s = sat[y][v]; m = np.isfinite(e) & np.isfinite(s)
        for h in range(24):
            mm = m[:, hod == h]; num[:, h] += np.where(mm, s[:, hod == h], 0).sum(1); den[:, h] += np.where(mm, e[:, hod == h], 0).sum(1)
    k = np.where(den > 50 * len(sat), num / np.maximum(den, 1e-9), 1.0)
    # 地点の間で少しならす (1 地点の雲の偏りに引っ張られないように、±15 km)
    w = max(1, int(round(15 / A["rad-km"]))); kp = np.pad(k, ((w, w), (0, 0)), mode="edge"); k = np.mean([kp[i:i + len(locR)] for i in range(2 * w + 1)], 0)
    K[v] = np.clip(k, 0.5, 2.0)
    day = (hod >= 8) & (hod < 17); print(f"補正の倍率 {v}: 日中の平均 {K[v][:, 8:17].mean():.3f} (地点の範囲 {K[v][:, 8:17].mean(1).min():.3f}〜{K[v][:, 8:17].mean(1).max():.3f})", file=sys.stderr)

VARS = {"dni": ("R", "u16", 1), "dhi": ("R", "u16", 1), "t": ("W", "i16", 10), "ws": ("W", "u16", 10), "wd": ("W", "u16", 1), "wg": ("W", "u16", 10), "cc": ("W", "u16", 1)}
SRC = {"t": "temperature_2m", "ws": "wind_speed_10m", "wd": "wind_direction_10m", "wg": "wind_gusts_10m", "cc": "cloud_cover"}
blobs = []; stat = {}
for y in YEARS:
    for k, (g, ty, sc) in VARS.items():
        if g == "R":
            v = "direct_normal_irradiance" if k == "dni" else "diffuse_radiation"
            e = to_r(era[y][v]) * K[v][:, hod]
            a = e if y not in sat else np.where(np.isfinite(sat[y][v]), sat[y][v], e)
            stat.setdefault(k, []).append(np.isfinite(sat[y][v]).mean() if y in sat else 0)
        else: a = era[y][SRC[k]]
        a = np.nan_to_num(a, nan=0.0) * sc
        if ty == "u16": a = np.clip(np.rint(a), 0, 65535).astype("<u2")
        else: a = np.clip(np.rint(a), -32768, 32767).astype("<i2")
        blobs.append(a.tobytes())
head = {"hours": H, "start": "08-22T00:00", "years": YEARS, "locR": locR, "locW": locW, "vars": {k: {"grid": g, "type": t, "scale": s} for k, (g, t, s) in VARS.items()},
        "src": {"rad": f"衛星 Himawari {SAT0}〜{YEARS[-1]}、ERA5 (衛星で補正) {YEARS[0]}〜{SAT0 - 1}", "wx": "ERA5"},
        "license": "Open-Meteo (CC BY 4.0): ERA5 (Copernicus C3S), satellite radiation (JMA Himawari / JAXA)"}
hb = json.dumps(head, ensure_ascii=False, separators=(",", ":")).encode()
hb += b" " * ((-len(hb)) % 4)
out = os.path.join(ROOT, "js", "data", "weather-hist-fine.bin")
with open(out, "wb") as f:
    f.write(b"WXF1" + struct.pack("<I", len(hb)) + hb)
    for b in blobs: f.write(b)
print(f"書き出し: {os.path.relpath(out, ROOT)} {os.path.getsize(out) / 1048576:.1f} MB")

# ---- 2025 年大会 (ゲームの本戦の実際の天気): js/data/weather-2025.js を同じ細かさで ----
# 日射 (全天 ghi・直達 dni・散乱 dhi) は衛星 5 km ごと、気温・風・雲量は ERA5 25 km ごと
g25 = fetch("https://satellite-api.open-meteo.com/v1/archive", locR, 2025, ["shortwave_radiation"], "himag", {"models": "jma_jaxa_himawari"})["shortwave_radiation"]
def rows(a, nd=0): return "[" + ",".join("[" + ",".join("null" if not np.isfinite(x) else (str(int(round(x))) if nd == 0 else f"{x:.{nd}f}".rstrip("0").rstrip(".")) for x in r) + "]" for r in a) + "]"
e25 = era[2025]; fill = lambda s, e: np.where(np.isfinite(s), s, e)
dni25 = fill(sat[2025]["direct_normal_irradiance"], to_r(e25["direct_normal_irradiance"]) * K["direct_normal_irradiance"][:, hod])
dhi25 = fill(sat[2025]["diffuse_radiation"], to_r(e25["diffuse_radiation"]) * K["diffuse_radiation"][:, hod])
ghi25 = np.where(np.isfinite(g25), g25, np.nan)
out25 = os.path.join(ROOT, "js", "data", "weather-2025.js")
with open(out25, "w", encoding="utf-8") as f:
    f.write('"use strict";\n/* 2025 年大会期間の実際の天気 (tools/fetch_hist_weather_fine.py が作成)\n'
            ' 日射 (ghi=全天, dni=直達 (法線面), dhi=散乱 [W/m²]): 衛星 Himawari (JMA/JAXA, Open-Meteo Satellite Radiation API)、ルート上 5 km ごと (loc)\n'
            ' t=気温 [°C], ws=風速 10 m [m/s], wd=風向 [°, 吹いてくる方位], cc=雲量 [%]: ERA5 (Copernicus C3S, Open-Meteo)、ルート上 25 km ごと (locW)\n'
            ' 時刻はオーストラリア中部標準時 (ACST, UTC+9:30) の毎正時 (その前の 1 時間の平均)。Open-Meteo CC BY 4.0 */\n')
    f.write(f'const WEATHER_2025={{start:"2025-08-22T00:00",hours:{H},loc:{json.dumps(locR)},locW:{json.dumps(locW)},\n')
    f.write(f' ghi:{rows(ghi25)},\n dni:{rows(dni25)},\n dhi:{rows(dhi25)},\n')
    f.write(f' t:{rows(e25["temperature_2m"], 1)},\n ws:{rows(e25["wind_speed_10m"], 1)},\n wd:{rows(e25["wind_direction_10m"])},\n cc:{rows(e25["cloud_cover"])}}};\n')
print(f"書き出し: {os.path.relpath(out25, ROOT)} {os.path.getsize(out25) / 1048576:.1f} MB")
