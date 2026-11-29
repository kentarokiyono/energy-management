#!/usr/bin/env python3
"""道路の細かい形 → js/data/route-shape.js (OSRM の道路網の線を公式 km に合わせ、100 m ごとの位置)
 js/data/route-geo.js (500 m ごと) は物理・天気の方位用にそのまま。こちらは時間 ×1 のときの画面の道のカーブ用
 使い方: python3 tools/fetch_route_shape.py   (キャッシュ: tools/real-cache/ を fetch_real_data.py と共用)
"""
import json, math, os, sys, time, urllib.request, urllib.parse, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", "real-cache")
os.makedirs(CACHE, exist_ok=True)
UA = {"User-Agent": "bwsc-sim-data-tool/1.0"}

import hashlib
def get(url, name):
    p = os.path.join(CACHE, name.replace(".json", "_" + hashlib.sha1(url.encode()).hexdigest()[:10] + ".json"))
    if os.path.exists(p):
        return json.load(open(p))
    for k in range(12):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                d = json.load(r)
            json.dump(d, open(p, "w"))
            time.sleep(0.4)
            return d
        except Exception as e:
            print("  retry", k, e, file=sys.stderr); time.sleep(min(60, 3 * (k + 1)))
    raise SystemExit("取得できません: " + url[:120])

def hav(a, b):
    R = 6371008.8; la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))

def decode_polyline(s, prec=6):
    pts, i, lat, lon, f = [], 0, 0, 0, 10 ** prec
    while i < len(s):
        for which in (0, 1):
            sh = res = 0
            while True:
                b = ord(s[i]) - 63; i += 1; res |= (b & 0x1f) << sh; sh += 5
                if b < 0x20: break
            v = ~(res >> 1) if res & 1 else res >> 1
            if which == 0: lat += v
            else: lon += v
        pts.append((lat / f, lon / f))
    return pts

# ---- 公式ルートの経由点 (km は Route Notes, 位置は js/data.js の ROUTE) ----
src = open(os.path.join(ROOT, "js", "data.js"), encoding="utf-8").read()
ROUTE = [(m.group(1), float(m.group(2)), float(m.group(3)), float(m.group(4)))
         for m in re.finditer(r'name:"([^"]+)",\s*km:([\d.]+),\s*elev:[\d.]+,\s*lat:([-\d.]+),\s*lon:([-\d.]+)', src)]
VIA = ["Darwin", "Katherine", "Tennant Creek", "Alice Springs", "Coober Pedy", "Port Augusta", "Adelaide Victoria Park"]   # (data.js の Gawler は町の中心ではないので使わない)
wps = [r for r in ROUTE if any(r[0].startswith(v) for v in VIA)]
print("経由点:", [(w[0], w[1]) for w in wps])
TOTAL = ROUTE[-1][1]

# ---- 1. 道路の形 ----
coords = ";".join(f"{w[3]},{w[2]}" for w in wps)
d = get(f"https://router.project-osrm.org/route/v1/driving/{coords}?overview=full&geometries=polyline6&steps=false&continue_straight=true", "osrm_route.json")
rt = d["routes"][0]
line = decode_polyline(rt["geometry"])
cum = [0.0]
for a, b in zip(line, line[1:]): cum.append(cum[-1] + hav(a, b))
# 各経由点に最も近い線上の点 → 公式 km と線上距離の対応
anchors = []
j0 = 0
for w in wps:
    best, bj = 1e18, j0
    for j in range(j0, len(line)):          # 前の経由点より先で、いちばん近い点
        dd = hav((w[2], w[3]), line[j])
        if dd < best: best, bj = dd, j
        if cum[j] - cum[j0] > 900000: break
    anchors.append((w[1] if w[1] < TOTAL else TOTAL, cum[bj])); j0 = bj
    print(f"  {w[0]:<26} 公式 {w[1]:7.1f} km  道路 {cum[bj]/1000:7.1f} km  (ずれ {best:.0f} m)")
anchors[0] = (0.0, 0.0); anchors[-1] = (TOTAL, cum[-1])
def to_line(km):
    for (k0, d0), (k1, d1) in zip(anchors, anchors[1:]):
        if km <= k1: return d0 + (d1 - d0) * (km - k0) / max(1e-9, k1 - k0)
    return anchors[-1][1]
def pos_at(dist):
    lo, hi = 0, len(cum) - 1
    while lo < hi:
        m = (lo + hi) // 2
        if cum[m] < dist: lo = m + 1
        else: hi = m
    j = max(1, lo); a, b = line[j - 1], line[j]; t = (dist - cum[j - 1]) / max(1e-9, cum[j] - cum[j - 1])
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
STEP = 0.1
N = int(TOTAL / STEP) + 1
pts = [pos_at(to_line(min(TOTAL, i * STEP))) for i in range(N)]
print(f"道路の線: {len(line)} 点, {cum[-1]/1000:.1f} km → 公式 {TOTAL} km, 100 m ごと {N} 点")


lat_d, lon_d, pl, po = [], [], 0, 0
for la, lo in pts:
    a, b = round(la * 1e5), round(lo * 1e5); lat_d.append(a - pl); lon_d.append(b - po); pl, po = a, b
out = os.path.join(ROOT, "tools", "osm-raw", "route-shape.raw.js")   # km は 7 都市だけで合わせたもの (tools/fit_km.py がノートに合わせて js/data/route-shape.js へ)
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, "w", encoding="utf-8") as f:
    f.write('"use strict";\n/* 道路の細かい形 (tools/fetch_route_shape.py が作成)。OpenStreetMap の道路網 (OSRM で経路を取得, © OpenStreetMap contributors, ODbL)\n'
            ' 公式 km 0 から 100 m ごとの位置 (1e-5 度の差分)。時間 ×1 のときの画面の道のカーブに使う */\n')
    f.write("const ROUTE_SHAPE={step:0.1,\n lat:[" + ",".join(map(str, lat_d)) + "],\n lon:[" + ",".join(map(str, lon_d)) + "]};\n")
print("書き出し:", out, os.path.getsize(out) // 1024, "KB")
import subprocess
if os.path.exists(os.path.join(ROOT, "tools", "osm-raw", "route-osm-attrs.raw.js")):
    subprocess.run([sys.executable, os.path.join(ROOT, "tools", "fit_km.py")], check=True)
else: print("tools/osm-raw/route-osm-attrs.raw.js が無いので km 合わせはしない (js/data/route-shape.js は変えない)")
