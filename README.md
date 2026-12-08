# BWSC 3D Racing Simulator

Bridgestone World Solar Challenge (Darwin → Adelaide、2025 年ルート 3,027 km) のソーラーカー走行シミュレーターと、エネルギーマネジメントの解析ツール。和歌山大学ソーラーカーチーム。

- サイト: https://kentarokiyono.github.io/energy-management/
- ビルド不要の静的サイト (HTML + JavaScript、Three.js)。ブラウザだけで動く。オフラインでも動く (Service Worker)。

## できること

| 入口 | 内容 |
|---|---|
| 練習する | 入門・本戦 (3,027 km)・予選と車検 (Hidden Valley)・天候急変の練習シナリオ・ルートの予習。役割はドライバー / エネマネ班 |
| 戦略を考える | 過去 21 年の天気で完走率と推奨の走り方を出す |
| 振り返る | 走行ログの読み込みと分析・ドライバー成績 |
| チームで見る | QR で別の端末からテレメトリを監視 |
| イベント | 一般向けの展示。10 分の課題・その日のランキング |

日本語 / English 切り替えあり。ハンドルコントローラー・VR に対応。

## 起動

ブラウザで直接 `index.html` を開くのではなく、ローカルのサーバーで開く。

- Windows: `start.bat` をダブルクリック
- Mac: `start.command` をダブルクリック
- そのほか: `python3 -m http.server 8000` → http://localhost:8000/

パソコン用ソフト (Electron) を作るときは `desktop/` を参照 (`npm run build`、Windows は `build-windows.bat`)。

## 構成

| 場所 | 中身 |
|---|---|
| `index.html`, `js/`, `css/`, `assets/` | サイト本体 |
| `js/trend-worker.js` | 走行・発電・消費の計算 (ゲームと解析で共通) |
| `js/data/` | ルート・標高・天気・建物などのデータ (`tools/` で生成) |
| `js/render/` | 3D 表示 |
| `analysis/` | コマンドで動かす解析 → [analysis/README.md](analysis/README.md) |
| `tools/` | データを作り直すスクリプト (Python) |
| `tests/` | 自動テスト |
| `desktop/` | パソコン用ソフトのビルド |

## 実車データ (非公開)

実車の諸元・外形・ログは公開しない。次の場所に置き、git には入れない (`.gitignore` 済み)。

- `js/data/vehicle-private.js` — 諸元 (ゲームがそのまま読む)
- `private/` — 外形・日射計・走行ログ・校正 (`analysis/import_private.py` で取り込む)

ない場合は公開用の値 (`js/data/vehicle-public.js`) で動く。

## テスト

```
npm install
npm test                 # ゲーム全体 (約 30 分)
npm run test:model       # 計算だけ
npm run test:analysis    # 解析だけ (約 30 秒)
```

必要なもの: Node.js 22、Playwright (`npm install` で入る)。解析とデータ生成は Python 3 と numpy。
push と pull request で GitHub Actions (`.github/workflows/test.yml`) が走る。

## データの出典

| データ | 出典・ライセンス |
|---|---|
| 道路の形・町・道路属性・Hidden Valley の中心線 | © OpenStreetMap contributors (ODbL) |
| 建物 | Microsoft Global ML Building Footprints (ODbL) |
| 標高 | Copernicus DEM GLO-30 (© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA) |
| 土地被覆 | ESA WorldCover 10m 2021 v200 (© ESA WorldCover project / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, CC BY 4.0) |
| 日射 (2015 年〜) | Himawari-8/9 (JMA/JAXA)、Open-Meteo Satellite Radiation API |
| 気象・日射 (再解析) | ERA5 / ERA5-Land (Copernicus Climate Change Service)、Open-Meteo Historical Weather API (CC BY 4.0) |
| 気象 (領域再解析、任意) | Bureau of Meteorology BARRA2 / BARRA-C2 (CC BY 4.0) |
| エアロゾル | AERONET (NASA)。各観測点の PI とスタッフに感謝 |
| 海岸線 | Natural Earth (public domain) |
| 空の明るさ | Hosek-Wilkie sky model (BSD 3-Clause) |

データごとの詳細は `js/data/` の各ファイルの先頭と、生成したスクリプト (`tools/`) に書いてある。

## 使っているライブラリ

Three.js・Chart.js・PeerJS・Tailwind CSS・Lucide・Tabler Icons・フォント (BIZ UDPGothic、Chakra Petch)。ライセンスは `assets/licenses/`。

## 注意

- 大会の公式ツールではない。大会名・ロゴの権利はそれぞれの権利者に帰属する。
- 計算結果は目安。実際の走行判断はチームの責任で行う。
