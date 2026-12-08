#!/usr/bin/env python3
"""Hosek-Wilkie の空モデル (RGB) の係数を JS に変換する。
入力: ArHosekSkyModelData_RGB.h (Hosek & Wilkie 2012-2013, 3 条項 BSD。pbrt-v3 の src/ext にある版)
出力: js/data/hosek-rgb.js
使い方: python3 tools/gen_hosek_rgb.py <ArHosekSkyModelData_RGB.h>"""
import re, sys, pathlib
src = pathlib.Path(sys.argv[1]).read_text()
lic = src[src.index("/*"):src.index("*/") + 2]
def arr(name):
    m = re.search(r"double\s+" + name + r"\[\]\s*=\s*\{(.*?)\};", src, re.S)
    body = re.sub(r"//[^\n]*", "", m.group(1))
    v = [float(x) for x in re.findall(r"[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?", body)]
    return v
cfg = [arr(f"datasetRGB{i}") for i in (1, 2, 3)]
rad = [arr(f"datasetRGBRad{i}") for i in (1, 2, 3)]
assert all(len(c) == 1080 for c in cfg) and all(len(r) == 120 for r in rad), ([len(c) for c in cfg], [len(r) for r in rad])
f = lambda a: ",".join(f"{x:.7g}" for x in a)
out = ("\"use strict\";\n/* Hosek-Wilkie の空モデル (RGB) の係数。tools/gen_hosek_rgb.py で生成。\n"
       "   cfg[ch]: 濁度 10 段 × 地面の反射率 2 段 × 太陽高度の制御点 6 × 9 個 (1080)、rad[ch]: 10 × 2 × 6 (120)\n   元の著作権表示: */\n" + lic + "\n"
       "const HOSEK_RGB={cfg:[" + ",".join("[" + f(c) + "]" for c in cfg) + "],\nrad:[" + ",".join("[" + f(r) + "]" for r in rad) + "]};\n")
pathlib.Path("js/data/hosek-rgb.js").write_text(out)
print("ok", len(out))
