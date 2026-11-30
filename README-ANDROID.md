# Android 平板版本

目標裝置為 TCL NXTPAPER 14，橫向 2400 × 1600、Android 14。APK 包含所有遊戲程式、題庫、圖像與循環配樂，彩球音效由程式產生；遊玩不需要 Mac、伺服器或網路。介面會依實際可用畫面等比配置。

## 傳送到平板並安裝

1. 將 `artifacts/BubblePanic-0.4.2.apk` 透過你慣用的檔案傳送方式送到平板，例如雲端硬碟下載或 USB 隨身碟。平板不必連接 Mac。
2. 在平板的檔案管理員開啟 APK；若系統詢問，允許目前這個檔案管理員「安裝未知應用程式」，再按安裝。
3. 開啟「彩球小樂園」，用「輕鬆練習」先熟悉點球與答題，再選「開始玩」。安裝後可關閉 Wi-Fi 遊玩。
4. 更新版本時直接安裝新版 APK。相同套件識別與簽署金鑰才能原地更新、保留紀錄；解除安裝會刪除本機學習紀錄。

首次在你的 NXTPAPER 14 使用時，請確認一般／彩色紙／墨水紙模式下題目、特殊球圖示及危險線皆清楚；模擬器無法代替這項檢查。

## 從原始碼建置

需要 Node.js 24（依 repository 的版本設定）、Python 3、JDK 21、Android SDK Platform 36、Android Build Tools 36.0.0。相依版本由 `package-lock.json` 及 Gradle Wrapper 固定。

```sh
npm ci
npm test
bash scripts/android-build.sh
```

腳本依序執行 TypeScript 檢查、Vite production build、Capacitor sync、Gradle release build、zipalign、簽署、簽章與套件資訊檢查，輸出 APK 及 SHA-256 檔至 `artifacts/`。

SDK 可由 Android Studio SDK Manager 安裝；已有命令列工具時也可執行：

```sh
sdkmanager 'platform-tools' 'platforms;android-36' 'build-tools;36.0.0'
```

設定 `JAVA_HOME` 指向 JDK 21、`ANDROID_HOME` 指向 SDK 目錄。腳本也能自動使用本機 `.tools/jdk/Contents/Home`、`.tools/android-sdk`，或 macOS 標準 Android SDK 路徑。工具快取與建置輸出不進 Git。

官方參考：[Capacitor 8 Android 工具版本](https://capacitorjs.com/docs/updating/8-0)、[Android APK 簽署](https://developer.android.com/studio/publish/app-signing)。

## 簽署與更新

- 正式 application ID：`tw.bubblepanic.playground`。
- 測試 debug application ID：`tw.bubblepanic.playground.debug`，與正式版分開儲存資料。
- 版本 0.4.2：versionCode 402，minimum SDK 24，target SDK 36。
- `scripts/android-signing.sh` 第一次會建立 `.local/signing/bubblepanic-release.p12` 與 `.local/signing/store.pass`，檔案僅本機帳號可讀寫；已有金鑰時沿用，絕不覆蓋。
- 請將整個 `.local/signing/` 安全備份。兩個檔案均不提交 Git，也不放進 APK 或 PR。更換金鑰會失去對既有安裝的更新能力。
- 後續版本同時更新 `package.json`、`android/app/build.gradle` 的 versionName，並增加 versionCode。

## 驗證範圍

Mac 瀏覽器、Android 模擬器、TCL 實機驗證分開記錄。APK 的簽章／套件檢查可確認封裝有效，不能單獨證明遊戲在實機上的觸控與效能。

本次模擬器使用 Android 14 / API 34、Google APIs arm64、2400 × 1600、200 dpi。模擬器使用 Mac 硬體 GPU；其幀率不能作為 Helio G99 真機效能承諾。詳細結果見專案驗證紀錄。

最新 0.4.2 十級加速與三錯分裂見 [版本紀錄](docs/VALIDATION-0.4.2.md)；0.4.0 的無限挑戰、資料保留與 APK 驗證見 [無限挑戰版本紀錄](docs/VALIDATION-0.4.0.md)。2026-11-30 的 0.3.0 完整基準驗證如下；0.3.1 音效更新見 [音效版本紀錄](docs/VALIDATION-0.3.1.md)，0.3.2 循環配樂與混音見 [配樂版本紀錄](docs/VALIDATION-0.3.2.md)，0.3.3 單球自動選取與原地安裝見 [自動選取版本紀錄](docs/VALIDATION-0.3.3.md)。

| 檢查 | 結果 |
| --- | --- |
| Release APK、v2/v3 簽章、zipalign、套件識別與 SDK | 通過 |
| 模擬器首次安裝與原地更新 | 通過；更新保留既有學習紀錄 |
| 離線冷啟動與遊玩 | 通過；Android active default network 為 none |
| 點選、答錯膨脹、答對消除與計分 | 通過 |
| 下一顆彩球倒數、返回鍵暫停 | 通過；暫停畫面相隔 3 秒完全一致 |
| 背景切換與鎖屏恢復 | 通過；返回後停留在暫停面板 |
| 完整 60 秒挑戰與高手榜 | 通過；以實際倒數自然完成，沒有注入遊戲狀態 |
| 練習模式主動結算 | 通過；與挑戰紀錄分開 |
| TCL NXTPAPER 14 實體裝置 | 未執行；不要求平板連接 Mac |

測試截圖與模擬器內的測試資料僅存在忽略的 `.local/`，不隨 APK 打包或提交。實機的 NXTPAPER 三種顯示模式、音效聽感、發熱與持續遊玩幀率仍需使用者安裝後確認。

Apple Silicon Mac 可用以下方式重開已部署的模擬器：

```sh
bash scripts/android-emulator.sh
```

待模擬器進入桌面後，另一個終端執行：

```sh
bash scripts/android-install-emulator.sh
```

首次在另一台 Mac 部署時，先安裝 `emulator` 與 `system-images;android-34;google_apis;arm64-v8a`。測試腳本固定選取 `emulator-5554` 並確認是虛擬裝置，不會對實體平板執行安裝。模擬器 AVD 放在 `.local/avd/`；ADB 另會使用 Android 工具的標準 `~/.android` 設定目錄。
