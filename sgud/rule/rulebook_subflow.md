# 規則帳本:子流程、連帶刪除與群組

本檔由 `rulebook_node.md` 於 2026-12-30 續拆(只搬移,標題與內容不變),索引見 `rulebook.md`.內文之「本檔」「上節」「下表」等為拆分前之說法.

## 11. 子流程(`node.parent`)與連帶刪除(2026-12-09,Gitea #323 A 輪;契約 `spec/流程_互動契約.md` §14、§4.4)

(節號接 §10,置於此處.)

### R11.1 有效之樹只有一份,與輸入順序無關

- **規則**:`node.parent` 之解讀(懸空、自身、成環 → 最上層;環上全部節點皆最上層,順序無關)只由 `src/js/subflowTree.mjs` 之 `buildSubflowTree` 決定;場景、建線之層、連帶刪除之子孫一律經它(或其產物),不得各自走 `node.parent` 鏈.告知種類(`issues`:`dangling` / `cycle`)由它回傳,`WFlowVue` 經 `reportOptIssue` 每實例每類一則.
- **子孫之順序與成本**(2026-12-31):`descendantIds` 依輸入順序回傳,只排列子孫本身;節點之輸入順序每棵樹只建一次(`inputOrderOf`,`WeakMap`,隨樹回收).不得於每次查詢走訪全部節點(原寫法逐節點查詢時,總量隨節點數平方成長:5000 節點查 200 次由 37.75 毫秒降為 1.05 毫秒).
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

### R11.10 先組好會拋錯之事件內容,再改宿主資料(2026-12-31;契約 §4.4)

- **規則**:事件所帶之內容須經可能拋錯之轉換(目前只有 `graphMutation.snapshotDeep`:資料含循環參照或 BigInt 時拋錯)者,於改動任何宿主資料、選取、群組、內部表之前完成;拋錯者整次不做、不發任何事件.`runDelete` 於 `applyDelete` 之前以 `plan` 之節點與連線(含連帶者)取得副本,`buildDeletedPayload` 只由副本投影(原於刪除後才複製:節點已自宿主陣列移除而事件未發出,宿主之資料與畫面不同步).
- **入口**:公開方法(`deleteNodes`、`deleteConns`、`deleteElements`)以 `snapshotDeep` 之固定訊息拒絕;畫面上之入口(刪除鍵、節點與連線之設定表單)沒有呼叫端可接,一律經 `runDeleteFromUi`,以 `console.error('[w-flow-vue] deletion aborted:', …)` 告知並回 `false`(同確認回呼拋錯之告知方式),不得成為未處理之拒絕.
- **盤點**:`git grep -nE "snapshotDeep\(" -- src`(呼叫 4:`runDelete` 2、`getFlowData` 2〔只讀取,不改資料〕);`git grep -nE "runDelete\(|runDeleteFromUi\(" -- src/components/WFlowVue.vue`(`runDelete` 之呼叫 2:`runDeleteFromUi`、`deleteElements`;`runDeleteFromUi` 之呼叫 3)
- **站點全集與判準**(改宿主資料而後發事件者):**已套**——`runDelete`.**不涉**(事件只帶元素之參照、id 或已有之純量,組內容不會拋錯)——`addConn`、`applySettingUpdate`、`writeNodePosition`(拖曳、縮放)、`cleanGroupNodeIds`、`endConnect`.
- **測試**:`unit-delete-snapshot` D1～D4.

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
