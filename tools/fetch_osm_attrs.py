#!/usr/bin/env python3
"""OSM の道路の属性 → js/data/route-osm-attrs.js と、ルートノートとの食い違いの一覧 tools/osm-conflicts.md

 手元の PC で 1 回動かす (Overpass API に問い合わせる。クラウドの作業環境からはつながらないため):
   python3 tools/fetch_osm_attrs.py            (キャッシュ: tools/real-cache/。途中で止まっても続きから)
 必要: Python 3.8 以上 (追加のライブラリは不要)。所要: 数分〜20 分ほど (Overpass の混み具合による)

 1. OSRM で Darwin → Adelaide の道を取り (tools/fetch_route_shape.py と同じ経由点・同じ km の合わせ方)、道の上の OSM の点 (node) の番号を得る
 2. Overpass で、その点を含む道 (way) の属性と、点の属性を取る
    ・道の区間ごと: 車線の数 lanes・幅 width・路面 surface・橋 bridge・制限速度 maxspeed・道の種類 highway
    ・点: 踏切 (railway=level_crossing)・キャトルグリッド (barrier=cattle_grid)・信号 (highway=traffic_signals)
    ・脇道: ルートの道ではないのに、ルートの点につながっている道 (左右・名前・種類)
 3. ルートノート (js/data/route-2025.js) と比べ、食い違う所を tools/osm-conflicts.md に書く (ゲームにはまだ使わない。承認してから)
 書き出し: js/data/route-osm-attrs.js (OSM_ATTRS = {seg:[[km0,km1,{...}]], pts:[[km,種類,...]], side:[[km,左右,名前,種類]]})
 データ: © OpenStreetMap contributors, ODbL
"""
import json, math, os, re, sys, time, urllib.request, urllib.parse, hashlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", "real-cache")
os.makedirs(CACHE, exist_ok=True)
UA = {"User-Agent": "bwsc-sim-data-tool/1.0 (route attributes)"}
OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]

def cached(name, fn):
    p = os.path.join(CACHE, name)
    if os.path.exists(p):
        return json.load(open(p, encoding="utf-8"))
    d = fn(); json.dump(d, open(p, "w", encoding="utf-8")); return d

def http_json(url, data=None, timeout=200):
    req = urllib.request.Request(url, data=data, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)

def overpass(q, name):
    def run():
        for k in range(10):
            ep = OVERPASS[k % len(OVERPASS)]
            try:
                return http_json(ep, urllib.parse.urlencode({"data": q}).encode())
            except Exception as e:
                print(f"  再試行 {k + 1} ({ep.split('/')[2]}): {e}", file=sys.stderr); time.sleep(min(90, 10 * (k + 1)))
        raise SystemExit("Overpass に問い合わせできません。時間をおいて、もう一度動かしてください (取れた分はキャッシュに残っています)")
    return cached(name, run)

def hav(a, b):
    R = 6371008.8; la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))

# ---- 1. 道と点の番号 (OSRM) ----
src = open(os.path.join(ROOT, "js", "data.js"), encoding="utf-8").read()
ROUTE = [(m.group(1), float(m.group(2)), float(m.group(3)), float(m.group(4)))
         for m in re.finditer(r'name:"([^"]+)",\s*km:([\d.]+),\s*elev:[\d.]+,\s*lat:([-\d.]+),\s*lon:([-\d.]+)', src)]
VIA = ["Darwin", "Katherine", "Tennant Creek", "Alice Springs", "Coober Pedy", "Port Augusta", "Adelaide Victoria Park"]
wps = [r for r in ROUTE if any(r[0].startswith(v) for v in VIA)]
TOTAL = ROUTE[-1][1]
coords = ";".join(f"{w[3]},{w[2]}" for w in wps)
url = f"https://router.project-osrm.org/route/v1/driving/{coords}?overview=full&geometries=geojson&annotations=nodes&steps=false&continue_straight=true"
d = cached("osrm_nodes_" + hashlib.sha1(url.encode()).hexdigest()[:10] + ".json", lambda: http_json(url))
rt = d["routes"][0]
line = [(c[1], c[0]) for c in rt["geometry"]["coordinates"]]
nodes = []
for i, leg in enumerate(rt["legs"]):
    ns = leg["annotation"]["nodes"]
    nodes += ns if i == 0 else ns[1:]
cum = [0.0]
for a, b in zip(line, line[1:]): cum.append(cum[-1] + hav(a, b))
anchors, j0 = [], 0
for w in wps:
    best, bj = 1e18, j0
    for j in range(j0, len(line)):
        dd = hav((w[2], w[3]), line[j])
        if dd < best: best, bj = dd, j
        if cum[j] - cum[j0] > 900000: break
    anchors.append((min(w[1], TOTAL), cum[bj])); j0 = bj
anchors[0] = (0.0, 0.0); anchors[-1] = (TOTAL, cum[-1])
def to_km(dist):   # 道の上の距離 [m] → 公式 km
    for (k0, d0), (k1, d1) in zip(anchors, anchors[1:]):
        if dist <= d1: return k0 + (k1 - k0) * (dist - d0) / max(1e-9, d1 - d0)
    return TOTAL
print(f"道: {len(line)} 点・OSM の点 {len(nodes)} 個")
if len(nodes) != len(line):
    print(f"  (点の数と線の点の数が違う: {len(nodes)} / {len(line)}。位置は Overpass の点の座標で合わせる)")
node_km = {}
if len(nodes) == len(line):
    for n, dist in zip(nodes, cum): node_km.setdefault(n, round(to_km(dist), 3))

# ---- 2. Overpass (点 1500 個ずつ) ----
uniq = list(dict.fromkeys(nodes))
ways, ntags, ncoord = {}, {}, {}
B = 1500
for k in range(0, len(uniq), B):
    ids = ",".join(map(str, uniq[k:k + B]))
    q = f"[out:json][timeout:180];node(id:{ids})->.n;.n out;way(bn.n)[highway]->.w;.w out body geom;"
    r = overpass(q, f"ovp_{k // B:04d}_{hashlib.sha1(ids.encode()).hexdigest()[:8]}.json")
    for e in r.get("elements", []):
        if e["type"] == "node":
            ncoord[e["id"]] = (e["lat"], e["lon"])
            if e.get("tags"): ntags[e["id"]] = e["tags"]
        elif e["type"] == "way":
            ways[e["id"]] = e
    print(f"  Overpass {min(k + B, len(uniq))}/{len(uniq)} 点", flush=True)
time.sleep(0)
if not node_km:   # 位置で km を決める (線に沿って進みながら近い点)
    j = 0
    for n in nodes:
        c = ncoord.get(n)
        if not c: continue
        best, bj = 1e18, j
        for jj in range(max(0, j - 5), min(len(line), j + 400)):
            dd = hav(c, line[jj])
            if dd < best: best, bj = dd, jj
        j = bj; node_km.setdefault(n, round(to_km(cum[bj]), 3))

# 区間ごとの道 (連続する 2 点を両方含む道)
pair_way = {}
for w in ways.values():
    ns = w.get("nodes", [])
    for a, b in zip(ns, ns[1:]):
        pair_way[(a, b)] = w["id"]; pair_way[(b, a)] = w["id"]
route_ways, segs = set(), []
KEYS = ("highway", "lanes", "width", "surface", "bridge", "maxspeed", "name", "ref", "oneway")
for a, b in zip(nodes, nodes[1:]):
    wid = pair_way.get((a, b))
    if wid is None or a not in node_km or b not in node_km: continue
    route_ways.add(wid)
    t = {k: v for k, v in ways[wid].get("tags", {}).items() if k in KEYS}
    k0, k1 = node_km[a], node_km[b]
    if segs and segs[-1][2] == t and abs(segs[-1][1] - k0) < 0.05: segs[-1][1] = k1
    else: segs.append([k0, k1, t])

# 点の属性
pts = []
for n, t in ntags.items():
    if n not in node_km: continue
    if t.get("railway") == "level_crossing": pts.append([node_km[n], "rail"])
    if t.get("barrier") == "cattle_grid": pts.append([node_km[n], "grid"])
    if t.get("highway") == "traffic_signals": pts.append([node_km[n], "signal"])
pts.sort()

# 脇道: ルートの道ではない道が、ルートの点につながっている所。左右は進む向きとの外積で
side = []
route_nodes = set(nodes)
idx = {n: i for i, n in enumerate(nodes)}
for w in ways.values():
    if w["id"] in route_ways: continue
    ns, geom = w.get("nodes", []), w.get("geometry", [])
    for i, n in enumerate(ns):
        if n not in route_nodes or n not in node_km: continue
        j = idx[n]; p0 = ncoord.get(nodes[max(0, j - 1)]); p1 = ncoord.get(nodes[min(len(nodes) - 1, j + 1)])
        q = geom[i + 1] if i + 1 < len(geom) else (geom[i - 1] if i > 0 else None)
        if not (p0 and p1 and q): continue
        cx = (p1[1] - p0[1]) * (q["lat"] - p0[0]) - (p1[0] - p0[0]) * (q["lon"] - p0[1])
        t = w.get("tags", {})
        side.append([node_km[n], "L" if cx > 0 else "R", t.get("name", ""), t.get("highway", "")])
side.sort()

out = os.path.join(ROOT, "tools", "osm-raw", "route-osm-attrs.raw.js")   # km はまだ 7 都市だけで合わせたもの (tools/fit_km.py がノートに合わせる)
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, "w", encoding="utf-8") as f:
    f.write('"use strict";\n/* OSM の道路の属性 (tools/fetch_osm_attrs.py が作成。© OpenStreetMap contributors, ODbL)\n'
            ' seg: [km0, km1, {highway, lanes, width, surface, bridge, maxspeed, name, ref, oneway}]・pts: [km, rail|grid|signal]・side: [km, L|R, 名前, 種類] */\n')
    f.write("const OSM_ATTRS=" + json.dumps({"seg": [[round(a, 3), round(b, 3), t] for a, b, t in segs], "pts": pts, "side": side}, ensure_ascii=False, separators=(",", ":")) + ";\n")
print("書き出し:", out, os.path.getsize(out) // 1024, "KB")
# ---- 3. km をルートノートに合わせ (js/data/route-osm-attrs.js・route-shape.js)、食い違いを tools/osm-conflicts.md に ----
import subprocess
for t in ("fit_km.py", "osm_conflicts.py"): subprocess.run([sys.executable, os.path.join(ROOT, "tools", t)], check=True)
print("終わり。tools/osm-raw/route-osm-attrs.raw.js と tools/osm-conflicts.md を送ってください (またはコミット)。")
print("  (道の形を作り直したので、建物・土地の種類も: python3 tools/fetch_buildings.py && python3 tools/fetch_landcover.py)")
