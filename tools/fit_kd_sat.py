#!/usr/bin/env python3
"""散乱の割合の式 (tools/fetch_hist_weather_fine.py の KD_ST) を、衛星の値を入力にして観測所ごとに学ばせる

 天気ファイルでは、衛星 (Himawari) の全天日射を式に入れて直達・散乱に分ける。実測の全天で学ばせた式を衛星に使うと、
 衛星の晴れ具合の出方 (少し曇り寄り・時間のぶれ) の分だけずれる (Alice Springs で直達 −6.5 %・散乱 +24 %)。
 そこで入力は「衛星の全天 (NASA POWER の水準に合わせたもの)」、答えは「気象局の実測の散乱の割合」で学ばせる。

 使い方: python3 tools/fit_kd_sat.py   (気象局の 1 時間値 private/irradiance/*.csv が要る。衛星・POWER は tools/real-cache/wx-check/kdsat/ に保存)
 前半の年 (2015〜2017) で学ばせて後半 (2018〜2020) で確かめた結果と、全年で学ばせた係数を出す → KD_ST に貼る
 期間: 8/1〜9/30 (大会の前後も入れて数を増やす)
"""
import csv, json, math, os, sys, time, urllib.parse, urllib.request, datetime as dt
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
C = os.path.join(ROOT, "tools", "real-cache", "wx-check", "kdsat"); os.makedirs(C, exist_ok=True)
if "-h" in sys.argv or "--help" in sys.argv: print(__doc__); sys.exit(0)
# 観測所: 番号 → (緯度, 経度, ルートの km, 名前, CSV)
ST = {"014015": (-12.4239, 130.8925, 0.0, "Darwin 空港"), "015590": (-23.7951, 133.8890, 1503.0, "Alice Springs 空港"), "023034": (-34.9524, 138.5196, 3025.0, "Adelaide 空港")}
YEARS = range(2015, 2021); D2R = math.pi / 180


def get(url, path):
    if os.path.exists(path): return json.load(open(path))
    for k in range(8):
        try:
            d = json.load(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "kd-fit/1.0"}), timeout=300))
            json.dump(d, open(path, "w")); time.sleep(1); return d
        except Exception as e: print(f"  再試行 {k}: {e}", file=sys.stderr); time.sleep(10 * (k + 1))
    raise SystemExit("取得できません: " + url)


def to_prev_hour(S):
    """衛星の値は「その時刻あたり」の値 (晴れた日の山の中心が実測の 1 時間の中心と −0.1 h で合う)。前の 1 時間の平均にそろえる: 前後 2 つの平均"""
    o = dict(S)
    for v in ("direct_normal_irradiance", "diffuse_radiation"):
        a = S[v]; o[v] = [None if (k == 0 or a[k] is None or a[k - 1] is None) else (a[k] + a[k - 1]) / 2 for k in range(len(a))]
    return o


def sun(la, lo, t):   # t: 区間の中央 (ACST)
    doy = t.timetuple().tm_yday; h = t.hour + t.minute / 60
    B = 2 * math.pi * (doy - 81) / 364; eot = 9.87 * math.sin(2 * B) - 7.53 * math.cos(B) - 1.5 * math.sin(B); g = 2 * math.pi / 365 * (doy - 1)
    dl = 0.006918 - 0.399912 * math.cos(g) + 0.070257 * math.sin(g) - 0.006758 * math.cos(2 * g) + 0.000907 * math.sin(2 * g) - 0.002697 * math.cos(3 * g) + 0.00148 * math.sin(3 * g)
    sa = math.sin(la * D2R) * math.sin(dl) + math.cos(la * D2R) * math.cos(dl) * math.cos(((h + (4 * (lo - 142.5) + eot) / 60) - 12) * 15 * D2R)
    return sa, 1361 * (1 + 0.033 * math.cos(2 * math.pi * doy / 365)) * max(sa, 0)


def load(stn):
    la, lo, km, nm = ST[stn]; f = os.path.join(ROOT, "private", "irradiance", "6017a04d-hourly_all.csv" if stn == "015590" else f"bom_{stn}_hourly_all.csv")
    M = {}
    for r in csv.DictReader(open(f, encoding="utf-8-sig")):
        try:
            if int(float(r["n_minutes"] or 0)) < 50: continue
            M[dt.datetime.fromisoformat(r["ts_local"]) + dt.timedelta(hours=1)] = (float(r["ghi_mean"]), float(r["dni_mean"]), float(r["dif_mean"]))
        except (ValueError, KeyError): pass
    rows = []
    for y in YEARS:
        q = {"latitude": la, "longitude": lo, "start_date": f"{y}-08-01", "end_date": f"{y}-09-30", "timezone": "Australia/Darwin",
             "hourly": "direct_normal_irradiance,diffuse_radiation", "models": "jma_jaxa_himawari"}
        S = get("https://satellite-api.open-meteo.com/v1/archive?" + urllib.parse.urlencode(q), os.path.join(C, f"sat_{stn}_{y}.json"))["hourly"]
        P = get(f"https://power.larc.nasa.gov/api/temporal/hourly/point?parameters=ALLSKY_SFC_SW_DWN&community=RE&longitude={lo}&latitude={la}&start={y}0801&end={y}0930&format=JSON&time-standard=UTC",
                os.path.join(C, f"power_{stn}_{y}.json"))["properties"]["parameter"]["ALLSKY_SFC_SW_DWN"]
        T = [dt.datetime.fromisoformat(t) for t in S["time"]]; n = len(T); S = to_prev_hour(S)
        sa = np.zeros(n); ex = np.zeros(n); g = np.full(n, np.nan); pw = np.full(n, np.nan)
        for k, t in enumerate(T):
            sa[k], ex[k] = sun(la, lo, t - dt.timedelta(minutes=30)); dn, df = S["direct_normal_irradiance"][k], S["diffuse_radiation"][k]
            if dn is not None and df is not None: g[k] = dn * max(sa[k], 0) + df
            e = t - dt.timedelta(hours=9.5); a = P.get((e - dt.timedelta(hours=1.5)).strftime("%Y%m%d%H"), -999); b = P.get((e - dt.timedelta(hours=0.5)).strftime("%Y%m%d%H"), -999)
            if a > -900 and b > -900: pw[k] = (a + b) / 2
        rows.append((y, T, sa, ex, g, pw))
    # 全天の水準: POWER ÷ 衛星 (8〜17 時、全年) — 天気ファイルと同じやり方
    num = den = 0.0
    for y, T, sa, ex, g, pw in rows:
        m = np.isfinite(g) & np.isfinite(pw) & np.array([9 <= t.hour <= 17 for t in T]); num += pw[m].sum(); den += g[m].sum()
    lev = num / den; out = []
    for y, T, sa, ex, g, pw in rows:
        g = g * lev; kt = np.where(ex > 30, g / np.maximum(ex, 1e-6), 0); day = np.array([(t - dt.timedelta(minutes=30)).date().toordinal() for t in T])
        Kd = np.zeros(len(T))
        for d in np.unique(day):
            m = (day == d) & np.isfinite(g); Kd[day == d] = np.nansum(g[m]) / max(ex[m].sum(), 1e-6)
        kp = np.pad(kt, 1, mode="edge"); ep = np.pad(ex, 1, mode="edge") > 30
        psi = np.where(ep[:-2] & ep[2:], (kp[:-2] + kp[2:]) / 2, np.where(ep[:-2], kp[:-2], np.where(ep[2:], kp[2:], kt)))
        for k, t in enumerate(T):
            m = M.get(t)
            if m is None or not np.isfinite(g[k]) or sa[k] <= 0.1 or g[k] <= 20 or m[0] <= 20 or m[2] > m[0] * 1.05: continue
            out.append((kt[k], sa[k], Kd[k], psi[k], g[k], m[0], m[1], m[2], y))
    return np.array(out), lev


F = lambda X: np.stack([np.ones(len(X)), X[:, 0], X[:, 1], X[:, 2], X[:, 3]], 1)
def fit(X):
    M_ = F(X); y = np.clip(X[:, 7] / X[:, 5], 0, 1); w = np.array([-4.0, 8, 0, 0, 0])
    for _ in range(20000):
        p = 1 / (1 + np.exp(M_ @ w)); w -= 8 * M_.T @ ((p - y) * (-p * (1 - p))) * 2 / len(y)
    return w
def ev(w, X):
    kd = 1 / (1 + np.exp(F(X) @ w)); df = kd * X[:, 4]; dn = np.minimum((X[:, 4] - df) / np.maximum(X[:, 1], 0.1), 1150)
    return dn.mean() / X[:, 6].mean() * 100 - 100, df.mean() / X[:, 7].mean() * 100 - 100, np.sqrt(((dn - X[:, 6]) ** 2).mean()), np.corrcoef(dn, X[:, 6])[0, 1]


OLD = {"014015": (-4.8835, 5.9493, -0.2866, 2.4663, 0.8707), "015590": (-5.5296, 7.9803, -0.9205, 0.6726, 1.8613), "023034": (-5.6183, 8.0989, -1.2188, 1.4059, 1.0498)}
res = {}
for stn, (la, lo, km, nm) in ST.items():
    X, lev = load(stn); tr, te = X[X[:, 8] <= 2017], X[X[:, 8] >= 2018]
    print(f"{nm}: {len(X)} 時間・水準 (POWER ÷ 衛星) {lev:.3f}")
    for lab, w in (("実測で学ばせた今の式", np.array(OLD[stn])), ("衛星で学ばせた式 (2015〜2017)", fit(tr))):
        a, b, r, c = ev(w, te); print(f"  {lab:28s} 2018〜2020: 直達 {a:+5.1f} %  散乱 {b:+5.1f} %  直達 RMSE {r:4.0f}  相関 {c:.3f}")
    res[stn] = [round(float(x), 4) for x in fit(X)]
print("全年で学ばせた係数 (KD_ST に):")
for stn, (la, lo, km, nm) in ST.items(): print(f"  ({km:.1f}, \"{nm} {stn}\", ({', '.join(str(x) for x in res[stn])})),")
