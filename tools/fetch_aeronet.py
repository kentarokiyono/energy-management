#!/usr/bin/env python3
"""AERONET (NASA) の日平均エアロゾル光学的厚さ (AOD) から、ルート沿いの観測点の月別の気候値を作る。
出力: js/data/aeronet-aod.js  (観測点ごとに 1〜12 月の AOD 550 nm の平均と日数)
データ: AERONET Version 3 Direct Sun, Level 2.0 (品質確認済み)。足りない観測点は Level 1.5。
AOD 550 nm = AOD 500 nm × (550/500)^(-α)、α は 440-870 nm のオングストローム指数。
謝辞: AERONET の各観測点の PI とスタッフ (https://aeronet.gsfc.nasa.gov)
使い方: python3 tools/fetch_aeronet.py"""
import csv, io, json, math, pathlib, sys, time, urllib.request
SITES = ["Darwin", "ARM_Darwin", "Jabiru", "Lake_Argyle", "Birdsville", "Tinga_Tingana", "Fowlers_Gap", "Adelaide_Site_7"]
URL = "https://aeronet.gsfc.nasa.gov/cgi-bin/print_web_data_v3?site={s}&year=1993&month=1&day=1&year2=2026&month2=12&day2=31&{lv}=1&AVG=20&if_no_html=1"
CACHE = pathlib.Path("tools/real-cache/aeronet"); CACHE.mkdir(parents=True, exist_ok=True)
def get(site, lv):
    f = CACHE / f"{site}_{lv}.csv"
    if not f.exists():
        with urllib.request.urlopen(URL.format(s=site, lv=lv), timeout=300) as r: f.write_bytes(r.read())
        time.sleep(1)
    return f.read_text(errors="replace")
def rows(txt):
    lines = txt.splitlines(); i = next((k for k, l in enumerate(lines) if l.startswith("AERONET_Site,")), None)
    if i is None: return []
    return list(csv.DictReader(io.StringIO("\n".join(lines[i:]))))
def num(v):
    try: x = float(v); return x if x > -900 else None
    except (TypeError, ValueError): return None
loc = {}
for l in urllib.request.urlopen("https://aeronet.gsfc.nasa.gov/aeronet_locations_v3.txt", timeout=60).read().decode().splitlines()[2:]:
    p = l.split(",")
    if len(p) >= 3: loc[p[0]] = (float(p[2]), float(p[1]))
out = []
for s in SITES:
    best = None
    for lv in ("AOD20", "AOD15"):
        mon = [[] for _ in range(12)]
        for r in rows(get(s, lv)):
            a5, al = num(r.get("AOD_500nm")), num(r.get("440-870_Angstrom_Exponent"))
            if a5 is None or al is None: continue
            d = r.get("Date(dd:mm:yyyy)") or ""
            try: m = int(d.split(":")[1])
            except (IndexError, ValueError): continue
            mon[m - 1].append(a5 * (550 / 500) ** (-al))
        n = sum(len(x) for x in mon)
        if best is None or (n > 0 and (best[2] < 300 and n > best[2])): best = (lv, mon, n)
        if lv == "AOD20" and n >= 300: break
    lv, mon, n = best
    if n == 0: print("no data", s); continue
    out.append({"site": s, "lat": loc[s][0], "lon": loc[s][1], "level": lv, "n": [len(x) for x in mon],
                "aod": [round(sum(x) / len(x), 3) if x else None for x in mon]})
    print(s, lv, n, out[-1]["aod"])
js = ("\"use strict\";\n/* AERONET (NASA) のルート沿いの観測点: 月別 (1〜12 月) の AOD 550 nm の平均 (日平均の平均) と日数。tools/fetch_aeronet.py で生成。\n"
      "   謝辞: AERONET の各観測点の PI とスタッフ (https://aeronet.gsfc.nasa.gov)。空のかすみ (濁度) に使う */\n"
      "const AERONET_AOD=" + json.dumps(out, separators=(",", ":")) + ";\n")
pathlib.Path("js/data/aeronet-aod.js").write_text(js); print("ok", len(js))
