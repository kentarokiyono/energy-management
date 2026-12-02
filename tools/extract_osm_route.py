#!/usr/bin/env python3
"""OSM の全データ (Geofabrik の australia-latest.osm.pbf) から、ルート沿いだけを切り出す → 小さい JSON (数 MB)
 あなたの PC で回して、できたファイルを送る (またはリポジトリの tools/real-cache/route-anchors/ に置く)。Overpass より確実で、全区間がそろう

 手順 (Windows / Mac / Linux):
  1. https://download.geofabrik.de/australia-oceania/australia-latest.osm.pbf を落とす (約 1 GB)
  2. pip install osmium numpy
  3. python3 tools/extract_osm_route.py australia-latest.osm.pbf  (リポジトリの中で。数分〜十数分)
  4. できた tools/real-cache/route-anchors/osm_route_corridor.json を送る
 切り出すもの (道の線 js/data/route-shape.js から --width m 以内。既定 800 m):
  ・名前のある川・クリーク (waterway)、鉄道 (railway=rail): 橋・踏切の位置 → km の基準点 (tools/find_route_anchors.py)
  ・車道 (highway=*) と、その属性 (名前・番号・路面・車線・制限速度・橋・切り通し): 交差点の基準点、道路の属性
  形式は Overpass の出力と同じ ({"elements": [{"type": "way", "id", "tags", "geometry": [{"lat","lon"}…]}]})
"""
import json, math, os, subprocess, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if len(sys.argv) < 2 or sys.argv[1] in ("-h", "--help"): print(__doc__); sys.exit(0)
PBF = sys.argv[1]; WIDTH = float(sys.argv[sys.argv.index("--width") + 1]) if "--width" in sys.argv else 800.0
OUT = os.path.join(ROOT, "tools", "real-cache", "route-anchors", "osm_route_corridor.json"); os.makedirs(os.path.dirname(OUT), exist_ok=True)
try: import osmium
except ImportError: raise SystemExit("pip install osmium が要ります")

S = json.loads(subprocess.run(["node", "-e", 'const fs=require("fs"),vm=require("vm"),b={};vm.runInNewContext(fs.readFileSync("js/data/route-shape.js","utf8").replace("const ROUTE_SHAPE","this.S"),b);const u=(d)=>{let v=0;return d.map(x=>(v+=x)/1e5);};process.stdout.write(JSON.stringify({la:u(b.S.lat),lo:u(b.S.lon)}))'],
                              cwd=ROOT, check=True, capture_output=True, text=True, shell=os.name == "nt").stdout)
la, lo = np.array(S["la"]), np.array(S["lo"])
CELL = 0.02   # 約 2 km の升目に道の線の点を入れておく
grid = {}
for i in range(len(la)): grid.setdefault((int(math.floor(la[i] / CELL)), int(math.floor(lo[i] / CELL))), []).append(i)


def near(lat, lon):
    a, b = int(math.floor(lat / CELL)), int(math.floor(lon / CELL)); c = math.cos(math.radians(lat))
    for da in (-1, 0, 1):
        for db in (-1, 0, 1):
            for i in grid.get((a + da, b + db), ()):
                if math.hypot((la[i] - lat) * 110574, (lo[i] - lon) * 111320 * c) < WIDTH: return True
    return False


KEEP = ("name", "ref", "highway", "surface", "lanes", "maxspeed", "bridge", "tunnel", "cutting", "embankment", "layer", "waterway", "railway", "oneway", "width", "smoothness", "bridge:name")


class H(osmium.SimpleHandler):
    def __init__(s): super().__init__(); s.out = []; s.n = 0
    def way(s, w):
        t = w.tags; s.n += 1
        if s.n % 2000000 == 0: print(f"  {s.n:,} 本目…", file=sys.stderr, flush=True)
        want = ("waterway" in t and "name" in t) or t.get("railway") == "rail" or "highway" in t
        if not want: return
        try: pts = [(n.lat, n.lon) for n in w.nodes]
        except osmium.InvalidLocationError: return
        if not any(near(a, b) for a, b in pts[::max(1, len(pts) // 50)] + [pts[-1]]): return
        if "highway" in t and not ("waterway" in t or t.get("railway") == "rail") and t.get("highway") in ("footway", "path", "cycleway", "steps", "pedestrian", "bridleway", "corridor", "proposed", "construction"): return
        s.out.append({"type": "way", "id": w.id, "tags": {k: t[k] for k in KEEP if k in t}, "geometry": [{"lat": round(a, 7), "lon": round(b, 7)} for a, b in pts]})


h = H(); print("読み込み中 (数分〜十数分)…", file=sys.stderr)
h.apply_file(PBF, locations=True, idx="flex_mem")
json.dump({"generator": "tools/extract_osm_route.py", "source": os.path.basename(PBF), "width_m": WIDTH, "elements": h.out}, open(OUT, "w"))
kinds = {"川・クリーク": sum("waterway" in e["tags"] for e in h.out), "鉄道": sum(e["tags"].get("railway") == "rail" for e in h.out), "車道": sum("highway" in e["tags"] for e in h.out)}
print(f"書き出し: {OUT} ({os.path.getsize(OUT) / 1048576:.1f} MB)  " + "・".join(f"{k} {v:,}" for k, v in kinds.items()))
