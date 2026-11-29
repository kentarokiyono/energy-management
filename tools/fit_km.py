#!/usr/bin/env python3
"""OSM の km (道路網の線に沿った距離を 7 都市で公式 km に合わせたもの) を、ルートノートの km (公式) に合わせる
 1. ノート (js/data/route-2025.js) と OSM (tools/osm-raw/route-osm-attrs.raw.js) で同じ物を探す:
    名前の一致する脇道・信号・橋・キャトルグリッド (近くに同じ種類がほかに無いものだけ)
 2. 外れ値を除いて、単調な区分線形の対応 (OSM km → ノート km) を作る → tools/km-anchors.json
 3. それで書き直す: js/data/route-osm-attrs.js (km)・js/data/route-shape.js (100 m ごとの位置をノート km で取り直す)
    (route-shape は tools/osm-raw/route-shape.raw.js を元にする。無ければ今の route-shape.js をそこへ写してから)
 使い方: python3 tools/fit_km.py   → その後 tools/fetch_buildings.py・tools/fetch_landcover.py を作り直す
"""
import json, os, re, shutil, statistics, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "tools", "osm-raw")
J = lambda *p: os.path.join(ROOT, *p)

rn = open(J("js", "data", "route-2025.js"), encoding="utf-8").read()
RN = json.loads(re.search(r"const RN_ROWS=(\[.*?\]);", rn, re.S).group(1))
EV = json.loads(re.search(r"const RN_EVENTS=(\[.*?\]);", rn, re.S).group(1))
araw = open(os.path.join(RAW, "route-osm-attrs.raw.js"), encoding="utf-8").read()
A = json.loads(re.search(r"OSM_ATTRS=(\{.*\});", araw, re.S).group(1))
osm = open(J("js", "data", "route-osm.js"), encoding="utf-8").read()
TOWNS = [(t["km0"], t["km0"] + t["len"] / 1000) for t in json.loads(re.search(r"OSM_TOWNS=(\[.*\]);", osm, re.S).group(1))]
TOTAL = float(re.search(r"RP_FINISH=\{km:([\d.]+)", open(J("js", "data", "route-plan.js"), encoding="utf-8").read()).group(1))
in_town = lambda k: any(a - 1.0 <= k <= b + 1.0 for a, b in TOWNS)

# ---- 1. 対応する物 (ノート km, OSM km, 何) ----
cand = []
def uniq_near(lst, k, tol):   # lst の中で k に最も近いもの。tol 以内に 2 つ以上あれば曖昧なので None
    c = [x for x in lst if abs(x - k) <= tol]
    return c[0] if len(c) == 1 else None
side = [s for s in A["side"] if s[2]]
for k, t in RN:
    if not re.search(r"t/o|turn ?off|junction|intersection|road|hwy|highway|street|exit|on (left|right)", t, re.I): continue
    best = None
    for s in side:
        w = re.split(r"[\s/]+", s[2].strip())[0]
        if len(w) < 5 or w.lower() in ("stuart", "highway", "north", "south", "access", "station", "street", "road"): continue
        if re.search(r"\b" + re.escape(w) + r"\b", t, re.I) and abs(s[0] - k) < 3.5:
            if best is None or abs(s[0] - k) < abs(best[0] - k): best = s
    if best: cand.append((k, best[0], "脇道 " + best[2]))
pts = {kind: [p[0] for p in A["pts"] if p[1] == kind] for kind in ("signal", "grid", "rail")}
for e in EV:
    if e["k"] == "signal":
        o = uniq_near(pts["signal"], e["km"], 1.5)
        if o is not None and uniq_near([x["km"] for x in EV if x["k"] == "signal"], e["km"], 1.5) is not None: cand.append((e["km"], o, "信号"))
    if e["k"] == "grid":
        o = uniq_near(pts["grid"], e["km"], 1.5)
        if o is not None and uniq_near([x["km"] for x in EV if x["k"] == "grid"], e["km"], 1.5) is not None: cand.append((e["km"], o, "グリッド"))
# 速度標識: 同じ値への変わり目 (町の入口・出口)。近くに同じ値の変わり目がほかに無いものだけ
osl, prev = [], None
for a_, b_, t in A["seg"]:
    v = t.get("maxspeed")
    if v and v != prev and prev is not None: osl.append((a_, v))
    if v: prev = v
lims = [e for e in EV if e["k"] == "limit"]
for e in lims:
    v = str(e.get("v")); o = [a_ for a_, w in osl if w == v and abs(a_ - e["km"]) <= 3.0]
    same = [x for x in lims if str(x.get("v")) == v and abs(x["km"] - e["km"]) <= 3.0]
    if len(o) == 1 and len(same) == 1: cand.append((e["km"], o[0], f"速度 {v}"))
br = [a for a, b, t in A["seg"] if t.get("bridge") in ("yes", "viaduct")]
for e in EV:
    if e["k"] == "bridge" and not re.search(r"overhead|overpass|over road|over train", e["t"], re.I):
        o = uniq_near(br, e["km"], 1.0)
        if o is not None and False: cand.append((e["km"], o, "橋 " + e["t"][:24]))   # 橋は小さな橋・暗渠と取り違えやすいので基準点に使わない
cand = sorted({(round(a, 3), round(b, 3), n) for a, b, n in cand if not in_town(a)})
print(f"候補 {len(cand)} 個")

# ---- 2. 外れ値を除く ----
def med_off(c, k, R=40):
    d = [b - a for a, b, _ in c if abs(a - k) <= R]
    return statistics.median(d) if d else 0
good = cand[:]
for _ in range(4):
    good = [c for c in good if abs((c[1] - c[0]) - med_off(good, c[0])) <= 0.5]
# 近い物 (0.3 km 以内) はまとめる
merged = []
for c in good:
    if merged and c[0] - merged[-1][0][0] < 0.3: merged[-1].append(c)
    else: merged.append([c])
anc = [(statistics.mean(x[0] for x in g), statistics.mean(x[1] for x in g), " / ".join(x[2] for x in g)) for g in merged]
# 隣どうしのずれの差が大きすぎる点 (|差| > 0.5 + 0.015 × 間の km。傾きなら 0.9〜1.1 より厳しい) を、悪い順に除く
def excess(a, i, j):
    d = abs((a[j][1] - a[j][0]) - (a[i][1] - a[i][0])); return d - (0.5 + 0.015 * abs(a[j][0] - a[i][0]))
while True:
    bad = []
    for i in range(len(anc)):
        e = [excess(anc, i, j) for j in (i - 1, i + 1) if 0 <= j < len(anc)]
        if e and min(e) > 0: bad.append((min(e), i))   # 両隣と食い違う点 (片側だけなら相手の方が悪い)
    if not bad:
        bad = [(excess(anc, i, i + 1), i) for i in range(len(anc) - 1) if excess(anc, i, i + 1) > 0]
        if not bad: break
        e, i = max(bad)
        # 片側だけの食い違い: 両端のうち、さらに外側の隣とも合わない方を除く (分からなければ両方)
        lo = excess(anc, i - 1, i) if i > 0 else -1; hi = excess(anc, i + 1, i + 2) if i + 2 < len(anc) else -1
        anc.pop(i + 1 if hi > lo else i); continue
    anc.pop(max(bad)[1])
print(f"基準点 {len(anc)} 個 (候補 {len(cand)} → 外れ値を除いた後 {len(good)})")
json.dump([{"notes": round(a, 3), "osm": round(b, 3), "what": n} for a, b, n in anc], open(J("tools", "km-anchors.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)

N2O = [(0.0, 0.0)] + [(a, b) for a, b, _ in anc] + [(TOTAL, TOTAL)]   # (ノート km, OSM km)
def interp(x, P):
    if x <= P[0][0]: return x - P[0][0] + P[0][1]
    for (x0, y0), (x1, y1) in zip(P, P[1:]):
        if x <= x1: return y0 + (y1 - y0) * (x - x0) / max(1e-9, x1 - x0)
    return x - P[-1][0] + P[-1][1]
o2n = lambda k: interp(k, [(b, a) for a, b in N2O])
n2o = lambda k: interp(k, N2O)

# 残りのずれ (合わせる前 → 後)
before = [abs(b - a) for a, b, _ in cand]; after = [abs(o2n(b) - a) for a, b, _ in cand]
print(f"ずれ (全候補) 中央値 {statistics.median(before):.2f} → {statistics.median(after):.2f} km・90% {sorted(before)[int(len(before)*0.9)]:.2f} → {sorted(after)[int(len(after)*0.9)]:.2f} km")

# ---- 3. 書き直す ----
def fix(k): return round(o2n(k), 3)
A2 = {"seg": [[fix(a), fix(b), t] for a, b, t in A["seg"]], "pts": [[fix(k), t] for k, t in A["pts"]], "side": [[fix(s[0])] + s[1:] for s in A["side"]]}
head = araw[:araw.index("const OSM_ATTRS")].replace("*/", " km はルートノートに合わせ直した (tools/fit_km.py・tools/km-anchors.json) */", 1)
open(J("js", "data", "route-osm-attrs.js"), "w", encoding="utf-8").write(head + "const OSM_ATTRS=" + json.dumps(A2, ensure_ascii=False, separators=(",", ":")) + ";\n")
print("書き出し: js/data/route-osm-attrs.js")

sraw = os.path.join(RAW, "route-shape.raw.js")
if not os.path.exists(sraw): shutil.copy(J("js", "data", "route-shape.js"), sraw)
src = open(sraw, encoding="utf-8").read()
arr = lambda n: [int(x) for x in re.search(n + r":\[([-\d,]*)\]", src).group(1).split(",")]
la, lo = [], []
s = 0
for v in arr("lat"): s += v; la.append(s)
s = 0
for v in arr("lon"): s += v; lo.append(s)
STEP = float(re.search(r"step:([\d.]+)", src).group(1)); n = len(la)
def at(L, k):
    x = min(max(k / STEP, 0), n - 1); i = min(n - 2, int(x)); t = x - i
    return L[i] + (L[i + 1] - L[i]) * t
nla = [round(at(la, n2o(i * STEP))) for i in range(n)]; nlo = [round(at(lo, n2o(i * STEP))) for i in range(n)]
dif = lambda a: [a[0]] + [a[i] - a[i - 1] for i in range(1, len(a))]
out = re.sub(r"lat:\[[-\d,]*\]", "lat:[" + ",".join(map(str, dif(nla))) + "]", src)
out = re.sub(r"lon:\[[-\d,]*\]", "lon:[" + ",".join(map(str, dif(nlo))) + "]", out)
out = out.replace("*/", " km はルートノートに合わせ直した (tools/fit_km.py) */", 1)
open(J("js", "data", "route-shape.js"), "w", encoding="utf-8").write(out)
print("書き出し: js/data/route-shape.js")
