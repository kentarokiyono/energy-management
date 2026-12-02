#!/usr/bin/env python3
"""過去 21 年 (2005〜2025 年) の大会時期の天気を細かく → js/data/weather-hist-fine.bin (傾向タブ・コマンドの解析で使う)

 日射 (直達 dni・散乱 dhi): ルート上 5 km ごと
   2015〜2025 年: 衛星 (Himawari-8/9, 約 5 km 格子, 1 時間平均) — Open-Meteo Satellite Radiation API (JMA/JAXA のデータから)
   2005〜2014 年: ERA5 (25 km) をルート上の位置で補間し、衛星と重なる 2015〜2025 年で求めた倍率 (地点 × 時刻 (時) ごと、直達・散乱別) で補正
                  (再解析の系統的な差を衛星にそろえる。日ごとの変動は ERA5 のまま)
   衛星の欠け (夜明け・夕方の一部など) も同じ補正した ERA5 で埋める
 気温 t・風速 ws・風向 wd・最大瞬間風速 wg・雲量 cc: BARRA-C2 (気象局の領域再解析、約 4.4 km。tools/fetch_barra2.py で先に取る) を 10 km ごと。
   BARRA-C2 が無ければ ERA5 (Open-Meteo, 25 km)。--wx barra2 / era5 で選べる。BARRA-C2 のときは 2014 年以前の日射の土台も BARRA-C2 (衛星で補正)
   突風は BARRA-C2 が強めに出るので、横転の判定用に ERA5 との比 gustCal をヘッダーに持つ (js/trend-worker.js が掛ける)
 期間: 各年 8/22 0 時から 264 時間 (ACST, 毎正時。値はその前の 1 時間の平均 = Open-Meteo の約束)。weather-hist.js と同じ
 位置: js/data/route-geo.js (公式 km)
 あわせて js/data/weather-2025.js (ゲームの本戦の天気) も同じ細かさで書き直す (日射 5 km・衛星、気温・風 25 km)
 出典: Open-Meteo (CC BY 4.0) — ERA5 (Copernicus Climate Change Service)、衛星日射 (JMA Himawari, JAXA P-Tree)
 使い方: python3 tools/fetch_barra2.py && python3 tools/fetch_hist_weather_fine.py [--rad-km 5] [--wx barra2|era5]   (取得は tools/real-cache/wx-fine/ に保存。途中で止めても続きから)
  Open-Meteo の無料の上限 (1 日 1 万回相当) に当たると、待ってから続ける

 形式 (little endian): "WXF1" + uint32 ヘッダー長 + ヘッダー (JSON: hours, years, locR, locW, vars{名前: {grid, type, scale}}) + 年ごと・項目ごとに [地点][時間] の値
"""
import hashlib, json, os, sys, time, struct, subprocess, urllib.request, urllib.parse
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", "real-cache", "wx-fine"); os.makedirs(CACHE, exist_ok=True)
UA = {"User-Agent": "solar-data-tool/1.0"}
A = {"rad-km": 5.0, "wx-km": 25.0}; it = iter(sys.argv[1:])
for x in it:
    if x in ("-h", "--help"): print(__doc__); sys.exit(0)
    if x == "--wx": A["wx"] = next(it)
    elif x.startswith("--"): A[x[2:]] = float(next(it))
YEARS = list(range(2005, 2026)); SAT0 = 2015; H = 264
BAR = os.path.join(ROOT, "tools", "real-cache", "barra2")
if "wx" not in A: A["wx"] = "barra2" if all(os.path.exists(os.path.join(BAR, f"{v}_{y}.npz")) for y in YEARS for v in ("tas", "uas", "vas", "wsgsmax", "clt", "rsdsdir", "rsdsdif")) else "era5"
USE_B = A["wx"] == "barra2"

geo = json.loads(subprocess.run(["node", "-e", 'const fs=require("fs"),vm=require("vm"),b={};vm.runInNewContext(fs.readFileSync("js/data/route-geo.js","utf8").replace("const ROUTE_GEO","this.ROUTE_GEO"),b);'
                                 'const G=b.ROUTE_GEO,u=(d)=>{let v=0;return d.map(x=>(v+=x)/1e5);};process.stdout.write(JSON.stringify({step:G.stepPos,lat:u(G.lat),lon:u(G.lon)}))'],
                                cwd=ROOT, check=True, capture_output=True, text=True).stdout)
gla, glo = np.array(geo["lat"]), np.array(geo["lon"]); gkm = np.arange(len(gla)) * geo["step"]
TOTAL = 3026.9
def grid(step):
    k = list(np.arange(0, TOTAL, step)) + [TOTAL]
    return [[round(float(x), 2), round(float(np.interp(x, gkm, gla)), 4), round(float(np.interp(x, gkm, glo)), 4)] for x in k]
if USE_B:   # BARRA-C2 (tools/fetch_barra2.py) と同じ地点
    G = json.load(open(os.path.join(BAR, "grids.json")))
    # 地点の位置はそのまま (BARRA-C2 を取った場所)。km だけ今のルートに投影し直す (km を作り直した後でも取り直し不要)
    def rekm(locs):
        out = []
        for km0, a, b in locs:
            d = (gla - a) ** 2 + ((glo - b) * np.cos(np.radians(a))) ** 2; i = int(np.argmin(d)); j = min(len(gla) - 1, i + 1) if i == 0 or d[min(len(gla) - 1, i + 1)] < d[i - 1] else i - 1
            p0, p1 = np.array([gla[i], glo[i]]), np.array([gla[j], glo[j]]); v = p1 - p0; t = float(np.clip(np.dot(np.array([a, b]) - p0, v) / max(np.dot(v, v), 1e-12), 0, 1))
            out.append([round(float(gkm[i] + (gkm[j] - gkm[i]) * t), 2), a, b])
        return out
    locR, locW = rekm(G["R"]), rekm(G["W"])
else: locR, locW = grid(A["rad-km"]), grid(A["wx-km"])
DNI_MAX = 1150   # 直達の上限 (晴れた日の直達は地上で 1100 W/m² 前後が限度。分け直し・補正で朝夕の小さい値が膨らむのを止める)
TAG = lambda locs: hashlib.sha1(json.dumps(locs).encode()).hexdigest()[:8]   # 地点の位置の印 (km を作り直したら別の取得に)
print(f"日射 {len(locR)} 地点・気象 {len(locW)} 地点 ({'BARRA-C2' if USE_B else 'ERA5'})", file=sys.stderr)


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
    """locs を chunk 地点ずつ。戻り値: {項目: ndarray [地点, 264]}。保存の名前に地点の位置の印"""
    out = {v: np.full((len(locs), H), np.nan) for v in hourly}; tg = TAG(locs)
    for c0 in range(0, len(locs), chunk):
        L = locs[c0:c0 + chunk]
        prm = {"latitude": ",".join(f"{l[1]:.4f}" for l in L), "longitude": ",".join(f"{l[2]:.4f}" for l in L), "start_date": f"{y}-08-22", "end_date": f"{y}-09-01",
               "hourly": ",".join(hourly), "timezone": "Australia/Darwin", "wind_speed_unit": "ms"}
        if extra: prm.update(extra)
        D = get(base + "?" + urllib.parse.urlencode(prm), os.path.join(CACHE, f"{tag}_{y}_{tg}_{c0:04d}.json"))
        D = D if isinstance(D, list) else [D]
        for j, d in enumerate(D):
            for v in hourly:
                a = np.array([np.nan if x is None else x for x in d["hourly"][v][:H]], float); out[v][c0 + j, :len(a)] = a
    return out


D2R = np.pi / 180
def sin_alt(locs, y):
    """各地点・各時の区間の中央 (h − 0.5, ACST) の太陽高度の sin"""
    from datetime import datetime, timedelta
    la = np.array([l[1] for l in locs])[:, None]; lo = np.array([l[2] for l in locs])[:, None]; out = np.zeros((len(locs), H))
    for k in range(H):
        t = datetime(y, 8, 22) + timedelta(hours=k - 0.5); doy = t.timetuple().tm_yday; h = t.hour + t.minute / 60
        B = 2 * np.pi * (doy - 81) / 364; eot = 9.87 * np.sin(2 * B) - 7.53 * np.cos(B) - 1.5 * np.sin(B); g = 2 * np.pi / 365 * (doy - 1)
        dl = 0.006918 - 0.399912 * np.cos(g) + 0.070257 * np.sin(g) - 0.006758 * np.cos(2 * g) + 0.000907 * np.sin(2 * g) - 0.002697 * np.cos(3 * g) + 0.00148 * np.sin(3 * g)
        out[:, k:k + 1] = np.sin(la * D2R) * np.sin(dl) + np.cos(la * D2R) * np.cos(dl) * np.cos(((h + (4 * (lo - 142.5) + eot) / 60) - 12) * 15 * D2R)
    return out


bar = lambda v, y: np.load(os.path.join(BAR, f"{v}_{y}.npz"))["v"].astype(np.float64)
WXV = ["direct_normal_irradiance", "diffuse_radiation", "temperature_2m", "wind_speed_10m", "wind_direction_10m", "wind_gusts_10m", "cloud_cover"]
era, sat, base = {}, {}, {}
for y in YEARS:
    if USE_B:   # 日射の土台: BARRA-C2 (水平面の直達 → 法線面、散乱)。気象: BARRA-C2
        sa = sin_alt(locR, y); dr, df = bar("rsdsdir", y), bar("rsdsdif", y)
        base[y] = {"direct_normal_irradiance": np.where(sa > 0.02, np.minimum(dr / np.maximum(sa, 0.05), DNI_MAX), 0.0), "diffuse_radiation": df}
        u, v = bar("uas", y), bar("vas", y)
        era[y] = {"temperature_2m": bar("tas", y) - 273.15, "wind_speed_10m": np.hypot(u, v), "wind_direction_10m": (np.degrees(np.arctan2(-u, -v)) + 360) % 360,
                  "wind_gusts_10m": bar("wsgsmax", y), "cloud_cover": bar("clt", y)}
    else:
        era[y] = fetch("https://archive-api.open-meteo.com/v1/archive", locW, y, WXV, "era5", {"models": "era5"}, chunk=40)
        base[y] = None
    print(f"{'BARRA-C2' if USE_B else 'ERA5'} {y} ok", file=sys.stderr)
for y in range(SAT0, YEARS[-1] + 1):
    sat[y] = fetch("https://satellite-api.open-meteo.com/v1/archive", locR, y, ["direct_normal_irradiance", "diffuse_radiation"], "hima", {"models": "jma_jaxa_himawari"})   # 必ず衛星を指定 (指定しないと数値モデルの値が返る)
    # 衛星の値は「その時刻あたり」の値 (気象局の 3 観測所の 1 時間値と比べ、晴れた日の山の中心が実測の 1 時間の中心と −0.06〜−0.16 h で合う)。
    # このファイルの約束 (前の 1 時間の平均) にそろえる: 前後 2 つの平均 (最初の時は 1 つ目のまま)
    for v in sat[y]: a = sat[y][v]; sat[y][v] = np.concatenate([a[:, :1], (a[:, 1:] + a[:, :-1]) / 2], 1)
    print(f"衛星 {y} ok (欠け {np.isnan(sat[y]['direct_normal_irradiance']).mean() * 100:.1f} %)", file=sys.stderr)

# 衛星の直達・散乱の分け方を直す: 衛星の全天日射 (= 直達 × sin 高度 + 散乱) はよく合うが、分け方がずれている
# (Alice Springs 空港の気象局の実測 2015〜2020 年 8〜9 月と比べて、直達 −11 %・散乱 +74 %)。
# 実測で学ばせた散乱の割合の式 kd = 1 / (1 + exp(a + b·kt + c·cosZ)) (kt = 全天 ÷ 大気の外の水平面の日射) で分け直す。
# 全天の水準は NASA POWER (CERES 衛星) に合わせる: 衛星 (Himawari) は晴れ・曇りの出方はよく合うが、水準が場所でずれる
# (実測との差: Alice Springs +2 %、Darwin +8 %)。POWER は両方で ±1 % 以内 (どちらの実測にも合わせ込んでいない独立のデータ)。
# POWER の 100 km ごとの地点で「POWER ÷ 衛星」(2015〜2025 年の大会期間 8〜17 時) を出し、km で補間 (±50 km でならす) して衛星に掛ける
# 散乱の割合の式 (BRL の形): kd = 1 / (1 + exp(c0 + c1·kt + c2·cosZ + c3·Kt日 + c4·ψ))
#  kt = その時の晴れ具合 (全天 ÷ 大気の外の水平面の日射)、Kt日 = その日の晴れ具合、ψ = 前後の時の晴れ具合の平均 (雲が切れているか、ずっと曇りか)
# 1 つの式では気候の違い (乾季の Darwin の煙など) を表せないので、気象局の観測所ごとに学ばせ、ルートの km で間をつなぐ。
# 観測所ごとに前半の年で学ばせて後半の年で確かめると: Darwin 散乱 +2 %・直達 +1 %、Alice 散乱 −10 %・直達 +4 %、Adelaide 散乱 +3 %・直達 +0 %
# 衛星の全天を入力にしても (tools/fit_kd_sat.py、2018〜2020 年 8〜9 月): Darwin 直達 +0.3 %、Alice +2.2 %、Adelaide +3.6 %。衛星の値で学ばせ直した式は平均がずれるので使わない
KD_ST = [(0.0, "Darwin 空港 014015", (-4.8835, 5.9493, -0.2866, 2.4663, 0.8707)),
         (1503.0, "Alice Springs 空港 015590", (-5.5296, 7.9803, -0.9205, 0.6726, 1.8613)),
         (3025.0, "Adelaide 空港 023034", (-5.6183, 8.0989, -1.2188, 1.4059, 1.0498))]
def resplit(dni, dhi, locs, y):
    sa = sin_alt(locs, y); g = dni * np.clip(sa, 0, None) + dhi
    doy = np.array([(datetime(y, 8, 22) + timedelta(hours=k - 0.5)).timetuple().tm_yday for k in range(H)])[None, :]
    ex = 1361 * (1 + 0.033 * np.cos(2 * np.pi * doy / 365)) * np.clip(sa, 0, None); kt = np.where(ex > 30, g / np.maximum(ex, 1e-6), 0)
    day = np.arange(H) // 24; Kd = np.zeros_like(g)
    for dd in range(H // 24):
        m = day == dd; Kd[:, m] = (g[:, m].sum(1) / np.maximum(ex[:, m].sum(1), 1e-6))[:, None]
    kp = np.pad(kt, ((0, 0), (1, 1)), mode="edge"); ep = np.pad(ex, ((0, 0), (1, 1)), mode="edge") > 30
    psi = np.where(ep[:, :-2] & ep[:, 2:], (kp[:, :-2] + kp[:, 2:]) / 2, np.where(ep[:, :-2], kp[:, :-2], np.where(ep[:, 2:], kp[:, 2:], kt)))
    km = np.array([l[0] for l in locs]); K0 = np.array([s_[0] for s_ in KD_ST])
    kds = [1 / (1 + np.exp(c[0] + c[1] * kt + c[2] * sa + c[3] * Kd + c[4] * psi)) for _, _, c in KD_ST]
    kd = np.zeros_like(g)
    for i in range(len(km)):   # 観測所の間は km で直線につなぐ
        j = int(np.clip(np.searchsorted(K0, km[i]) - 1, 0, len(K0) - 2)); t = float(np.clip((km[i] - K0[j]) / (K0[j + 1] - K0[j]), 0, 1))
        kd[i] = kds[j][i] * (1 - t) + kds[j + 1][i] * t
    ok = (sa > 0.1) & (g > 20)
    return np.where(ok, np.minimum((g - kd * g) / np.maximum(sa, 0.1), DNI_MAX), dni), np.where(ok, kd * g, dhi)
from datetime import datetime, timedelta
# ---- 全天の水準: NASA POWER ÷ 衛星 ----
PW = os.path.join(ROOT, "tools", "real-cache", "wx-check")   # analysis/check_weather.py が取った POWER (100 km ごと、UTC の 1 時間)
WHL = json.loads(subprocess.run(["node", "-e", 'const fs=require("fs"),vm=require("vm"),b={};vm.runInNewContext(fs.readFileSync("js/data/weather-hist.js","utf8").replace("var WEATHER_HIST","this.W"),b);process.stdout.write(JSON.stringify(b.W.loc))'], cwd=ROOT, check=True, capture_output=True, text=True).stdout)
def power_hourly(i, y):
    p = os.path.join(PW, f"power_{i:02d}_{y}.json")
    if not os.path.exists(p): return None
    P = json.load(open(p))["properties"]["parameter"]["ALLSKY_SFC_SW_DWN"]; out = np.full(H, np.nan)
    for k in range(H):   # 区間 (k−1, k] (ACST) = UTC の (k−10.5, k−9.5] → UTC の正時の区間 2 つの半分ずつ
        e = datetime(y, 8, 22) + timedelta(hours=k - 9.5); a = P.get((e - timedelta(hours=1.5)).strftime("%Y%m%d%H"), -999); b = P.get((e - timedelta(hours=0.5)).strftime("%Y%m%d%H"), -999)
        if a > -900 and b > -900: out[k] = (a + b) / 2
    return out
LR = np.array([[l[1], l[2]] for l in locR]); rk, rv = [], []
for i, (pkm, pla, plo) in enumerate(WHL):
    j = int(np.argmin((LR[:, 0] - pla) ** 2 + ((LR[:, 1] - plo) * np.cos(np.radians(pla))) ** 2)); num = den = 0.0
    for y in sat:
        pw = power_hourly(i, y)
        if pw is None: continue
        sa = sin_alt([locR[j]], y)[0]; g = sat[y]["direct_normal_irradiance"][j] * np.clip(sa, 0, None) + sat[y]["diffuse_radiation"][j]; m = np.isfinite(pw) & np.isfinite(g) & ((np.arange(H) % 24 >= 9) & (np.arange(H) % 24 <= 17))
        num += pw[m].sum(); den += g[m].sum()
    if den > 0: rk.append(locR[j][0]); rv.append(num / den)
if rk:
    o = np.argsort(rk); rk, rv = np.array(rk)[o], np.array(rv)[o]; RLEV = np.interp(kmR0 := np.array([l[0] for l in locR]), rk, rv)
    w = max(1, int(round(50 / A["rad-km"]))); pad = np.pad(RLEV, w, mode="edge"); RLEV = np.convolve(pad, np.ones(2 * w + 1) / (2 * w + 1), mode="valid")
    print(f"全天の水準 (POWER ÷ 衛星): {RLEV.min():.3f}〜{RLEV.max():.3f} (平均 {RLEV.mean():.3f})", file=sys.stderr)
else: RLEV = np.ones(len(locR)); print("  注意: POWER が無いので水準は直さない (python3 analysis/check_weather.py で取れる)", file=sys.stderr)
for y in sat:
    sat[y]["direct_normal_irradiance"] = sat[y]["direct_normal_irradiance"] * RLEV[:, None]; sat[y]["diffuse_radiation"] = sat[y]["diffuse_radiation"] * RLEV[:, None]
for y in sat:
    d0, f0 = sat[y]["direct_normal_irradiance"], sat[y]["diffuse_radiation"]; m = np.isfinite(d0) & np.isfinite(f0)
    d1, f1 = resplit(np.nan_to_num(d0), np.nan_to_num(f0), locR, y)
    sat[y]["direct_normal_irradiance"] = np.where(m, d1, np.nan); sat[y]["diffuse_radiation"] = np.where(m, f1, np.nan)
print("衛星の直達・散乱を、実測で学ばせた分け方で分け直した", file=sys.stderr)

kmR = np.array([l[0] for l in locR]); kmW = np.array([l[0] for l in locW])
def to_r(a):   # 気象の地点 → 日射の地点 (km で直線補間)
    return np.stack([np.interp(kmR, kmW, a[:, t]) for t in range(H)], 1)
def rad_base(y, v): return base[y][v] if USE_B else to_r(era[y][v])
# 補正の倍率: 地点 × 時刻 (時) ごと、2015〜2025 年の衛星の平均 ÷ 土台 (BARRA-C2 / ERA5) の平均 (両方そろっている時間だけ)
hod = np.arange(H) % 24; K = {}
for v in ["direct_normal_irradiance", "diffuse_radiation"]:
    num = np.zeros((len(locR), 24)); den = np.zeros((len(locR), 24)); cs = []
    for y in sat:
        e = rad_base(y, v); s = sat[y][v]; m = np.isfinite(e) & np.isfinite(s)
        for h in range(24):
            mm = m[:, hod == h]; num[:, h] += np.where(mm, s[:, hod == h], 0).sum(1); den[:, h] += np.where(mm, e[:, hod == h], 0).sum(1)
        cs.append(np.corrcoef(e[m & (s > 20)], s[m & (s > 20)])[0, 1])
    k = np.where(den > 50 * len(sat), num / np.maximum(den, 1e-9), 1.0)
    # 地点の間で少しならす (1 地点の雲の偏りに引っ張られないように、±15 km)
    w = max(1, int(round(15 / A["rad-km"]))); kp = np.pad(k, ((w, w), (0, 0)), mode="edge"); k = np.mean([kp[i:i + len(locR)] for i in range(2 * w + 1)], 0)
    K[v] = np.clip(k, 0.5, 2.0)
    print(f"補正の倍率 {v}: 日中の平均 {K[v][:, 8:17].mean():.3f} (地点の範囲 {K[v][:, 8:17].mean(1).min():.3f}〜{K[v][:, 8:17].mean(1).max():.3f})・衛星との 1 時間値の相関 {np.mean(cs):.3f}", file=sys.stderr)

# 突風の物差し: 横転の判定 (js/trend-worker.js の ROLL_HIST) は ERA5 の突風で決めた (2025 年 Day3 の実車は危険度 1.36 で横転していない)。
# BARRA-C2 の突風は強めに出るので、2025 年 Day3 (8/26 8〜17 時・km 988〜1496) の ERA5 との比を gustCal として持ち、計算では突風 × gustCal にする
gustCal = 1.0
if USE_B:
    try:
        old = open(os.path.join(ROOT, "js", "data", "weather-hist-fine.bin"), "rb").read(); hl = struct.unpack("<I", old[4:8])[0]; oh = json.loads(old[8:8 + hl])
        if oh.get("src", {}).get("wx") == "ERA5":
            off = 8 + hl; Ho = oh["hours"]; nRo, nWo = len(oh["locR"]), len(oh["locW"])
            for yy in oh["years"]:
                for kk, dd in oh["vars"].items():
                    n = (nRo if dd["grid"] == "R" else nWo) * Ho
                    if yy == 2025 and kk == "wg": ew = np.frombuffer(old, dtype="<u2", count=n, offset=off).astype(float).reshape(nWo, Ho) / dd["scale"]
                    off += n * 2
            hs = slice(4 * 24 + 8, 4 * 24 + 17); ko = np.array([l[0] for l in oh["locW"]])
            e = ew[(ko >= 988) & (ko <= 1496), hs]; bwg = era[2025]["wind_gusts_10m"][(kmW >= 988) & (kmW <= 1496), hs]
            gustCal = float(np.percentile(e, 90) / np.percentile(bwg, 90)); print(f"突風の物差し (ERA5 / BARRA-C2、2025 年 Day3 の 90 % 点): {gustCal:.3f}", file=sys.stderr)
        else: print("  注意: 元の ERA5 の突風が無いので gustCal は前の値を使う", file=sys.stderr); gustCal = float(oh.get("gustCal", 1.0))
    except FileNotFoundError: pass

VARS = {"dni": ("R", "u16", 1), "dhi": ("R", "u16", 1), "t": ("W", "i16", 10), "ws": ("W", "u16", 10), "wd": ("W", "u16", 1), "wg": ("W", "u16", 10), "cc": ("W", "u16", 1)}
SRC = {"t": "temperature_2m", "ws": "wind_speed_10m", "wd": "wind_direction_10m", "wg": "wind_gusts_10m", "cc": "cloud_cover"}
blobs = []
for y in YEARS:
    for k, (g, ty, sc) in VARS.items():
        if g == "R":
            v = "direct_normal_irradiance" if k == "dni" else "diffuse_radiation"
            e = rad_base(y, v) * K[v][:, hod]
            if k == "dni": e = np.minimum(e, DNI_MAX)
            a = e if y not in sat else np.where(np.isfinite(sat[y][v]), sat[y][v], e)
        else: a = era[y][SRC[k]]
        a = np.nan_to_num(a, nan=0.0) * sc
        if ty == "u16": a = np.clip(np.rint(a), 0, 65535).astype("<u2")
        else: a = np.clip(np.rint(a), -32768, 32767).astype("<i2")
        blobs.append(a.tobytes())
WX = "BARRA-C2 (BoM, 約 4.4 km)" if USE_B else "ERA5"
head = {"hours": H, "start": "08-22T00:00", "years": YEARS, "locR": locR, "locW": locW, "vars": {k: {"grid": g, "type": t, "scale": s} for k, (g, t, s) in VARS.items()}, "gustCal": round(gustCal, 4),
        "src": {"rad": f"衛星 Himawari {SAT0}〜{YEARS[-1]} (水準は NASA POWER に合わせ、直達・散乱の分け方は気象局 Darwin・Alice Springs・Adelaide の実測で観測所ごとに学ばせた式を km でつないだもの)、{WX} (衛星で補正) {YEARS[0]}〜{SAT0 - 1}", "wx": "BARRA-C2" if USE_B else "ERA5"},
        "license": ("BARRA2 (Bureau of Meteorology, CC BY 4.0)、" if USE_B else "") + "Open-Meteo (CC BY 4.0): " + ("" if USE_B else "ERA5 (Copernicus C3S), ") + "satellite radiation (JMA Himawari / JAXA)"}
hb = json.dumps(head, ensure_ascii=False, separators=(",", ":")).encode()
hb += b" " * ((-len(hb)) % 4)
out = os.path.join(ROOT, "js", "data", "weather-hist-fine.bin")
with open(out, "wb") as f:
    f.write(b"WXF1" + struct.pack("<I", len(hb)) + hb)
    for b in blobs: f.write(b)
print(f"書き出し: {os.path.relpath(out, ROOT)} {os.path.getsize(out) / 1048576:.1f} MB")

# ---- 2025 年大会 (ゲームの本戦の実際の天気): js/data/weather-2025.js を同じ細かさで ----
g25 = fetch("https://satellite-api.open-meteo.com/v1/archive", locR, 2025, ["shortwave_radiation"], "himag", {"models": "jma_jaxa_himawari"})["shortwave_radiation"]
def rows(a, nd=0): return "[" + ",".join("[" + ",".join("null" if not np.isfinite(x) else (str(int(round(x))) if nd == 0 else f"{x:.{nd}f}".rstrip("0").rstrip(".")) for x in r) + "]" for r in a) + "]"
e25 = era[2025]; fill = lambda s, e: np.where(np.isfinite(s), s, e)
dni25 = fill(sat[2025]["direct_normal_irradiance"], np.minimum(rad_base(2025, "direct_normal_irradiance") * K["direct_normal_irradiance"][:, hod], DNI_MAX))
dhi25 = fill(sat[2025]["diffuse_radiation"], rad_base(2025, "diffuse_radiation") * K["diffuse_radiation"][:, hod])
ghi25 = np.where(np.isfinite(g25), g25 * RLEV[:, None], np.nan)   # 全天も POWER の水準に
out25 = os.path.join(ROOT, "js", "data", "weather-2025.js")
with open(out25, "w", encoding="utf-8") as f:
    f.write('"use strict";\n/* 2025 年大会期間の実際の天気 (tools/fetch_hist_weather_fine.py が作成)\n'
            f' 日射 (ghi=全天, dni=直達 (法線面), dhi=散乱 [W/m²]): 衛星 Himawari (JMA/JAXA, Open-Meteo Satellite Radiation API)、ルート上 {A["rad-km"]:g} km ごと (loc)\n'
            f' t=気温 [°C], ws=風速 10 m [m/s], wd=風向 [°, 吹いてくる方位], cc=雲量 [%]: {WX}、ルート上 {locW[1][0] - locW[0][0]:g} km ごと (locW)\n'
            ' 時刻はオーストラリア中部標準時 (ACST, UTC+9:30) の毎正時 (その前の 1 時間の平均)。' + ("BARRA2 CC BY 4.0、" if USE_B else "") + 'Open-Meteo CC BY 4.0 */\n')
    f.write(f'const WEATHER_2025={{start:"2025-08-22T00:00",hours:{H},loc:{json.dumps(locR)},locW:{json.dumps(locW)},\n')
    f.write(f' ghi:{rows(ghi25)},\n dni:{rows(dni25)},\n dhi:{rows(dhi25)},\n')
    f.write(f' t:{rows(e25["temperature_2m"], 1)},\n ws:{rows(e25["wind_speed_10m"], 1)},\n wd:{rows(e25["wind_direction_10m"])},\n cc:{rows(e25["cloud_cover"])}}};\n')
print(f"書き出し: {os.path.relpath(out25, ROOT)} {os.path.getsize(out25) / 1048576:.1f} MB")
