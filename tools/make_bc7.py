#!/usr/bin/env python3
"""画質「PV」の絵 (.webp) から、GPU がそのまま貼れる圧縮形式 BC7 の絵 (.bc7) を作る。

  python3 tools/make_bc7.py <サイトのフォルダー> [--check]

パソコン用ソフトに入れる写しのフォルダー (js/ と assets/ がある所) を渡す。リポジトリには入れない (.gitignore 済み)。
・assets/pv の地面・壁・植物と、あれば js/data/vehicle-mesh-private.pv-* (手元の車体の絵)
・色と抜きが別の絵 (leaf-c / leaf-a など) は、js/render/pv.js の atlas() と同じく 1 枚の RGBA にする
・上下は WebGL の向き (下の行が先)。縮小画像は 2 × 2 の平均で 1 × 1 まで
・法線の絵 (soil-n など) は 2 方向の細かい値で誤差が出やすいので、変換しない
--check: 元の絵との誤差 (PSNR) を出す。必要: pip install etcpak pillow numpy (--check は texture2ddecoder も)
"""
import os, struct, sys
import numpy as np
from PIL import Image
import etcpak

Image.MAX_IMAGE_PIXELS = None
PLAIN = ["soil", "dry", "straw", "lawn", "chip", "imp-n", "w-brick", "w-render", "w-board", "w-tile", "w-corr"]
PAIR = ["leaf", "imp", "grass", "tuft", "palm"]
CAR = ["pv-tilt", "pv-top", "pv-side", "pv-seal"]


def params():
    p = etcpak.BC7CompressBlockParams()
    p.init_linear_weights()
    p.m_perceptual = False
    p.m_uber_level = 2
    p.m_max_partitions = 64
    return p


def pad4(a):
    h, w = a.shape[:2]
    return np.pad(a, ((0, -h % 4), (0, -w % 4), (0, 0)), mode="edge")


def half(a):
    """2 × 2 の平均。奇数の辺は最後の列 (行) を捨てる (GPU の縮小と同じ切り捨て)"""
    h, w = a.shape[:2]
    if h > 1:
        a = a[: h // 2 * 2]
        a = (a[0::2] + a[1::2]) / 2
    if w > 1:
        a = a[:, : w // 2 * 2]
        a = (a[:, 0::2] + a[:, 1::2]) / 2
    return a


def encode(img, out, check):
    a = np.asarray(img.convert("RGBA"))[::-1].astype(np.float32)
    h, w = a.shape[:2]
    if h % 4 or w % 4:
        print("  飛ばす (4 の倍数でない)", out)
        return 0
    levels, x = [], a
    while True:
        q = np.ascontiguousarray(pad4(np.clip(np.round(x), 0, 255).astype(np.uint8)))
        levels.append(etcpak.compress_bc7(q.tobytes(), q.shape[1], q.shape[0], params()))
        if x.shape[0] == 1 and x.shape[1] == 1:
            break
        x = half(x)
    with open(out, "wb") as f:
        f.write(struct.pack("<4sIII", b"BC7T", w, h, len(levels)))
        for b in levels:
            f.write(b)
    note = ""
    if check:
        import texture2ddecoder as td
        r = np.frombuffer(td.decode_bc7(levels[0], w, h), np.uint8).reshape(h, w, 4)[..., [2, 1, 0, 3]].astype(np.float32)
        ps = lambda d: 10 * np.log10(65025 / max(float((d ** 2).mean()), 1e-9))
        note = "  PSNR 色 %.1f dB / 抜き %.1f dB" % (ps((r - a)[..., :3]), ps((r - a)[..., 3]))
    n = os.path.getsize(out)
    print("  %-34s %5d x %-5d %6.1f MB%s" % (os.path.basename(out), w, h, n / 1048576, note), flush=True)
    return n


def main():
    root, check = sys.argv[1], "--check" in sys.argv
    pv, car, total = os.path.join(root, "assets/pv"), os.path.join(root, "js/data/vehicle-mesh-private."), 0
    for n in PLAIN:
        total += encode(Image.open(f"{pv}/{n}.webp"), f"{pv}/{n}.bc7", check)
    for n in PAIR:
        c = Image.open(f"{pv}/{n}-c.webp").convert("RGB")
        c.putalpha(Image.open(f"{pv}/{n}-a.webp").convert("RGB").getchannel("R"))
        total += encode(c, f"{pv}/{n}.bc7", check)
    for n in CAR:
        if os.path.exists(car + n + ".webp"):
            total += encode(Image.open(car + n + ".webp"), car + n + ".bc7", check)
    print("合計 %.0f MB" % (total / 1048576))


if __name__ == "__main__":
    main()
