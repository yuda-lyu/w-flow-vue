# 規則帳本:節點與元素 id

本檔為 `rulebook.md` 之分冊(2026-12-26 起,只搬移),總說明與〈分冊索引〉見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依〈分冊索引〉找到所在之檔.

本檔於 2026-12-30 續拆為 `rulebook_node.md`(本檔)、`rulebook_subflow.md`(只搬移,標題與內容不變);各條所在之檔見 `rulebook.md` 之索引,或以條號 Grep 本資料夾.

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

### R10.6 縮放之上下界矛盾時以 `zoomMax` 為準(2026-12-31;契約 §18.3)

- **規則**:`viewport.clampZoom` 之下界取 `Math.min(zoomMin, zoomMax)`,故滾輪、捏合、縮放鈕之結果恆不大於 `zoomMax`(原下界取 `zoomMin`:`zoomMin` 大於 `zoomMax` 時倍率停在 `zoomMin` 而超過 `zoomMax`;只給其一而與另一者之預設矛盾者亦同,如只給 `zoomMax: 0.4`).矛盾時由 `resolveOpt.collectOptIssues` 告知一次(`invalid opt.zoomMin: must be not greater than opt.zoomMax, using opt.zoomMax`,不含值);不拋錯、不對調.上下界不矛盾者結果不變.
- **單一擁有者**:`src/js/viewport.mjs` 之 `clampZoom`;告知 `src/js/resolveOpt.mjs` 之 `collectOptIssues`.
- **盤點**:`git grep -nE "clampZoom\(" -- src`(定義 1、呼叫 3:`WFlowVue` 之捏合、滾輪、`zoomAtCenter`);`git grep -nE "Math\.(min|max)\(.*(Min|Max)" -- src/js src/components`(其他成對之上下界:字級 `*FontSizeMin/Max` 只用於設定表單之夾限)
- **測試**:`unit-zoom-range` Z1～Z3.

### R10.5 外圍四角區之錨點(2026-12-04,Gitea #281;契約 §13.2〈四角之錨點〉)

- **規則**:值域只定義於 `defaults.mjs`(`NODE_OUTER_CORNER_ANCHORS`;`NODE_DEFAULTS.outerCornerAnchor = 'arc'`);取值一律經 `nodeStyle.nodeOuterCornerAnchor`(node → defNode → `'arc'`,無效即回退上一層).`'arc'` 之內縮量只由 `outerCornerInsets` 算(圓角來源同 R10.1 之 `nodeBorderRadii`;`node.style` 給圓角、非矩形、兩層皆未給圓角即 null;半徑先經 `effectiveBorderRadii` 依 CSS 等比縮小,再減外框寬之半〔外框線之半徑,不小於 0〕後乘 `1 − 1/√2`;先縮放後減半,順序不可對調),只由 `outerCornerVars` 轉為 `--vf-node-oc-*`(只為有渲染之角區),只由 `NodeWrapper.wrapperStyle` 寫入(且只在有外圍區時呼叫).`'box'`、無角區、只有邊區、圓角未知時不寫任何變數(R10.1).**基準為外框線(中心線)**(2026-12-04,Gitea #297;原載「外框盒之直角角點／外緣之圓弧」→ 改):四角規則一律 `calc(var(--vf-node-oc-xx) − var(--vf-node-bw) / 2)`,`'box'` 與未寫變數時即外框線之直角角點(外框盒之角往內 bw/2);四邊規則仍為外緣(`100% + var(--vf-node-bw)`);外框寬只由 `wrapperStyle` 以 `nodeBorderWidth` 解析一次,同一值寫 `--vf-node-bw` 與傳入 `outerCornerVars`.樣式表於 `.vue-flow__node` 把四個變數重設為 0px(CSS 變數會繼承,避免巢狀圖台沿用外層).寬高經 `boxSide`:實測值(`offsetWidth` / `offsetHeight`)為準(宿主之 `max-width` 等可使外框盒異於宣告;與 `resolveNodeSize` 之「實測 → 宣告」同序),與宣告之 px 值(數值或帶 `px` 之字串;無單位字串 CSS 不採用)相差不足 1px 取宣告值,未量到取宣告值.無效值之告知見 R6.1;未渲染之元素不回報.
- **單一擁有者**:`src/js/nodeStyle.mjs`(`nodeBorderRadii` / `nodeOuterCornerAnchor` / `effectiveBorderRadii` / `outerCornerInsets` / `outerCornerVars` / `sizePx` / `boxSide`).
- **盤點**:`git grep -nE "outerCornerAnchor|OuterCornerAnchor|--vf-node-oc-|outerCornerVars|outerCornerInsets|effectiveBorderRadii" -- src`(寫入變數 1 處:`wrapperStyle`;讀變數與重設:`NodeWrapper.vue` 樣式表);`git grep -n "vf-node-bw" -- src/components/nodes/NodeWrapper.vue`(寫入 1:`wrapperStyle`;讀:樣式表 `.vue-flow__node-outer--*`)
- **站點全集與判準**(外框寬之基準):**已套(減半,中心線)** 四角區之 4 條 CSS 規則 × 2 軸 = 8 個 `calc`;**刻意不套(外緣,減整個外框寬)** 四邊區之 4 條規則(內容在節點外,貼齊外緣);**不涉**:齒輪錨點、四角縮放把手(本套件自己之操作點,以節點盒定位)、把手(`handlePlacementStyle` 以外緣)、連線端點與 `fitView`(以節點盒).
- **測試**:`unit-node-outer-corner` C1~C6;E2E-055(未給圓角之四角)、E2E-058(含 bw 0~4、半徑 ≤ bw/2、執行期改外框寬;量測容差 0.2px,須小於兩基準之差(直角每軸 bw/2、圓角每軸 bw/(2√2))——0.5px 分不出).
- **已知限制**:①圓角不由本套件給(樣式表 3px、宿主 CSS、`node.style`)時照 `'box'`(本套件不知其值);②菱形、橢圓、三角以外接矩形定位(與 R10.2 同);③設定表單與 `NODE_SETTING_KEYS` 不含此欄(同 `borderRadius`);④節點本體於右、下兩側超出內距盒約一個外框寬,右下角圓弧外約 1.5 倍外框寬內點擊仍命中節點(既有,與本選項無關);⑤實測值只在節點掛載與自身重渲染時更新(`reportDimensions`,連線端點亦依同一快取):百分比尺寸之節點若僅因外部佈局改變(如畫布改寬)而改變大小,內縮量與連線端點同樣停在舊值;⑥選取態之外框加粗(box-shadow ring 外擴 1px)不改變角區位置(避免角標隨選取跳動);⑦瀏覽器把非整數之外框寬取整(實測 headless shell:0.5 → 1、1.5 → 1,與 devicePixelRatio 無關),本套件以宣告值定位,偏差每軸小於 0.65px(半徑 14:`'box'` 0.25px、`'arc'` 約 0.33px);外框寬 1、2、3 時 ≤ 0.011px;⑧基準取宣告值不讀實際外框:宿主以 CSS／`node.style`(含覆寫內部變數 `--vf-node-bw`、`border-style: none`)改外框,或 `edgeWidth` 為瀏覽器不採用之值(負數、`Infinity`、帶多餘空白之字串)時角區偏離可見外框(四邊區與把手同).皆為 `edgeWidth` 欄位未驗值之既有行為,#297 以舊、新兩版 UMD 實測:改後偏差不大於改前(`-2` 2.5 → 1.5px、`'4 '` 3.5 → 1.5px、`border-style: none` 2 → 1px、`Infinity` 相同),未處理.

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
### R13.3 以 id 為鍵之內部表只含現有節點;同 id 換入另一節點者重新量測(2026-12-31)

- **規則**:①`dragPositions`(拖曳與縮放之暫時幾何)與 `nodeInternals`(量測)於節點清單改變時剪除清單內已無之 id(`WFlowVue._pruneNodeTables`);宿主自行增減節點者不經 `cleanupAfterDelete`,只在該處清理即漏.②拖曳、縮放中之節點不剪除(手勢不因清單改變而中斷,放開時才判,R2.2),該手勢結束時再剪除一次(`endGesture('drag' | 'resize')`).③宿主以同一 id 直接換入另一節點(不同物件,且除位置、開關、說明、疊序等不影響尺寸之欄位外有內容不同;`dataFields.needsRemeasure`)者,前一節點之量測不作數:畫面上者重新量測並回報,未渲染者(`hidden`、收合於框或群組內)與展開之框回復為未量測(取宣告尺寸).④只換物件而內容相同者量測不變(宿主以不可變方式更新整份清單是常態,不得每次重新量測).
- **單一擁有者**:`WFlowVue.vue` 之 `_pruneNodeTables`、`_trackReplacedNodes`、`_remeasureNodes`;判定 `src/js/dataFields.mjs` 之 `needsRemeasure`(不影響尺寸之欄位表 `SIZE_FREE_KEYS`,新增節點欄位時須判斷是否列入).
- **盤點**:`git grep -nE "_pruneNodeTables|_trackReplacedNodes|_remeasureNodes|needsRemeasure\(|SIZE_FREE_KEYS" -- src`;以 id 為鍵而跨更新保留之表之全集:`git grep -nE "new Id(Map|Set)\(|idTable\(\)" -- src/components`
- **站點全集與判準**:已套——`dragPositions`、`nodeInternals`;`_nodesSeen`(前次清單,每次整表換新).已自行清理——`frameControlsById`(框之 NodeWrapper 銷毀時回報 null,R14.6)、`subflowExpanded`(`watch.subflowTree`)、`groupCollapsed`(`_pruneCollapsedGroups`).不套——選取(筆數以使用者所選為限,不隨更換次數累積).每次重建而不跨更新保留——索引、場景、樹、群組模型與方法內之區域表.
- **測試**:`unit-node-replace` T1～T5.

---
