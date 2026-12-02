#!/usr/bin/env python3
"""車体の外形 (STL) から、発電の倍率と面積を出す → analysis/eff-sens.js の --set にそのまま渡せる

使い方:
  python3 analysis/pv_geometry.py <車体の STL> [--cells all | flat:4.0 | box:0:0.38] [--tilt 40] [--n-cells 386 --cell-cm2 153.3] [--gamma 0.0029] [--out FILE]
  node analysis/eff-sens.js --set @analysis/out/pv-geometry.json --levels 0.85:1.15:0.025

 STL: mm、上が +y、鼻先が +z (tools/make_vehicle_mesh.py と同じ向き)。車体の STL・出力は実車の値なので、コミットしない (出力の既定は analysis/out/ = git 管理外)
 出すもの
  ・走行中 (平置き) の発電の倍率: 平らな水平の板 (同じセル面積) との比。面の向き・入射角の反射 (IAM, ゲームと同じ式)・キャノピーや車体の影・空の見える割合 (散乱)
    ルート上の実際の太陽の向き (車の進む向きに対する方位・高度、Day1 8 時〜Day5 16 時を一定の割合で進むと仮定) と、過去 21 年の天気の直達/散乱の割合で重み付け
    (天気は js/data/weather-hist-fine.bin があればそれ、無ければ weather-hist.js)
    → 太陽高度 0〜80° (10° ごと) の倍率 = ゲームの pvAltS
  ・傾けて充電の倍率: 上のシェル (キャノピー込み) を長辺の軸で --tilt° 傾けて太陽に向けたとき、平らな板 (同じ傾き) との比。朝夕 (高度 5〜25°) で重み付け → pvTiltK
  ・前面投影面積 (frontal)、横の投影面積、上から見た面積
 セルの場所 (--cells)
  all       : 上面のうちキャノピー以外の上向きの面 (面の傾き 53° まで) の全部 (既定。和大の配置はほぼ全面)
  flat:A    : 平らな順に A m²
  box:a:b   : キャノピーの前端から鼻先へ a〜b m・幅 ±0.44 m (キャノピー前のグループだけを見る)
 精度: 高さマップは 1 cm (影の計算は 2 cm)。張り出し (上面の下に隠れた面) は扱わない。ストリング単位の不一致の損失は入れていない (全セルにバイパスダイオードがある前提)
"""
import sys, os, json, struct, subprocess, time
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D2R = np.pi / 180
iam = lambda c: np.where(c <= 0, 0.0, (1 - np.exp(-np.maximum(c, 0) / 0.16)) / (1 - np.exp(-1 / 0.16)))


def args():
    a = {"cells": "all", "tilt": 40.0, "out": os.path.join(ROOT, "analysis", "out", "pv-geometry.json")}
    pos = []; it = iter(sys.argv[1:])
    for x in it:
        if x.startswith("--"): a[x[2:]] = next(it)
        else: pos.append(x)
    if not pos or "help" in a: print(__doc__); sys.exit(1)
    a["stl"] = pos[0]; return a


def load_stl(p):
    b = open(p, "rb").read(); n = struct.unpack("<I", b[80:84])[0]
    if 84 + n * 50 != len(b): raise SystemExit("バイナリ形式の STL ではありません")
    v = np.frombuffer(b, dtype=np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")]), count=n, offset=84)["v"].astype(np.float64) / 1000.0
    fn = np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0]); ar = np.linalg.norm(fn, axis=1); ok = ar > 1e-14
    return v[ok], fn[ok] / ar[ok][:, None]


def raster(P2, y, fn, G, flag=None):
    """上から見た z-buffer。P2: 三角形の (横, 前後) [n,3,2]、y: 高さ [n,3]。セル中心で高さを補間し、いちばん高い面を残す"""
    x0, z0 = P2[..., 0].min(), P2[..., 1].min(); nx = int((P2[..., 0].max() - x0) / G) + 2; nz = int((P2[..., 1].max() - z0) / G) + 2
    H = np.full((nz, nx), -np.inf); N = np.zeros((nz, nx, 3)); F = np.zeros((nz, nx), bool)
    lo = np.floor((P2.min(1) - [x0, z0]) / G - 0.5).astype(int); hi = np.ceil((P2.max(1) - [x0, z0]) / G - 0.5).astype(int)
    for t in np.nonzero(np.abs(fn[:, 1]) > 1e-6)[0]:
        xs = np.arange(max(0, lo[t, 0]), min(nx, hi[t, 0] + 1)); zs = np.arange(max(0, lo[t, 1]), min(nz, hi[t, 1] + 1))
        if not len(xs) or not len(zs): continue
        X, Z = np.meshgrid(x0 + (xs + 0.5) * G, z0 + (zs + 0.5) * G); A, B, C = P2[t]
        d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1])
        if abs(d) < 1e-14: continue
        l1 = ((B[1] - C[1]) * (X - C[0]) + (C[0] - B[0]) * (Z - C[1])) / d; l2 = ((C[1] - A[1]) * (X - C[0]) + (A[0] - C[0]) * (Z - C[1])) / d; l3 = 1 - l1 - l2
        m = (l1 >= -1e-9) & (l2 >= -1e-9) & (l3 >= -1e-9)
        if not m.any(): continue
        h = l1 * y[t, 0] + l2 * y[t, 1] + l3 * y[t, 2]; ix = np.ix_(zs, xs); sub = H[ix]; u = m & (h > sub)
        if u.any():
            sub[u] = h[u]; H[ix] = sub; q = N[ix]; q[u] = fn[t] * (1 if fn[t, 1] > 0 else -1); N[ix] = q
            if flag is not None: f = F[ix]; f[u] = flag[t]; F[ix] = f
    return H, N, F, x0, z0


def silhouette(P2, G=0.005):
    o = P2.reshape(-1, 2).min(0); sz = ((P2.reshape(-1, 2).max(0) - o) / G).astype(int) + 2; M = np.zeros(sz, bool)
    lo = np.floor((P2.min(1) - o) / G).astype(int); hi = np.ceil((P2.max(1) - o) / G).astype(int)
    for t in range(len(P2)):
        xs = np.arange(lo[t, 0], hi[t, 0] + 1); ys = np.arange(lo[t, 1], hi[t, 1] + 1); X, Y = np.meshgrid(o[0] + (xs + 0.5) * G, o[1] + (ys + 0.5) * G, indexing="ij"); A, B, C = P2[t]
        d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1])
        if abs(d) < 1e-14: continue
        l1 = ((B[1] - C[1]) * (X - C[0]) + (C[0] - B[0]) * (Y - C[1])) / d; l2 = ((C[1] - A[1]) * (X - C[0]) + (A[0] - C[0]) * (Y - C[1])) / d
        M[np.ix_(xs, ys)] |= (l1 >= -1e-6) & (l2 >= -1e-6) & (1 - l1 - l2 >= -1e-6)
    return float(M.sum() * G * G)


def pool2(H, N, f=2):
    """高さマップを f 倍粗く (高さは最大、法線はその点のもの)"""
    nz, nx = H.shape[0] // f, H.shape[1] // f
    Hs = H[:nz * f, :nx * f].reshape(nz, f, nx, f).transpose(0, 2, 1, 3).reshape(nz, nx, f * f)
    Ns = N[:nz * f, :nx * f].reshape(nz, f, nx, f, 3).transpose(0, 2, 1, 3, 4).reshape(nz, nx, f * f, 3)
    am = np.argmax(np.where(np.isfinite(Hs), Hs, -1e9), axis=2)
    return np.take_along_axis(Hs, am[..., None], 2)[..., 0], np.take_along_axis(Ns, am[..., None, None], 2)[:, :, 0]


def visible(H, cells, hc, G, alt, az):
    """高さマップの上を太陽へ向かって進み、さえぎる面があるか。az: 0 = 鼻先 (+z), 90° = +x"""
    s = np.array([np.sin(az) * np.cos(alt), np.sin(alt), np.cos(az) * np.cos(alt)]); ok = np.ones(len(hc), bool)
    hz = np.hypot(s[0], s[2]); Hp = np.where(np.isfinite(H), H, -9.0); hmax = H[np.isfinite(H)].max()
    if hz < 1e-9: return s, ok
    dx, dz = s[0] / hz, s[2] / hz; L = min(8.0, (hmax - hc.min()) / np.tan(alt) + G)
    for k in range(1, int(L / G) + 1):
        zz = np.rint(cells[:, 0] + k * dz).astype(int); xx = np.rint(cells[:, 1] + k * dx).astype(int)
        inb = (zz >= 0) & (zz < H.shape[0]) & (xx >= 0) & (xx < H.shape[1])
        if not inb.any(): break
        h = np.full(len(hc), -9.0); h[inb] = Hp[zz[inb], xx[inb]]; ok &= ~(h > hc + k * G * np.tan(alt) + 0.003)
    return s, ok


def sunpos(lat, lon, doy, h):
    B = 2 * np.pi * (doy - 81) / 364; eot = 9.87 * np.sin(2 * B) - 7.53 * np.cos(B) - 1.5 * np.sin(B); sh = h + (4 * (lon - 142.5) + eot) / 60; g = 2 * np.pi / 365 * (doy - 1)
    dl = 0.006918 - 0.399912 * np.cos(g) + 0.070257 * np.sin(g) - 0.006758 * np.cos(2 * g) + 0.000907 * np.sin(2 * g) - 0.002697 * np.cos(3 * g) + 0.00148 * np.sin(3 * g)
    la = lat * D2R; ha = (sh - 12) * 15 * D2R
    alt = np.arcsin(np.clip(np.sin(la) * np.sin(dl) + np.cos(la) * np.cos(dl) * np.cos(ha), -1, 1))
    az = np.arctan2(-np.sin(ha) * np.cos(dl), np.cos(la) * np.sin(dl) - np.sin(la) * np.cos(dl) * np.cos(ha))
    return alt, az % (2 * np.pi)


def node_json(code):
    return json.loads(subprocess.run(["node", "-e", code], cwd=ROOT, check=True, capture_output=True, text=True).stdout)


def main():
    a = args(); t0 = time.time()
    v, fn = load_stl(a["stl"])
    V = v.reshape(-1, 3); L, Wd, Ht = np.ptp(V[:, 2]), np.ptp(V[:, 0]), np.ptp(V[:, 1])
    print(f"外形: 長さ {L:.3f} m・幅 {Wd:.3f} m・高さ {Ht:.3f} m・三角形 {len(v):,}", file=sys.stderr)
    if not (3 < L < 7 and 0.8 < Wd < 2.5): print("  注意: 寸法が車らしくありません (単位 mm・鼻先 +z・上 +y を確かめてください)", file=sys.stderr)
    frontal = silhouette(v[:, :, [0, 1]]); side = silhouette(v[:, :, [2, 1]])

    # ---- 上から見た高さマップ (1 cm) → 2 cm
    H1, N1, _, x0, z0 = raster(v[:, :, [0, 2]], v[:, :, 1], fn, 0.01)
    top = float(np.isfinite(H1).sum() * 1e-4)
    H, N = pool2(H1, N1); G = 0.02; x0 += 0; fin = np.isfinite(H); ny = N[..., 1]
    deckTop = np.percentile(H[fin & (ny > 0.95)], 97); can = fin & (H > deckTop + 0.004)
    near = can.copy()
    for _ in range(2):
        m = near.copy(); m[1:] |= near[:-1]; m[:-1] |= near[1:]; m[:, 1:] |= near[:, :-1]; m[:, :-1] |= near[:, 1:]; near = m
    deck = fin & ~near & (ny > 0.6); cellA = G * G / np.maximum(ny, 0.3)
    mode = a["cells"]
    if mode.startswith("flat:"):
        A = float(mode[5:]); idx = np.argwhere(deck); o = np.argsort(np.arccos(np.clip(ny[deck], -1, 1)), kind="stable"); k = np.searchsorted(np.cumsum(cellA[deck][o]), A)
        sel = np.zeros_like(deck); sel[tuple(idx[o[:k + 1]].T)] = True
    elif mode.startswith("box:"):
        p, q = [float(x) for x in mode[4:].split(":")]; Z, X = np.meshgrid(z0 + (np.arange(H.shape[0]) + 0.5) * G, x0 + (np.arange(H.shape[1]) + 0.5) * G, indexing="ij")
        cz = Z[can].max(); sel = deck & (Z >= cz + p) & (Z < cz + q) & (np.abs(X) < 0.44)
    else: sel = deck
    cells = np.argwhere(sel); hc = H[sel]; nc = N[sel]; ac = cellA[sel]
    tilt_deg = np.degrees(np.arccos(np.clip(nc[:, 1], -1, 1)))
    print(f"セルの場所 ({mode}): {ac.sum():.2f} m² (上面 {cellA[deck].sum():.2f} m²・キャノピー {can.sum() * G * G:.2f} m²)、面の傾き 平均 {tilt_deg.mean():.1f}° 最大 {tilt_deg.max():.1f}°", file=sys.stderr)

    # ---- 平置き: 太陽の高度 × 車から見た方位ごとの直達の倍率、散乱の倍率
    ALT = np.radians(np.arange(1, 90, 2.0)); AZ = np.radians(np.arange(0, 360, 10.0)); Bm = np.zeros((len(ALT), len(AZ))); Ds = Dw = 0.0
    for i, al in enumerate(ALT):
        for j, az in enumerate(AZ):
            s, ok = visible(H, cells, hc, G, al, az); c = np.maximum(nc @ s, 0)
            Bm[i, j] = (ac * c * iam(c) * ok).sum() / ac.sum() / (np.sin(al) * iam(np.sin(al)))
            w = np.cos(al); Ds += w * (ac * c * ok).sum() / ac.sum(); Dw += w * np.sin(al)
    Dk = Ds / Dw

    # ---- ルートの太陽の向きと過去の天気で重み付け
    ctxf = a.get("ctx")
    if not ctxf:
        ctxf = os.path.join(ROOT, "analysis", "out", "route-ctx.json"); os.makedirs(os.path.dirname(ctxf), exist_ok=True)
        if not os.path.exists(ctxf): subprocess.run(["node", "analysis/eff-sens.js", "--dump-ctx", ctxf], cwd=ROOT, check=True)
    ctx = json.load(open(ctxf))["ctx"]; seg = ctx["seg"]; segk = np.array([s_["k0"] for s_ in seg]); TOT = ctx["total"]; doy0 = ctx["doy0"]
    WH = node_json('const fs=require("fs"),vm=require("vm"),b={};let W;if(fs.existsSync("js/data/weather-hist-fine.bin")){const f=fs.readFileSync("js/data/weather-hist-fine.bin");W=require("./js/wx-fine.js").decode(f.buffer.slice(f.byteOffset,f.byteOffset+f.length));}'
                   'else{vm.runInNewContext(fs.readFileSync("js/data/weather-hist.js","utf8").replace("var WEATHER_HIST","this.WEATHER_HIST"),b);W=b.WEATHER_HIST;}'
                   'const o={loc:W.loc,dni:[],dhi:[]};for(let l=0;l<W.loc.length;l++){const a=[],c=[];for(let h=0;h<W.hours;h++){let s=0,t=0,n=0;for(const y in W.years){const d=W.years[y].dni[l][h],f=W.years[y].dhi[l][h];if(d!=null&&f!=null){s+=d;t+=f;n++;}}a.push(n?s/n:0);c.push(n?t/n:0);}o.dni.push(a);o.dhi.push(c);}process.stdout.write(JSON.stringify(o));')
    loc = np.array(WH["loc"]); T = [(d, h) for d in range(5) for h in np.arange(8.05, 17, 0.1)]; S = []
    for n, (d, h) in enumerate(T):
        km = TOT * n / len(T); s_ = seg[int(np.clip(np.searchsorted(segk, km) - 1, 0, len(seg) - 1))]
        alt, az = sunpos(s_["lat"], s_["lon"], doy0 + d, h); li = int(np.argmin(abs(loc[:, 0] - km))); th = int((d + 2) * 24 + h)   # データは 8/22 0 時から、Day1 = 8/24
        S.append((alt, (az - s_["b"]) % (2 * np.pi), WH["dni"][li][th], WH["dhi"][li][th]))
    S = np.array(S); alt, rel, dni, dhi = S.T
    ii = np.clip(np.interp(alt, ALT, np.arange(len(ALT))), 0, len(ALT) - 1); jj = rel / (2 * np.pi) * len(AZ)
    i0 = np.floor(ii).astype(int); i1 = np.minimum(i0 + 1, len(ALT) - 1); u = ii - i0; j0 = np.floor(jj).astype(int) % len(AZ); j1 = (j0 + 1) % len(AZ); w = jj - np.floor(jj)
    kb = Bm[i0, j0] * (1 - u) * (1 - w) + Bm[i1, j0] * u * (1 - w) + Bm[i0, j1] * (1 - u) * w + Bm[i1, j1] * u * w
    m = alt > 0; Bp = dni * np.sin(alt) * iam(np.sin(alt)); Dp = dhi * 0.95
    drive = float(((kb * Bp + Dk * Dp)[m]).sum() / (Bp + Dp)[m].sum())
    curve = []
    for k in range(9):
        mm = m & (np.abs(alt / D2R - k * 10) <= 5)
        if mm.any(): curve.append(float((kb * Bp + Dk * Dp)[mm].sum() / (Bp + Dp)[mm].sum()))
        else: curve.append(float(np.interp(k * 10 * D2R, ALT, Bm.mean(1)) * 0.85 + Dk * 0.15))   # レース中に無い高度: 方位の平均・散乱 15 %
    if not np.isfinite(curve[0]) or not (m & (alt / D2R <= 5)).any(): curve[0] = curve[1]

    # ---- 傾けて充電: 上のシェル (y > 0.15 m の面。キャノピー込み) を長辺の軸で傾ける
    c3 = v.mean(1); up = c3[:, 1] > deckTop - 0.22; vu, fu = v[up], fn[up]; cu = c3[up]
    cellT = (cu[:, 1] <= deckTop + 0.004) & (np.abs(fu[:, 1]) > 0.6)
    if mode != "all": print("  傾けて充電は、上面の全部をセルとして計算します", file=sys.stderr)
    tr = np.radians(float(a["tilt"])); R = np.array([[np.cos(tr), np.sin(tr), 0], [-np.sin(tr), np.cos(tr), 0], [0, 0, 1]]).T   # 上向きの面 → +x 側へ傾く
    w3 = vu @ R; f3 = fu @ R
    Ht, Nt, Ft, _, _ = raster(w3[:, :, [0, 2]], w3[:, :, 1], f3, G, cellT)
    st = Ft & np.isfinite(Ht); cT = np.argwhere(st); hT = Ht[st]; nT = Nt[st]
    tiltRows = []; tw = tn = 0.0
    for altd in [5, 10, 15, 20, 25, 30, 45]:
        r = []
        for dev in [-20, 0, 20]:
            s, ok = visible(Ht, cT, hT, G, np.radians(altd), np.radians(90 + dev)); q = np.maximum(nT @ s, 0); qf = max(0.0, np.sin(tr) * s[0] + np.cos(tr) * s[1])
            A = 1 / np.maximum(nT[:, 1], 0.3)   # 面の実際の面積で重み付け (投影の画素 ÷ 傾き)
            r.append((A * q * iam(q) * ok).sum() / A.sum() / (qf * iam(qf)))
        tiltRows.append((altd, float(np.mean(r))))
        if altd <= 25: tw += np.mean(r); tn += 1
    tiltK = float(tw / tn)

    out = {"kind": "pv-geometry", "stl": os.path.basename(a["stl"]), "cells": mode, "cellArea": float(ac.sum()), "topArea": top, "frontal": frontal, "sideArea": side,
           "drive": drive, "driveBeam": float((kb * Bp)[m].sum() / Bp[m].sum()), "diffuse": float(Dk), "tiltK": tiltK, "tilt": float(a["tilt"]), "tiltByAlt": tiltRows,
           "set": {"frontal": round(frontal, 4), "pvAltS": json.dumps([round(x, 4) for x in curve]), "pvTiltK": round(tiltK, 4)}}
    if "n-cells" in a:
        out["set"]["arrayArea"] = round(int(a["n-cells"]) * float(a.get("cell-cm2", 153.3)) / 1e4, 4)
    if "cell-eff" in a: out["set"]["cellEff"] = float(a["cell-eff"])
    if "gamma" in a: out["set"]["_gamma"] = float(a["gamma"])
    os.makedirs(os.path.dirname(os.path.abspath(a["out"])), exist_ok=True); json.dump(out, open(a["out"], "w"), ensure_ascii=False, indent=1)
    print(f"前面投影面積 {frontal:.3f} m²・横の投影面積 {side:.3f} m²・上から見た面積 {top:.2f} m²")
    print(f"走行中 (平置き) の発電の倍率 {drive:.4f} (直達 {out['driveBeam']:.4f}・散乱 {Dk:.4f})")
    print("  太陽高度 0〜80° (10° ごと): " + ", ".join(f"{x:.3f}" for x in curve))
    print(f"傾けて充電 ({a['tilt']}°) の倍率 {tiltK:.4f} (高度 5〜25° の平均)  " + "  ".join(f"{al}°: {x:.3f}" for al, x in tiltRows))
    print(f"書き出し: {a['out']}  ({time.time() - t0:.0f} 秒)  → node analysis/eff-sens.js --set @{a['out']}")


if __name__ == "__main__":
    main()
