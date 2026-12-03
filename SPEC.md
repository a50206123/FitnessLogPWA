# 健身記錄 PWA 規格（給程式產生工具看的共同規格）

## 總原則
- 純 HTML/CSS/JS，**無建置步驟**、無 npm 相依（瀏覽器直接用 ES module）。根目錄 package.json 已設 "type":"module"。
- 所有 UI 文字、程式註解一律**正體中文**（台灣用語）。
- 以手機為主（390x844），大按鈕（最小點擊高度 48px）、主要操作放畫面下半部，單手好按。深色系或淺色系擇一，對比清楚，使用系統字型（含 "Noto Sans TC","Microsoft JhengHei"）。
- 檔案：
  - web/index.html、web/styles.css
  - web/logic.js：**純邏輯函式**（不碰 DOM、不碰 localStorage），供 app 與 tests 共用
  - web/store.js：資料層（示範模式 LocalStore、Firebase 模式 FirestoreStore）
  - web/demo-data.js：產生假資料
  - web/app.js：UI 與流程（type="module" 載入）
  - web/manifest.json、web/sw.js、web/icons/icon-192.png、icon-512.png
  - firestore.rules、.github/workflows/pages.yml、README.md、tests/*.test.js

## 資料結構
器材 Equipment（Firestore：users/{uid}/equipment/{id}）
```
{ id: string, name: "胸推機", bodyParts: ["胸","手臂"], instructions: "座椅調到...",
  trackReps: true,            // 是否記錄次數（跑步機等有氧可關閉）
  fields: [ { key: "f_ab12cd", name: "重量", unit: "kg" } ],   // 使用者自訂詳細項目
  createdAt: ISO字串, updatedAt: ISO字串 }
```
訓練紀錄 Log（Firestore：users/{uid}/logs/{id}）——**一筆 = 某天做某器材的全部組數**（各組內嵌，1 筆只算 1 次寫入）
```
{ id, date: "2026-11-23",     // 本地日期 YYYY-MM-DD
  equipmentId, equipmentName, bodyParts: [...], trackReps, fields: [...],   // 記錄當下的器材快照，器材改名/刪除後歷史仍可讀
  sets: [ { reps: 12, values: { f_ab12cd: 40 } } ],   // 組數 = sets.length，組次 = 陣列順序
  note: "", createdAt, updatedAt }
```
預設訓練部位（依此排序）：胸、背、肩、手臂、腿、臀、核心、有氧、全身；可自訂其他部位（排在後面）。

## logic.js 匯出函式（全部純函式）
- `BODY_PARTS`：預設部位陣列
- `makeId(prefix='')`：產生唯一 id（時間+亂數）
- `toDateStr(date=new Date())`：本地日期 'YYYY-MM-DD'
- `formatDateLabel('2026-11-23')` → '11/23（一）'；若是今年以外加年份 '2025/11/23（日）'
- `newSetFrom(prevSet, fields)`：新增下一組，沿用上一組 reps 與 values（深拷貝）；沒有上一組則 reps 為 '' 、各 field 值為 ''
- `cleanSets(sets, fields, trackReps)`：把字串轉數字、移除全空的組，回傳新陣列
- `summarizeLog(log)` → `{ setCount, totalReps, maxByField: {key: 最大值}, volume }`；volume = Σ(重量×次數)，重量取第一個 unit 為 kg 或 lb 的欄位，沒有則 0
- `formatLogSummary(log)` → 例 '3 組 · 共 30 下 · 重量最高 40 kg'；trackReps=false 時不顯示次數，改列各欄位最高值，例 '1 組 · 速度最高 8 km/h · 坡度最高 3 %'
- `formatSet(set, fields, trackReps)` → 例 '40 kg × 12 下'、'8 km/h · 3 % · 20 分'
- `groupByDate(logs)` → `[{ date, logs }]` 日期新到舊，同日依 createdAt 舊到新
- `groupByEquipment(logs, equipmentList)` → `[{ equipmentId, name, bodyParts, count, lastDate, logs(新到舊) }]`，依 lastDate 新到舊；器材已刪除則用紀錄快照名稱；沒紀錄的器材也列出（count 0）排最後
- `groupByBodyPart(logs)` → `[{ part, count, days, logs(新到舊) }]`，一筆紀錄有多部位則出現在每個部位；依 BODY_PARTS 順序，自訂部位排後；days = 不重複日期數
- `lastLogForEquipment(logs, equipmentId, beforeDate?)`：該器材最近一筆（若給 beforeDate 則取該日期之前）
- `validateEquipment(eq)` → 錯誤訊息陣列（名稱必填、至少一個部位、欄位名稱不可空白或重複）
- `parseFirebaseConfig(text)`：接受純 JSON，或 Firebase 主控台複製的 `const firebaseConfig = { apiKey: "...", ... };` 片段（未加引號的 key、單引號、結尾逗號）；回傳物件；缺 apiKey/authDomain/projectId/appId 時丟出 Error（正體中文訊息）

## store.js
共同介面（class，兩種實作）：
```
subscribe(cb)  // cb({ equipment:[], logs:[] })，資料變動時呼叫；回傳取消函式
saveEquipment(eq) / deleteEquipment(id) / saveLog(log) / deleteLog(id)   // 回傳 Promise
exportAll() → { equipment, logs }；importAll(data)（同 id 覆蓋）
```
- `LocalStore`：存 localStorage 鍵 `fitness.demo.equipment`、`fitness.demo.logs`；有 `loadDemoData()`、`clearAll()`。
- `FirestoreStore`：`static async create(config)` 用 CDN `https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js`、`firebase-auth.js`、`firebase-firestore.js` 動態 import。`initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })` 開離線持久快取。Google 登入：`signInWithPopup`，若錯誤碼為 auth/popup-blocked、auth/operation-not-supported-in-environment、auth/cancelled-popup-request 等則改 `signInWithRedirect`；啟動時呼叫 `getRedirectResult`。`onAuth(cb)`、`signIn()`、`signOut()`、`user`。登入後用 `onSnapshot` 監聽 users/{uid}/equipment 與 users/{uid}/logs。寫入用 `setDoc(doc(...,id), 物件)`（離線時 Promise 要等連線才 resolve，所以 UI 不要 await 它擋畫面）。
- localStorage 鍵 `fitness.firebaseConfig` 有值 → Firebase 模式；否則示範模式。

## 畫面（app.js + index.html）
底部固定分頁列 4 個：**記錄**、**歷史**、**器材**、**設定**。頂部顯示 App 名「健身記錄」與模式標籤（示範模式／雲端：使用者名稱）。
1. 記錄：日期選擇（預設今天，可前後一天快速按鈕）→ 部位篩選 chips → 器材卡片格（2 欄大卡）→ 選了器材後顯示：使用說明（可折疊）、「上次：日期＋摘要」、組數表（每組一列：組次、各詳細項目輸入框附單位、次數（trackReps 才有）、刪除鈕；輸入框 inputmode="decimal"）、大按鈕「＋ 新增一組（沿用上一組）」、備註、「儲存紀錄」主按鈕。下方列「這天已記錄」清單，點一筆可載入編輯（可刪除）。
2. 歷史：分段切換「依日期｜依器材｜依部位」。依日期＝日期卡片，內含各器材摘要；依器材＝器材卡片（名稱、部位、次數、最近日期），點開展開各日期與每組明細；依部位＝部位卡片（筆數、天數），點開展開該部位紀錄。展開用 <details>。點紀錄可跳回記錄頁編輯。
3. 器材：清單（名稱、部位 chips、詳細項目）＋「＋ 新增器材」。編輯表單（全螢幕面板或對話框）：器材名稱、訓練部位（多選 chips＋自訂輸入）、使用說明（textarea）、記錄次數開關、詳細項目列表（名稱＋單位，可新增/刪除，快速加入按鈕：重量 kg、坡度 %、速度 km/h、時間 分、距離 km、阻力 段）、儲存/刪除。
4. 設定：目前模式；Firebase 設定 textarea（貼上 JSON 或 firebaseConfig 片段）＋「儲存並使用雲端」；「Google 登入」/「登出」；「改回示範模式」；示範模式下「載入假資料」「清除示範資料」；「匯出 JSON 備份」「匯入 JSON」；版本號顯示。
- 支援網址參數 `?demo=1` 強制示範模式、`#tab=history&view=equipment` 這類 hash 直接開到指定分頁/檢視（方便截圖）。
- Toast 提示「已儲存」等。註冊 service worker（./sw.js）。

## sw.js
`const CACHE = 'fitness-v1'`；install 預快取 app shell（./、index.html、styles.css、app.js、logic.js、store.js、demo-data.js、manifest.json、icons）；activate 刪除舊快取；同源 GET 用 cache-first 並背景更新；gstatic firebasejs 用 stale-while-revalidate；其他（googleapis/firestore）不攔截。

## UI 模組分工（app.js 拆成三個檔，皆為 ES module）
- web/app.js：啟動、選擇資料層（store.js）、分頁切換、模式標籤、toast、sheet、hash 路由、**記錄頁**、**設定頁**、註冊 sw。
- web/history.js：`export function renderHistory(container, ctx)` —— 歷史頁（依日期｜依器材｜依部位）。
- web/equipment.js：`export function renderEquipment(container, ctx)` —— 器材頁與器材編輯面板。

共用 ctx 物件（由 app.js 建立並傳入；每次資料變動 app.js 會重新呼叫 render）：
```
ctx = {
  data: { equipment: [], logs: [] },     // 目前資料（唯讀）
  store,                                 // LocalStore 或 FirestoreStore
  view: { historyView: 'date'|'equipment'|'part' },   // 可變的 UI 狀態，改完呼叫 ctx.rerender()
  rerender(),                            // 重新繪製目前分頁
  toast(msg),                            // 顯示提示
  go(tab, opts),                         // 切換分頁，例 go('record', { editLogId }) 或 go('record', { equipmentId })
  openSheet(title, bodyEl, footerEl),    // 打開全螢幕面板（#sheet，內含 .sheet-header/.sheet-title/.sheet-body/.sheet-footer 與關閉鈕）
  closeSheet(),
  confirm(msg) → boolean,                // 包裝 window.confirm
  esc(str),                              // HTML 跳脫
}
```
- 一律用 logic.js 的函式做資料整理（groupBy*、formatLogSummary、formatSet、formatDateLabel、validateEquipment、BODY_PARTS、makeId…），不要重寫。
- 寫入：呼叫 `ctx.store.saveX(...)` 不要 await 擋畫面，改 `.catch(e => ctx.toast('儲存失敗：' + e.message))`，並立即 `ctx.toast('已儲存')`。
- 可用的 CSS class（web/styles.css 已定義，請沿用，必要時可在 JS 用少量 inline style）：.btn .btn-primary .btn-ghost .btn-danger .btn-block .btn-icon .card .card-title .card-sub .chip .chip.active .chips .chips-scroll .date-bar .empty-state .equip-card .equip-card.active .grid2 .hidden .log-item .muted .row .row-between .section-title .seg .set-row（內含 .set-num、.set-fields、.input-unit>input+.unit、.set-del）.sets-list .stack .tag .badge

## v2 新功能：分享今日訓練（圖片）
### logic.js 新增（純函式，加測試）
- `summarizeDay(logs)`：傳入「同一天」的紀錄陣列，回傳
```
{ date,                       // 第一筆的 date（空陣列則 ''）
  logs,                       // 依 createdAt 舊到新排序的新陣列
  bodyParts,                  // 不重複部位，依 BODY_PARTS 順序，自訂部位排後
  equipmentCount,             // 不重複 equipmentId 數
  totalSets,                  // 所有 sets 數
  totalReps,                  // 只加 trackReps !== false 的紀錄
  totalVolumeKg,              // Σ(值 × 次數)，只算 unit 為 'kg'（不分大小寫、去空白）的欄位，且該筆 trackReps 才算；四捨五入到小數 1 位
  cardio: [ { name, unit, total } ]   // 時間／距離類欄位加總：unit 屬於 分、分鐘、min、秒、sec、s、小時、hr、h、km、公里、m、公尺 的欄位，依 name+unit 合併，依首次出現順序；total 四捨五入到小數 2 位
}
```
- `formatNumber(n)`：千分位、最多 1 位小數、去掉多餘的 .0，例 12345.0 → '12,345'、1234.56 → '1,234.6'。
### web/share.js（新檔）
- `export function buildShareCanvas(daySummary, { width = 1080, createCanvas } = {})`：用 Canvas 2D 畫直式分享圖，寬 1080，高度依內容自適應（先量測再畫：第一輪只計算高度，第二輪實際繪製）。`createCanvas(w,h)` 預設用 `document.createElement('canvas')`。
- `export async function openSharePreview(ctx, date)`：從 ctx.data.logs 取該日紀錄 → summarizeDay → 等 `document.fonts.ready` → buildShareCanvas → `canvas.toBlob` 轉 PNG → 用 ctx.openSheet('分享今日訓練', body, footer) 顯示預覽 `<img class="share-preview">`（寬 100%，可長按存圖）＋提示文字「iPhone／Android 可長按圖片存到相簿」；footer 有「分享」（`navigator.canShare?.({files:[file]})` 為真才顯示，呼叫 `navigator.share({ files:[file], title:'今日訓練' })`，使用者取消（AbortError）不顯示錯誤）與「下載圖片」（a[download] 下載 `fitness-YYYY-MM-DD.png`）。當日無紀錄時 ctx.toast('這天還沒有紀錄')。
- 圖片設計：深色背景（#0f172a→#111827 漸層）、強調色 #22c55e、字型 `'PingFang TC','Noto Sans TC','Microsoft JhengHei',sans-serif`、左右邊距 64。由上到下：
  1. 小字「今日訓練」＋大字日期「11/23（一）」＋右側年份「2026」（用 formatDateLabel 與 date 字串）
  2. 訓練部位圓角標籤（自動換行）
  3. 總結數據卡片（2×2 格）：器材數「N 項」、總組數「N 組」、總次數「N 下」、總訓練量「N kg」（formatNumber）；若 cardio 有資料，下方再一列「時間 40 分 · 距離 5 km」
  4. 各器材卡片依順序：序號圓圈＋器材名稱＋部位小字；每組一行「第 1 組」＋ formatSet(set, fields, trackReps) 的內容（右側可放該組小計）；備註（有才畫，灰色，自動換行，前綴「📝」或「備註：」）
  5. 底部置中小字「健身記錄」。
  - 中文自動換行用逐字量測（measureText）。圓角矩形自己畫（不要依賴 roundRect 是否存在）。

## v3：分享圖改為 1:1 正方形（1080×1080），放不下自動緊湊或分頁
### logic.js 新增（純函式，加測試 tests/share-pages.test.js）
```
export const SHARE_METRICS = Object.freeze({
  size: 1080, pad: 56, gap: 20, footerH: 56,
  headerOtherH: 92,          // 第 2 張以後的頁首（日期小字＋右上「2/3」）
  // 第 1 張頁首 = dateH + gap + tagsH(標籤列數 × tagRowH) + gap + statsH + (有 cardio ? cardioH : 0) + gap
  dateH: 100, tagRowH: 52, tagCharW: 28, tagPadW: 44, tagGap: 12, statsH: 120, cardioH: 44,
  normal:  { cols: 1, padY: 22, titleH: 50, rowH: 44, noteLineH: 36, noteMaxLines: 2, noteCharsPerLine: 34, setsPerRow: 1 },
  compact: { cols: 2, padY: 16, titleH: 44, rowH: 38, noteLineH: 32, noteMaxLines: 1, noteCharsPerLine: 16, setsPerRow: 2 },
})
```
- `compactSetText(set, fields, trackReps)`：只有 1 個欄位且 trackReps → `'80×12'`；否則各欄位 `值+單位` 以空白連接（例 `'6km/h 1% 5分'`），trackReps 再加 `' ×12'`；空值略過。
- `shareTagRows(bodyParts, metrics)`：估計標籤列數（每個標籤寬 = 字數 × tagCharW + tagPadW，加 tagGap，可用寬 = size − 2×pad，超過換列；無部位回 0）。
- `firstHeaderHeight(daySummary, metrics)`：依上方公式。
- `estimateCardHeight(log, mode, metrics)`：`2×padY + titleH + 列數×rowH + 備註列數×noteLineH`。列數 = ceil(組數 / 每列組數)；每列組數：compact 且 fields.length ≤ 1 時為 setsPerRow(2)，否則 1；normal 恆為 1。備註列數 = 無備註 0，否則 min(noteMaxLines, ceil(字數 / noteCharsPerLine))。
- `planSharePages(daySummary, metrics = SHARE_METRICS)` 回傳
```
{ mode: 'normal' | 'compact',
  pages: [ { pageNo: 1, total: N, hasSummary: true|false, bodyTop, bodyH,
             cards: [ { logIndex, col, x, y, w, h, rowsShown, totalRows, hiddenSets } ] } ] }
```
  規則：
  1. 內容區：x 從 pad 起、寬 W = size − 2×pad；bodyTop = pad + 頁首高（第 1 張用 firstHeaderHeight，其他用 headerOtherH）；bodyH = size − pad − footerH − bodyTop。y 以整張圖座標表示（從 bodyTop 往下排）。
  2. 先試 normal：單欄（x=pad、w=W），卡片依序排、卡片間 gap；全部放得進第 1 張 → mode 'normal'、1 張。
  3. 否則 compact：兩欄，欄寬 cw = (W − gap)/2，col 0 x=pad、col 1 x=pad+cw+gap。依紀錄順序逐一放：放到目前高度較低的那欄（同高放 col 0）；若該欄放不下試另一欄；兩欄都放不下 → 開新一頁（hasSummary false）。
  4. 單張卡片比一整頁 bodyH 還高 → 截斷組數：rowsShown 取放得下的最大列數（至少 1），並保留 1 列顯示「…另 N 組」（hiddenSets = 未顯示的組數，h 依截斷後重算）；未截斷時 rowsShown = totalRows、hiddenSets = 0。
  5. 全部頁面的 total = 頁數；空陣列回 1 張只有總結的頁（cards 空）。
### share.js 改版
- `export function buildShareCanvases(daySummary, { createCanvas } = {})` → canvas 陣列，全部 1080×1080，完全依 planSharePages 的座標繪製（normal 用 formatSet 完整文字、右側小計；compact 用 compactSetText，fields 只有 1 個時在卡片標題旁小字標示單位如「kg × 下」，每列 2 組）。
- 字級下限：compact 組數文字 ≥ 26px、器材名 ≥ 32px、備註 ≥ 24px；normal 組數 32px、器材名 40px。文字超出寬度用「…」截斷（逐字量測）。
- 第 1 張頁首：日期大字＋年份、部位標籤、總結 4 格一列（器材數／總組數／總次數／總訓練量 kg）＋有氧加總列；第 2 張以後頁首：日期小字＋「（續）」。多張時每張右上角標「1/2」膠囊。底部置中「健身記錄」。
- `openSharePreview(ctx, date)`：產生全部頁 → PNG 檔 `fitness-YYYY-MM-DD.png`（多張則 `-1.png`、`-2.png`）。預覽：橫向捲動 scroll-snap 容器 `.share-pages`，每張 `<img class="share-preview">` 正方形，多張時下方顯示「共 N 張，左右滑動查看」與頁點；「分享」一次送全部檔案（canShare 檢查全部檔案）；「下載圖片」逐張下載（間隔 300ms）。

## v4（v0.4.0，快取 fitness-v4）
### 1. 底部選單 5 格：月曆｜歷史｜記錄（正中、凸出圓形 FAB）｜器材｜設定
- index.html 的 nav 順序改為 calendar、history、record、equipment、settings；新增 `<section id="tab-calendar" class="tab-panel hidden" data-tab-panel="calendar" aria-label="月曆">`。
- 記錄鈕 `.tab-btn.tab-fab`：直徑約 64px 圓形、主色 #22c55e 底、深色圖示、向上凸出選單列約 22px、陰影與外圈（與選單底色同色的 4~6px 邊框形成弧形缺口感），active 時仍保持凸出；文字「記錄」在圓下方。啟動預設分頁仍是 record。
### 2. 月曆（web/calendar.js，`export function renderCalendar(container, ctx)`）
- 狀態：`ctx.view.calMonth`（'YYYY-MM'，預設今天所在月）、`ctx.view.calSelected`（'YYYY-MM-DD'，預設今天）。改完呼叫 `ctx.rerender()`。
- 上方：「‹」「2026 年 11 月」「›」與「今天」鈕。週日開始，表頭「日 一 二 三 四 五 六」（v0.4.1 起）。
- 格子：用 logic.js `buildMonthGrid`；非本月日期淡化；今天外框高亮；有紀錄的日期顯示主色圓點（count ≥ 3 顯示較大或兩個點）與底色淡綠；選取日實心主色。格子至少 44px 高。
- 月曆下方「本月 N 天有訓練」。點某天 → calSelected，下方列出該天紀錄 `.log-item`（器材名、部位 .tag、formatLogSummary），點紀錄 → `ctx.go('record', { editLogId })`；底部按鈕「在這天新增紀錄」→ `ctx.go('record', { date })`；該天有紀錄時另加「📤 分享這天訓練」→ share.js 的 `openSharePreview(ctx, date)`。
### 3. logic.js 新增
- `logDateIndex(logs)` → `{ 'YYYY-MM-DD': { count, bodyParts: [...不重複，依 BODY_PARTS 順序] } }`
- `shiftMonth(year, month, delta)` → `{ year, month }`（month 1~12，跨年正確）
- `buildMonthGrid(year, month, logs, todayStr = toDateStr())` → `{ year, month, label: '2026 年 11 月', weeks: [ [ { date, day, inMonth, isToday, count, bodyParts } ×7 ] ... ] }`，週日開始（v0.4.1 起），補齊前後月份使每週 7 格（4~6 週）。
- `buildEquipmentExport(equipment, now = new Date())` → `{ app: 'fitness-log', type: 'equipment', version: 1, exportedAt: ISO, equipment: [...] }`
- `parseEquipmentImport(text)` → `{ equipment: [...], errors: ['第 3 筆：器材名稱必填', ...] }`。接受：上面的匯出格式、純陣列、或完整備份 `{ equipment, logs }`。JSON 錯誤或找不到器材陣列 → 丟出 Error（正體中文）。每筆用 validateEquipment 驗證，不合格者略過並記錄錯誤；欄位缺 key 補 makeId('f_')；bodyParts 字串轉陣列；trackReps 預設 true。
- `mergeEquipment(existing, incoming, mode = 'skip', now = new Date())` → `{ toSave: [...], added, updated, skipped }`。以名稱比對（去空白、不分大小寫）。同名：mode 'skip' 略過；'update' 保留既有 id、createdAt，其他用匯入值，且同名詳細項目沿用既有 key（避免歷史對不上），updatedAt = now。新器材：id 若與既有 id 衝突則改 makeId('eq_')，補 createdAt/updatedAt。匯入檔內重複同名只取第一筆（其餘算 skipped）。**永不刪除既有器材**。
### 4. 設定頁「器材匯出／匯入」區塊（app.js）
- 「匯出器材 JSON」→ 下載 `fitness-equipment-YYYY-MM-DD.json`（buildEquipmentExport）。
- 「匯入器材 JSON」→ 選檔 → parseEquipmentImport → 預覽卡：「檔案內 N 筆器材：新增 a 筆、同名 b 筆（略過 c 筆格式錯誤）」＋錯誤清單＋單選「同名器材：略過／更新」＋「確認匯入」「取消」→ mergeEquipment → 逐筆 `ctx.store.saveEquipment`（不 await 擋畫面）→ toast。示範與雲端模式共用。保留原本的完整備份匯出／匯入。
### 5. 記錄頁版面（app.js renderRecord）
- 由上到下：日期列 →「這天已記錄（N）」清單（含分享鈕）→ 記錄／編輯表單（選了器材或編輯中才出現）→ 部位篩選 → 器材卡片格。
- 點已記錄項目或器材卡後，表單出現在已記錄與器材之間，並 `scrollIntoView({ block: 'start', behavior: 'smooth' })` 捲到表單。編輯中時被編輯的那筆 .log-item 加 .editing 高亮。
### 6. 分享圖改手機直式 9:16（1080×1920）
- `SHARE_METRICS` 改為：
```
{ width: 1080, height: 1920, pad: 64, gap: 24, footerH: 72, headerOtherH: 120,
  dateH: 130, tagRowH: 64, tagCharW: 34, tagPadW: 52, tagGap: 14, statsH: 150, cardioH: 56,
  normal:  { cols: 1, padY: 28, titleH: 64, rowH: 58, noteLineH: 46, noteMaxLines: 2, noteCharsPerLine: 26, setsPerRow: 1 },
  compact: { cols: 2, padY: 22, titleH: 56, rowH: 50, noteLineH: 40, noteMaxLines: 1, noteCharsPerLine: 12, setsPerRow: 2 } }
```
  原本用 `size` 的地方：寬用 width、高用 height（bodyH = height − pad − footerH − bodyTop；可用寬 = width − 2×pad）。規則不變（先 normal 單欄，不行改 compact 兩欄，再不行分頁）。
- 字級：日期 104px、年份 40px、標籤 30px、總結數值 56px／標籤 30px、normal 器材名 52px／組數 42px／備註 32px、compact 器材名 44px／組數 36px／備註 30px、頁碼膠囊 30px、底部「健身記錄」30px。

### 7. 分享圖直式版面修正（取代 v3 兩欄規則；依 YuChen 實機回饋）
問題：下方大片空白、非計次器材數值沒標欄位名（顯示「6 4 15分」）、只填次數的器材標頭仍寫「kg × 下」、兩欄卡片高度不一而錯落。新規則：
- **一律單欄**（卡片寬 = width − 2×pad）。`SHARE_METRICS.compact.cols` 改 1。
- **有效欄位** `activeFields(log)`：只取在該筆任一組有數值的 fields（依原順序）。
- **卡片單位標頭** `cardUnitHeader(log)`：trackReps 且有效欄位剛好 1 個 → `'{單位或欄位名} × 下'`（例「kg × 下」；單位空白時用欄位名「重量 × 下」）；trackReps 且 0 個有效欄位 → `'次數'`；其他（非計次或 ≥2 欄位）→ `''`（不顯示）。
- **compactSetText(set, fields, trackReps)**（fields 傳有效欄位）：
  - 1 個有效欄位且 trackReps → `'80×12'`
  - 0 個有效欄位且 trackReps → `'20 下'`
  - 其他 → 每個有值的欄位 `'{欄位名} {值}{單位}'`，以 `' · '` 連接（例 `'速度 6km/h · 坡度 4% · 時間 15分'`，單位空白就只有 `'速度 6'`），trackReps 再加 `' × 12 下'`
- **formatSet 一般排版**也要同樣帶欄位名（多欄位時）：例「速度 6 km/h · 坡度 4 · 時間 15 分」。（可新增 `formatSetLabeled`，不要改壞既有 formatSet 的測試；share 用新函式）
- **每列組數** `setsPerRowFor(log, mode)`：normal 恆 1；compact：有效欄位 ≤ 1 → 3，否則 1。
- **planSharePages**：先試 normal 單頁；不行改 compact 單欄；再不行依序分頁（卡片放不下就換頁；單卡比整頁高 → 截斷並「…另 N 組」）。
- **填滿版面**：每頁算 `scale = clamp(bodyH / 內容高, 1, 1.45)`（內容高 = 所有卡片高 + 間距），卡片的 padY、titleH、rowH、noteLineH 與 gap 都乘 scale，回傳的 y/h 已是放大後數值；頁面物件加 `scale` 欄位，share.js 字級也乘同一 scale。最後一頁內容少時同樣放大（上限 1.45），剩餘空白留在卡片下方、底部「健身記錄」固定在最下方。
- **v0.4.2 起取消自動放大**：scale 固定 1；字級 normal 器材名 44px／組內容 34px／組次 28px／備註 28px，compact 器材名 40px／組內容 32px／組次 28px／備註 28px；列高 normal titleH 58、rowH 46，compact titleH 54、rowH 44；內容少時卡片由上往下排、下方留白。
- 頁面回傳：`{ pageNo, total, hasSummary, bodyTop, bodyH, scale, cards: [{ logIndex, x, y, w, h, rowsShown, totalRows, hiddenSets, setsPerRow }] }`。

## v0.4.3（快取 fitness-v7）：編輯改用小視窗、新增空白組、器材變更連動舊紀錄
### A. 新檔 web/equipment-link.js（純函式，不碰 DOM／localStorage；tests/equipment-link.test.js）
- `blankSet(fields, trackReps = true)` → `{ reps: '', values: { 每個 field.key: '' } }`（trackReps=false 時不含 reps）。
- `normName(s)`：去頭尾空白、轉小寫，用於名稱比對。
- `findEquipmentForLog(log, equipmentList)`：先用 `log.equipmentId` 找；找不到再用 `normName(log.equipmentName)` 找同名器材；都沒有回 null。
- `resolveLogView(log, equipmentList)`：回傳新物件（不改原物件），供畫面顯示：
  - 找得到器材 → `equipmentId`、`equipmentName`、`bodyParts` 用器材目前值；`fields` = 器材目前 fields ＋「紀錄裡有、器材已沒有、但該紀錄任一組有值」的舊欄位（附 `orphan: true`）；`trackReps` = 器材 trackReps，或紀錄任一組有 reps 數值時為 true。
  - 找不到器材 → 原樣（沿用快照）。
  - 加 `_resolved: true`。
- `migrateLegacyLogs(logs, equipmentList)` → 需要補 `equipmentId` 的紀錄陣列（沒有 equipmentId 或 equipmentId 找不到、但名稱對得到器材者），回傳已補好 equipmentId 的新物件；其餘不回傳。
- `diffEquipment(oldEq, newEq)` → `{ nameChanged, renamedFields: [{ key, from, to }], unitChanged: [{ key, name, fromUnit, toUnit }], removedFields: [{ key, name, unit }], addedFields: [...], repsTurnedOff: boolean }`（欄位以 key 比對；editor 對既有欄位保留原 key）。
- `findEquipmentConflicts(oldEq, newEq, logs)`：只看屬於此器材的紀錄（findEquipmentForLog 以 oldEq 比對：equipmentId === oldEq.id，或無 id 且同名）。逐筆紀錄、逐欄位產生衝突：
  - `type: 'removed'`：被刪除的欄位在該紀錄任一組有值。可選動作 `keep`（保留在該筆紀錄，以舊欄位顯示）、`map`（搬到新器材的另一個欄位）、`delete`（刪除這些值）。預設 `keep`。
  - `type: 'unit'`：欄位單位改變且該紀錄有值。可選 `keep`（值不變、改用新單位顯示）、`map`、`delete`。預設 `keep`。
  - `type: 'reps'`：記錄次數被關閉且該紀錄有 reps。可選 `keep`、`delete`。預設 `keep`。
  - 每筆衝突：`{ id: logId + ':' + (fieldKey 或 '__reps'), logId, date, logNo（該器材紀錄依日期＋createdAt 由舊到新的序號，從 1 起）, fieldKey, fieldName, fromUnit, toUnit, values: [{ setNo, value }], actions: [...], defaultAction }`。依 date、logNo 排序。
- `applyEquipmentChange(oldEq, newEq, logs, resolutions = {}, now = new Date())` → 需要寫回的紀錄陣列（新物件）。對屬於此器材的每筆紀錄：
  - 設 `equipmentId = newEq.id`、`equipmentName`、`bodyParts`、`trackReps` 為新值；`fields` = newEq.fields ＋ 被 keep 的已刪除欄位定義。
  - 依 resolutions[conflict.id]（`{ action, targetKey? }`，缺省用 defaultAction）處理：`delete` 刪除該欄位各組的值（reps 則設為 ''）；`map` 把值搬到 targetKey——目標該組為空才搬，目標已有值則保留原值不覆蓋並把來源當 orphan 保留；`keep` 不動值。
  - 沒有任何變更的紀錄不回傳；回傳的紀錄 `updatedAt = now.toISOString()`。
- 規則：名稱連動靠 equipmentId（舊資料只有名稱時先用名稱對應並遷移補 id）；欄位改名／改單位靠欄位 key 不變自動連動。
### B. 小視窗 modal（index.html 加 `<div id="modal" class="modal hidden" role="dialog" aria-modal="true"></div>`；styles.css）
- `.modal`：固定全螢幕半透明背景（z-index 高於 #sheet 與底部選單），內含 `.modal-card`（寬 min(92vw, 520px)、最高 86vh、圓角 20、可內部捲動）、`.modal-header`（`.modal-title`＋關閉鈕 ✕）、`.modal-body`、`.modal-footer`（按鈕並排、黏在卡片底部）。手機友善大按鈕。
- app.js 在 ctx 提供 `openModal(title, bodyEl, footerEl, { onClose } = {})` 回傳 close 函式、`closeModal()`；點背景或 ✕ 關閉（呼叫 onClose）；開啟時鎖住 body 捲動，關閉後還原，**不改變目前分頁與捲動位置**。
### C. 新檔 web/log-editor.js：`export function openLogEditor(ctx, logId)`
- 從 `ctx.data.logs`（已 resolve 的顯示用紀錄）找該筆；找不到 toast。用 ctx.openModal 顯示：標題「修改紀錄」、器材名稱與部位（唯讀）、日期 input、各組列（沿用 `.set-row` 樣式；每個欄位 input inputmode=decimal＋單位；trackReps 時次數欄；orphan 欄位顯示「（舊欄位）」標籤；刪除鈕）、兩顆鈕「＋ 新增一組（空白）」（blankSet）與「複製上一組」（newSetFrom）、備註、footer「儲存」「取消」與「刪除這筆」。
- 輸入不重繪整個 modal（狀態存閉包）；增刪組只重繪組列表區。
- 儲存：用 logic.js 的 cleanSets，至少一組；寫入 `{ ...原紀錄, date, sets, note, equipmentId, equipmentName, bodyParts, trackReps, fields（去掉 orphan 標記但保留有值的舊欄位）, updatedAt }` → `ctx.store.saveLog(...).catch(...)`（不 await 擋畫面），toast「已更新」，關閉 modal。刪除：ctx.confirm 後 deleteLog。取消：直接關閉。全部完成後停留在原畫面。
### D. 套用到畫面
- app.js：`store.subscribe` 收到資料後 `ctx.data.rawLogs = 原始 logs`、`ctx.data.logs = rawLogs.map(l => resolveLogView(l, equipment))`；同時 `migrateLegacyLogs` 有結果就逐筆 `store.saveLog`（只做一次，避免迴圈：用一個 Set 記住已遷移的 id）。
- 記錄頁「這天已記錄」、歷史、月曆的紀錄點擊一律改呼叫 `openLogEditor(ctx, logId)`，不再跳頁；`go('record', { editLogId })` 也改成開 modal。記錄頁表單只用於「新增」紀錄（移除頁內編輯模式，或保留但不再由清單觸發）。
- 記錄頁新增表單：「＋ 新增一組（空白）」用 blankSet；另加「複製上一組」。選器材時的初始組：一組空白（不再自動帶入上次的數值；上次紀錄摘要仍顯示在表單上方供參考）。
- equipment.js 編輯既有器材按「儲存」：先 `findEquipmentConflicts(old, new, ctx.data.rawLogs)`：
  - 有衝突 → ctx.openModal「確認受影響的紀錄」：說明變更摘要（名稱 A→B、欄位改名、單位 kg→lb、刪除欄位…），逐項列出「日期 · 第 N 筆 · 欄位（舊單位→新單位）· 原值：第1組 40、第2組 45」，每項一個 `<select>`：保留／對應到「欄位名（單位）」…／刪除；上方「全部保留」「全部刪除」快速鍵；footer「確認並更新」「返回修改」。確認 → applyEquipmentChange(…, resolutions) → saveEquipment ＋ 逐筆 saveLog → 關 modal 與 sheet → toast「已更新器材，連動 N 筆紀錄」。
  - 無衝突 → 直接 applyEquipmentChange（處理改名等連動）並寫回。新器材照舊。
- sw.js：CACHE 'fitness-v7'，APP_SHELL 加 './equipment-link.js'、'./log-editor.js'。設定頁版本 'v0.4.3（快取 fitness-v7）'。

## v1.0.0（快取 fitness-v8）：不用重開 App 就能更新
做法對齊工作排程／WorkTik 的一鍵更新。版號一律 **v1.0.0**（設定頁、「已是最新版」文字、README、commit），快取名 **fitness-v8**。

### web/pwa-update.js（純函式＋可注入的瀏覽器操作，tests/pwa-update.test.js）
匯出常數：
- `APP_VERSION = 'v1.0.0'`
- `APP_CACHE = 'fitness-v8'`
- `APP_VERSION_LABEL = 'v1.0.0（快取 fitness-v8）'`
- `UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000`

匯出純函式（不碰 DOM，方便測試）：
- `shouldShowUpdateBanner({ waiting, hasController })`：兩者皆真才顯示橫幅。
- `latestVersionMessage(version = APP_VERSION)` → `'已是最新版 v1.0.0'`（version 已含 v 前綴就不要再加）。
- `hasUnsavedEditors({ modalOpen, sheetOpen })`：任一為真即視為有未存檔編輯。
- `confirmApplyUpdate(hasUnsaved, confirmFn)`：無未存檔直接 true；有未存檔則呼叫 confirmFn('目前有尚未存檔的編輯視窗，更新後未儲存的內容會消失。確定要更新嗎？') 並回傳其結果。
- `shouldReloadOnControllerChange({ hadController, alreadyReloading })`：第一次取得 controller（hadController=false，例如剛註冊）不 reload；alreadyReloading 為真也不 reload；其餘（已有舊 controller、尚未 reload）回 true。
- `forceReloadConfirmMessage()` → `'將清除離線快取並重新載入以取得最新版。示範資料、設定與 Firebase 登入都不會刪除。確定嗎？'`

### 畫面與流程（對齊 WorkTik）
- index.html 在 body 開頭或 topbar 旁加 `<button type="button" id="update-banner" class="update-banner" hidden>有新版，點此更新</button>`。
- styles.css：`.update-banner` 固定在畫面上方（position:fixed；top: calc(8px + env(safe-area-inset-top))；置中；主色圓角膠囊、白字、陰影、z-index 高於 topbar 但低於 modal；最小點擊高度 44px；[hidden] 隱藏）。設定頁版號列 `.version-row` 讓「檢查更新」與版號同一行，按鈕至少 48px 高。
- sw.js：CACHE 改 `'fitness-v8'`，APP_SHELL 加 `'./pwa-update.js'`。**install 不要自動 skipWaiting**（維持現況：只在 message 收到 SKIP_WAITING 才 skipWaiting）。 activate 時刪除舊快取並 clients.claim()。導覽請求與首頁（index.html）改 **network-first**（離線才回退快取）；其他同源檔案仍 cache-first 並背景更新。
- app.js：
  1. 從 `./pwa-update.js` 匯入常數與函式；`APP_VERSION_LABEL` 改用匯入值（刪掉舊的本地常數）。
  2. `initServiceWorkerUpdates()`（取代原本只 register 的那段）：`register('./sw.js', { updateViaCache: 'none' })`；`watchForWaitingWorker`（waiting + 已有 controller → 顯示橫幅）；若 waiting 且尚無 controller（首次安裝）直接 postMessage('SKIP_WAITING')；開啟時與 `visibilitychange`（visible 時）以及每 5 分鐘呼叫 `reg.update()`。
  3. `controllerchange`：用 shouldReloadOnControllerChange 決定是否 reload，用旗標防止重複 reload。
  4. 點橫幅：若 hasUnsavedEditors（檢查 `#modal` 未 hidden 或 `#sheet` 未 hidden）先 confirm；確認後對 waiting worker postMessage('SKIP_WAITING')；若沒有 waiting 則 location.reload()。
  5. 設定頁「關於本應用」：版號旁放「檢查更新」按鈕（`data-action="check-update"`）；下方說明「開啟 App、回到前景時會自動檢查；若有新版會在上方出現『有新版，點此更新』。強制重新載入只清除離線快取，不會刪除示範資料、設定或 Firebase 登入。」再放「強制重新載入」按鈕（`data-action="force-reload"`）。
  6. 手動「檢查更新」：`reg.update()` 後等待 installing 結束；有 waiting 且已有 controller → 顯示橫幅；否則 toast `已是最新版 v1.0.0`。不支援 SW 或檢查失敗時用 toast 說明。
  7. 「強制重新載入」：confirm 後 unregister 所有 SW、清空 caches.keys()（只清 Cache Storage），然後 reload。**不要**清 localStorage、sessionStorage 或 IndexedDB（Firebase 登入存在 IndexedDB，必須保留），也不要登出 Firebase。
