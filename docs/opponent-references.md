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

## キャノピー

全車とも幅 34〜38 cm、長さ 1.7〜2.0 m の細い涙形に統一した (YATA のキャノピーと同じ細長さ)。最も高い所から後端へなだらかに下げ、後端の幅を絞る。車種ごとの違いは位置・長さ・後端の高さに残す。

## 画質「PV」の車体 (js/render/pv-opponents.js)

寸法表は `opponents.js` と同じものを使う。追加の照合に使った写真 (形・配色・フィンの位置だけを参考にし、写真とロゴは使わない):

- [Nuna 13](https://scientificgems.wordpress.com/wp-content/uploads/2025/08/nuna_gem_2025.jpg)、[Infinite Apollo](https://scientificgems.wordpress.com/wp-content/uploads/2025/08/belgian_fin_ahd_2025.jpg)、[NMS-1](https://scientificgems.wordpress.com/wp-content/uploads/2025/08/neumann_gem_2025.jpg)、[Æthon](https://scientificgems.wordpress.com/wp-content/uploads/2025/08/aachen_gem_2025.jpg)
- [Millennium](https://scientificgems.wordpress.com/wp-content/uploads/2025/09/michigan_ahd_2025.jpg)、[大阪工業大学](https://scientificgems.wordpress.com/wp-content/uploads/2025/08/regalia_gem_2025.jpg)、[Iron Lions](https://scientificgems.wordpress.com/wp-content/uploads/2025/08/iron_lions_gem_2025.jpg)、[Top Dutch](https://scientificgems.wordpress.com/wp-content/uploads/2025/08/top_dutch_gem_2025.jpg)

塗装は配色をもとにした独自の図柄。スポンサーのロゴ、動物や風車などの絵柄は描かない。スタート・ゴール・サーキットの展示車も同じ形を共有し、45 m より遠くは 1 枚にまとめた粗い形で描く。

## 動作確認

`node tests/scenery.js` で高・低画質の全車について車体の幅・高さ・接地、充電時の回転、遠景の索引と復帰を検証する。発電面のセル模様を共用し、側面の旗と番号は曲面に直接描く。遠景は同じ頂点バッファを使用し、カメラから90 mを超えると粗い索引に、75 m以内で元に戻す。
