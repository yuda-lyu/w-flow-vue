# 規則帳本:測試對應與執行

本檔為 `rulebook.md` 之分冊(2026-12-26 起,只搬移),總說明與〈分冊索引〉見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依〈分冊索引〉找到所在之檔.

## 7. 測試對應與執行

### 7.1 單元測試(jest + jsdom)

- 指令:`npm test`(= `jest`);單檔 `npx jest test/<檔名>`.
- 基準(2026-12-27,fl1678b,手勢之提交與外審後之收尾):80 suites / 4732 tests 全綠(新增 `unit-gesture-commit`〔C1～C4〕76 案,其餘 68 案於 `unit-data-fields`〔D9 等〕、`unit-data-fields-component`、`unit-popup-policy`、`unit-node-drag-gesture`).變異檢查(改動行全數 208 項):首跑殺 174、存活 29、逾時 5;補案、選入既有案與放寬時限後 25 項轉被殺,等價 7(附對拍與負對照),懸置 2(`rectIndex` 之上限失效而進入極大之逐格迴圈).
- 前一基準(2026-12-27,fl1678,資料欄位之單一讀法):79 suites / 4588 tests 全綠(新增 `unit-data-fields`〔D1～D8〕、`unit-data-fields-component`〔F1～F7〕共 386 案;於改前碼 225 案紅).變異檢查(改動之 src 檔,抽樣 200/495):首跑殺 182、存活 18;補案與選入既有案後重跑 17/17 殺,餘 M039 等價(附對拍與負對照).
- 前一基準(2026-12-10,Gitea #323 C 輪,繞線與圖層、裁示 B;含外審修正與變異檢查補案):72 suites / 3748 tests 全綠(新增 `unit-avoid-routing` 37 案〔V1～V9〕、`unit-scene-routing` 41 案〔S1～S8、W1～W8,含 W7 拖曳凍結〕、`unit-conn-gear-lock` 12 案〔K1～K6〕;`unit-marker-straight` 增 `connStraightLens` 1 案).變異檢查(改動之 8 個 src 模組,抽樣 120/1547):首跑殺 98、存活 21、逾時 1;補案 18 項重跑 18/18 殺;等價 3(M081、M082 `rect.mjs` 之 `clip` 相等時賦同值,M119 `sceneRouting.mjs` 之 `own` 重複複製,皆附原碼對變異碼之對拍與負對照);逾時 1(M015 `lowerBound` 之同步無窮迴圈而懸置).
- 前一基準(2026-12-10,Gitea #323 B2 輪,裁示 F6 / F16 與外審 R1):69 suites / 3657 tests 全綠(新增 `unit-element-id` 41 案:E1～E9、S1、R1 與變異補案一案;既有 9 檔依 F6 改寫釘住嚴格相等之案,見 R13.1;變異補案另 3 案:`unit-connect-policy` nodes 為 null、`unit-group-model` 節點清單之非物件項、`unit-subflow-tree` 成環時 parentOf 之鍵).變異檢查(改動之 8 個 src 模組,抽樣 80/517):殺 77、等價 2(M040、M076,附隨機對拍與負對照)、逾時 1(M073,同步無窮迴圈).
- 前一基準(2026-12-09,Gitea #323 群組 B 輪):68 suites / 3603 tests 全綠(新增 `unit-group-model`、`unit-group-scene`、`unit-group-component`、`unit-subflow-keeps-features`;`unit-settings-texts` X1 加群組 3 句;`nodeInternals` 改 `Map` 後改寫 `unit-WFlowVue-features`、`unit-delete-api`、`unit-subflow-component` 之讀法;`unit-subflow-scene` 加 `growRect`).變異檢查(`src/js` 之 11 檔,抽 110／1171):殺 96、存活 14;補案 9 項重跑全殺(2026-12-10 再補 4 項:`unit-group-model` M8〔頁籤之文字與字級,函式層〕與 `unit-group-scene` GS5 之圖層查不到取 0;基準改為 68 suites / 3610 tests),其餘 5 項為等價(隨機對拍為證),逐項見該輪之修正報告.
- 前一基準(2026-12-09,Gitea #323 子流程 A 輪):64 suites / 3124 tests 全綠(新增 `unit-subflow-tree`、`unit-subflow-scene`、`unit-subflow-component`、`unit-subflow-delete`、`unit-subflow-default-path`;`deletable` 移除後改寫 `unit-graph-mutation`、`unit-delete-api`、`unit-delete-confirm`、`unit-WFlowVue`、`unit-settings-texts` 之相關案;變異檢查之補案 29 案:`unit-popup-policy` Q7〈齒輪之指定角〉、`unit-subflow-component` C13〈四角鍵值域內不告知〉、`unit-subflow-scene`〈框色之預設〉〈框內 style 之 z〉).變異檢查(本輪改動之 10 個 `.mjs`,抽 120／1078):殺 97、存活 23;補案 13 項重跑全殺,其餘 10 項為等價(含 4 項不可達之預設),逐項推導見該輪之修正報告.
- 前一基準(2026-12-04,Gitea #297):59 suites / 2894 tests 全綠(`unit-node-outer-corner` 增外框寬之各情形).
- 前一基準(2026-12-04,Gitea #280／#281):59 suites / 2889 tests 全綠(新增 `unit-marker-straight`、`unit-node-outer-corner`).
- 前一基準(2026-12-04,Gitea #278):57 suites / 2821 tests 全綠(新增 `unit-node-border-radius`、`unit-node-slots`、`unit-info-popup-enabled`、`unit-fitview-opt`).
- 前一基準(2026-11-25,e2e 取得集中、測試不連 CDN 後,排程第 632 項):53 suites / 2675 tests 全綠(新增 `unit-e2eCdn`、`api-e2eCdn`;`unit-e2eLaunch` 增 EL-6 與路由斷言;發布包解開之目錄同為 53 / 2675).
- 前一基準(2026-11-13,e2e 啟動經 w-playwright 後):51 suites / 2644 tests 全綠(新增 `unit-e2eLaunch`、`api-e2eLaunch` 共 14 案;其間 2026-11-05 為 49 / 2630).
- 前一基準(2026-10-06,連線 popupDirection 補齊後):48 suites / 2615 tests 全綠(設定彈窗文字扁平鍵 + 節點 popupDirection 時為 48 / 2604;更早為 47 / 2544).
- 樣式檔由 `jest.config.js` 之 `moduleNameMapper` 換成 `test/styleMock.cjs`.
- jsdom 20 無 `PointerEvent`:以 `MouseEvent` 補 `pointerType` / `pointerId` 模擬(見 `unit-pointer-gesture` 之 `ptr()`);監聽比對依事件型別字串,故等價.
- 規格對應:各單元測試檔頭列其對應之契約節(`spec/流程_互動契約.md` §x)與項目代號.

### 7.2 e2e 落地映射(對應全域技能 role-coder-for-test-e2e §3 契約)

#### 服務與 port

| 項目 | 值 |
|---|---|
| 後端 | 無(純前端套件) |
| 前端 | webpack dev server(`vue-cli-service serve --host 127.0.0.1 --port <實際埠>`),**由 e2e 自行起停**(2026-11-05 起,不再依賴手動 `npm run serve`);基準埠 `8650`,被占用時整組換埠(8750…),見 R-E2E-PORT-01(§7.4) |
| 瀏覽器 | 無頭 Chromium(headless shell,版本隨 `w-playwright` 所釘之 `playwright-core`),**一律經自有套件 `w-playwright`**(devDependencies;唯一啟動點 `test/tools/e2eLaunch.mjs`),本套件不直接依賴 `playwright`／`playwright-core`;規則 R-WPW-LAUNCH-01(§7.5);受管瀏覽器由 `ensureE2eBrowser()` 於開跑最前集中取得、啟動不安裝(R-WPW-INSTALL-01,§7.6);頁面不連 CDN(R-CDN-01,§7.7) |
| e2e 執行 | 全跑 `node test/e2e-flow.test.mjs`(單檔自帶 runner,非 mocha);單案 `--names E2E-NNN[,…]` |
| 標準圖 | `node test/e2e-flow.test.mjs --baseline --names E2E-NNN[,…]`(案例層閘門,截圖前即篩);`E2E_BASELINE_OUT_DIR=<目錄>` 導到隔離目錄(等價驗證用,不動 `test/pics`).**待審圖**(2026-12-09 起;子流程 E2E-060~067 已於同日、群組 E2E-068~073 已於 2026-12-10 經業主認可移入 `test/pics` 並納入比對;繞線與圖層 E2E-074~077 之 4 張亦於 2026-12-10 經主控審圖認可移入〔原載「為待審,`PENDING_REVIEW = /^flow-E2E-07[4-7]-/`」→ 改〕;fv1052〔Gitea #325、#326〕之 E2E-078、079 新圖與 E2E-074 展開後、075 之更新圖同日經主控審圖認可,以現行 src 重產〔pixelmatch 0〕後入庫;其後無待審圖〔`PENDING_REVIEW = null`〕;2026-12-22 fv1462〔Gitea #388〕之 E2E-072 更新圖〔版面改變〕與 E2E-080、081 新圖同日經主控審圖認可入庫,`PENDING_REVIEW = null`):檔名合 `test/e2e-flow.test.mjs` 之 `PENDING_REVIEW` 者,比對模式不比對(印 `~ 待審(未比對)`),產製模式只准寫入 `E2E_BASELINE_OUT_DIR`(未設或指向 `test/pics` 即拋錯);認可後才移入 `test/pics` 並自 `PENDING_REVIEW` 移除(2026-12-10 起新圖由主控審定) |
| 共用實作 | `test/e2e-setup.mjs`(`baseUrl`、`captureStable`、`assertBaselineMatch`、`startServers`、`cleanup`、`createE2eServices`、`devServerArgs`);基準埠與埠保留 `test/tools/e2ePorts.mjs` |
| 基準(2026-12-27,fl1678b) | 81 案例 / 580 項斷言全過 / 100 張標準圖(`test/pics/`)全數比對通過,雜湊前後 0 張改變;無待審圖;`testPending` 0.首跑 E2E-049 差 234 像素,成因為測試一次送兩指而先後對調,改為逐指送出後重跑全過 |
| 前一基準(2026-12-27,fl1678) | 81 案例 / 580 項斷言全過 / 100 張標準圖(`test/pics/`)全數比對通過,雜湊前後 0 張改變;無待審圖;`testPending` 0 |
| 前一基準(2026-12-10,Gitea #325、#326 之 4 張入庫後) | 79 案例 / 97 張標準圖(`test/pics/`;新增 E2E-078、079 各 1 張,E2E-074 `-expanded` 與 E2E-075 替換);入庫時以最終碼重產比對認可版:074 `-expanded` 與 078 逐位元相同,075 差 14 像素、079 差 16 像素(最大通道差皆 1,反鋸齒)、pixelmatch 0(測試之設定 threshold 0.1);074 `-collapsed` 重產與 `test/pics` 逐位元相同;比對模式只跑 E2E-074~079 為 59 項全過(pixel 6 張);全跑由發布前之 `npm test` 執行;無待審圖 |
| 前一基準(2026-12-10,Gitea #323 C 輪之 4 張入庫後) | 77 案例 / 530 項斷言(C 輪之 526 項＋入庫之 4 項 pixel 比對)/ 95 張標準圖(`test/pics/`);入庫時以最終碼重產比對:074 兩張與 077 逐位元相同,075 差 14 像素(收合鈕圓邊之反鋸齒,最大通道差 1)、pixelmatch 0;比對模式只跑 E2E-074~077 為 26 項全過;全跑由發布前之 `npm test` 執行;無待審圖 |
| 前一基準(2026-12-10,Gitea #323 C 輪) | 77 案例 / 526 項斷言全過 / 91 張標準圖(`test/pics/`)全數比對通過,雜湊前後 0 張改變(含有階層之 E2E-060~073:繞線與上移未改其畫面);另 4 張待審圖(E2E-074 兩張、075、077;076 與 075 共用,不在 `test/pics`、不比對);`testPending` 0 |
| 前一基準(2026-12-10,Gitea #323 B2 輪) | 73 案例 / 504 項斷言全過 / 91 張標準圖(`test/pics/`;含同日認可入庫之 E2E-068~073 6 張)全數比對通過,雜湊前後 0 張改變;無待審圖;`testPending` 0 |
| 前一基準(2026-12-09,含 E2E-068~073 之全跑) | 73 案例 / 498 項斷言全過 / 85 張標準圖(`test/pics/`;含同日認可入庫之 E2E-060~067 8 張)全數比對通過、0 張改變;另 6 張待審圖(E2E-068~073,不比對、不在 `test/pics`);`testPending` 0(Gitea #323 群組 B 輪) |
| 前一基準(2026-12-09,含 E2E-060~067 之全跑) | 67 案例 / 458 項斷言全過 / 77 張標準圖(`test/pics/`)全數比對通過、0 張改變;另 8 張待審圖(E2E-060~067,不比對、不在 `test/pics`)(Gitea #323 子流程 A 輪) |
| 前一基準(2026-12-04,含 E2E-054~059 之全跑) | 59 案例 / 420 項斷言全過 / 77 張標準圖(`test/pics/`)全數比對通過(Gitea #297 之後,標準圖 0 改變;E2E-054~059 只做語意斷言;#281 時為 416,Gitea #280 預設取直之 54 張已重產,理由見 spec〈標準圖對照〉;#278 時為 57 / 397 / 77) |

#### 契約映射

| 契約 | 本專案實名 / 模式 | 偏離與依據 |
|---|---|---|
| C1 launch wrapper | 單一入口 `test/tools/e2eLaunch.mjs` 之 `launchE2eBrowser()` → `wpw.launchChromium({ autoInstall: false })` 後經 `e2eCdn.routeE2eBrowser` 掛 CDN 本地副本路由(自有套件 `w-playwright`;runner 之 per-case 迴圈;缺 Playwright 指定版本之 headless shell 時由 `ensureE2eBrowser()` 於開跑最前安裝一次,啟動本身不安裝,2026-11-25 排程第 632 項起;原為 `autoInstall: true`);2026-11-13(排程第 442 項)起取代 `w-package-tools-e2e` 之 `launchChromium()` | **缺口**:啟動時未傳確定性渲染旗標(`w-package-tools-e2e` 之 `launchBrowser` 帶六旗標,但改用它會改變像素,故不採;設計 §5.1 同此裁定);現行 pixelmatch 容差下全數穩定,暫不動(動則全量重產) |
| C2 server lifecycle | `createServiceManager`(`e2e-setup.mjs` 之 `createE2eServices`):e2e 自行起停 dev server,埠經 `reserveE2ePorts` 保留(R-E2E-PORT-01);cleanup 兩條觸發來源(直跑主函式結束後顯式 `cleanup()`、`registerCleanupHooks` 之 exit／SIGINT／SIGTERM 備援),只殺自己 spawn 之行程樹 | 2026-11-05 前為「不自動起停」(舊:前置手動 `npm run serve`,最易撞之 8080 又無任何偵測);改為自動起停之依據:規格 `dspec/e2e埠與多套件同跑.md` §4 盤點「唯一依賴外部手動起服務者」。無 `restartBackend`(無後端) |
| C3 換設定重啟 | 不適用(無後端) | |
| C4 DB 重置 | 不適用(無資料庫);每案例 `openPage` 重新載入 demo 並以 setup 重設視口 | |
| C5 進站與語系 | 無登入;元件不內建語系包,標準圖一律以預設英文產製,不分語系 | 宿主設定文字(R4.4)由 E2E-051 以中文文字鍵單案驗證,不另跑全語系 |
| C6 截圖 | `captureStable(page, { clip, parkMouse, initialWaitMs })`;多數以 `getCanvasClip` 只拍圖台;E2E-041 / 042 拍全頁;E2E-051 以 `settingsPopupClip` 只拍 popup;E2E-052 / 053 拍 popup 與元素之聯集框(053 經 `shotInCanvas` 確認在圖台內) | 新案例以圖台或 popup 之 clip 為準:demo 右側 JSON 樹 deep-watch opt,改 opt 後拍全頁會把 demo 細節凍進標準圖(E2E-042 為既有之全頁例) |
| C7 紅框 | 無 | 刻意不套:本套件標準圖不作操作手冊用圖(無下游手冊) |
| C8 遮罩 | 無;動畫邊以 `animations:'disabled'` + 暫停 SVG SMIL 凍結 | 無不可固定之值 |
| C9 比對 | `assertBaselineMatch(buf, path, label)`;pixelmatch `includeAA:false`、`threshold 0.1`、`maxDiffPixels 100`;失敗三聯組落 `./testPending/`(測試程式不自動刪) | 已處理完之事件由 agent 清理(業主 2026-10-06 授權):全跑通過後以 `node test/tools/pendingAudit.mjs` 分類,`obsolete` / `rebaselined` 可清,`same-base` 須看 diff 找出成因才清,找不到成因者保留 |
| C10 輸入 | 色票 RGB 以 `insertText` 一次注入(`fillPanelRgb`) | |
| C11 偵測等待 | `waitForSelector` + 少量固定等待 | **缺口**:無 `waitUntilExist` 共用 helper |
| C12 settle 訊號 | 不適用 | |
| C13 regen 入口 | 同檔 `--baseline [--names]`;產製端與比對端共用同一案例函式與 `captureStable` | |
| C14 端點 | `baseUrl = http://127.0.0.1:${resolveE2ePort(8650)}`(基準埠寫死於 `test/tools/e2ePorts.mjs`,實際埠由保留與位移衍生;未位移時即 `http://127.0.0.1:8650`) | |

#### 專案特有機制

- 每案例全新 browser(`run()` 內 per-case `launchE2eBrowser()`;headless shell 不觸發登入紀錄,故不改同檔共用瀏覽器——設計 §5.2 只要求真 Chrome／完整 Chromium 每檔最多啟動一次,且 e2e 技能 §6 要求 per-case fresh);`openPage(browser, { touch })` 之 `touch` 開 `hasTouch` 情境.
- 觸控手勢一律以 CDP `Input.dispatchTouchEvent` 送出(走真實輸入管線;Playwright 無觸控拖曳 API),helper:`touchDrag` / `touchPinch`.兩指之移動逐指送出,頁面收到一指之 `pointermove` 後才送下一指:一次送兩指時,頁面收到之先後偶有一步對調,平移之終值差 0.16px,節點之文字即偏 1px 而與標準圖不符(E2E-049,2026-12-27).
- 擺放轉折點等 setup 須以 `freeCanvasSpot(page)` 實地掃描空白點,不得寫死座標(寫死會落在節點上,測到的是拖節點).
- e2e 期間不得修改 `src`(dev server 熱更新會使前後案例跑在不同程式碼上);中途改了就整輪重跑.
- 工具列鈕一律經 `clickMenu` 點擊:先 `mouse.move` 到目標鈕再 click——上一顆鈕之 tooltip 開在其正下方、會蓋住下一顆鈕,`ElementHandle.click` 不移滑鼠即做命中檢查會被擋到逾時(E2E-022,2026-10-06).
- 驗「文字被換掉」之斷言不得以文字定位(E2E-051 以 `data-field-key` 與 class 定位,helper `settingsFormTexts`).
- 開在元素上 / 下方之 popup 截圖須整個落在圖台內:重開前以 `centerOnConnLabel(page, id, fy)` 依方向取景(setup,非 act),截圖經 `shotInCanvas` 守門——clip 超出圖台即拋錯,不把 demo 標籤列等頁面元素拍進標準圖(E2E-053;連線表單 6 群約 281px,label 置中時開在上方會超出圖台).
- 設定表單新增群或欄位,會改動「該 popup 開啟中」之所有截圖:盤點 `openEdgeSettings` / `openNodeSettings` 之後、關閉前即 `shot` 者(2026-10-06 連線多一群:E2E-012、037-edge、041 conn ×2、051-conn).
- 升級自有套件(`w-component-vue` / `wsemi` / `w-package-tools-e2e` / `w-playwright`)後須跑一次全套 e2e(2.5.26 升版後未跑,致 E2E-022 之壞未被即時發現).

#### 改動範圍 → e2e 檔

本套件只有一個 e2e 檔 `test/e2e-flow.test.mjs`(自帶 runner,`--names E2E-NNN[,…]` 可只跑部分案例):任何 `src/` 改動一律全跑(案例共用 demo 頁與同一元件,難以安全切分);只改某案之斷言或 `test/tools/e2eHostFlow.mjs` 時,可只跑受影響案例(E2E-054~059),收尾仍須全跑一次.
- 改預設外觀時之標準圖影響:改 `src/` 前以 `E2E_BASELINE_OUT_DIR=<tmp 夾> node test/e2e-flow.test.mjs --baseline` 先拍一套改前圖,改後再拍一套逐張比(同機同環境,避開版控標準圖本身之雜訊底);要證明差異只來自某一項預設,暫把該預設翻回舊值重拍一套,應與改前一致(僅雜訊).

#### 已知缺口

- C1:啟動時未帶確定性渲染旗標(2026-10-06 盤點更正:原載「`chromium.launch` 散在 runner」不成立,runner 已經單一入口;2026-11-13 起啟動經 `w-playwright`,旗標缺口不變).
- C11:無 `waitUntilExist`.
- 共用層位置:`test/e2e-setup.mjs` 在 `test/` 一層而非 `test/tools/`(全域規範 §16.4).

### 7.3 規格與測試之對應

- `spec/流程_互動契約.md`:行為契約,各節之驗收欄指向單元測試代號.
- `spec/流程_圖台互動.md`:E2E-001~079(2026-12-10 fv1052 原載「~077」→ 改;078、079 為框頭在上與框蓋住連線之選項,各一張標準圖,同日主控審圖認可入庫;054~059 只做語意斷言、無標準圖;060~067 為子流程,各一張標準圖,2026-12-09 業主認可後移入 `test/pics/`;068~073 為群組,各一張標準圖,2026-12-10 認可入庫〔原載「各一張待審圖」→ 2026-12-10 改〕;074~077 為繞線與圖層,共 4 張標準圖〔076 與 075 共用〕,2026-12-10 主控審圖認可入庫〔原載「共 4 張待審圖」→ 同日改〕;宿主掛載輔助 `test/tools/e2eHostFlow.mjs`,其 `events` 收任意事件名、`confirmDeleting` 掛記錄用之刪除閘門);〈標準圖對照〉與〈斷言〉兩表為 e2e 之真理源,新增案例四處同步(spec bullet、標準圖表與合計、斷言表、`CASES` 陣列).
- 測試共用之 spec 抄本與配套工具放 `test/tools/`(不帶 `.test.`,jest `testMatch` 只收 `unit-*` / `api-*`):`settingsTextsSpec.mjs` 為互動契約 §12 之文字鍵與預設表;`pendingAudit.mjs` 為 `./testPending` 失敗證據之盤點(判斷哪些事件已處理完可清);`e2ePorts.mjs` 為 e2e 基準埠與埠保留(R-E2E-PORT-01);`e2eLaunch.mjs` 為 e2e 唯一啟動點(R-WPW-LAUNCH-01),`e2eLaunchChild.mjs` 為 `unit-e2eLaunch`／`api-e2eLaunch` 之子行程配套;`e2ePortsChild.mjs`、`e2eServicesChild.mjs`、`e2eFakeDevServer.mjs`、`e2ePortsOccupier.mjs` 為 `unit-e2ePorts` 之真實子行程／假服務／占用者配套;`e2eCdn.mjs` 為頁面不連 CDN 之橋接(R-CDN-01),`cdn.roots.json`／`cdn.manifest.json` 為其清單之根與產物,`e2eCdnChild.mjs` 為 `unit-e2eCdn`／`api-e2eCdn` 之子行程配套,`e2eEnsureChild.mjs` 為 `unit-e2eLaunch` EL-6 驗取得點之子行程配套(R-WPW-INSTALL-01).

### 7.4 R-E2E-PORT-01 e2e 埠、前端服務起停與下殺(排程第 309 項,2026-11-05 fv309)

規格:主控規格〈e2e埠與多套件同跑〉E1～E8、§3、§5;套件 `w-package-tools-e2e` ≥ 1.0.22 README §2.12.

- **規則**:
  1. 基準埠 `8650` **只在** `test/tools/e2ePorts.mjs` 定義,該檔載入時一次 `reserveE2ePorts([FRONTEND_PORT], { avoid: OTHER_TEST_PORTS })`(須早於 `e2e-setup.mjs` 任何 `resolveE2ePort`／`createServiceManager`:ES 先評估被匯入者)。沒有占用 → 即基準埠、`E2E_PORT_OFFSET` 維持未設,埠、行為與標準圖同導入前;被占用(別的套件正在跑、開發者手動起的 dev server、Windows 的 TIME_WAIT 殘留)→ 整組位移(8750…)寫入 `E2E_PORT_OFFSET`,印 `[e2e-port] 基準埠 [8650] → 實際埠 [8750](位移 100)`。本套件只有單一 e2e 檔自帶 runner(無逐檔 runner),故匯入處只有 `e2e-setup.mjs`。
  2. 前端 dev server **由 e2e 自行起停**(`e2e-setup.mjs` 之 `createE2eServices` → 套件 `createServiceManager`;`e2e-flow.test.mjs` 之 `run()` 先 `startServers()`,結束後 `cleanup()`;`registerCleanupHooks` 備援 exit／SIGINT／SIGTERM):`node …/vue-cli-service.js serve --host 127.0.0.1 --port <實際埠>`(不經 npm／shell,隱藏視窗),`baseUrl = http://127.0.0.1:${resolveE2ePort(FRONTEND_PORT)}`.注意 `--port` 只是 vue-cli 之 portfinder 的**起點**(`@vue/cli-service` `serve.js`:`portfinder.basePort = args.port; getPortPromise()`):保留後、綁定前該埠被搶走時,vue-cli 仍會靜默改用 port+1 而 `baseUrl` 不變;故 `startServers()` 於就緒後以 dev server 輸出之 `Local: http://127.0.0.1:<埠>/` 核對實際綁定埠(`checkDevServerTail`),不符即拋錯(EP-7),看不到該行則印警告.
  3. **絕不依埠、依名稱下殺任何行程**。程式中唯一的「殺」是 `createServiceManager.cleanup` 殺**自己 spawn 之行程樹**(另有套件 `reserveE2ePorts` 之 stale-reservation 回收:只殺預約檔記有身分〔PID＋起始時間＋映像〕之殘留)。占用者一律不殺;自動換埠時也不沿用(`source=auto` 且埠於保留後被他人占用 → 拋錯寫明占用者,重跑即重選)。`killForeignOnRestart` 不開、不呼叫 `restart`.
  4. 逃生口:手動設 `E2E_PORT_OFFSET=0` ＝ 不換埠,基準埠上已有回應者即沿用(開發者已起 dev server 時用);被沿用者是否真為本套件之 dev server 由設定者負責,此情形仍絕不下殺.
- **單一擁有者**:`test/tools/e2ePorts.mjs`(基準埠、`OTHER_TEST_PORTS`、保留).
- **盤點**(新檔未追蹤時 `git grep` 加 `--untracked`):
  - 下殺站點:`git grep -nE "killPortListeners|taskkill|Stop-Process|process\.kill|\.kill\(|wmic|netstat" -- test spec toolg src` → 可執行碼 0(2026-11-05 實查:修前全 repo 0〔本套件無後端、無任何殺程序碼〕;修後仍 0;`unit-e2ePorts` EP-S3 守護,該檔自身為自建占用者之收尾而排除).
  - 寫死網址／埠:`git grep -nE "(localhost|127\.0\.0\.1):[0-9]" -- test` → 可執行碼 0(EP-S2);基準埠字面值只在 `e2ePorts.mjs`(EP-S1).
  - 寫死監聽埠:`git grep -nE "\.listen\(|createServer" -- test src` → 命中僅 `test/tools/` 配套(埠為參數)與 `unit-e2ePorts` 內之 net 探測(`listen(0)`／參數);`OTHER_TEST_PORTS` 為空陣列(2026-11-05 實查:本套件 unit-／api- 皆為 jsdom,不監聽;EP-S4 守護,日後新增寫死監聽埠須列入並維持綠).
- **站點全集**:服務啟動 1(`createE2eServices` 之 frontend);埠衍生 2(`baseUrl`、dev server `--port`);測試碼寫死網址／埠 0;下殺 0(只有 `cleanup` 殺自建行程樹).
- **畫面含埠之流程(E7)**:**無**。靜態:`src/` 無任何元件渲染 origin／host／port(`src/App.vue` 之 `location.href` 只供 `?cmp=` 解析,不顯示);動態:代表性 9 張(含全頁 E2E-009／011／041／042)於基準埠與位移埠各產圖,RGBA 逐像素比對,差異量級與同埠重複產圖之執行間雜訊相同(見 state／經驗 2026-11-05).日後新增含埠流程時須比對端覆蓋該處或改只能在基準埠跑(`reserveE2ePorts(…, { baseOnly: true })`),不得略過.
- **測試**:`unit-e2ePorts` 15 案——EP-1～EP-6b(真實子行程＋真實監聽,占用情境動態期望〔占得到就占、EADDRINUSE 視為已占用〕,子行程登錄目錄隔離到 `test/_tmp/e2ePorts/`,與本機埠占用無關)、EP-7／EP-8(dev server 實際綁定埠之核對:判定函數與 `startServers` 經假 dev server 走同一條追蹤路徑)、EP-S1～EP-S5(靜態守護);另有真實占用者驅動之實跑(fv309 報告 §三).單元測試的占用者／子行程之收尾只憑 `ChildProcess` 結束狀態(`isRunning`)下殺,不憑 PID 存在性(PID 可能已被回收).
- **變異測試**(修正處逐一暫時變異→跑 `unit-e2ePorts`→還原並以雜湊回驗):不保留、`baseUrl` 寫死、dev server `--port` 用基準埠／不帶、spawn 不傳實際埠、開 `killForeignOnRestart`、不帶 `reservation`、加依埠下殺站點、埠核對恆為 ok／不核對、新增寫死監聽埠未列 avoid、e2e 寫死網址／不 cleanup／不起服務,共 14 項,全數擊殺(M11「e2e 不再 cleanup」初版因 `cleanup()` 在 `.then`／`.catch` 各有一處、守護只比對有無該字串而存活,補強 EP-S5 為兩條路徑各自比對後擊殺;M6／M7〔開 `killForeignOnRestart`／不帶 `reservation`〕只由靜態守護 EP-S5 擊殺,因套件於未明確帶入時會退回行程內之保留,行為等價,故屬原始碼約束而非行為差異;結果見 fv309 報告 §三.4).
- **已知限制**:①基準埠之 `::` 試綁定失敗代表確有 socket 占著 `::`,會換埠(2026-11-05 實測,原載「TIME_WAIT 造成」不成立);②`E2E_PORT_OFFSET=0` 不驗被沿用者身分;③保留後被搶走時,管理器為判斷有無回應必探測 1 次 `GET /`(套件設計),無法做到對占用者 0 次請求;④8650 與 w-web-sso、w-pubsub、w-serv-broadcast 之基準埠相同(規格 §4 portGroups),本套件已能自動避開,測試閘之互斥表是否納入本套件由主控裁量.

### 7.5 R-WPW-LAUNCH-01 e2e 啟動瀏覽器一律經 w-playwright(排程第 442 項,2026-11-13)

依據:`w-playwright` 規則帳本 R-PW-ONLY、R-PW-WIRING.背景:Windows 上 Chromium 系瀏覽器(真 Chrome 153 起、完整 Chromium、Edge)每啟動一個新根行程即以錯誤密碼替目前使用者登入一次,10 分鐘內 10 次即鎖帳號;`w-playwright` 於每次啟動合併出恰一串 `--disable-features`(Playwright 預設＋`AutofillAiWalletPrivatePasses`＋呼叫端自給者)並統一 Playwright 版本(`playwright-core` 精確 1.64.1).

- **規則**:
  1. 本套件自有碼(`src`、`test`、`toolg`、`spec`、根目錄設定檔)不得以靜態匯入、動態 `import()`、`require` 引用 `playwright`／`playwright-core`;`package.json` 不宣告兩者;Chromium 系瀏覽器只經 `w-playwright`(`import wpw from 'w-playwright'`,不深層匯入其 `src/`).
  2. 唯一啟動點 `test/tools/e2eLaunch.mjs`:`launchE2eBrowser()` → `wpw.launchChromium({ autoInstall: false })`(2026-11-25 起,排程第 632 項,見 R-WPW-INSTALL-01〔§7.6〕;原為 `true`),回傳前由 `e2eCdn.mjs` 註冊之啟動後鉤子(`wpw.onBrowserCreated`)掛 CDN 副本路由(R-CDN-01〔§7.7〕,2026-11-26 起,排程第 651 項;原為啟動出口自行呼叫 `routeE2eBrowser`);`test/e2e-flow.test.mjs` 經之,主檔不含任何 `.launch*(` 呼叫.不傳 `headless`／`channel`／`executablePath`(＝headless shell,與修前同種瀏覽器),**不改用** `w-package-tools-e2e` 之 `launchBrowser`(多六旗標會改變像素).
  3. `w-playwright` 為 devDependencies(只測試使用,不入 `dist`),故 `toolg/` 之 external／globals 無須列入.
  4. 日後若改為啟動真 Chrome／Edge／完整 Chromium:每檔最多啟動一次(`before` 起、`after` 關)、README 寫明須安裝 Google Chrome／Edge、跑前後以 `readBadPassword` 讀錯誤次數(增加即停)、`w-playwright` 之 `api-realChromeGuard` 須已實際通過(略過不算).
- **單一擁有者**:`test/tools/e2eLaunch.mjs`.
- **盤點**(`git grep`;新檔未追蹤時加 `--untracked`).防空集合:第 1 條以 `unit-e2eLaunch` EL-1 之正例(正則對五種寫法皆命中)與掃描範圍非空斷言;第 2 條對 `HEAD` 跑命中 1 處(修前之 `test/e2e-flow.test.mjs`);第 3 條修前為 0(修前無 `wpw` 站點),修後恰 1:
  - `git grep --untracked -nE "(from\s+|import\(\s*|require\(\s*)['\"\`]playwright(-core)?['\"\`/]" -- "*.mjs" "*.js" "*.cjs"` → 0(R-PW-ONLY;本套件修前即 0,因 Playwright 只經 `w-package-tools-e2e` 帶入).
  - `git grep --untracked -nE "w-package-tools-e2e/src/launchChromium" -- . ":!sgud"` → 0(修前 `test/e2e-flow.test.mjs` 1 處;該匯出將由 `w-package-tools-e2e` 移除).
  - `git grep --untracked -nE "\bwpw\.(launchChromium|launchChromiumPersistent)\(" -- src test ":!test/unit-e2eLaunch.test.mjs"` → 僅 `test/tools/e2eLaunch.mjs` 1 處(`src` 0;被排除之 `unit-e2eLaunch` 只在說明文字與測試名稱中提及該呼叫式).
- **站點全集**:啟動點 1(`launchE2eBrowser`);呼叫端 1(`e2e-flow.test.mjs` 之 `run()` 迴圈,每案一次,共 53 案);直接 launch 0;`src` 0;`package.json` 宣告 `playwright`／`playwright-core` 0.
- **測試**:`unit-e2eLaunch` EL-1～EL-4(盤點含正例防空集合、依賴宣告、站點全集、`setBrowserTypeForTest` 替身斷言選項含守門且替身被呼叫 1 次,不啟動瀏覽器)、`api-e2eLaunch` EL-5(替身以 `next()` 走真路徑,啟動 headless shell 一次並關閉);配套 `test/tools/e2eLaunchChild.mjs`(真實子行程,沿用 `e2ePortsChild.mjs` 之作法:啟動點與替身取自同一份真實 node 載入之 `w-playwright`,jest 有自己的模組登錄表且為 jsdom;真路徑也在乾淨 node 行程中跑.未實測過在 jest 內直接載入).變異證據(2026-11-13):①啟動點繞過 `wpw` → EL-3 站點數與 EL-4 共 5 案轉紅;②啟動點加 `channel: 'chrome'` → EL-4 形態案轉紅(皆以替身接住,未啟動任何瀏覽器).
- **殘餘**:`node_modules` 內仍有 `playwright`,為 `w-package-tools-e2e`、`w-screenctl` 之傳遞依賴(待其遷移輪移除),非本套件宣告;`PWDEBUG` 為 inspector 值或有 `SELENIUM_REMOTE_URL` 時 `w-playwright` 拒絕啟動(`E_ENV`).

### 7.6 R-WPW-INSTALL-01 受管瀏覽器集中取得、啟動不安裝(排程第 632 項,2026-11-25)

背景:`wpw.launchChromium({ autoInstall: true })` 於缺檔時隱式安裝,時限未對齊安裝預算.**實查隱式安裝之站點**(2026-11-25,修前):①`test/e2e-flow.test.mjs` 之 `run()` 首個 case 之 `launchE2eBrowser()`——本檔為單檔直跑(非 mocha),無 hook 時限,w-playwright 之 `ensureChromium` 預設 `timeout: 0`(不限時),故該次安裝無明確上限且混在首個 case 內;②jest `api-e2eLaunch` EL-5 之子行程真路徑——被 150 秒測試時限與 140 秒子行程時限約束(首次下載慢即誤判為啟動失敗).

- **規則**:
  1. 受管瀏覽器由 `ensureE2eBrowser()`(`test/tools/e2eLaunch.mjs`)集中取得:呼叫 `wpw.ensureChromium({ timeout: INSTALL_BUDGET_MS, funLog })`,同行程只做一次(含失敗:同一個 rejected Promise);輸出 `[e2e-browser]` 行(開始、每項真下載、完成〔耗時與項數〕、失敗〔輸出尾段〕).
  2. **預算取自共用常數 `wpw.INSTALL_BUDGET_MS`**(2026-11-26 起,排程第 651 項;`w-playwright` ≥ 1.0.6,目前 900000＝15 分鐘):`e2eLaunch.mjs` 以 `const INSTALL_BUDGET_MS = wpw.INSTALL_BUDGET_MS` 取值並匯出,**程式碼不自寫毫秒數字**(原自刻之 `PW_INSTALL_BUDGET_MS = 900000` 與其取值依據已移除,推導見 `w-playwright` 之 README〈安裝預算與建議之 before 時限〉);逾預算由 `ensureChromium` 結束安裝子行程樹並 reject.不經 `w-package-tools-e2e/src/launchBrowser.mjs` 取其轉出值(R-CDN-01 禁止於 test 匯入之,會繞過路由;轉出值即 `wpw` 之值).已知取捨:多行程並行首次安裝時,等候者另受 Playwright 自身安裝鎖等候上限約束(實測約 7.8 分鐘),持鎖者之下載超過此時間(極慢網路)時,等候者以離開碼 1 失敗,不會等滿預算.
  3. 啟動(`launchE2eBrowser`)一律 `autoInstall: false`:缺檔即 `E_BROWSER_MISSING`,不在每案啟動中隱式安裝.
  4. 凡呼叫 `launchE2eBrowser()` 之非測試檔須先 `await ensureE2eBrowser()`:站點全集 3——`test/e2e-flow.test.mjs`(`run()` 最前,早於 `startServers()`)、`test/tools/e2eLaunchChild.mjs`(真路徑)、`test/tools/e2eCdnChild.mjs`(page 模式).
  5. jest 對真路徑子行程之時限一律取自共用常數、測試端不自寫數字(排程第 651 項):經 `test/tools/jestBudgets.mjs` 之 `readE2eBudgets()`(同步子行程 `test/tools/e2eBudgetsChild.mjs` 回報;jest 不轉譯 `node_modules` 內之 ESM,且須先於 `jest.setTimeout` 取得);`api-e2eLaunch`＝`wpw.LAUNCH_HOOK_TIMEOUT_MS`(內含安裝預算、結束安裝子行程樹之等待、啟動逾時與餘裕);`api-e2eCdn`＝共用庫 `CDN_HOOK_TIMEOUT_MS` ＋ `LAUNCH_HOOK_TIMEOUT_MS`(子行程內串行,最壞時間相加,依 `w-package-tools-e2e` README)再加頁面載入之餘裕 120 秒.`unit-e2eLaunch` EL-6 守住:無自寫之 30 萬毫秒以上字面值、無自算分鐘、無舊名.
- **單一擁有者**:`test/tools/e2eLaunch.mjs`.
- **模擬未安裝之作法**:環境變數 `PLAYWRIGHT_BROWSERS_PATH=<空夾之絕對路徑>`(須於載入 `w-playwright` 前設定),**不得動全機共用之 `%LOCALAPPDATA%/ms-playwright`**.證據:輸出之 `[e2e-browser] … 真下載: …` 行(headless shell、FFmpeg、Winldd 各 1 項)與瀏覽器目錄內產物各 1 份;Playwright 於 `npm_config_loglevel` 為 `silent`／`error`／`warn` 時不印 `Downloading`,此時須以目錄產物核對.
- **盤點**:`git grep --untracked -nE "autoInstall\s*:\s*true" -- test src toolg` 之可執行碼 0(`unit-e2eLaunch` EL-6 以去註解之原文掃描並含正例防空集合);`git grep --untracked -nE "await\s+launchE2eBrowser\(\)" -- test` 之非測試檔恰 3(同上站點全集).
- **測試**:`unit-e2eLaunch` EL-6(預算取自 `wpw.INSTALL_BUDGET_MS`〔靜態:取值寫法、無字面值;值:匯出者等於共用常數且 ≥ 600000〕、jest 真路徑測試之時限取自共用常數、`ensureChromium` 之 `timeout` 取預算且只呼叫 1 次〔替身子行程 `e2eEnsureChild.mjs`〕、真下載項數只計 `install-output` 之 Downloading 行、失敗被記住、`autoInstall` 全 repo 只有啟動出口之 `false`、站點全集與 e2e-flow 之順序)、`api-e2eLaunch` EL-5(真路徑子行程先 `ensureE2eBrowser()`).
- **變異**(2026-11-25,植入→跑 5 檔→還原並比雜湊):啟動改 `autoInstall: true`、`timeout` 不取預算、預算縮為 170000、取得不記憶、失敗不被記住、真下載計數不分標籤、e2e-flow 不呼叫 `ensureE2eBrowser()`,皆被擊殺.
- **已知限制**:靜態盤點只認字面寫法(別名、解構、不加 `await` 之呼叫會漏);修前紅在本機網路快時於真實時限下不會逾時(安裝隱式發生於首案,無時限而非逾時),故以規則面(`autoInstall: true` 之站點與無預算之呼叫)之紅替代.

### 7.7 R-CDN-01 e2e 頁面不連 CDN(排程第 632 項,2026-11-25)

背景:`public/index.html` 於載入時自 CDN／github.io 取 4 個外部資源(兩個釘版之 CSS〔fontawesome@6.4.2、@mdi/font@7.4.47,含其相對引用之字型〕、未釘版之 lodash、github.io 之 wsemi),使 e2e 受外網穩定度影響、測到之內容隨上游改版而飄.**只改測試端**:`public/index.html` 與 `src/` 不動,產品仍載 CDN,行為與輸出不變.

- **規則**:
  1. 以共用庫 `w-package-tools-e2e`(≥ 1.0.51;`package.json` 現為 `^1.0.55`,2026-11-26 起 jest 時限取其具名常數 `CDN_HOOK_TIMEOUT_MS`)之 `createCdnLocal` 建立本行程唯一之實例 `cdn`(`test/tools/e2eCdn.mjs`);清單 `test/tools/cdn.manifest.json`(入版控:網址、sha256、大小)由 `test/tools/cdn.roots.json` 經 `node node_modules/w-package-tools-e2e/tools/genCdnManifest.mjs --roots test/tools/cdn.roots.json --out test/tools/cdn.manifest.json` 產生(需連網;`--check` 為重新下載比對、不寫檔);網址或版本改變後須重新產生並審視差異.
  2. 快取 `test/_cache/cdn`(內容定址:檔名即 sha256;**不入版控、不入發布包**:`.gitignore` 含 `test/_cache`,本庫無 `.npmignore`):首次須能連 CDN 下載並以 sha256 與大小校驗,同內容只下載一次;之後離線可跑;環境變數 `W_CDN_OFFLINE=1` 強制離線(缺檔即 `E_CDN_OFFLINE_MISSING`).
  3. **未釘版資源之處置**(lodash、github.io 之 wsemi,內容可變,以 sha256 釘選會於上游變動時拒收):先判斷 e2e 是否需要——**不需要**:頁面之 App 與元件皆以 ESM 匯入並打包(`src/App.vue:96-99`;`w-component-vue` 以 `src/components/*.vue`、`wsemi/src/*`、`lodash-es` 匯入;`w-jsonview-tree` 之 UMD 無全域外部依賴),無自由識別字取用全域 `_`／`wsemi`(Grep 查 `src/`、App 匯入鏈所涉套件之原始碼);並以全域存取陷阱實測:空腳本供應下,全跑 e2e(363 項)對 `window._` 與 `window.wsemi` 之讀取或寫入 0 次(陷阱經正向對照確認有效).故以**空腳本**供應(`STUB_URLS`:清單項目 size 0、sha256 為空內容之雜湊,載入時由 `seedStubs()` 預置快取檔 `<cacheDir>/<空內容 sha256>`),頁面不連外、不依賴可變內容,也不放行.**這兩個網址不得列入產生器清單**(產生器依實際下載內容釘選,與空腳本矛盾;`unit-e2eCdn` CD-2 守護).日後若元件開始使用其全域,改以本機 `node_modules` 同名檔供應(預置快取 `<cacheDir>/<sha256>`,共用函式無「依網址指定本機檔」之選項),或改釘版並重新產生清單.
  4. **掛路由經 `w-playwright` 之啟動後鉤子**(2026-11-26 起,排程第 651 項;`w-playwright` ≥ 1.0.6;原為啟動出口自行呼叫 `routeE2eBrowser`,該函數已移除):`test/tools/e2eCdn.mjs` 於**模組頂層**註冊 `wpw.onBrowserCreated(routeCreatedBrowser)`(非測試檔中,掛路由之註冊與 `.routeBrowser(` 呼叫都只在 `e2eCdn.mjs` 一處;配套子行程 `e2eLaunchChild.mjs` 另有一個不掛路由之觀察用探針鉤子,供驗證路由已於鉤子階段掛上);處理器 `routeCreatedBrowser(target)` 先 `seedStubs()`(冪等)再 `cdn.routeBrowser(target, { failOnClose: false })`.鉤子套在 `wpw.launchChromium` 回傳給呼叫端之 browser 上,**與 `wpw.setBrowserTypeForTest`(替換非疊放)正交**:`e2eLaunchChild` 之替身自設時鉤子仍生效.啟動出口 `launchE2eBrowser()` 不自行掛路由,只以 `import { cdn } from './e2eCdn.mjs'`(確保註冊先於啟動)斷言 `cdn.isRouted(browser)`(漏接即關閉並拋,失敗閉鎖);鉤子失敗(掛路由拋錯)時 `w-playwright` 先關閉該 browser 再 reject `E_LAUNCH_HOOK`(固定詞彙,不附原錯誤),原錯誤由啟動出口之 `funLog('hook-error')` 印出為 `[e2e-browser]` 行.鉤子須**回傳** `routeBrowser` 之 Promise(否則掛失敗成為未處理之 rejection 而啟動不失敗).`routeBrowser` 包裝 browser 之 `newContext`／`newPage`,故其後建立之 context 與頁面(含 `openPage` 之 `browser.newPage`、`window.open` 之彈出頁)皆掛路由與 `request` 事件觀察者;`failOnClose: false`(違規不於 `browser.close()` 拋出,免中斷 runner 之 `finally` 與其後各 case).鉤子不涵蓋非經 `w-playwright` 之啟動(本庫無此類).
  5. **違規使該 case 失敗**:`run()` 於每個 case 前取 `cdn.violationMark()`(早於啟動)、`browser.close()` 之後 `cdn.assertNoViolation(mark)`,拋錯即 `record(false, …)`(不中斷其後 case).清單外之外部請求由共用庫中止並記錄.
  6. **回送位址預設放行**(共用庫 `allowLoopback: true`):dev server 本身與 webpack HMR 之 WebSocket(`ws://127.0.0.1:<同埠>/ws`)皆走回送位址.放行範圍為任何回送位址之任何埠(頁面誤連本機其他服務不會被記為違規);頁面目前無此類請求.收斂為只放行自己之 dev server 埠之作法與陷阱見〈已知限制〉.
  7. 啟動瀏覽器之入口須先 `await ensureE2eCdn()`(取得清單內檔案;`seedStubs` 於啟動後鉤子處理器亦呼叫,冪等):`e2e-flow` 之 `run()`(早於 `startServers()`)、`e2eCdnChild`(page 模式).
- **單一擁有者**:`test/tools/e2eCdn.mjs`.
- **盤點**:`git grep --untracked -nE "https?://" -- public/index.html` 之外部網址 4 個,皆在有效清單內(產生器清單之 roots 2 個＋`STUB_URLS` 2 個;`unit-e2eCdn` CD-1 以集合相等守護:無漏列、無多列);`git grep --untracked -nE "\.routeBrowser\(" -- test` 之非測試檔恰 1 處;`git grep --untracked -nE "\.onBrowserCreated\(" -- test` 之非測試檔恰 2 處(`test/tools/e2eCdn.mjs` 之註冊 1,配套子行程 `test/tools/e2eLaunchChild.mjs` 之探針鉤子 1;`unit-e2eCdn` CD-5 排除 `e2e*Child.mjs` 後恰 1 處且須為模組頂層);`git grep --untracked -nE "routeE2eBrowser" -- test` 之非測試檔 0(已移除);`git grep --untracked -nE "w-package-tools-e2e/src/launch(Browser|Chromium)" -- test src toolg` 之非測試檔 0(共用庫之 `launchBrowser` 直接經 `w-playwright` 啟動,會繞過路由).
- **站點全集**:啟動出口 1(`launchE2eBrowser`,只斷言 `cdn.isRouted`);鉤子註冊 1(`e2eCdn.mjs` 頂層);路由呼叫 1(鉤子處理器 `routeCreatedBrowser` 內);runner 之取標記／斷言各 1(`run()` 迴圈);外部網址 4(清單 2＋空腳本 2).
- **測試**:`unit-e2eCdn` CD-1～CD-6(站點全集、清單檢核、空腳本項目、快取不入版控、單一出口、runner 接線之順序與失敗處置)、`api-e2eCdn` CD-7／CD-8(真瀏覽器＋本機 HTTP 伺服器提供真實 `public/index.html`:4 個外部網址皆 200 且經本地副本、字型自本地載入、全域 `_`／`wsemi` 不存在、頁面 0 違規、負向對照:清單外請求被記錄且 `assertNoViolation` 拋 `E_CDN_EXTERNAL`)、`unit-e2eLaunch` EL-4(啟動出口回傳之瀏覽器已掛路由;2026-11-26 增:路由於鉤子階段已掛上〔探針鉤子〕、一次啟動 `cdn.routeBrowser` 恰 1 次)與 EL-7(鉤子失敗:`E_LAUNCH_HOOK`、替身瀏覽器關閉恰 1 次、原錯誤含 code 由 `funLog` 印出;漏接:`isRouted` 為 false 時關閉並拒絕);`unit-e2eCdn` CD-5 於 2026-11-26 改寫為「鉤子註冊恰一處且模組頂層、處理器先 `seedStubs()` 再 `return cdn.routeBrowser(target, { failOnClose: false })`、`routeE2eBrowser` 已移除、啟動出口只 `import { cdn }` 並 `await browser.close()` 後拋」;`api-e2eLaunch` EL-5 增斷言(真 Browser 經鉤子掛路由恰 1 次、啟動出口無拒絕);配套 `test/tools/e2eCdnChild.mjs`、`test/tools/e2eLaunchChild.mjs`(`fake`／`real`／`hookfail`／`unrouted` 四模式).
- **驗收(2026-11-25)**:①清空 `test/_cache` 後全跑 e2e 363 項全綠,快取日誌 `test/_cache/cdn/downloads.jsonl` 14 列(清單 15 個網址、14 種內容,`eot` 兩網址同內容)每個內容恰 1 次、同一行程;②斷網情境(`W_CDN_OFFLINE=1`,頁面端另以 Chromium `--host-resolver-rules="MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost"` 使外部主機無法解析)363 項全綠;③修前同情境:HEAD 之 e2e 流程於同一斷網條件**不會轉紅**——363 項全綠,但 212 筆外部請求(`cdn.jsdelivr.net`、`yuda-lyu.github.io`)全部連線失敗而被靜默吞掉(頁面缺 CSS 與字型,語意斷言與標準圖仍在容差內:修前測試不偵測外部載入失敗);連網時修前每頁真實連線取 4 個外部資源(4 案 16 筆真實回應);修後同情境 212 筆全由本地副本回應、真實連線 0、失敗 0.故「修前紅」以新測試對 HEAD 版測試端程式碼(`e2eLaunch.mjs`、`e2e-flow.test.mjs`、`e2eLaunchChild.mjs`、`.gitignore`)計:新增／更新之 4 個 jest 檔 17 案轉紅(修後全綠);④以 `PLAYWRIGHT_BROWSERS_PATH` 指空夾模擬未安裝,安裝恰 1 次(§7.6);⑤標準圖 0 改變(`git status test/pics` 無變動、`./testPending` 無新增).
- **變異**(2026-11-25,植入→跑 5 檔→還原並比雜湊,19 項全數擊殺):掛路由被略過、啟動出口不掛路由、少列一個空腳本網址、空腳本項目大小不為 0、回送位址不放行、runner 不取得／標記晚於啟動／不斷言無違規／違規不使 case 失敗、`.gitignore` 不含快取、根網址版本與頁面不符、啟動出口旁路匯入 `launchBrowser`;另手動驗證:`seedStubs` 不預置且空腳本快取檔不存在時,取得以 `E_SIZE_MISMATCH` 失敗(被擊殺).
- **變異**(2026-11-26,排程第 651 項「掛路由改經啟動後鉤子、預算改引共用常數」,植入→跑 4 檔〔`unit-e2eCdn`、`unit-e2eLaunch`、`api-e2eCdn`、`api-e2eLaunch`〕→還原並比雜湊,23 項全數擊殺,基準 55 案全綠):修前版(`e2eCdn.mjs` 與 `e2eLaunch.mjs` 還原為 HEAD)、不掛鉤子、啟動出口仍自行掛路由(字面寫法／以計算屬性名躲過靜態盤點者——只有執行期之呼叫次數斷言抓得到)、常數改回字面值、常數加偏移(靜態寫法仍符,只有值相等與擾動斷言抓得到)、鉤子不預置 `seedStubs`、`seedStubs` 移到 `return` 之後(死碼)、`failOnClose` 改 true、啟動出口不斷言 `isRouted`、漏接時不關閉瀏覽器／不 `await` 關閉、註冊移入條件區塊、註冊後立即還原、另一檔偷註冊第二個鉤子、啟動出口 `funLog` 不印原錯誤、鉤子處理器不 `return` `routeBrowser` 之 Promise(須以「回 rejected Promise」之植入才抓得到,同步拋錯之植入抓不到)、`ensureChromium` 之 `timeout` 不取預算／改自算等值數字(擾動 `wpw.INSTALL_BUDGET_MS` 才現形)、啟動改 `autoInstall: true`、兩個 api 測試之時限改回字面值或自算分鐘.
- **已知限制**:①共用庫攔不到 SharedWorker 之請求、任何 Worker 內之 WebSocket、`context.request`、Node 端 `http`／`undici` 等出口(本頁面無此類請求;`src/` 無 Worker／Service Worker／`fetch`);②放行之回送位址回 3xx 導向外部時只能記錄(請求已送出)而測試仍失敗;③靜態盤點(`unit-e2eCdn`、`unit-e2eLaunch`)只認字面寫法,真正之守門是執行期之違規斷言;④**收斂回送放行**(`allowLoopback: false` ＋ `allow: [判斷函數]` 只放行自己之 dev server 埠):`allow` 函數於請求時才求值,故埠晚於載入時才知道可行;須於 `startServers()` 之後設定該埠,且**不得**於 `e2eCdn.mjs` 載入時呼叫 `resolveE2ePort(FRONTEND_PORT)`／匯入 `e2e-setup.mjs`(`resolveE2ePort` 會登記基準埠,其後 `reserveE2ePorts` 換埠時拋錯);價值低而動兩處接線,未做,列為可選;⑤頁面載入中、`fulfill` 進行時恰逢 `browser.close()` 時,共用庫可能記一筆「本地副本不可用」之偽陽性(機率極低);⑥發布包(`npm pack`)不含 `.gitignore`,`unit-e2eCdn` CD-4 於發布包解開之目錄不驗(以 `npm pack --dry-run` 之清單核對 `test/_cache`、`tmp/`、`test/_tmp` 不入包:2026-11-25 實查 312 檔,皆不含);⑦(2026-11-26)鉤子註冊之靜態盤點只認字面寫法(`wpw['onBrowserCreated'](…)`、解構、別名會躲過 `.onBrowserCreated(` 之掃描);重複掛路由本身冪等、行為與輸出不變,只由執行期之 `cdn.routeBrowser` 呼叫次數斷言(`unit-e2eLaunch` EL-4)顯現.

---
