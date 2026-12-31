# 規則帳本:測試對應與執行

本檔為 `rulebook.md` 之分冊(2026-12-26 起,只搬移),總說明與〈分冊索引〉見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依〈分冊索引〉找到所在之檔.

本檔於 2026-12-30 續拆為 `rulebook_test.md`(本檔)、`rulebook_test_env.md`(只搬移,標題與內容不變);各條所在之檔見 `rulebook.md` 之索引,或以條號 Grep 本資料夾.

## 7. 測試對應與執行

本節之 §7.4～§7.7 已分冊,所在之檔見 `rulebook.md` 之索引.

### 7.1 單元測試(jest + jsdom)

- 指令:`npm test`(= `jest`);單檔 `npx jest test/<檔名>`.
- 基準(2026-12-31,fv1909,外審發現之修正):89 suites／4989 案 全綠(新增 `unit-delete-snapshot`〔D1～D4〕、`unit-popup-restore`〔I1～I5〕、`unit-no-change-gesture`〔N1～N5〕、`unit-null-fields`〔U1～U3〕、`unit-zoom-range`〔Z1～Z3〕、`unit-node-replace`〔T1～T5〕、`unit-marker-scope`〔M1～M4〕、`unit-frame-clip-scale`〔S1～S3〕、`unit-large-coords`〔L1～L4;另含兩端夾成同一點之 4 案〕;於改前碼 127 案紅).變異檢查:逐項改回 40 項全殺;機械變異 200 項(涵蓋改動行 197/265)首跑殺 181、存活 19,處置後轉被殺 10、等價 9.
- 前一基準(2026-12-27,fl1678b,手勢之提交與外審後之收尾):80 suites / 4732 tests 全綠(新增 `unit-gesture-commit`〔C1～C4〕76 案,其餘 68 案於 `unit-data-fields`〔D9 等〕、`unit-data-fields-component`、`unit-popup-policy`、`unit-node-drag-gesture`).變異檢查(改動行全數 208 項):首跑殺 174、存活 29、逾時 5;補案、選入既有案與放寬時限後 25 項轉被殺,等價 7(附對拍與負對照),懸置 2(`rectIndex` 之上限失效而進入極大之逐格迴圈).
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
| 基準(2026-12-31,fv1909) | 81 案例 580 項 0 失敗 / 100 張標準圖(`test/pics/`)全數比對通過;E2E-049 之 1 張因捏合改以開始時之兩指計算而重產(經授權,整張右移 1 px),其餘 99 張雜湊 0 改變;無待審圖;`testPending` 0 |
| 前一基準(2026-12-27,fl1678b) | 81 案例 / 580 項斷言全過 / 100 張標準圖(`test/pics/`)全數比對通過,雜湊前後 0 張改變;無待審圖;`testPending` 0.首跑 E2E-049 差 234 像素,成因為測試一次送兩指而先後對調,改為逐指送出後重跑全過 |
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
| C1 launch wrapper | 單一入口 `test/tools/e2eLaunch.mjs` 之 `launchE2eBrowser()` → `wpw.launchChromium({ autoInstall: false })`,CDN 本地副本之路由由 `e2eCdn.mjs` 之 `cdn.install` 於啟動後鉤子掛上、出口只斷言 `cdn.isRouted`(R-CDN-01;原載之 `e2eCdn.routeE2eBrowser` 已移除)(自有套件 `w-playwright`;runner 之 per-case 迴圈;缺 Playwright 指定版本之 headless shell 時由 `ensureE2eBrowser()` 於開跑最前安裝一次,啟動本身不安裝,2026-11-25 排程第 632 項起;原為 `autoInstall: true`);2026-11-13(排程第 442 項)起取代 `w-package-tools-e2e` 之 `launchChromium()` | **缺口**:啟動時未傳確定性渲染旗標(`w-package-tools-e2e` 之 `launchBrowser` 帶六旗標,但改用它會改變像素,故不採;設計 §5.1 同此裁定);現行 pixelmatch 容差下全數穩定,暫不動(動則全量重產) |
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
