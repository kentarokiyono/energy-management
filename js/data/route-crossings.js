"use strict";
/* ルートと交わる道路・鉄道 (tools/fetch_crossings.py が作成。Overture Maps Foundation の transportation: © OpenStreetMap contributors ほか, ODbL)
 立体交差だけ。[km, 交わる向き rad (道の進む向きから右へ +), 種類 m 高速 t 幹線 p 主要 s 二次 q 三次 l ランプ r 鉄道, 高さ 1 上を通る -1 下を通る 0 同じ高さ, 2 本の間の距離 m, 本数, 名前] */
const ROUTE_CROSSINGS=[[2925.9945,-1.5,"p",1,0.0,1,"Copper Coast Highway"],[2998.9339,-2.434,"m",-1,0.0,1,"Northern Connector"],[2998.9802,0.722,"m",-1,0.0,1,"Northern Connector"],[3011.922,-2.445,"m",1,0.0,1,"Salisbury Highway"],[3011.942,0.696,"m",1,0.0,1,"Salisbury Highway"],[3012.8806,-2.437,"r",-1,0.0,1,"Adelaide - Crystal Brook Standard Gauge "],[3012.9054,0.691,"r",-1,33.1,2,""],[3012.915,-2.458,"r",-1,0.0,1,"Gawler Line"]];
