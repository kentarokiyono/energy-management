#!/usr/bin/env python3
"""公式 km (Route Notes) の基準点を道の線の上に探す → tools/route-km-anchors.json (tools/remap_route_km.py が使う)

 A. 交差点・国道の分岐: ノートの km と道路名 → OSRM の nearest (道の線の点の近くの道路名) で、その道路が線に接する場所
 B. 橋 (川・クリーク) と鉄道: OpenStreetMap の川・鉄道の線が道の線と交わる点。tools/extract_osm_route.py で OSM の全データから切り出した
    tools/real-cache/route-anchors/osm_route_corridor.json があればそれ (全区間)、無ければ Overpass (途中で切れやすい) → 名前の合うノートの行 (「… Creek Bridge」など)
 C. 正確な点: CS1 計量所の入口 (fetch_osm_towns.py の設定)・Tennant Creek の Kathleen Street (町の経路で使う交差点)
 ノートの km は多くが整数 (±0.5 km) なので、A・B は「誤差のある点」(exact: false)、C は必ず通す点 (exact: true)。
 remap_route_km.py は誤差のある点を最小二乗でならし、必ず通す点は通す
 使い方: python3 tools/find_route_anchors.py [--no-osm]   (取得したものは tools/real-cache/route-anchors/ に保存。Overpass は途中で切れやすいので何度でも続きから)
 道の線は js/data/route-shape.js (形だけを使う。km の値は照合の目安)
"""
import json, os, re, subprocess, sys, time, urllib.request, urllib.parse
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", "real-cache", "route-anchors"); os.makedirs(CACHE, exist_ok=True)
NO_OSM = "--no-osm" in sys.argv
if "-h" in sys.argv or "--help" in sys.argv: print(__doc__); sys.exit(0)


def node(js): return json.loads(subprocess.run(["node", "-e", js], cwd=ROOT, check=True, capture_output=True, text=True).stdout)
S = node('const fs=require("fs"),vm=require("vm"),b={};vm.runInNewContext(fs.readFileSync("js/data/route-shape.js","utf8").replace("const ROUTE_SHAPE","this.S"),b);const u=(d)=>{let v=0;return d.map(x=>(v+=x)/1e5);};process.stdout.write(JSON.stringify({st:b.S.step,la:u(b.S.lat),lo:u(b.S.lon)}))')
RN = node('const fs=require("fs"),vm=require("vm"),b={};vm.runInNewContext(fs.readFileSync("js/data/route-2025.js","utf8").replace(/const (\\w+)=/g,"this.$1="),b);process.stdout.write(JSON.stringify(b.RN_ROWS))')
la, lo, st = np.array(S["la"]), np.array(S["lo"]), S["st"]; kmNow = np.arange(len(la)) * st


def get_json(url, path, data=None, tries=2):
    if os.path.exists(path): return json.load(open(path))
    for t in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": "route-anchor-tool/1.0"})
            d = json.loads(urllib.request.urlopen(req, timeout=90).read())
            if isinstance(d, dict) and "remark" in d and not d.get("elements"): raise RuntimeError(d["remark"][:80])
            json.dump(d, open(path + ".part", "w")); os.replace(path + ".part", path); return d
        except Exception as e:
            print(f"  再試行 {t}: {os.path.basename(path)} {e}", file=sys.stderr); time.sleep(5 * (t + 1))
    return None


out = [{"km": 321.8, "lat": -14.4817259, "lon": 132.3236386, "name": "Katherine CS1 計量所の入口", "src": "fetch_osm_towns.py", "exact": True}]

# ---- A. 交差点・国道の分岐 (OSRM の道路名) ----
FEAT = [(223.0, r"Kakadu"), (587.0, r"Carpentaria"), (623.0, r"Buchan"), (961.0, r"Barkly"), (987.62, r"^Kathleen Street"), (1427.0, r"Plenty"), (1499.0, r"Ross Highway"),
        (1694.0, r"Lasseter"), (2180.0, r"Hutchi")]
EXACT = {987.62}   # 町の経路 (fetch_osm_towns.py) で使った交差点
oc = os.path.join(CACHE, "osrm-nearest.json"); C = json.load(open(oc)) if os.path.exists(oc) else {}
def nearest(i):
    k = f"{la[i]:.5f},{lo[i]:.5f}"
    if k not in C:
        for t in range(5):
            try: C[k] = [[w["name"], w["distance"]] for w in json.load(urllib.request.urlopen(f"https://router.project-osrm.org/nearest/v1/driving/{lo[i]:.6f},{la[i]:.6f}?number=6", timeout=30))["waypoints"]]; break
            except Exception: time.sleep(2 * (t + 1))
        time.sleep(0.25)
    return C.get(k, [])
for nk, rx in FEAT:
    i0 = int(np.argmin(abs(kmNow - nk))); best = None
    for i in range(max(0, i0 - 60), min(len(la), i0 + 61)):
        for nm, d in nearest(i):
            if re.search(rx, nm or "", re.I) and d < 40 and (best is None or d < best[1]): best = (i, d, nm)
    json.dump(C, open(oc, "w"))
    if best: out.append({"km": nk, "lat": round(float(la[best[0]]), 6), "lon": round(float(lo[best[0]]), 6), "name": best[2], "src": "OSRM nearest", "exact": nk in EXACT}); print(f"  交差点 {nk:8.2f} {best[2]} (いまの km {kmNow[best[0]]:.2f})")
    else: print(f"  交差点 {nk:8.2f} {rx}: 見つからない")

# ---- B. 橋・鉄道 (Overpass の川・鉄道の線との交点) ----
PBF_JSON = os.path.join(CACHE, "osm_route_corridor.json")
if not os.path.exists(PBF_JSON) and os.path.exists(PBF_JSON + ".gz"):   # 送ってもらった .json.gz をほどく
    import gzip; open(PBF_JSON, "wb").write(gzip.open(PBF_JSON + ".gz").read())   # tools/extract_osm_route.py (OSM の全データから切り出し) があれば Overpass は使わない
if not NO_OSM and not os.path.exists(PBF_JSON):
    pts = list(range(0, len(la), 5)); got = 0; tot = 0
    cov = {int(f[4:9]) for f in os.listdir(CACHE) if re.fullmatch(r"osm_\d{5}\.json", f)}   # 前に取った 150 点ずつの区画
    for c0 in range(0, len(pts), 60):
        seg = pts[max(0, c0 - 1):c0 + 60]; tot += 1
        if all((i // 150) * 150 in cov for i in range(c0, min(len(pts), c0 + 60))): got += 1; continue
        line = ",".join(f"{la[i]:.5f},{lo[i]:.5f}" for i in seg)
        q = f'[out:json][timeout:90];(way["waterway"]["name"](around:500,{line});way["railway"="rail"](around:300,{line}););out geom;'
        if get_json("https://overpass-api.de/api/interpreter", os.path.join(CACHE, f"osm60_{c0:05d}.json"), urllib.parse.urlencode({"data": q}).encode()) is not None: got += 1
    print(f"  Overpass: {got} / {tot} 区画")
if not NO_OSM:
    def xy(a, b): return np.stack([np.asarray(b) * 111320 * np.cos(np.radians(-23.0)), np.asarray(a) * 110574], -1)
    P = xy(la, lo); els = {}
    for f in os.listdir(CACHE):
        if f.startswith("osm"):
            for e in json.load(open(os.path.join(CACHE, f))).get("elements", []):
                if "geometry" in e: els[e["id"]] = e
    def cross(Q):
        r = []; qmin = Q.min(0) - 50; qmax = Q.max(0) + 50
        for i in np.where((np.maximum(P[:-1], P[1:]) >= qmin).all(1) & (np.minimum(P[:-1], P[1:]) <= qmax).all(1))[0]:
            a, b = P[i], P[i + 1]
            for j in range(len(Q) - 1):
                c, d = Q[j], Q[j + 1]; rr = b - a; s = d - c; den = rr[0] * s[1] - rr[1] * s[0]
                if abs(den) < 1e-9: continue
                t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den; u = ((c[0] - a[0]) * rr[1] - (c[1] - a[1]) * rr[0]) / den
                if 0 <= t <= 1 and 0 <= u <= 1: r.append((i, t))
        return r
    norm = lambda s: re.sub(r"[^a-z ]", "", s.lower()).replace(" river", "").replace(" creek", "").strip()
    bad = re.compile(r"t/o|roadhouse|cemetery|station|service|turn|camp ground|caravan|homestead|closed", re.I)
    used = set(); n0 = len(out)
    for e in els.values():
        tg = e.get("tags", {}); rail = tg.get("railway") == "rail"; nm = tg.get("name", "")
        if not rail and "waterway" not in tg: continue   # 車道は使わない (交差点は A の OSRM で)
        Q = xy([g["lat"] for g in e["geometry"]], [g["lon"] for g in e["geometry"]])
        for i, t in cross(Q):
            k = kmNow[i] + t * st
            if rail: cand = [r for r in RN if re.search(r"rail(way)? (bridge|crossing|line)|train tracks|level crossing", r[1], re.I) and abs(r[0] - k) < 4]
            else:
                key = norm(nm)
                if len(key) < 3: continue
                cand = [r for r in RN if key in norm(r[1]) and abs(r[0] - k) < 4 and not bad.search(r[1]) and (re.search(r"bridge", r[1], re.I) or norm(r[1]).startswith(key))]
            if not cand: continue
            r = min(cand, key=lambda r: abs(r[0] - k)); key2 = (r[0], r[1][:30])
            if key2 in used: continue
            used.add(key2); a, b = la[i] + (la[i + 1] - la[i]) * t, lo[i] + (lo[i + 1] - lo[i]) * t
            out.append({"km": float(r[0]), "lat": round(float(a), 6), "lon": round(float(b), 6), "name": ("鉄道" if rail else nm) + " | " + r[1][:40], "src": "OSM crossing", "exact": False})
    print(f"  橋・鉄道: {len(out) - n0} か所")
out.sort(key=lambda a: a["km"])
json.dump(out, open(os.path.join(ROOT, "tools", "route-km-anchors.json"), "w"), ensure_ascii=False, indent=1)
print(f"書き出し: tools/route-km-anchors.json ({len(out)} 点、必ず通す {sum(a['exact'] for a in out)})")
