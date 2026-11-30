# 開發與交付流程

## 分支與提交

- `main` 作為整合基準。新工作從最新 `origin/main` 建立 `codex/<task>` 分支。
- 一個 PR 聚焦一項可說明的工作，例如物理原型、問答流程、兒童介面或 Android 封裝。
- 提交前檢查 `git diff` 與 `git status`，避免帶入工具快取、套件目錄、裝置資料及簽署資料。
- Commit message 使用 `feat:`、`fix:`、`test:`、`docs:` 或 `chore:`，清楚說明變更目的。
- 未完成的功能維持 Draft PR。可運作並完成適當驗證後，再轉為待審查。
- 避免直接推送程式變更到 `main`；不覆寫其他人的提交。

## 驗證

GitHub Actions CI 已包含純邏輯／物理測試、網頁建置與 Android debug APK 建置。提交前至少執行：

```sh
npm ci
npm test
npm run build
```

CI 固定 Node 24.22.3 與 npm 11.19.1，依 lockfile 安裝，並檢查依賴漏洞。初次骨架的 Vitest 3 漏洞已以升級 Vitest 5.1.2 處理；後續升級仍需檢查相容性與測試，不使用未檢查的強制升級。

物理變更須驗證消除底部／中間球後重新堆積、靠牆膨脹、碰撞穿透、生成位置與固定步長。介面變更須驗證大字、觸控目標、答題面板不遮住場地及顯示比例。Android 變更須驗證離線啟動、返回鍵、鎖屏恢復與資料保存。

Mac 瀏覽器測試、Android 模擬器測試及 TCL NXTPAPER 14 實機測試應分別記錄；未做的測試明確標示，不互相替代。

## PR 與發行

- PR 描述包含具體變更、驗證方式與結果、未完成事項。
- 不因建立 PR 就自動合併；依使用者指示完成審查與合併。
- 正式 APK 由本機 release 腳本簽署並放在 `artifacts/`，另產生 SHA-256。GitHub Actions 提供與正式版套件 ID 分開的 debug APK artifact；本機簽署資料不交給 CI。
- 發布 GitHub Release 時，將驗證過的正式 APK 作為附件，版本對應到明確 tag／commit。
- 正式 APK 維持相同 application ID 與簽章，以便後續更新。
- 簽署金鑰與密碼存放在本機忽略目錄或適當的 Secrets 系統，不提交到 repository；交付時另行說明備份方式。
- `node_modules`、SDK/JDK、工具快取、建置輸出與 APK 不提交到 Git。

## 尚未設定的項目

目前未啟用 GitHub branch protection、required checks 或自動合併規則；CI 並不等於這些 repository 設定已啟用。要修改保護規則時另依使用者指示處理。
