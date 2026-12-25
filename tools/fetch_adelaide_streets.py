#!/usr/bin/env python3
"""Adelaide の市内 (km 3018.9 〜 3026.9) の裏通り → js/data/adelaide-streets.js

 Overture Maps Foundation の transportation/segment (© OpenStreetMap contributors, ODbL)。本線から 420 m 以内の道を 14 m 以下の間隔の点にする。
 点は「ゲームの道と同じ形の線 (line-raw.json) の平面」の座標で持つ (km と横の距離で置くと、本線の曲がり角で道が折れる)。実際の位置とのずれ
 (line.json − line-raw.json) は、点のまわり 60 m くらいで重みを付けてならした値で直す。高さ用に km・横の距離も付ける
 使い方: python3 tools/fetch_adelaide_streets.py   (tools/snap_adelaide_line.py の後。キャッシュ: tools/real-cache/)
"""
import json, math, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(HERE, "real-cache", "adelaide-tail")
A, B, OFF = 3018.9, 3026.9, 420
sys.argv = [sys.argv[0], str(A - 1), "3028"]
src = open(os.path.join(HERE, "fetch_crossings.py"), encoding="utf-8").read()
exec(compile(src[:src.index("def at_rules")], "fetch_crossings.py", "exec"))   # xy()・parts()
import pyarrow.parquet as pq, shapely

W = {"motorway": 7, "trunk": 7, "primary": 7, "secondary": 9, "tertiary": 9, "unclassified": 7.4, "residential": 7.4, "living_street": 6}
load = lambda f: np.array(json.load(open(os.path.join(D, f))))
raw, real = load("line-raw.json"), load("line.json"); m = (raw[:, 0] > A - 0.5); raw, real = raw[m], real[m]; K = raw[:, 0]
def smooth_dir(P):
    d = np.gradient(P, axis=0); return d / (np.hypot(d[:, 0], d[:, 1])[:, None] + 1e-9)
G = np.c_[xy(raw[:, 1], raw[:, 2])]; dG = smooth_dir(G); R = np.c_[xy(real[:, 1], real[:, 2])]; dR = smooth_dir(R)
LANE = 4.0; Gc = G + np.c_[-dG[:, 1], dG[:, 0]] * LANE   # ゲームの自車線側の車道の中央 (道の線の 4 m 左) が、実際の車道の中央に当たる
C0 = G[0]
def place(q):
    d = np.hypot(R[:, 0] - q[0], R[:, 1] - q[1]); i = int(d.argmin()); w = np.exp(-(d ** 2 - d[i] ** 2) / (2 * 60 ** 2 + 60 * d[i])); g = q + (w[:, None] * (Gc - R)).sum(0) / w.sum()
    e = np.hypot(G[:, 0] - g[0], G[:, 1] - g[1]); j = int(e.argmin()); v = g - G[j]; t = dG[j]
    return K[j], float(v[0] * t[1] - v[1] * t[0]), t, g
out, n = [], 0
for f in parts():
    for r in pq.read_table(f, columns=["geometry", "bbox", "class", "subtype", "names", "level_rules"]).to_pylist():
        if r["subtype"] != "road" or r["class"] not in W or any((l.get("value") or 0) for l in r["level_rules"] or []): continue
        c = np.array(shapely.from_wkb(r["geometry"]).coords); q = np.c_[xy(c[:, 1], c[:, 0])]
        if (q.max(0) < R.min(0) - OFF).any() or (q.min(0) > R.max(0) + OFF).any(): continue
        g0 = shapely.LineString(q)
        if g0.length < 45 and W[r["class"]] in (7, 9): continue   # 幹線の交差点の中の短い渡り線 (交差点はゲームの枝道で描く)
        q = np.array(g0.simplify(0.4).segmentize(14).coords); cur = []
        def flush():
            global cur, n
            if len(cur) > 1: out.append([round(W[r["class"]] * 10)] + [round(v) for k, o, x, y in cur for v in (x * 10, y * 10, (k - A) * 1000, o)]); n += len(cur)
            cur = []
        for i, p in enumerate(q):
            k, o, t, g = place(p); e = q[min(i + 1, len(q) - 1)] - q[max(0, i - 1)]; e = e / (np.hypot(*e) or 1)
            if not (A < k < B) or abs(o) > OFF or abs(o) < 4 or (abs(o) < 32 and abs(e @ t) > 0.93): flush(); continue   # 本線そのもの・対向車線
            cur.append((k, o, g[0] - C0[0], g[1] - C0[1]))
        flush()
out.sort(key=lambda a: a[3])
ks = np.arange(A, K[-1], 0.05); node = [[round(float(v), 3) for v in (k, np.interp(k, K, G[:, 0]) - C0[0], np.interp(k, K, G[:, 1]) - C0[1])] for k in ks]
for nd in node:   # 向き (北から東回り rad): 前後 10 m の弦
    a, b = [np.array([np.interp(nd[0] + s, K, G[:, 0]), np.interp(nd[0] + s, K, G[:, 1])]) for s in (-0.01, 0.01)]; nd.append(round(math.atan2(*(b - a)), 4))
s = ('"use strict";\n/* Adelaide の市内の裏通り (tools/fetch_adelaide_streets.py が作成。Overture Maps Foundation の transportation: © OpenStreetMap contributors, ODbL)\n'
     ' node: 本線の線 [km, 東 m, 北 m, 向き (前後 10 m の弦。北から東回り rad)]。line: [道幅 0.1 m, (東 0.1 m, 北 0.1 m, km 3018.9 からの距離 m, 横の距離 m (左が負)), ...] */\n'
     'const ADELAIDE_STREETS={km0:3018.9,km1:3026.9,node:' + json.dumps(node, separators=(",", ":")) + ',line:' + json.dumps(out, separators=(",", ":")) + "};\n")
open(os.path.join(ROOT, "js", "data", "adelaide-streets.js"), "w", encoding="utf-8").write(s); print(len(out), "本", n, "点", len(s) // 1024, "KB")
