# 規則帳本

本檔為套件設計與開發階段之規則帳本,為要求程式碼須長成什麼樣,或由規格產出之測試(項目/說明/流程)有哪些,包含軸、單一擁有者、已知限制、破壞性變更紀錄,以及對應是哪些測試檔案或指令等,由agent自行編列、擴充與維護.

## 分冊索引

2026-12-26 起依類型分冊(只搬移,條號、節號、標題與內容不變).他處所引之「rulebook.md 之某條」依下表找到所在之檔.新增規則時編號續用、寫入所屬分冊,並更新本表.

| 檔 | 內容 | 條號或節 |
|---|---|---|
| `rulebook.md`(本檔) | 總說明、體例、opt 解析、已知限制、破壞性變更紀錄 | §0 體例、§6 opt 解析(R6.x)、§8 已知限制、§9 破壞性變更紀錄;條號 R<n>.<m> 在 §<n> 所在之檔 |
| `rulebook_interact.md` | 輸入通道、手勢生命週期、Popup 協調、設定表單、資料語彙(含箭頭 marker 之 id) | §1 輸入通道、§2 手勢生命週期、§3 Popup 協調、§4 設定表單、§5 資料語彙(R1.x～R5.x) |
| `rulebook_node.md` | 節點外觀與自訂區、縮放上下界、元素 id 之比對與以 id 為鍵之表 | §10 節點外觀、自訂區、資訊 popup 開關與視口動畫、§13 元素 id 之比對(R10.x、R13.x) |
| `rulebook_subflow.md` | 子流程(`node.parent`)與連帶刪除、群組(`opt.groups`) | §11 子流程、§12 群組(R11.x、R12.x) |
| `rulebook_route.md` | 繞線與圖層 | §14 繞線與圖層(R14.x) |
| `rulebook_test.md` | 測試對應與執行:單元測試、e2e 落地映射、規格與測試之對應 | §7 測試對應與執行(§7.1～§7.3) |
| `rulebook_test_env.md` | e2e 埠與前端服務起停及下殺(R-E2E-PORT-01)、啟動瀏覽器一律經 w-playwright(R-WPW-LAUNCH-01)、受管瀏覽器集中取得(R-WPW-INSTALL-01)、e2e 頁面不連 CDN(R-CDN-01) | §7.4、§7.5、§7.6、§7.7 |

## 0. 體例

- 以**規則**為單位,不以缺陷站點為單位.每條含:規則本文 / 單一擁有者(唯一定義處)/ 盤點指令 / 站點全集與判準(已套 / 未套 / 刻意不套)/ 測試對應 / 理由或已知限制.
- 盤點一律用 `git grep`(只掃版控檔,與 `.gitignore` 一致,秒回);站點以「檔案 + 函式或模式」記,**不記行號**(行號會漂移,定位一律重跑盤點指令).
- 與規格之分工:行為契約(輸入空間表、每格應然)在 `spec/流程_互動契約.md`;e2e 案例、標準圖對照與斷言在 `spec/流程_圖台互動.md`.本檔只記「程式碼須長成什麼樣」與「怎麼盤點、怎麼驗」.
- 新增或修改規則時同步更新:盤點指令之站點全集、測試對應、§8 已知限制、§9 破壞性變更.

---

## 6. opt 解析

### R6.1 純量 opt 一律登記於 `OPT_SPEC`

- **規則**:純量 opt 登記於 `src/js/resolveOpt.mjs` 之 `OPT_SPEC`(`kind`:`bool` / `notFalse` / `enum` / `num` / `numOrAuto` / `str` / `strAny` / `text` / `color` / `lineStyle` / `list` / `fn` / `point` / `extent` / `padding` / `borderRadius`,依 kind 附 `def`、`values`、`min`、`gt`;2026-12-13 起取代原 `defined` / `truthy` / `nonneg` / `nullable`),由 `optComputeds()` 各產一個同名 computed;`defNode*` / `defHandle*` 登記於 `DEF_NODE_SPEC`、`defConn*` 登記於 `DEF_CONN_SPEC`(逐欄 `field`、`kind`、`def`),由 `resolveDefNode` / `resolveDefConn` 提供;選單鍵為 `MENU_OPT_KEYS`(`pickMenuOpt` 與 Controls 之 `pickMenuValue` 讀取).設定彈窗之文字鍵由 `settingsTexts.settingsTextOptSpec()` 展開進 OPT_SPEC(kind `text`,R4.4).元件內不逐鍵手寫 fallback.opt 之誤用(已移除鍵 `REMOVED_OPT_KEYS`、設定類鍵族之未知鍵、文字鍵非字串、有種類檢測之鍵給了而無效)由 `collectOptIssues` 單一判定,訊息格式只由 `invalidValueMsg` 產生(`invalid <名稱>: must be <種類>, using <預設>`,不含值);資料欄位之同類誤用(`node.outerCornerAnchor`、`conn.markerStraight`,`FIELD_ISSUES`)由各 wrapper 之 `*Invalid` computed 經 `inject.reportOptIssue` 回報(`WFlowVue.warnOptIssues`,每實例每則一次).
- **讀取(2026-12-13 起,契約 §18;跨套件規範 K3、K4、V4、V5、K9)**:全部 opt 鍵只經 wsemi `getOptReader` 讀取(`readSpec` 依 kind 選 `rd` / `rd.num`),不另寫 `Number(x) || def`、`v !== undefined ? v : def`、`v || def`、`Number.isFinite` 之判定:①`opt` 須 `isPlainObj`,否則各鍵視為未給;②只讀自有屬性、每鍵只取一次;③`undefined` / `null` 為未給;④給了而型別不符或超出值域 = 無效 → 取預設、不拋錯、訊息不含傳入之值;⑤通過檢測之值即所用之值(數字之字串寫法以 `Number` 轉為數值,`isenum` 判:十進位,`'0x10'` 無效);⑥**全部鍵為一般鍵,無 K3 例外**(外觀、互動開關、顯示文字、尺寸、預設樣式,誤用之後果限於畫面呈現),故不用 `rd.strict*`.最接近例外者為回呼閘門 `funConfirmDeleting` 與 `funValidConnCreating`:依規範 F1(回呼型 opt 給了而非函式即無效 → 取預設)歸一般鍵,理由見契約 §18.6.新增 opt 鍵時登記於上列三表之一並選 kind,不手寫讀取;新增 kind 時於 `KINDS` 加 `check` 與 `desc`(`padding`、`borderRadius` 無 `check`,不告知,亦不留未用之 `desc`).資料鍵 `opt.nodes` / `opt.conns` / `opt.groups` 不入 OPT_SPEC,但同一規則:經 `readDataKey(opt, key)`(= `getOptReader(...).read(key)`,值原樣回傳、參照不變)讀取,WFlowVue 不得再寫 `this.opt.nodes` 之直接存取(唯一例外 `this.opt.locked === true`,契約 §18.1 第 6 點);選單鍵無效時靜默回退、不告知(契約 §18.5).
- **kind 與鍵數(2026-12-13 逐鍵歸類;全為一般鍵)**:OPT_SPEC 150 鍵 = `text` 80、`color` 15、`bool` 14、`num` 12、`str` 8、`enum` 5、`notFalse` 4、`fn` 3、`list` 2、`strAny` 2、`point` 1、`extent` 1、`padding` 1、`lineStyle` 1、`numOrAuto` 1;`DEF_NODE_SPEC` 17 鍵 = `num` 8、`color` 5、`str` 2、`enum` 1、`borderRadius` 1;`DEF_CONN_SPEC` 22 鍵 = `str` 4、`num` 7、`bool` 2、`color` 2、`strAny` 7(`defConnEdgeDasharray` 與六個箭頭型別 / 色鍵 `defConnMarker{From,To}`、`…{Face,Edge}Color`:`''` 為合法值〔無箭頭 / 依線色〕,不告知;2026-12-13 外審更正,原誤為 `str`);合計 189 鍵,另有選單 32 鍵.原 kind 對新 kind:`defined` → `bool`(13 鍵)/ `num`(6)/ `strAny`(1);`truthy` → `color`(8)/ `str`(8)/ `list`(2)/ `num`(3)/ `point`(1)/ `strAny`(1);`nullable` → `extent`(1)/ `fn`(1);原 `enum` / `notFalse` / `text` / `padding` / `fn` 與群組樣式鍵之 `num` / `color` / `lineStyle` 同名承接;`defNode*` / `defConn*` 原為 `o.x || d.x` 或「非 `undefined`」混用,現逐欄依 kind.
- **盤點**:`node --input-type=module -e "const r=await import('./src/js/resolveOpt.mjs');const c=o=>{const m={};for(const k of Object.keys(o)){m[o[k].kind]=(m[o[k].kind]||0)+1};return m};console.log(Object.keys(r.OPT_SPEC).length,c(r.OPT_SPEC),Object.keys(r.DEF_NODE_SPEC).length,Object.keys(r.DEF_CONN_SPEC).length,r.MENU_OPT_KEYS.length)"`(2026-12-13 為 150、上列分布、17、22、32;`defNodePopupDirection` / `defConnPopupDirection` / `defNodeBorderRadius` 屬 DEF 表,不在 OPT_SPEC;OPT_SPEC 含展開項,故不以 awk 數行;更早為 149〔群組後,手寫 69 + 文字 80〕、133〔子流程後〕、126〔資訊 popup 開關後〕、124〔2026-10-06〕).另掃讀取站點:Grep `src/` 之 `\|\| def|Number\(|isFinite\(|Number\.isFinite|parseFloat\(`,每筆須落入 R6.3 之站點表或改走 wsemi 之 `isenum` / `iseint` / `rd.num`.
- **測試**:`unit-resolve-opt` O1(每鍵三態)、`unit-opt-reading` P1 ~ P8(每鍵無效值落回預設、每鍵合格值採用、一般物件 / 自有屬性 / 每鍵只讀一次、數字字串只收十進位、`center` / `panLimits`、`defNode*` / `defConn*` 逐欄、`opt.debug` 警告與 `collectOptIssues`、`pickMenuOpt`);`unit-opt-spec-table` T1 ~ T8(逐鍵預設與數值下界之**字面表**〔不由 OPT_SPEC 衍生,規格表之預設或值域被改即紅〕、enum 合格值全集、debug 警告與 `collectOptIssues` 同一句、`resolveOpt` 之鍵名對應、未知 kind 拋錯、資料鍵讀取、預設箭頭 `''` 合法、子流程內轉折點之數字字串、`hostNodeZ` 與 NodeWrapper 之 z-index).新增或改動 OPT_SPEC / DEF 表之鍵時,同步改該表之字面列.變異驗證:對 `readSpec` 之 kind 分派、`numSpec`、`toPoint` / `toExtent` 各植變異須有測試轉紅.

### R6.2 數值輸入一律經 wsemi 之 `isenum` / `iseint` / `rd.num` 檢測,檢測過之值即所用之值(2026-12-13;契約 §18.4)

- **規則**:凡接受使用端或使用者輸入之數值(opt 鍵、方法參數、節點與連線之資料欄位、表單輸入),不自寫 `Number(x) || def`、`isFinite(Number(x))`、`parseFloat`、`+x`:有效數字 = `isenum`(有限數或十進位數字字串,轉為 `Number` 後使用;`'0x10'`、`'Infinity'`、`''`、`' '`、布林、陣列無效),整數用 `iseint`,範圍用其 `min` / `max` / `gt` / `lt` / `use`(`'positive'`、`'timer'` 等).無效時:opt 鍵與資料欄位取預設或下一層(`nodeEdgeWidth` 落回 `defNode`、`edgeWidth` 落回 `opt.defConnEdgeWidth`、箭頭大小落回 `opt.defConnMarker*Size`);方法參數取預設或回 `false`(`expandGroupsToLevel`、`panToNode` 之 `zoom` / `duration`);表單輸入**忽略**(欄位維持原值、不發更新事件);轉折點座標任一無效則整批無效(`parseWaypoints` 回 `null`).方法之 `opt` 參數(`panToNode`、`fitView`、`deleteElements`、`expandSubflow`)一律以 `getOptReader` 讀取(`opt` 非一般物件視為空),`opt.confirm` 與 `opt.fit` 須為布林.
- **同一鍵單一解讀**:同一個資料欄位於全庫只經同一個函式解讀.節點與連線之數值欄位之讀法集中於 `src/js/dataFields.mjs`(2026-12-27 起,見下列站點表),他處不得自寫判定或直接運算;轉折點只有 `edgePath.parseWaypoints` 一份(原 `edgeStyle` 另有一份,已移除);`node.zIndex` 只有 `subflowScene.hostNodeZ`;元素陣列之項須為一般物件(`isPlainObj`).

  | 欄位 | 讀法(`dataFields`) | 無效時 | 站點(全集) |
  |---|---|---|---|
  | `node.position` | `nodePosition`(回新物件,不改寫輸入) | 該軸 0 | `geometry`:`getHandlePosition`、`nodeRectOf`(範圍 `nodesBounds`、框選 `getOverlappingNodes`、折線障礙 `calculateStepPoints`、避障 `routeScene`、裁切 `frameClipBound`、群組 `groupLayout` 皆經此);`subflowScene.buildSubflowScene`;`NodeWrapper`:`wrapperStyle`、`onResizeStart`;`WFlowVue`:`onNodeDragStart` 二處、`panToNode`.告知用 `invalidPositions`(`resolveOpt.positionIssue`).寫回只有 `WFlowVue.writeNodePosition`(拖曳、縮放) |
  | `node.width`／`height`(px 尺寸) | `pxSize` | 量測值或下一層 | `geometry.resolveNodeSize`;`NodeWrapper.onResizeStart`;`WFlowVue.subflowScene` 之 `sizeOf`;`subflowScene` 之 `sizeOf` 預設.CSS 直通者(`NodeWrapper.wrapperStyle`、`NodeBody` 之寬高)與 `nodeStyle.sizePx` 不適用(R6.3) |
  | `node.fontSize`、`conn.fontSize`、群組標題字級 | `fontSizeOf` | 下一層,再無則不寫 | `NodeWrapper.wrapperStyle`;`edgeStyle.computeLabelStyle`;`groupModel` 之頁籤;`settingsForm.effectiveField` |
  | `node.edgeWidth`、`conn.edgeWidth` | `edgeWidthOf` | 下一層 | `nodeStyle.nodeEdgeWidth`(CSS 外框、把手外推、`NodeFace.strokeWidth` 皆取此);`edgeMarker.resolveLineStyle`;`settingsForm.effectiveField` |
  | `conn.markerFromSize`／`markerToSize` | `markerSizeOf`(分層與 4～40 之夾限只在 `edgeMarker.resolveMarkerSize`) | `defConn` → 10 | `edgeMarker.resolveMarkerSize`(`resolveMarker` 與 `settingsForm.effectiveField` 共用) |
  | `conn.curvature` | `curvatureOf` | 0.25(`edgePath.BEZIER_CURVATURE`);裁切估計不計 | `edgePath.bezierGeometry`(`EdgeWrapper`、`sceneRouting` 二站皆原樣傳入,於此解讀);`subflowScene.frameClipCurvePad` |
  | `defOffset`(折線之出入段長) | `connOffsetOf`(0 有效) | 24 | `stepRouting.calculateStepPoints`、`edgePath.orthogonalizeThroughPoints`、`avoidRouting.avoidRoute`、`sceneRouting.routeScene`;不得寫 `offset \|\| 24`、`offset > 0 ? …` |

- **倍率恆為正**(2026-12-27,契約 §18.3):使用者之縮放入口(滾輪、捏合、縮放按鈕)一律經 `viewport.clampZoom`,下限常數只有 `viewport.ZOOM_FLOOR`(1e-6)一份;`panToNode` 明給之倍率取 `Math.max(ZOOM_FLOOR, zoom)`,不看當前倍率與 `zoomMin`;動畫之內插一律經 `viewport.lerpZoom`.`fitView` 不受 `ZOOM_FLOOR` 之限(大圖須能縮到容器內),其後之縮放以當前值為下界.
  - 寫入 `viewport.zoom` 者另經共同之下限 `viewport.floorZoom`(`ZOOM_HARD_FLOOR` = 1e-100):否則放大不前進(`5e-324 * 1.2` 仍為 `5e-324`)、座標反算為 `Infinity`.寫入點全集:`WFlowVue.setViewport`(滾輪、捏合、按鈕、`fitView`、`panToNode`、動畫、尺寸補正皆經此)與初始之 `opt.zoom` 二處;`computeFitView` 自身亦經此(其 x、y 須以夾限後之倍率計).
- **以外來值查表**:鍵來自宿主者先以 `indexOf`／`===` 正規化為合法之字串再查,不寫 `TABLE[key] || def`,也不只以 `hasOwnProperty` 判(`['step']` 會轉為 `'step'` 而命中,`{ toString: null }` 於轉鍵時拋錯).站點:`edgePath.edgeTypeOf`(邊型之唯一正規化;`getPathFunction` 與 `edgeStyle.effectiveEdgeType` 取它,後者為繪製、繞線、class、表單之共同入口)、`popupPolicy.popupSideOf`(彈窗方向)、`anchorPolicy.isSide`、`nodeStyle.nodeShape`、`edgeMarker` 之箭頭型別.盤點:`git grep -nE "[A-Z][A-Z_]+\[[a-zA-Z.]+\]" -- src/js src/components`,每筆之鍵須為內部常數或已正規化之值.
- **逐格走訪**:以座標算出之格號作迴圈之界者,先確認格號皆為安全整數(`Number.isSafeInteger`),否則視同逾上限改逐項比對(2^53 以上加 1 不變,迴圈不結束而耗盡記憶體).站點 1:`sceneRouting.rectIndex` 之 `count`(建索引與查詢共用);`avoidRouting` 之格網以障礙之索引走訪,不以座標.
- **對宿主物件新增鍵**:一律 `this.$set`(直接賦值者宿主之計算值與其後之改寫不觸發更新).站點全集 3:`WFlowVue.writeNodePosition`、`onNodeResizeEnd` 之寬高、`applySettingUpdate`.
- **表單**:表單之數字欄一律經 `settingsForm.parseNumberInput`(忽略無效、有效再夾上下限);`ConnSettingsForm` 之轉折點座標以 `isenum` 判.
- **文字**:顯示文字須為非空原始字串(wsemi `isestr`),否則取預設——`resolveOpt` 之 `text` kind、`settingsTexts.resolveSettingsTexts`(表單文字 prop)、Controls 之 `pickMenuValue`、`deleteElements` 之 `from`;不自寫 `typeof v === 'string' && v !== ''`.
- **循環參照與 BigInt**:`snapshotDeep(v, what)` 維持 `JSON.parse(JSON.stringify(v))` 之往返複製,遇循環參照或 BigInt 拋可讀之訊息(`<入口>: cannot copy the data as JSON …`,不含資料).
- **盤點**:Grep `src/` 之 `Number\(|isFinite\(|Number\.isFinite|parseFloat\(|\|\| def|!== undefined \?`,每筆須屬 R6.3 之站點表(內部嚴格判定)或為通過 `isenum` / `iseint` 後之轉換;新增站點未列入 R6.3 即補列並寫理由.資料欄位另以**欄名**盤點(模板運算式與直接相加不含上列樣式,只搜運算子會漏):
  - `git grep -nE "\.position\b" -- src/js src/components`:`node.position` 只可出現於 `js/dataFields.mjs` 與 `WFlowVue.writeNodePosition`(其餘命中為把手方位 `target.position`、`this.position`).
  - `git grep -nE "\.(curvature|fontSize|edgeWidth|markerFromSize|markerToSize)\b" -- src/js src/components`:每筆須為傳入 `dataFields` 之函式、原樣傳給其下游,或已檢測之 opt 欄位.
  - `git grep -nE "\bn(ode)?\.(width|height)\b" -- src/js src/components`:每筆須經 `pxSize`,或為 CSS 直通(R6.3).
  - `git grep -nE "clampZoom|lerpZoom|floorZoom|setViewport\(|viewport\.zoom = " -- src/components/WFlowVue.vue`:`viewport.zoom` 之賦值恰 2 處(`setViewport`、初始之 `opt.zoom`),皆經 `floorZoom`;使用者之縮放入口另經 `clampZoom`.
- **測試**:`unit-data-fields`(D1 ~ D9:各讀法之值域與全部消費端、場景索引之極大座標)、`unit-data-fields-component`(F1 ~ F7:整圖之字串座標與數字座標逐步相同、寫回、告知、倍率之各入口)、`unit-gesture-commit` C3(寬高為反應式)、`unit-popup-policy` Q6(彈窗方向之非字串值);`unit-input-validation` V1(表單六站點)、V2(`parseWaypoints`)、V3(`edgeMarker` 線寬與箭頭大小)、V4(`nodeEdgeWidth` / `nodeBorderWidth` / `handlePlacementStyle`、NodeWrapper 之 CSS 外框、NodeFace 之 `stroke-width`)、V5(`panToNode`:`zoom` > 0、`duration` 0 ~ 2147483647、`Infinity` 不懸置、`opt` 讀取)、V6(`deleteElements`、`expandSubflow`)、V7(選單)、V8(`snapshotDeep`)、V9(元素與群組須為一般物件)、V10(字級、`zIndex`、草稿座標、取直長度);`unit-group-component` K2(`expandGroupsToLevel`).

### R6.4 資料欄位之 `null` 與 `undefined` 同為未給(2026-12-31;契約 §18.1 第 3 項之延伸)

- **規則**:節點、連線之資料欄位「是否有給」只由 `dataFields.isGiven` 判定(`null`、`undefined` 皆為未給 → 取 `opt` 之預設,與 opt 鍵同一規則);開關欄位取值只經 `dataFields.flagOf(v, 預設)`.不得寫 `v !== undefined ? v : 預設`(`null` 會被當成 `false`,且同一欄位在表單、線之樣式、拖曳成員之判定各得不同結果).
- **站點全集**(以 `!== undefined`、`=== undefined`、`=== false`、`!== false` 掃描 `src/` 全部檔後逐一判定;2026-12-31):

  | 站點 | 欄位 | 判定 |
  |---|---|---|
  | `NodeRenderer.isDraggable`、`isResizable` | `node.draggable`、`resizable` | 已改 `flagOf` |
  | `WFlowVue.onNodeDragStart` 之 `canMove`(多選拖曳之成員) | `node.draggable` | 已改 `flagOf`(原 `!== false`,不看 `nodesDraggable`) |
  | `edgeStyle.effectiveAnimated` | `conn.animated` | 已改 `flagOf` |
  | `edgeStyle.computeConnStyle` | `conn.edgeDasharray` | 已改 `isGiven`(`''` 為實線,仍為有給) |
  | `subflowScene.ownZ` | `node.style.zIndex`、`['z-index']` | 已改 `isGiven` |
  | `node.connectable` | — | 不改:以 `=== false` 判定,`null` 即未給(可連),已符合 |
  | `edgeMarker`(色、型別)、`EdgeWrapper.markerStraightInvalid`、`NodeWrapper` 之外圍角錨點、`settingsForm`、`nodeStyle` 之把手、`subflowTree`、`groupModel` | 各欄 | 不改:原已同時判 `null` |
  | `NodeWrapper`、`EdgeWrapper` 之 ghost 寬高,`setViewport` 之參數,`onCanvasPinch`、`crossedThreshold` 等 | 不是資料欄位 | 不改:內部量或方法之參數 |

- **盤點**:`git grep -nE "[!=]== undefined" -- src/js src/components`(命中須屬上表之「不改」或 `isGiven` 本身);`git grep -nE "isGiven\(|flagOf\(" -- src`
- **測試**:`unit-null-fields` U1、U2.

### R6.5 顯示文字之數字一律以其文字顯示(2026-12-31)

- **規則**:`node.name`、`conn.name`、`description`、`group.name` 之顯示與「有無內容」之判定一律經 `dataFields.textOf`(數字 → `String`,故 `0` 顯示 `0`;其餘空值為 `''`,不顯示),模板不得以 `v-if="conn.name"` 直接判原值(`0` 為假).群組名稱只收字串與數字,其餘型別為 `''`(原規則).
- **站點全集**:`NodeWrapper`、`EdgeWrapper` 之 computed `nameText`、`descriptionText`(標籤、資訊 popup、popup 有無內容);`groupModel.buildGroupModel` 之 `name`(頁籤、收合框).節點本體與框頭以 `{{ node.name }}` 直接輸出,`0` 原已顯示;設定表單經 `settingsForm.effectiveField`,`0` 原已顯示.
- **盤點**:`git grep -nE "\.(name|description)\b" -- src/components src/js/groupModel.mjs`(條件判斷者須為 `nameText`／`descriptionText`)
- **測試**:`unit-null-fields` U3;`unit-group-model` M1.

### R6.3 內部嚴格判定之站點表(只對「輸入未經 R6.1 / R6.2 檢測之內部量」保留;逐站理由)

規則:內部量(DOM 量得之尺寸、已檢測之 opt 值再傳入之內部純函式、識別字、幾何運算之中間值)之 `typeof x === 'number' && isFinite(x)` 為**型別防線**,不是對使用端輸入之檢測——不接受數字字串(字串不是量測值)、無效即退為預設或略過該項(fail-closed,不拋錯);凡使用端可傳入之數值,依 R6.2.

| 站點(函式) | 輸入來源 | 嚴格判定之理由 |
|---|---|---|
| `viewport.mjs`:`nodesBounds`、`resolveContainerSize`、`resolvePadding`、`computeFitView` 之 `isFinite` / `ok` | 節點包絡(量測)、容器尺寸、已解析之 `fitViewPadding` 與 `zoomMax` | 輸入皆為內部算出之量或已檢測之值;無效即回 `null` 或退回該軸之預設(不套用視口),不使視口成 `NaN` |
| `dataFields.mjs`:`pxSize`(`geometry.resolveNodeSize`、`NodeWrapper.onResizeStart`、`WFlowVue.subflowScene` 共用;2026-12-27 由 `geometry` 之 `pos` 與 `WFlowVue` 之 `declared` 併為一份) | 節點資料之 `width` / `height`、量測值 | 只有正的有限**數值**才是已知之 px 尺寸;字串寬高為 CSS 長度(如 `'50%'`、`'200'`),無 DOM 即不可解,改取量測值或預設,不得轉為數字(縮放之起始尺寸原以 `node.width` 直接運算而寫回 `NaN`、`'2005'`) |
| `NodeWrapper.wrapperStyle`、`NodeBody` 之 `node.width` / `height` | 節點資料 | CSS 直通:數值加 `px`、字串照寫,不作運算,故不經 `pxSize` |
| `nodeStyle.mjs`:`sizePx`、`len`、`half` | 節點資料之宣告尺寸(數值或 `'NNpx'`) | 無單位之數字字串**刻意無效**(不是 CSS 長度);由 `sizePx` 單一判定 |
| `groupModel.mjs`:`modeWidth` | `resolveNodeSize` 之輸出(內部) | 眾數只統計正的有限值(字級改經 `dataFields.fontSizeOf`,R6.2) |
| `groupStyle.mjs`:`groupLineDash` 之線寬與虛線陣列 | 已檢測之 `groupsLineWidth` / `groupsLineStyle` | 內部純函式之邊界防禦(退為 1 與實線);以直接餵無效值之單元測試守住 |
| `avoidRouting.mjs`:`fin` | 節點矩形(量測與位置之導出量) | 非有限之矩形不當障礙(退為不避障),避免 `NaN` 汙染路徑 |
| `elementId.mjs`:`idKey`、`mapKey` | 元素 id | id 是識別字不是數量:有限數值轉字串為鍵,`NaN` / `Infinity` 為無效 id;不得用 `isenum`(`'0x10'` 等字串為合法 id) |
| `subflowScene.mjs`:層數、裁切界、`shift` 之 `Number(…)` / `isFinite` | 場景建構之內部量(深度、常數) | 無效者略過該項(不加寬),不影響繪製結果;`ownZNumber` 已經 `isenum`.`curvature` 與節點位置原在此自行判定(`Number(c.curvature)`、`num()`,字串座標讀為 0),2026-12-27 改經 `dataFields`(R6.2) |
| `WFlowVue.vue`:`onCanvasPinch` 之 `scale`、`Number(maxZoom)` / `Number(duration)` / `Number(k)` | 觸控手勢量測之縮放比、`isenum` / `iseint` 已檢測之值 | 前者為量測之防線;後三者為檢測後之轉換(檢測過之值即所用之值) |
| `dataFields.mjs`:`textOf` 之 `typeof v === 'number'`、`limitCoord` 之 `Number.isNaN` | 顯示文字欄位;路徑計算之座標(已檢測者之運算結果) | 前者只決定是否轉為文字,不作運算(R6.5);後者為輸出恆為有限數之防線(R14.8) |
| `stepRouting.mjs`:`calculateStepPoints` 結果之 `isFinite` | 內部之點列 | 比例溢位者走後備路徑(R14.8) |
| `viewport.mjs`:`clampZoom` 之 `current > 0`、`lerpZoom` 之 `z > 0`、`floorZoom` 之比較 | 視口之當前倍率、內插之中間值、將寫入視口之倍率(已檢測或 `setViewport` 之呼叫端自負) | 內部量;保證倍率恆為正(R6.2〈倍率恆為正〉) |
| `BackgroundLayer.vue`:`hasPattern` 之 `scaledGap > 0` | 已檢測之格距 × 倍率 | 格距 0 為合法之「不畫圖樣」,以此避免偏移之 0 除 |
| `settingsForm.mjs`:`parseNumberInput` 之 `Number(val)`、色碼 `isFinite` | 已經 `isenum` 之輸入、色碼剖析之中間值 | 轉換在檢測之後;色碼為內部剖析 |
| `dataFields.mjs`:`coordOf`、`fontSizeOf`、`edgeWidthOf`、`markerSizeOf`、`curvatureOf`、`connOffsetOf`,`edgePath.mjs`:`straightOffset`、`parseWaypoints` 之 `Number(…)` | 已經 `isenum` 之值 | 檢測後之轉換 |
| `resolveOpt.mjs`:`toPoint`、`readSpec` 之 `Number(…)` | 已經 `isenum` 之值 | 檢測後之轉換 |

---

## 8. 已知限制(設計限制,刻意不做)

| 項目 | 依據 |
|---|---|
| 觸控裝置不支援複選/框選(啟動條件是實體鍵盤之複選鍵) | 業主裁定 2026-09-21;註解在 `WFlowVue` 之 `isBoxSelectActive` |
| 色票面板內之文字不可覆寫:模式頁籤 `RGBA` / `HSVA`、通道標籤 `R` `G` `B` `A` / `H` `S` `V` `A`(確認鈕可,經 R4.4 之 `colorConfirm`) | 屬上游 `w-component-vue` 之 `WColorSelectInput`(寫死於 template 與 `methodSelect`);`WColorSelect` 之文字類 prop 只有 `btnText` |
| 下拉元件之 `Loading...` / `No results` / `Searching...` 不可覆寫 | 上游 `WTextSuggestCore` 之 prop 預設,`WTextSelect` 未透傳;本套件之選項為靜態清單且不過濾,實際不會出現 |
| 齒輪鈕與設定/資訊 popup 本身無可及名稱(無 `aria-label` / tooltip) | 補上即為可見 UI 變更(tooltip),未經裁示前不動;R4.4 只涵蓋表單內文字 |
| 長譯文使 popup 變寬或換行:欄位標籤為 label 之文字、群標題以 ellipsis 截斷、選項文字決定下拉寬 | 文字長度屬宿主責任;README 已註明 |
| `zoomOnScroll: false` 時滾輪仍被 `@wheel.prevent` 吃掉(既不縮放也不捲頁) | 既有行為,未經裁示前不改 |
| 圖台根為固定 px(`opt.width` / `opt.height`,預設 800×600),無 ResizeObserver | 宿主負責給尺寸;窄螢幕宿主須自行餵寬高 |
| 捏合只縮放、不同時平移:兩指整體移動時畫面不跟隨;錨點為開始時之兩指中點 | 契約 §8;R2.3 |
| 座標之絕對值超過 1e30 者,連線路徑與裁切以 1e30 計,與節點之位置(CSS `transform`,不在此限)錯開 | R14.8;瀏覽器以單精度存路徑座標,超過者無法表示 |
| 展開之框彼此重疊者,裁切之元素數隨重疊之對數增加;路徑字串之長度隨框數平方成長(200 個不重疊之框合計約 450 萬字元,改前約 660 萬) | R14.6〈元素數之上界〉:較高之框須保留矩形,該組不能與他組合併;每層之路徑須含全部較低層之洞.減少同時展開之框數即可 |
| 同一頁載入兩份 Vue 執行階段者,箭頭 marker、裁切、背景圖樣之 DOM id 可能同號 | R5.5;`_uid` 於同一份執行階段內唯一 |
| 子流程:拖曳框內子節點時框身與外部連線端點不即時重排(放開後更新) | 契約 §14.9 第 1 項;審計 §7(A 輪不修) |
| 子流程:外部連線不繞開展開之框(曲線、直線、step 皆不避障),框身蓋住其下之連線段 | 2026-12-10 C 輪已做(R14):step / smoothstep 避障,其餘上移不被框身遮住;本列保留為沿革 |
| 群組外框包含同層之展開框(設計事實) | 契約 §15.11 第 1 項;B 輪記錄,不修 |
| 群組:拖曳一般節點時外框不隨 ghost 即時更新(放開後更新) | 契約 §15.11 第 2 項;B 輪不修 |
| 群組:代理連線與外框不避障 | 2026-12-10 C 輪已做(R14.2):代理連線(step 者)避障;外框與收合框為障礙,本身不因連線移動(契約 §17.10 第 4 項) |
| 繞線:拖曳節點或框頭中不即時重算(放開後重算);曲線、直線、有轉折點者不避障(以上移保證不被框身遮住);避障路徑之間不互避、不避標籤;上移之連線可能被較高層之節點蓋住 | 契約 §17.10;R14.5 之判準與實測(契約 §17.7) |
| 圖層:連線經過框頭或四角鈕之段不繪製、不可點;四角鈕以樣式暫時隱藏時洞照留,齒輪淡出期間洞已撤;洞依場景之幾何(宿主樣式移動框時錯開);場景範圍(含曲線之伸出)逾 ±5 × 10⁵ 時大矩形隨之放大,逾約 ±10⁶ 後 Chromium 之繪製可能失準(±10⁷ 實測失準:洞內照畫,命中仍正確) | 契約 §17.10 第 7 項;R14.6 |
| `opt.nodesSubflowFrameCoversConns: true`:較低層之連線被框身蓋住之段看不到也點不到(路徑全在框身範圍內者整條看不到);框身經宿主樣式透明時透出而仍不可點 | 契約 §17.10 第 8 項;R14.7(使用端需求,Gitea #326) |

### 8.1 已知缺陷之處置紀錄

| 缺陷 | 處置 |
|---|---|
| `popupDirection` 為無效欄位(表單可改、`defNodePopupDirection` 可設,自初版起無任何消費端) | 2026-10-06 業主裁示實作 → R3.2;E2E-052 |
| `AppConnectivity.vue` 之 example / code 連結指向不存在之 `ex-AppExamConnectivity.html` | 2026-10-06 改為 `ex-AppConnectivity.html`(盤點:`git grep -n "ex-AppExam" -- src` 應為 0) |
| 連線設定 popup 無開啟方向欄位(節點有 popupDirection;不對稱) | 2026-10-06 業主裁示補齊 → R3.2(連線資料欄位 `conn.popupDirection`、`opt.defConnPopupDirection`、表單 `Advanced` 群、6 個文字鍵);E2E-053 |

---

## 9. 破壞性變更紀錄

| 首次進版之 commit(日期) | 變更 | 遷移 |
|---|---|---|
| 晚於 1.1.109 之版本(2026-12-31 實作) | ①刪除時資料無法以 JSON 複製(循環參照、BigInt)者整次不刪:公開方法仍以同一訊息拒絕,但節點與連線留在原處、不發事件(原已自陣列移除而不發 `elements-deleted`);刪除鍵與設定表單改為 `console.error` 一次(原為未處理之拒絕)(R11.10).②節點拖曳、四角縮放、轉折點拖曳放開時與開始時相同者不寫回、不發 `update:nodes`、`conn-settings-update`(原照發並改寫 `points`、`position` 之寫法)(R2.5).③`node.draggable`、`node.resizable`、`conn.animated`、`conn.edgeDasharray` 給 `null` 者取 `opt` 之預設(原為 `false` 或無此樣式)(R6.4);多選拖曳之成員依 `opt.nodesDraggable`(原只看 `node.draggable`).④名稱、說明為數字者以其文字顯示(`0` 原不顯示;群組之數字名稱原為空白)(R6.5).⑤`zoomMin` 大於 `zoomMax` 時以 `zoomMax` 為下界並告知一次(原停在 `zoomMin`)(R10.6).⑥捏合以開始時之兩指計算:錨點為開始時之中點(原為當下之中點),超過上下限後折返時倍率跟隨兩指之總比(原自上下限起逐步折返)(R2.3).⑦箭頭 marker 之 DOM id 加圖層元件之區分(原同規格者全頁同 id)(R5.5).⑧同一 id 換入不同節點者重新量測(原沿用前者之尺寸)(R13.3).有效輸入之路徑、樣式、場景、裁切與改前相同(純函式對拍 835,543 筆 0 不同) | 無相容層.①先移除該欄位再刪;②須在每次放開時得知者改聽 `node-drag-stop`、`conn-waypoint-end`;③要關閉者明給 `false`;⑦以 `url(#vue-flow__mk-…)` 自行引用本套件之 marker 者改用自己之 marker;README〈Breaking changes〉 |
| 1.1.106 之後之版本(2026-12-27 實作,契約 §18.3～§18.5、§4.1) | 資料欄位之單一讀法(R6.2):①`node.position` 之數字字串為數值(原以字串相接)、無效或缺漏為 0(原 `NaN` 或整圖拋錯),缺 `position` 之節點計入範圍、外框與繞線;拖曳與縮放寫回數值.②寬高為字串之節點縮放以量測值起算(原寫回 `NaN`、`'2005'`).③`conn.curvature` 無效(含 `null`、`''`)為 0.25(原 25px 之最小伸出、`NaN` 或以 `true` 為 1、`'0x10'` 為 16).④`node.fontSize`／`conn.fontSize` 無效取下一層(原 `14pxpx`).⑤`markerFromSize`／`markerToSize` 無效取 `defConn` 之值(原一律 10);設定表單顯示有效值.⑥`defOffset: 0` 為 0(原當成未給而為 24).⑦倍率恆為正:`zoomMin` 小於 1e-6 者(含 0)與 `panToNode` 之 `zoom` 小於 1e-6 者以 1e-6 計(原可為 0,其後視口 `NaN`).⑧`type` 為繼承之屬性名者以 `bezier` 繪製(原拋錯或不繪製).⑨格距 0 不輸出圖樣元素.⑩`opt.zoom`、`fitView`、`setViewport` 小於 1e-100 者以 1e-100 計.⑪非字串之邊型與彈窗方向(`['step']`、`['left']`)為 `bezier`、`right`;未知邊型之 class 為 `vue-flow__edge-bezier`,設定表單顯示 `bezier`;箭頭大小之表單值含 4～40 之夾限.⑫按放縮放把手而未移動者不改寬高、不發 `update:nodes`;縮放新增之寬高為反應式.⑬節點拖曳、縮放、轉折點拖曳期間宿主換入之節點換層或不存在者,放開時取消(契約 §5).有效數值輸入之輸出不變(新舊各函式 3000 次對拍 0 不同),⑥⑦⑨⑩ 除外 | 無相容層;要原 24 之出入段者不給 `defOffset` 或給 24;字級給數值或數字字串;README〈Breaking changes〉 |
| 未提交(2026-12-13 實作,契約 §18;跨套件「輸入參數之檢測機制」) | opt 之讀取與數值輸入改經 wsemi `getOptReader` / `isenum` / `iseint`(R6.1、R6.2):①`opt` 須為一般物件、只讀自有屬性(陣列、函式、類別實例、自訂原型之物件讀為空);②原 `defined`(非 `undefined` 即採用)與 `truthy`(真值即採用)型之鍵改依型別與值域檢測,給了而無效即取預設(`nodesDraggable: 0` 不再關閉拖曳;`zoom: 'abc'`、`zoomMax: 0`、`width: -1` 取預設;`0` 不再被 `truthy` 型吞掉而落到預設,`zoomMin: 0`、框線寬 0、間距 0 為有效);數字鍵接受十進位數字字串並轉為數值(`zoom: '2'` 為 2),`'0x10'` 無效(原 `groupsLineWidth: '0x10'` 讀為 16);③`defConnCreatingEdgeDasharray: ''` 為實線(原被取為預設 `'5 5'`);④設定表單之數字欄與轉折點座標無效時忽略(原 `'0x10'` 套用為 16、`'Infinity'` 夾為上限),轉折點任一座標無效則整批無效(連線改自動路由;原其餘點照用);⑤`conn.edgeWidth` / `node.edgeWidth` / `markerFromSize` / `markerToSize` / `node.zIndex` 無效者落回下一層或預設(原 `''`、`false`、`[]`、`null` 讀為 0,`true` 為 1,`'0x10'` 為 16;SVG 形狀之外框寬亦同);⑥`panToNode` 之 `opt.zoom` 須 > 0、`opt.duration` 須為 0 ~ 2147483647(無效取目前 zoom 與 400 毫秒;原 `duration: null` 即刻移動,現動畫;`Infinity` 不再使動畫懸置);`expandGroupsToLevel('1')` 現為有效;`deleteElements` / `expandSubflow` 之 `opt` 與 `fitView` 之 `opt` 同規則;⑦`getFlowData()` 等遇循環參照或 BigInt 之錯誤訊息改為可讀之說明(不含資料);⑧資料鍵 `opt.nodes` / `opt.conns` / `opt.groups` 同 ① 只讀一般物件 opt 之自有屬性(`readDataKey`;類別實例或繼承之鍵讀為空、不畫);⑨`node.zIndex` / `node.style.zIndex` 非數字(`[10001]`、`'auto'`、`'0x10'`)之 CSS `z-index` 改寫 0(`hostNodeZ`;原交給 CSS,與子流程之層序計算不一致);⑩展開子流程內連線之轉折點收十進位數字字串(原被丟棄而自動路由);⑪預設箭頭型別 / 色(`defConnMarker*`)`''` 為合法值、不告知.有效輸入 605 例之新舊 `resolveOpt` 輸出僅 ③ 一項不同;既有標準圖(97 張)0 改變(以 e2e 比對與檔案雜湊核對) | 無相容層;依 README〈Breaking changes〉逐項:布林鍵給真正之 `true` / `false`、數字鍵給數字或十進位數字字串、要即刻移動者 `duration: 0`、要實線者 `defConnCreatingEdgeDasharray: ''`;開 `opt.debug: true` 可見每個被取預設之鍵 |
| 未提交(2026-12-10 實作,Gitea #323 C 輪,主控裁示 B) | 連線之齒輪與轉折點不再受 `elementsSelectable` 約束(R13.2、契約 §17.9):旗標為 false 時齒輪顯示、可開設定 popup、發 `conn-settings-click`,轉折點可拖曳;選取仍不改.`EdgeWrapper` / `EdgeRenderer` 之內部 prop `interactive` 移除 | 要舊行為者設 `connsSettingsEnabled: false` 或 `locked: true`;README〈Breaking changes〉 |
| 未提交(2026-12-10 實作,Gitea #323 C 輪) | 有子流程或群組之圖:穿過同層節點、展開之框、收合框或無關之群組外框之 step / smoothstep 連線(無轉折點者,含代理連線)改走避障路徑;穿過較高層之框之連線改由較高層之連線容器繪製(不再被框身遮住).無階層之圖不變(R14.2) | 無選項;要固定路徑者給轉折點(`conn.points`,不改道);README〈Breaking changes〉 |
| 未提交(2026-12-10 實作,Gitea #323 B2 輪,裁示 F6) | 元素 id 一律以比對鍵(`String(id)`)比對(R13.1):`1` 與 `'1'` 為同一元素,於節點、連線、群組之 id,連線端點、`node.parent`、群組 `nodeIds`／`parent`,公開方法之 id 參數與 payload 之 id 集合一致;比對鍵重複或 id 無效之元素一律不繪製、不可引用(原先照繪、由陣列順序決定採用哪一份),每類告警一次且不含 id(原 `duplicate nodes id detected: <ids>`);使用者拖出之連線之 `from`／`to` 與 `connect-start` 之 `nodeId` 改為節點自身之 id(原為字串);`''` 與 `0` 為有效 id(`addConn` 與建線檢查不再視為缺漏);以內建屬性名為 id(`'constructor'` 等)不再使 Vue 報重複 key(Vue 自述可能導致更新錯誤;本輪測試只證得告警) | 以 `1` 與 `'1'` 區分兩元素者改用不同字面;依「保留第一個重複者」者改為 id 不重複;README〈Breaking changes〉 |
| 未提交(2026-12-10 實作,Gitea #323 B2 輪,裁示 F16) | `elementsSelectable: false` 只擋選取與啟用(R13.2):點擊、按住節點(拖曳前之選取)、框選、多選與 activate 皆不改選取;`node-click`／`conn-click`(含代理)照常發出.原先按住節點仍會選取 | 依「不可選取時不發 click」者改於宿主自行判斷;README〈Breaking changes〉 |
| 未提交(2026-12-09 實作,Gitea #323) | 移除節點與連線之 `deletable`(業主裁示):不再讀取;表單刪除鈕不再因它停用;`deleteElements` 等之 `'excluded'` 原因與結果、`elements-deleted` 之 `excluded` 欄位移除.刪除有子流程之節點連帶刪除子孫(閘門 payload 之 `nodes` 含子孫;`elements-deleted` 增 `descendants`).建線之 reason 增 `'different-level'` | 能否刪除改由 `opt.funConfirmDeleting` 決定(回非 `true` 即不刪);讀 `excluded` 者移除;README〈Breaking changes〉 |
| `267426a`(2026-08-31) | `markerStart*` / `markerEnd*` → `markerFrom*` / `markerTo*`(含 `opt.defConnMarker*`) | 鍵名替換,無相容層 |
| `267426a`(2026-08-31) | `markerStartColor` / `markerEndColor` → `markerFromFaceColor` / `markerToFaceColor`;另增 `markerFromEdgeColor` / `markerToEdgeColor` | 鍵名替換,無相容層 |
| `267426a`(2026-08-31) | 形狀 `'triangle'` → `'triangle-up'` | 值替換,無相容層 |
| 未提交(2026-10-06 實作) | 移除 `opt.settingsColorConfirmText`(兩表單共用一句),改為 `opt.nodesSettingsColorConfirmText` / `opt.connsSettingsColorConfirmText`(節點與連線分開命名).`nodesSettingsDeleteText` / `connsSettingsDeleteText` 鍵名不變 | 鍵名替換;給了舊鍵會 `console.warn` 一次點名兩個新鍵,但值不生效(非相容層);README〈Migration〉 |
| 未提交(2026-12-04 實作,Gitea #280) | 預設行為改變:bezier 連線有箭頭之端改為末段取直(`conn.markerStraight` / `opt.defConnMarkerStraight` 預設 `true`,R5.4);有箭頭之 bezier 路徑與標籤位置隨之改變.選項可關 | 要舊外觀者設 `opt.defConnMarkerStraight: false`;README〈Breaking changes〉 |
| 未提交(2026-12-04 實作,Gitea #281) | 預設行為改變:四角 slot 之錨點預設 `'arc'`(`opt.defNodeOuterCornerAnchor` / `node.outerCornerAnchor`,R10.5);矩形且圓角由本套件給之節點,四角區內移.無圓角、圓角未知或非矩形者位置不變 | 要舊位置者設 `opt.defNodeOuterCornerAnchor: 'box'`;README〈Breaking changes〉 |
| 未提交(2026-12-04 實作,Gitea #297) | 行為改變:四角 slot 之錨點改以外框線(中心線,距外緣 bw/2)為準(R10.5),`'arc'` 與 `'box'` 皆然;有外框之矩形節點,四角區每軸往內:直角(`'box'`、未給圓角)bw/2,圓角(`'arc'`,半徑 r ≥ bw/2)bw/(2√2)、r 更小者 bw/2 − r(1 − 1/√2)(預設外框 1px 為 0.5／0.35px).菱形、橢圓、三角(外框寬 0)、四邊區、節點尺寸、連線端點、`fitView`、框選不變 | 無選項可回外緣;須舊位置者由宿主以自身 CSS 位移角區內容;README〈Breaking changes〉 |
| 未提交(2026-12-04 實作,Gitea #278) | `fitView()` 回傳值由 `undefined` 改為布林(是否已套用或開始套用新視口);其餘為新增(`opt.defNodeBorderRadius`、`node.borderRadius`、`opt.nodesInfoPopupEnabled`、`opt.connsInfoPopupEnabled`、節點 scoped slot、`fitView` 第 2 參數),未給者外觀與行為不變 | 依賴回傳值為 `undefined` 者改判布林;不留相容層 |
| 未提交(2026-11-25 實作,排程第 632 項) | 無對外 API 或行為變更:僅 e2e 測試端——受管瀏覽器集中取得(`ensureE2eBrowser()`)、啟動不安裝;頁面不連 CDN(`createCdnLocal`;`devDependencies` 之 `w-package-tools-e2e` 升為 `^1.0.51`,連帶 `package-lock.json` 之 `wsemi` 由 1.9.74 升為 1.9.75〔滿足 `^1.9.74`,隨共用庫之相依帶入〕);`src`／`dist`／`public/index.html` 不動,標準圖 0 改變 | 不適用 |
| 未提交(2026-11-13 實作,排程第 442 項) | 無對外 API 或行為變更:僅 e2e 測試啟動瀏覽器改經 `w-playwright`(`devDependencies` 新增 `w-playwright ^1.0.1`;`test/tools/e2eLaunch.mjs`),`src`／`dist` 不動 | 不適用;`w-package-tools-e2e` 之 `launchChromium` 不再被本套件引用 |
| 未提交(2026-10-06 實作) | 連線表單 3 句寫死中文改為英文預設:轉折點 ＋ 鈕 `新增轉折點` → `Add Waypoint`、× 鈕 `移除此轉折點` → `Remove Waypoint`、空狀態 `無(自動路由)` → `None (auto-routed)` | 可見 UI 變更;要中文者設 `connsSettingsPointsAddBtnTooltip` / `PointsRemoveBtnTooltip` / `PointsTextEmpty`.標準圖僅 `flow-E2E-041-settings-groups-conn-path` 重產 |
