# 共享倒數計時

多人共享的倒數計時器網頁 App：大家看到同一批計時器、可以同時跑好幾個，
加到 iPhone 主畫面後，時間到會收到鎖屏推播通知。

- 網址：https://carsonlee84.github.io/shared-timer/
- 前端：`docs/`（GitHub Pages，從 main 分支的 /docs 發布）
- 同步：Firebase Firestore（專案 `pikmin-timer-942ba`，asia-east1）
- 推播：Cloud Functions + Cloud Tasks，在每個計時器結束的時間點發送 FCM 網頁推播

## 結構

| 路徑 | 內容 |
| --- | --- |
| `src/app.js` | App 主程式（打包成 `docs/app.js`） |
| `src/sw.js` | 接收推播的 service worker（打包成 `docs/sw.js`） |
| `src/firebase-config.js` | Firebase 網頁設定與推播公開金鑰（本來就是公開值） |
| `docs/` | 實際發布的網站 |
| `functions/index.js` | `scheduleTimer`（排程）與 `timerAlarm`（發推播） |
| `firestore.rules` | 資料庫存取規則 |

## 修改前端

```sh
npm install
npm run build   # 產生 docs/app.js、docs/sw.js
```
推到 main 後，GitHub Pages 會自動更新。

## 部署推播後端與資料庫規則（Firebase Cloud Shell）

在 Firebase 主控台右上角開啟 Cloud Shell，貼上：

```sh
git clone https://github.com/CarsonLee84/shared-timer.git 2>/dev/null || (cd shared-timer && git pull)
cd shared-timer/functions && npm install && cd .. && firebase deploy --only functions,firestore:rules --project pikmin-timer-942ba
```
