"""ルートノートの町の区間を OSM の実道路形状に差し替えるデータを作る.

1. overpass-api.de から町ごとに車道 (way[highway]) と信号ノードを取得 (--cache にキャッシュ)
2. TOWNS のチェックポイント (ノートの右左折・交差道路・CS 敷地) を順にたどって経路を探索
3. 経路の折れ線を隅切り (円弧フィレット) して曲率プログラム [長さ m, 曲率 1/m] に変換
4. js/data/route-osm.js に出力: 動作 km の差し替え・信号/ラウンドアバウト km・交差道路の向き

使い方:
  python3 tools/fetch_osm_towns.py --cache tools/osm-cache js/data/route-osm.js          # 全町
  python3 tools/fetch_osm_towns.py --cache tools/osm-cache --only "Tennant Creek" out.js
  python3 tools/fetch_osm_towns.py --offline --cache tools/osm-cache js/data/route-osm.js # キャッシュのみ
出力の照合表 (ノート km と OSM 距離の差・右左折角) を必ず確認すること。

チェックポイント (km はノートの Location Ref / route-plan.js の km):
  start: {"on": 道路, "near": 位置, "back": m, "from": 方位deg}  … 位置に最も近い「道路」のノードから from 方位へ back m 戻った所を起点
         {"near": 位置}                                           … 位置に最も近いノードを起点
  位置:  {"pt": [lat, lon]} / {"find": 名前の正規表現, "tag": "k=v"} / {"x": [道路A, 道路B]} (交差点)
  {"km", "turn": L|R|veerL|veerR|S|rab, "onto": 道路, "man": 動作km, "cs": n}  … 「道路」へ右左折 (rab: ラウンドアバウト経由)
  {"km", "cross": 道路}                                        … 交差道路を通過 (経路の曖昧さ解消用)
  {"km", "via": 位置, "leave": 動作km, "man": 動作km, "cs": n}  … 敷地等へ最短経路 (leave: 現在の道路を離れる点の動作)
  {"km", "end": true}                                          … 現在の道路を km まで直進して終了
  "lot": m … 右左折で敷地に入った後、m 進んで同じ道を戻る (敷地内 U ターン, "uturnMan": 折り返しの動作km)
  "bearing": deg … 右左折後の向き (北 0°, 東 90°) を ±45° に限定 (ラウンドアバウトの出口指定など)
  turn "merge" … 合流 (±90° の範囲なら可)
  道路は name/ref/alt_name/old_name に対する正規表現。"@service" = service/parking_aisle の道
  "anchor": true のチェックポイントはノート km をそのまま採用 (町の区間の km 基準点)
  "minGap": m … この距離未満の候補は無視 (既定はノート km 差の 0.5 倍)
"""
import argparse, heapq, json, math, os, re, sys, time, urllib.parse, urllib.request

OVERPASS = 'https://overpass-api.de/api/interpreter'
ENDPOINT = [OVERPASS]   # --endpoint で差し替え (例: https://overpass.private.coffee/api/interpreter)
UA = 'energy-management-route-tool/1.0 (BWSC simulator; route geometry)'
DRIVE = ('motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street|road|'
         'motorway_link|trunk_link|primary_link|secondary_link|tertiary_link')
CLASS_W = {'motorway': 1.0, 'trunk': 1.0, 'primary': 1.0, 'secondary': 1.15, 'tertiary': 1.3, 'unclassified': 1.6,
           'residential': 2.2, 'living_street': 3.0, 'road': 2.5, 'service': 4.0}
ARM_CLASSES = set(CLASS_W) - {'service'}

SH = r'^Stuart Highway$|(^|;)A87(;|$)'
TOWNS = [
    {'name': 'Darwin', 'bbox': [-12.480, 130.825, -12.435, 130.870], 'cps': [
        {'km': 0.0, 'start': {'near': {'find': r'^(State Square|Parliament House)', 'snap': 'service'}}, 'anchor': True},
        {'km': 0.06, 'turn': 'R', 'onto': '^Bennett Street$', 'man': 0.06, 'minGap': 0},   # 出口は Mitchell St との角: 右折してそのまま Bennett St を直進
        {'km': 0.30, 'cross': 'Cavenagh Street|Cavanagh Street'},
        {'km': 0.56, 'cross': 'McMinn Street'},
        {'km': 1.03, 'turn': 'R', 'onto': 'Garramilla Boulevard', 'man': 1.03},
        {'km': 2.00, 'end': True},
    ]},
    # CS1 は計量所 (OSM では名前なしの側道ループ): 左へ斜めに入り、約 300 m 先で本線へ戻る
    {'name': 'Katherine', 'bbox': [-14.560, 132.220, -14.420, 132.340], 'cps': [
        {'km': 321.30, 'start': {'on': SH, 'near': {'pt': [-14.4817259, 132.3236386]}, 'back': 500, 'from': 300}},
        {'km': 321.80, 'turn': 'veerL', 'onto': '@service', 'man': 321.80, 'anchor': True},
        {'km': 322.20, 'turn': 'merge', 'onto': SH, 'man': 322.20},
        {'km': 322.70, 'end': True},
    ]},
    {'name': 'Tennant Creek', 'bbox': [-19.675, 134.165, -19.620, 134.215], 'cps': [
        {'km': 987.20, 'start': {'on': SH + '|Paterson Street', 'near': {'x': [SH + '|Paterson Street', '^Kathleen Street$']}, 'back': 420, 'from': 0}},
        {'km': 987.62, 'turn': 'L', 'onto': '^Kathleen Street$', 'man': 987.62},
        {'km': 987.78, 'turn': 'R', 'onto': '^Weaber (Road|Street)$', 'man': 987.78},
        {'km': 987.92, 'turn': 'R', 'onto': '@service', 'man': 987.92, 'anchor': True},
        {'km': 988.12, 'turn': 'L', 'onto': SH + '|Paterson Street', 'man': 988.12},
        {'km': 988.50, 'end': True},
    ]},
    # 1498〜1505 は等倍ゾーン外 (zone: False) — 実形状は等倍ゾーン内だけで使う
    {'name': 'Alice Springs', 'bbox': [-23.815, 133.830, -23.680, 133.920], 'zone': False, 'cps': [
        {'km': 1493.50, 'start': {'on': SH, 'near': {'x': [SH, 'Wills Terrace']}, 'back': 500, 'from': 0}},
        {'km': 1494.00, 'cross': 'Wills Terrace'},
        {'km': 1495.00, 'cross': 'Stott Terrace'},
        {'km': 1495.85, 'turn': 'L', 'onto': 'Traeger Avenue', 'man': 1495.85},
        {'km': 1495.95, 'turn': 'R', 'onto': '@service', 'man': 1495.95, 'anchor': True},
        {'km': 1496.12, 'turn': 'L', 'onto': 'Speed Street', 'man': 1496.12},
        {'km': 1496.32, 'turn': 'R', 'onto': 'Gap Road', 'man': 1496.32},
        {'km': 1497.70, 'turn': 'rab', 'onto': SH, 'man': 1497.70},
        {'km': 1505.70, 'turn': 'R', 'onto': SH, 'man': 1505.70, 'minGap': 7500},
        {'km': 1506.20, 'end': True},
    ]},
    {'name': 'Coober Pedy', 'bbox': [-29.035, 134.725, -28.990, 134.775], 'cps': [
        {'km': 2179.50, 'start': {'on': SH, 'near': {'x': [SH, 'Hutchison Street|Hutchinson Street']}, 'back': 500, 'from': 330}},
        {'km': 2180.00, 'turn': 'L', 'onto': 'Hutchison Street|Hutchinson Street', 'man': 2180.00},
        {'km': 2180.85, 'turn': 'L', 'onto': '@service', 'man': 2180.85, 'anchor': True, 'lot': 60, 'uturnMan': 2181.02},
        {'km': 2181.12, 'turn': 'R', 'onto': 'Hutchison Street|Hutchinson Street', 'man': 2181.12},
        {'km': 2181.90, 'turn': 'L', 'onto': SH, 'man': 2181.90},
        {'km': 2182.30, 'end': True},
    ]},
    {'name': 'Glendambo', 'bbox': [-30.990, 135.720, -30.950, 135.780], 'cps': [
        {'km': 2432.50, 'start': {'on': SH, 'near': {'find': r'^Glendambo Roadhouse$'}, 'back': 1500, 'from': 310}},
        {'km': 2433.00, 'turn': 'L', 'onto': '^Glendambo Access Road$|^Glendambo Roadhouse$', 'man': 2433.00, 'minGap': 0},
        {'km': 2434.10, 'via': {'find': r'^Glendambo Roadhouse$', 'snap': 'service'}, 'cs': 8, 'anchor': True},
        {'km': 2434.20, 'turn': 'L', 'onto': SH, 'man': 2434.20, 'minGap': 400},
        {'km': 2434.70, 'end': True},
    ]},
    {'name': 'Port Augusta', 'bbox': [-32.520, 137.680, -32.440, 137.800], 'cps': [
        {'km': 2716.50, 'start': {'on': SH, 'near': {'x': [SH, r'\bA1\b|Highway One|Highway 1|Eyre Highway|Augusta Highway']}, 'back': 500, 'from': 330}},
        {'km': 2717.00, 'turn': 'L', 'onto': r'\bA1\b|Highway One|Highway 1|Augusta Highway', 'man': 2717.00},
        {'km': 2719.40, 'turn': 'L', 'onto': 'Flinders Terrace', 'man': 2719.40},
        {'km': 2719.80, 'turn': 'R', 'onto': 'Augusta Terrace', 'man': 2719.80},
        {'km': 2720.00, 'turn': 'R', 'onto': '@service', 'man': 2720.00, 'anchor': True, 'lot': 80, 'uturnMan': 2720.42},
        {'km': 2720.55, 'turn': 'R', 'onto': 'Augusta Terrace', 'man': 2720.55},
        {'km': 2720.80, 'turn': 'rab', 'onto': 'Carlton Parade|Calton Parade', 'man': 2720.80, 'bearing': 215},
        {'km': 2721.00, 'turn': 'L', 'onto': 'Victoria Parade', 'man': 2721.00},
        {'km': 2721.50, 'end': True},
    ]},
    {'name': 'Adelaide', 'bbox': [-34.960, 138.580, -34.860, 138.650], 'cps': [
        {'km': 3019.10, 'start': {'on': '^Main North Road$', 'near': {'x': ['^Main North Road$', '^Regency Road$']}, 'back': 300, 'from': 0}},
        {'km': 3021.20, 'turn': 'veerR', 'onto': 'Main North Road', 'man': 3021.20},
        {'km': 3021.35, 'turn': 'L', 'onto': 'Robe Terrace', 'man': 3021.35},
        {'km': 3022.20, 'cross': 'Walkerville Terrace'},
        {'km': 3024.30, 'cross': 'North Terrace'},
        {'km': 3024.50, 'cross': 'Rundle Street'},
        {'km': 3025.07, 'cross': 'Bartels Road'},
        # Britannia Roundabout を右 (Wakefield Road 西行き)。Victoria Park 内への車道は OSM に無いので、
        # ゴール (3026.92) は公園北辺の Wakefield Road 上になる
        {'km': 3026.70, 'turn': 'rab', 'onto': '^Wakefield Road$', 'man': 3026.70, 'minGap': 0, 'bearing': 270, 'anchor': True},
        {'km': 3027.10, 'end': True},
    ]},
]

TURN_RANGE = {'merge': (-90, 90), 'L': (-160, -30), 'R': (30, 160), 'veerL': (-75, -6), 'veerR': (6, 75), 'S': (-25, 25), 'rab': (-180, 180)}


# ---------------- Overpass ----------------
def overpass(q, cache_path, offline):
    if cache_path and os.path.exists(cache_path):
        return json.load(open(cache_path, encoding='utf-8'))
    if offline:
        raise SystemExit(f'キャッシュがありません: {cache_path}')
    body = urllib.parse.urlencode({'data': q}).encode()
    for i in range(5):
        try:
            req = urllib.request.Request(ENDPOINT[0], data=body, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=180) as r:
                d = json.loads(r.read().decode('utf-8'))
            if cache_path:
                os.makedirs(os.path.dirname(cache_path), exist_ok=True)
                json.dump(d, open(cache_path, 'w', encoding='utf-8'))
            return d
        except Exception as e:  # 429/504/接続断はバックオフして再試行
            print(f'  overpass 失敗 ({e}) — {2 ** (i + 1)} 秒後に再試行', file=sys.stderr)
            time.sleep(2 ** (i + 1))
    raise SystemExit(f'{ENDPOINT[0]} から取得できませんでした')


def town_query(t):
    s, w, n, e = t['bbox']
    bb = f'{s},{w},{n},{e}'
    return (f'[out:json][timeout:180];'
            f'(way[highway~"^({DRIVE})$"]({bb}););out body;>;out skel qt;'
            f'node[highway=traffic_signals]({bb});out;'
            f'node[crossing=traffic_signals]({bb});out;'
            f'nwr[name]({bb})[~"^(amenity|leisure|landuse|tourism|shop|building|man_made|office|place|highway|historic)$"~"."];out center tags;')


# ---------------- グラフ ----------------
class Graph:
    def __init__(self, d, lat0, lon0):
        self.lat0, self.lon0 = lat0, lon0
        self.kx = math.cos(math.radians(lat0)) * 111320.0
        self.ky = 110540.0
        self.xy, self.ways, self.adj, self.radj, self.node_ways = {}, {}, {}, {}, {}
        self.signals, self.ped, self.places = set(), set(), []
        for el in d['elements']:
            if el['type'] == 'node' and 'lat' in el:
                self.xy[el['id']] = self.proj(el['lat'], el['lon'])
        for el in d['elements']:
            tg = el.get('tags', {})
            if el['type'] == 'node':
                if tg.get('highway') == 'traffic_signals': self.signals.add(el['id'])
                if tg.get('crossing') == 'traffic_signals': self.ped.add(el['id'])
            if el['type'] == 'way' and 'highway' in tg and 'nodes' in el and re.match(f'^({DRIVE})$', tg['highway']):
                self.ways[el['id']] = el
            if 'name' in tg and el['type'] in ('node', 'way', 'relation') and not ('highway' in tg and el['type'] == 'way'):
                c = el.get('center') or ({'lat': el['lat'], 'lon': el['lon']} if 'lat' in el else None)
                if c: self.places.append((tg, self.proj(c['lat'], c['lon'])))
        for wid, w in self.ways.items():
            tg = w['tags']; ns = [n for n in w['nodes'] if n in self.xy]
            ow = tg.get('oneway'); rab = tg.get('junction') in ('roundabout', 'circular')
            fwd = True; bwd = not (ow in ('yes', 'true', '1') or rab or tg.get('highway') == 'motorway')
            if ow == '-1': fwd, bwd = False, True
            for a, b in zip(ns, ns[1:]):
                if fwd: self.adj.setdefault(a, []).append((b, wid)); self.radj.setdefault(b, []).append((a, wid))
                if bwd: self.adj.setdefault(b, []).append((a, wid)); self.radj.setdefault(a, []).append((b, wid))
            for n in ns: self.node_ways.setdefault(n, set()).add(wid)

    def proj(self, lat, lon):
        return ((lon - self.lon0) * math.cos(math.radians(self.lat0)) * 111320.0, (lat - self.lat0) * 110540.0)

    def dist(self, a, b):
        (x1, y1), (x2, y2) = self.xy[a], self.xy[b]
        return math.hypot(x2 - x1, y2 - y1)

    def bearing(self, a, b):
        (x1, y1), (x2, y2) = self.xy[a], self.xy[b]
        return math.degrees(math.atan2(x2 - x1, y2 - y1))

    def match(self, wid, pat):
        tg = self.ways[wid]['tags']
        if pat == '@service':
            return tg.get('highway') == 'service' or tg.get('service') == 'parking_aisle'
        if pat == '@any':
            return True
        return any(re.search(pat, tg.get(k, ''), re.I) for k in ('name', 'ref', 'alt_name', 'old_name', 'official_name'))

    def on(self, n, pat):
        return any(self.match(w, pat) for w in self.node_ways.get(n, ()))

    def degree(self, n):
        nb = set()
        for wid in self.node_ways.get(n, ()):
            ns = self.ways[wid]['nodes']
            for i, m in enumerate(ns):
                if m == n:
                    if i > 0: nb.add(ns[i - 1])
                    if i < len(ns) - 1: nb.add(ns[i + 1])
        return len(nb)

    def neighbours(self, n):
        """n に接続する全ての (隣接ノード, way) — 一方通行を無視 (交差道路の腕の列挙用)"""
        out = []
        for wid in self.node_ways.get(n, ()):
            ns = self.ways[wid]['nodes']
            for i, m in enumerate(ns):
                if m == n:
                    if i > 0 and ns[i - 1] in self.xy: out.append((ns[i - 1], wid))
                    if i < len(ns) - 1 and ns[i + 1] in self.xy: out.append((ns[i + 1], wid))
        return out

    def is_rab(self, wid):
        return self.ways[wid]['tags'].get('junction') in ('roundabout', 'circular')

    def wname(self, wid):
        tg = self.ways[wid]['tags']
        return tg.get('name') or tg.get('ref') or ''

    # ---- 位置 ----
    def locate(self, loc, prefer=None):
        if 'x' in loc:
            a, b = loc['x']
            cand = [n for n in self.node_ways if self.on(n, a) and self.on(n, b)]
            if not cand: raise LookupError(f'交差点が見つからない: {a} × {b}')
            return cand, None
        if 'pt' in loc:
            p = self.proj(*loc['pt'])
        else:
            k, v = (loc.get('tag', '=').split('=', 1) + [''])[:2]
            hits = [(tg, p) for tg, p in self.places if re.search(loc['find'], tg.get('name', ''), re.I) and (not k or tg.get(k) == v)]
            if not hits: raise LookupError(f'名前が見つからない: {loc["find"]} {loc.get("tag", "")}')
            if len(hits) > 1:
                print('    候補: ' + ' / '.join(tg.get('name', '') for tg, _ in hits[:6]))
            p = hits[0][1]
        return None, p

    def nearest(self, p, pat=None, snap=None):
        best, bd = None, 1e18
        for n, ws in self.node_ways.items():
            if pat and not self.on(n, pat): continue
            if not any(m for m, _ in self.adj.get(n, [])): continue
            x, y = self.xy[n]; d = (x - p[0]) ** 2 + (y - p[1]) ** 2
            if snap == 'service' and not self.on(n, '@service'): d = d * 1.0 + 40.0 ** 2
            if d < bd: bd, best = d, n
        if best is None: raise LookupError('近くに道路ノードがない')
        return best, math.sqrt(bd)


def wrap(a):
    return (a + 180.0) % 360.0 - 180.0


# ---------------- 経路探索 ----------------
def dijkstra(G, src, prev, cur, forced=None, service_w=None, max_d=15000):
    """src からの最短経路木 {node: (コスト, 実距離, 直前ノード, way)}。cur の道路を優先し、直前ノードへは戻らない。"""
    out = {src: (0.0, 0.0, None, None)}
    pq = []
    def relax(n, c, L, pn):
        for m, wid in G.adj.get(n, []):
            if m == pn or m in out: continue
            tg = G.ways[wid]['tags']
            w = CLASS_W.get(tg.get('highway', '').replace('_link', ''), 2.0)
            if tg.get('highway') == 'service' and service_w: w = service_w
            if cur and G.match(wid, cur): w *= 0.45
            if G.is_rab(wid): w = min(w, 1.0)
            d = G.dist(n, m)
            heapq.heappush(pq, (c + d * w, L + d, m, n, wid))
    if forced:
        nxt, wid = forced
        heapq.heappush(pq, (0.0, G.dist(src, nxt), nxt, src, wid))
    else:
        relax(src, 0.0, 0.0, prev)
    while pq:
        c, L, n, pn, pw = heapq.heappop(pq)
        if n in out: continue
        out[n] = (c, L, pn, pw)
        if L <= max_d: relax(n, c, L, pn)
    return out


def trace(D, n, src):
    path = [n]
    while n != src:
        n = D[n][2]; path.append(n)
        if len(path) > 100000: raise RuntimeError('経路が循環')
    return path[::-1]


def follow(G, n, prev, pat, length, forced=None):
    """pat の道路を最も直進に近い向きで length m たどる"""
    path = [n]; L = 0.0; pn = prev
    if forced:
        path.append(forced[0]); L += G.dist(n, forced[0]); pn, n = n, forced[0]
    while L < length:
        opts = [(m, w) for m, w in G.adj.get(n, []) if m != pn]
        if not opts: break
        b_in = G.bearing(pn, n) if pn is not None else None
        def key(o):
            m, w = o
            a = abs(wrap(G.bearing(n, m) - b_in)) if b_in is not None else 0
            return (0 if G.match(w, pat) else 1, a)
        m, w = min(opts, key=key)
        L += G.dist(n, m); pn, n = n, m; path.append(n)
    return path, L


def walk_back(G, n, pat, length, from_deg):
    """n へ進入してくる向きに pat の道路を length m 遡る (一方通行に従う) → 起点からの順の経路"""
    path = [n]; L = 0.0; nx = None; b = from_deg
    while L < length:
        opts = [(m, w) for m, w in G.radj.get(n, []) if m != nx]
        if not opts: break
        def key(o):
            m, w = o
            return (0 if G.match(w, pat) else 1, abs(wrap(G.bearing(n, m) - b)))
        m, w = min(opts, key=key)
        b = G.bearing(n, m); L += G.dist(n, m); nx, n = n, m; path.append(n)
    return path[::-1]


def pick_start(G, cand, pat, from_deg):
    """交差点候補 (上下線で複数) のうち、from 方位から pat の道路で進入できるノード"""
    def score(n):
        best = 1e9
        for m, w in G.radj.get(n, []):
            if G.match(w, pat): best = min(best, abs(wrap(G.bearing(n, m) - from_deg)))
        return best
    return min(cand, key=score)


def route_town(G, t):
    """チェックポイントを順にたどる → (経路ノード列, 各チェックポイントの記録, 照合ログ)"""
    cps = t['cps']
    st = cps[0]['start']
    cand, p = G.locate(st['near'])
    if 'on' in st:
        n0 = pick_start(G, cand, st['on'], st.get('from', 0)) if cand else G.nearest(p, st['on'])[0]
        wb = walk_back(G, n0, st['on'], st.get('back', 400), st.get('from', 0))
        path = [wb[0]]; cur = st['on']
        forced = (wb[1], G_edge_way(G, wb[0], wb[1])) if len(wb) > 1 else None
    else:
        n0 = cand[0] if cand else G.nearest(p, None, st['near'].get('snap'))[0]
        path = [n0]; cur = None; forced = None
    marks = [{'cp': cps[0], 'i': 0}]
    log = []
    after_via = False; back_at_src = False; prev_km = cps[0]['km']
    for cp in cps[1:]:
        gap = (cp['km'] - prev_km) * 1000.0
        pat = cp.get('onto') or cp.get('cross')
        min_gap = cp.get('minGap', max(0.0, gap * (0.3 if pat == '@service' else 0.5)))
        src = path[-1]
        prev = None if after_via or len(path) < 2 else path[-2]
        L0 = plen(G, path)
        if cp.get('end'):
            seg, _ = follow(G, src, prev, cur or '@any', max(gap, 50.0), forced)
            path += seg[1:]; forced = None
            marks.append({'cp': cp, 'i': len(path) - 1})
            log.append(f"  {cp['km']:8.2f} end      OSM {plen(G, path) - L0:6.0f} m / ノート {gap:6.0f} m")
            break
        if 'via' in cp:
            cand, p = G.locate(cp['via'])
            tgt = cand[0] if cand else G.nearest(p, None, cp['via'].get('snap'))[0]
            D = dijkstra(G, src, prev, cur, forced, service_w=1.6)
            if tgt not in D: raise LookupError(f'到達不能: via {cp["via"]}')
            seg = trace(D, tgt, src)
            base = len(path) - 1
            mk = {'cp': cp}
            if cur:
                for k in range(1, len(seg)):
                    w = G_edge_way(G, seg[k - 1], seg[k])
                    if w is not None and not G.match(w, cur): mk['leave_i'] = base + k - 1; break
            path += seg[1:]
            mk['i'] = len(path) - 1
            marks.append(mk)
            forced = None; after_via = True; cur = '@service'
            log.append(f"  {cp['km']:8.2f} via      OSM {plen(G, path) - L0:6.0f} m / ノート {gap:6.0f} m")
            prev_km = cp['km']; continue
        D = dijkstra(G, src, prev, cur, forced)
        if back_at_src and len(path) > 1:   # 敷地で折り返して入口に戻った直後: 入口の交差点自体が候補
            D[src] = (0.0, 0.0, path[-2], G_edge_way(G, path[-2], src))
            min_gap = 0.0
        best = None   # (実距離, ノード, 次の辺, 転向角)
        for n, (c, L, pn, pw) in D.items():
            if (n == src and not back_at_src) or pn is None or L < min_gap or not G.on(n, pat): continue
            if best is not None and L >= best[0]: continue
            if 'cross' in cp:   # 交差道路を直進で通過: 同じ道路で最も直進に近い辺へ続ける
                if G.degree(n) < 3 or G.match(pw, pat): continue
                b_in = G.bearing(pn, n); opts = []
                for m, w in G.adj.get(n, []):
                    if m == pn or G.match(w, pat): continue
                    a = wrap(G.bearing(n, m) - b_in)
                    if abs(a) <= 35: opts.append((0 if G.wname(w) == G.wname(pw) else 1, abs(a), m, w, a))
                if opts:
                    o = min(opts); best = (L, n, (o[2], o[3]), o[4])
                continue
            tr = cp['turn']; lo, hi = TURN_RANGE[tr]
            if tr == 'rab':
                if not G.is_rab(pw): continue
            else:
                if G.degree(n) < 3: continue
                if G.match(pw, pat) and not (cur and G.match(pw, cur)): continue   # 既に目的の道路上
            b_in = G.bearing(pn, n)
            for m, w in G.adj.get(n, []):
                if m == pn or not G.match(w, pat) or (tr == 'rab' and G.is_rab(w)): continue
                a = wrap(G.bearing(n, m) - b_in)
                if 'bearing' in cp and abs(wrap(G.bearing(n, m) - cp['bearing'])) > 45: continue   # 出口の絶対方位 (北 0°, 東 90°)
                if lo <= a <= hi and (best is None or L < best[0]): best = (L, n, (m, w), a)
        if best is None:
            G.partial = (path, marks, log)   # 診断用
            raise LookupError(f'候補なし: {cp}')
        L, n, fo, a = best
        seg = trace(D, n, src) if n != src else [src]
        back_at_src = False
        base = len(path) - 1
        path += seg[1:]
        mk = {'cp': cp, 'i': len(path) - 1, 'ang': a}
        if cp.get('turn') == 'rab':
            for k in range(1, len(seg)):
                w = G_edge_way(G, seg[k - 1], seg[k])
                if w is not None and G.is_rab(w): mk['rab_i'] = base + k - 1; break
        marks.append(mk)
        forced = fo; after_via = False
        if fo and 'cross' not in cp: cur = pat
        if cp.get('lot') and fo:   # 敷地に入って lot m 進み、同じ道を戻って入口へ (敷地内 U ターン)
            seg, _ = follow(G, path[-1], path[-2] if len(path) > 1 else None, '@service', cp['lot'], fo)
            path += seg[1:] + seg[-2::-1]
            mk['uturn_i'] = len(path) - len(seg)
            forced = None; back_at_src = True
        kind = cp.get('turn') or 'cross'
        log.append(f"  {cp['km']:8.2f} {kind:8s} OSM {L:6.0f} m / ノート {gap:6.0f} m  角度 {a:+5.0f}°  {pat}")
        prev_km = cp['km']
    if forced:   # 最後が右左折なら、その先の辺を 1 本足しておく
        path.append(forced[0])
    return path, marks, log


def G_edge_way(G, a, b):
    for m, w in G.adj.get(a, []):
        if m == b: return w
    for m, w in G.neighbours(a):
        if m == b: return w
    return None


def plen(G, path):
    return sum(G.dist(a, b) for a, b in zip(path, path[1:]))


# ---------------- 隅切り → 曲率プログラム ----------------
def _uturn_shape(r1=8.0, r2=10.0):
    """左 α (半径 r1) → 右 180+2α (半径 r2) → 左 α。横ずれ 0 で元の道に戻る α を二分法で求める"""
    def lat(al):
        x = h = 0.0
        for ang, rad in ((-al, r1), (math.pi + 2 * al, r2), (-al, r1)):
            n = 400; L = abs(ang) * rad; k = math.copysign(1 / rad, ang)
            for _ in range(n): h += k * L / n; x += math.sin(h) * L / n
        return x
    lo, hi = 0.2, 1.5
    for _ in range(50):
        m = (lo + hi) / 2
        if lat(m) > 0: lo = m
        else: hi = m
    al = (lo + hi) / 2
    return (al, r1), (math.pi + 2 * al, r2), (al, r1)


UTURN = _uturn_shape()


def fillet(G, path):
    """折れ線 → [(len, k)] と 各頂点の距離 (隅切り後)・各頂点の入射方位 (町の座標系, rad)"""
    pts = [G.xy[n] for n in path]
    # 重複/極短辺を除く (頂点 index の対応は keep で保持)
    keep = [0]
    for i in range(1, len(pts)):
        if math.dist(pts[i], pts[keep[-1]]) > 0.5: keep.append(i)
    P = [pts[i] for i in keep]
    nseg = len(P) - 1
    seg_len = [math.dist(P[i], P[i + 1]) for i in range(nseg)]
    brg = [math.atan2(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) for i in range(nseg)]
    b0 = brg[0]
    # 頂点ごとの転向角 (右 +)。折り返し (|θ|>170°) は右回り U ターン
    th = [0.0] * len(P)
    for i in range(1, nseg):
        d = (brg[i] - brg[i - 1] + math.pi) % (2 * math.pi) - math.pi
        if abs(d) > math.radians(170): d = math.pi
        th[i] = d
    # 隅切り半径: 交差点級の転向は 12 m、それ以外は辺長の半分が許す限り大きく
    tan_len = [0.0] * len(P); rad = [0.0] * len(P); uturn = [False] * len(P)
    for i in range(1, nseg):
        a = abs(th[i])
        if a < 1e-4: continue
        if a >= math.pi - 1e-6: uturn[i] = True; continue
        Rmax = 12.0 if a > math.radians(35) else 600.0
        avail = min(seg_len[i - 1] * (1.0 if i == 1 else 0.5), seg_len[i] * (1.0 if i == nseg - 1 else 0.5))
        r = min(Rmax, avail / math.tan(a / 2))
        rad[i] = r; tan_len[i] = r * math.tan(a / 2)
    prog = []; vdist = [0.0] * len(P); hin = [b0] * len(P)
    D = 0.0; H = 0.0
    def put(L, k):
        nonlocal D, H
        if L <= 1e-6: return
        if prog and abs(prog[-1][1] - k) < 1e-9: prog[-1][0] += L
        else: prog.append([L, k])
        D += L; H += L * k
    for i in range(nseg):
        # 辺 i の直線部 (両端の円弧の接線長を除く) → 頂点 i+1 の円弧
        put(max(0.0, seg_len[i] - tan_len[i] - tan_len[i + 1]), 0.0)
        j = i + 1
        if j < nseg:
            hin[j] = H
            if uturn[j]:   # 敷地内の折り返し: 左へ振ってから右回りのバルブで同じ道へ戻る
                (al, r1), (bl, r2), _ = UTURN
                vdist[j] = D + al * r1 + bl * r2 / 2
                put(al * r1, -1 / r1); put(bl * r2, 1 / r2); put(al * r1, -1 / r1)
            elif rad[j] > 0:
                arc = rad[j] * abs(th[j]); vdist[j] = D + arc / 2
                put(arc, math.copysign(1 / rad[j], th[j]))
            else:
                vdist[j] = D
    vdist[-1] = D; hin[-1] = H
    # 元の path index → 隅切り後の距離・入射方位
    full_d = [0.0] * len(path); full_h = [0.0] * len(path)
    ki = 0
    for i in range(len(path)):
        while ki + 1 < len(keep) and keep[ki + 1] <= i: ki += 1
        full_d[i] = vdist[ki]; full_h[i] = hin[ki]
    return prog, full_d, full_h, b0, D


def town_frame_heading(D_prog, prog, d):
    """曲率プログラム上の距離 d での方位 (町の座標系 rad)"""
    acc = 0.0; H = 0.0
    for L, k in prog:
        if d <= acc + L: return H + (d - acc) * k
        acc += L; H += L * k
    return H


LANE_W = 3.5


def way_lanes(G, w):
    """車線数 (一方通行=その向きの車線数 / 対面通行=片側の車線数)"""
    tg = G.ways[w]['tags']; hw = tg.get('highway', '').replace('_link', '')
    ow = tg.get('oneway') in ('yes', 'true', '1', '-1') or G.is_rab(w)
    try: n = int(str(tg.get('lanes', '')).split(';')[0])
    except ValueError: n = 0
    if n <= 0: n = 2 if (ow and hw in ('trunk', 'primary', 'motorway')) else 1
    return n if ow else max(1, n // 2)


def way_half(G, w):
    """交差道路の半幅 m (width タグ優先)"""
    tg = G.ways[w]['tags']
    try: return round(max(2.2, min(9.0, float(str(tg.get('width', '')).replace('m', '').strip()) / 2)), 2)
    except ValueError: pass
    if tg.get('highway') == 'service': return 2.6
    ow = tg.get('oneway') in ('yes', 'true', '1', '-1') or G.is_rab(w)
    n = way_lanes(G, w)
    return round(max(2.8, n * LANE_W / (2 if ow else 1)), 2)


def arm_shape(G, n, nb, w, used, b0, length=150.0):
    """交差道路を同じ名前の道で length m までたどった形 → [[方位(町の座標系 rad), 長さ m], ...]"""
    out = []; L = 0.0; pn, cur, wid = n, nb, w
    nm = G.wname(w)
    while True:
        d = G.dist(pn, cur); L += d
        bb = round(math.radians(G.bearing(pn, cur)) - b0, 3)
        if out and abs(out[-1][0] - bb) < 0.02: out[-1][1] = round(out[-1][1] + d, 1)
        else: out.append([bb, round(d, 1)])
        if L >= length: break
        b_in = G.bearing(pn, cur); best = None
        for m, w2 in G.neighbours(cur):
            if m == pn or (cur, m) in used: continue
            a = abs(wrap(G.bearing(cur, m) - b_in))
            k = (0 if (G.wname(w2) == nm and nm) or w2 == wid else 1, a)
            if a < 60 and (best is None or k < best[0]): best = (k, m, w2)
        if best is None: break
        pn, cur, wid = cur, best[1], best[2]
    return out


def carriageway_profile(G, path, kmof):
    """上下線分離 (一方通行で右側に対向の同名道路) と多車線の区間 → [[km 始, km 終, 片側車線数, 分離帯幅 m], ...]"""
    named = {}
    for wid, wy in G.ways.items():
        nm = G.wname(wid)
        if nm: named.setdefault(nm, []).append(wid)
    segs = []
    for i in range(len(path) - 1):
        a, b = path[i], path[i + 1]; w = G_edge_way(G, a, b)
        if w is None: continue
        tg = G.ways[w]['tags']; hw = tg.get('highway', '').replace('_link', '')
        L = G.dist(a, b)
        if hw in ('service', 'living_street') or L < 1.0 or G.is_rab(w):
            segs.append((i, 0, 0.0)); continue
        n = way_lanes(G, w)
        ow = tg.get('oneway') in ('yes', 'true', '1')
        med = None
        if ow and G.wname(w):
            (x1, y1), (x2, y2) = G.xy[a], G.xy[b]
            mx, my = (x1 + x2) / 2, (y1 + y2) / 2; br = G.bearing(a, b)
            rx, ry = math.sin(math.radians(br + 90)), math.cos(math.radians(br + 90))   # 右方向 (左側通行 → 対向は右)
            best = None
            for w2 in named.get(G.wname(w), []):
                if w2 == w or G.ways[w2]['tags'].get('oneway') not in ('yes', 'true', '1'): continue
                ns = [q for q in G.ways[w2]['nodes'] if q in G.xy]
                for c, d in zip(ns, ns[1:]):
                    if abs(wrap(G.bearing(c, d) - br - 180)) > 35: continue
                    (cx, cy), (dx, dy) = G.xy[c], G.xy[d]; ex, ey = dx - cx, dy - cy; LL = ex * ex + ey * ey or 1
                    tt = max(0, min(1, ((mx - cx) * ex + (my - cy) * ey) / LL)); px, py = cx + ex * tt, cy + ey * tt
                    side = (px - mx) * rx + (py - my) * ry; dd = math.hypot(px - mx, py - my)
                    if side > 3 and dd < 60 and (best is None or dd < best): best = dd
            if best is not None: med = max(0.6, min(25.0, best - n * LANE_W))
        if med is not None: segs.append((i, n, med))
        elif not ow and n >= 2: segs.append((i, n, 0.0))
        else: segs.append((i, 0, 0.0))
    # 分離帯が 14 m を超える = 上下線が別の道 → 片側だけの一方通行として扱う (-1)
    raw = []
    for i, n, med in segs:
        k0, k1 = kmof(i), kmof(i + 1)
        if k1 <= k0 or n <= 0: continue
        raw.append([k0, k1, min(n, 3), -1.0 if med > 14 else med])
    out = []
    for r in raw:   # 30 m 未満の隙間は埋め、同じ車線数で分離帯が近い区間は結合 (長さ加重平均)
        if out and out[-1][2] == r[2] and r[0] - out[-1][1] < 0.03 and (out[-1][3] < 0) == (r[3] < 0) and abs(out[-1][3] - r[3]) < 6:
            o = out[-1]; Lo = o[1] - o[0]; Ln = r[1] - r[0]
            o[3] = (o[3] * Lo + r[3] * Ln) / (Lo + Ln); o[1] = r[1]
        else: out.append(list(r))
    return [[round(a, 4), round(b, 4), n, round(m, 1)] for a, b, n, m in out if b - a >= 0.06]


def _seg_cross(A, B, C, D):
    (x1, y1), (x2, y2), (x3, y3), (x4, y4) = A, B, C, D
    den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
    if abs(den) < 1e-9: return None
    t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den; u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / den
    return t if 0 <= t <= 1 and 0 <= u <= 1 else None


def under_query(t):
    """橋の下を通るもの: 鉄道・川・水面・海岸線"""
    s, w, n, e = t['bbox']
    bb = f'{s},{w},{n},{e}'
    return (f'[out:json][timeout:180];('
            f'way[railway~"^(rail|light_rail|narrow_gauge|tram|busway)$"]({bb});'
            f'way[highway=busway]({bb});way[busway=guided]({bb});'
            f'way[waterway~"^(river|stream|canal|drain|ditch)$"]({bb});'
            f'way[natural~"^(water|coastline|bay)$"]({bb});'
            f'way[water]({bb});'
            f');out body;>;out skel qt;')


def load_under(G, d):
    """橋の下の線状物 → G.under = [(種別, 名前, [xy...], 閉じているか), ...]"""
    xy = {el['id']: G.proj(el['lat'], el['lon']) for el in d['elements'] if el['type'] == 'node' and 'lat' in el}
    out = []
    for el in d['elements']:
        if el['type'] != 'way': continue
        tg = el.get('tags', {}); pts = [xy[q] for q in el['nodes'] if q in xy]
        if len(pts) < 2: continue
        if tg.get('railway') or tg.get('busway') == 'guided' or tg.get('highway') == 'busway': kind = 'rail'
        else: kind = 'water'
        out.append((kind, (tg.get('name') or '')[:22], pts, el['nodes'][0] == el['nodes'][-1] and kind == 'water' and not tg.get('waterway')))
    G.under = out


def _in_poly(p, poly):
    x, y = p; c = False
    for (x1, y1), (x2, y2) in zip(poly, poly[1:] + poly[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1 or 1e-9) + x1: c = not c
    return c


def bridge_spans(G, path, kmof, b0):
    """経路の橋区間 (bridge=yes) と、その下を通る道路 → [[km 始, km 終, [[km, 方位, 名前, 半幅], ...]], ...]"""
    spans = []
    for i in range(len(path) - 1):
        w = G_edge_way(G, path[i], path[i + 1])
        if w is None or G.ways[w]['tags'].get('bridge') in (None, 'no'): continue
        k0, k1 = kmof(i), kmof(i + 1)
        if spans and k0 - spans[-1][1] < 0.015: spans[-1][1] = k1; spans[-1][3].append(i)
        else: spans.append([k0, k1, [], [i]])
    on = set(path)
    for sp in spans:
        for i in sp[3]:
            A, B = G.xy[path[i]], G.xy[path[i + 1]]
            for wid, wy in G.ways.items():
                if wy['tags'].get('bridge') not in (None, 'no'): continue
                ns = [q for q in wy['nodes'] if q in G.xy]
                for c, d in zip(ns, ns[1:]):
                    if c in on or d in on: continue
                    tt = _seg_cross(A, B, G.xy[c], G.xy[d])
                    if tt is None: continue
                    km = kmof(i) + (kmof(i + 1) - kmof(i)) * tt
                    sp[2].append([round(km, 4), round(math.radians(G.bearing(c, d)) - b0, 3), G.wname(wid)[:22], way_half(G, wid), 'road'])
        # 鉄道・川 (G.under): 線との交差は under に、水面の内側/海岸線との交差は水面の橋 (water)
        water = False; wk = []   # 水面: 区間全体 (water=True) か、水の線との交差 km (wk)
        for i in sp[3]:
            A, B = G.xy[path[i]], G.xy[path[i + 1]]
            for kind, name, pts, closed in getattr(G, 'under', []):
                for (cx, cy), (dx, dy) in zip(pts, pts[1:]):
                    tt = _seg_cross(A, B, (cx, cy), (dx, dy))
                    if tt is None: continue
                    km = kmof(i) + (kmof(i + 1) - kmof(i)) * tt
                    if kind == 'rail':
                        sp[2].append([round(km, 4), round(math.atan2(dx - cx, dy - cy) - b0, 3), name, 2.6, 'rail'])
                    elif not closed:
                        wk.append(km)
                        sp[2].append([round(km, 4), round(math.atan2(dx - cx, dy - cy) - b0, 3), name, 8.0, 'water'])
                if kind == 'water' and closed and _in_poly(((A[0] + B[0]) / 2, (A[1] + B[1]) / 2), pts): water = True
        # 水面の範囲 [km 始, km 終]: 区間が水面の内側なら全体、岸 (線) を 2 回以上横切るならその間、川の中心線 1 本なら ±12 m
        if water: sp.append([sp[0], sp[1]])
        elif len(wk) >= 2: sp.append([min(wk), max(wk)])
        elif wk: sp.append([wk[0] - 0.012, wk[0] + 0.012])
        else: sp.append(0)
        del sp[3]
    out = []
    for a, b, u, wtr in spans:
        if b - a < 0.01: continue
        u2 = []   # 同じ線が近くで二重に数えられたら 1 つに
        for x in sorted(u):
            if u2 and abs(u2[-1][0] - x[0]) < 0.01 and u2[-1][4] == x[4]: continue
            u2.append(x)
        out.append([round(a, 4), round(b, 4), u2, [round(max(a, wtr[0]), 4), round(min(b, wtr[1]), 4)] if wtr else 0])
    return out


def roundabouts(G, path, kmof, b0):
    """経路が通るラウンドアバウト → [{ks:[[km 入, km 出],...], d, b, R, hw, lanes, arms}]
    d/b: 最初の進入点から中心への距離 m と方位 (町の座標系 rad)。R: 中心から環道中心線まで m。hw: 環道の半幅 m
    arms: [[名前, 半幅, 経路か(1/0), 向き(+1 環へ入る/-1 出る/0 対面), 一方通行の相方 index or -1, [[方位, 中心からの距離], ...]]]
          折れ線は環との接点から外へ最大 90 m (同じ名前の道をたどる)"""
    wrap = lambda v: (v + math.pi) % (2 * math.pi) - math.pi
    out = []; i = 1
    while i < len(path):
        w = G_edge_way(G, path[i - 1], path[i])
        if w is None or not G.is_rab(w): i += 1; continue
        i0 = i - 1
        while i < len(path):
            w2 = G_edge_way(G, path[i - 1], path[i])
            if w2 is None or not G.is_rab(w2): break
            i += 1
        i1 = i - 1
        ring_ways, stack = set(), [G_edge_way(G, path[i0], path[i0 + 1])]
        while stack:
            cw = stack.pop()
            if cw in ring_ways: continue
            ring_ways.add(cw)
            for n in G.ways[cw]['nodes']:
                for w3 in G.node_ways.get(n, ()):
                    if w3 not in ring_ways and G.is_rab(w3): stack.append(w3)
        ring_nodes = []
        for cw in ring_ways:
            for n in G.ways[cw]['nodes']:
                if n in G.xy and n not in ring_nodes: ring_nodes.append(n)
        if len(ring_nodes) < 4: continue
        cx = sum(G.xy[n][0] for n in ring_nodes) / len(ring_nodes); cy = sum(G.xy[n][1] for n in ring_nodes) / len(ring_nodes)
        R = sum(math.hypot(G.xy[n][0] - cx, G.xy[n][1] - cy) for n in ring_nodes) / len(ring_nodes)
        if R > 70: continue
        # junction タグの無い環の一部 (環に沿うだけの道) も環に含める
        grown = True
        while grown:
            grown = False
            for n in list(ring_nodes):
                for w3 in G.node_ways.get(n, ()):
                    if w3 in ring_ways: continue
                    ns3 = [q for q in G.ways[w3]['nodes'] if q in G.xy]
                    if len(ns3) >= 2 and all(abs(math.hypot(G.xy[q][0] - cx, G.xy[q][1] - cy) - R) < 3.5 for q in ns3):
                        ring_ways.add(w3); grown = True
                        for q in ns3:
                            if q not in ring_nodes: ring_nodes.append(q)
        # 経路が環を進む区間を、タグの無い部分も含めて伸ばす
        while i1 + 1 < len(path) and G_edge_way(G, path[i1], path[i1 + 1]) in ring_ways: i1 += 1
        i = i1 + 1
        same = next((r for r in out if math.hypot(r['_c'][0] - cx, r['_c'][1] - cy) < 5), None)
        route_edges = {(path[i0 - 1], path[i0]) if i0 > 0 else None, (path[i1 + 1], path[i1]) if i1 + 1 < len(path) else None}
        if same:
            same['ks'].append([kmof(i0), kmof(i1)])
            for a in same['arms']:
                if a[6] in route_edges or (a[6][1], a[6][0]) in route_edges: a[2] = 1
            continue
        rw = next(iter(ring_ways)); lanes = way_lanes(G, rw)
        hw = round(max(3.6, lanes * 4.2) / 2, 2)
        ex, ey = G.xy[path[i0]]
        d = math.hypot(cx - ex, cy - ey); bc = wrap(math.atan2(cx - ex, cy - ey) - b0)
        polar = lambda q: [round(wrap(math.atan2(G.xy[q][0] - cx, G.xy[q][1] - cy) - b0), 4), round(math.hypot(G.xy[q][0] - cx, G.xy[q][1] - cy), 2)]
        arms = []
        for n in ring_nodes:
            for nb, w3 in G.neighbours(n):
                if G.is_rab(w3) or nb in ring_nodes: continue
                tg = G.ways[w3]['tags']
                if tg.get('highway') in ('service', 'footway', 'cycleway', 'path', 'track') or tg.get('area') == 'yes': continue
                ow = tg.get('oneway')
                fw = any(m == nb for m, ww in G.adj.get(n, []) if ww == w3)     # 環 → 外 へ通行可
                bw = any(m == n for m, ww in G.adj.get(nb, []) if ww == w3)     # 外 → 環 へ通行可
                dirn = 0 if (fw and bw) else (1 if bw else -1)
                # 同じ名前の道を 90 m まで外へたどる
                pts = [n, nb]; L = G.dist(n, nb); nm = G.wname(w3); prev, cur, cw = n, nb, w3
                while L < 90:
                    nxt = None
                    for m, ww in G.neighbours(cur):
                        if m == prev or m in pts or G.is_rab(ww): continue
                        rc = lambda q: math.hypot(G.xy[q][0] - cx, G.xy[q][1] - cy)
                        if rc(m) < rc(cur) - 1.0: continue   # 環の方へ戻る道 (上下線の相方) へは進まない
                        if ww == cw or (nm and G.wname(ww) == nm): nxt = (m, ww); break
                    if not nxt: break
                    prev, cur, cw = cur, nxt[0], nxt[1]; pts.append(cur); L += G.dist(prev, cur)
                pp = [polar(q) for q in pts]
                if max(q[1] for q in pp) < R + hw + 4: continue   # 環に沿うだけで外へ出ない道 (環の一部) は腕にしない
                arms.append([nm[:22], way_half(G, w3), 0, dirn, -1, pp, (n, nb)])
        for a in arms:
            if a[6] in route_edges or (a[6][1], a[6][0]) in route_edges: a[2] = 1
        # 一方通行の上下線の組 (同じ名前・入と出・離れた点が近い)
        for ia, a in enumerate(arms):
            if a[3] != 1 or a[4] >= 0: continue
            best, bd = -1, 1e9
            for ib, b in enumerate(arms):
                if b[3] != -1 or b[4] >= 0 or (a[0] and b[0] and a[0] != b[0]): continue
                pa, pb = a[5][-1], b[5][-1]
                xa = (pa[1] * math.sin(pa[0]), pa[1] * math.cos(pa[0])); xb = (pb[1] * math.sin(pb[0]), pb[1] * math.cos(pb[0]))
                dd = math.hypot(xa[0] - xb[0], xa[1] - xb[1])
                if dd < 60 and dd < bd: best, bd = ib, dd
            if best >= 0: a[4] = best; arms[best][4] = ia
        out.append({'_c': (cx, cy), 'ks': [[kmof(i0), kmof(i1)]], 'd': round(d, 2), 'b': round(bc, 4), 'R': round(R, 2), 'hw': hw, 'lanes': lanes, 'arms': arms})
    for r in out:
        del r['_c']
        r['arms'] = [a[:6] for a in r['arms']]
    return out


def build_town(G, t):
    path, marks, log = route_town(G, t)
    prog, vd, vh, b0, total = fillet(G, path)
    anchor = next((m for m in marks if m['cp'].get('anchor')), marks[1] if len(marks) > 1 else marks[0])
    km0 = anchor['cp']['km'] - vd[anchor.get('rab_i', anchor['i'])] / 1000.0
    kmof = lambda i: round(km0 + vd[i] / 1000.0, 4)
    man, cs, extra = {}, {}, {}
    on_path = {}
    for i, n in enumerate(path): on_path.setdefault(n, []).append(i)
    for m in marks:
        cp = m['cp']; i = m.get('rab_i', m['i'])
        if cp.get('man') is not None:
            man[f"{cp['man']:g}"] = [kmof(i), round(vh[i], 4)]
        if cp.get('uturnMan') is not None and 'uturn_i' in m:
            ui = m['uturn_i']; man[f"{cp['uturnMan']:g}"] = [kmof(ui), round(vh[ui], 4)]
        if cp.get('leave') is not None and 'leave_i' in m:
            li = m['leave_i']; man[f"{cp['leave']:g}"] = [kmof(li), round(vh[li], 4)]
        if cp.get('cs') is not None:
            cs[str(cp['cs'])] = kmof(m['i']) if 'via' in cp else None
        if cp.get('finish'):
            extra['finish'] = kmof(m['i'])
    # 信号・歩行者信号・ラウンドアバウト入口
    def near_path(nodes, rmax=30.0):
        out = []
        for s in nodes:
            if s in on_path: out.append(kmof(on_path[s][0])); continue
            x, y = G.xy[s]; bd, bi = 1e9, None
            for i, n in enumerate(path):
                d = math.hypot(G.xy[n][0] - x, G.xy[n][1] - y)
                if d < bd: bd, bi = d, i
            if bd <= rmax: out.append(kmof(bi))
        out.sort(); res = []
        for k in out:
            if not res or k - res[-1] > 0.04: res.append(k)
        return res
    sig = near_path(G.signals); ped = near_path(G.ped - G.signals)
    rab = []
    for k in range(1, len(path)):
        w = G_edge_way(G, path[k - 1], path[k]); w0 = G_edge_way(G, path[k - 2], path[k - 1]) if k > 1 else None
        if w is not None and G.is_rab(w) and not (w0 is not None and G.is_rab(w0)): rab.append(kmof(k - 1))
    # 交差道路の腕 (経路外の車道・名前付き or 主要道路): [km, 方位, 名前, 半幅, 形状[[方位, 長さ],...]]
    # 主要なものだけ残す: 幹線 (trunk/primary/secondary)、ルートが曲がる交差点、信号のある交差点の交差道路
    arms = []
    used = set()
    for a_, b_ in zip(path, path[1:]): used.add((a_, b_)); used.add((b_, a_))
    man_km = [kmof(m.get('rab_i', m['i'])) for m in marks if m['cp'].get('man') is not None or m['cp'].get('leave') is not None]
    man_km += [kmof(m['leave_i']) for m in marks if 'leave_i' in m]
    MAJOR = {'motorway', 'trunk', 'primary', 'secondary'}
    for i, n in enumerate(path):
        k = kmof(i)
        at_man = any(abs(k - q) < 0.025 for q in man_km)
        at_sig = any(abs(k - q) < 0.03 for q in sig)
        for nb, w in G.neighbours(n):
            if (n, nb) in used: continue   # 経路自身が通る辺 (2 回目の通過を含む)
            tg = G.ways[w]['tags']; hw0 = tg.get('highway', ''); hw = hw0.replace('_link', '')
            if G.is_rab(w): continue        # ラウンドアバウトの環道そのもの (経路外の部分) は描かない
            if hw0.endswith('_link') and not at_man: continue
            keep = (hw in MAJOR) or at_man or (at_sig and hw in ARM_CLASSES and tg.get('name'))
            if not keep: continue
            b = math.radians(G.bearing(n, nb)) - b0
            shape = arm_shape(G, n, nb, w, used, b0)
            arms.append([kmof(i), round(b, 4), G.wname(w)[:22], way_half(G, w), shape])
    arms.sort(key=lambda a: a[0])
    prof = carriageway_profile(G, path, kmof)
    bridges = bridge_spans(G, path, kmof, b0)
    rabs = roundabouts(G, path, kmof, b0)
    flat = [v for L, k in prog for v in (round(L, 2), round(k, 6))]
    out = {'name': t['name'], 'km0': round(km0, 4), 'len': round(total, 1), 'zone': t.get('zone', True),
           'prog': flat, 'man': man, 'sig': sig, 'ped': ped, 'rab': rab, 'arms': arms, 'prof': prof, 'bridges': bridges, 'rabs': rabs}
    if cs: out['cs'] = {k: v for k, v in cs.items() if v is not None}
    out.update(extra)
    x0, y0 = G.xy[path[0]]   # 経路の始点の緯度経度と最初の方位 (--frames 用。prog をここから積分すると経路になる)
    out['_frame'] = {'lat': round(y0 / G.ky + G.lat0, 7), 'lon': round(x0 / G.kx + G.lon0, 7), 'b0': round(b0, 6)}
    return out, log


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('out', help="出力 js (- = 書かない: --frames だけ作るとき)")
    ap.add_argument('--frames', default=None, help='町の経路の始点・方位を書く json (tools/fetch_buildings.py が使う)')
    ap.add_argument('--cache', default=None)
    ap.add_argument('--offline', action='store_true')
    ap.add_argument('--only', default=None)
    ap.add_argument('--endpoint', default=OVERPASS, help='Overpass API の URL (ミラー可)')
    a = ap.parse_args()
    ENDPOINT[0] = a.endpoint
    res = []
    for t in TOWNS:
        if a.only and t['name'] != a.only: continue
        print(f"== {t['name']}")
        cp = os.path.join(a.cache, re.sub(r'\W+', '_', t['name']).lower() + '.json') if a.cache else None
        d = overpass(town_query(t), cp, a.offline)
        s, w, n, e = t['bbox']
        G = Graph(d, (s + n) / 2, (w + e) / 2)
        cpu = cp[:-5] + '_under.json' if cp else None
        if a.offline and cpu and not os.path.exists(cpu):
            print('  (橋の下の鉄道・川のキャッシュなし — 取得するにはネット接続ありで実行)')
        else:
            load_under(G, overpass(under_query(t), cpu, a.offline))
        try:
            town, log = build_town(G, t)
        except LookupError as ex:
            print(f'  失敗: {ex} — この町は手続き生成のまま'); continue
        print('\n'.join(log))
        print(f"  区間 {town['km0']:.3f}–{town['km0'] + town['len'] / 1000:.3f} km ({town['len']:.0f} m)  "
              f"動作 {len(town['man'])}  信号 {len(town['sig'])}  RAB {len(town['rab'])}  交差道路 {len(town['arms'])}")
        for k, v in town['man'].items():
            print(f"    動作 {k:>8s} → {v[0]:.3f}  (差 {v[0] - float(k):+.3f} km)")
        res.append(town)
        time.sleep(1.0 if a.offline else 5.0)
    if a.frames:
        fr = {t['name']: dict(t['_frame'], km0=t['km0'], len=t['len']) for t in res}
        json.dump(fr, open(a.frames, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print(f'{len(fr)} 町の始点・方位 → {a.frames}')
    for t in res: t.pop('_frame', None)
    if a.out == '-': return
    js = ('"use strict";\n/* OSM (© OpenStreetMap contributors, ODbL) の道路形状 — tools/fetch_osm_towns.py で生成\n'
          ' prog: [長さ m, 曲率 1/m] の並び (右 +)。man: {ノートkm: [km, 進入方位rad, 曲がり損ね角deg]}\n'
          ' arms: [km, 方位rad(町の座標系), 名前] */\n'
          'const OSM_TOWNS=' + json.dumps(res, ensure_ascii=False, separators=(',', ':')) + ';\n')
    open(a.out, 'w', encoding='utf-8').write(js)
    print(f'{len(res)} 町 → {a.out}')


if __name__ == '__main__':
    main()
