# 累積經驗:受管瀏覽器取得與測試不連 CDN

本檔為 `experience.md` 之分冊(2026-12-30 起,只搬移),總說明與索引見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依索引找到所在之檔.

## 4. 受管瀏覽器取得與測試不連 CDN(排程第 632 項,2026-11-25)

- **隱式安裝發生在哪個 hook,要查實際碼,不照盤查表**:本套件 e2e 為單檔直跑(非 mocha),`autoInstall: true` 之安裝發生在 `run()` 首個 case 之 `launchE2eBrowser()`,沒有任何 hook 時限(`w-playwright` ≤ 1.0.5 之 `ensureChromium` 預設 `timeout: 0` 即不限時;1.0.6 起預設為 `INSTALL_BUDGET_MS`);另一站點是 jest `api-e2eLaunch` 之真路徑子行程(150 秒測試時限).改為開跑最前集中取得(`ensureE2eBrowser()`,預算 900000)＋啟動 `autoInstall: false` 後,凡啟動入口都要先取得——以站點全集測試(EL-6)守護,不靠記得.
- **修前不紅時,不要硬湊紅**:HEAD 之 e2e 流程在斷網下 363 項仍全綠(212 筆外部請求全部連線失敗而被吞掉;頁面缺 CSS 與字型,語意斷言與標準圖仍在容差內),所以「修前紅」不能用「斷網跑修前」證明.做法:①以請求日誌量化(`page.on('response')` 之 `serverAddr()` 非 null 即真實連線,由路由 `fulfill` 者為 null;`requestfailed` 記連線失敗):修前連網 16 筆真實回應(4 案)、斷網 212 筆失敗;修後 0 真實連線、212 筆本地副本;②新測試對 HEAD 版測試端程式碼(暫換回後以位元組還原並比雜湊)17 案轉紅.
- **物理斷網之驗證法**:不改 repo,以 `node --import <預載>` 於啟動瀏覽器時加 `--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost`(經 `wpw.setBrowserTypeForTest` 之 `launch(o, next)` 以 `next({ ...o, args: [...o.args, 規則] })` 重走合併,`w-playwright` 會吸收既有之 `--disable-features` 而仍只有一串).不用 `NODE_OPTIONS`(dev server 子行程也會載入);先以探測確認外部 `ERR_NAME_NOT_RESOLVED`、回送位址可達.
- **「頁面不使用全域」要以陷阱實證,並先確認陷阱有效**:空腳本供應下,以 `Object.defineProperty(window, '_' / 'wsemi', { get, set })` 之存取器(`addInitScript`)記錄任何讀寫,全跑 e2e 363 項 0 次;陷阱本身以一個會讀 `window._` 與 `typeof wsemi` 之探測頁驗過(記到 2 筆),避免「0 次」其實是陷阱失效.
- **掛路由用 `wpw.onBrowserCreated` 鉤子,不用 `setBrowserTypeForTest`**(2026-11-26,排程第 651 項,`w-playwright` ≥ 1.0.6):`setBrowserTypeForTest` 是替換非疊放,與 `e2eLaunchChild` 之替身會互蓋(故 2026-11-25 版改在 `launchE2eBrowser` 內於 `wpw.launchChromium` 回傳後自行掛);啟動後鉤子套在最終回傳給呼叫端之 browser 上、與替身正交,故改於 `e2eCdn.mjs` 頂層註冊一次,啟動出口只斷言 `cdn.isRouted`.替身瀏覽器仍須具 `newContext`／`newPage`／`contexts`／`close` 之最小介面(鉤子套在替身之回傳值上,假物件會使 `routeBrowser` 拋 `E_CDN_ARG`、啟動 reject `E_LAUNCH_HOOK`).`failOnClose: false`,違規由 runner 每案斷言——否則 `browser.close()` 於 `finally` 拋出會中斷其後全部 case.
- **鉤子改寫之守門要有鑑別力,且「重複掛」靠靜態盤點抓不全**:`cdn.routeBrowser` 本身冪等(已掛者直接回傳),啟動出口若又自行掛一次,行為與輸出完全不變,只有「呼叫次數」會顯現——故以子行程 `e2eLaunchChild.mjs` 包住 `cdn.routeBrowser`(屬性查找呼叫,spy 有效)計次,斷言一次啟動恰 1 次;另於 e2eCdn 之鉤子「之後」註冊探針鉤子(鉤子依註冊順序串行),其所見 `cdn.isRouted` 為 true 即證明路由在鉤子階段已掛、不是出口回傳後補掛.靜態盤點(字面 `.routeBrowser(`)擋得住直白寫法,以計算屬性名之寫法只有執行期計次抓得到.
- **鉤子處理器必須 `return` `routeBrowser` 之 Promise**:否則掛失敗成為未處理之 rejection,`w-playwright` 看不到失敗而啟動照常成功(對新建 browser,同步段已把 `isRouted` 標為 true,故漏接斷言也不會報);由 `unit-e2eLaunch` EL-7(植入 `routeBrowser` 拋錯,斷言 `E_LAUNCH_HOOK`、替身瀏覽器 `close` 恰 1 次、其後鉤子不執行)擋.`E_LAUNCH_HOOK` 為固定詞彙不附原錯誤,啟動出口須以 `funLog('hook-error')` 印原錯誤,否則掛路由失敗不可診斷.
- **jest 取共用時限常數要經子行程**:`CDN_HOOK_TIMEOUT_MS` 在 `node_modules` 內之 ESM(`createCdnLocal.mjs`),jest 之 `transformIgnorePatterns` 白名單不含 `w-package-tools-e2e`,且常數須早於 `jest.setTimeout` 取得;不改 `jest.config.js`,以 `test/tools/jestBudgets.mjs`(jest 專用,用 `__dirname`)同步起 `e2eBudgetsChild.mjs` 取值.為何不從 `w-package-tools-e2e/src/launchBrowser.mjs` 取其轉出之 `INSTALL_BUDGET_MS`:本庫禁止 test 匯入該檔(會繞過路由,R-CDN-01),轉出值即 `wpw` 之值,直接取 `wpw.INSTALL_BUDGET_MS`.
- **`unit-e2ePorts` 之 EP-S4 以 `/\.listen\(\s*(\d+)/` 抓寫死監聽埠,`listen(0, host, cb)` 也命中**(埠 0 不在允許集合):配套子行程一律以物件形式 `listen({ port: 0, host }, cb)`.只跑自己新增之測試檔會漏掉這類既有守護測試之連鎖,新增 `test/` 檔後至少把 `unit-e2ePorts` 一併跑.
- **發布包(`npm pack`)不含 `.gitignore`**:依賴它之測試(CD-4)於發布包解開之目錄須條件式略過(無此檔時不驗,改以 `npm pack --dry-run` 清單核對 `test/_cache` 不入包).
- **部分檔案為 CRLF(`e2e-flow.test.mjs`、`README.md`)、部分為 LF**:Edit 保留原換行;批次變異腳本之錨點若含 `\n` 於 CRLF 檔不命中(曾 3 項 ANCHOR-ERROR,依規則報錯而非略過),錨點不要含換行.
- **Git Bash 把以 `/` 開頭之參數(`/L`、`/E`)轉成路徑**:呼叫 robocopy 前設 `MSYS_NO_PATHCONV=1`,否則得「用法」輸出與離開碼 16;`robocopy … /L` 之目的地須為實在路徑(不能是 `NUL`).
- **升 `w-package-tools-e2e` 連帶升了 `wsemi`**(1.9.74 → 1.9.75,共用庫之相依為 `^1.9.75`,根層去重後一併升):`wsemi` 為本套件之執行期相依(`src/App.vue` 與元件匯入其 `src/*`),故升版後全跑 e2e(含像素)確認 0 漂移(363 項全過、標準圖無變動).
- **「未給新選項者不變」要看 DOM,不只看預設值相等**(2026-12-04,節點圓角):原型把預設 3px 寫成節點根之行內樣式,數值與樣式表相同、像素不變,但行內樣式優先於宿主 CSS,`.vue-flow__node.x { border-radius }` 這類既有寫法即失效.做法:新外觀選項未給時什麼都不寫,預設值留在樣式表;以真瀏覽器注入宿主 CSS 驗(E2E-054).
- **宿主內容元素在按下當下被換掉,瀏覽器不發 `click`**(2026-12-04,探測):本套件於 `mousedown` 即更新選取,slot 以 `v-if` / `:key` 依 `selected` 換元素時只有 `mouseup`、沒有 `click`(資訊 popup 與宿主 `@click` 皆不觸發),jsdom 以 `trigger('click')` 派發看不出來.屬瀏覽器行為,寫明限制即可,不改選取時機.
- **同一 tick 內之續行要能被他人之操作取代**(2026-12-04,fitView 續行):以 `$nextTick` 延後重算時,`resize` 事件(同步發出)內宿主呼叫之 `fitView`/`panToNode` 會被續行覆寫;做法是續行前核對狀態物件仍是同一個(任何視口操作都經 `cancelViewportAnimation` 清掉它),且銷毀時一併清除.
- **改預設幾何前,先量「差異會落在哪」,不照直覺推**(2026-12-04,箭頭段取直):「最後一段取直」聽起來只改箭頭端,實際上曲線端點內縮後整條 bezier 重解——有箭頭之 bezier 整條偏移(demo e1-3 最大約 6px)、標籤移約 4px;以標籤置中取景之案(E2E-053)整張平移.保留原控制點只移端點之替代式偏移仍約 4px,不能把差異限在箭頭端.判定法:`E2E_BASELINE_OUT_DIR` 把改前、改後各拍一套逐張比(同機同環境),再做**因果跑**(暫把該預設翻回舊值全套重拍,應與改前一致〔僅雜訊〕),即可排除其他改動造成之差異.改前拍攝須在改 src 之前做(dev server 讀 src).
- **真瀏覽器量箭頭進入角,用 `getPointAtLength` 自尖端量弧長,不讀 `d` 字串**(2026-12-04):尖端 = 端點;距尖端 L(L 取自頁面上 `<marker>` 之 `markerWidth × (refX − 底邊x) / viewBox 寬`,不經原始碼函式)之點應在中軸上;切線取 L 與 L+0.5 兩點(曲率造成約 1° 之餘量,容差取 2°),關閉選項時同法量得相鄰列 40°,有鑑別力.
- **CSS 變數預設會繼承**(2026-12-04,四角錨點):節點根寫的 `--vf-node-oc-*` 會傳給巢狀於其內之另一個圖台之節點,樣式表須在 `.vue-flow__node` 先歸零;e2e 以插入同 scoped 屬性之元素模擬巢狀並附前提斷言(外層變數 > 1px).
- **無單位之數字字串(`node.width: '64'`)CSS 不採用**:`style.width = '64'` 在標準模式被忽略,實際寬為 auto;凡把宣告尺寸當實際尺寸用之計算,只收數值與帶 `px` 之字串,其餘取實測.
- **「在框線上」的基準是外框中心線,不是外框盒外緣**(2026-12-04,Gitea #297):角標中心要壓在使用者看得到的線上;以外緣起算者偏外 bw/2(直角)或 bw/(2√2)(圓角).改基準時要掃**全部敘述**——原型漏了 spec §13.2 slot 表格列「即外框盒之角」.量測容差須小於兩種基準之差(bw 1 時只差 0.5px,舊容差 0.5px 分不出).
- **CSS 站點只有真瀏覽器分得出**:jsdom 不套 scoped 樣式,`calc` 之 4 角 × 2 軸共 8 個站點逐一變異、以 e2e 擊殺(2026-12-04,13 項);單元測試只能守「寫了什麼變數」.
- **瀏覽器把非整數外框寬取整**(headless shell 實測:`border-width` 0.5px → used 1px、1.5px → 1px,與 `deviceScaleFactor` 無關):以宣告值定位者偏差 < 0.65px;整數寬 ≤ 0.011px.探測以 `setContent` + `addScriptTag(content)` 掛 UMD、`--host-resolver-rules=MAP * ~NOTFOUND`,不連網.
- **demo 沒有的用法,e2e 可在 demo 頁內另掛一個以 render 函式給 slot 之實例**(2026-12-04,`test/tools/e2eHostFlow.mjs`):元件建構子取自 demo 之 WFlowVue 實例(`vm.constructor`),Vue 取自根實例,樣式沿用 dev server 之同一份編譯產物;不必新增示範分頁(新增分頁會改動全頁標準圖).
- **並行首次安裝**:兩個入口(jest 之兩個 api 檔各一子行程)同時於空夾首次啟動時,Playwright 之安裝鎖使只有一個行程真下載(3 項:headless shell、FFmpeg、Winldd),另一個等候後 0 項;模擬時以 `PLAYWRIGHT_BROWSERS_PATH` 指空夾,不動使用者層之 `%LOCALAPPDATA%/ms-playwright`.
