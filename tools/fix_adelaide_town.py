#!/usr/bin/env python3
"""js/data/route-osm.js の Adelaide の手直し (tools/fetch_osm_towns.py の後に 1 回。2 回目以降は何もしない)

 1. Robe Terrace → Park Road の交差点 (km 3023.38〜3023.48): OSM の経路探索が Northcote Terrace の中を通り、左 105°・右 97° に折れていた
    (半径 2〜4 m)。実際はほぼ真っすぐ進む道 (右へ 30°) なので、長さはそのままで滑らかな線にする。枝道と信号も 1 つの交差点にまとめる
 2. 道幅のデータが抜けている km 3023.371〜3024.336: OSM では上下線が別の片側 2 車線
"""
import json, os, re
P = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "js", "data", "route-osm.js")
s = open(P, encoding="utf-8").read(); m = re.search(r"OSM_TOWNS=(\[.*\]);", s, re.S); T = json.loads(m.group(1))
t = next(x for x in T if x["name"] == "Adelaide"); g = t["prog"]
if any(abs(k) > 0.3 for k in g[1::2]):
    A, B = 3023.3789, 3023.4826; d = 0.0; pre, post, n, turn = [], [], 0.0, 0.0
    for i in range(0, len(g), 2):
        a = t["km0"] + d / 1000; d += g[i]
        if a < A - 3e-4: pre += g[i:i + 2]
        elif a < B - 3e-4: n += g[i]; turn += g[i] * g[i + 1]
        else: post += g[i:i + 2]
    c = 55.0; t["prog"] = pre + [30, 0, c, round(turn / c, 6), round(n - 30 - c, 2), 0] + post
    print(f"交差点: {n:.1f} m で {turn * 57.2958:.1f}°")
    out = []
    for a in t["arms"]:
        if 3023.40 < a[0] < 3023.51:
            if a[2] == "Park Road" or (a[2] == "Northcote Terrace" and a[0] > 3023.43): continue
            a[0] = {"Mann Road": 3023.4027, "Northcote Terrace": 3023.4027, "Walkerville Terrace": 3023.432}[a[2]]
        out.append(a)
    t["arms"] = out; t["sig"] = [k for k in t["sig"] if k != 3023.4414]; t["ped"] = [k for k in t["ped"] if k != 3023.4188]
if not any(abs(p[0] - 3023.371) < 1e-3 for p in t["prof"]): t["prof"] = sorted(t["prof"] + [[3023.371, 3024.3363, 2, 4]])
open(P, "w", encoding="utf-8").write(s[:m.start(1)] + json.dumps(T, ensure_ascii=False, separators=(",", ":")) + s[m.end(1):])
