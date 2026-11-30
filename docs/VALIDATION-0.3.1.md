# 0.3.1 音效與節奏驗證

日期：2026-11-30（Asia/Taipei）。0.3.0 的完整遊戲基準紀錄另見 [VALIDATION.md](VALIDATION.md)。

## 變更

- 掉落氣流、落地、滾動與膨脹聲由實際位移、速度、支撐與半徑變化觸發；靜止球堆不持續發聲。
- 消除聲改為約 0.15 秒、音高快速下降的泡泡「啵」，搭配短促氣泡破裂雜訊。
- 動態聲共用最多三組音源，落地聲有 160 ms 節流；暫停、靜音、背景切換會清除音源，恢復時不重播舊聲。
- 初階出球間隔 5.5 → 4.8 秒，初速 100 → 120 邏輯像素／秒；其餘級別不變。
- 版本號 0.3.1 / versionCode 301，沿用正式版套件識別與簽章。

## 自動化與 macOS

- 37 項測試、TypeScript 檢查與 production build 全部通過。
- 新增物理與音效整合案例：自然落下／單次落地、移除斜向支撐後滾動與下落、漸進膨脹開始／停止、靜止與暫停不發聲。
- 新增音訊生命週期案例：動畫迴圈不自行啟動 AudioContext、停止動態音不截斷答對聲、暫停與靜音清除排程、音訊裝置不可用時仍可遊玩。
- 初階在 4.7 秒仍為三顆球，至 4.9 秒生成第四顆並重置進度；新球初速增加且無重疊。練習思考與錯答膨脹的動態音啟停亦有測試。
- macOS 內嵌瀏覽器操作初階挑戰、靜音／恢復、暫停、回主畫面，console 無 error。
- 使用真實 OfflineAudioContext 渲染 48 kHz PCM，九種情境全部通過：爆泡、掉落、滾動、膨脹、落地有非零輸出；暫停、靜音與重設後輸出為零；停止動態音仍保留爆泡聲。所有樣本均有限且峰值小於 1，短音在 0.5 秒後歸零。
- PCM 檢查驗證訊號與停止行為，沒有把它當成人工聽測或 TCL 喇叭音質驗證。

## Android 模擬器與 APK

- 測試環境：Android 14 / API 34、Google APIs arm64、2400×1600、200 dpi、Mac 硬體 GPU，Android System WebView 113.0.5672.136。
- 正式 APK：`artifacts/BubblePanic-0.3.1.apk`，3,243,061 bytes；SHA-256：`186cd6dc23149ed9aeb3b4ea2b578f6958126cd7c792f1056f6800ce66248a9f`。
- Release build、zipalign、v2/v3 簽章驗證通過；套件 `tw.bubblepanic.playground`、versionName `0.3.1`、versionCode `301`、min SDK `24`、target SDK `36`。沿用 0.3.0 的簽章；APK 內的 JavaScript 與本次 production build 逐位元相同，沒有外部 `server.url`。
- 在保留資料的模擬器，以正式簽署 APK 從 0.3.0 原地更新；更新前後完整原生 Preferences 一致，包含既有學習紀錄、兩筆結算、高手榜、玩法與音效設定。
- Wi-Fi 與行動網路關閉，Android active default network 為 `none`；可冷啟動、挑戰與練習。初階下一球倒數實拍由 4.5 秒降至 3.2 秒；返回鍵暫停後，兩張分開擷取的畫面逐位元相同。另完成 5×8 錯答、答對消除及加 10 分，練習結算顯示答對一題、嘗試兩次。
- 由 Android `dumpsys audio` 讀取本 App UID 的 AAudio 播放設定：遊玩為 `started`（48 kHz、雙聲道），靜音轉為 `stopped`，解除靜音轉回 `started`，返回鍵暫停轉為 `stopped`。繼續遊玩會恢復播放；切到桌面、返回 App、鎖屏及喚醒均維持 `stopped` 與暫停面板，沒有自行恢復。
- 將音效設為靜音後強制關閉並離線冷啟動，完整 Preferences 比對一致，包含新增學習／練習紀錄與靜音設定；最後以介面恢復音效設定。這些是原生播放生命週期檢查，模擬器以 `-no-audio` 執行，沒有進行人工聽測，也不據此判定每種聲音的聽感。
- AndroidRuntime 與 Capacitor Console 的 error log 無紀錄。Chromium 在兩次 WebGL 初始化各記錄一條 `GL_INVALID_ENUM`；已確認遊戲畫面正常繪製及上述操作完成，未把整份裝置日誌描述為零錯誤。
- 本機截圖、Preferences 比對及音訊狀態證據留在忽略的 `.local/android-031-*`；不提交裝置測試資料。測試後已停止本次模擬器與專用 ADB server，保留 AVD 供重開。
- TCL NXTPAPER 14 實體裝置未連接、未測試；模擬器結果不能代替真機喇叭聽感、NXTPAPER 顯示模式、觸控、長時間穩定性或效能驗證。
