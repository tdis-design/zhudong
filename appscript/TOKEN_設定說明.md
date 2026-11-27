# GitHub Token 設定

兩本試算表（圖譜 `graphdata`、圖片 `Media`）裡的 Apps Script 都需要一組 GitHub Token（權杖），才能把資料寫進 `tdis-design/zhudong`。Token 不寫在程式碼裡，而是存在各自 Apps Script 的「指令碼屬性」。

Token 等於帳號鑰匙，外洩就能修改專案。不要貼到聊天、信件或截圖裡。不小心外洩時，照「撤銷舊 Token」處理。

## 產生 Token（用 tdis-design 帳號）

1. 用 `tdis-design` 帳號登入 GitHub，點右上角頭像 → Settings → Developer settings。
2. Personal access tokens → Fine-grained tokens → Generate new token。
3. 填寫：
   - Token name：`zhudong data sync`
   - Expiration：90 days
   - Repository access：Only select repositories → 選 `tdis-design/zhudong`
   - Permissions → 按「Add permissions」→ 勾 Contents → 右邊改成 Read and write（Metadata 會自動加上 Read-only）
4. 按 Generate token，複製 `github_pat_...` 開頭的字串。關掉頁面後就看不到了，先貼在記事本。

同一組 Token 可以兩本試算表共用，也可以各產生一組。

## 存進 Apps Script（兩本試算表都要做）

1. 開啟雲端硬碟「For Website」裡的 `graphdata`（之後再對 `Media` 做一次）→ 擴充功能 → Apps Script。
2. 左側齒輪「專案設定」→ 拉到最下面「指令碼屬性」→ 新增指令碼屬性。
3. 屬性填 `GITHUB_TOKEN`，值貼上剛剛的 Token。前後多出的空白或換行，程式會自動去掉。
4. 按「儲存指令碼屬性」。程式會自動讀取，不用改程式碼。

指令碼屬性只需要 `GITHUB_TOKEN` 一項。舊版程式留下的其他屬性（例如 `GITHUB_REPO`）新程式不會讀，可以刪掉。

## 更換 Token

到期或外洩時：產生新的 Token → 回到兩本試算表的「指令碼屬性」改 `GITHUB_TOKEN` 的值 → 儲存 → 撤銷舊的。

## 撤銷舊 Token

GitHub → Settings → Developer settings → Personal access tokens → 選舊的 Token → Delete。舊的個人帳號 Token 也要到該帳號撤銷。

## 錯誤對照

推送失敗時，視窗標題是「同步失敗」，下面會有中文說明。

| 訊息 | 原因 | 處理 |
|---|---|---|
| 找不到 GITHUB_TOKEN | 沒設定，或名稱打錯 | 名稱必須完全是 `GITHUB_TOKEN`，大小寫要一樣 |
| HTTP 401 | Token 過期或打錯 | 重新產生 |
| HTTP 403 | Token 沒有寫入權限 | 確認 Contents 選了 Read and write |
| HTTP 404 | 專案名稱錯，或 Token 沒選到 zhudong | 確認 Repository access 有選 `tdis-design/zhudong` |
| HTTP 409 | 剛好有別人同時推送 | 再按一次推送 |
| 無法開啟網址 | 舊版程式還在，或 Token 有奇怪字元 | 確認已換成新版程式（選單只有「圖譜工具」或「圖片同步」），再重新貼一次 Token |
| 「更新失敗…請聯絡技術人員協助」 | 舊版程式還在 | 刪掉舊程式，換成 `appscript/` 裡的新版 |
