#!/usr/bin/env python3
"""OSM の属性 (js/data/route-osm-attrs.js: km はノートに合わせ済み) とルートノートを比べ、決めた方針で
 自動で決まる物と、承認が要る物を tools/osm-conflicts.md に書く。町の区間 (OSM_TOWNS) の中は今の町のデータを使うので比べない
 方針 (2026-11 にユーザーが決定):
  速度: ノートの値が基本。ノートに無い OSM の変わり目を足す → その所のノートの値と違う値になるものは承認
  信号・キャトルグリッド・踏切・橋: 両方にある物 (±1.0 km。0.3〜1.0 km も同じ物とする: 承認済み) は OSM の位置へ。片方だけの物は両方残す
  速度: ノートと違う値になる OSM の変わり目は足さない (承認済み)。一覧には出す
  脇道: OSM にしか無い大きい道 (trunk/primary/secondary/tertiary) を足す
"""
import json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda *p: os.path.join(ROOT, *p)
rn = open(J("js", "data", "route-2025.js"), encoding="utf-8").read()
EV = json.loads(re.search(r"const RN_EVENTS=(\[.*?\]);", rn, re.S).group(1))
A = json.loads(re.search(r"OSM_ATTRS=(\{.*\});", open(J("js", "data", "route-osm-attrs.js"), encoding="utf-8").read(), re.S).group(1))
TOWNS = [(t["name"], t["km0"], t["km0"] + t["len"] / 1000) for t in json.loads(re.search(r"OSM_TOWNS=(\[.*\]);", open(J("js", "data", "route-osm.js"), encoding="utf-8").read(), re.S).group(1))]
town = lambda k: next((n for n, a, b in TOWNS if a <= k <= b), None)
MAJOR = ("trunk", "primary", "secondary", "tertiary")

# ノートの種類 (RN_EVENTS の k を基本に、踏切・立体交差を文から分け直す)
def nkind(e):
    t = e["t"]
    if e["k"] == "rail":
        if re.search(r"level crossing|rail(way)? crossing(?!.*overpass)", t, re.I): return "rail"
        return None   # 鉄道の橋・立体交差・駅など (踏切ではない)
    if e["k"] == "bridge" and re.search(r"overhead|overpass|over road|over train", t, re.I): return None   # 上を道や線路が通る
    return e["k"] if e["k"] in ("signal", "grid", "bridge") else None
notes = [(e["km"], nkind(e), e["t"]) for e in EV if nkind(e) and not town(e["km"])]
osm = [(k, kind, "") for k, kind in A["pts"] if not town(k)]
prevb = False
for a, b, t in A["seg"]:   # 橋は続く区間をまとめて 1 つ
    isb = t.get("bridge") in ("yes", "viaduct")
    if isb and not prevb and not town(a): osm.append((a, "bridge", t.get("name", "")))
    prevb = isb

auto, ask = [], []
for kind, title in (("signal", "信号"), ("grid", "キャトルグリッド"), ("rail", "踏切"), ("bridge", "橋")):
    N = [x for x in notes if x[1] == kind]; O = [x for x in osm if x[1] == kind]
    used = set(); n_move = n_only = 0
    for k, _, t in N:
        near = sorted(O, key=lambda o: abs(o[0] - k))
        near = [o for o in near if o[0] not in used]
        if near and abs(near[0][0] - k) <= 1.0: used.add(near[0][0]); n_move += 1
        else: n_only += 1
    o_only = len([o for o in O if o[0] not in used])
    auto.append(f"- {title}: 両方にある (1 km 以内) {n_move} 個 → OSM の位置へ。ノートだけ {n_only} 個・OSM だけ {o_only} 個 → 両方残す")

# 速度
osl, prev = [], None
for a, b, t in A["seg"]:
    v = t.get("maxspeed")
    if v and v.isdigit() and v != prev: osl.append((a, int(v)))
    if v: prev = v
lim = sorted((e["km"], int(re.sub(r"\D", "", str(e.get("v"))) or 0)) for e in EV if e["k"] == "limit")
def note_lim(k):
    v = None
    for a, x in lim:
        if a <= k: v = x
        else: break
    return v
n_same = n_add = 0
for k, v in osl:
    if town(k) or any(abs(a - k) <= 0.5 for a, _ in lim): continue
    nv = note_lim(k)
    if nv == v: n_same += 1
    else: n_add += 1; ask.append(f"- 速度 {k:8.2f} km: OSM は {v} km/h に変わる。ノートではここは {nv} km/h → 足さない (ノートの値)")
auto.append(f"- 速度: ノートの変わり目 {len(lim)} 個はそのまま。OSM だけの変わり目のうち、ノートと同じ値のもの {n_same} 個は足さなくても同じ")

# 脇道
side = [s for s in A["side"] if s[3] in MAJOR and not town(s[0])]
rn_side = [e["km"] for e in EV if e["k"] == "sideroad"]
add = [s for s in side if not any(abs(k - s[0]) <= 0.3 for k in rn_side)]
seen, add2 = set(), []
for s in add:   # 同じ道の両側・近い点は 1 つに
    key = (s[2], round(s[0], 1))
    if key not in seen: seen.add(key); add2.append(s)
auto.append(f"- 脇道: OSM にしか無い大きい道 {len(add2)} 本を足す (ノートの脇道 {len(rn_side)} 本はそのまま)")

L = ["# OSM とルートノートの食い違い (km 合わせの後・tools/osm_conflicts.py)", "",
     "km は tools/fit_km.py でルートノートに合わせ直した。町の区間の中は今の町のデータ (OSM の町の経路) を使うので比べていない。", "",
     "## 方針で決まる物", ""] + auto + ["", f"## 速度: ノートと値が違う OSM の変わり目 ({len(ask)} 件。足さない: 承認済み)", ""] + (ask or ["なし"]) + [""]
open(J("tools", "osm-conflicts.md"), "w", encoding="utf-8").write("\n".join(L))
print("\n".join(auto)); print("速度の食い違い", len(ask), "件 (足さない) → tools/osm-conflicts.md")
