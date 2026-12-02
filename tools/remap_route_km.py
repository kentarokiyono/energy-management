#!/usr/bin/env python3
"""ルートの位置と公式 km (Route Notes) の対応を作り直す → js/data/route-shape.js・route-geo.js の位置、天気の地点の km

 これまで: 道の線を js/data.js の町・CS の座標で公式 km に合わせていた。その座標が粗く (Katherine CS は計量所でなく町の中心で約 7 km 手前)、
          区間全体が引き伸ばされて、場所によって最大 5〜7 km ずれていた
 これから: 道の線 (route-shape の形、OSM / OSRM) の上の距離を、ノートに載っている交差点・分岐で公式 km に合わせる。
          基準点は tools/route-km-anchors.json (ノートの交差点・国道の分岐の位置: OSRM の道路名で線上に探したもの、CS1 計量所は fetch_osm_towns.py の点)。
          道の線を作り直すたび (fetch_route_shape.py の後) に 1 回だけ回す (繰り返すと 100 m ごとの点を取り直すぶん形が少しずつなまる)
 使い方: python3 tools/remap_route_km.py --anchors tools/route-km-anchors.json [--dry]
        そのあと python3 tools/fetch_dem30.py (標高を新しい km で取り直す。タイルは保存済み)
 書き換えるもの: js/data/route-shape.js (100 m ごとの位置)、js/data/route-geo.js (500 m ごとの位置。標高は fetch_dem30.py で)、
                js/data/weather-2025.js・weather-hist-fine.bin・weather-hist.js の地点の km (位置はそのまま、km の値だけ)
"""
import json, os, re, struct, subprocess, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = {}; it = iter(sys.argv[1:])
for x in it:
    if x in ("-h", "--help"): print(__doc__); sys.exit(0)
    if x == "--dry": A["dry"] = True
    elif x.startswith("--"): A[x[2:]] = next(it)
if "anchors" not in A: raise SystemExit("--anchors が要ります")


def node(js): return json.loads(subprocess.run(["node", "-e", js], cwd=ROOT, check=True, capture_output=True, text=True).stdout)
U = 'const u=(d)=>{let v=0;return d.map(x=>(v+=x)/1e5);};'
S = node('const fs=require("fs"),vm=require("vm"),b={};vm.runInNewContext(fs.readFileSync("js/data/route-shape.js","utf8").replace("const ROUTE_SHAPE","this.S"),b);' + U + 'process.stdout.write(JSON.stringify({st:b.S.step,la:u(b.S.lat),lo:u(b.S.lon)}))')
la, lo, st = np.array(S["la"]), np.array(S["lo"]), S["st"]; TOTAL = round((len(la) - 1) * st, 4)


def hav(a1, o1, a2, o2):
    a1, o1, a2, o2 = map(np.radians, (a1, o1, a2, o2)); return 2 * 6371000 * np.arcsin(np.sqrt(np.sin((a2 - a1) / 2) ** 2 + np.cos(a1) * np.cos(a2) * np.sin((o2 - o1) / 2) ** 2))


cum = np.concatenate([[0], np.cumsum(hav(la[:-1], lo[:-1], la[1:], lo[1:]))]) / 1000   # 道の線の上の距離 [km]


def proj(lat, lon):   # 点 → 線の上の距離 (近い頂点の前後で線分に投影)
    d = hav(la, lo, lat, lon); i = int(np.argmin(d)); best = (cum[i], d[i])
    for j in (i - 1, i):
        if j < 0 or j + 1 >= len(la): continue
        for t in np.linspace(0, 1, 21):
            a, b = la[j] + (la[j + 1] - la[j]) * t, lo[j] + (lo[j + 1] - lo[j]) * t; e = hav(a, b, lat, lon)
            if e < best[1]: best = (cum[j] + (cum[j + 1] - cum[j]) * t, e)
    return best


# 基準点: 必ず通す点 (始点・終点・exact) と、誤差のある点 (ノートの km は整数が多い: ±0.5 km)
obs = []   # (公式 km, 線の上の距離 km, 必ず通すか, 名前)
for a in json.load(open(A["anchors"])):   # [{km, lat, lon, name, src, exact}] 位置で持つ (線を作り直しても同じ場所に投影できる)
    s_, e = proj(a["lat"], a["lon"])
    if e > 300: print(f"  注意: 基準点 {a['km']} km ({a['name']}) が線から {e:.0f} m 離れている"); continue
    obs.append((float(a["km"]), float(s_), bool(a.get("exact")), a["name"]))
obs += [(0.0, 0.0, True, "始点"), (TOTAL, float(cum[-1]), True, "終点")]
# 当てはめ: 公式 km = 線の上の距離の折れ線 (節は 25 km ごと + 必ず通す点)。誤差のある点を最小二乗で、曲がり (縮尺の変化) を小さく、必ず通す点は通す。
# 外れ (1.5 km を超える) は除いてやり直す
SIG = 0.5; knots = sorted(set([0.0, float(cum[-1])] + [o[1] for o in obs if o[2]] + list(np.arange(25.0, cum[-1], 25.0))))
kn = [knots[0]]
for x in knots[1:]:
    if x - kn[-1] > 1.0: kn.append(x)
    elif any(abs(x - o[1]) < 1e-9 for o in obs if o[2]): kn[-1] = x
kn = np.array(kn); nk = len(kn); use = [True] * len(obs)
def basis(x):
    j = int(np.clip(np.searchsorted(kn, x) - 1, 0, nk - 2)); t = (x - kn[j]) / (kn[j + 1] - kn[j]); r = np.zeros(nk); r[j] = 1 - t; r[j + 1] = t; return r
for rnd in range(5):
    M, y = [], []
    for (k, s_, ex, nm), u in zip(obs, use):
        if not u: continue
        w = 1000.0 if ex else 1 / SIG; M.append(basis(s_) * w); y.append(k * w)
    for j in range(1, nk - 1):   # 縮尺の変化 (隣の区間の傾きの差) を小さく: 25 km で 0.5 km 程度の曲がりと同じ重み
        h0, h1 = kn[j] - kn[j - 1], kn[j + 1] - kn[j]; r = np.zeros(nk); r[j - 1] = 1 / h0; r[j] = -1 / h0 - 1 / h1; r[j + 1] = 1 / h1; M.append(r * 25 / SIG); y.append(0.0)
    v = np.linalg.lstsq(np.array(M), np.array(y), rcond=None)[0]
    res = [float(basis(s_) @ v - k) for (k, s_, ex, nm) in obs]
    drop = [i for i, (o, r_) in enumerate(zip(obs, res)) if use[i] and not o[2] and abs(r_) > 1.5]
    if not drop: break
    i = max(drop, key=lambda i: abs(res[i])); use[i] = False; print(f"  外れた基準点を除く: {obs[i][0]:.2f} km {obs[i][3][:40]} (ずれ {res[i]:+.2f} km)")
sl = np.diff(v) / np.diff(kn)
if not (sl.min() > 0.9 and sl.max() < 1.1): raise SystemExit(f"縮尺が不自然: {sl.min():.3f}〜{sl.max():.3f}")
print(f"基準点 {sum(use)} / {len(obs)} を使用 (必ず通す {sum(o[2] for o in obs)})。縮尺 {sl.min():.4f}〜{sl.max():.4f}")
print("  残りのずれ (公式 km との差): " + "  ".join(f"{o[0]:.0f}:{r_:+.2f}" for o, r_, u in zip(obs, res, use) if u and not o[2]))
rr = np.array([abs(r_) for o, r_, u in zip(obs, res, use) if u and not o[2]]); print(f"  誤差のある点の残りのずれ: 平均 {rr.mean():.2f} km・最大 {rr.max():.2f} km" if len(rr) else "")
K, Sx = v, kn
arc = lambda k: np.interp(k, K, Sx)            # 公式 km → 線の上の距離
offk = lambda s: np.interp(s, Sx, K)           # 線の上の距離 → 公式 km
old = np.arange(len(la)) * st; shift = offk(cum) - old
print(f"今までとの差 (同じ場所の km): 最大 {abs(shift).max():.2f} km (公式 {old[np.argmax(abs(shift))]:.1f} km 付近)、平均の大きさ {abs(shift).mean():.2f} km")
if A.get("dry"): sys.exit(0)


def at(k):   # 公式 km → 位置
    s = arc(k); return np.interp(s, cum, la), np.interp(s, cum, lo)


def enc(v):   # 1e-5 度の差分
    q = np.rint(np.asarray(v) * 1e5).astype(np.int64); return ",".join(map(str, np.concatenate([[q[0]], np.diff(q)])))


ks = np.round(np.arange(len(la)) * st, 6); nla, nlo = at(ks)
p = os.path.join(ROOT, "js", "data", "route-shape.js"); src = open(p, encoding="utf-8").read()
src = re.sub(r"\n lat:\[[^\]]*\]", "\n lat:[" + enc(nla) + "]", src, count=1); src = re.sub(r"\n lon:\[[^\]]*\]", "\n lon:[" + enc(nlo) + "]", src, count=1)
src = src.replace(" 公式 km 0 から 100 m ごとの位置 (1e-5 度の差分)。", " 公式 km 0 から 100 m ごとの位置 (1e-5 度の差分)。km はノートの交差点・分岐で合わせた (tools/remap_route_km.py)。")
open(p, "w", encoding="utf-8").write(src)
g = node('const fs=require("fs"),vm=require("vm"),b={};vm.runInNewContext(fs.readFileSync("js/data/route-geo.js","utf8").replace("const ROUTE_GEO","this.G"),b);process.stdout.write(JSON.stringify({sp:b.G.stepPos,n:b.G.lat.length}))')
kg = np.round(np.arange(g["n"]) * g["sp"], 6); gla, glo = at(np.minimum(kg, TOTAL))
p = os.path.join(ROOT, "js", "data", "route-geo.js"); src = open(p, encoding="utf-8").read()
src = re.sub(r"\n lat:\[[^\]]*\]", "\n lat:[" + enc(gla) + "]", src, count=1); src = re.sub(r"\n lon:\[[^\]]*\]", "\n lon:[" + enc(glo) + "]", src, count=1)
src = src.replace(" 位置: OpenStreetMap の道路網 (OSRM で経路を取得, © OpenStreetMap contributors, ODbL)", " 位置: OpenStreetMap の道路網 (OSRM で経路を取得, © OpenStreetMap contributors, ODbL)。km はノートの交差点・分岐で合わせた (tools/remap_route_km.py)")
open(p, "w", encoding="utf-8").write(src)
print("書き出し: js/data/route-shape.js・route-geo.js (位置)")


# 天気の地点: 位置はそのまま、km の値を新しい対応で
def rekm(locs): return [[round(float(offk(proj(l[1], l[2])[0])), 2), l[1], l[2]] for l in locs]


p = os.path.join(ROOT, "js", "data", "weather-2025.js"); src = open(p, encoding="utf-8").read()
for key in ("loc", "locW"):
    m = re.search(r"\b" + key + r":(\[\[.*?\]\])", src)
    if m: src = src[:m.start(1)] + json.dumps(rekm(json.loads(m.group(1)))) + src[m.end(1):]
open(p, "w", encoding="utf-8").write(src)
p = os.path.join(ROOT, "js", "data", "weather-hist.js"); src = open(p, encoding="utf-8").read(); m = re.search(r"\bloc:(\[\[.*?\]\])", src)
if m: src = src[:m.start(1)] + json.dumps(rekm(json.loads(m.group(1)))) + src[m.end(1):]; open(p, "w", encoding="utf-8").write(src)
p = os.path.join(ROOT, "js", "data", "weather-hist-fine.bin"); b = open(p, "rb").read(); hl = struct.unpack("<I", b[4:8])[0]; head = json.loads(b[8:8 + hl]); body = b[8 + hl:]
head["locR"] = rekm(head["locR"]); head["locW"] = rekm(head["locW"])
hb = json.dumps(head, ensure_ascii=False, separators=(",", ":")).encode(); hb += b" " * ((-len(hb)) % 4)
open(p, "wb").write(b"WXF1" + struct.pack("<I", len(hb)) + hb + body)
print("書き出し: 天気の地点の km (weather-2025.js・weather-hist-fine.bin)。次に python3 tools/fetch_dem30.py")
