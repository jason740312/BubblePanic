# 0.3.3 最後一顆彩球自動選取

日期：2026-11-30（Asia/Taipei）。遊戲基準與配樂驗證分別見 [VALIDATION.md](VALIDATION.md)、[VALIDATION-0.3.2.md](VALIDATION-0.3.2.md)。

## 行為

遊戲進行中、目前沒有選取題目、場上只剩一顆球，而且球面與畫布可點選區域有可見交集時，自動選取並顯示題目。不必等落地；完全在畫外或僅與邊界相切時不觸發。

判斷先於練習補球，再於物理更新後檢查新進場的球。暫停及結算不自動選取，已選取的題目不重設作答時間、提示或輸入內容；音訊解鎖仍僅由使用者操作觸發。

## 自動化與 macOS

- `npm ci`、55 項測試、TypeScript 與 production build 通過。
- 新增 13 個回歸案例，涵蓋兩顆答對後剩一顆、空場／多球、畫外下落入場、邊界相切／部分露出、暫停恢復、三種終局、練習補球競態、思考凍結、清空後新球，以及提示與回答時間保持。
- macOS 瀏覽器實際進入挑戰、手動選球、數字作答、暫停／繼續及回主畫面，console 無 error。單球端到端畫面驗證在下述 Android 模擬器完成；未將桌面基本操作測試描述為完整單球場景驗證。

## Android 模擬器與 APK

- Android 14 / API 34、arm64、2400 × 1600，專用虛擬裝置。未連接 TCL NXTPAPER 14。
- 相同簽章原地更新至 0.3.3 / code 303，更新前後 Preferences 逐位元相同。active default network 為 none，離線啟動成功。
- 在正式 APK 的速度 1 挑戰中，實際手動解答前兩顆球後，沒有點擊剩餘的 `2 × 1`，畫面即自動顯示紫色選取圈與對應題目，分數維持 20。未注入遊戲狀態。
- 自動選取 `5 × 8` 後輸入第一位 `4`、展開提示，等待多幀後兩者仍保留；答 `40` 清空場地後，題目面板收起，等待新 `2 × 7` 球生成即自動選取並顯示對應題目。
- 返回鍵暫停／繼續正常。log 僅有既有 Chromium `GL_INVALID_ENUM` 初始化訊息，沒有 AndroidRuntime 或 CapacitorConsole error。
- release 腳本的簽章、zipalign 與套件資訊檢查通過。APK 為 4,095,116 bytes，SHA-256 `e9c743aa84fe8224e1dfec105189af304ccac3a6149db345ff0e31a776e47cf2`。

操作截圖僅保留於忽略的 `.local/android-033-*`，APK 位於 `artifacts/BubblePanic-0.3.3.apk`。未測試 TCL 真機，模擬器結果不代表其顯示模式或效能。
