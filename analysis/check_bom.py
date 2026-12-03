#!/usr/bin/env python3
"""天気データの日射 (js/data/weather-hist-fine.bin) を、気象局 (BoM) の地上の実測と比べる

使い方: python3 analysis/check_bom.py [--dir private/irradiance] [--out analysis/out/check-bom.json]
 実測: BoM の 1 分値を 1 時間に平均したもの (private/irradiance/bom_<観測所>_hourly_all.csv。個人・団体の利用に限るのでコミットしない)
   ルート上の観測所: Darwin 空港 014015 (km 0)・Alice Springs 空港 015590 (km 1503)・Adelaide 空港 023034 (km 3025)、2015〜2020 年の 8〜9 月
 比べる期間: 大会の天気の期間 (各年 8/22 0 時から 264 時間、ACST)
 出すもの
  1 時間ごと (太陽の高さ 10° 以上): 全天 (水平面)・直達 (法線面)・散乱の平均の差 (%)・RMSE・相関
  日ごと (8〜17 時の全天の日射量 kWh/m²): 平均の差・RMSE・相関、分布 (標準偏差・下位 10 %・晴天比 0.7 未満の日の割合) — 完走率の「天気の振れ幅」が現実と合うか
 注意: 直達と散乱の分け方は、この 3 観測所の実測 (前半の年で学ばせた式) を使って作っている → 直達・散乱は独立の検証ではない。
       全天の水準は NASA POWER に合わせてある (実測には合わせていない) → 全天と日ごとの分布は独立の検証
"""
import csv, json, math, os, subprocess, sys
from datetime import datetime, timedelta
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = {"dir": os.path.join(ROOT, "private", "irradiance"), "out": os.path.join(ROOT, "analysis", "out", "check-bom.json")}
it = iter(sys.argv[1:])
for x in it:
    if x in ("-h", "--help"): print(__doc__); sys.exit(0)
    if x.startswith("--"): A[x[2:]] = next(it)
ST = [("014015", "Darwin", 0.0), ("015590", "Alice Springs", 1503.0), ("023034", "Adelaide", 3025.0)]
YEARS = range(2015, 2021); D2R = math.pi / 180

# 天気データ: 観測所に一番近い地点の直達・散乱 (node で読む)
js = r'''const fs=require("fs"),W=require("./js/wx-fine.js");const b=fs.readFileSync("js/data/weather-hist-fine.bin");const H=W.decode(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));
const K=JSON.parse(process.argv[1]),Y=JSON.parse(process.argv[2]),o={hours:H.hours,loc:{},y:{}};
for(const k of K){ let i=0; H.loc.forEach((l,j)=>{ if(Math.abs(l[0]-k)<Math.abs(H.loc[i][0]-k)) i=j; }); o.loc[k]={i,km:H.loc[i][0],lat:H.loc[i][1],lon:H.loc[i][2]};
 for(const y of Y){ const d=H.years[y]; (o.y[y]=o.y[y]||{})[k]={dni:Array.from(d.dni[i]),dhi:Array.from(d.dhi[i])}; } }
process.stdout.write(JSON.stringify(o));'''
F = json.loads(subprocess.run(["node", "-e", js, json.dumps([s[2] for s in ST]), json.dumps(list(YEARS))], cwd=ROOT, check=True, capture_output=True, text=True).stdout)
NH = F["hours"]


def sin_alt(lat, lon, t):   # tools/fetch_hist_weather_fine.py と同じ式 (t = ACST)
    doy = t.timetuple().tm_yday; h = t.hour + t.minute / 60
    B = 2 * math.pi * (doy - 81) / 364; eot = 9.87 * math.sin(2 * B) - 7.53 * math.cos(B) - 1.5 * math.sin(B); g = 2 * math.pi / 365 * (doy - 1)
    dl = 0.006918 - 0.399912 * math.cos(g) + 0.070257 * math.sin(g) - 0.006758 * math.cos(2 * g) + 0.000907 * math.sin(2 * g) - 0.002697 * math.cos(3 * g) + 0.00148 * math.sin(3 * g)
    return math.sin(lat * D2R) * math.sin(dl) + math.cos(lat * D2R) * math.cos(dl) * math.cos(((h + (4 * (lon - 142.5) + eot) / 60) - 12) * 15 * D2R)


def read_bom(sid):
    fs = [f for f in os.listdir(A["dir"]) if f.endswith("hourly_all.csv") and open(os.path.join(A["dir"], f)).readlines()[1].startswith(sid)]
    if not fs: return None
    out = {}
    for r in csv.DictReader(open(os.path.join(A["dir"], fs[0]))):
        if int(r["n_minutes"]) < 50: continue
        t = datetime.fromisoformat(r["ts_utc"]) + timedelta(hours=9.5)   # 区間の始め (ACST)
        try: out[t] = (float(r["ghi_mean"]), float(r["dni_mean"]), float(r["dif_mean"]))
        except ValueError: pass
    return out


def stat(m, e):
    m, e = np.array(m), np.array(e); return {"n": int(len(m)), "meas": float(m.mean()), "bias%": float((e.mean() / m.mean() - 1) * 100), "rmse%": float(np.sqrt(((e - m) ** 2).mean()) / m.mean() * 100), "r": float(np.corrcoef(m, e)[0, 1])}


def dist(x, clr):
    x, clr = np.array(x), np.array(clr); k = x / clr
    return {"mean": float(x.mean()), "sd": float(x.std()), "p10": float(np.percentile(x, 10)), "bad%": float((k < 0.7).mean() * 100), "vbad%": float((k < 0.4).mean() * 100)}


rep = {"stations": {}}
for sid, name, km in ST:
    M = read_bom(sid); L = F["loc"][str(int(km))]
    if M is None: print(f"{name}: 実測のファイルがありません"); continue
    hr = {"ghi": ([], []), "dni": ([], []), "dhi": ([], [])}; day_m, day_e, day_c = [], [], []; lag = {}
    for y in YEARS:
        Y = F["y"][str(y)]; d = Y[str(int(km))]
        t0 = datetime(y, 8, 22)
        for dd in range(NH // 24):
            sm = se = sc = 0.0; ok = True
            for h in range(8, 17):
                t = t0 + timedelta(days=dd, hours=h); k = dd * 24 + h + 1   # 天気データの k = (k−1, k] の平均
                if t not in M or k >= NH: ok = False; break
                sa = sin_alt(L["lat"], L["lon"], t + timedelta(minutes=30)); g = d["dni"][k] * max(0, sa) + d["dhi"][k]
                sm += M[t][0]; se += g; sc += max(0, 1100 * sa ** 1.15 * 0.95)   # 晴天の全天 (簡易): 晴天比の目安
                if sa > math.sin(10 * D2R) and M[t][0] > 0:
                    hr["ghi"][0].append(M[t][0]); hr["ghi"][1].append(g); hr["dni"][0].append(M[t][1]); hr["dni"][1].append(d["dni"][k]); hr["dhi"][0].append(M[t][2]); hr["dhi"][1].append(d["dhi"][k])
            if ok: day_m.append(sm / 1000); day_e.append(se / 1000); day_c.append(sc / 1000)
        for s in (-2, -1, 0, 1, 2):   # 時刻のずれの確かめ: 相関が一番高いずれ
            a, b = [], []
            for dd in range(NH // 24):
                for h in range(7, 18):
                    t = t0 + timedelta(days=dd, hours=h); k = dd * 24 + h + 1 + s
                    if t in M and 0 <= k < NH:
                        sa = sin_alt(L["lat"], L["lon"], t + timedelta(minutes=30 + 60 * s)); a.append(M[t][0]); b.append(d["dni"][k] * max(0, sa) + d["dhi"][k])
            lag.setdefault(s, [[], []]); lag[s][0] += a; lag[s][1] += b
    clr = np.array(day_c); clr = np.maximum(clr, np.array(day_m))   # 簡易の晴天が実測を下回る日は実測を晴天とみなす
    r = {"km": L["km"], "hourly": {k: stat(*v) for k, v in hr.items()}, "daily": stat(day_m, day_e), "dist": {"meas": dist(day_m, clr), "model": dist(day_e, clr)},
         "lagR": {s: float(np.corrcoef(*v)[0, 1]) for s, v in lag.items()}}
    rep["stations"][name] = r
    print(f"\n{name} (観測所 {sid}・天気データ km {L['km']}): 2015〜2020 年 8/22〜9/1、{r['daily']['n']} 日")
    for k, lab in (("ghi", "全天 (水平)"), ("dni", "直達 (法線)"), ("dhi", "散乱")):
        s = r["hourly"][k]; print(f"  1 時間 {lab:8s}: 実測平均 {s['meas']:5.0f} W/m²  差 {s['bias%']:+5.1f} %  RMSE {s['rmse%']:4.1f} %  相関 {s['r']:.3f}")
    s = r["daily"]; print(f"  日ごと 全天 8〜17 時: 実測平均 {s['meas']:.2f} kWh/m²  差 {s['bias%']:+.1f} %  RMSE {s['rmse%']:.1f} %  相関 {s['r']:.3f}")
    for lab, q in (("実測", r["dist"]["meas"]), ("天気データ", r["dist"]["model"])):
        print(f"  分布 {lab:6s}: 平均 {q['mean']:.2f}  標準偏差 {q['sd']:.2f}  下位10% {q['p10']:.2f} kWh/m²  晴天比 0.7 未満 {q['bad%']:4.1f} %  0.4 未満 {q['vbad%']:4.1f} %")
    print("  時刻のずれ (時間) と相関: " + "  ".join(f"{s:+d}: {v:.3f}" for s, v in r["lagR"].items()))
json.dump(rep, open(A["out"], "w"), ensure_ascii=False, indent=1); print(f"\n書き出し: {os.path.relpath(A['out'], ROOT)}")
