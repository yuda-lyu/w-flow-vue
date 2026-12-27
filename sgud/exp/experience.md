# 累積經驗

本檔為執行工作時特有之累積經驗,留給後續之嘗試、執行與判斷,由agent自行編列、擴充與維護.

## 1. 設計與送審

- **設計對外介面前,第一個對標對象是本套件既有慣例與業主自有元件庫(w-component-vue),不是外部產品**(2026-10-06,最重之教訓):設定彈窗文字我照需求稿與 React Flow 設計成 `opt.nodesSettingsLabels = { groups, fields, options, … }` 物件,還把既有扁平鍵 `nodesSettingsDeleteText` 當舊物移除;雙審也在同一框內優化.業主否決:opt 之顯示文字一律一鍵一字串(`menuLockTooltip` 即慣例),外部逐鍵個別傳入,已說過多次——規範已寫入 CLAUDE.md.根因:①沒把「扁平 vs 物件」列為待決定事項(框從需求稿抄來);②對標清單漏了本套件自己與 w-component-vue;③任務書把框帶給審查者,審查找不到框外的洞.做法:任何新 opt / prop,先 `grep` 既有同類鍵(`git grep -n "@prop" -- src/components/WFlowVue.vue`)與 w-component-vue 之 `@vue-prop` 同類命名,寫下對照再設計.
- **對外介面須展開,內部機制自由**:對外(opt 鍵、元件 prop)逐字展開;內部(`resolveOpt`、WFlowVue → Renderer → Wrapper 之物件下傳再 `v-bind` 展開)依架構與效能決定.兩者不要混為一談——不能因內部方便就把物件推給外部,也不必為了對外扁平而在內部逐層手寫 74 個 prop(2026-10-06 連線補 popupDirection 後之鍵數).
- **寫死之顯示文字是規劃缺陷,要以類別盤點**:被指出「其餘文字寫死」時,範疇是「全套件之顯示文字」,不是那幾句.盤點指令:模板文字節點 `git grep -nP ">[^<>{}]*(\p{Han}|[A-Za-z]{2,})[^<>{}]*<"`、屬性 `title=` / `aria-label=` / `placeholder=`、JS 內英文字串字面值;本輪結果為工具列 6 句(已是 opt)+ 設定彈窗 68 句.
- **送審任務書內每個「數字」與「會怎樣」都要附證據**(2026-10-06,設定彈窗文字):任務書寫了「新增邊型時下拉文字變 `undefined`」,實為 `LABELS[v] || v` 回傳原值;鍵數寫成 27/43/70(實為 26/42/68);工具列 tooltip 漏算 `menuLockTooltipLocked`.三處都被雙審抓到,都是能用一行讀碼或 jest 探針確認、卻憑印象寫的.送審前逐句標 `file:line` 或探針輸出,講不出來的改成推測語氣.
- **下拉選項之文字鍵由值域產生,不手寫完整對照表**:值域在 `SHAPES` / `SIDES` / `EDGE_TYPES` / `MARKER_TYPES`,`settingsTexts` 以之產生 `{類別}TextFor{值}` 鍵與預設(例外表只收 `smoothstep`、`arrowclosed`,其餘 Title Case);表單以值域迭代.鍵集與 spec 表之一致交給單元測試,值域新增值時測試會要求同步 spec 與 README.
- **鍵名組法只寫一處**:`groupTitleProp` / `fieldLabelProp` / `optionTextProp` 在 `settingsTexts`,模板經 `groupTitle()` / `fieldLabel()` / `optItems()` 取用,不在模板拼 `'textLabel' + …`.
- **注入方式依頻率選**:文字、預設值、excludes 屬低頻配置,走 props;getter inject 只給高頻手勢狀態(spec 互動契約 §10).舊的 `getSettingsText` inject 是未登記之例外,本輪已收回.
- **opt 命名族**:依元素區分之設定一律 `nodesSettings*` / `connsSettings*`;文字鍵為 `{nodes|conns}Settings` + w-component-vue 樣式之 prop 名(`…GroupTitle`、`…TextLabel{欄位}`、`…{類別}TextFor{值}`、`…BtnTooltip`、`…TextEmpty`),既有 `nodesSettingsDeleteText` 不改名.
- **移除 opt 不做相容層,但不能無聲**:給了舊鍵(`settingsColorConfirmText`)就 `console.warn` 一次並點名新鍵(不讀值、不生效);`nodesSettings` / `connsSettings` / `settings` 開頭之未知鍵、文字鍵非字串亦警告一次——七十多個扁平鍵拼錯的機率不低,無聲退回英文宿主很難察覺.
- **圖示鈕(＋ / ×)只給 `title` 不夠**:按鈕之可及名稱先取內容,讀屏會念符號;同一文字同時綁 `aria-label`.
- **示範頁掛進 `App.vue` 分頁會改動全頁標準圖**(標籤列多一項):須業主授權後重產.受影響者 = 無 `clip` 之截圖(`grep -nE "await shot\(page, '" test/e2e-flow.test.mjs | grep -v "clip:"`,2026-10-06 為 11 張),**不能靠比對模式找**——短標籤之差異在容差內會全綠(見下條).重產前先備份,重產後逐張算新舊差異之外接框,確認只在標籤列(2026-10-06 業主授權掛 `texts` 分頁,11 張差異皆為同一框).`toolg/gExtractHtml.mjs` 會把 `src/` 下所有檔名含 `App` 者(`App.vue` 除外)自動抽成範例頁,掛不掛分頁都會被發布.
- **表單欄位改了卻沒效果,先 grep 消費端**:`popupDirection` 自初版起只有表單、預設與分群三處,沒有任何消費端(`git log -S` 可證),是「有 prop 卻無效」之半吊子承諾.碰到表單欄位時以 `git grep -n "<欄位鍵>" -- src` 確認有讀取者.
- **補一個元素層欄位要同時盤點的站點**(2026-10-06,連線 popupDirection):`CONN_DEFAULTS` 與 `CONN_SETTING_KEYS`(白名單漏加 → 表單改了被拒並 warn,畫面看似沒反應)、`resolveDefConn`(`opt.defConn*`)、`settingsGroups`、表單模板與 `*Items`、`settingsTexts` 之標籤與選項類別、spec §12 表與其測試抄本 `test/tools/settingsTextsSpec.mjs`、README 表、WFlowVue JSDoc、示範頁 AppSettingsTexts.行為邏輯先前已收進 mixin `elementPopups`(兩種 wrapper 共用),故連線只多一個 `settingsPopupDirection` computed——**對稱能力先收斂到共用層,補另一種元素才便宜**.
- **WPopup 以觸發元素之矩形判定「點在外面」**(`buildPopper` 之 `domIsClientXYIn`),且 popper 只在開啟時以 `placement` 建立、`[placementDistX, placementDistY]` 實為 `[skidding, distance]`、啟用 flip:要改 popup 相對節點之位置,不能把觸發元素放大成整個節點(點節點本體會不再關閉),要移動錨點(本輪:錨點移到方向那一側之角);開啟中不得移動錨點(會以舊 placement 對新錨點定位而疊到節點上),故方向於開啟時凍結.

## 2. 測試

- **單元測試首輪全綠時做突變確認**:本輪先後做了「label 改回字面文字」「拿掉 × 鈕之 `aria-label`」「方位下拉用錯選項類別」三種突變,`unit-settings-text` 皆紅燈後才採信.
- **spec 表格抄進 `test/tools/` 共用**:§12 之文字鍵與預設表抄在 `test/tools/settingsTextsSpec.mjs`,兩個測試檔共用;不由被測模組推導預期值(否則改錯預設也全綠).
- **驗「文字被換掉」的 e2e 不能拿文字定位**:改用 `data-field-key`、class;並刻意留幾個鍵不給,同案驗逐鍵回退(`Advanced`、`Text`、`Bottom` 維持英文).
- **demo 頁右側 JSON 樹 deep-watch opt**:會改 opt 之新案例截圖一律 clip 到圖台或 popup(`settingsPopupClip`),免得 demo 細節被凍進標準圖.
- **手術式重產標準圖之流程**:`--names` 是案例層閘門,一案多圖會全部重寫.先跑比對模式,確認只有預期那張失敗、`./testPending` 之 diff 只落在預期區域;再 `--baseline --names`;再 `git status test/pics/` 確認只有那張變動(本輪其餘 4 張重寫後 byte 相同),不放心就 `git checkout` 還原後以比對模式回驗.
- **比對全綠不等於畫面沒變:小區域之真變更可落在 `maxDiffPixels` 容差內**(2026-10-06):demo 標籤列新增 `texts` 分頁後,全頁截圖之比對仍 351/0 全過——新分頁文字只差 67 個非反鋸齒像素,小於容差 100.改動 UI 後,受影響之圖要以探針自行計算新舊差異(含反鋸齒)與外接框,不能只看比對結果;確認差異只在預期區域後再重產,使標準圖與實際畫面一致.
- **開在元素上 / 下方之 popup 截圖會超出圖台**(2026-10-06,E2E-053 初版):連線表單 6 群約 281px,label 置中時開在上方,聯集框拍進 demo 標籤列——標準圖從此綁上 demo 頁首.做法:重開前依方向取景(`centerOnConnLabel(page, id, fy)`,setup 非 act),截圖經 `shotInCanvas` 守門(clip 超出圖台即拋錯).新案例產圖後逐張目視,看框內有沒有圖台以外的東西.
- **表單多一群,受影響之圖不只「多一列」**:Basic + Path 展開之連線表單因此達 400px 上限而改為內捲動,popper 為維持貼齊把整個 popup 上移 10px,差異外接框是整個 popup(E2E-041 conn-path),E2E-051 之 popup 截圖尺寸也變了.重產前以探針算差異外接框並看圖找出原因,不是看到「預期會變的那幾張紅了」就重產.
- **`--names` 重產會連同案之無關圖一起重寫**:重寫後與備份逐張比對,逐像素相同者不影響;只帶雜訊者(E2E-051-node 邊緣 10 像素)以備份還原,不讓無關之標準圖跟著變動.
- **產圖前先寫預期清單**(依 spec 寫下每張該看到什麼,落 `./tmp/`),產出後逐張對照,不吻合即修系統,不改圖將就.
- **`./testPending` 中已處理完之事件由 agent 清理**(業主 2026-10-06 授權;全域規範之「不自動刪」指測試程式不得自動刪,不是證據永遠不清):事件 = 同一「標籤__時間戳」之 capture / baseline / diff 三聯組.流程:①先全跑 e2e 且全數通過(已處理完之第一個條件是該圖現在通過);②`node test/tools/pendingAudit.mjs` 逐事件比對當時之 baseline 與現行 `test/pics/<標籤>.png` 並分類——`obsolete`(案例已改名或移除)與 `rebaselined`(事後已重產,理由應已記於 spec〈標準圖對照〉或本檔)可清;`same-base`(baseline 未變而現已通過,即靠修程式或為偶發)須先看 diff 圖找出成因才可清,**找不到成因者保留**——那正是偶發 flake 隔天才分析時要的證據;③清後再跑一次工具確認只剩保留者.dump 函式會自建目錄,不必刻意留空目錄.檔名時間戳為 UTC(`toISOString`),與 git 之本地時間(UTC+8)比先後時要換算.
  - 首次清理(2026-10-06):85 事件 / 238 檔全清——`rebaselined` 60、`obsolete` 1(`E2E-040-fit-avoid-menu`,案例已改為 fit-padding)、`same-base` 24,成因逐一看 diff 確認:2026-08-27 E2E-013 為動畫虛線未凍結(後以 `animations:'disabled'` + 暫停 SMIL 解決);2026-08-28 同一輪 21 件為初始化 fit 之 zoom 未重設(diff 是兩個縮放比例之圖疊合、clip 尺寸縮為約 0.84 倍;後於 `openPage` 重設視口為原點);同日 E2E-019 為縮放重構中途之視口錨點差;2026-08-29 E2E-036-edited 為 fit 留白實作期間之 zoom 差(E2E-040 定案後回到原值).
- **全跑中出現的失敗,先單跑三次再定性,不要先寫「flake」**(2026-10-06):E2E-022 於全跑中逾時,我先判為 tooltip 時序 flake,單跑 3/3 失敗才確定是確定性的.成因(探針實測):上一顆工具列鈕(Fit View)之 tooltip 開在其正下方、`pointer-events:auto`,恰蓋住下一顆鈕(鎖頭)中心;`ElementHandle.click` 先做命中檢查、不移動滑鼠,遮擋永不消失而重試到 30 秒.真滑鼠移過去 tooltip 即收起(使用者無感).修法是 `clickMenu` 先 `mouse.move` 到目標鈕再點(真實使用者路徑),最終滑鼠位置不變故標準圖不必重產.觸發點是 2026-10-02 之 `w-component-vue` 2.5.21 → 2.5.26 升版後未跑全套 e2e——**升自有套件後要跑一次全套 e2e**.
- **e2e 期間不得改 `src`**:dev server 熱更新會使前後案例跑在不同程式碼上;改了就整輪重跑(觸控輪曾因此重跑).新增未被 import 之 `src` 檔理論上不觸發重編,仍一律等跑完再寫.
- **觸控相關**(2026-09-21 觸控輪):擺轉折點等 setup 不可寫死畫布座標(曾落在節點上,測到的是拖節點),一律 `freeCanvasSpot` 實地掃描;先產圖再修行為等於把壞行為凍進標準圖(曾因此重產 3 張).

## 3. 工具與環境

- **e2e 自行起停 dev server,不必也不要手動起**(2026-11-05 起,排程第 309 項):`node test/e2e-flow.test.mjs` 自行以 `vue-cli-service serve --host 127.0.0.1 --port <實際埠>` 起 dev server;8650 被占用(含你手動起的 dev server)就整組換到 8750…並印 `[e2e-port]`,**不殺、不沿用**占用者.要沿用手動起的 dev server 於 8650:設 `E2E_PORT_OFFSET=0`.舊做法(手動起 + `curl`／`netstat` 驗 PID)已移除:修前只要 8650 被別的套件占著,e2e 就打到別人的服務(實測 1 次 `GET /` 後 20 秒逾時紅),沒人起則連線被拒.
- **「全綠」不能證明沒打到別人**(2026-11-05):驗收占用情境時看三件事——占用者 PID 仍在、仍回應、被測碼打到 0 次(占用者以請求標頭區分自己的探測與被測碼),不是只看 passing.本套件修前沒有任何殺程序碼,但仍會「打到」占用者,所以「0 次被打到」才是這次的判準,不是「沒被殺」.
- **基準埠之 `::` 試綁定失敗代表確有 socket 占著 `::`**(2026-11-05 w-package-tools-e2e 實測:1500 條 TIME_WAIT 下四種位址皆立即可綁,跑完 e2e 緊接再跑仍得基準埠).原載「TIME_WAIT 造成」不成立;當時查不出占用者,是舊查法在大量連線下逾時.
- **基準埠不要用多套件共用之埠**(2026-11-05):原用 8080 時 `unit-e2ePorts` 會在真實 8080 起占用者,Windows 上可與 w-web-sso 等並存綁定而搶走對方連線.改 8650 後不再共用,標準圖不含埠故不受影響.
- **位元組比對不等於埠有影響,要先量執行間雜訊**:基準埠與位移埠各產圖,9 張中 2 張(E2E-001、042)逐位元組不同,但同一埠重複產圖亦如此(E2E-001 同組內 16 對有 11 對不同、跨組 20 對有 14 對不同,最大 33 px／通道差 20,同量級);改以 RGBA 逐像素、同組內／跨組兩組並列比較,才能把「埠造成」與「執行間雜訊(@mdi 齒輪 SVG 邊緣)」分開.
- **jest 測試檔不可含 `import.meta`**(babel-jest 轉 CJS):要驗 ESM 專用模組(`w-package-tools-e2e` 內有 `import.meta.url`)就以真實子行程執行配套腳本(`test/tools/e2ePortsChild.mjs`、`e2eServicesChild.mjs`),測試檔只用 Node 內建模組;子行程環境要清掉 `E2E_PORT_OFFSET`／`E2E_PORT_HOLD`、把 `E2E_PORT_REG_DIR` 指到專屬暫存夾,才與本機其他套件之預約無關.
- **只綁 `::1` 之占用者要用 `::1` 探測**:用 `127.0.0.1` 探測會誤判「占用者不再回應」.情境標籤不可含 `:`(Windows 資料夾名).
- **eslint 對 `test/` 會報大量 `no-undef`**(專案 config 未設 jest globals,既有測試檔亦然):濾掉 `no-undef` 再看真問題.`import/no-duplicates` 不允許同模組分兩行 import;`comma-dangle` 不允許 import 清單結尾逗號.
- **示範頁要以「發布形態」驗收,且不動版控之 `dist/`**:發布管線為 `toolg/gDistRollupComps.mjs`(→ `dist/`,版控中)、`toolg/gExtractHtml.mjs`(→ `test-html/`,已 ignore,頁內引用 `../dist/w-flow-vue.umd.js`)、`toolg/gDocExams.mjs`(→ `docs/examples/`,換 CDN).驗收法:以同一支 `w-package-tools/src/rollupFiles.mjs` 把 UMD 打到 `./tmp/<案名>/dist`,跑 `gExtractHtml` 後把該頁複製到 `./tmp/<案名>/verify/`(其 `../dist` 即指向暫存打包),以 Playwright 開 `file://` 實際操作並收 console 警告.順帶驗到新模組進得了 rollup 打包、沒有新增循環依賴(既有之 `nodeStyle ↔ geometry` 循環為舊有).
- **`git grep` 只掃已追蹤之檔**:新檔提交前需加 `--untracked`.盤點指令寫好後對 `HEAD` 跑一次,確認能抓到舊站點(證明指令有鑑別力),再對工作目錄跑出 0.
- **遷移表之「一列四套件」要先 `git grep` 本套件的站點全集,不照表抄檔名**(2026-11-13,排程第 442 項 e2e 啟動改經 `w-playwright`):設計表把 4 個 Vue 套件併成一列,列了 12 個檔,但本套件實際只有 `test/e2e-flow.test.mjs` 1 個啟動站點(其餘檔屬姊妹套件);`package.json` 本就不宣告 `playwright`／`playwright-core`(瀏覽器驅動只經 `w-package-tools-e2e` 傳遞帶入),「移除兩者」不適用,只需新增 `devDependencies` 之 `w-playwright`;`src`／`toolg` 不碰瀏覽器,`toolg/` 之 external／globals 無須動.
- **載入即執行之 e2e 主檔無法做接線測試,要抽出啟動點**:`e2e-flow.test.mjs` 匯入時就跑 `run()`,`setBrowserTypeForTest` 無從插入;抽出 `test/tools/e2eLaunch.mjs`(唯一啟動點)後,再以真實子行程(`e2eLaunchChild.mjs`)載入並以替身接住——沿用 `e2ePortsChild.mjs` 之作法,使啟動點與替身取自同一份真實 node 載入之 `w-playwright`(jest 有自己的模組登錄表且為 jsdom;未實測過在 jest 內直接載入,不作「載不了」之斷言).`setBrowserTypeForTest` 只作用於同一份 `w-playwright`,故須斷言替身確被呼叫(次數 1),否則依賴樹有兩份時會空過.
- **這類遷移的「修前紅」不需要啟動瀏覽器**:修前紅用靜態盤點與「模組不存在」即可(修前 10 紅 4 綠:EL-1 三案與「package.json 不宣告」一案本來就綠,因 Playwright 只經他套件帶入);變異證據用替身接住(繞過 `wpw`、加 `channel: 'chrome'`),不讓變異版真的啟動瀏覽器.修前之 e2e 不跑,等價證據是修後對版控標準圖比對全綠.
- **`npm install` 會把 `package-lock.json` 根節點之 `version` 同步為 `package.json` 之現值**(此次 1.1.24 → 1.1.25,是 lock 先前落後,不是改版);提交時 lock 的這兩行屬 npm 同步,非人為改版.
- **觸控命中區**(2026-09-21):置中放大會被瀏覽器觸控吸附把「按在節點中央」判給鄰近把手,一律向節點外推(帳本 R1.7).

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

## 5. 子流程 A 輪(2026-12-09,Gitea #323)

- **每個子元件多幾個 prop,大量節點之重繪即按比例變慢**:四角鈕設定與子流程文字逐項以 6 個 prop 下傳至每個 `NodeWrapper`,1600 節點之 `NodeRenderer` 重繪由約 80ms 升至約 100ms(+25%,預設路徑亦然);Vue 2 父層重繪時每個子元件逐 prop 比對與檢核.改為 WFlowVue 組一個參照穩定之物件(`nodeCornerUi`)經一個 prop 下傳、於 Wrapper 內以 computed 展開,即回到雜訊範圍內(R11.2).「場景只在有子流程時建立」不足以保證預設路徑不退化,子元件之 prop 數也是成本.
- **效能比對要交錯量**:jsdom 之重繪中位數單次雜訊約 ±5%;HEAD 鏡像(`tmp` 下複製 `src`、`babel.config.js`,另寫只收探針之 `jest.config.js`)與現行交錯各跑多次再比,不以一次之差判定.jest 之測試名樣式須寫在 `--roots` 之前(`npx jest <樣式> --roots <絕對路徑> --maxWorkers=1`),否則樣式被當成 roots 之值.
- **寫「其他元素不動」之斷言前,先列出哪些連線掛在被改變之節點上**:E2E-060 初稿寫「A→B 之 `d` 不變」,與 §14.3「外部連線接在框之外框」矛盾(A 展開後 A→B 之端點必改);改以不相干之 B→C 驗不改道,A→B 改驗端點落在框之邊上.
- **新案例之圖未經業主認可前,以待審閘門隔開**:`test/e2e-flow.test.mjs` 之 `PENDING_REVIEW` 使比對模式略過、產製模式只准寫入 `E2E_BASELINE_OUT_DIR`;語意斷言照跑.既有 77 張不受影響.
- **mutcheck 對 jest 專案**:其 `--test-files` 只改寫 mocha 之 test script;本套件 test script 為 `jest && node test/e2e-flow.test.mjs`,改用 `--test-cmd "jest <樣式…> --silent"`(以離開碼判殺;`.vue` 不在變異範圍).
- **jest 對 Vue 響應式物件之 `toEqual` 失敗訊息可能崩潰而遮掉真正之差異**:斷言 `opt.nodes[i].position` 等響應式物件不符時,jest 之 pretty-format 格式化差異中途拋 `TypeError: Cannot read properties of null (reading 'headHeight')`,先紅階段看起來像程式崩潰而非斷言失敗.改比對純物件副本(`expect({ ...pos }).toEqual(...)`)即得正常之差異訊息;先紅報告須確認每一紅皆為斷言失敗.
- **場景改變之手勢取消須與上鎖對齊到子元件層**:上鎖時 locked watcher 對全部 Wrapper 呼叫 `cancelLocalGestures`(含尚未跨拖曳門檻、`activeGesture` 仍為 `null` 之按住追蹤);展開／收合只呼叫 `endActiveGesture` 時,按住後未過門檻即被場景改變者,放開前之移動仍會啟動拖曳(外審 F12).凡「同上鎖之政策」之句,實作須逐層比對上鎖做了哪些事,不只比對 WFlowVue 一層.
- **以 id 為鍵之彙總一律用 `Map`**:`counts`／`subflowInfo` 原以一般物件為鍵,數字 id `1` 與字串 `'1'` 撞鍵、`'__proto__'` 被吞(外審 F1、F9).`nodeInternals` 於 B 輪改為 `Map`(裁示 8,R12.10);`EdgeRenderer.nodeMap`、`dragPositions` 與 Vue `:key` 仍以一般物件或字串化之鍵,1 與 `'1'` 仍撞(2026-12-09 B 輪外審 F6,未改,列需裁示).**2026-12-10 裁示 F6 = A 後已全面改為比對鍵(`String(id)`)**:單一模組 `src/js/elementId.mjs`(`IdMap`／`IdSet`／`idTable`／`sameId` 等),站點全表與盤點指令見規則帳本 R13.1;本條之「一律用 `Map`」改讀為「一律用 `IdMap`／`IdSet`」,一般物件只能用 `idTable()`(無原型)且以比對鍵為屬性名.
- **先紅快照晚於某項改動時,該改動之守門改以變異證鑑別力**:P6 效能結構守門所守之 `cornerUi` 早於修前快照引入,修前碼本身即綠;於鏡像植入「每次重繪給新物件」「多一個逐項 prop」兩變異,各使對應之案轉紅,記為先紅之替代證據.
- **jsdom 下比對 Vue 2 元件之 DOM,先去註解與純空白文字節點**:`@vue/vue2-jest` 以 whitespace `preserve` 編模板,vue-cli 建置則用 `condense`(`node_modules/@vue/cli-service/lib/config/base.js` 之 vue-loader 設定),jsdom 之 DOM 因此比瀏覽器多出純空白文字節點;`wrapper.html()` 之排版輸出又會掩蓋這類差異.本輪一度據 `html()` 寫「DOM 逐字相同」,外審 C-F3 指出後改以 P7 守門:正規化(去註解、去純空白文字節點)後逐字比對 HEAD 傾印之夾具,註解數另行計數.建置產物之 DOM 未於瀏覽器傾印,spec 只寫為推論.

## 6. 群組 B 輪(2026-12-09,Gitea #323)

- **兩種「隱藏」來源交會時,先問「誰蓋住誰」**:群組收合與子流程收合都會使節點不在畫面上;某群組之成員恰為另一收合群組之成員之子流程子孫時,逐群組處理(後處理者覆寫 `repOfNode`)使結果依順序而變、且畫出已消失成員之收合框(外審 F1).先算「被收合群組蓋住之子孫」集合,其他群組一律略過之,結果即與順序無關;測試以群組順序 × 收合順序四種組合斷言同一結果.
- **以資料欄位判定內部合成物件之身分,宿主資料會撞到**:代理連線以 `conn.groupProxy === true` 判身分,宿主自己之連線資料帶同名欄位即被當代理(外審 F18).合成物件之身分改以模組內 `WeakSet` 記錄(Vue 2 之 props 不換物件參照);合成 id 亦須檢查宿主已用者(F5).
- **「寫入點」之外仍有改變狀態之路徑**:選取清理只放在唯一寫入點時,宿主改 `opt.groups` 使選取被收合者不會清(F2);失效群組之剔除只靠非同步 watcher 時,宿主在同步事件內補回成員會使舊狀態復活(F7).盤點「狀態 S 之不變式」時,列出所有會使 S 之前提改變之來源(宿主改資料、刪除、事件內之同步回呼),不只列本元件之寫入點.
- **`jest --testPathIgnorePatterns e2e` 會排掉檔名含 e2e 之單元測試**(`unit-e2ePorts` 等 5 檔):本套件之 jest 設定以 `testMatch` 白名單只收 `unit-*`／`api-*`,全套一律 `npx jest`,不加忽略樣式.
- **多個物件共用同一個陣列**(宿主把同一個 `nodeIds` 陣列給兩個群組)時,「逐項讀後即就地改」會使後讀者看不到原內容(F10);就地清理一律先記錄再移除.
- **帳本先於實作寫時,其「盤點」指令與單一擁有者之函式名要在實作後回頭核對**:R12.7 寫 `groupDecorRects|decorRects`、R12.2 寫 `rect.mjs` 之 `unionRect`,實作卻是 `withGroupDecor` 與 `bboxOf([a, b])`,盤點指令命中 0 而無人察覺,至外審 C-F8 才更正.實作完成後逐條跑一次帳本之盤點指令,命中 0 者即帳本與實作不符.
- **README 之手寫段與元件之 JSDoc 是兩份文件**:B 輪先寫了 README 之 Groups 節,JSDoc(`WFlowVue.vue` 檔頭之 `@prop`／`@method`/`@event`)漏寫(外審 C-F8).新增公開 API 時兩處一起改;子流程節即在 JSDoc 內,可照其格式.
- **同一行程內連續量多個情境,後量者會混入前一情境之 GC**:效能量測之 subflow 情境緊接 1600 節點之 flat 情境後掛載,單次掛載多約 45%;改以「只掛該情境、連掛 7 次取中位數、每次一個獨立 jest 行程、改前改後交錯」複量,改後只多約 2%(輪間差約 6%),先前之 45% 為量法所致(2026-12-09).情境之間要分行程,或至少各自連量多次取中位數;單次量測之差不得直接寫成退化.
- **外審副本早於前一位審查者之修正時,後到之審查結果多與前者重複**:C 類 8 條中 5 條與 B 類同題(已先修).兩類並行派出時,收回後先以現行碼逐條核對,重複者記為「同 B 之 F#,已修」,不重修.
- **eslint 要排在最終全套之前**:B 輪於最終全套(jest＋e2e)之後才對改動檔跑 eslint,新測試檔有 1 處 brace-style(`} finally {` 須拆兩行),只得再單跑該檔.另:本套件之 `unit-WFlowVue-features`、`unit-delete-api` 於 HEAD 即有 73 個既有問題,判「本輪新增」須以 `git show HEAD:<檔> | npx eslint --stdin --stdin-filename <檔>` 比對同檔之 HEAD 數(2026-12-09).
- **JSDoc 之 `@param` 型別不認箭頭函式型別**(2026-12-10):`{(id:any)=>any}` 使 `jsdoc -c .jsdoc` 報 ERROR(同一標籤於註解起始行與函式行各報一次,故 1 處寫法顯示為 2 個 ERROR);eslint 與 jest 皆不抓,發布階段才卡住.本套件慣例為 `{Function}` 並把簽名寫在說明(如 `domGesture.mjs`、`subflowScene.mjs`).改 `src` 之 JSDoc 後以 `node_modules/.bin/jsdoc -c .jsdoc -d <暫存夾>` 實跑(輸出無 `ERROR`),過後刪暫存夾.
- **mutcheck 存活者「呼叫端不會給該值」不是處置**(2026-12-10):函式在假值字級、非字串名稱、非最上層呼叫等輸入下行為確實不同者,補函式層之單元案(直接呼叫該函式,斷言其契約行為:未給即取預設、不取 0 或 `'undefined'`);以探針證呼叫端現在不給該值,日後呼叫端一改即無守門.只有刪除不可達分支(死碼)才記「等價」.同形之未抽樣站點(`estimateTextWidth` 之標題 nullish 判定與 `groupTitleLines` 同式)一併補,於鏡像逐項植入證其轉紅.

## 7. 元素 id 之比對與 `elementsSelectable`(2026-12-10,Gitea #323 B2 輪,裁示 F6、F16)

- **id 之比對要「一個定義、全部入口」**:同一個 id 在節點、連線端點、`parent`、群組 `nodeIds`、公開方法參數、payload 集合各處若各用 `===`、`indexOf`、`new Set`、一般物件之屬性名,1 與 `'1'` 就時而相同、時而不同.收斂為單一模組(`src/js/elementId.mjs`)後,以 `git grep` 列出 `src` 內全部 `===`／`!==` 比 `.id`、`new Map/Set(`、`.indexOf/.includes(` 逐筆分類(已改／非 id 用途),帳本 R13.1 記指令與命中數;日後新增比對處以同一指令重盤.
- **Vue 2 之 keyed diff 以一般物件存 key**:`:key="node.id"` 而 id 為 `'constructor'`、`'toString'`、`'__proto__'`、`'hasOwnProperty'`、`'valueOf'` 時,`createKeyToOldIdx` 之表撞到內建屬性,掛載與整批更換清單時報假的 `Duplicate keys`(Vue 自述可能導致更新錯誤;修前紅只證得告警 5 則,未證更新失敗——寫成果時不要把告警之自述寫成已發生之崩潰).key 加前綴(`'n-' + node.id`、`'c-' + conn.id`)即可;此缺陷早於本輪,因 F6 之「內建屬性名 id」測試才現形.
- **jest 之 `toEqual` 比較 Map 子類與 `Map` 會失敗**:`IdMap extends Map` 與字面 `new Map([...])` 之建構子不同,`toEqual` 判不等;斷言改比 `[...m]` 或 `new Map(m)`.
- **`''` 與 `0` 是有效 id**:以真值判「有無端點」(`!conn.from`)會把它們當缺漏;一律以 `isElementId()` 判.`parent: ''` 仍表最上層(契約 §16.2),兩者語意不同,寫斷言時分開.
- **`elementsSelectable` 之守門要列出全部「寫入選取」之處**,不只 click 與 activate:按住節點(`selectNodesOnDrag`,拖曳前)亦會寫入選取,為裁示所列 4 處以外之第 5 處;以 `git grep` 列 `selectedNodes`／`selectedConns` 之寫入處逐一對照(R13.2).
- **「略過無效項」之清單只供讀取與繪製,寫回宿主一律用原陣列**:有效清單(`nodes`／`conns`)若被拿去發 `update:*`、組 `getFlowData`、push 新連線,被略過之項就從宿主之資料消失(外審 R1 S1);同理,產生新 id(`addConn`、群組收合框之合成 id)要避開的是原陣列之全部 id,不只有效者.判準:寫入與「要不要撞號」看原陣列,查找與畫面看有效清單.
- **拖曳中途之狀態要在放開時重判**:框選只在開始時檢查旗標,中途宿主關掉 `elementsSelectable` 仍會套用;建線之起點 id 在拖曳中被宿主改寫,以開始時暫存之值判定會錯(外審 R1).凡「開始時暫存、結束時套用」者,結束時再讀一次當下之旗標與原值(`canonicalEndpoint`).
- **DOM 上找元素不要把 id 拼進 CSS 選擇器**:`[data-id="${id}"]` 遇引號、反斜線即拋 `SyntaxError`;改 `querySelectorAll` 後以 `getAttribute('data-id') === idKey(id)` 比字串.`getAttribute` 回 `''` 是有效 id,以 `null` 判無.
- **確認框期間資料可能已變**:刪除之確認是非同步的,確認後重算時,前後兩次之 `notFound` 要合併(期間被移除者以呼叫端原值列出),連帶清單之 id 也要換成確認後之原值(外審 R1 S4／S5).
- **判變異是否等價,先讀變異工具紀錄之原片段與取代文**(`result.json` 之 `orig`／`mut`),不憑行號自行推想該行是什麼:本輪一度把 `IdSet.clear` 之變異(刪 `super.clear()`)誤認為刪 `this._orig.clear()`,據以寫了一支對拍腳本「證明等價」;實為可觀察之缺口(clear 後 `size` 不為 0),改補案後即殺.對拍腳本以工具紀錄之原片段為錨點(恰出現一次)產生變異碼,並附一個應被抓到之負對照.
- **存活之變異若只在「呼叫端不會給之值」才有差別**(`nodes` 為 `null`、陣列內有 `null`、非陣列),一律補直接呼叫該函式之案(函式層之契約),不記等價;只有輸出在任何輸入下皆相同者(如迴圈多讀一個恆為 `undefined` 之尾端、同層框必為父框而必不遮蓋)才記等價並附對拍.

## 8. 繞線與圖層(2026-12-10,Gitea #323 C 輪,裁示 B)

- **「穿過」只算內部,貼邊不算**:`polylineCrossesRect` 以開區間判定,路徑沿障礙之邊走不算穿過;測試要讓預設路徑「確實穿過」時,端點須擺到使線段進入矩形內部(不是剛好壓在上下緣).拖曳凍結之案(`unit-scene-routing` W7)首版放開位置使線段貼邊而照預設路徑,誤以為凍結失效.
- **出入段端點落在不可通行區時該障礙不計**(契約 §17.2):障礙外擴 `defOffset / 2` 後若含任一端出入段之端點,即無從避開而略過.寫「應繞開 X」之案時,兩端節點與 X 之間距須大於外擴量加出入段長(預設 12 + 24),否則測到的是「略過」而非「繞開」.
- **computed 內不得寫入實例狀態**(eslint `vue/no-side-effects-in-computed-properties`):拖曳中凍結繞線需要「上一次放開後之結果」,以模組層 `WeakMap`(以元件實例為鍵)存放,computed 只讀寫該表、不改 `this` 之欄位;實例銷毀後由 GC 回收,不必手動清.
- **「拖曳中要不要即時重算」先量再定**:以純函式 `routeScene` 在 25～1600 節點、改道 0／一成／全數三種連線組合下暖機後連量 7 次取中位數;判準(一幀之四分之一 4 ms)與數字寫入契約 §17.7.1600 節點一成改道 29.71 ms、400 節點即逾 4 ms ⇒ 拖曳中一律不重算(外審修正與變異補案後之最終碼重測 19.22 ms,裁定不變;改碼後判準之數字要重測再寫,不沿用首測).不量就寫「為效能不即時重算」會被追問依據.
- **`git grep` 看不到未入版控之新檔**:本輪新增之 `avoidRouting.mjs`、`sceneRouting.mjs` 尚未提交時,帳本之盤點指令(`git grep`)查不到它們,命中數偏少;未提交期間改用 Grep 工具(ripgrep)核對,帳本仍寫 `git grep`(提交後即一致),並於報告註明.更好之作法:`git grep --untracked`(仍依 `.gitignore` 排除;同輪實測不加時 0 筆、加後 1 筆).
- **全跑 e2e 進行中不要改測試檔**:runner 為單一 node 行程、開跑時即載入整個測試檔,中途之修改不生效;改了就要重跑受影響之案(或整輪),報告寫明哪一次之結果對應哪一版.
- **標準圖移入 `test/pics` 時同步改 spec〈標準圖對照〉**:B 輪 E2E-068～073 之圖已入庫,spec 表仍寫「待審」、合計仍為 85 張,至 C 輪才更正.移圖、改 `PENDING_REVIEW`、改 spec 表與合計、改帳本 §7.2 基準,四處同一次改.
- **視覺上與他圖相同之狀態不另拍**:E2E-076(各層 z-index 之數值)之畫面與 E2E-075 相同,只做語意斷言、與 075 共用一張圖(合法缺口①),免得審圖者看兩張一樣的圖.
- **證明「連線畫在框之上」用 `elementsFromPoint` 之次序**:在連線路徑上取落在框內、子節點外之點,斷言命中清單中連線之 `g` 在框元素之前(`under`),比只讀 z-index 數值更接近使用者看到的結果(E2E-075 之 `edgeHitInFrame`).
- **外審後之補正(2026-12-10)**:①格網搜尋之狀態只分「水平/垂直」時,同軸反向之起訖會原地折返,去共線點後首尾方向與方位相反——狀態須分四向並禁轉向相反;②「無從避開」須同時看出入段端點與出入段本身(出入段穿過之窄障礙仍會被列為可避開而白白改道),判定寫成一個函式(`unavoidableObstacle`)供場景之改道判定與搜尋共用,兩處才不會分歧;③框身與頁籤之外接矩形含空白,相交與穿越都要逐矩形判定;④上移只看畫在畫面上之框(被收合之群組藏起之框仍在子流程之場景內);⑤規格寫「X 時回 null」而實作因前段過濾使 X 不可能發生者,判斷是死碼且與規格矛盾——改規格並移除該判斷,不留防禦式之不可達分支(變異檢查只會多出等價項).
- **要有鑑別力之格局用隨機搜尋找**:「懲罰值 30」「抵達方向之懲罰」這類常數,手寫格局多半改了也不變結果.以 `opt.bend: 300`(或於暫存複本植入變異)與原碼在小格網隨機格局上比對,取結果不同且最簡者入案;斷言寫成本之組成(全長與轉折數)而非逐點路徑——同成本之路徑有多條時逐點斷言即釘住平手之取捨.
- **變異檢查就地改寫 `src`**:執行期間讀 `src` 會讀到變異後之碼,勿據以判斷缺陷;讀原碼取輸出夾之 `orig/`.`.vue` 不在其範圍,`.vue` 之接線以手植變異驗(植入時注意該檔為 CRLF,錨點之換行須一致).先紅後綠之對照可複製 `babel.config.js`、`jest.config.js`、`src`(修前版)與測試檔至 `tmp/` 下之樹,模組解析會往上找到本庫之 `node_modules`.
- **只差查找量(輸出相同)之存活變異,以宿主傳入物件之存取子計讀取次數補案,不以計時**(2026-12-10):場景沿用宿主傳入之外框矩形之參照,給該矩形 `x/y/w/h` 之存取子計數,斷言「遠處之外框之讀取次數不隨連線數增加」——格索引失效(全部視為大項)與逐項篩選放寬兩種變異皆確定地轉紅;頁籤使索引所用之外接矩形成為另一物件,讀取才只來自對候選之判定.計時只用於數量級之差(逐格走訪約 10⁷ 格、數秒對 0 ms).
- **差分陣列之前綴和於索引 0 要有案**:障礙之不可通行區覆蓋搜尋範圍之角落或上緣時,其起點夾到格網索引 0;只有「障礙在範圍內部」之案時,索引 0 之加減寫錯(差分起點或前綴和之首項)不會被抓到.同理,外擴障礙之右下角格點(邊上不算內部)與「出入段端點重合於範圍角落」各要一案.

## 9. 框頭在同層連線之上與 `nodesSubflowFrameCoversConns`(2026-12-10,Gitea #325、#326)

- **C 輪之修正漏看「框之節點自成疊層環境」**(#325 之成因):上移把穿過框之連線改畫在框身之上(z = k × 10000 + 2),只想到「框身不得遮住連線」;但框頭與四角鈕是框之節點根(帶 transform 與 z-index = 框身之 z)之子元素,子元素之 z-index 只在該疊層環境內比較,無論設多高都越不過同層之連線容器——同層之連線就蓋住了框頭與收合鈕,收合鈕點不到.教訓:把某類元素移到「另一元素之上」時,先列出被越過之元素之全部可點子元素(框頭、各角之鈕、把手),逐一以 `elementsFromPoint` 驗其中心仍命中自己;只驗「連線在框身上可點」(C 輪之 E2E-075)看不到這類回歸.
- **不能以 z-index 解者改以裁切**:框身與框頭拆成兩個元素會動到節點根之 DOM、hover 與事件(R11.3),代價大;改為在連線容器上以 `clip-path` 挖洞,框頭與鈕之 DOM 與疊序一概不動.SVG 之 `clip-rule: evenodd` 下互相重疊之洞會相抵(重疊處又被畫出),故洞須分組使同組互不重疊,各組各一個 `<clipPath>`,以 `<clipPath clip-path="url(#下一個)">` 串接取交集;同一 `<clipPath>` 內之多個子形狀是聯集,可用來放「保留矩形」(較深之框蓋住之處).
- **大矩形不能無限放大**:裁切以「大矩形減洞」表示,大矩形取 ±10⁷ 時 Chromium(headless shell)之繪製失準(洞內照畫),命中測試仍正確;取 ±10⁶ 正常.故以場景之範圍之兩倍、下限 10⁶ 計;範圍要含上移之連線之端點(可在較低層之任何節點),只取框與框內連線會漏掉遠處之端點.
- **洞之位置以鈕之樣式常數為單一來源**:行內樣式能取常數者改由 `CORNER_BUTTON`、`SUBFLOW_LAYOUT` 取值(展開鈕之錨點外凸、框之圓角),洞之幾何以同一組常數計算;只能寫字面值之 `<style>`(齒輪錨點之 −8px、齒輪 20px＋框線 1px)由測試讀原始碼核對與常數同值;測試另以數字寫出預期(不沿用實作之算式).鈕是否顯示與所在角由 NodeWrapper 回報(只有框回報),不在 WFlowVue 另行推算——推算會與 `v-if` 之條件分歧.
- **「關掉新行為」之選項只經純函式之輸入**:#326 之 `true` 只對 `routeScene` 加傳 `obstacleRects` 與 `lift: false`,`false` 時一個輸入都不加,1.1.77 之結果因此逐項相同(S9 以「未給」對照斷言).測試寫「展開前後之路徑字串逐字相同」比寫「不穿過某矩形」更能釘住「障礙即收合時之矩形」.
- **外審抓到之五類幾何與資料結構之疏漏**(同輪外審後改):①**框線之像素對齊**:鈕之框線 1.5px 被瀏覽器對齊為 1px,圓心在斜向偏移約 0.71px,洞半徑只取「鈕之半寬」會在斜角露出一線連線;洞半徑另加 `ceil(框線小數部分 × √2)` 之餘量.幾何常數與實際繪製之差,以 `elementsFromPoint` 量鈕之外凸點(斜 45° 之圓周上)才看得到,量中心看不到.②**保留矩形要帶圓角,且只取與洞相交者**:較深之框之直角保留矩形在圓角外把連線補回來;不相交之保留矩形雖無害,卻使每層之 `<clipPath>` 隨框數成長.③**曲線之外凸**:貝茲之控制點可外凸至端點以外,裁切範圍只含端點時遠處之曲線被裁掉;範圍另加 `曲率 × 最遠端點距離`(下限 25).④**以 id 為響應式物件之鍵**:Vue 2 之 `observe` 對 `_isVue`、`__ob__` 有特殊處置,`__proto__` 會改原型;`constructor`、`toString` 等 `Object.prototype` 之成員名於該鍵未寫入時讀得繼承之成員(真值),未渲染之框被當成已回報而憑空開洞;以 `'f:' + id` 為鍵,並以這些 id 加一個普通 id 之迴圈測試(鍵以實作之函式求,使去前綴之變異只在相撞之 id 轉紅、普通 id 為對照).兩位外審各抓到其一(一位抓 Vue 內部欄位、一位抓原型成員),同一根因之不同失敗路徑要各自有案.⑥**縮放平移**:裁切與連線同在連線容器之座標系,隨視口一起變換;e2e 原只在預設視口驗,另以 `setViewport` 取景放大並平移後再驗命中.⑤**子流程之層號依展開順序**:先展開者為 1、後展開者為 2,與巢狀深度無關;測試取「該框所在之層」之 svg,不寫死層 1.
- **幾何輔助函數之單元資料之鑑別力**(同輪 mutcheck:抽 160 存活 30,全在 `subflowScene.mjs`):①取極值者(`frameClipExtent` 取框四邊、節點矩形四邊、轉折點兩種寫法之絕對值最大者)原案之最大值總落在同一兩個座標,刪掉其餘任一 `take` 皆不紅——每個候選各給一案使其為唯一最大者;②矩形相交(`boxesOverlap`)為開區間,原無相切之案,`<`→`<=` 與圓之外接盒 2r→3r 皆存活——四邊各一相切案(保留數 0)配重疊 0.5 之正對照;③`frameClipLayers` 之輸入邊界(圖層數 0/NaN、最高層無洞時之長度、無效之 frames/controlsOf/bound、列舉順序)原只經元件之正常路徑呼叫,全無案.補案後重跑存活只剩 6 條等價(退回值被 `max` 吸收、`>`→`>=` 之同值賦值、多跑之一層為空陣列).`.vue` 不在 mutcheck 之變異範圍,元件之撤回路徑(`beforeDestroy`)另以鏡像根改該行驗紅.

## 10. opt 之讀取與數值輸入之檢測(2026-12-13;契約 §18、規則帳本 R6.1 ~ R6.3)

- **站點全集用 Grep 取、逐鍵歸類,不憑印象**:先把全部讀取站點(`OPT_SPEC` 之 `defined` / `truthy` / `nullable` 與 `defNode*` / `defConn*` 之 `o.x || d.x`)列成表,每鍵標「原 kind → 新 kind、理由、是否 K3 例外」;本套件 189 鍵 + 32 個選單鍵全為一般鍵.歸類時最易漏的是**同一鍵在別處另有一份讀法**(`NodeFace.vue` 之 `:stroke-width="node.edgeWidth !== undefined ? … : …"` 為模板內運算式,`Number\(|isFinite` 之 Grep 搜不到;改完 `nodeEdgeWidth` 後才以 Grep `edgeWidth` 全庫逐處核對而發現,補 `NodeFace.strokeWidth` 與一案).同一鍵(含資料欄位)改單一解讀後,**以鍵名 Grep 全庫(含 `.vue` 模板)逐處核對**,不只搜運算子.
- **`defined` 與 `truthy` 之陷阱方向相反**:`defined`(非 `undefined` 即採用)使 `0`、`''`、`'abc'`、`false` 照單全收(`nodesDraggable: 0` 關拖曳、`zoom: 'abc'`);`truthy`(真值即採用)使 `0` 被吞成預設(`zoomMin: 0` 失效)、而真值之任何垃圾照收(`width: -1`、`center: 'abc'`).改為依型別與值域後,值域要逐鍵寫(`zoomMin` ≥ 0〔0 合法〕、`zoomMax` / `zoom` > 0、間距 / 框線寬 ≥ 0),不套同一個「正數」.
- **兩次對拍都先以三種變異驗工具**(多寫一檔、少寫一檔、改一個數字):①有效輸入之 `resolveOpt` 新舊輸出(外審修正後之最終碼重跑為 605 例;原 599)——只有 `defConnCreatingEdgeDasharray: ''` 不同(原 `'5 5'`、現 `''` = 實線,是預期之行為改變,寫入〈Breaking changes〉);②逐鍵 × 18 種代表輸入之探測(3402 列,867 列改變)——列以「站點｜輸入｜第幾次出現」為鍵,不以列序比對(同站點之多個讀法曾使列錯位).README〈Breaking changes〉之「改前」值一律取自**修前複本實跑**之探測輸出,不憑讀碼推測(曾把「`panLimits` 任何真值」寫成「非 null」、箭頭大小之舊值 4 / 16 寫成 0 / 1 / 16,對探測表後才更正).
- **修前紅之基準**:修前複本(`./tmp` 下 `git archive` 展開,另給 jest 設定與 `--rootDir`)上跑本輪全部新舊測試,153 案中 56 案紅、97 案行為不變(綠於修前與修後,守有效輸入);另新增 NodeFace 一案(修前紅),合計 154 案、57 紅.「行為不變」案不是缺陷,它們證明有效輸入沒被改壞;只有紅案證明檢測確實加上.
- **`opt.debug` 警告每行程每鍵一次**(`getOptReader` 之去重):測試須 `getOptReader.resetWarned()` 後再斷言,否則前一案已警告過者不再出現而假紅.`collectOptIssues` 之告知(每實例每則一次)與其並存,不互相取代.
- **轉折點與表單輸入之處置不同**:表單數字欄無效即**忽略**(欄位維持原值、不發事件,避免使用者打字中途清掉欄位);轉折點座標無效則**整批無效**(`parseWaypoints` 回 `null`,連線改自動路由;原「其餘點照用」會悄悄少畫或位移);兩者各有契約條文與測試,不要為統一而互相靠攏.
- **`panToNode` 之 `duration`**:`Infinity` 與 `2147483648` 以上原使動畫停在起點且幀佇列永不結束(`setTimeout` 之上限);改為 0 ~ 2147483647 之有效數字,其餘取 400.連帶 `duration: null` 由「即刻移動」變為動畫(要即刻者給 `0`),已列〈Breaking changes〉.
- **內部嚴格判定不是漏改**:`typeof x === 'number' && isFinite(x)` 用於 DOM 量測、識別字、幾何中間值時為型別防線(字串不是量測值;id `'0x10'` 是合法識別字),保留並逐站寫理由(R6.3);使用端可傳入之數值才依 R6.2.判準:「輸入是否可能來自使用端、其無效時應取預設還是略過」.
- **審計表之站點逐站以 `file:line` 核對,不憑「已做完」之印象**:本輪 `settingsTexts.resolveSettingsTexts` 之手寫 `isText`(≡ `typeof v === 'string' && v !== ''`)在審計表上明列「改 `isestr`」,仍於首輪漏改,e2e 跑完後才核出,致整輪 e2e 作廢重跑.收尾前把審計表逐列 Grep 其 `file:line` 目前是否已是目標寫法,再開 e2e.行為相同之改寫(如此站)無法「修前紅」,以結構性說明(語意等價、舊碼已刪)代替.
- **mutcheck 之兩個限制**:①測試選集含 `e2e-` 檔即拒跑(離開碼 5),須以 `--test-files` 明列 `unit-*` 檔並併給 `--test-cmd`(本套件之測試以 jest 跑,`--test-cmd "jest <檔名片段…> --silent"`);②只變異 `.mjs/.js/.cjs`,`.vue` 內之碼(`Controls.vue`、`NodeFace.vue`、`ConnSettingsForm.vue`、`WFlowVue.vue` 等)須另以 `--custom` 規格列成對變異(錨點須恰出現一次).兩者合起來才涵蓋本輪之改動面.
- **施工守則**:基準 e2e 或 mutcheck 進行中不得改 `src` / `test`(曾於基準 e2e 進行中改 src,汙染基準而作廢重跑);文件(README、spec、sgud)可改.公開檔不寫本機路徑、使用端專案名、私有 issue 或排程編號.
- **外審核出之四類漏網,皆是「同一個值兩種解讀」**(各一案;以鍵名或資料欄位 Grep 全庫才找得到):①**資料鍵也要走自有屬性讀取器**——純量鍵都經 `getOptReader`,但 `opt.nodes` / `opt.conns` / `opt.groups` 仍直接 `this.opt.x`(類別實例或帶繼承之 opt 下兩類鍵讀法不一致),改 `readDataKey(opt, key)`(`getOptReader(...).read(key)`,值原樣、參照不變);②**渲染層與場景層各算一次同一鍵**——`zIndex` 在場景(`ownZNumber`)與 `NodeWrapper` 之 CSS 各自解讀,垃圾輸入下兩者分歧;抽 `hostNodeZ(n)` 單一函式、兩處共用;③**同一資料在兩條路徑各自檢**——`parseWaypoints` 收十進位數字字串,而子流程內 `shiftPoints` 只認 `typeof number`;改 `isenum` 與 `Number()`;④**`''` 是否為合法值要逐鍵問**——箭頭型別 / 色鍵以 `''` 表示「不畫箭頭 / 依線色」,歸 `strAny`,不可歸 `str`(非空字串)而被告知為無效.歸 kind 時對每個字串鍵問「`''` 有沒有意義」.
- **以字面表釘住規格,不以規格衍生測試**:`unit-opt-spec-table` 之 T1 ~ T3 把逐鍵預設、數值下界(含 / 不含)、enum 合格值全集寫成字面表,不由 `OPT_SPEC` 迴圈衍生——衍生之測試對「規格表被改」永遠同步而無鑑別力(mutcheck 首輪存活之 `def: true`→刪、`min 0→-1`、`gt` 等皆因此漏).改 `OPT_SPEC` / `DEF_*_SPEC` 之鍵時同步改該表之字面列.
- **mutcheck 結案之處置形狀**:存活者逐一「補案」或「等價」(等價須附可重跑之證據,本輪以 `--custom` 之 `expect: survived` 變異於相同測試集重跑得存活,並說明語意:如 `n >= max` 時回 `max` 即 `n` 本身、`node || false` 之 `false.edgeWidth` 為 `undefined`、`toExtent` 之守門被後續 `toPoint` 回 `null` 涵蓋);**死資料(KINDS 之 `padding` / `borderRadius` 未被呼叫之 `desc`)是刪除而非補案**,重跑時 id 對不上記為 `gone`;逾時者(同步無窮迴圈)以「偵測(懸置)」記到走到該行之既有案,並以 `--custom` 之 `expect: timeout` 證明現行測試確能偵測.本專案為 jest,`--custom` 之個別 `tests` 欄會被組成 mocha 指令而報錯(離開碼 1),須把規格依測試集拆成多份、各自給 `--test-cmd`.
- **外審免費額度中途用盡**:`oc:` 之免費條目遇額度用盡會中斷無結果,遞補鏈自動改下一條(此次改走 `ocgo:` 之同一模型,完成);以任務書指定之審查者取代前,先看 `result.json` 之 `stdout` 而非讀整份 `stdout.log`(事件 JSON 單行可達數 MB,貼入 context 會爆).

## 11. 子流程框容得下框內之群組(2026-12-22,Gitea #388)

- **「任一收合組合之聯集」不等於「全展開時之範圍」**:收合框寬 `groupsBoxWidth` 可比成員寬、頁籤文字可比外框寬;另在 `groupsTitlePosition` 為 `center` / `right` 時,子群組收合使外層外框之左右緣移動,外層頁籤(置中於外框)反而伸得比全展開更遠.故左右須逐群組以「各可能之(左緣, 右緣)組合」之帕雷托前緣遞推,上下可分開取極值.判準以固定種子之隨機圖窮舉收合組合驗(每一組合畫出之矩形皆在框內),不以實作之算式推預期.
- **框頭被蓋之 e2e 要取樣框頭下緣列**:單層群組之頁籤只蓋到框頭下緣,只在標題文字中列做 `elementsFromPoint` 對修前版仍綠;改取標題列與框頭下緣上 3px 兩列(各 19 點)才紅.
- **「點頁籤前後框不動」對修前版恆綠**(修前框本來不依收合狀態改變):該類案須另斷言畫出之外框、頁籤、收合框皆在框內且在框頭之下,才能在修前版轉紅.
- **範圍之注入以「框內之層有群組」為條件**:`levelExtentOf` 只在 `groupModel` 有 `level !== null` 之群組時傳入,最上層群組與無群組之圖走原路徑(以 `git show HEAD:` 之原始碼逐值對拍證之).
- **`eslint --fix` 於 CRLF 之工作樹檔**:修正區段會寫入 LF 行,混合換行不會被 eslint 報出;修後以位元組計 CR/LF 並還原.

## 12. 節點與連線之資料欄位、出入段長 0、倍率下限(2026-12-27,執行代號 fl1678;規則帳本 R6.2、R6.3)

- **opt 鍵收斂之後,資料欄位仍各讀各的**:§10 那一輪只收斂 opt 鍵,`node.*`、`conn.*` 之數值散在各檔,直接相加或各寫判定.盤點以欄名(`position`、`width`、`height`、`fontSize`、`edgeWidth`、`curvature`、`marker…Size`、`defOffset`)Grep 全庫,不以判定函數之名搜(漏套者正是沒有呼叫判定函數之站點).
- **整圖對照比逐站斷言有效**:同一張圖給字串座標與數字座標兩個實例,走完 fitView、展開、收合、框選、拖曳、縮放,每一步比整份 HTML 與視口.一案即蓋住範圍、端點、障礙、框選等多個站點;該案走不到之路徑(不經選取之拖曳、缺 `position` 之寫回)另補案.比對前須把每實例不同之識別碼(flowId、`clipPath` 之 id)換成固定字串,否則數字對數字也不同.
- **逐處改回比「修前整份碼」更能看出缺案**:整份改前碼有 211 案轉紅,看似充分;逐處把 60 個改動改回後仍有 5 處全綠(不經選取集合之拖曳起點、縮放之寫回、`panToNode` 之中心、裁切範圍、經轉折點而出入段長 0 之收尾),補案後才轉紅.同檔互相依賴之改動(常數與其使用處、刪掉之 helper 與其呼叫處)須成組改回,單獨改回只得 `ReferenceError`,不算證據.
- **出入段長 0 不是「把 24 換成 0」就好**:去重之容差是 0.5px,0 時最後一個轉折點就是迄點,四捨五入到 0.1 之轉折點會把真正之迄點吃掉,兩端相距在容差內時甚至只剩一點.收尾以 `endAtTarget` 補齊,只在 0 時套用,24 之輸出逐項不變.以四方位 × 四方位 × 相對位置列舉(含 0.3px 之差)才找得到,手寫一兩張圖找不到.
- **倍率之下限要在夾限函式內,不在各入口**:`zoomMin: 0` 是合法值(「宿主不另設下限」),錯在夾限之結果可以是 0.放在 `clampZoom` 後,滾輪、捏合、按鈕、`panToNode` 同時成立;動畫之內插是另一條路(`from + (to - from) * k` 於兩端相差極大時得 0),須另以 `lerpZoom` 處理.
- **建線草稿與正式邊之形狀於 24 時本來就常不同**(草稿無兩端節點,走無節點之形;正式邊走有節點之形):驗「草稿與放開後一致」要先以列舉找出兩者於改前即相同之配置,不能任取一組.此差異與出入段長無關,未動.
- **比較改前改後之 eslint 不能直接 lint 副本夾**:副本內有 `package.json`(含 `eslintConfig`)時以副本為根,解析器找不到而每檔報 1 個解析錯誤,看似「改前錯誤更多」.改以標準輸入給內容、`--stdin-filename` 給現檔路徑.

### 12.1 外審後之收尾(2026-12-27,執行代號 fl1678b;規則帳本 R2.2、R6.2)

- **元件換層後是否沿用取決於圖層,不是深度**:每個展開框各有自己的圖層.按住期間宿主把節點移到另一框,多數情形該元件被銷毀、手勢自動取消;移到恰好使用同一圖層之位置(框與最上層對調、兩框次序對調)時元件沿用、手勢續行,放開即把原來之層之座標寫進新層.只試一種換法會得到「已正確取消」之結論,須列舉換法.
- **同一缺陷先找全部持有者再修**:裁定只列節點之拖曳與縮放,轉折點拖曳有同一成因(座標以連線之層原點換算).以「放開時把螢幕座標換算後寫回」為樣式查三種手勢才找到.
- **改前紅要確認是缺陷造成,不是前提不成立**:「按住期間節點之實際尺寸改變」一案改前即紅,原因是該案只改節點之 `name`,而節點元件不因此重繪,量不到新尺寸;改後仍紅才發現.紅案逐一看失敗訊息,訊息在前提斷言上者不算重現.
- **真瀏覽器與 jsdom 之版面不同,會使探測走不到目標路徑**:寬高 `'50%'` 於視口層(無寬度)解析為 0,四角把手與連接點疊在一起,按到的是連接點.探測每一步先斷言「現在進行的是哪一種手勢」,不只斷言結果不變——手勢沒開始時結果當然不變.
- **以外來值查表,`hasOwnProperty` 不夠**:`['step']` 作鍵時轉為 `'step'` 而命中,同一值在別處以 `===` 比對則不命中,於是繪製與避障各走一種邊型;`{ toString: null }` 於轉鍵時拋錯.先正規化為合法之字串(`edgeTypeOf`)再查.
- **極小之倍率與極大之座標都會使「逐步前進」停住**:`5e-324 * 1.2` 仍為 `5e-324`;格號達 2^53 後加 1 不變,逐格迴圈不結束而耗盡記憶體.以座標算迴圈之界者先驗 `Number.isSafeInteger`;重現程式一律以記憶體上限之包裝執行.
- **標準圖偶發不符,由失敗截圖反推成因比重跑有效**:全套中 E2E-049(觸控捏合)差 234 像素,單獨重跑兩次皆過.先後猜「浮點末位」「整步被合併」,都被實測否定.有效之作法是掃描 `viewport.x`,找出與失敗截圖最接近之值(-320.66),再以離線模擬列舉事件次序,對到「第 4 步兩指先後對調」(-320.6586);照此次序重現,與失敗截圖 0 像素差.低機率者以重跑 12 次證明「已修好」沒有意義,須證明成因被構造排除.
- **捏合是逐指累乘,終值依事件之先後與步數而異**:兩指分開到達,中點隨之來回,平移量比理論值偏 0.8px(12 步)至 12px(1 步).測試須固定事件次序;元件改以手勢開始時之兩指位置計算即可消除,但會改變標準圖,未動(列於 `state.md` 已知缺口).
