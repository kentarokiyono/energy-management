#!/usr/bin/env python3
"""ルートと交わる道路・鉄道 (Overture Maps Foundation の transportation/segment: OpenStreetMap ほか, ODbL)
 → js/data/route-crossings.js

 道 (km 2998 まで js/data/route-shape.js・その先は tools/real-cache/adelaide-tail/line.json: ゲームの道と同じ形) と
 交わる線を探し、交わる所の km・向き・高さの関係 (上を通る / 下を通る / 同じ高さ) を出す。
 高さ: Overture の level_rules (立体の段) と road_flags の is_bridge / is_tunnel。ルート側は交点の近くで道に平行な線から取る。
 使い方: python3 tools/fetch_crossings.py [km0 km1]   (既定 2900 3027。範囲の外の既存の行は残す。キャッシュ: tools/real-cache/overture/)
"""
import json, math, os, re, sys, urllib.request
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "tools", "real-cache", "overture"); os.makedirs(CACHE, exist_ok=True)
REL = "2026-11-18.0"
S3 = "https://overturemaps-us-west-2.s3.amazonaws.com/"
PFX = f"release/{REL}/theme=transportation/type=segment/"
COLS = ["id", "geometry", "bbox", "subtype", "class", "names", "road_flags", "rail_flags", "level_rules", "routes", "width_rules"]
KM0, KM1 = (float(sys.argv[1]), float(sys.argv[2])) if len(sys.argv) > 2 else (2900.0, 3027.0)
ROADS = {"motorway": "m", "trunk": "t", "primary": "p", "secondary": "s", "tertiary": "q",
         "motorway_link": "l", "trunk_link": "l", "primary_link": "l"}

# ---- 道 (緯度・経度・km) ----
src = open(os.path.join(ROOT, "js", "data", "route-shape.js"), encoding="utf-8").read()
def arr(name): return [int(x) for x in re.search(name + r":\[([-\d,]*)\]", src).group(1).split(",")]
LA, LO = np.cumsum(arr("lat")) / 1e5, np.cumsum(arr("lon")) / 1e5
STEP = float(re.search(r"step:([\d.]+)", src).group(1))
K = np.arange(len(LA)) * STEP
m = (K >= KM0 - 0.2) & (K < 2998)
RA, RO, RK = list(LA[m]), list(LO[m]), list(K[m])
TAIL = json.load(open(os.path.join(ROOT, "tools", "real-cache", "adelaide-tail", "line.json")))
for k, la, lo in TAIL:
    if k <= KM1 + 0.2: RA.append(la); RO.append(lo); RK.append(k)
RA, RO, RK = np.array(RA), np.array(RO), np.array(RK)
LAT0, LON0 = RA.mean(), RO.mean(); KX = 111320 * math.cos(math.radians(LAT0)); KY = 110540
def xy(lat, lon): return (np.asarray(lon) - LON0) * KX, (np.asarray(lat) - LAT0) * KY
RX, RY = xy(RA, RO)

def parts():
    import fsspec, pyarrow.parquet as pq, concurrent.futures as cf
    fs = fsspec.filesystem("https", client_kwargs={"trust_env": True})
    sp = os.path.join(CACHE, f"rgstats-seg-{REL}.json")
    if os.path.exists(sp): st = json.load(open(sp))
    else:
        keys, tok = [], None
        while True:
            u = S3 + "?list-type=2&prefix=" + PFX + (f"&continuation-token={urllib.request.quote(tok)}" if tok else "")
            body = urllib.request.urlopen(u).read().decode()
            keys += re.findall(r"<Key>([^<]*)", body); t = re.search(r"<NextContinuationToken>([^<]*)", body)
            if not t: break
            tok = t.group(1)
        def stats(k):
            md = pq.ParquetFile(fs.open(S3 + k, block_size=1 << 16)).metadata
            nm = [md.schema.column(i).path for i in range(md.num_columns)]; ix = [nm.index("bbox." + n) for n in ("xmin", "xmax", "ymin", "ymax")]
            return k, [[g] + [(md.row_group(g).column(i).statistics.min if j % 2 == 0 else md.row_group(g).column(i).statistics.max) for j, i in enumerate(ix)]
                       for g in range(md.num_row_groups)]
        with cf.ThreadPoolExecutor(16) as ex: st = dict(ex.map(stats, keys))
        json.dump(st, open(sp, "w"))
    out = []
    for k, v in st.items():
        for g, x0, x1, y0, y1 in v:
            if ((RO > x0 - 0.003) & (RO < x1 + 0.003) & (RA > y0 - 0.003) & (RA < y1 + 0.003)).any():
                p = os.path.join(CACHE, f"seg-{os.path.basename(k)[:10]}_{g}.parquet")
                if not os.path.exists(p):
                    pq.write_table(pq.ParquetFile(fs.open(S3 + k, block_size=8 << 20)).read_row_group(g, columns=COLS), p); print("  落とした:", p, flush=True)
                out.append(p)
    return out

def at_rules(rules, f, key="value"):
    """between [a,b] (線の割合) の規則で f の所の値"""
    for r in rules or []:
        b = r.get("between")
        if not b or b[0] - 1e-6 <= f <= b[1] + 1e-6: return r.get(key)
    return None
def level_at(row, f):
    lv = at_rules(row["level_rules"], f) or 0
    fl = []
    for r in row["road_flags"] or []:
        b = r.get("between")
        if not b or b[0] - 1e-6 <= f <= b[1] + 1e-6: fl += r.get("values") or []
    for r in row["rail_flags"] or []:
        b = r.get("between")
        if not b or b[0] - 1e-6 <= f <= b[1] + 1e-6: fl += r.get("values") or []
    if "is_bridge" in fl and lv <= 0: lv = max(lv, 1)
    if "is_tunnel" in fl and lv >= 0: lv = min(lv, -1)
    return lv, "is_bridge" in fl

def main():
    import pyarrow.parquet as pq
    from shapely import wkb
    files = parts(); print(f"Overture の区切り {len(files)} 個")
    x0, x1, y0, y1 = RO.min() - 0.003, RO.max() + 0.003, RA.min() - 0.003, RA.max() + 0.003
    segs = []
    for p in files:
        t = pq.read_table(p).to_pylist()
        for r in t:
            b = r["bbox"]
            if b["xmax"] < x0 or b["xmin"] > x1 or b["ymax"] < y0 or b["ymin"] > y1: continue
            if r["subtype"] == "rail":
                if r["class"] not in ("standard_gauge", "narrow_gauge", "light_rail", "tram", None): continue
                kind = "r"
            elif r["subtype"] == "road" and r["class"] in ROADS: kind = ROADS[r["class"]]
            else: continue
            g = wkb.loads(r["geometry"]); c = np.array(g.coords)
            X, Y = xy(c[:, 1], c[:, 0]); d = np.r_[0, np.cumsum(np.hypot(np.diff(X), np.diff(Y)))]
            segs.append((r, kind, X, Y, d))
    print(f"線 {len(segs)} 本")
    # 道の各区間と交わる所
    out = []
    from collections import defaultdict
    grid = defaultdict(list); G = 200.0
    for i in range(len(RX) - 1):
        for gx in range(int(min(RX[i], RX[i + 1]) // G), int(max(RX[i], RX[i + 1]) // G) + 1):
            for gy in range(int(min(RY[i], RY[i + 1]) // G), int(max(RY[i], RY[i + 1]) // G) + 1): grid[(gx, gy)].append(i)
    def route_hits(ax, ay, bx, by):
        c = set()
        for gx in range(int(min(ax, bx) // G), int(max(ax, bx) // G) + 1):
            for gy in range(int(min(ay, by) // G), int(max(ay, by) // G) + 1): c.update(grid.get((gx, gy), ()))
        for i in c:
            px, py, qx, qy = RX[i], RY[i], RX[i + 1], RY[i + 1]
            d1x, d1y, d2x, d2y = qx - px, qy - py, bx - ax, by - ay
            den = d1x * d2y - d1y * d2x
            if abs(den) < 1e-9: continue
            t = ((ax - px) * d2y - (ay - py) * d2x) / den; u = ((ax - px) * d1y - (ay - py) * d1x) / den
            if 0 <= t <= 1 and 0 <= u <= 1: yield i, t, u, den
    for r, kind, X, Y, d in segs:
        for j in range(len(X) - 1):
            for i, t, u, den in route_hits(X[j], Y[j], X[j + 1], Y[j + 1]):
                km = RK[i] + (RK[i + 1] - RK[i]) * t
                if km < KM0 or km > KM1: continue
                hr = math.atan2(RX[i + 1] - RX[i], RY[i + 1] - RY[i]); hc = math.atan2(X[j + 1] - X[j], Y[j + 1] - Y[j])
                ang = (hc - hr + math.pi) % (2 * math.pi) - math.pi   # 道の進む向きから時計回り (右へ +)
                f = (d[j] + (d[j + 1] - d[j]) * u) / max(d[-1], 1e-6)
                lv, br = level_at(r, f)
                ix, iy = RX[i] + (RX[i + 1] - RX[i]) * t, RY[i] + (RY[i + 1] - RY[i]) * t
                out.append(dict(km=km, ang=ang, kind=kind, lv=lv, br=br, x=ix, y=iy, hr=hr, id=r["id"],
                                name=(r["names"] or {}).get("primary") or "", ref=",".join(x.get("ref") or "" for x in (r["routes"] or []) if x.get("ref")),
                                w=at_rules(r["width_rules"], f)))
    # ルート側の高さ: 交点の近く (横 14 m・前後 25 m) で道に平行 (25° 以内) な線の段
    for o in out:
        best = None
        for r, kind, X, Y, d in segs:
            if r["id"] == o["id"] or kind in ("r",): continue
            for j in range(len(X) - 1):
                sx, sy = X[j + 1] - X[j], Y[j + 1] - Y[j]; L2 = sx * sx + sy * sy
                if L2 < 1: continue
                u = max(0, min(1, ((o["x"] - X[j]) * sx + (o["y"] - Y[j]) * sy) / L2))
                dist = math.hypot(X[j] + sx * u - o["x"], Y[j] + sy * u - o["y"])
                if dist > 14: continue
                dh = abs((math.atan2(sx, sy) - o["hr"] + math.pi / 2) % math.pi - math.pi / 2)
                if dh > 0.44: continue
                f = (d[j] + (d[j + 1] - d[j]) * u) / max(d[-1], 1e-6)
                if best is None or dist < best[0]: best = (dist, level_at(r, f), r["names"] and r["names"].get("primary"))
        o["rlv"] = best[1][0] if best else 0; o["rbr"] = best[1][1] if best else False; o["rname"] = best[2] if best else None
        o["rel"] = (1 if o["lv"] > o["rlv"] else -1 if o["lv"] < o["rlv"] else 0)
    # 同じ名前・種類・関係で 60 m 以内 (2 本に分かれた道・同じ線の折れ) はまとめる (幅 = 端から端)
    out.sort(key=lambda o: o["km"]); merged = []
    for o in out:
        m_ = next((p for p in merged[-6:] if p["kind"] == o["kind"] and p["rel"] == o["rel"] and (p["name"] == o["name"] or not o["name"] or not p["name"])
                   and abs(abs(p["ang"]) - abs(o["ang"])) < 0.4 and (o["km"] - p["k1"]) < 0.06), None)
        if m_: m_["k1"] = o["km"]; m_["n"] += 1
        else: o["k0"] = o["k1"] = o["km"]; o["n"] = 1; merged.append(o)
    rows = []
    for o in merged:
        if o["rel"] == 0 or abs(math.sin(o["ang"])) < 0.4: continue   # 立体交差だけ (同じ高さの交差点・並ぶ線はノートと OSM の町データが受け持つ)
        span = (o["k1"] - o["k0"]) * 1000
        rows.append([round((o["k0"] + o["k1"]) / 2, 4), round(o["ang"], 3), o["kind"], o["rel"], round(span, 1), o["n"], o["name"][:40]])
        print(f"  km {rows[-1][0]:9.3f} {o['kind']} rel {o['rel']:+d} (相手 {o['lv']} 道 {o['rlv']} {o['rname']}) 角 {math.degrees(o['ang']):6.1f}° 幅 {span:5.1f} m ×{o['n']} {o['name']} {o['ref']}")
    hdr = ('"use strict";\n/* ルートと交わる道路・鉄道 (tools/fetch_crossings.py が作成。Overture Maps Foundation の transportation: '
           '© OpenStreetMap contributors ほか, ODbL)\n 立体交差だけ。[km, 交わる向き rad (道の進む向きから右へ +), 種類 m 高速 t 幹線 p 主要 s 二次 q 三次 l ランプ r 鉄道, '
           '高さ 1 上を通る -1 下を通る 0 同じ高さ, 2 本の間の距離 m, 本数, 名前] */\n')
    fp = os.path.join(ROOT, "js", "data", "route-crossings.js")
    if os.path.exists(fp):   # ほかの区間 (前に作った分) は残す
        old = json.loads(re.search(r"ROUTE_CROSSINGS=(\[.*\]);", open(fp, encoding="utf-8").read(), re.S).group(1))
        rows = sorted([r for r in old if not (KM0 <= r[0] <= KM1)] + rows, key=lambda r: r[0])
    open(fp, "w", encoding="utf-8").write(
        hdr + "const ROUTE_CROSSINGS=" + json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + ";\n")
    print(f"→ js/data/route-crossings.js ({len(rows)} 件)")

if __name__ == "__main__": main()
