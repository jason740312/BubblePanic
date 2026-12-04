# 遊戲音訊素材

0.4.5 的配樂與以下四段事件音效取自 Casper，均由原素材剪輯成遊戲內嵌用檔案。取用日期為 2026-12-03。原始 MP3 不隨專案或 APK 發行。

| 用途 | 來源 | 遊戲內處理 |
| --- | --- | --- |
| 遊戲配樂 | [Zoomie Pizzicato（bgm-000943）](https://www.casper.tw/free-music/zh-tw/cute/#bgm-000943) | 取 28.75 至 76.75 秒的 48 秒樂段，對齊相隔 48 秒的重複樂句，交叉淡化 0.5 秒 |
| 答對消球 | [Bubbly Cartoon Pop，1.54 秒版本](https://www.casper.tw/sound-effects/bubble-pop/)（bubbly-cartoon-pop.cea103b0） | 取第一聲，0.164 秒 |
| 開始掉落 | [Cartoon Swish](https://www.casper.tw/sound-effects/whoosh/)（whoosh-cartoon-swish.7a97b633） | 取 0.36 秒的短氣流，包絡淡入、淡出 |
| 開始膨脹 | [Gum Bubble Inflate](https://www.casper.tw/sound-effects/bubble-pop/)（gum-bubble-stretch-inflate.215c263f） | 取 0.57 秒的拉伸聲，避開尾端爆聲 |
| 雙倍分數 | [Shine Glint](https://www.casper.tw/sound-effects/sparkle/)（sparkle-glint-ting.b141c0ad） | 取 0.62 秒，同一顆消球的啵聲之後疊入 |

授權：[Casper Free BGM](https://www.casper.tw/free-music/zh-tw/license/) 與 [Casper 音效庫](https://www.casper.tw/sound-effects/zh-tw/license/)。素材用於遊戲播放。音效庫使用 Stable Audio 生成。

掉落和膨脹按全場動作觸發短音，持續動作期間不逐幀重播。落地和滾動維持依物理強弱變化的合成音。素材還沒解碼或無法載入時，遊戲使用合成音。消球時配樂短暫降低音量。

使用 `scripts/prepare-casper-audio.py <本機原素材資料夾>` 可重製。輸出為 48 kHz Vorbis。解碼確認配樂時長 48.00 秒、循環邊界最大樣本差 0.013946、邊界附近最低 10 ms RMS 為 −24.5 dBFS，沒有插入靜音。這些數據用於檢查接點，不能代替實際聽感。
