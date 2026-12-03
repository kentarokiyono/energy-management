#!/usr/bin/env python3
"""日射データ (js/data/weather-hist.js) の妥当性: 独立の推定値・別のモデルと突き合わせる

使い方: python3 analysis/check_weather.py [--years 2005-2025] [--meas 日射計.csv] [--out FILE]
 比べる相手 (取得したものは tools/real-cache/ に保存。2 回目からは通信しない)
  ・NASA POWER (CERES SYN1deg 衛星 + MERRA-2): ERA5 と独立の推定。全天・直達・散乱・晴天時の全天
  ・Open-Meteo の ERA5 (models=era5) と ECMWF IFS (models=ecmwf_ifs, 2017 年から): weather-hist.js がどのモデルの値かを確かめる
  ・--meas: チームの日射計の記録 (CSV: 時刻 (ACST, ISO 形式), km (ルート上の位置), ghi [W/m², 水平]) があれば、それとも比べる
 比べる量: 大会期間 (8/24〜8/30) の 8〜17 時 (ACST) の日ごとの日射量 [kWh/m²]。地点はルート上 100 km ごと (weather-hist.js と同じ)
 出すもの: 平均の差 (%)・日ごとの RMSE・相関、曇りの日の判定の一致、年ごと・地点ごとの差、weather-hist.js の各年がどのモデルか
          細かい天気 (js/data/weather-hist-fine.bin) があれば、それも POWER と比べる (衛星の年・補正した ERA5 の年に分けて)
 注意: NASA POWER も推定値 (地上の実測ではない)。地上の実測 (BoM の 1 分値、BSRN Alice Springs) は別に入手が要る
"""
import json, os, re, sys, time, subprocess, datetime as dt, urllib.request, urllib.parse, concurrent.futures as cf
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", "real-cache", "wx-check"); os.makedirs(CACHE, exist_ok=True)
UA = {"User-Agent": "solar-data-check/1.0"}


def args():
    a = {"years": "2005-2025", "out": os.path.join(ROOT, "analysis", "out", "check-weather.json")}; it = iter(sys.argv[1:])
    for x in it:
        if x in ("-h", "--help"): print(__doc__); sys.exit(0)
        if x.startswith("--"): a[x[2:]] = next(it)
    y = a["years"]; a["years"] = list(range(int(y[:4]), int(y[5:]) + 1)) if re.fullmatch(r"\d{4}-\d{4}", y) else [int(q) for q in y.split(",")]
    return a


def get(url, path):
    if os.path.exists(path): return
    for k in range(8):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r: b = r.read()
            json.loads(b); open(path, "wb").write(b); return
        except Exception as e:
            print(f"  再試行 {k}: {os.path.basename(path)} {e}", file=sys.stderr); time.sleep(min(60, 3 * 2 ** k))
    print("  取得できませんでした: " + url, file=sys.stderr)


def fetch(locs, years):
    jobs = []
    for i, l in enumerate(locs):
        for y in years:
            q = urllib.parse.urlencode({"parameters": "ALLSKY_SFC_SW_DWN,ALLSKY_SFC_SW_DNI,ALLSKY_SFC_SW_DIFF,CLRSKY_SFC_SW_DWN", "community": "RE", "longitude": f"{l[2]:.4f}", "latitude": f"{l[1]:.4f}",
                                        "start": f"{y}0821", "end": f"{y}0902", "format": "JSON", "time-standard": "UTC"})
            jobs.append(("https://power.larc.nasa.gov/api/temporal/hourly/point?" + q, f"{CACHE}/power_{i:02d}_{y}.json"))
    for y in years:
        for model in ["default", "era5", "ecmwf_ifs"]:
            if model == "ecmwf_ifs" and y < 2017: continue
            prm = {"latitude": ",".join(f"{l[1]:.4f}" for l in locs), "longitude": ",".join(f"{l[2]:.4f}" for l in locs), "start_date": f"{y}-08-21", "end_date": f"{y}-09-02",
                   "hourly": "shortwave_radiation,direct_normal_irradiance,diffuse_radiation", "timezone": "Australia/Darwin"}
            if model != "default": prm["models"] = model
            jobs.append(("https://archive-api.open-meteo.com/v1/archive?" + urllib.parse.urlencode(prm), f"{CACHE}/om_{model}_{y}.json"))
    todo = [j for j in jobs if not os.path.exists(j[1])]
    if todo: print(f"取得: {len(todo)} 件 (保存先 {os.path.relpath(CACHE, ROOT)})", file=sys.stderr)
    with cf.ThreadPoolExecutor(4) as ex:
        for f in cf.as_completed([ex.submit(get, u, p) for u, p in todo]): f.result()


def read_fine(path):
    """js/data/weather-hist-fine.bin (tools/fetch_hist_weather_fine.py) → {hours, locR, locW, years:{年:{項目: [地点][時間]}}}"""
    import struct
    b = open(path, "rb").read()
    if b[:4] != b"WXF1": raise SystemExit("細かい天気のファイルではありません: " + path)
    hl = struct.unpack("<I", b[4:8])[0]; head = json.loads(b[8:8 + hl]); H = head["hours"]; off = 8 + hl; years = {}
    for y in head["years"]:
        Y = {}
        for k, d in head["vars"].items():
            n = (len(head["locR"]) if d["grid"] == "R" else len(head["locW"])) * H
            a = np.frombuffer(b, dtype="<i2" if d["type"] == "i16" else "<u2", count=n, offset=off).astype(np.float32) / d.get("scale", 1); off += n * 2
            Y[k] = a.reshape(-1, H)
        years[y] = Y
    return {"hours": H, "locR": head["locR"], "locW": head["locW"], "years": years}


def main():
    a = args(); years = a["years"]
    WH = json.loads(subprocess.run(["node", "-e", 'const fs=require("fs"),vm=require("vm"),b={};vm.runInNewContext(fs.readFileSync("js/data/weather-hist.js","utf8").replace("var WEATHER_HIST","this.WEATHER_HIST"),b);process.stdout.write(JSON.stringify(b.WEATHER_HIST))'],
                                   cwd=ROOT, check=True, capture_output=True, text=True).stdout)
    locs = WH["loc"]; NL = len(locs); years = [y for y in years if str(y) in WH["years"]]
    fetch(locs, years)
    # 系列: (src, 地点, 年) → {ACST の 1 時間の区間の始まり: (ghi, dni, dhi[, 晴天 ghi])}
    S = {}
    for y in years:
        for m in ["default", "era5", "ecmwf_ifs"]:
            p = f"{CACHE}/om_{m}_{y}.json"
            if not os.path.exists(p): continue
            D = json.load(open(p)); D = D if isinstance(D, list) else [D]
            for li, d in enumerate(D):   # Open-Meteo: 時刻の値 = その前の 1 時間の平均
                H = d["hourly"]; S[(m, li, y)] = {dt.datetime.fromisoformat(t) - dt.timedelta(hours=1): (H["shortwave_radiation"][k], H["direct_normal_irradiance"][k], H["diffuse_radiation"][k]) for k, t in enumerate(H["time"])}
        for li in range(NL):
            p = f"{CACHE}/power_{li:02d}_{y}.json"
            if not os.path.exists(p): continue
            P = json.load(open(p))["properties"]["parameter"]; o = {}
            for k in P["ALLSKY_SFC_SW_DWN"]:   # POWER (UTC): 時刻 HH の値 = HH:00〜HH+1:00 の平均 → ACST では HH+9:30 から
                f = lambda q: None if P[q][k] < -900 else P[q][k]
                o[dt.datetime.strptime(k, "%Y%m%d%H") + dt.timedelta(hours=9.5)] = (f("ALLSKY_SFC_SW_DWN"), f("ALLSKY_SFC_SW_DNI"), f("ALLSKY_SFC_SW_DIFF"), f("CLRSKY_SFC_SW_DWN"))
            S[("power", li, y)] = o
    # weather-hist.js そのもの (直達・散乱)
    for y in years:
        A = WH["years"][str(y)]; t0 = dt.datetime(y, 8, 22)
        for li in range(NL): S[("hist", li, y)] = {t0 + dt.timedelta(hours=k - 1): (None, A["dni"][li][k], A["dhi"][li][k]) for k in range(WH["hours"])}

    def hour(o, T, half):
        if not half: return o.get(T)
        p, q = o.get(T - dt.timedelta(minutes=30)), o.get(T + dt.timedelta(minutes=30))   # 30 分ずれた区間しか無い: 隣の 2 つの平均
        if p is None or q is None: return None
        return tuple(None if (p[i] is None or q[i] is None) else (p[i] + q[i]) / 2 for i in range(len(p)))

    def daily(src, li, y):
        o = S.get((src, li, y)); half = src == "power"
        if not o: return {}
        out = {}
        for day in range(24, 31):
            v = [hour(o, dt.datetime(y, 8, day, h), half) for h in range(8, 17)]
            if any(x is None for x in v): continue
            out[day] = tuple(np.nan if any(x[i] is None for x in v) else sum(x[i] for x in v) / 1000 for i in range(len(v[0])))
        return out

    def pairs(a_, b_, yrs):
        X, Y, K = [], [], []
        for y in yrs:
            for li in range(NL):
                da, db = daily(a_, li, y), daily(b_, li, y)
                for d in da:
                    if d in db: X.append(da[d][:3]); Y.append(db[d][:3]); K.append((y, li, d))
        return np.array(X, float).reshape(-1, 3), np.array(Y, float).reshape(-1, 3), K

    def st(x, y):
        m = np.isfinite(x) & np.isfinite(y); x, y = x[m], y[m]
        if len(x) < 3: return None
        return {"n": int(len(x)), "a": float(x.mean()), "b": float(y.mean()), "bias%": float((x.mean() / y.mean() - 1) * 100), "rmse%": float(np.sqrt(((x - y) ** 2).mean()) / y.mean() * 100), "r": float(np.corrcoef(x, y)[0, 1])}

    fmt = lambda s: "―" if s is None else f"{s['a']:.2f} / {s['b']:.2f} kWh/m²  差 {s['bias%']:+.1f} %  日ごとの RMSE {s['rmse%']:.1f} %  相関 {s['r']:.3f}  (n={s['n']})"
    R = {"years": years}

    # 1. weather-hist.js の各年はどのモデルか (直達の 1 時間値が一致するか)
    src = {}
    for y in years:
        best = None
        for m in ["era5", "ecmwf_ifs", "default"]:
            d = [abs(S[("hist", li, y)][T][1] - v[1]) for li in range(NL) if (m, li, y) in S for T, v in S[(m, li, y)].items() if T in S[("hist", li, y)] and v[1] is not None and S[("hist", li, y)][T][1] is not None]
            if d and (best is None or (best[1] >= 1 and np.mean(d) < best[1])): best = (m, float(np.mean(d)))   # 一致 (1 W/m² 未満) なら先に見たモデル (era5 → ecmwf_ifs → 既定)
        src[y] = best
    R["histModel"] = {y: s[0] if s else None for y, s in src.items()}
    groups = {}
    for y, s in src.items(): groups.setdefault(s[0] if s and s[1] < 1 else "不明", []).append(y)
    print("1) weather-hist.js の元のモデル (直達の 1 時間値が一致): " + "  ".join(f"{m}: {min(v)}〜{max(v)} ({len(v)} 年)" for m, v in groups.items()))
    if len(groups) > 1: print("   → 年によってモデルが違う。年どうしの比較にモデルの差が混ざる")
    if "ecmwf_ifs" in groups:
        X, Y, _ = pairs("ecmwf_ifs", "era5", groups["ecmwf_ifs"])
        if len(X): print("   IFS / ERA5 (同じ年):  全天 " + fmt(st(X[:, 0], Y[:, 0])) + "\n                         直達 " + fmt(st(X[:, 1], Y[:, 1])))

    # 2. ゲームが使う値 (既定) と NASA POWER
    X, Y, K = pairs("default", "power", years)
    R["vsPower"] = {k: st(X[:, i], Y[:, i]) for i, k in enumerate(["ghi", "dni", "dhi"])}
    print("2) ゲームの値 / NASA POWER (衛星), 大会期間 8〜17 時の日ごとの合計:\n   全天 " + fmt(R["vsPower"]["ghi"]) + "\n   直達 " + fmt(R["vsPower"]["dni"]) + "\n   散乱 " + fmt(R["vsPower"]["dhi"]))
    Xe, Ye, _ = pairs("era5", "power", years)
    if len(Xe): R["era5VsPower"] = st(Xe[:, 0], Ye[:, 0]); print("   (ERA5 にそろえた場合の全天 " + fmt(R["era5VsPower"]) + ")")

    # 3. 曇りの日の一致 (晴天の 70 % 未満)
    cs = {}
    for y in years:
        for li in range(NL):
            o = S.get(("power", li, y)) or {}
            for day in range(24, 31):
                v = [hour(o, dt.datetime(y, 8, day, h), True) for h in range(8, 17)]
                if all(q and q[3] is not None for q in v): cs[(y, li, day)] = sum(q[3] for q in v) / 1000
    ix = [i for i, k in enumerate(K) if k in cs]
    if ix:
        c = np.array([cs[K[i]] for i in ix]); ce = X[ix, 0] / c < 0.7; cp = Y[ix, 0] / c < 0.7
        R["cloudy"] = {"game": float(ce.mean()), "power": float(cp.mean()), "both": float((ce & cp).mean()), "gameOnly": float((ce & ~cp).mean()), "powerOnly": float((~ce & cp).mean())}
        print(f"3) 曇りの日 (晴天の 70 % 未満): ゲーム {ce.mean() * 100:.1f} %・POWER {cp.mean() * 100:.1f} %・両方 {(ce & cp).mean() * 100:.1f} %・片方だけ {((ce ^ cp)).mean() * 100:.1f} %")

    # 4. 年ごと・地点ごと
    print("4) 年ごとのルート平均 (ゲーム / POWER):")
    R["byYear"] = {}
    for y in years:
        m = [i for i, k in enumerate(K) if k[0] == y]
        if m: g, p = X[m, 0].mean(), Y[m, 0].mean(); R["byYear"][y] = float((g / p - 1) * 100); print(f"   {y}: {g:.2f} / {p:.2f}  {(g / p - 1) * 100:+.1f} %  ({R['histModel'].get(y)})")
    print("5) 地点ごと (ゲーム / POWER の差・相関):")
    R["byKm"] = {}
    for li in range(NL):
        m = [i for i, k in enumerate(K) if k[1] == li]
        if len(m) > 3: b = (X[m, 0].mean() / Y[m, 0].mean() - 1) * 100; r = np.corrcoef(X[m, 0], Y[m, 0])[0, 1]; R["byKm"][locs[li][0]] = [float(b), float(r)]
        if len(m) > 3 and li % 3 == 0: print(f"   {locs[li][0]:6.0f} km: {b:+5.1f} %  r={r:.2f}")

    # 6. チームの日射計 (--meas、無ければ取り込んだ記録 private/irradiance/*.csv)
    if not a.get("meas"):
        pd = os.path.join(ROOT, "private", "irradiance"); fs_ = sorted(f for f in os.listdir(pd) if f.lower().endswith(".csv") and "km" in open(os.path.join(pd, f), encoding="utf-8-sig").readline().split(",")) if os.path.isdir(pd) else []   # 気象局の 1 分値 (km の列が無い) は analysis/check_ground.py で
        if fs_: a["meas"] = os.path.join(pd, fs_[0]); print(f"日射計の記録: {os.path.relpath(a['meas'], ROOT)}" + (f" (ほか {len(fs_) - 1} 件は --meas で)" if len(fs_) > 1 else ""))
    if a.get("meas"):
        import csv
        rows = list(csv.DictReader(open(a["meas"], encoding="utf-8-sig"))); mx, my = [], []
        for r in rows:
            T = dt.datetime.fromisoformat(r.get("time") or r.get("時刻")); km = float(r.get("km")); g = float(r.get("ghi"))
            li = int(np.argmin([abs(l[0] - km) for l in locs])); o = S.get(("default", li, T.year))
            if not o: continue
            h0 = T.replace(minute=0, second=0, microsecond=0); v = o.get(h0)
            if v and v[0] is not None: mx.append(v[0]); my.append(g)
        if mx:
            mx, my = np.array(mx), np.array(my); R["vsMeas"] = st(mx, my)
            print(f"6) ゲームの値 / 日射計 (1 時間の区間に合わせた瞬時値の比較): 差 {R['vsMeas']['bias%']:+.1f} %・RMSE {R['vsMeas']['rmse%']:.1f} %・相関 {R['vsMeas']['r']:.3f} (n={R['vsMeas']['n']})")
            print("   注意: 日射計は 1 点・瞬時値、データは 100 km・1 時間の平均。雲の多い日は差が大きく出る。1 時間に平均してから比べるのが望ましい")
    # 7. 細かい天気 (js/data/weather-hist-fine.bin: 2015 年から衛星、それより前は衛星で補正した ERA5) と NASA POWER
    fb = os.path.join(ROOT, "js", "data", "weather-hist-fine.bin")
    if os.path.exists(fb):
        F = read_fine(fb); kR = np.array([l[0] for l in F["locR"]]); D2R = np.pi / 180
        for li in range(NL):
            ri = int(np.argmin(abs(kR - locs[li][0]))); la, lo = F["locR"][ri][1], F["locR"][ri][2]
            for y in years:
                if y not in F["years"]: continue
                dni, dhi = F["years"][y]["dni"][ri], F["years"][y]["dhi"][ri]; t0 = dt.datetime(y, 8, 22); o = {}
                for k in range(F["hours"]):
                    T = t0 + dt.timedelta(hours=k - 1); m = T + dt.timedelta(minutes=30); doy = m.timetuple().tm_yday; h = m.hour + m.minute / 60
                    B = 2 * np.pi * (doy - 81) / 364; eot = 9.87 * np.sin(2 * B) - 7.53 * np.cos(B) - 1.5 * np.sin(B); g = 2 * np.pi / 365 * (doy - 1)
                    dl = 0.006918 - 0.399912 * np.cos(g) + 0.070257 * np.sin(g) - 0.006758 * np.cos(2 * g) + 0.000907 * np.sin(2 * g) - 0.002697 * np.cos(3 * g) + 0.00148 * np.sin(3 * g)
                    sa = max(0.0, np.sin(la * D2R) * np.sin(dl) + np.cos(la * D2R) * np.cos(dl) * np.cos(((h + (4 * (lo - 142.5) + eot) / 60) - 12) * 15 * D2R))
                    o[T] = (float(dni[k]) * sa + float(dhi[k]), float(dni[k]), float(dhi[k]))
                S[("fine", li, y)] = o
        for name, yy in [("衛星 (2015〜)", [y for y in years if y >= 2015]), ("補正した ERA5 (〜2014)", [y for y in years if y < 2015])]:
            if not yy: continue
            Xf, Yf, _ = pairs("fine", "power", yy); Xg, Yg, _ = pairs("default", "power", yy)
            if not len(Xf): continue
            sf, sg = st(Xf[:, 0], Yf[:, 0]), st(Xg[:, 0], Yg[:, 0]); R.setdefault("fineVsPower", {})[name] = {"fine": sf, "game": sg, "dniFine": st(Xf[:, 1], Yf[:, 1]), "dniGame": st(Xg[:, 1], Yg[:, 1])}
            print(f"7) 細かい天気 / POWER, {name}:\n   全天 {fmt(sf)}\n   (今の 100 km の天気: {fmt(sg)})\n   直達 {fmt(R['fineVsPower'][name]['dniFine'])}\n   (今の 100 km の天気: {fmt(R['fineVsPower'][name]['dniGame'])})")
    os.makedirs(os.path.dirname(os.path.abspath(a["out"])), exist_ok=True); json.dump(R, open(a["out"], "w"), ensure_ascii=False, indent=1, default=str)
    print(f"書き出し: {a['out']}")


if __name__ == "__main__":
    main()
