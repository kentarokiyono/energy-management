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

## 車体の投影面積と惰行試験

`node analysis/public-area.js` は公開外形と車輪を前・横・上から投影し、重なった部分を一度だけ数える。車輪は円柱で近似する。格子幅 5 mm と 2.5 mm の結果を比べられる。公開外形は実車の寸法を 2 cm 単位に丸めてあり、細かい格子でも寸法そのものの誤差は残る。上面の投影面積は太陽電池の有効面積とは異なる。

`node analysis/coastdown.js` では、同じ車両・積載・タイヤ設定で行った乾燥舗装の直線惰行を使う。走行ごとに別の run 名を付け、推定に使わない検証走行を一つ指定する。生ログは git 管理外の `private/logs/` に置く。

```text
run,time_s,speed_kmh,grade,head_ms,cross_ms,rho,tyre_c,coast
```

- CSV は上の列順で引用符なし。時刻は秒で、同じ run 内で単調増加、間隔は 2 秒以下。欠測を挟む場合は run を分ける。
- grade は上り正の勾配比（1% は 0.01）。風は地面に対する風速を進行方向に分解し、向かい風正・横風は左右いずれを正としてもよい。単位は m/s。rho は空気密度 kg/m³、tyre_c はタイヤ温度 ℃。
- 駆動・回生・ブレーキがすべてゼロであることをログで確認し、該当区間だけを切り出して coast を 1 にする。追走や旋回を除き、低速と高速を含める。行を間引いて制動を挟んだ区間をつながない。
- 次の数値はコマンドの例。引数はファイル名、乗員込み総質量 kg、検証 run、前面投影面積 m²、回転等価質量 kg の順。後ろ 2 項目の省略時は公開ゲーム設定を使う。

```sh
node analysis/coastdown.js private/logs/coast.csv 265 return 0.81 8
```

約 5 秒ごとに `Model.resist` の抵抗を台形積分し、速度差と等価質量から転がり抵抗係数 Crr と空気抵抗面積 CdA を最小二乗法で同時推定する。タイヤ温度・勾配・風・空気密度を各行で反映する。鉄損、アライメントなどは公開モデルを使う。非公開の諸元ファイルは実行しない。推定には 6 区間以上、検証には 3 区間以上を使い、速度域などの条件が不十分で両者を分離できない場合は停止する。

結果は標準出力のみ。検証走行の平均抵抗力の誤差（RMSE、N）を、指定面積と公開 Cd・Crr を使った場合と比較する。改善した場合のみ `analysis/lib/cfg.js` が扱う `set` を含め、改善しない場合は終了コード 2 を返す。面積と Cd は独立に推定できないため、採用時は解析側の前面投影面積と一致することを確認する。検証で改善しても、勾配や風の系統誤差が係数に混ざり得る。採用の判断までは候補を `private/vehicle/log-calibration.json` と分けて保存する。ゲーム本体の既定値は変更しない。
