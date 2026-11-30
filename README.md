# Bubble Panic｜彩球小樂園

給小孩玩的九九乘法彩球遊戲。先在 macOS 瀏覽器開發與測試，再封裝成可離線安裝於 TCL NXTPAPER 14 的 Android APK。

## 開發狀態

專案正在建立基礎環境。目前尚無可遊玩的版本或 APK；功能實作暫停，先完成 GitHub 開發流程設定。進度請見本 repository 的 Pull Requests。

## 核心需求

- 彩球有實際碰撞範圍，畫面不可出現持續重疊或穿透。
- 消除彩球後，失去支撐的球自然掉落、滾動並重新堆積。
- 答對消除、答錯膨脹；包含普通球與定時膨脹球。
- 大字、大按鈕、可愛風格、清楚的繁體中文，適合兒童操作。
- 挑戰與不限時練習模式，九九乘法題庫與本機學習紀錄。
- 題庫、物理、遊戲狀態與畫面分離，所有遊戲資源可離線使用。

## 預定技術

TypeScript、Vite、PixiJS、Matter.js、Capacitor。Android 主要驗收裝置為 TCL NXTPAPER 14；效能與觸控需實機驗證。

## GitHub 開發流程

1. 從最新 `main` 建立 `codex/<task>` 分支。
2. 在分支完成小範圍變更與適當驗證，提交有明確目的的 commit。
3. 推送分支並建立 PR；未完成的工作使用 Draft PR。
4. PR 記錄實際測試結果、已知限制與相關畫面。
5. 審查通過後合併至 `main`；APK 版本以 tag 與 GitHub Release 管理。

初始 README 是建立空 repository 所需的基準提交；後續程式變更均透過分支與 PR 進行。
