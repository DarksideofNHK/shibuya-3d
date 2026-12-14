# 渋谷と放送センターの3D

渋谷駅から代々木公園の南までの街並みと、NHK放送センターの外観を、ブラウザで自由に見て回れる3Dです。時刻・天気・レンズを変えて、縦横の静止画や動画を撮れます。

オープンデータと作者の写真などをもとにしたイメージです。**建物の形・高さ・細部は実際と違う所があります。** 建物の中は入っていません。NHK の公式のものではない、個人の制作物です。

## 見る

Node.js が要ります（three.js 0.170.0 を jsDelivr から読み込むので、ネットにもつながっている必要があります）。

```bash
node web/openworld/serve.mjs 8733
```

http://localhost:8733/web/openworld/ を開きます。Windows は `web\openworld\open.bat` をダブルクリックでも開けます。

| 操作 | 内容 |
| --- | --- |
| ドラッグ | 見回す |
| W A S D・E／Q・Shift | 移動・上下・加速 |
| ホイール | 飛ぶ速さ |
| 歩く／周回／ドローン | 歩いて回る・選んだ建物のまわりを回る・飛ぶ |
| F／P | 表示を隠す・PNG を保存 |

## 撮る

`npm i -g @playwright/test && npx playwright install chromium` をしておくと、決めた道筋から撮れます（mp4 にするには ffmpeg も要ります）。

```bash
cd web/openworld/_video
node film.mjs film_v7.json check             # カメラが建物に当たらないか
node film.mjs film_v7.json frame:150,600     # 指定したコマだけ
node shoot.mjs cuts_v3.json stills --only s1 # 短いカットの試し撮り
node ../_cap/cap.mjs --out ../_cap/test --only h_se   # 決めた向きから静止画
```

単位は m、放送センターの広場が高さ 12。x・y は敷地に合わせて回した軸で、真北は (0.413, 0.910) の向きです。

## 出典

- 地図・道路・建物の形：© [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors。`web/openworld/data/city.json` は ODbL 1.0
- 建物の高さ：国土交通省 [Project PLATEAU](https://www.mlit.go.jp/plateau/)（CC BY 4.0）を加工
- 標高：[国土地理院](https://maps.gsi.go.jp/development/ichiran.html) 標高タイルを加工

この3Dを画面に出すときは、上の出典と「3D はイメージ（建物の形・高さは実際と違う所がある）」を添えてください。
