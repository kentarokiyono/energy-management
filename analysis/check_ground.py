#!/usr/bin/env python3
"""日射を地上の実測と比べる: 気象局 (BoM) の 1 分値を 1 時間にまとめた CSV と、ゲーム・解析が使う天気 (js/data/weather-hist-fine.bin)

使い方: python3 analysis/check_ground.py [CSV …]   (無ければ private/irradiance/*.csv)
 CSV の列: station, ts_local (ACST、その 1 時間の始まり), n_minutes, ghi_mean, dni_mean, dif_mean …  (1 分値をまとめたもの)
 観測所の位置: STATIONS に (気象局の番号: 緯度, 経度, 名前)。ほかの観測所は --lat --lon で
 比べる時間: 大会期間 8/24〜8/30 の 8〜17 時 (天気のデータにある年だけ)
 出すもの: 全天・直達・散乱の平均の差 (%)、1 時間値の誤差 (RMSE)・相関、日ごとの合計の誤差・相関
 実測そのもの (BoM) は「個人・組織内での利用」の条件なので、private/ に置いてコミットしない
"""
import csv, glob, json, math, os, struct, sys, datetime as dt
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATIONS = {"015590": (-23.7951, 133.8890, "Alice Springs 空港"), "014015": (-12.4239, 130.8925, "Darwin 空港"), "023034": (-34.9524, 138.5196, "Adelaide 空港")}
D2R = math.pi / 180


def sin_alt(lat, lon, t):   # t: 区間の終わり (ACST)。区間の中央の太陽高度
    t = t - dt.timedelta(minutes=30); doy = t.timetuple().tm_yday; h = t.hour + t.minute / 60
    B = 2 * math.pi * (doy - 81) / 364; eot = 9.87 * math.sin(2 * B) - 7.53 * math.cos(B) - 1.5 * math.sin(B); g = 2 * math.pi / 365 * (doy - 1)
    dl = 0.006918 - 0.399912 * math.cos(g) + 0.070257 * math.sin(g) - 0.006758 * math.cos(2 * g) + 0.000907 * math.sin(2 * g) - 0.002697 * math.cos(3 * g) + 0.00148 * math.sin(3 * g)
    return max(0.0, math.sin(lat * D2R) * math.sin(dl) + math.cos(lat * D2R) * math.cos(dl) * math.cos(((h + (4 * (lon - 142.5) + eot) / 60) - 12) * 15 * D2R))


def read_bin():
    b = open(os.path.join(ROOT, "js", "data", "weather-hist-fine.bin"), "rb").read(); hl = struct.unpack("<I", b[4:8])[0]; head = json.loads(b[8:8 + hl]); off = 8 + hl
    H = head["hours"]; nR, nW = len(head["locR"]), len(head["locW"]); Y = {}
    for y in head["years"]:
        for k, v in head["vars"].items():
            n = (nR if v["grid"] == "R" else nW) * H
            if v["grid"] == "R": Y[(y, k)] = np.frombuffer(b, dtype="<i2" if v["type"] == "i16" else "<u2", count=n, offset=off).astype(float).reshape(nR, H) / v["scale"]
            off += n * 2
    return head, Y


def main():
    a = sys.argv[1:]
    if "-h" in a or "--help" in a: print(__doc__); return
    lat0 = float(a[a.index("--lat") + 1]) if "--lat" in a else None; lon0 = float(a[a.index("--lon") + 1]) if "--lon" in a else None
    files = [x for x in a if x.endswith(".csv")] or sorted(glob.glob(os.path.join(ROOT, "private", "irradiance", "*.csv")))
    if not files: print("実測の CSV がありません (private/irradiance/ に置くか、引数で)"); return
    head, Y = read_bin(); H = head["hours"]; print("天気のデータ:", head["src"]["rad"])
    for f in files:
        M = {}; st = None
        for r in csv.DictReader(open(f, encoding="utf-8-sig")):
            st = st or r.get("station", "").strip()
            try:
                if int(float(r.get("n_minutes") or 60)) < 50: continue
                M[dt.datetime.fromisoformat(r["ts_local"]) + dt.timedelta(hours=1)] = (float(r["ghi_mean"]), float(r["dni_mean"]), float(r["dif_mean"]))
            except (ValueError, KeyError): pass
        lat, lon, nm = (lat0, lon0, "指定の位置") if lat0 is not None else STATIONS.get(st, (None, None, None))
        if lat is None: print(f"{os.path.basename(f)}: 観測所 {st} の位置が分かりません (--lat --lon で)"); continue
        d = [(l[1] - lat) ** 2 + ((l[2] - lon) * math.cos(lat * D2R)) ** 2 for l in head["locR"]]; i = int(np.argmin(d))
        print(f"\n{os.path.basename(f)}: {nm} ({st})・天気の地点 {head['locR'][i][0]} km (観測所から {math.sqrt(d[i]) * 111:.1f} km)")
        X, Z, DX, DZ = [], [], [], []
        for (y, k) in [(y, "dni") for y in head["years"]]:
            for day in range(24, 31):
                gx = gz = 0; full = True
                for hh in range(9, 18):
                    t = dt.datetime(y, 8, day, hh); m = M.get(t); kk = int((t - dt.datetime(y, 8, 22)).total_seconds() // 3600)
                    if m is None or not (0 <= kk < H): full = False; continue
                    dn, df = Y[(y, "dni")][i][kk], Y[(y, "dhi")][i][kk]; g = dn * sin_alt(lat, lon, t) + df
                    X.append((g, dn, df)); Z.append(m); gx += g; gz += m[0]
                if full: DX.append(gx / 1000); DZ.append(gz / 1000)
        if not X: print("  重なる期間がありません"); continue
        X, Z, DX, DZ = map(np.array, (X, Z, DX, DZ)); pct = lambda p, q: (p.mean() / q.mean() - 1) * 100
        print(f"  1 時間値 {len(X)}・日 {len(DX)} (年: {sorted({t.year for t in M})})")
        for j, n in enumerate(["全天", "直達", "散乱"]):
            print(f"  {n}: 天気 {X[:, j].mean():6.0f} / 実測 {Z[:, j].mean():6.0f} W/m²  差 {pct(X[:, j], Z[:, j]):+6.1f} %  RMSE {np.sqrt(((X[:, j] - Z[:, j]) ** 2).mean()):4.0f} W/m²  相関 {np.corrcoef(X[:, j], Z[:, j])[0, 1]:.3f}")
        if len(DX) > 2: print(f"  日ごとの全天 (8〜17 時): 差 {pct(DX, DZ):+.1f} %・誤差 {np.sqrt(((DX - DZ) ** 2).mean()) / DZ.mean() * 100:.1f} %・相関 {np.corrcoef(DX, DZ)[0, 1]:.3f}")


if __name__ == "__main__":
    main()
