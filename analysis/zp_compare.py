#!/usr/bin/env python3
"""実車のログ (ZP、5 秒ごと) と、解析のモデル (js/trend-worker.js と同じ式) を比べる: 発電と消費

 使い方: python3 analysis/zp_compare.py [--dir private/logs/zp2025] [--ctx 文脈の JSON] [--offset 分]
  ログ: 時刻つきの ZP_Data0824day1.csv〜ZP_Data0828day5.csv (Day2 は 1 個目のキャトルグリッドでパネルのコネクタが外れた日)。時刻なしのログ (ZP_Data0824.csv、.xlsx の「ZPデータ」シート) も読める。列 No, Solar[A], Battery[A], Main_Volt[V], Solar_Watt[W], Battery_Watt[W], Sub_Volt[V], Speed[kmh]
  ログに時刻と位置は無い → 位置: 車速を足した距離を、CS (30 分の停車) の公式 km に合わせる。時刻: 各日の出発 (Day2 から 8:00、Day1 は 8:30 と仮定) を基準に、
  発電の形が太陽の動きに一番合うずれを ±90 分で探して確かめる
  モデル: 天気は js/data/weather-2025.js (衛星 5 km・BARRA-C2 10 km)、車両は analysis/eff-sens.js --dump-ctx の値 (実車データがあればそれ)
 出すもの: 日ごと・時間ごとの 発電 (実測 ÷ モデル)、消費 (電池 + パネル = モーター + 補機。実測 ÷ モデル)、速度ごとの消費
 ログは private/ に置いてコミットしない
"""
import csv, glob, json, math, os, subprocess, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
a = sys.argv[1:]
if "-h" in a or "--help" in a: print(__doc__); sys.exit(0)
opt = lambda k, d: a[a.index(k) + 1] if k in a else d
DIR = opt("--dir", os.path.join(ROOT, "private", "logs", "zp2025")); OUT = os.path.join(ROOT, "analysis", "out"); os.makedirs(OUT, exist_ok=True)
SET = opt("--set", None)   # 車両の値を変えて比べる (analysis/eff-sens.js の --set と同じ)
CTXF = opt("--ctx", os.path.join(OUT, "zp-ctx.json" if not SET else "zp-ctx-set.json"))
if not os.path.exists(CTXF) or SET: subprocess.run(["node", "analysis/eff-sens.js", "--dump-ctx", CTXF] + (["--set", SET] if SET else []), cwd=ROOT, check=True, stderr=subprocess.DEVNULL)
C = json.load(open(CTXF))["ctx"]; SEG = C["seg"]; CS = [c["km"] for c in C["cs"]]; D2R = math.pi / 180
W = json.loads(subprocess.run(["node", "-e", 'const fs=require("fs"),vm=require("vm"),b={};vm.runInNewContext(fs.readFileSync("js/data/weather-2025.js","utf8").replace("const WEATHER_2025","this.W"),b);process.stdout.write(JSON.stringify(b.W))'],
                              cwd=ROOT, check=True, capture_output=True, text=True).stdout)
LK = np.array([l[0] for l in W["loc"]]); LW = np.array([l[0] for l in W["locW"]]); WA = {k: np.array(W[k], float) for k in ("dni", "dhi", "t", "ws", "wd")}

# 日ごとの設定: ファイル名の印・日・出発の時刻 (ACST)・CS の対応 (ログの距離で何 km 目の停車 → CS の番号)・前の日の終わりから続けるか
DAYS = [("0824day1", 1, 8.5, [(0.0, None), (323.0, 0)]), ("0825day2", 2, 8.0, [(97.6, 1), (453.5, 2)]), ("0826day3", 3, 8.0, [(136.7, 3), (421.0, 4)]), ("0827day4", 4, 8.0, [(89.7, 5)]), ("0828day5", 5, 8.0, [(93.1, 6), (347.3, 7)])]
# 時刻つきのログ (ZP_DataMMDDdayN.csv) が無い日は、時刻なしのログ (タグを "0824" などに) で太陽の動きから時刻を合わせる


def read_log(tag):
    f = [x for x in glob.glob(os.path.join(DIR, "*")) if tag in os.path.basename(x) and x.lower().endswith(".csv")]
    if f:
        raw = open(f[0], "rb").read(); r = list(csv.reader((raw.decode("utf-8-sig") if raw[:3] == b"\xef\xbb\xbf" else raw.decode("cp932")).splitlines()))
        if r[0] and r[0][-1] == "time":   # 時刻つき (No の列なし): 列をそろえ、時刻 (ACST、時) を返す
            R = [x for x in r[1:] if x and len(x) > 7 and ":" in x[7] and x[2] not in ("", "0")]; T = np.array([sum(float(v) / 60 ** j for j, v in enumerate(x[7].split(":"))) for x in R])
            return np.array([[k] + [float(v) if v not in (None, "") else np.nan for v in x[:7]] for k, x in enumerate(R)]), T
        i = [k for k, x in enumerate(r) if x and x[0] == "No"][0]; R = [x[:8] for x in r[i + 1:] if x and x[0].isdigit()]
    else:
        import openpyxl
        for x in sorted(glob.glob(os.path.join(DIR, "*.xlsx"))):
            ws = openpyxl.load_workbook(x, read_only=True)["ZPデータ"]; R0 = list(ws.iter_rows(values_only=True))
            if tag in str(R0[2][0]): i = [k for k, y in enumerate(R0) if y and y[0] == "No"][0]; R = [y[:8] for y in R0[i + 1:] if y and isinstance(y[0], (int, float))]; break
        else: return None, None
    return np.array([[float(v) if v not in (None, "") else np.nan for v in r] for r in R]), None


def seg_at(km):
    i = int(min(len(SEG) - 1, max(0, km / 0.1))); return SEG[i]
def wxv(k, km, th):
    L = LW if k in ("t", "ws", "wd") else LK; A = WA[k]; i = int(np.clip(np.searchsorted(L, km) - 1, 0, len(L) - 2)); u = np.clip((km - L[i]) / (L[i + 1] - L[i]), 0, 1)
    t0 = int(np.clip(math.floor(th), 0, W["hours"] - 1)); t1 = min(W["hours"] - 1, t0 + 1); v = th - t0
    return (A[i, t0] * (1 - v) + A[i, t1] * v) * (1 - u) + (A[i + 1, t0] * (1 - v) + A[i + 1, t1] * v) * u
def sun_alt(lat, lon, doy, h):
    B = 2 * math.pi * (doy - 81) / 364; eot = 9.87 * math.sin(2 * B) - 7.53 * math.cos(B) - 1.5 * math.sin(B); g = 2 * math.pi / 365 * (doy - 1)
    dl = 0.006918 - 0.399912 * math.cos(g) + 0.070257 * math.sin(g) - 0.006758 * math.cos(2 * g) + 0.000907 * math.sin(2 * g) - 0.002697 * math.cos(3 * g) + 0.00148 * math.sin(3 * g)
    return math.asin(max(-1, min(1, math.sin(lat * D2R) * math.sin(dl) + math.cos(lat * D2R) * math.cos(dl) * math.cos((h + (4 * (lon - 142.5) + eot) / 60 - 12) * 15 * D2R))))
iam = lambda c: 0 if c <= 0 else (1 - math.exp(-c / 0.16)) / (1 - math.exp(-1 / 0.16))
def pv_alt(alt):
    c = C["pvCurve"]; d = max(0, min(8, alt / D2R / 10)); i = min(7, int(d)); return c[i] + (c[i + 1] - c[i]) * (d - i)
def solar(km, day, h, tilted):   # js/trend-worker.js の solar() と同じ (条件の倍率なし)
    s = seg_at(km); alt = sun_alt(s["lat"], s["lon"], C["doy0"] + day - 1, h)
    if alt <= 0: return 0.0
    th = (day - 1) * 24 + h + C["dayOff"] * 24; dni = wxv("dni", km, th + 0.5); dhi = wxv("dhi", km, th + 0.5); cz = math.sin(alt)
    if tilted:
        tr = C["tilt"] * D2R; ci = max(0, math.cos(math.pi / 2 - alt - tr))
        G = (dni * ci * iam(ci) + dhi * (1 + math.cos(tr)) / 2 * 0.95 + C["albedo"] * (dni * cz + dhi) * (1 - math.cos(tr)) / 2 * 0.9) * C["tiltK"]
    else: G = (dni * cz * iam(cz) + dhi * 0.95) * pv_alt(alt)
    Tc = wxv("t", km, th) + G * (0.92 - C["cellEff"]) / (25 if tilted else 50)
    return max(0, C["pvA"] * G * max(0.6, 1 - C["gamma"] * max(0, Tc - 25)))
def p_drive(vk, g):
    gi = int(max(0, min(C["gN"] - 1, round((g - C["g0"]) / C["gStep"])))); v0 = int(max(1, min(C["vN"] - 1, math.floor(vk)))); v1 = min(C["vN"] - 1, v0 + 1); u = vk - v0
    return C["pTab"][gi * C["vN"] + v0] * (1 - u) + C["pTab"][gi * C["vN"] + v1] * u
def air_extra(km, day, h, vk):   # js/trend-worker.js の airExtra() (向かい風・空気密度。偏揺れの倍率は 1 とみなす)
    s = seg_at(km); th = (day - 1) * 24 + h + C["dayOff"] * 24; vm = vk / 3.6; ws = wxv("ws", km, th) * 0.6; to = (wxv("wd", km, th) + 180) * D2R; ph = to - s["b"] + math.pi
    head = ws * math.cos(ph); vapp = max(0, vm + head); rho = 101325 * (1 - 2.25577e-5 * max(0, s["elev"])) ** 5.25588 / (287.05 * (wxv("t", km, th) + 273.15))
    return (0.5 * rho * C["CdA"] * vapp * vapp - 0.5 * 1.17 * C["CdA"] * vm * vm) * vm * 1.05


def km_of(odo, anchors, prev_end):
    P = [(o, CS[c] if c is not None else 0.0) for o, c in anchors]
    if prev_end is not None and len(P) == 1 and P[0][0] > 0: P = [(0.0, prev_end)] + P   # CS が 1 つだけの日は、前の日の終わりから続ける
    P.sort(); o = np.array([p[0] for p in P]); k = np.array([p[1] for p in P])
    sl = (k[-1] - k[0]) / (o[-1] - o[0]) if len(P) > 1 else 0.997
    return np.where(odo < o[0], k[0] + (odo - o[0]) * sl, np.where(odo > o[-1], k[-1] + (odo - o[-1]) * sl, np.interp(odo, o, k))), sl


rep = {"days": []}; prev = None; prevDay = None; allc = []
for tag, day, dep, anchors in DAYS:
    A, TCLK = read_log(tag)
    if A is None: print(f"Day{day}: ログ ({tag}) がありません"); prev = None; continue
    sp = np.nan_to_num(A[:, 7]); n = len(A); odo = np.cumsum(sp) * 5 / 3600; km, sl = km_of(odo, anchors, prev if prevDay == day - 1 else None)
    mv = sp > 2
    # 出発: 5 分以上続けて動き出した最初の所 (朝の充電・位置の入れ替えのあと)
    run = np.convolve(mv.astype(int), np.ones(60, int), mode="full")[59:]; i0 = int(np.argmax(run >= 55))
    best = None
    for off in range(-90, 91, 3):   # 出発の時刻のずれ (分)
        hh = dep + off / 60 + (np.arange(n) - i0) * 5 / 3600; m = mv & (np.arange(n) % 12 == 0)
        pm = np.array([solar(km[i], day, hh[i], False) for i in np.where(m)[0]]); ms = A[m, 4]
        r = np.corrcoef(pm, ms)[0, 1] if len(pm) > 20 else -1
        if best is None or r > best[1]: best = (off, r)
    off = float(opt("--offset", best[0])); hh = dep + off / 60 + (np.arange(n) - i0) * 5 / 3600
    if TCLK is not None:   # 本当の時刻がある日: それを使い、太陽の動きで合わせたずれと比べる (時刻の合わせ方の確かめ)
        true_off = (TCLK[i0] - dep) * 60; print(f"\n  時刻つきのログ: 出発 {TCLK[i0]:.2f} 時 (仮定 {dep:.2f} 時から {true_off:+.0f} 分)・太陽の動きで合わせると {best[0]:+d} 分 → 差 {best[0] - true_off:+.0f} 分")
        hh = TCLK.copy(); off = true_off
    # 停車の傾け充電: 出発前と、最後に止まったあと (5 分以上止まっていて 200 W 以上)
    last = n - 1 - int(np.argmax(mv[::-1]))
    tilt = (~mv) & ((np.arange(n) < i0) | (np.arange(n) > last))
    pm = np.array([solar(km[i], day, hh[i], bool(tilt[i])) for i in range(n)])
    pin = np.nan_to_num(A[:, 5]) + np.nan_to_num(A[:, 4])   # モーター + 補機 = 電池から + パネルから
    g = np.array([seg_at(k)["g"] for k in km]); pc = np.array([p_drive(sp[i], g[i]) + air_extra(km[i], day, hh[i], sp[i]) if mv[i] else C["auxW"] for i in range(n)])
    wh = lambda x, m: float(np.nansum(x[m]) * 5 / 3600)
    d = {"day": day, "file": tag, "hours": n * 5 / 3600, "odoScale": sl, "kmStart": float(km[0]), "kmEnd": float(km[-1]), "depart": "%02d:%02d" % divmod(int(round((dep + off / 60) * 60)), 60),
         "clockFitMin": best[0], "clockFitR": best[1],
         "solarDrive": [wh(A[:, 4], mv), wh(pm, mv)], "solarStop": [wh(A[:, 4], tilt), wh(pm, tilt)], "use": [wh(pin, mv), wh(pc, mv)], "byHour": []}
    print(f"\nDay{day} ({tag}): km {km[0]:.0f}→{km[-1]:.0f}・速度計の倍率 {sl:.4f}・出発 {d['depart']} (太陽の動きで合わせたずれ {best[0]:+d} 分・相関 {best[1]:.3f})")
    print(f"  発電 走行中: 実測 {d['solarDrive'][0]:5.0f} Wh / モデル {d['solarDrive'][1]:5.0f} Wh = {d['solarDrive'][0] / max(1, d['solarDrive'][1]):.3f}")
    print(f"  発電 停車の傾け: 実測 {d['solarStop'][0]:5.0f} Wh / モデル {d['solarStop'][1]:5.0f} Wh = {d['solarStop'][0] / max(1, d['solarStop'][1]):.3f}")
    print(f"  消費 走行中: 実測 {d['use'][0]:5.0f} Wh / モデル {d['use'][1]:5.0f} Wh = {d['use'][0] / max(1, d['use'][1]):.3f}  (平均 {np.mean(sp[mv]):.1f} km/h)")
    for H in range(int(math.floor(hh.min())), int(math.ceil(hh.max()))):
        m = (hh >= H) & (hh < H + 1); mm = m & mv
        if mm.sum() < 120: continue
        x = {"h": H, "km": float(km[mm].mean()), "v": float(sp[mm].mean()), "solar": [wh(A[:, 4], mm), wh(pm, mm)], "use": [wh(pin, mm), wh(pc, mm)]}; d["byHour"].append(x)
        print(f"   {H:02d} 時 km {x['km']:6.0f} {x['v']:5.1f} km/h  発電 {x['solar'][0]:4.0f}/{x['solar'][1]:4.0f} = {x['solar'][0] / max(1, x['solar'][1]):.2f}  消費 {x['use'][0]:5.0f}/{x['use'][1]:5.0f} = {x['use'][0] / max(1, x['use'][1]):.2f}")
    rep["days"].append(d); prev = float(km[-1]); prevDay = day
    st = np.zeros(n, bool); st[6:-6] = np.abs(sp[12:] - sp[:-12]) < 2   # 一定の速度 (前後 30 秒で 2 km/h 未満の変化)
    allc += [(sp[i], g[i], pin[i], pc[i], st[i]) for i in np.where(mv)[0]]
X = np.array(allc)
print("\n速度ごとの消費 (走行中・勾配 ±0.5 % 以内・一定の速度 (前後 30 秒で 2 km/h 未満の変化)、5 秒値の平均):")
rep["bySpeed"] = []
for v0 in range(40, 111, 10):
    m = (X[:, 0] >= v0) & (X[:, 0] < v0 + 10) & (abs(X[:, 1]) < 0.005) & (X[:, 4] > 0)
    if m.sum() < 100: continue
    rep["bySpeed"].append([v0 + 5, float(X[m, 2].mean()), float(X[m, 3].mean()), int(m.sum())])
    print(f"  {v0:3d}〜{v0 + 10:3d} km/h: 実測 {X[m, 2].mean():5.0f} W / モデル {X[m, 3].mean():5.0f} W = {X[m, 2].mean() / X[m, 3].mean():.3f}  ({m.sum()} 点)")

# Day6 (0829): 10 km ごとの電池の残り [Ah]・電圧・時刻だけのログ → 区間ごとの電池から出た電力量を、モデルの (消費 − 発電) と比べる
F6 = [x for x in glob.glob(os.path.join(DIR, "*0829day6*.csv"))]
if F6:
    raw = open(F6[0], "rb").read().decode("utf-8-sig"); r = [x for x in csv.reader(raw.splitlines())][1:]
    R6 = [(float(x[0]), float(x[1]), x[2], float(x[3])) for x in r if x and x[0]]
    T6 = []; last = None
    for ah, v, t, k in R6:   # 時刻: 抜けは前後から補間、前より小さい (書き間違い・12 時を 11 時) は 1 時間足す
        h = sum(float(y) / 60 ** j for j, y in enumerate(t.split(":"))) if t else None
        if h is not None and last is not None and h < last: h += 1
        if h is not None: last = h
        T6.append(h)
    kk = np.array([x[3] for x in R6]); ok = np.array([t is not None for t in T6]); T6 = np.interp(kk, kk[ok], np.array([t for t in T6 if t is not None]))
    print("\nDay6 (0829、10 km ごとの電池のログ): 区間ごとの電池から出た電力量 (実測 = Ah の差 × 電圧、モデル = 消費 − 発電):"); rep["day6"] = []; tot = [0.0, 0.0]
    for (a0, v0_, _, k0), (a1, v1_, _, k1), t0, t1 in zip(R6, R6[1:], T6, T6[1:]):
        dt = t1 - t0; vk = (k1 - k0) / dt if dt > 0 else 0
        if not (35 < vk < 110): print(f"   km {k0:.0f}→{k1:.0f}: {dt * 60:4.0f} 分 (止まっている時間を含むので除く)"); continue
        meas = (a0 - a1) * (v0_ + v1_) / 2
        n6 = 20; mdl = 0.0
        for j in range(n6):
            km = k0 + (k1 - k0) * (j + 0.5) / n6; h = t0 + dt * (j + 0.5) / n6
            mdl += (p_drive(vk, seg_at(km)["g"]) + air_extra(km, 6, h, vk) - solar(km, 6, h, False)) * dt / n6
        tot[0] += meas; tot[1] += mdl; rep["day6"].append([k0, k1, t0, t1, meas, mdl])
        print(f"   km {k0:.0f}→{k1:.0f} {t0:5.2f}〜{t1:5.2f} 時 {vk:5.1f} km/h: 実測 {meas:5.0f} Wh / モデル {mdl:5.0f} Wh")
    print(f"  合計 (走っている区間): 実測 {tot[0]:.0f} Wh / モデル {tot[1]:.0f} Wh (差 {tot[0] - tot[1]:+.0f} Wh)")
json.dump(rep, open(os.path.join(OUT, "zp-compare.json"), "w"), ensure_ascii=False, indent=1); print("書き出し: analysis/out/zp-compare.json")
