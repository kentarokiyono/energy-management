# 2025 Challenger 対戦車の外観

レース中の25チームを対象に、[Scientific Gems の2025年大会の車両一覧と写真](https://scientificgems.wordpress.com/2025/06/05/bwsc-solar-car-teams-list/)をチーム単位で照合した。写真、ロゴ、CAD の配布は行わない。色と断面、車体の比率、座席やホイールの位置は映像用の推定値で、実測諸元や空力性能を示すものではない。

| 実車の番号 | 写真から採用した特徴 |
| --- | --- |
| 2、7、8、10、15、21、28、32、46、51、78、82、85、92、99 | 中央の胴体、前2輪と後1輪。上面の幅、先端の反りと色、キャノピー位置を個別指定 |
| 3、6、41、48、88 | 運転席のある主胴と反対側の前輪フェアリング。左右の形を別々に生成 |
| 9、38、57 | 直線的な翼と左右非対称の長い胴体 |
| 23 | 中央の運転席の左右に細い前輪フェアリングを持つ三胴 |
| 42 | 左右対称の翼。ホイール配置と下部は共通形状で近似 |

## 個別の照合先

- [工学院大学 CYGNUS 発表](https://www.kogakuin.ac.jp/news/2025/060691.html)に合わせ、右に前後輪、左に1輪を置き、翼を左下がりにした。
- [Sonnenwagen Aachen の Covestro Æthon](https://www.sonnenwagen.org/covestro-aethon)と[Twente の RED Discover](https://solarteam.nl/cars/)の側面とノーズを参照した。
- [フィンの比較](https://scientificgems.wordpress.com/2025/08/13/solar-car-racing-2025-fins-and-stuff/)と[車検写真](https://scientificgems.wordpress.com/2025/08/22/solar-car-racing-2025-scrutineering-and-more/)を参照した。Nuna 13 は反対側にも追加装着した仕様、Infinite Apollo はキャノピー後方の二枚、NMS-1 は黒い一枚を固定表示する。風に応じた出し入れや空力変化は含まない。
- ゲーム内の車名には資料と異なる表記もある。たとえば Top Dutch はゲーム内で Green IV、参照した2025年の写真では Green Falcon。既存の表示・セーブ・順位を維持するため、照合キーは車名や配列順ではなく HV.TEAMS の team とした。

## 動作確認

`node tests/scenery.js` で高・低画質の全車について車体の幅・高さ・接地、充電時の回転、遠景の索引と復帰を検証する。発電面のセル模様を共用し、側面の旗と番号は曲面に直接描く。遠景は同じ頂点バッファを使用し、カメラから90 mを超えると粗い索引に、75 m以内で元に戻す。
