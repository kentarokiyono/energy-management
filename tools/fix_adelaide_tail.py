#!/usr/bin/env python3
"""Adelaide の最後の区間 (km 2998 → ゴール) の位置と標高を、実際に走る道に合わせ直す

 これまでの route-geo.js / route-shape.js は km 2998 あたりから Northern Connector 経由で市の中心 (West Tce 付近) へ向かう別の道を通っていた。
 実際の 2025 年のルート (ノート p.48): Port Wakefield Rd → Gepps Cross → Main North Rd → A21 (Nottage / Robe Tce) → Park Rd → Hackney Rd
 → Dequetteville Tce → ラウンドアバウトを右 → Wakefield Rd → 左折して Victoria Park (Adelaide Street Circuit) の中のゴール。
 処理:
  1. km 2998 → Adelaide の OSM 区間の始まり: OSRM (Port Wakefield Rd → Main North Rd) の線を、ノートの目印 (2999 立体交差・3016.3 Gepps Cross) で区間ごとに伸縮
  2. OSM 区間 (js/data/route-osm.js の Adelaide, 画面の道と同じ曲率プログラム + js/route.js の parkTail と同じ公園の道):
     実在の 2 点 (Dequetteville Tce と Wakefield Rd のラウンドアバウトの入口・Hackney Rd が Dequetteville Tce に変わる所) で回転・平行移動を合わせる
  3. route-shape.js (100 m) と route-geo.js (500 m) の km 2998 から先を書き換え、ゴールの先まで延ばす
  4. 標高: Copernicus DEM GLO-30 を新しい線の上で取り直し、tools/fetch_dem30.py と同じ補正・ならし。km 2997〜2998 で今までの値へつなぐ
 使い方: python3 tools/fix_adelaide_tail.py [--line: 建物の投影用の線だけ書く]   (OSRM の結果は tools/real-cache/adelaide-tail/ に保存。DEM タイルは tools/real-cache/dem30/)
 位置: © OpenStreetMap contributors (ODbL)、標高: Copernicus DEM GLO-30
"""
import os, json, math, subprocess, urllib.request
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", "real-cache", "adelaide-tail"); os.makedirs(CACHE, exist_ok=True)
K0 = 2998.0
# 実在の合わせ点: (OSM 区間の km, 経度, 緯度)
ANCH = [(3026.698, 138.62262, -34.92745), (3025.54, 138.61514, -34.91954)]


def node_json(js):
    return json.loads(subprocess.run(["node", "-e", js], cwd=ROOT, check=True, capture_output=True, text=True).stdout)


LOAD = 'const fs=require("fs"),vm=require("vm"),b={};for(const f of ["js/data/route-plan.js","js/data/route-osm.js","js/data/route-geo.js","js/data/route-shape.js"]) vm.runInNewContext(fs.readFileSync(f,"utf8").replace(/const (\\w+)=/g,"this.$1="),b);'
D = node_json(LOAD + 'const t=b.OSM_TOWNS.find(t=>t.name==="Adelaide"),u=(d,k)=>{let v=0;return d.map(x=>(v+=x)/k);};'
              'process.stdout.write(JSON.stringify({km0:t.km0,prog:t.prog,F:b.RP_FINISH_PARK,'
              'g:{sp:b.ROUTE_GEO.stepPos,se:b.ROUTE_GEO.stepElev,lat:u(b.ROUTE_GEO.lat,1e5),lon:u(b.ROUTE_GEO.lon,1e5),el:u(b.ROUTE_GEO.elev,10)},'
              's:{st:b.ROUTE_SHAPE.step,lat:u(b.ROUTE_SHAPE.lat,1e5),lon:u(b.ROUTE_SHAPE.lon,1e5)}}))')
F, km0 = D["F"], D["km0"]

# ---- 2. OSM 区間の線 (js/route.js の parkTail と同じ) ----
dT = (F["turnNote"] - km0) * 1000; prog = []; d = 0
for i in range(0, len(D["prog"]), 2):
    L, k = D["prog"][i], D["prog"][i + 1]
    if d >= dT: break
    l = min(L, dT - d)
    if l > 0: prog += [round(l, 3), k]
    d += L
arc = F["R"] * F["deg"] * math.pi / 180
prog += [round(arc, 3), -1 / F["R"], F["len"], 0, F["after"], 0]
fin = round(F["turnNote"] + (arc + F["len"]) / 1000, 4); kEnd = km0 + sum(prog[0::2]) / 1000
S = [0.0]; X = [0.0]; Y = [0.0]; x = y = h = s = 0.0
for i in range(0, len(prog), 2):
    L, k = prog[i], prog[i + 1]; n = max(1, math.ceil(L))
    for _ in range(n):
        ds = L / n; h += k * ds / 2; x += math.sin(h) * ds; y += math.cos(h) * ds; h += k * ds / 2; s += ds
        S.append(s); X.append(x); Y.append(y)
S, X, Y = map(np.array, (S, X, Y))
lat0 = -34.92; KX = 111320 * math.cos(math.radians(lat0)); KY = 110950
loc = lambda kk: np.array([np.interp((kk - km0) * 1000, S, X), np.interp((kk - km0) * 1000, S, Y)])
E = [np.array([(a[1] - 138.6) * KX, (a[2] - lat0) * KY]) for a in ANCH]; Lp = [loc(a[0]) for a in ANCH]
th = math.atan2(*(E[1] - E[0])[::-1]) - math.atan2(*(Lp[1] - Lp[0])[::-1])
sc = np.linalg.norm(E[1] - E[0]) / np.linalg.norm(Lp[1] - Lp[0])
print(f"OSM 区間 km {km0:.3f}〜{kEnd:.3f} (ゴール {fin}), 合わせ点の縮尺 {sc:.4f} (1 に近いほど良い)")


def town_ll(kk):
    p = loc(kk) - Lp[0]; X_ = E[0][0] + math.cos(th) * p[0] - math.sin(th) * p[1]; Y_ = E[0][1] + math.sin(th) * p[0] + math.cos(th) * p[1]
    return X_ / KX + 138.6, Y_ / KY + lat0


# ---- 1. km 2998 → OSM 区間の始まり (OSRM) ----
g = D["g"]; i0 = int(round(K0 / g["sp"])); A0 = (g["lon"][i0], g["lat"][i0]); B0 = town_ll(km0)
cp = os.path.join(CACHE, "osrm.json")
if not os.path.exists(cp):
    url = (f"https://router.project-osrm.org/route/v1/driving/{A0[0]:.5f},{A0[1]:.5f};138.60026,-34.84801;{B0[0]:.5f},{B0[1]:.5f}"
           "?overview=full&geometries=geojson&bearings=150,40;170,40;180,40&radiuses=30;30;30")
    urllib.request.urlretrieve(url, cp)
R = json.load(open(cp))["routes"][0]; C = np.array(R["geometry"]["coordinates"])
seg = np.hypot(np.diff(C[:, 0]) * KX, np.diff(C[:, 1]) * KY); cum = np.concatenate([[0], np.cumsum(seg)])
# 区間ごとに伸縮: OSRM の道の名前が変わる所・経由点とノートの目印を合わせる
#  Port Wakefield Hwy → Rd (Northern Expressway の立体交差) = ノート 2999「Expressway Overpass」、
#  経由点 (Port Wakefield Rd の終わり = Gepps Cross) = ノート 3016.3「Traffic Lights - major … (Gepps Cross)」
sp = os.path.join(CACHE, "osrm-steps.json")
if not os.path.exists(sp):
    w = json.load(open(cp))["waypoints"]; q = ";".join(f"{x['location'][0]},{x['location'][1]}" for x in w)
    urllib.request.urlretrieve(f"https://router.project-osrm.org/route/v1/driving/{q}?overview=false&steps=true", sp)
st = [x for lg in json.load(open(sp))["routes"][0]["legs"] for x in lg["steps"]]; dd = np.concatenate([[0], np.cumsum([x["distance"] for x in st])])
d1 = next(dd[i] for i, x in enumerate(st) if x["maneuver"]["type"] == "new name" and x["name"] == "Port Wakefield Road")
d2 = next(dd[i] for i, x in enumerate(st) if x["maneuver"]["type"] == "depart" and x["name"] == "Main North Road")
AK = [(K0, 0.0), (2999.0, d1 * cum[-1] / dd[-1]), (3016.3, d2 * cum[-1] / dd[-1]), (km0, cum[-1])]   # (ノートの km, OSRM の線の距離 m)
print("合わせ点 (ノートの km ↔ OSRM の km): " + ", ".join(f"{k:.1f}↔{(u / 1000):.2f}" for k, u in AK))
print("区間ごとの伸縮: " + ", ".join(f"{(AK[i + 1][0] - AK[i][0]) * 1000 / (AK[i + 1][1] - AK[i][1]):.3f}" for i in range(3)))
def app_ll(kk):
    u = np.interp(kk, [a for a, _ in AK], [b for _, b in AK]); return np.interp(u, cum, C[:, 0]), np.interp(u, cum, C[:, 1])
def ll(kk):
    if kk <= km0: return app_ll(kk)
    if kk <= kEnd: return town_ll(kk)
    a, b = town_ll(kEnd - 0.01), town_ll(kEnd); t = (kk - kEnd) / 0.01   # ゴールの先はまっすぐ
    return b[0] + (b[0] - a[0]) * t, b[1] + (b[1] - a[1]) * t

KMAX = math.ceil((kEnd + 0.2) / 0.5) * 0.5   # 500 m ごとの表がゴールの先を含むまで
import sys
if "--line" in sys.argv:   # 建物の投影用の細かい線 (2 m ごと): tools/fetch_buildings.py --adelaide-tail が使う
    ks = np.arange(K0, kEnd + 1.5, 0.002)   # ゴールの先 1.5 km までまっすぐ延ばす (公園の先の町の建物も道の km・横の距離で表せる)
    json.dump([[round(float(k), 4), round(float(ll(k)[1]), 7), round(float(ll(k)[0]), 7)] for k in ks], open(os.path.join(CACHE, "line.json"), "w"))
    print("書き出し: tools/real-cache/adelaide-tail/line.json", len(ks), "点"); sys.exit(0)
# ---- 3. 位置の表 ----
def rewrite(lat, lon, step):
    n0 = int(round(K0 / step)); n1 = int(round(KMAX / step)) + 1
    lat = list(lat[:n0 + 1]); lon = list(lon[:n0 + 1])
    for i in range(n0 + 1, n1):
        o, a = ll(i * step); lon.append(o); lat.append(a)
    return lat, lon
sh = D["s"]; sLat, sLon = rewrite(sh["lat"], sh["lon"], sh["st"]); gLat, gLon = rewrite(g["lat"], g["lon"], g["sp"])

# ---- 4. 標高 ----
def dem(lat, lon):
    import tifffile
    out = np.full(len(lat), np.nan)
    for nm in sorted({(math.floor(a), math.floor(b)) for a, b in zip(lat, lon)}):
        name = f"Copernicus_DSM_COG_10_{'S' if nm[0] < 0 else 'N'}{abs(nm[0]):02d}_00_{'W' if nm[1] < 0 else 'E'}{abs(nm[1]):03d}_00_DEM"
        p = os.path.join(ROOT, "tools", "real-cache", "dem30", name + ".tif")
        if not os.path.exists(p): urllib.request.urlretrieve(f"https://copernicus-dem-30m.s3.amazonaws.com/{name}/{name}.tif", p)
        with tifffile.TiffFile(p) as t:
            a = t.pages[0].asarray().astype(np.float32); tp = t.pages[0].tags["ModelTiepointTag"].value; scl = t.pages[0].tags["ModelPixelScaleTag"].value
        m = np.array([(math.floor(x), math.floor(y)) == nm for x, y in zip(lat, lon)])
        c = (lon[m] - tp[3]) / scl[0] - 0.5; r = (tp[4] - lat[m]) / scl[1] - 0.5
        c0 = np.clip(np.floor(c).astype(int), 0, a.shape[1] - 2); r0 = np.clip(np.floor(r).astype(int), 0, a.shape[0] - 2); u = np.clip(c - c0, 0, 1); v = np.clip(r - r0, 0, 1)
        out[m] = a[r0, c0] * (1 - u) * (1 - v) + a[r0, c0 + 1] * u * (1 - v) + a[r0 + 1, c0] * (1 - u) * v + a[r0 + 1, c0 + 1] * u * v
    return out
from numpy.lib.stride_tricks import sliding_window_view as sw
rmax = lambda a, h: sw(np.pad(a, h, mode="edge"), 2 * h + 1).max(1)
rmin = lambda a, h: sw(np.pad(a, h, mode="edge"), 2 * h + 1).min(1)
se = g["se"]; KB = K0 - 1.0   # km 2997 からつなぐ
kmE = np.arange(int(round((KB - 1.0) / se)), int(round(KMAX / se)) + 1) * se
pts = [ll(k) if k > K0 else (np.interp(k, np.arange(len(sh["lon"])) * sh["st"], sh["lon"]), np.interp(k, np.arange(len(sh["lat"])) * sh["st"], sh["lat"])) for k in kmE]
el = dem(np.array([p[1] for p in pts]), np.array([p[0] for p in pts]))
H = max(1, int(round(800 / 2 / (se * 1000)))); fil = rmax(rmin(rmin(rmax(el, H), H), H), H)
W = max(1, int(round(100 / (se * 1000)))); w = (W + 1 - np.abs(np.arange(-W, W + 1))).astype(float); w /= w.sum()
sm = np.convolve(np.pad(fil, W, mode="edge"), w, mode="valid")
old = np.array(g["el"]); j0 = int(round(kmE[0] / se))
oldE = np.interp(kmE, np.arange(len(old)) * se, old)
wt = np.clip((kmE - KB) / (K0 - KB), 0, 1); new = oldE * (1 - wt) + sm * wt
new[kmE > (len(old) - 1) * se] = sm[kmE > (len(old) - 1) * se]
elev = list(old[:j0]) + list(new)
print(f"標高 (km {K0:.0f} から先): {new[wt > 0].min():.0f}〜{new[wt > 0].max():.0f} m、今までとの差 最大 {np.abs(new - oldE)[kmE <= (len(old) - 1) * se].max():.1f} m")

# ---- 書き出し ----
def deltas(a, k):
    q = [round(v * k) for v in a]; return [q[0]] + [q[i] - q[i - 1] for i in range(1, len(q))]
def put(path, key, arr):
    src = open(path, encoding="utf-8").read(); a = src.index(f" {key}:[") if f" {key}:[" in src else src.index(f"{key}:[")
    b = src.index("]", a); start = src.index("[", a)
    return src[:start + 1] + ",".join(map(str, arr)) + src[b:]
NOTE = " km 2998 から先 (Adelaide) は tools/fix_adelaide_tail.py で実際のルート (Port Wakefield Rd → Main North Rd → Hackney Rd → Dequetteville Tce → Victoria Park) に合わせ直した。"
for path, la, lo, el_ in [(os.path.join(ROOT, "js", "data", "route-shape.js"), sLat, sLon, None), (os.path.join(ROOT, "js", "data", "route-geo.js"), gLat, gLon, elev)]:
    for key, arr in [("lat", deltas(la, 1e5)), ("lon", deltas(lo, 1e5))] + ([("elev", deltas(el_, 10))] if el_ is not None else []):
        txt = put(path, key, arr); open(path, "w", encoding="utf-8").write(txt)
    src = open(path, encoding="utf-8").read()
    if NOTE not in src: src = src.replace(" */", NOTE + " */", 1)
    open(path, "w", encoding="utf-8").write(src)
    print(f"書き出し: {os.path.relpath(path, ROOT)} (位置 {len(la)} 点{'' if el_ is None else f'、標高 {len(el_)} 点'})")
print(f"ゴール (ボタン) の位置: {town_ll(fin)[1]:.5f}, {town_ll(fin)[0]:.5f}")
