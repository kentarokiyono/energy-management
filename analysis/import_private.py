#!/usr/bin/env python3
"""実車のデータを取り込む: 渡したファイルを種類で見分けて、git 管理外の置き場所へ入れ、解析ツールが自動で使えるようにする

使い方: python3 analysis/import_private.py <ファイル…> [--panel '{"nCells":386,"cellCm2":153.3,"cellEff":0.24,"gamma":0.0029}'] [--flip-up] [--flip-nose]
        python3 analysis/import_private.py --status          (今あるデータの一覧)
 見分け方と置き場所 (private/ と js/data/vehicle-private.js は .gitignore 済み。コミットされない)
  ・車体の外形 STL / STEP (.stl .step .stp) → private/models/body.stl (STEP は gmsh で三角形に直す。mm、上 +y、鼻先 +z にそろえる)
       → そのあと analysis/pv_geometry.py を自動で実行 → private/vehicle/pv-geometry.json (発電の倍率・前面投影面積など)
  ・諸元 vehicle-private.js (VEHICLE_PRIVATE を含む .js)   → js/data/vehicle-private.js (ゲームがそのまま読む)
  ・傾向タブの「コマンド用の設定を書き出す」(trend-ctx.json) → private/vehicle/trend-ctx.json
  ・日射計の記録 (.csv、列に ghi か 日射 を含む)          → private/irradiance/
  ・走行ログ (そのほかの .csv / .xlsx / .txt)               → private/logs/
  ・パネルの値 (--panel、または panel.json)                 → private/vehicle/panel.json (セルの枚数・1 枚の面積・効率・温度係数)
 解析ツールの既定: analysis/eff-sens.js は private/vehicle/pv-geometry.json と panel.json を (諸元に同じ値が無いものだけ) 使う。
                  analysis/check_weather.py は private/irradiance/ の CSV を使う
 STEP の読み込みには gmsh が要る: pip install gmsh (Linux では libglu1-mesa も)
"""
import os, sys, json, shutil, struct, subprocess, re
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PRIV = os.environ.get("PRIVATE_DIR") or os.path.join(ROOT, "private")   # テストでは別の場所に
D = {k: os.path.join(PRIV, k) for k in ["models", "vehicle", "irradiance", "logs"]}


def mk():
    for p in D.values(): os.makedirs(p, exist_ok=True)


def step_to_stl(src, dst):
    try: import gmsh
    except Exception as e: raise SystemExit(f"STEP を読むには gmsh が要ります (pip install gmsh): {e}")
    gmsh.initialize(); gmsh.option.setNumber("General.Terminal", 0)
    try:
        gmsh.option.setString("Geometry.OCCTargetUnit", "MM")
        gmsh.model.occ.importShapes(src); gmsh.model.occ.synchronize()
        gmsh.option.setNumber("Mesh.MeshSizeMax", 15.0); gmsh.option.setNumber("Mesh.MeshSizeMin", 1.0)
        gmsh.option.setNumber("Mesh.MeshSizeFromCurvature", 24); gmsh.option.setNumber("Mesh.Binary", 1)
        gmsh.model.mesh.generate(2); gmsh.write(dst)
    finally: gmsh.finalize()


def read_stl(p):
    b = open(p, "rb").read()
    if len(b) >= 84:
        n = struct.unpack("<I", b[80:84])[0]
        if 84 + n * 50 == len(b):
            return np.frombuffer(b, dtype=np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")]), count=n, offset=84)["v"].astype(np.float64)
    t = b.decode("latin-1")   # ASCII STL
    if "facet" not in t: raise SystemExit("STL として読めません: " + p)
    vs = np.array(re.findall(r"vertex\s+(\S+)\s+(\S+)\s+(\S+)", t), float); return vs.reshape(-1, 3, 3)


def write_stl(p, v):
    v = v.astype("<f4"); n = np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0]); n /= np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]
    rec = np.zeros(len(v), dtype=np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")])); rec["n"] = n; rec["v"] = v
    with open(p, "wb") as f: f.write(b"body (import_private.py)".ljust(80, b" ") + struct.pack("<I", len(v)) + rec.tobytes())


def orient(v, flip_up=False, flip_nose=False):
    """単位を mm に、いちばん長い向きを前後 (z)、いちばん短い向きを上下 (y) にそろえる"""
    ext = np.ptp(v.reshape(-1, 3), 0)
    if ext.max() < 20: v = v * 1000; ext = ext * 1000; print("  単位: m と判断して mm に直した")
    order = np.argsort(ext)   # 短い → 長い: 上下, 横, 前後
    v = v[..., [order[1], order[0], order[2]]]   # x 横, y 上, z 前後
    if np.linalg.det(np.eye(3)[[order[1], order[0], order[2]]]) < 0: v[..., 0] *= -1   # 鏡写しにしない
    if flip_up: v[..., 1] *= -1; v[..., 0] *= -1
    if flip_nose: v[..., 2] *= -1; v[..., 0] *= -1
    c = (v.reshape(-1, 3).min(0) + v.reshape(-1, 3).max(0)) / 2; v = v - [c[0], 0, 0]
    e = np.ptp(v.reshape(-1, 3), 0); print(f"  外形: 長さ {e[2] / 1000:.3f} m・幅 {e[0] / 1000:.3f} m・高さ {e[1] / 1000:.3f} m")
    return v


def preview(stl, png):
    """上から・横から見た図 (向きの確認用)"""
    try: from PIL import Image, ImageDraw
    except Exception: return
    v = read_stl(stl) / 1000; P = v.reshape(-1, 3); W, Hh = 900, 520; im = Image.new("RGB", (W, Hh), (250, 250, 248)); d = ImageDraw.Draw(im)
    zx = (P[:, 2].min(), P[:, 2].max()); s = (W - 40) / (zx[1] - zx[0])
    for (ax, y0, lab) in [(0, 150, "上から (左が鼻先 +z)"), (1, 400, "横から (上が +y)")]:
        X = 20 + (zx[1] - v[:, :, 2]) * s; Y = y0 - v[:, :, ax] * s
        for t in range(0, len(v), max(1, len(v) // 40000)): d.polygon([(X[t, k], Y[t, k]) for k in range(3)], outline=(60, 90, 140))
        d.text((10, y0 - 140 if ax == 0 else y0 - 120), lab, fill=(0, 0, 0))
    im.save(png)


def run_geometry():
    stl = os.path.join(D["models"], "body.stl")
    if not os.path.exists(stl): return
    cmd = [sys.executable, os.path.join(ROOT, "analysis", "pv_geometry.py"), stl, "--out", os.path.join(D["vehicle"], "pv-geometry.json")]
    pn = os.path.join(D["vehicle"], "panel.json")
    if os.path.exists(pn):
        p = json.load(open(pn))
        if p.get("nCells"): cmd += ["--n-cells", str(p["nCells"]), "--cell-cm2", str(p.get("cellCm2", 153.3))]
        if p.get("cellEff"): cmd += ["--cell-eff", str(p["cellEff"])]
        if p.get("gamma"): cmd += ["--gamma", str(p["gamma"])]
        if p.get("tilt"): cmd += ["--tilt", str(p["tilt"])]
    print("発電の倍率・面積を計算 (約 1 分)…"); subprocess.run(cmd, check=True)


def status():
    rows = [("諸元 (ゲームが読む)", os.path.join(ROOT, "js", "data", "vehicle-private.js")), ("車体の外形", os.path.join(D["models"], "body.stl")),
            ("発電の倍率・面積", os.path.join(D["vehicle"], "pv-geometry.json")), ("パネルの値", os.path.join(D["vehicle"], "panel.json")),
            ("傾向タブの設定", os.path.join(D["vehicle"], "trend-ctx.json"))]
    print("実車のデータ:")
    for n, p in rows: print(f"  {'○' if os.path.exists(p) else '×'} {n}: {os.path.relpath(p, ROOT)}")
    for k, n in [("irradiance", "日射計の記録"), ("logs", "走行ログ")]:
        fs = sorted(os.listdir(D[k])) if os.path.isdir(D[k]) else []; print(f"  {'○' if fs else '×'} {n}: {len(fs)} 件 ({os.path.relpath(D[k], ROOT)}/)")


def main():
    args = sys.argv[1:]
    if not args or "-h" in args or "--help" in args: print(__doc__); sys.exit(0)
    mk()
    if "--status" in args: status(); return
    flip_up, flip_nose = "--flip-up" in args, "--flip-nose" in args; model = False; files = []; it = iter(args)
    for a in it:
        if a == "--panel":
            p = json.loads(next(it)); json.dump(p, open(os.path.join(D["vehicle"], "panel.json"), "w"), ensure_ascii=False, indent=1); print("パネルの値 → private/vehicle/panel.json"); model = True
        elif not a.startswith("--"): files.append(a)
    for f in files:
        if not os.path.isfile(f): print("ありません: " + f); continue
        n = os.path.basename(f); ext = os.path.splitext(n)[1].lower()
        if ext in (".stl", ".step", ".stp"):
            dst = os.path.join(D["models"], "body.stl"); print(f"車体の外形: {n}")
            if ext == ".stl": v = read_stl(f)
            else: tmp = dst + ".step.stl"; step_to_stl(f, tmp); v = read_stl(tmp); os.remove(tmp); print(f"  STEP → 三角形 {len(v):,}")
            write_stl(dst, orient(v, flip_up, flip_nose)); shutil.copy(f, os.path.join(D["models"], "original" + ext))
            preview(dst, os.path.join(D["models"], "body-preview.png")); print("  向きの確認: private/models/body-preview.png (違えば --flip-up / --flip-nose を付けて取り込み直す)"); model = True
        elif ext == ".js" and "VEHICLE_PRIVATE" in open(f, encoding="utf-8", errors="ignore").read():
            shutil.copy(f, os.path.join(ROOT, "js", "data", "vehicle-private.js")); print(f"諸元: {n} → js/data/vehicle-private.js")
        elif ext == ".json":
            d = json.load(open(f, encoding="utf-8"))
            if d.get("kind") == "trend-ctx": shutil.copy(f, os.path.join(D["vehicle"], "trend-ctx.json")); print(f"傾向タブの設定: {n} → private/vehicle/trend-ctx.json")
            elif "nCells" in d or "cellEff" in d: shutil.copy(f, os.path.join(D["vehicle"], "panel.json")); print(f"パネルの値: {n}"); model = True
            else: shutil.copy(f, os.path.join(D["logs"], n)); print(f"不明な JSON → private/logs/{n}")
        elif ext == ".csv":
            head = open(f, encoding="utf-8-sig", errors="ignore").readline().lower()
            k = "irradiance" if ("ghi" in head or "日射" in head or "irradiance" in head or "pyrano" in head) else "logs"
            shutil.copy(f, os.path.join(D[k], n)); print(f"{'日射計の記録' if k == 'irradiance' else '走行ログ'}: {n} → private/{k}/")
        else:
            shutil.copy(f, os.path.join(D["logs"], n)); print(f"走行ログ (として保存): {n} → private/logs/")
    if model: run_geometry()
    status()


if __name__ == "__main__":
    main()
