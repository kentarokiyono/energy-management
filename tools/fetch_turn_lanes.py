#!/usr/bin/env python3
"""本線から分かれる右左折車線 → js/data/route-turns.js と一覧 tools/turn-lanes.md

 根拠 (どちらも © OpenStreetMap contributors, ODbL):
  連絡路     … 本線から分かれて右左折する連絡路 (Overture Maps Foundation の transportation/segment の is_link) の実際の形。始点が本線の上・終点が外れている物だけ (合流は除く)
  turn:lanes … 車線ごとの向きのタグ (Daylight Map Distribution v1.58 の way。tools/scan_daylight_lanes.py が tools/real-cache/daylight/turn-lanes.json に書く)
 分離帯を斜めに横切るだけの短い連絡路 (40 m 未満) は、専用の車線があるか分からないので使わない (一覧に数だけ書く)
 使い方: python3 tools/fetch_turn_lanes.py   (キャッシュ: tools/real-cache/overture/)
"""
import json, math, os, re, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.argv = [sys.argv[0], "0", "3027"]
src = open(os.path.join(HERE, "fetch_crossings.py"), encoding="utf-8").read()
exec(compile(src[:src.index("def at_rules")], "fetch_crossings.py", "exec"))   # 道の座標 (RX, RY, RK)・xy()・parts()
import pyarrow.parquet as pq, shapely

pts = np.c_[RX, RY]; seg = [shapely.LineString(pts[i:i + 2]) for i in range(len(pts) - 1)]; TR = shapely.STRtree(seg)
KXL = lambda la: math.cos(math.radians(la)) / math.cos(math.radians(LAT0))   # 緯度による経度の縮み (全線を 1 つの平面で扱うため)
def proj(p, hint=None):
    """道の線への投影 → (km, 横のずれ m: 左が負, 道の向き)"""
    c = TR.query(shapely.Point(p).buffer(130)); best = None
    for i in c:
        if hint is not None and abs(RK[i] - hint) > 1.5: continue
        f = seg[i].project(shapely.Point(p)); q = seg[i].interpolate(f); a, b = pts[i], pts[i + 1]; L = math.hypot(*(b - a)) or 1
        kx = KXL(LAT0 + q.y / KY); dx, dy = (p[0] - q.x) * kx, p[1] - q.y; d = math.hypot(dx, dy)
        ux, uy = (b[0] - a[0]) * kx, b[1] - a[1]; n = math.hypot(ux, uy) or 1
        if best is None or d < best[0]: best = (d, RK[i] + (RK[i + 1] - RK[i]) * f / L, math.copysign(d, ux * -dy + uy * dx), (ux / n, uy / n))
    return best and best[1:]

links, cross = [], []
for p in parts():
    for r in pq.read_table(p, columns=["geometry", "bbox", "class", "names", "road_flags", "subtype"]).to_pylist():
        if r["subtype"] != "road" or r["class"] in ("footway", "cycleway", "path", "pedestrian", "steps", "track", "service", "bridleway", None): continue
        c = np.array(shapely.from_wkb(r["geometry"]).coords); g = np.c_[xy(c[:, 1], c[:, 0])]
        if not len(TR.query(shapely.box(*(g.min(0) - 20), *(g.max(0) + 20)))): continue
        lk = any("is_link" in (f.get("values") or []) for f in r["road_flags"] or []); nm = ((r["names"] or {}).get("primary") or "")
        (links if lk else cross).append((g, nm, r["class"]))
print("連絡路", len(links), "ほかの道", len(cross))
X = []   # 本線と交わる・本線から出る道
for g, nm, cl in cross:
    for e, o in ((0, 1), (-1, -2)):
        q = proj(g[e])
        if not q or abs(q[1]) > 7: continue
        dx, dy = (g[o] - g[e]) * (KXL(LAT0 + g[e][1] / KY), 1); n = math.hypot(dx, dy) or 1
        if abs((dx * q[2][0] + dy * q[2][1]) / n) < 0.86: X.append((q[0], nm))
X.sort(); J = []
for k, n in X:
    if J and k - J[-1][1] < 0.05: J[-1][1] = k; J[-1][2].add(n)
    else: J.append([k, k, {n}])
def junction(a, b): return next((j for j in J if j[1] >= a and j[0] <= b), None)

R, short = [], []
def put(km, name, key, n, k0, why):
    o = next((o for o in R if abs(o["km"] - km) < 0.06), None)
    if not o: o = dict(km=km, name=name, why=set()); R.append(o)
    o[key] = max(o.get(key, 0), n); o["D" + key] = max(o.get("D" + key, 0), (o["km"] - k0) * 1000 + 50); o["why"].add(why)
    if name and not o["name"]: o["name"] = name
ends = [(tuple(np.round(g[0], 1)), i) for i, (g, *_ ) in enumerate(links)]
for i, (g, nm, cl) in enumerate(links):
    a = proj(g[0])
    if not a or abs(a[1]) > 5: continue
    j = min(len(g) - 1, 1); d = (g[j] - g[0]) * (KXL(LAT0 + g[0][1] / KY), 1)
    if (d @ np.array(a[2])) / (np.hypot(*d) or 1) < 0.75: continue   # 本線と同じ向きに分かれる物だけ
    chain, seen = [g], {i}
    while True:   # 途中で切れている連絡路をつなぐ
        nx = next((q for e, q in ends if q not in seen and np.hypot(*(np.array(e) - chain[-1][-1])) < 0.5), None)
        if nx is None or len(seen) > 4: break
        seen.add(nx); chain.append(links[nx][0])
    pr = [q for q in (proj(p, a[0]) for p in np.vstack(chain)) if q]; far = max(pr, key=lambda q: abs(q[1]))
    if abs(far[1]) < 6: continue
    sd = "l" if far[1] < 0 else "r"
    lim = 9 if sd == "l" else 12
    run = [q[0] for q in pr if abs(q[1]) <= 30]; k1 = max(run); ln = (k1 - a[0]) * 1000
    if ln < 40: short.append((round(a[0], 2), sd)); continue
    q = junction(k1 - 0.03, k1 + 0.09); km = q[0] if q else k1
    put(km, "/".join(sorted(x for x in q[2] if x)) if q else "", sd, 1, a[0], "連絡路")
for w in json.load(open(os.path.join(CACHE, "..", "daylight", "turn-lanes.json"))):
    t = w["tags"]; v = t.get("turn:lanes") or t.get("turn:lanes:forward")
    if not v or t["highway"].endswith("_link"): continue
    x0, y0, x1, y1 = w["bbox"]; q = [z for z in (proj(np.array(xy(la, lo))) for la in (y0, y1) for lo in (x0, x1)) if z]; c = proj(np.array(xy((y0 + y1) / 2, (x0 + x1) / 2)))
    if len(q) < 4 or abs(c[1]) > 6: continue
    ln = math.hypot((x1 - x0) * 111320 * math.cos(math.radians(y0)), (y1 - y0) * 111320) / 1000
    al = abs(((x1 - x0) * 111320 * math.cos(math.radians(y0)) * abs(c[2][0]) + (y1 - y0) * 111320 * abs(c[2][1]))) / 1000 / max(ln, 1e-6)
    if al < 0.85: continue
    ts = v.split("|"); a, b = c[0] - ln / 2, c[0] + ln / 2; j = junction(b - 0.03, b + 0.2); km = j[0] if j else b
    for key, n in (("r", sum("right" in z and "merge" not in z and "through" not in z for z in ts)), ("l", sum("left" in z and "merge" not in z and "through" not in z for z in ts))):
        if n: put(km, "/".join(sorted(x for x in j[2] if x)) if j else "", key, n, a, "turn:lanes")
R.sort(key=lambda o: o["km"])

# ---- ゲームの km に合わせる: 脇道・信号の km (js/data/route-osm-attrs.js) と、同じ名前の交差点どうしの差で動かす ----
at = open(os.path.join(ROOT, "js", "data", "route-osm-attrs.js"), encoding="utf-8").read(); at = json.loads(at[at.index("OSM_ATTRS=") + 10:].strip().rstrip(";"))
anc = []
for j in J:
    for n in j[2] - {"", "Stuart Highway", "Tiger Brennan Drive", "Port Wakefield Highway", "Port Wakefield Road"}:
        c = [k for k, sd, m, h in at["side"] if m == n and abs(k - j[0]) < 0.7]
        if c: anc.append((j[0], min(c, key=lambda k: abs(k - j[0])) - j[0]))
def game_km(k):
    q = sorted((abs(a - k), d) for a, d in anc if abs(a - k) < 8)[:3]
    return k + (q[0][1] if q and q[0][0] < 0.06 else float(np.median([d for _, d in q])) if q else 0)
sig = sorted({round(p[0], 3) for p in at["pts"] if p[1] == "signal"})
out = []
for o in R:
    k = game_km(o["km"]); s0 = min(sig, key=lambda z: abs(z - k)); ex = 0
    k0 = k - max(o.get("Dl", 0), o.get("Dr", 0)) / 1000   # 分かれ始める所
    if abs(s0 - k) < 0.06 or (k0 < s0 < k + 0.06) or (o.get("l") and not o["name"] and 0 < s0 - k < 0.2):   # 信号の手前の車線・左折の連絡路
        if o.get("Dl"): o["Dl"] = (s0 - k0) * 1000
        k = s0
    elif not o["name"] and o.get("l") and not o.get("r"):   # 交差点の無い左の連絡路 = 立体交差などの出口。分かれる所のすぐ先まで
        ex = 1; k += (-o["Dl"] + 50 + 40) / 1000; o["Dl"] = 150
    out.append(dict(km=round(k, 3), r=o.get("r", 0), l=o.get("l", 0), Dr=min(260, round(o.get("Dr", 0))), Dl=min(260, round(o.get("Dl", 0))), ex=ex, name=o["name"], why="・".join(sorted(o["why"]))))
M = []   # 同じ所に重なる物 (一つの出口の 2 本の道など) をまとめる
for o in out:
    m = next((m for m in M if abs(m["km"] - o["km"]) < 0.17 and (m["km"] == o["km"] or m["ex"] == o["ex"] == 1)), None)
    if m:
        for q in ("r", "l", "Dr", "Dl"): m[q] = max(m[q], o[q])
        m["why"] = "・".join(sorted({*m["why"].split("・"), *o["why"].split("・")})); m["name"] = m["name"] or o["name"]
    else: M.append(o)
out = M
for o in out:   # 現地の写真 (2026 年の Look Around) で右折 2 車線
    if "Tivendale" in o["name"]: o.update(r=2, Dr=230, why=o["why"] + "・写真 (右折 2 車線)")
# Katherine の計量所 (CS) の手前: 現地の写真 (Look Around) で左折車線。長さは推定
if not any(abs(o["km"] - 321.8) < 0.1 for o in out): out.append(dict(km=321.8, r=0, l=1, Dr=0, Dl=110, ex=0, name="計量所 (Katherine Weighbridge)", why="写真 (左折車線)・推定 (長さ)"))
# 上下線分離の幹線の信号で右折車線のデータが無い所は 1 車線 150 m と推定する
dual = json.loads(open(os.path.join(ROOT, "js", "data", "route-dual.js"), encoding="utf-8").read().split("ROUTE_DUAL=")[1].strip().rstrip(";"))
for z in sig:
    if not any(d[0][0] + 0.2 < z < d[-1][0] - 0.2 for d in dual) or any(0 < q - z < 0.12 for q in sig): continue
    o = next((o for o in out if abs(o["km"] - z) < 0.1), None)
    if not o: o = dict(km=z, r=0, l=0, Dr=0, Dl=0, ex=0, name="信号", why=""); out.append(o)
    if not o["r"]: o.update(r=1, Dr=150, why=(o["why"] + "・" if o["why"] else "") + "推定 (右折)")
out.sort(key=lambda o: o["km"])
open(os.path.join(ROOT, "js", "data", "route-turns.js"), "w", encoding="utf-8").write(
    '"use strict";\n/* 右左折車線 [km, 右折の車線数, 左折の車線数, 右の長さ m, 左の長さ m, 1=立体交差などの出口] (tools/fetch_turn_lanes.py が作成。Overture Maps Foundation・Daylight Map Distribution: © OpenStreetMap contributors, ODbL) */\n'
    "const ROUTE_TURNS=" + json.dumps([[o["km"], o["r"], o["l"], o["Dr"], o["Dl"], o["ex"]] for o in out], separators=(",", ":")) + ";\n")
md = ["# 右左折車線の一覧", "", "`tools/fetch_turn_lanes.py` が作成。© OpenStreetMap contributors (ODbL)。長さは車線が増え始める所から交差点まで [m]。「推定」はデータに無く、信号のある上下線分離の道なので 1 車線と仮定した所。", "",
      f"分離帯を横切るだけの短い連絡路 {len(short)} か所は、専用の車線があるか分からないので入れていない。", "", "| km | 交差点 | 右折 | 長さ | 左折 | 長さ | 根拠 |", "|---:|---|---:|---:|---:|---:|---|"]
md += [f"| {o['km']:.2f} | {o['name'] or ('出口' if o['ex'] else '分離帯の切れ目・分岐')} | {o['r'] or ''} | {o['Dr'] or ''} | {o['l'] or ''} | {o['Dl'] or ''} | {o['why']} |" for o in out]
open(os.path.join(HERE, "turn-lanes.md"), "w", encoding="utf-8").write("\n".join(md) + "\n"); print("\n".join(md)); print(len(out))
