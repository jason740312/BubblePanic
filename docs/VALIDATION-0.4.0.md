# 0.4.0 無限挑戰與特殊球驗證

日期：2026-11-30（Asia/Taipei）。功能與數值見 [ENDLESS.md](ENDLESS.md)。原有遊戲、配樂與自動選取基準分別見 [VALIDATION.md](VALIDATION.md)、[0.3.2](VALIDATION-0.3.2.md)、[0.3.3](VALIDATION-0.3.3.md)。

## 自動化

- `npm ci`、84 項測試（9 個測試檔）、TypeScript、Vite production build 通過；`npm audit --audit-level=high` 回報 0 vulnerabilities。
- 19 項無限模式測試涵蓋每 10 題升級、倒數比例、批次間隔、0.3 秒雙球錯開、堵塞不補發、累積解鎖、特殊球抽樣與同批／同場限制、八種特殊球效果、暫停、超過 60 秒與危險線結束。
- 600 秒長局使用固定 seed、真實生成與 120 Hz 物理，只經正常選球／作答，穿插錯答與思考等待；不改答對計數、不強制生成、不清空場地。達 Lv.10 以上，72,000 步均檢查球體識別一致、移除後 ID 不復用、選取有效、有限數值、無圓形穿透／穿牆、魔王與分裂球各最多一顆。這是模擬遊玩回歸，不是裝置效能測試。
- 4 項新增物理回歸：縮小後上層自然落下、靠牆分裂、空間不足保留母球及釋放空間後原子替換、高速球碰撞幾何。
- 儲存測試驗證舊 v1 資料保留、20 個原挑戰榜與 4 個無限榜隔離、按答對數計等級、同分排序、主動結束與放棄的區別、存取後重載及損壞欄位處理。

## macOS 瀏覽器

- 在正式入口進入無限挑戰，以數字鍵盤完成實際作答，暫停後主動結算，確認 1 題／10 分寫入無限榜；原挑戰榜仍獨立顯示，返回主畫面正常，console 無 error。
- 以忽略目錄內的控制場景載入正式 GameSession、UI 與 renderer，在 1280 × 720 檢查八種特殊球與普通球的圖示／外框、特殊題目說明、冰凍 6 秒 HUD、Lv.9 解鎖介紹。
- 控制場景中魔王同一顆球第一次答對後更換不同題目、剩餘 1 題、得 10 分；第二次答對消除並累計 20 分。這是受控特殊球驗證，沒有將它描述成自然遊玩到 Lv.9。
- 解鎖介紹和魔王說明同時出現時曾擠壓矮視窗的答題區；已改為整欄可捲動，重新視覺確認答案、提示與回饋互不重疊，大字／按鈕保持可操作。

## Android 模擬器

- 專用 Android 14 / API 34、arm64、2400 × 1600 虛擬裝置；active default network 為 none，正式 APK 離線冷啟動與遊玩成功。
- 從 0.3.3 原地安裝 0.4.0，設定、learning 與正式 leaderboard 完全相同。舊測試環境的 sessions 由 6 筆變為 5 筆，少最後一筆中途離開紀錄；當時主 XML 的修改時間仍是舊值、沒有 `.bak`，現有證據無法判定差異發生時間或原因，因此不將這次升級描述為全部資料逐位元保留。
- 使用正式 UI 與數字鍵盤實際答對 10 題，Lv.1 升 Lv.2，分數 100、升級題數歸零，最後一顆球自動選取。沒有注入遊戲狀態或修改儲存資料。
- 背景切換後返回停在暫停面板，主動「完成挑戰」顯示 Lv.2／10 題／100 分；切換兩個高手榜，無限榜正確顯示新紀錄，原挑戰榜分開保留。
- 主動結算持久化為 `mode:endless`、`status:finished`、`completed:true`、`level:2`；force-stop 冷啟動後 Preferences 與結算當時逐位元相同。
- 另於 force-stop 後擷取穩定 Preferences，再以同一已簽署 0.4.0 APK 執行 `install -r`，冷啟動後整份 Preferences 逐位元相同，實際 UI 的無限榜仍顯示 Lv.2／10 題／100 分。這項驗證與前述舊版測試紀錄差異分開記錄。
- logcat 沒有 AndroidRuntime 或 Capacitor JavaScript error；有 WebView fake-index 與 `GL_INVALID_ENUM` 訊息，未觀察到閃退或畫面損壞。此版未重新進行完整配樂擷取，音訊實作與資產沿用已驗證的 0.3.2 基準。

## APK 封裝

- 版本 0.4.0 / versionCode 400，正式套件 `tw.bubblepanic.playground`，minimum SDK 24、target SDK 36。
- 本機 release 腳本完成 TypeScript、Vite、Capacitor sync、Gradle、zipalign、v2/v3 簽章與套件檢查，沿用既有簽署金鑰。
- APK 中 15 個 production 網頁資產與本機 `dist/` 逐位元相同；沒有測試頁、`.local`、`.tools`、測試程式或簽署秘密。
- 檔案：`artifacts/BubblePanic-0.4.0.apk`，4,099,212 bytes。
- SHA-256：`37e950d1312786d20cfe977f1b284e9ee15048223df529ef4cd2ad86f44a9038`。

## 驗證界線

TCL NXTPAPER 14 是最終發布平台，本次未連接或操作實體平板；顯示模式、真機效能及喇叭聽感仍需真機確認。測試畫面與虛擬裝置資料留在忽略的 `.local/`，不進 Git 或 APK。解鎖介紹依畫面時間顯示 9 秒，暫停／背景時仍會消失；選取特殊球後仍可看到用途說明。
