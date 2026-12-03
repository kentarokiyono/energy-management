#!/usr/bin/env python3
"""OSM の全データ (Geofabrik の australia-latest.osm.pbf) から、ルート沿いだけを切り出す → 小さい JSON (gzip で数 MB)
 あなたの PC で回して、できた .json.gz を送る (pbf そのものは送らなくてよい)。Overpass より確実で、全区間がそろう

 手順 (Windows / Mac / Linux。Node.js は要らない):
  1. https://download.geofabrik.de/australia-oceania/australia-latest.osm.pbf を落とす (約 1 GB。リポジトリの外に置いてよい)
  2. pip install osmium
  3. リポジトリのフォルダで: python tools/extract_osm_route.py <落とした pbf のパス>   (数分〜十数分)
  4. できた tools/real-cache/route-anchors/osm_route_corridor.json.gz を送る

 読み方 (メモリを食わないよう 3 回に分けて流し読み。pbf を丸ごと読み込まない):
  1 回目 (点): 道の線 (js/data/route-shape.js、100 m ごと) から --width m (既定 800 m) 以内の点の番号を集める
  2 回目 (線): その点を 1 つでも含む線のうち、残すもの: 名前のある川・クリーク (waterway)、鉄道 (railway=rail)、車道 (highway、歩道などは除く)
  3 回目 (点): 残した線の全部の点の位置 (線が帯の外へ出ても形が切れないように)
 出力の形は Overpass と同じ ({"elements": [{"type": "way", "id", "tags", "geometry": [{"lat","lon"}…]}]}): tools/find_route_anchors.py がそのまま読む
"""
import gzip, json, math, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if len(sys.argv) < 2 or sys.argv[1] in ("-h", "--help"): print(__doc__); sys.exit(0)
PBF = sys.argv[1]; WIDTH = float(sys.argv[sys.argv.index("--width") + 1]) if "--width" in sys.argv else 800.0
OUT = os.path.join(ROOT, "tools", "real-cache", "route-anchors", "osm_route_corridor.json"); os.makedirs(os.path.dirname(OUT), exist_ok=True)
try: import osmium
except ImportError: raise SystemExit("pip install osmium が要ります")

# 道の線 (1e-5 度の差分の並び) を Python だけで読む
src = open(os.path.join(ROOT, "js", "data", "route-shape.js"), encoding="utf-8").read()
def arr(key):
    v = 0; out = []
    for x in re.search(r"\b" + key + r":\[([^\]]*)\]", src).group(1).split(","):
        v += int(x); out.append(v / 1e5)
    return out
LA, LO = arr("lat"), arr("lon")
CELL = 0.02   # 約 2 km の升目 (WIDTH は 2 km 未満にすること)
grid = {}
for a, b in zip(LA, LO): grid.setdefault((int(math.floor(a / CELL)), int(math.floor(b / CELL))), []).append((a, b))
TH = WIDTH + 60   # 点は 100 m ごとなので、点と点の間の線までの距離ぶんの余裕


def near(lat, lon):
    i, j = int(math.floor(lat / CELL)), int(math.floor(lon / CELL)); c = math.cos(math.radians(lat)); t2 = TH * TH
    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            for a, b in grid.get((i + di, j + dj), ()):
                dx = (lon - b) * 111320 * c; dy = (lat - a) * 110574
                if dx * dx + dy * dy < t2: return True
    return False


KEEP = ("name", "ref", "highway", "surface", "lanes", "maxspeed", "bridge", "tunnel", "cutting", "embankment", "layer", "waterway", "railway", "oneway", "width", "smoothness", "bridge:name")
SKIP_HW = {"footway", "path", "cycleway", "steps", "pedestrian", "bridleway", "corridor", "proposed", "construction", "elevator", "platform"}


def wanted(t):
    if "waterway" in t and "name" in t: return True
    if t.get("railway") == "rail": return True
    return "highway" in t and t.get("highway") not in SKIP_HW


class P1(osmium.SimpleHandler):
    def __init__(s): super().__init__(); s.ids = set(); s.n = 0
    def node(s, n):
        s.n += 1
        if s.n % 20000000 == 0: print(f"  点 {s.n:,}…", file=sys.stderr, flush=True)
        if n.location.valid() and near(n.location.lat, n.location.lon): s.ids.add(n.id)


class P2(osmium.SimpleHandler):
    def __init__(s, ids): super().__init__(); s.ids = ids; s.ways = []
    def way(s, w):
        t = w.tags
        if not wanted(t): return
        refs = [nd.ref for nd in w.nodes]
        if any(r in s.ids for r in refs): s.ways.append((w.id, {k: t[k] for k in KEEP if k in t}, refs))


class P3(osmium.SimpleHandler):
    def __init__(s, ids): super().__init__(); s.ids = ids; s.loc = {}
    def node(s, n):
        if n.id in s.ids and n.location.valid(): s.loc[n.id] = (round(n.location.lat, 7), round(n.location.lon, 7))


print(f"1/3 ルート沿いの点 (幅 {WIDTH:.0f} m)…", file=sys.stderr); h1 = P1(); h1.apply_file(PBF, locations=False); print(f"  {len(h1.ids):,} 点", file=sys.stderr)
print("2/3 川・鉄道・車道の線…", file=sys.stderr); h2 = P2(h1.ids); h2.apply_file(PBF, locations=False); print(f"  {len(h2.ways):,} 本", file=sys.stderr)
need = set(r for _, _, refs in h2.ways for r in refs); del h1
print(f"3/3 線の形 ({len(need):,} 点)…", file=sys.stderr); h3 = P3(need); h3.apply_file(PBF, locations=False)
els = [{"type": "way", "id": wid, "tags": tags, "geometry": [{"lat": h3.loc[r][0], "lon": h3.loc[r][1]} for r in refs if r in h3.loc]} for wid, tags, refs in h2.ways]
doc = {"generator": "tools/extract_osm_route.py", "source": os.path.basename(PBF), "license": "© OpenStreetMap contributors, ODbL", "width_m": WIDTH, "elements": els}
json.dump(doc, open(OUT, "w"), separators=(",", ":"))
with open(OUT, "rb") as fi, gzip.open(OUT + ".gz", "wb") as fo: fo.write(fi.read())
kinds = {"川・クリーク": sum("waterway" in e["tags"] for e in els), "鉄道": sum(e["tags"].get("railway") == "rail" for e in els), "車道": sum("highway" in e["tags"] for e in els)}
print(f"書き出し: {OUT}.gz ({os.path.getsize(OUT + '.gz') / 1048576:.1f} MB) ← これを送る  " + "・".join(f"{k} {v:,}" for k, v in kinds.items()))
