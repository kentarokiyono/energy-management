# 解析ツール

ゲームと同じ計算（`js/trend-worker.js`）、同じデータ（`js/data/`）、同じ車の物理を使う、コマンドで動かす解析。
車の値はゲームを裏で開いて取り出すので、ゲームと食い違わない。

## 実車データを入れる

```
python3 analysis/import_private.py 車体.step                     # STL / STEP: 発電の倍率・前面投影面積を自動で計算
python3 analysis/import_private.py vehicle-private.js 日射計.csv  # 諸元・日射計・走行ログ
python3 analysis/import_private.py --panel '{"nCells":386,"cellCm2":153.3,"cellEff":0.24,"gamma":0.0029}'
python3 analysis/import_private.py --status                       # 今あるデータの一覧
```

置き場所は `private/`（git管理外、コミットされない）。諸元は `js/data/vehicle-private.js` に置く（ゲームがそのまま読む）。
ゲーム画面からも取り込める（車両・チームの設定 →「実車データ」。STLと諸元）。

## 解析

| コマンド | 内容 |
|---|---|
| `node analysis/eff-sens.js` | 発電効率を変えたときの完走率（段階ごとに走り方を選び直し、別の条件で評価） |
| `node analysis/trend-cli.js --search --s1 50000 --s2 500000` | 走り方の探索（傾向タブと同じ。本数の上限なし） |
| `python3 analysis/pv_geometry.py 車体.stl` | 外形から発電の倍率（影・面の向き・反射）と面積 |
| `python3 analysis/check_weather.py` | 日射データの妥当性（NASA POWER・ERA5・IFS・日射計と比べる） |

- 取り込んだ実車データ（`private/vehicle/pv-geometry.json`）は自動で使う（`--no-private` で使わない）。
- 結果は `analysis/out/` に出る（git管理外）。傾向タブの「結果ファイルを読み込む」で図やレポートにできる。
- 各コマンドの詳しいオプションは `--help` で見られる。

## データを作り直す（`tools/`）

| コマンド | 作るもの |
|---|---|
| `python3 tools/fetch_dem30.py` | 標高（Copernicus GLO-30、25 mごと）→ `js/data/route-geo.js` |
| `python3 tools/fetch_hist_weather_fine.py` | 過去21年の天気（日射: 衛星 Himawari 5 km、気象: ERA5 25 km）→ `js/data/weather-hist-fine.bin`・`weather-2025.js` |

取得したもとのデータは `tools/real-cache/`（git管理外）に保存する。

## テスト

```
npm run test:analysis    # 解析だけ（約30秒）
npm test                 # ゲーム全体（約30分）
```

必要なもの: Node.js 22、Playwright（`npm install`）、Python 3 と numpy。STEPを読むには gmsh（`pip install gmsh`。Linuxでは libglu1-mesa も）。
