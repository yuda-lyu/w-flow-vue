# 規則帳本:節點、子流程、群組與元素 id

本檔為 `rulebook.md` 之分冊(2026-12-26 起,只搬移),總說明與〈分冊索引〉見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依〈分冊索引〉找到所在之檔.

## 10. 節點外觀、自訂區、資訊 popup 開關與視口動畫(2026-12-04,Gitea #278;契約 `spec/流程_互動契約.md` §13)

(節號接 §9,置於此處;§8、§9 之已知限制與破壞性變更紀錄仍在後.)

### R10.1 選配之外觀值:有給才寫行內樣式

- **規則**:新增之節點外觀選項,未給(或無效)時不得寫任何行內樣式或 CSS 變數——預設值由樣式表決定,使宿主自身之 CSS 與既有標準圖不受影響.圓角:`parseBorderRadius`(唯一解析)→ `nodeBorderRadius`(node → defNode,僅矩形,無則 null)→ `NodeWrapper.wrapperStyle`;`node.style` 給任一圓角(`hasStyleRadius`)即整組不寫;`--vf-node-bw` 只在有外圍區時注入.
- **單一擁有者**:`src/js/nodeStyle.mjs`(`parseBorderRadius` / `nodeBorderRadius` / `hasStyleRadius`).
- **盤點**:`git grep -nE "parseBorderRadius|nodeBorderRadius|hasStyleRadius|--vf-node-bw" -- src`(解析 2 呼叫端:`resolveDefNode`、`nodeBorderRadius`;寫入 1:`wrapperStyle`)
- **測試**:`unit-node-border-radius` R1~R5;E2E-054.
- **理由**:原型把預設 3px 寫成行內樣式,會蓋掉宿主 `.vue-flow__node.x { border-radius }` 之類既有 CSS(行內優先),即「未給新選項者外觀不變」不成立.

### R10.2 節點自訂區(scoped slot)

- **規則**:slot 鍵只定義於 `defaults.mjs`(`NODE_OUTER_REGIONS` 亦為渲染順序、`NODE_SLOT_KEYS`);函式組由 `WFlowVue.pickNodeSlotFns` 組成,各函式未變即沿用同一物件(下傳之 prop 參照穩定,不使全部節點重渲染);經 `SlotOutlet` 以函式 prop 渲染,不做條件式 slot 轉發.外圍區為節點根之直接子元素(在 `WPopup` trigger 之外),`z-index: 0`——低於四角縮放(1)、齒輪錨區(2)、連接點(3),宿主內容不得蓋住內建操作點;定位以節點盒(外接矩形)為準,不改節點實測尺寸.
- **盤點**:`git grep -nE "NODE_SLOT_KEYS|NODE_OUTER_REGIONS|pickNodeSlotFns|vue-flow__node-outer" -- src`;`git grep -n "z-index" -- src/components/nodes`
- **測試**:`unit-node-slots` S1~S5;E2E-055、E2E-056.
- **已知限制**:選取於 mousedown 即更新 scope.selected,slot 依之以 `v-if` / `:key` 換掉游標下元素時瀏覽器不發 `click`(2026-12-04 真瀏覽器探測:`mousedown` 目標被移除後只有 `mouseup`、無 `click`);寫明於 README 與契約,不改選取時機.
- **與圖層之 z-index 分屬兩層**(2026-12-10,Gitea #323 C 輪;契約 §17.6):上列 0／1／2／3 為**節點根之內**之疊序(節點根為定位且帶 z-index 時自成疊層脈絡,宿主內容蓋不到內建操作點);節點根本身之 z-index 為**節點之間**之疊序——第 0 層不設、照節點之 `zIndex`(與無階層時相同),第 k ≥ 1 層 = k × 10000 + 3 + `zIndex`(夾於 [−3, 9996],只在其層內比較).兩者不得混用:不得以加大節點內元素之 z-index 使其越過其他節點,亦不得以節點之 `zIndex` 改變節點內各區之次序.
- **盤點(圖層)**:`git grep -nE "SUBFLOW_LAYER_Z|subflowLayerZ\(|subflowNodeZ\(" -- src`(層之 z 只由 `subflowScene.mjs` 之 `SUBFLOW_LAYER_Z` 定義;節點之夾值只經 `subflowNodeZ`).
- **測試(圖層)**:`unit-scene-routing` W4(第 0 層不夾值、第 1 層夾值)、W8(第 0 層之 `zIndex` 逾 9996 與低於 −3 者亦不夾值,外審補案);E2E-076.

### R10.3 資訊 popup 開啟入口一律經 `elementPopups` 之開關

- **規則**:任何開啟資訊 popup 之路徑都須受 `infoEnabled` 約束:`requestInfoPopup`(含延後開啟)、`openInfoPopup`(公開 API 與 `panToNode`);改為 false 之 watcher 取消延後並關閉已開者.
- **盤點**:`git grep -n "infoPopupShow = true" -- src` 恰 3 處(`elementPopups` 之 `requestInfoPopup`、`deferInfoPopup`、`openInfoPopup`),新增第 4 處須同受開關約束.
- **測試**:`unit-info-popup-enabled` P1~P5.

### R10.4 視口動畫與 fit 續行

- **規則**:視口動畫一律經 `animateViewportTo`(`fitView` 與 `panToNode` 共用);任何使用者手勢或程式之視口操作(動畫、手勢、銷毀)一律先 `cancelViewportAnimation`(其同時清 `_fitAnim`).`fitView` 之動畫中尺寸改變:保留 `_fitAnim` 並於下一 tick 續行,續行前核對 `_fitAnim` 仍是同一物件(被他操作取代即作罷);`setViewport`(公開方法)不取消動畫(既有語意).
- **盤點**:`git grep -n "requestAnimationFrame\|cancelViewportAnimation()" -- src`(`requestAnimationFrame` 只在 `animateViewportTo`;`cancelViewportAnimation()` 呼叫 = watcher、beforeDestroy、捏合、滾輪、startPan、animateViewportTo、zoomAtCenter);`git grep -n "_fitAnim" -- src`
- **測試**:`unit-fitview-opt` F1~F5;E2E-057(動畫中改高;jsdom 之 rect 為 0,「即刻重算」與「下一 tick 重算」只有真瀏覽器分得出).

---

### R10.5 外圍四角區之錨點(2026-12-04,Gitea #281;契約 §13.2〈四角之錨點〉)

- **規則**:值域只定義於 `defaults.mjs`(`NODE_OUTER_CORNER_ANCHORS`;`NODE_DEFAULTS.outerCornerAnchor = 'arc'`);取值一律經 `nodeStyle.nodeOuterCornerAnchor`(node → defNode → `'arc'`,無效即回退上一層).`'arc'` 之內縮量只由 `outerCornerInsets` 算(圓角來源同 R10.1 之 `nodeBorderRadii`;`node.style` 給圓角、非矩形、兩層皆未給圓角即 null;半徑先經 `effectiveBorderRadii` 依 CSS 等比縮小,再減外框寬之半〔外框線之半徑,不小於 0〕後乘 `1 − 1/√2`;先縮放後減半,順序不可對調),只由 `outerCornerVars` 轉為 `--vf-node-oc-*`(只為有渲染之角區),只由 `NodeWrapper.wrapperStyle` 寫入(且只在有外圍區時呼叫).`'box'`、無角區、只有邊區、圓角未知時不寫任何變數(R10.1).**基準為外框線(中心線)**(2026-12-04,Gitea #297;原載「外框盒之直角角點／外緣之圓弧」→ 改):四角規則一律 `calc(var(--vf-node-oc-xx) − var(--vf-node-bw) / 2)`,`'box'` 與未寫變數時即外框線之直角角點(外框盒之角往內 bw/2);四邊規則仍為外緣(`100% + var(--vf-node-bw)`);外框寬只由 `wrapperStyle` 以 `nodeBorderWidth` 解析一次,同一值寫 `--vf-node-bw` 與傳入 `outerCornerVars`.樣式表於 `.vue-flow__node` 把四個變數重設為 0px(CSS 變數會繼承,避免巢狀圖台沿用外層).寬高經 `boxSide`:實測值(`offsetWidth` / `offsetHeight`)為準(宿主之 `max-width` 等可使外框盒異於宣告;與 `resolveNodeSize` 之「實測 → 宣告」同序),與宣告之 px 值(數值或帶 `px` 之字串;無單位字串 CSS 不採用)相差不足 1px 取宣告值,未量到取宣告值.無效值之告知見 R6.1;未渲染之元素不回報.
- **單一擁有者**:`src/js/nodeStyle.mjs`(`nodeBorderRadii` / `nodeOuterCornerAnchor` / `effectiveBorderRadii` / `outerCornerInsets` / `outerCornerVars` / `sizePx` / `boxSide`).
- **盤點**:`git grep -nE "outerCornerAnchor|OuterCornerAnchor|--vf-node-oc-|outerCornerVars|outerCornerInsets|effectiveBorderRadii" -- src`(寫入變數 1 處:`wrapperStyle`;讀變數與重設:`NodeWrapper.vue` 樣式表);`git grep -n "vf-node-bw" -- src/components/nodes/NodeWrapper.vue`(寫入 1:`wrapperStyle`;讀:樣式表 `.vue-flow__node-outer--*`)
- **站點全集與判準**(外框寬之基準):**已套(減半,中心線)** 四角區之 4 條 CSS 規則 × 2 軸 = 8 個 `calc`;**刻意不套(外緣,減整個外框寬)** 四邊區之 4 條規則(內容在節點外,貼齊外緣);**不涉**:齒輪錨點、四角縮放把手(本套件自己之操作點,以節點盒定位)、把手(`handlePlacementStyle` 以外緣)、連線端點與 `fitView`(以節點盒).
- **測試**:`unit-node-outer-corner` C1~C6;E2E-055(未給圓角之四角)、E2E-058(含 bw 0~4、半徑 ≤ bw/2、執行期改外框寬;量測容差 0.2px,須小於兩基準之差(直角每軸 bw/2、圓角每軸 bw/(2√2))——0.5px 分不出).
- **已知限制**:①圓角不由本套件給(樣式表 3px、宿主 CSS、`node.style`)時照 `'box'`(本套件不知其值);②菱形、橢圓、三角以外接矩形定位(與 R10.2 同);③設定表單與 `NODE_SETTING_KEYS` 不含此欄(同 `borderRadius`);④節點本體於右、下兩側超出內距盒約一個外框寬,右下角圓弧外約 1.5 倍外框寬內點擊仍命中節點(既有,與本選項無關);⑤實測值只在節點掛載與自身重渲染時更新(`reportDimensions`,連線端點亦依同一快取):百分比尺寸之節點若僅因外部佈局改變(如畫布改寬)而改變大小,內縮量與連線端點同樣停在舊值;⑥選取態之外框加粗(box-shadow ring 外擴 1px)不改變角區位置(避免角標隨選取跳動);⑦瀏覽器把非整數之外框寬取整(實測 headless shell:0.5 → 1、1.5 → 1,與 devicePixelRatio 無關),本套件以宣告值定位,偏差每軸小於 0.65px(半徑 14:`'box'` 0.25px、`'arc'` 約 0.33px);外框寬 1、2、3 時 ≤ 0.011px;⑧基準取宣告值不讀實際外框:宿主以 CSS／`node.style`(含覆寫內部變數 `--vf-node-bw`、`border-style: none`)改外框,或 `edgeWidth` 為瀏覽器不採用之值(負數、`Infinity`、帶多餘空白之字串)時角區偏離可見外框(四邊區與把手同).皆為 `edgeWidth` 欄位未驗值之既有行為,#297 以舊、新兩版 UMD 實測:改後偏差不大於改前(`-2` 2.5 → 1.5px、`'4 '` 3.5 → 1.5px、`border-style: none` 2 → 1px、`Infinity` 相同),未處理.

---

## 11. 子流程(`node.parent`)與連帶刪除(2026-12-09,Gitea #323 A 輪;契約 `spec/流程_互動契約.md` §14、§4.4)

(節號接 §10,置於此處.)

### R11.1 有效之樹只有一份,與輸入順序無關

- **規則**:`node.parent` 之解讀(懸空、自身、成環 → 最上層;環上全部節點皆最上層,順序無關)只由 `src/js/subflowTree.mjs` 之 `buildSubflowTree` 決定;場景、建線之層、連帶刪除之子孫一律經它(或其產物),不得各自走 `node.parent` 鏈.告知種類(`issues`:`dangling` / `cycle`)由它回傳,`WFlowVue` 經 `reportOptIssue` 每實例每類一則.
- **單一擁有者**:`subflowTree.mjs`(`buildSubflowTree` / `descendantIds` / `hasSubflow`).
- **盤點**:`git grep -nE "\.parent\b" -- src`(讀 `node.parent` 者只應在 `subflowTree.mjs`;其他命中須為樹之產物 `parentOf` 或非節點之 parent);`git grep -nE "buildSubflowTree\(|descendantIds\(" -- src`
- **測試**:`unit-subflow-tree`(含成環與懸空之輸入順序對調案).

### R11.2 預設路徑不建場景、不逐節點查祖先

- **規則**:未給任何有效之 `node.parent` 時,`buildSubflowScene` 回 `null`;`WFlowVue.viewNodes` / `viewConns` 即 `this.nodes` / `this.conns` 本身,`subflowScene` / `subflowInfo` 為 `null`(`NodeWrapper.subflow`、`EdgeWrapper.host` 皆 `null`),`viewInternals` 即 `nodeInternals`;子元件不得逐節點呼叫查找函式(場景以 Map 提供 `hostNode` / `hostConn`,O(1)).`EdgeRenderer` 第 0 層之根元素恆為 `<svg class="vue-flow__edges">`,第 k ≥ 1 層另以獨立之 `EdgeRenderer` 實例繪製(V4:根不換型,不使第 0 層之 EdgeWrapper 全數重建).
- **每個 NodeWrapper 之 prop 數不因本功能而逐項增加**(2026-12-09):四角鈕之設定與子流程之顯示文字(展開鈕啟用與角、齒輪之角、兩鈕提示、節點數文字)於 `WFlowVue` 併為一個物件 computed `nodeCornerUi`,經 `NodeRenderer` 之 `cornerUi` 傳給每個 `NodeWrapper` 再於其內展開;子流程資訊以 `subflowInfo`(以 id 之比對鍵為鍵之 `IdMap`,無子流程時 `null`;2026-12-09 外審 F9 後由物件改為 `Map`,`'__proto__'` 不與內建屬性相撞;2026-12-10 起依裁示 F6 改為 `IdMap`,數字 id 與同字面之字串 id 共用一格,R13.1)一個 prop 傳入.逐項下傳實測使 1600 節點之 `NodeRenderer` 重繪多約 25%(每個子元件多 6 個 prop 之比對與檢核);opt 未變時 `nodeCornerUi` 參照不變.對外之 opt 鍵仍一句一鍵(專案 `CLAUDE.md`〈opt 設計規範〉之內部傳遞例外).
- **單一擁有者**:`WFlowVue` computed `subflowScene`(唯一呼叫 `buildSubflowScene` 處);`WFlowVue` computed `nodeCornerUi`(四角與子流程文字之唯一組裝處).
- **盤點**:`git grep -nE "buildSubflowScene\(|subflowInfo|connHosts|viewInternals" -- src`;`git grep -nE "<div class=\"vue-flow__edges|vue-flow__edges--layer" -- src/components/edges`;`git grep -nE "cornerUi|subflowInfo|nodeCornerUi" -- src`(NodeRenderer 之 props 不得出現 `expandEnabled`、`expandCorner`、`settingsCorner` 等逐項鍵)
- **測試**:`unit-subflow-default-path`(結構守門:無子流程時 `subflowScene === null`、`subflowInfo === null`、`viewNodes === nodes`;**DOM 之守門** P7:節點根與連線 svg 去除註解與純空白文字節點後,與本功能前之傾印夾具 `test/jsons/subflow-default-path-dom.json` 逐字相同、每個節點根內之註解恰多 2 個(外審 C-F3;夾具由 HEAD 9ed35a4 之鏡像以同一 opt 掛載傾印,鑑別力以變異驗證);**效能之結構守門** P6:`NodeWrapper` / `NodeRenderer` 之 props 無逐項鍵、各 27 個(本功能前 25 + `cornerUi` + `subflow`/`subflowInfo`),與節點無關之重繪 `nodeCornerUi` 參照不變且 `NodeWrapper` 重渲染 0 次、選取一個節點只重渲染該節點;鑑別力以變異驗證:每次重繪給新之 `cornerUi` → 2 案紅,多下傳一個逐項 prop → 1 案紅).1600 節點之重繪耗時為一次性量測(量法同審計 §4.2:jsdom 掛載、`$forceUpdate` ×7 取中位數、`--maxWorkers=1`;jsdom 只看成長級數),不入測試(2026-12-09 外審 F7:原載「效能守門:比值上限」與實作不符,改為結構守門).

### R11.3 框由 NodeWrapper 直接繪製;框頭 = 節點、框身 = 畫布

- **規則**:展開之節點之畫面副本帶 `subflowFrame`(框之尺寸、框頭行、節點數、圖層),由同一個 `NodeWrapper` 繪出框頭(`.vue-flow__subflow-head`,即節點本體之事件)與框身(`.vue-flow__subflow-body`);`hitTest` 把 `.vue-flow__subflow-body` 歸為 `canvas`(先於 `node`),`NodeWrapper` 之 mousedown / mouseup / dblclick / contextmenu 對 canvas 命中不處理且不 `.stop`,使事件到達 `FlowCanvas`.框不回報實測尺寸(`reportDimensions` 略過),不顯示四角與連接點.展開鈕 / 收合鈕為 affordance(`hitTest` 之 `node-expand`),不代表宿主發 click 類事件.
- **單一擁有者**:畫面副本 `subflowScene.buildSubflowScene`;繪製 `NodeWrapper`(`subflowFrame` 分支)+ `NodeBody`(`frame` prop);命中 `hitTest.ORDER`.
- **盤點**:`git grep -nE "subflowFrame|subflow-body|subflow-head|node-expand" -- src`
- **測試**:`unit-subflow-component`;E2E-060、061、064.

### R11.4 交給宿主之物件為原物件;寫回以資料座標

- **規則**:凡由畫面副本出發之事件、slot、設定表單與寫回,於 `NodeWrapper` / `EdgeWrapper` 以 `hostNode`(`subflow.host`,由 `NodeRenderer` 依 `subflowInfo` 下傳)/ `hostConn`(`host`,由 `EdgeRenderer` 依 `connHosts` 即場景之 `connHostById` 下傳)換回 `opt.nodes` / `opt.conns` 內之原物件(無子流程或最上層者即原物件,不查找);拖曳、縮放之寫回以 `WFlowVue.toDataPosition(id, p)` 扣除場景之 `offsets`(框之內容原點;最上層原樣),轉折點以 `toDataPoints` 扣除 `connOffsets`(2026-12-09 外審 C-F4 更正:原載經 `hostNodeOf` / `hostConnOf` 與 `viewOffsetOf`,前二者實無呼叫端、後者不存在,已移除前二者).
- **盤點**:`git grep -nE "hostNode\b|hostConn\b|subflowInfo|connHosts|toDataPosition|toDataPoints|offsets\.get" -- src/components`
- **測試**:`unit-subflow-component`(原物件、寫回座標);E2E-062.

### R11.5 同層才連線;`different-level` 只在有子流程時判定

- **規則**:`connectPolicy.assessGraphConnection` 收 `levelOf`(節點 id → 有效 parent;無子流程時不傳),兩端不同層即 `different-level`,位置在 `missing-node` 之後、`duplicate` 之前;場景不畫跨層連線並告知一次.
- **盤點**:`git grep -nE "different-level|levelOf" -- src`
- **測試**:`unit-subflow-component`(C14:優先序 `missing-node` > `different-level` > `duplicate`、未給 `levelOf` 不判定、元件之 `connect-end` reason);E2E-065(2026-12-09 外審 C-F5 更正:原載 `unit-connect-policy`,該檔未含此案;優先序以 C14 直接呼叫 `assessGraphConnection` 驗).

### R11.6 連帶刪除:相鄰連線與子孫一律連帶;無 `deletable`

- **規則**:`graphMutation.previewDelete` 於直接指定之節點之外,依有效之樹加入其子孫(`subflowTree.descendantIds`)與子孫之相鄰連線;不看任何屬性(業主裁示 D1);閘門 payload 之 `nodes` 含子孫(直接指定者在前),`elements-deleted` 增 `descendants`.`deletable`(節點與連線)、`excluded`、`'excluded'` 原因與表單刪除鈕之停用一律不存在(業主裁示 2026-12-09,破壞性變更).
- **盤點**:`git grep -nE "deletable|excluded" -- src`(應為 0);`git grep -n "descendants" -- src/js/graphMutation.mjs src/components/WFlowVue.vue`
- **測試**:`unit-subflow-delete`、`unit-graph-mutation`、`unit-delete-api`、`unit-delete-confirm`;E2E-066.

### R11.7 場景改變:展開收合取消手勢並清理選取

- **規則**:展開集合之唯一寫入點 `WFlowVue.setSubflowExpanded`(UI 鈕與公開方法共用):先 `cancelGesturesForSceneChange()`——WFlowVue 持有之手勢依上鎖同一政策取消,並對**全部** NodeWrapper 與 EdgeWrapper 呼叫 `cancelLocalGestures`(含尚未跨拖曳門檻之按住追蹤;上鎖時由 locked watcher 做同一件事,2026-12-09 外審 F12)——改狀態後剔除被隱藏之選取,發 `subflow-expand-change`,選取有變動即再發 `selection-change` 一次(V2).複選模式下展開/收合鈕隱藏(CSS)且 `onSubflowToggle` 不切換(外審 F11).縮放因場景改變而取消時,量測還原為縮放前之值(`_resizeInternals`,外審 F3).
- **盤點**:`git grep -nE "setSubflowExpanded\(|cancelGesturesForSceneChange|subflow-expand-change|_resizeInternals" -- src`
- **測試**:`unit-subflow-component`(V2;C15 之場景改變取消門檻前拖曳、複選不切換、縮放取消還原);E2E-067.

### R11.9 框之尺寸、框頭與遮蔽(2026-12-09 外審 B 修正)

- **規則**:①框之寬高:節點宣告之 `width` / `height` 優先於收合時之量測(`sizeOf(node, asFrame)` 之第二參數,外審 F13);②`node.dragHandle` 不套用於框,框頭整體可拖曳(外審 F2);③`covered`(被上層框蓋住而不收事件)比較 z:最上層節點之 `zIndex` 高於框者不算被蓋,同 z 依 DOM 順序(外審 F5);④子樹節點數 `counts` 為以 id 之比對鍵為鍵之 `IdMap`(外審 F1;2026-12-10 起依裁示 F6 由嚴格相等改為比對鍵,R13.1);⑤`getExpandedSubflowIds` 不列已無子節點者,`elements-deleted` 監聽器內呼叫亦然(外審 F8);⑥`upVisible`(`panToNode`、`fitView` 之 `nodeIds`)略過宿主隱藏(`node.hidden`)之祖先,祖先皆隱藏者取最近之隱藏祖先;目標自身所在層可見者為自身(外審 C-F2;spec §14.7).⑦框內之群組(2026-12-22,Gitea #388;契約 §14.3〈子內容〉、§15.11 第 8 項):框之子內容 = 該層可見節點(含展開子框之整框)∪ 該層各有效群組在**任一收合或展開組合**下之外框、頁籤、收合框;不讀收合狀態,由內而外計算.`subflowScene.mjs` 以選項 `levelExtentOf(parentId, rectOf)` 接收(不 import `groupModel.mjs`);`WFlowVue` 之 `subflowScene` 計算只在「有框內之層有群組」時傳入 `groupModel.groupLevelExtent`(沒有群組之層、無子流程、只有最上層群組者輸出與改前逐值相同).
- **盤點**:`git grep -nE "asFrame|dragHandle|zOf|counts|upVisible" -- src/js/subflowScene.mjs src/js/subflowTree.mjs src/components/WFlowVue.vue src/components/nodes/NodeWrapper.vue`;`git grep -nE "levelExtentOf|groupLevelExtent" -- src`(定義:`groupModel.mjs`;接收:`subflowScene.mjs`;唯一呼叫:`WFlowVue.vue`)
- **測試**:`unit-subflow-tree`(id 1 / '1' / '__proto__')、`unit-subflow-scene`(asFrame、covered 之 zIndex、upVisible 之宿主隱藏祖先)、`unit-subflow-component` C15、`unit-subflow-group-extent`(GE1～GE6;固定種子之隨機圖窮舉收合組合);E2E-060 之 A 端為框之邊中點且與收合時同邊(外審 F10);E2E-080、081(框內群組).

### R11.8 子流程之 opt 鍵

- **規則**:`nodesExpandEnabled`(`notFalse`)、`nodesExpandCorner`(`enum` 四角,預設 `'top-left'`)、`nodesSettingsCorner`(`enum` `'auto'` + 四角,預設 `'auto'`)、`funGetSubflowTitle`(`fn`)、文字 `nodesExpandBtnTooltip` / `nodesCollapseBtnTooltip` / `nodesSubflowCountText`(kind `text`;命名依 CLAUDE.md〈opt 設計規範〉:按鈕提示 `{對象}BtnTooltip`、文字 `{對象}Text`)皆登記於 `OPT_SPEC`;`CHECKED_PREFIXES` 加 `nodesExpand`、`nodesCollapse`、`nodesSubflow`;`enum` 值域外依 §12 第 7 項告知.四角值域只定義於 `defaults.NODE_CORNERS`.
- **盤點**:`git grep -nE "nodesExpand|nodesCollapse|nodesSubflow|nodesSettingsCorner|NODE_CORNERS" -- src`
- **測試**:`unit-resolve-opt`、`unit-settings-texts`(文字鍵集合含子流程 3 鍵)、`unit-subflow-component`.

---

## 12. 群組(`opt.groups`)(2026-12-09,Gitea #323 B 輪;契約 `spec/流程_互動契約.md` §15、§4.4、§13.4)

### R12.1 有效之群組樹只有一份,收斂與輸入順序無關

- **規則**:`opt.groups` 之解讀(id 無效或重複 → 全部略過;節點屬多個群組 → 不屬任何群組;直屬節點跨層 → 整個群組略過;`parent` 懸空或成環 → 最上層、環上全部;與上層群組不同層 → 最上層;無節點者不繪製)只由 `src/js/groupModel.mjs` 之 `buildGroupModel(groups, nodes, levelOf)` 決定;群組 id、`nodeIds`、`parent` 與節點 id 依比對鍵(R13.1;`1` 與 `'1'` 為同一群組,並存即 ① 全部略過;2026-12-10 改,原載「`Map`(id 嚴格相等)」),以 `IdMap` 預建子群組表,判層與收斂為 O(G + M)(G 群組數、M 成員數),不得逐群組線性搜尋(原補丁為 O(G²·d));各群組之 `leaves`(含子孫群組之節點)為輸出,其總長為 Σ(各節點之群組深度)(深鏈且每層皆有節點者為平方級),判層與輸出為遞迴,巢狀深度受呼叫堆疊限制(契約 §15.11 第 7 項;2026-12-09 外審 F19 更正原載「解析為 O(G + M)」之範圍).告知種類由它回傳(`issues`),`WFlowVue` 經 `warnOptIssues` 每實例每類一則.
- **單一擁有者**:`groupModel.mjs`(`hasGroups` / `buildGroupModel`).
- **盤點**:`git grep -nE "\.nodeIds\b|opt\.groups|\.groups\b" -- src`(讀 `group.nodeIds` 者只應在 `groupModel.mjs` 與刪除清理 `graphMutation.cleanGroupNodeIds`);`git grep -nE "buildGroupModel\(|buildGroupLayout\(" -- src`
- **測試**:`unit-group-model`(五類收斂各含輸入順序對調案、深度、層;M1 之 `1` 與 `'1'` 並存全部略過、`nodeIds` 之 `1` 指 `'1'`、`parent` `'7'` 指 `7`).

### R12.2 群組之版面與代理連線;樣式不入模型

- **規則**:`buildGroupLayout(model, collapsedIds, env)` 由模型、收合集合與畫面矩形算出外框、頁籤、收合框、被隱藏之節點與連線、代理連線(同一對端點併為一條,`connIds` 列全部底層連線,D4);**與處理順序無關之三點**(2026-12-09 外審 F1、F3、F4、F5):①收合群組之成員之子流程子孫(`covered`)不以其他群組繪製外框或收合框、不被其他群組改接(端點由最外層之收合框代之);②宿主隱藏之節點不改接、宿主隱藏之連線不參與代理;③合成 id(代理、收合框)遇宿主已用者跳號(`env.conns`、`env.nodeById`);**只讀幾何鍵**(`groupsTitleFontSize`、`groupsTitlePosition`、`groupsBoxWidth`、`groupsBoxHeight`);色與線樣式只由 `GroupLayer.vue` 經 `groupStyle` 讀取,改色不重算模型、版面與子流程之場景;**外框、收合框、頁籤之算法只有一份**(`outlineRectOf` / `boxRectOf` / `withTab`),`buildGroupLayout` 與子流程框之範圍 `groupLevelExtent` 共用,`subflowScene.mjs` 不另寫常數(框內之層有群組時,上列幾何鍵另使子流程之場景重算;2026-12-22,Gitea #388);`groupsLineStyle` 只套外框,收合框為節點之替身,框線恆為實線(色、寬同外框;2026-12-09 外審 C-F4 補記).共用常數(`GROUP_TITLE_POSITIONS`、`NODE_CORNERS`)只定義於 `defaults.mjs` 一次;矩形一律經 `rect.mjs`(`bboxOf` / `growRect`;兩矩形之聯集即 `bboxOf([a, b])`,`groupModel` 內之 `unionOf` 為其別名,不另設 `unionRect`;2026-12-09 外審 C-F8 更正原載 `unionRect`);節點尺寸只經 `geometry.resolveNodeSize`(子流程之場景另有 `sizeOf`,群組沿用場景之 `rects`,不另算).
- **單一擁有者**:`groupModel.buildGroupLayout`(版面)、`WFlowVue` computed `groupLayout`(唯一呼叫處)、`GroupLayer.vue`(繪製);框內群組之範圍 `groupModel.groupLevelExtent`(見 R11.9 ⑦).
- **盤點**:`git grep -nE "buildGroupLayout\(|groupLayout|groupStyle|GROUP_TITLE_POSITIONS|NODE_CORNERS" -- src`;`git grep -nE "groupsLine|groupsTitleColor|groupsTitleBorderColor|groupsTitleBackgroundColor|groupsBackgroundColor|groupsBoxBackgroundColor|groupsBoxTextColor" -- src/js/groupModel.mjs`(應為 0)
- **測試**:`unit-group-scene`(GS7 為上列三點,各含順序對調);`unit-group-component`(改色不使 `groupLayout` / `subflowScene` 重算——限宿主原地改鍵;以新 `opt` 物件抽換時重建,契約 §15.11 第 5 項;K13 窄收合框不顯示節點數文字).

### R12.3 代理連線不可選取、不可刪除、不入框選;`conn-click` 照發

- **規則**:代理連線帶 `groupProxy: true` 與 `connIds`;**身分只以 `groupModel.isGroupProxy(c)` 判定**(`WeakSet` 記版面所建之物件;宿主之連線資料自帶 `groupProxy` 欄位者仍為一般連線,2026-12-09 外審 F18);`openConnInfoPopup(代理之 id)` 回 `false`(F17);`EdgeWrapper` 對其不顯示齒輪、轉折點、資訊 popup,不發 `conn-activate`;`WFlowVue.onConnClick` 對其不改選取,`conn-click` / `conn-double-click` / `conn-context-menu` / `conn-mouseenter|leave` 之 payload 加 `proxy: true` 與 `connIds`.框選只看節點,收合中之成員與收合框不入框選.
- **盤點**:`git grep -nE "groupProxy|connIds|isGroupProxy" -- src`(讀 `.groupProxy` 判身分者應為 0;只在 `groupModel.mjs` 建立時寫入)
- **測試**:`unit-group-component`(V1:多條底層連線不只留第一條、點擊不選取;K13:資訊 popup API、宿主資料帶 `groupProxy`);`unit-group-scene` GS7(`isGroupProxy`);E2E-069(含「無可見之 popup 容器」).

### R12.4 頁籤為 affordance:不 `.stop`,不代表畫布

- **規則**:頁籤之元素為 `.vue-flow__group-tab`,`hitTest` 歸為 `group-tab`(AFFORDANCE),畫布層之平移、框選、`pane-click`、`canvas-dblclick`、`pane-context-menu` 皆不處理;頁籤不得 `@mousedown.stop`(R3.1:讓 window 之 WPopup 互斥照常).收合框 `.vue-flow__group-box` 歸為 `canvas`.
- **盤點**:`git grep -nE "group-tab|group-box" -- src`;`git grep -nE "@mousedown\.stop|@pointerdown\.stop" -- src`(站點全集仍只有 Handle 與 NodeBody 四角)
- **測試**:`unit-group-component`(R3.1:頁籤 mousedown 冒泡至 window;不平移、不清選取).

### R12.5 收合集合之唯一寫入點與選取清理

- **規則**:`collapsedIds` 之唯一寫入點 `WFlowVue._setCollapsedGroupIds`(頁籤與五個公開方法共用;內部方法以底線前綴,不列 README 之公開方法表):取消手勢 → 寫入 → 剔除被隱藏之選取(節點與底層連線)→ 發 `group-expand-change`(`{ collapsedIds, changed }`)→ 選取有變動才發 `selection-change`.公開方法之必填參數型別不符回 `false`.集合以非預設狀態命名(子流程 `expandedIds`、群組 `collapsedIds`).**寫入點以外之兩條清理路徑**(2026-12-09 外審 F2、F7):①宿主改動 `opt.groups` 或節點而使選取被收合 → `groupLayout` 之 watcher 經 `pruneSelectionForGroups` 移除並發 `selection-change`;②失效群組之剔除只經 `_pruneCollapsedGroups`(`groupModel` watcher 與刪除後於 `elements-deleted` 之前同步呼叫共用).
- **盤點**:`git grep -nE "_setCollapsedGroupIds\(|_pruneCollapsedGroups\(|pruneSelectionForGroups\(|group-expand-change|groupCollapsed" -- src`
- **測試**:`unit-group-component`(K5、K13).

### R12.6 刪除後就地清理 `nodeIds`(D3)

- **規則**:`runDelete` 實際刪除節點後,`graphMutation.cleanGroupNodeIds(groups, deletedIds)` 就地移除各群組 `nodeIds` 內被刪之 id,回傳 `[{ id, nodeIds }]` 併入 `elements-deleted.groups`;群組本身不移除.**先記錄全部群組之移除再移除**(多個群組共用同一個 `nodeIds` 陣列時各列一筆,2026-12-09 外審 F10).
- **盤點**:`git grep -nE "cleanGroupNodeIds" -- src`
- **測試**:`unit-group-component`(D3;K13 共用陣列與順序對調);E2E-071.

### R12.7 fitView 含群組之外框與頁籤(D2)

- **規則**:`applyFit` 之範圍 = 節點範圍 ∪ `groupLayout` 之裝飾矩形(外框 + 頁籤、收合框 + 頁籤);給 `nodeIds` 時展開之群組只在全部成員皆在其內時納入,因收合而不可見之節點以最外層收合框代之.
- **盤點**:`git grep -nE "withGroupDecor|repOfNode|\.decor\b" -- src`(`applyFit` 之範圍只經 `withGroupDecor`;2026-12-09 外審 C-F8 更正原載之盤點字串 `groupDecorRects|decorRects`,實作無此名)
- **測試**:`unit-group-component`(D2);E2E-070.

### R12.8 群組之 opt 鍵

- **規則**:樣式 13 鍵與文字 3 鍵(`groupsExpandBtnTooltip` / `groupsCollapseBtnTooltip` / `groupsCountText`,kind `text`,`{name}` / `{n}` 佔位)皆登記於 `OPT_SPEC`、逐鍵 computed;數值鍵(kind `num`:有效數字,含數字字串;附下限)、色鍵(kind `color`:非空字串)、`groupsLineStyle`(kind `lineStyle`)、`groupsTitlePosition`(`enum`)、`groupsBoxWidth`(`'auto'` 或正數)之值域外由 `collectOptIssues` 依 §12 第 7 項告知;`CHECKED_PREFIXES` 加 `groups`(資料鍵 `groups` 除外);`opt.groups` 非陣列告知一次.預設文字只定義於 `OPT_SPEC`(R4.4).不另設 `GROUP_STYLE_*` 平行機制.
- **盤點**:`git grep -nE "groups[A-Z][A-Za-z]+" -- src/js/resolveOpt.mjs`;`node --input-type=module -e "const r=await import('./src/js/resolveOpt.mjs');console.log(Object.keys(r.OPT_SPEC).filter(k=>k.startsWith('groups')).length)"`(應為 16)
- **測試**:`unit-resolve-opt`、`unit-settings-texts`、`unit-group-component`(V3:數字字串).

### R12.9 預設路徑不建群組

- **規則**:未給 `opt.groups` 或為空陣列時 `groupModel` / `groupLayout` 為 `null`,不渲染任何 `vue-flow__groups` 元素;R11.2 之結構守門(P6、P7)照舊.
- **盤點**:`git grep -nE "groupModel|groupLayout" -- src/components/WFlowVue.vue`
- **測試**:`unit-subflow-default-path` P6、P7(不變);`unit-group-component`(預設路徑);`unit-subflow-keeps-features`(場景 S0~S4 × 既有功能:節點之點擊、拖曳、縮放、雙擊開設定、資訊 popup、右鍵、移入移出、上鎖、建線、框選、刪除鍵、`panToNode`(F1~F12),連線之點擊、雙擊開設定、右鍵(C1~C3 起);於帶子流程／群組之圖中對畫面上看得到之每個節點與連線逐一驗,群組收合時只驗群組外者).

### R12.10 `nodeInternals` 以 id 之比對鍵為鍵(`IdMap`)

- **規則**:節點之量測尺寸 `WFlowVue.nodeInternals` 為 `IdMap`(`Map` 之子類,以比對鍵為鍵,R13.1:`1` 與 `'1'` 共用一格,迭代交出節點之原值;2026-12-10 改,原載「`Map`,id 嚴格相等,`1` 與 `'1'` 不共用一格」——有效節點之比對鍵唯一,不再有兩節點爭一格);結構變動(新增、刪除)以新 `IdMap` 取代(`new IdMap(舊表)` 保留原值),既有項之尺寸更新取代該項;讀取一律 `.get(id)` 或 `geometry.internalsOf`.下游 `EdgeRenderer` / `EdgeWrapper` / `geometry.getOverlappingNodes` / `viewport.nodesBounds` / `stepRouting` / `edgePath` 皆收 `Map`(含 `IdMap`).
- **盤點**:`git grep -nE "nodeInternals\[|internals\[|ni\[" -- src`(應為 0);`git grep -nE "nodeInternals(: |\s*=\s*)new " -- src/components/WFlowVue.vue`(皆為 `IdMap`)
- **測試**:`unit-group-component` K9(以 `1` 或 `'1'` 寫入同一格、`fitView` 以最後寫入者、鍵為原值);`unit-WFlowVue-features`〈updateNodeInternals〉.

---

## 13. 元素 id 之比對(2026-12-10,Gitea #323 B 輪後續,主控裁示 F6 = A;契約 `spec/流程_互動契約.md` §16)

### R13.1 元素 id 一律以比對鍵比對,單一來源 `elementId.mjs`

- **規則**:①元素 id(節點、連線、群組)為字串或有限數值;比對鍵:字串為其本身、有限數值為 `String(id)`,其他無比對鍵.②id 之比較只用 `sameId` / `includesId` / `indexOfId` / `hasId`;以 id 為鍵之表只用 `IdMap` / `IdSet`(迭代交出首次寫入之原值)或 `idTable()`(無原型之物件,屬性名即比對鍵);不得以 `===`、原生 `Map` / `Set`、`Array.prototype.includes` / `indexOf`、一般物件 `{}` 比對或索引元素 id.③全部入口同一定義:元素自身之 id、`conn.from` / `conn.to`、`node.parent`、`group.nodeIds` / `group.parent`、公開方法之 id 參數、DOM `data-id`(建線經 `canonicalEndpoint` 換回節點之原值)、拖曳與量測之暫存表、選取.④交給宿主之 id 為元素之原值;`requested` / `notFound` 為呼叫端所給之值(`uniqIds` 去重).⑤`opt.nodes` / `opt.conns` 只經 `effectiveElements`(`WFlowVue` computed `nodesEff` / `connsEff` → `nodes` / `conns`):非物件、無比對鍵、比對鍵重複者全部略過,與順序無關,無略過時回原陣列(§14.8 之參照不變);寫回宿主之陣列(`addConn` 之 push、`applyDelete`)用 `rawNodes` / `rawConns`;告知經 `warnOptIssues`(每實例每類一則,不含 id).⑥節點與連線清單之 Vue `key` 加前綴(`'n-'` / `'c-'`),群組圖層原已加前綴(Vue 2 以一般物件作 key 表).⑦`elementId.mjs` 為純函式,不依賴 Vue.
- **單一擁有者**:`src/js/elementId.mjs`(`idKey`、`isElementId`、`sameId`、`IdMap`、`IdSet`、`indexOfId`、`includesId`、`uniqIds`、`hasId`、`effectiveElements`、`indexById`、`idTable`).
- **站點全集與判準**(2026-12-10 盤點;已套):`WFlowVue.vue`(computed `nodesEff` / `connsEff` / `nodes` / `conns` / `rawNodes` / `rawConns` / `viewInternals` / `subflowInfo` / `groupNodeById`;data `nodeInternals` / `dragPositions`;methods `nodeById` / `connById` / `addConn` / `updateNodeInternals` / `onNodeResizeCancel` / `onNodeDragPrepare` / `onNodeDragStart` / `onNodeClick` / `onNodeActivate` / `onConnActivate` / `canonicalEndpoint` / `runDelete` / `cleanupAfterDelete` / `getSelectedElements` / `applyFit` / `withGroupDecor` / `openConnInfoPopup` / 子流程與群組之公開方法 / `pruneSelectionForScene` / `isEffectiveGroup`)、`EdgeRenderer.vue`(`visibleNodeIds`、`nodeMap`、`isSelected`、`openConnInfoPopup`、`key`)、`NodeRenderer.vue`(`isSelected`、`openNodeInfoPopup`、`key`)、`GroupLayer.vue`(`keyOf`)、`subflowTree.mjs`、`subflowScene.mjs`、`groupModel.mjs`、`graphMutation.mjs`、`connectPolicy.mjs`.**刻意不套**(非元素 id):`WFlowVue` 之 `groupLayers` 之 `by`(圖層數字)、`allowedKeys.indexOf`(欄位鍵)、`withGroupDecor` 之 `boxIds` 與 `panToNode` 之 `b.id === bid`(收合框之合成 id,單一來源)、`canonicalEndpoint` 之 `n.id !== ep.nodeId`(決定是否換成原值,節點已以 `sameId` 找得)、`upVisible` 之 `id !== null`、`subflowScene` 之 `lv.id === null`(空值判斷)、`groupModel` 之 `takenConnIds` / `proxies` / `cnt`(合成 id 字串、寬度眾數)、`graphMutation.cleanGroupNodeIds` 之 `arrays`(陣列物件之身分)、`EdgeMarkerDefs` 之 `key`(箭頭規格之合成 id)、`EdgeRenderer` / `EdgeWrapper` 之 `nodeInternals` prop 預設 `new Map()`(只在單獨掛載時用;元件內一律傳 `IdMap`)、`geometry.internalsOf` 之一般物件路徑(外部呼叫,屬性名即 `String(id)`)、`Controls` / 表單之按鈕與欄位鍵、`FlowCanvas._ptrs`(pointer id).
- **盤點**:`git grep -nE "\.id\s*[!=]==|[!=]==\s*\w*\.id\b|new (Map|Set)\(|\.(indexOf|includes)\(" -- src`(命中只應為上列刻意不套者;2026-12-10 為 38 處,含非 id 之列舉值查表);`git grep -nE ":key=\"(node|conn)\.id\"" -- src`(應為 0);`git grep -nE "findDuplicateIds|warnDuplicateIds|_dupIdWarned" -- src`(應為 0).
- **外審 R1 之補正**(2026-12-10,同輪外審 13 條屬實,已套):⑧`update:nodes` / `update:conns` 與 `getFlowData` 交出宿主原陣列(`rawNodes` / `rawConns`,含被略過之項;`WFlowVue.vue` `emitNodesUpdate` / `emitConnsUpdate` / `getFlowData`),只讀取與繪製用有效清單;⑨`addConn` 之新 id 與重複檢查對 `rawConns`;群組收合框之合成 id 避開宿主全部節點 id(`groupModel` env `idTaken`,含被略過者)與全部連線(env `conns: rawConns`);⑩DOM 之 id 一律 `getAttribute('data-id')` 比字串(`handleDom.mjs`、`WFlowVue` 拖曳之擁有元素),不以 CSS 選擇器拼 id(引號、反斜線之 id 會使選擇器拋錯);空字串 `''` 為有效 id(以 `null` 判無);⑪建線之判定以 `canonicalEndpoint(_connectOrigin)` 取當下之原值(拖曳中宿主改寫起點 id 仍得正確結果);⑫`runDelete` 確認後之重算:`notFound` 合併確認前後兩次(確認期間被移除者以呼叫端原值列出),`cascades` / `descendants` 之 id 以 `IdMap` 換成確認後之原值;⑬`connectPolicy` 之層級比較與自連判定用 `sameId`;⑭`geometry.internalsOf` 收 `IdMap`、一般 `Map`(鍵以比對鍵逐一比較)與一般物件(只讀自有屬性).
- **測試**:`unit-element-id`(E1 比對鍵與 `IdMap` / `IdSet`;E2 端點;E3 `parent`;E4 群組;E5 公開方法;E6 數值 id 之拖曳建線;E7 拖曳寫回;E8 無效與重複 id 全部略過與告知、與順序無關;E9 內建屬性名之 id,含整批更換清單;R1 外審補正 11 案,對應上列 ⑧～⑭ 與 R13.2 之框選中途關旗標,各案先紅後綠);既有檔中原釘住嚴格相等之案改為本規則(`unit-subflow-tree`、`unit-subflow-scene`、`unit-subflow-component` C10 / C15、`unit-group-model` M1、`unit-group-scene` GS3、`unit-group-component` K9、`unit-graph-mutation` G10 / G11、`unit-delete-api` A13、`unit-connect-policy` P2).2026-12-10 變異補案(函式層之契約,直接呼叫該函式):`unit-element-id` E1「IdSet.clear; indexOfId / includesId / indexById 之界線」、`unit-connect-policy` P2「nodes 為 null / undefined」、`unit-group-model` M1「節點清單內之非物件之項」、`unit-subflow-tree`「成環時 parentOf 之鍵」.

### R13.2 `elementsSelectable=false` 只擋選取與 activate,事件照發

- **規則**(主控裁示 F16 = A;契約 §7):改選取之入口共 6 處——`onNodeDragPrepare`(按住節點,`selectNodesOnDrag`)、`onNodeClick`、`onConnClick`、`onNodeActivate`、`onConnActivate`、框選(`isBoxSelectActive`)——皆於旗標為 false 時不改選取、不發 `selection-change`(框選於放開時再判一次:拖曳中途旗標改為 false 者不套用框內選取,`endSelection`,外審 R1);`node-click` / `conn-click`(含代理連線,payload 帶 `proxy` 與 `connIds`)照發,次序同先前(有選取變動時先 `selection-change`).`isMultiSelectActive` 已含此旗標,不改.**連線之設定入口(齒輪、轉折點)不受此旗標約束**(2026-12-10,主控裁示 B,契約 §17.9;原載「連線之設定入口(`EdgeWrapper.interactive = elementsSelectable`)為既有行為,不在本規則」→ 改):只受 `locked`、`connsSettingsEnabled` 與代理連線約束,與節點之齒輪對稱;`EdgeWrapper` / `EdgeRenderer` 之 `interactive` prop 已移除;齒輪之 activate 經 `onConnActivate`,旗標為 false 即返回(不改選取).
- **盤點**:`git grep -nE "setSelectedNodes\(|setSelectedConns\(|selectedNodes\.push|elementsSelectable" -- src/components/WFlowVue.vue`(每個增加選取之寫入點前須有此旗標之守衛;清理類之寫入只減不增)
- **測試**:`unit-element-id` S1(點節點、點連線、代理連線、activate、旗標為 true 之對照;按住節點之選取由點節點案涵蓋,修前紅 `selectedNodes` 為 `['Q']`);`unit-multiselect-mode`、`unit-node-activate` A7(不變).
- **盤點(設定入口)**:`git grep -nE "interactive" -- src/components/edges`(應為 0;2026-12-10 為 0;`WFlowVue.vue` 之命中只有 `toggle-interactive` 事件與 `locked` 之說明,與本規則無關;`popupPolicy.canOpenSettings` 之 `interactive` 參數保留,連線傳入「非代理」);`git grep -nE "showWaypoints|canOpenSettings\(" -- src/components/edges/EdgeWrapper.vue`(轉折點與齒輪之條件只含 `locked`、`settingsEnabled`、`isProxy`).
- **測試(設定入口)**:`unit-conn-gear-lock`(K1～K5:旗標為 false 時齒輪、設定 popup、`conn-settings-click`、轉折點拖曳皆可用且選取不改;上鎖時皆不可用;代理連線無齒輪;K2 之 dblclick 模式單擊不開;K6:代理連線於 click 與 dblclick 模式皆無設定入口、不改選取、`conn-click` 照發一次,外審補案);E2E-077.

---
