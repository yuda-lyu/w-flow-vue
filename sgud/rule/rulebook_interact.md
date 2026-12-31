# 規則帳本:輸入、手勢、Popup 與設定表單

本檔為 `rulebook.md` 之分冊(2026-12-26 起,只搬移),總說明與〈分冊索引〉見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依〈分冊索引〉找到所在之檔.

## 1. 輸入通道(滑鼠 / 觸控 / 觸控筆)

### R1.1 雙通道分流,判準只有一份

- **規則**:滑鼠一律走 mouse 事件路徑;觸控與觸控筆走 pointer 事件路徑.每個 pointer 監聽的第一件事是 `if (isFromMouse(e)) return`——滑鼠會同時送 pointer 與 mouse 兩套事件,兩邊都處理即同一次手勢被跑兩遍.
- **單一擁有者**:`src/js/domGesture.mjs` 之 `isFromMouse`(原生 `MouseEvent` 無 `pointerType`,視為滑鼠).
- **盤點**:`git grep -n "isFromMouse(" -- src`;`git grep -nE "addEventListener\('pointer|@pointer" -- src`
- **站點全集(已套)**:`WFlowVue` 之 `onDocPointerMove` / `onDocPointerUp` / `onDocPointerCancel`;`FlowCanvas` 之 `onPointerDown` / `onPointerMove` / `onPointerUp`;`mixins/pointerGesture` 之 `armPointer`;`domGesture` 之 `armPointerGesture` 與 `startDocumentGesture` 內三個 pointer 監聽.
- **判準**:不得自寫 `pointerType === 'mouse'` 判斷(第二份判準即補丁).
- **測試**:`test/unit-pointer-gesture.test.mjs` P1、P4~P6;e2e E2E-044~050.

### R1.2 pointer 通道只負責拖曳;接觸不啟動,跨門檻才啟動

- **規則**:元素入口一律 `@pointerdown="onXxxPointerDown"`,方法內 `this.armPointer(event, (down) => this.onXxxMouseDown(down))`.跨 `DRAG_THRESHOLD_PX` 才以**按下當下之事件**走既有滑鼠 handler(手勢邏輯不複製).點按語義(選取、popup、工具列、設定表單)交給瀏覽器於 tap 後補送之相容滑鼠事件,pointer 通道不重做.
- **理由**:①tap 會補送整組相容滑鼠事件,接觸即啟動會使同一次 tap 被兩條路各跑一遍;②點一下把手/四角/轉折點不應啟動建線/縮放/拖曳;③交出 down 事件(`button` 為 0)使既有主鍵守衛原樣適用(`pointermove` 之 `button` 為 −1).
- **單一擁有者**:`domGesture.armPointerGesture`(閘門)+ `src/components/mixins/pointerGesture.mjs`(接線).
- **盤點**:`git grep -n "@pointerdown" -- src`
- **站點全集(已套 9 處)**:`FlowCanvas`(畫布;另含雙指捏合)、`NodeWrapper`(節點拖曳)、`NodeBody` 四角 ×4(`.stop`)、`Handle`(`.stop`)、`EdgeWrapper` 轉折點(實繪圓與命中圓各一)、`EdgeWrapper` label.
- **測試**:`unit-pointer-gesture` P3、P6、P8;E2E-050(tap 不啟動手勢).

### R1.3 down 事件上不得 `preventDefault`,只能經 `preventNativeDefault`

- **規則**:阻止選字/原生拖曳一律呼叫 `preventNativeDefault(event)`(只在滑鼠通道生效).禁止在 `pointerdown` / `touchstart` 或經 pointer 通道進來之 down 事件上直接 `event.preventDefault()`.
- **理由(實測 2026-09-21)**:滑鼠在 `pointerdown` 上 preventDefault 會使 `mousedown`/`mouseup` 整組不送(上游 WPopup 之 window 層關閉協調因而失效);觸控在 down 上 preventDefault 會使 tap 只剩 `click`(node-click、canvas-click、popup 外部關閉全失效).
- **盤點**:`git grep -n "preventDefault()" -- src`;`git grep -n "preventNativeDefault(" -- src`
- **站點全集**:直接 `preventDefault()` 只有兩處——`preventNativeDefault` 本體,與 `NodeWrapper.onNativeDragStart`(`dragstart` 事件,原生 HTML5 拖曳只在滑鼠發生,刻意保留).`preventNativeDefault(` 呼叫 5 處:NodeWrapper 拖曳武裝、NodeWrapper 縮放啟動、Handle、EdgeWrapper label、EdgeWrapper 轉折點.
- **測試**:E2E-029/030(滑鼠拖曳不選字)、E2E-050(tap 之點按語義仍在).

### R1.4 圖台根宣告 `touch-action: none`

- **規則**:`FlowCanvas` 之 `.vue-flow` 宣告 `touch-action: none`;不以 down 事件之 preventDefault 取代.
- **對稱**:與 `@wheel.prevent` 同一語義——手指或滾輪落在圖台上由圖台處理,移出圖台才捲頁(實測 2026-09-21:滾輪於圖台上 scrollY 0→0、zoom 1→0.6;於圖台外 0→12;觸控於圖台外亦 0→12).故不設放行 opt.
- **盤點**:`git grep -n "touch-action" -- src`
- **測試**:E2E-044 斷言 computed `touchAction === 'none'`.

### R1.5 主鍵守衛

- **規則**:啟動手勢之 down 事件須 `button === 0`;document 層 move 時 `(buttons & 1) === 0` 視為主鍵已放開(buttons-lost)而收尾.共用守衛 `gestureBlockedReason({ button, multiSelectActive, activeGesture })` 於 `button` 為 undefined 時放行——只能傳 down 事件之 `button`.
- **盤點**:`git grep -nE "event\.button !== 0|event\.button === 0|\(e(vent)?\.buttons & 1\)|gestureBlockedReason\(\{" -- src`
- **站點全集**:WFlowVue `onCanvasMouseDown`(button)、`onDocMouseMove`(buttons);NodeWrapper `onMouseDown`;NodeBody `onResizeMouseDown`;EdgeWrapper `onLabelMouseDown`;FlowCanvas `onMouseUp`(canvas-click 閘門);domGesture `startDocumentGesture`(buttons).`gestureBlockedReason` 呼叫 3 處:Handle 與 EdgeWrapper 轉折點(傳 button)、NodeWrapper `onResizeStart`(不傳;主鍵在 NodeBody 判).
- **判準**:不得把 `pointermove` 之 `button`(−1)傳入 `gestureBlockedReason`.
- **測試**:`unit-dom-gesture` D4;`unit-gesture-lifecycle` G6.

### R1.6 座標只讀 `clientX/Y`;落點只用 `elementFromPoint`

- **規則**:手勢座標讀 `event.clientX/Y`(PointerEvent 繼承 MouseEvent,兩通道共用);建線落點以 `handleDom.findHandleElAt(clientX, clientY)` 判定,**不讀 move/up 事件之 `target`**(觸控有隱式 pointer capture,target 會釘在按下元素).`pointercancel` 之座標為 (0,0),不得做落點判定(走取消).
- **盤點**:`git grep -n "\.clientX" -- src`(皆在 down/move/up handler);`git grep -n "elementFromPoint" -- src`
- **測試**:`unit-connect-gesture`;E2E-047(觸控建線).

### R1.7 觸控命中區只向節點外側擴大,視覺尺寸不變

- **規則**:`@media (pointer: coarse)` 放大把手、四角、轉折點之命中區;把手與四角之 `::after` 一律向節點外推 8px(只留 4px 吃進節點面);轉折點另畫不繪製之命中圓 `.vue-flow__edge-waypoint-hit`(桌機 `pointer-events: none`).
- **理由(實測 2026-09-21)**:置中放大會讓瀏覽器觸控吸附把「按在節點中央」判給鄰近把手,`activeGesture` 變 `connect`、節點拖不動、tap 也不選取.
- **盤點**:`git grep -n "pointer: coarse" -- src`
- **站點全集**:`Handle.vue`、`NodeBody.vue`、`EdgeWrapper.vue`.
- **測試**:E2E-045(節點中央可拖)、E2E-046、E2E-048.

---

## 2. 手勢生命週期

### R2.1 一次一手勢

- **規則**:`activeGesture` 單值(`null | pan | drag | resize | connect | waypoint | boxselect`);啟動一律經 `beginGesture(type, ownerEl)`(已有手勢即拒),結束經 `endGesture(type)`(同型才清).啟動即 `closeAllPopups()`、根 class `vue-flow--gesturing`、擁有者標 `data-gesture-owner`.
- **單一擁有者**:`WFlowVue` 之 `beginGesture` / `endGesture`.
- **盤點**:`git grep -nE "beginGesture\(|endGesture\(" -- src`
- **測試**:`unit-gesture-lifecycle` G1~G4.

### R2.2 終止路徑與語義

- **規則**:終止原因為 `mouseup` / `pointerup`(提交)/ `blur` / `buttons-lost` / `cancel`(pointercancel:取消,不提交)/ `dispose` / 上鎖.WFlowVue 持有之 pan / drag / boxselect / connect 經 `endActiveGesture(reason)` 單一分派;子元件持有之 document 手勢一律以 `startDocumentGesture` 建立,`onEnd(reason)` 遇 `'cancel'` 走取消.
- **盤點**:`git grep -nE "startDocumentGesture\(|endActiveGesture\(" -- src`;`git grep -n "reason === 'cancel'" -- src`
- **站點全集**:`startDocumentGesture` 呼叫 4 處——NodeWrapper(拖曳門檻、縮放)、EdgeWrapper(label、轉折點).`'cancel'` 分支 2 處——NodeWrapper 縮放(發 `node-resize-cancel`)、EdgeWrapper 轉折點(發 `conn-waypoint-end{cancelled}`);label 與拖曳門檻無提交語義,刻意不分.
- **按住期間宿主換入節點或連線**(契約 §5):放開時才判,涉及之任一節點換層(所在之框 id 改變,或其框由顯示變為隱藏)或已不存在者,整個手勢取消——預覽為原來之層之座標,寫回即錯位.判定只有一份:開始時 `WFlowVue.holdGestureLayers(ids)` 記下各節點之層,放開時 `gestureLayersChanged()` 比對.開始 3 處(`onNodeDragStart`、`onNodeResizeStart`、`onConnWaypointStart`〔連線之兩端〕),放開 3 處(`endDrag`、`onNodeResizeEnd`、`onConnSettingsUpdate` 之 `points`);新增寫回座標之手勢者一併接上.
- **未移動即放開**:見 R2.5(2026-12-31 起擴為「放開時與開始時相同」;原載只含縮放與拖曳門檻).
- **測試**:`unit-gesture-lifecycle` G10(六手勢 × 五終止原因);`unit-pointer-gesture` P4、P5、P8;`unit-gesture-commit` C1(拖曳、多選、縮放 × 換層)、C2(未移動)、C4(轉折點).盤點另加 `git grep -nE "holdGestureLayers|gestureLayersChanged" -- src`.

### R2.3 雙指捏合

- **規則**:FlowCanvas 以 Map 追蹤非滑鼠指標(新手勢第一指 `isPrimary` 時清空,避免殘影誤判為雙指);兩指時記下開始時之距離與中點(`startPinch`),發 `canvas-pinch-start`(取消平移),其後每次移動發 `canvas-pinch`(當下距離 ÷ **開始時**之距離、**開始時**之中點);WFlowVue `onCanvasPinch` 自開始時之視口(`_pinch.from`)以滾輪同一套 `zoomAroundPoint` + `clampZoom` 算出結果.結果只由開始時與當下之兩指決定,與中途之步數、兩指整體之移動無關(2026-12-31 改,2026-12-27 裁定;原載逐步累乘、錨點為當下之中點,同樣之起訖位置因步數不同而得不同之視口).
- **續算之邊界**:①視口於手勢中被他途改寫(宿主之 `setViewport` 等)或 `zoomOnPinch` 關後再開、其他手勢介入後結束者,自當下之視口與倍率重新起算,不蓋掉該次改寫;②三指回到兩指者以留下之兩指重新開始;③兩指同處(距離 0)者不啟動;④`opt.zoomOnPinch=false` 不縮放,有其他進行中手勢時不介入;三指以上不縮放.
- **盤點**:`git grep -nE "canvas-pinch|zoomOnPinch|startPinch|_pinch\b" -- src`(`canvas-pinch` 之發出只在 `FlowCanvas.vue`;`_pinch` 於 `FlowCanvas.vue` 為兩指之開始值,於 `WFlowVue.vue` 為視口之開始值)
- **測試**:`unit-pointer-gesture` P6、P7;E2E-049.

### R2.4 手勢之每一種結束都還原資訊 popup 之開關(2026-12-31)

- **規則**:元素自身之手勢(節點拖曳、四角縮放、連線標籤位移)期間暫停該元素資訊 popup 之開關,一律經 mixin `elementPopups` 之 `holdInfoPopup()`;結束時一律經 `releaseInfoPopup()`,且只寫在各手勢唯一之收尾函式內(`NodeWrapper.endMouseGesture`、`endResizeGesture`,`EdgeWrapper.endLabelGesture`),不寫在個別終止原因之分支——放開、失焦、按鍵已放開、`pointercancel`、上鎖、場景改變、被新手勢取代、銷毀皆經同一處.還原延後一個計時器(放開隨後之 `click` 仍屬該次手勢),到期時已有新手勢暫停者不還原;元件銷毀後不排程.元件不得直接寫 `infoPopupEditable`.
- **單一擁有者**:`src/components/mixins/elementPopups.mjs`.
- **盤點**:`git grep -nE "infoPopupEditable|holdInfoPopup|releaseInfoPopup" -- src`(`infoPopupEditable` 之賦值只在 `elementPopups.mjs`:`data` 初值 1、`holdInfoPopup` 1、`releaseInfoPopup` 1;`holdInfoPopup()` 呼叫 3 處〔拖曳、縮放、標籤〕,`releaseInfoPopup()` 呼叫 3 處〔同上之收尾函式〕)
- **站點全集與判準**:已套 3 種手勢;不涉——轉折點拖曳(不碰資訊 popup)、平移與框選與建線(由 WFlowVue 持有,開始時 `closeAllPopups()`).
- **測試**:`unit-popup-restore` I1～I5(手勢種類 × 結束方式).

### R2.5 放開時與開始時相同者不改資料、不發更新事件(2026-12-31)

- **規則**:會改宿主資料之手勢,放開時以「開始時之值」逐項比較,全同者不寫回、不發更新事件(`update:nodes`、`update:conns`、`conn-settings-update`),宿主據更新事件判定有未儲存之變更;資料之寫法(字串座標、`{x, y}` 物件、未給之寬高)亦維持原樣.手勢自身之起訖事件(`node-drag-stop`、`node-resize-cancel`、`conn-waypoint-end`)照發.有格線者以吸附後之結果比較;指標回到按下處即回到開始時之幾何,不因取整而算作有改動.
- **站點全集**(會寫回之手勢 3 種,已套):節點拖曳 `WFlowVue.endDrag`(多選逐一比較,只寫有變者,全無則不發);四角縮放 `NodeWrapper.onResizeStart` 之 `onEnd`(`RESIZE_KEYS` 四項);轉折點 `EdgeWrapper.onWaypointMouseDown` 之 `onEnd`.**不涉**:標籤位移(只判斷是否為點擊,不改資料)、平移(發 `viewport-change`,不是宿主之元素資料)、建線(落點成立才新增).
- **盤點**:`git grep -nE "emitNodesUpdate\(|emitConnsUpdate\(|'conn-settings-update'" -- src/components`(手勢之發出點 3 處:`endDrag`、`onNodeResizeEnd`、`EdgeWrapper` 之轉折點;其餘為新增、刪除、設定表單)
- **測試**:`unit-no-change-gesture` N1～N5;`unit-gesture-commit` C2(縮放未移動).

---

## 3. Popup 協調

### R3.1 元素之 mousedown 不 `.stop`;把手與四角為刻意例外

- **規則**:上游 WPopup 之互斥關閉掛在 window 之 `mousedown`/`mouseup`,元素之 mousedown 一律讓它冒泡到 window.唯 Handle 與四角為了不讓畫布同時武裝而 `.stop`(mouse 與 pointer 各一),其漏掉之 popup 關閉由手勢啟動時之 `closeAllPopups()` 補強.
- **盤點**:`git grep -nE "@mousedown\.stop|@pointerdown\.stop" -- src`
- **站點全集(刻意 `.stop`)**:Handle、NodeBody 四角.群組之頁籤(R12.4)與子流程之展開/收合鈕皆不 `.stop`.
- **測試**:`unit-gesture-lifecycle` G2;`unit-group-component`(頁籤之 mousedown 冒泡至 window).

### R3.2 設定 popup 之開啟方向由 popupDirection 決定(節點與連線同一規則);錨點在該側之角,開啟期間凍結

- **規則**:有效方向——節點 `node.popupDirection` → `defNode.popupDirection`(`opt.defNodePopupDirection`)→ `right`;連線 `conn.popupDirection` → `defConn.popupDirection`(`opt.defConnPopupDirection`)→ `right`;非四方位回退 `right`.方向 → 錨點角 + WPopup placement 只由 `popupPolicy.settingsPopupLayout` 決定(right / top → 右上角 + `right-start` / `top-end`;left → 左上角 + `left-start`;bottom → 右下角 + `bottom-end`);節點之角相對節點外框,連線之角相對 label.popup 開啟期間凍結於開啟當下之方向(mixin `elementPopups` 之 `settingsPopupOpenedDirection`),表單改方向於下次開啟生效.
- **理由**:WPopup(buildPopper)以觸發元素為定位參考,並以**觸發元素之矩形**判定點擊在外(`domIsClientXYIn`),故不能把參考框放大成整個元素(點元素本體會不再關閉 popup);改移動錨點.popper 只在開啟時以 placement 建立,開啟中移動錨點會使後續重新定位以舊 placement 對新錨點而疊到元素上,故凍結.
- **齒輪之角**(2026-12-09,Gitea #323,D5):`opt.nodesSettingsCorner` 為四角之一時改由 `popupPolicy.settingsPopupLayoutAt(方向, 角)` 決定錨點角與 placement('auto' 即 `settingsPopupLayout`);只作用於節點.子流程之展開鈕 / 收合鈕與「齒輪可能出現之角」同角時往內讓 26px(`subflowScene.expandButtonShift`,不看 `locked`).測試:`unit-popup-policy` Q7(4 方向 × 4 角逐格對照、非四角同 `settingsPopupLayout`、方向無效視為 right);錨點角之 class 見 `unit-subflow-component`.
- **單一擁有者**:方向 → 版面:`src/js/popupPolicy.mjs` 之 `SETTINGS_POPUP_LAYOUTS` / `settingsPopupLayout` / `settingsPopupLayoutAt`;套用與凍結:`src/components/mixins/elementPopups.mjs` 之 `popupLayout` computed 與 `settingsPopupShow` watcher(兩種 wrapper 共用一份,各自只提供 `settingsPopupDirection` computed).CSS 角位置在各 wrapper 之 `.vue-flow__{node|edge}-settings-anchor--{corner}`(兩份同值:wrapper 樣式為 `<style scoped>` 不跨元件共用,外凸 8px 於改版前即兩份;改值須兩處同改,盤點時兩檔各應有 top-right / top-left / bottom-right 三條).
- **盤點**:`git grep -nE "settingsPopupLayout|popupLayout|settingsPopupOpenedDirection|settingsPopupDirection|settings-anchor--(top|bottom)" -- src`;`git grep -n "placement=" -- src/components`(設定 popup 不得再寫死 placement;應只剩資訊 popup 之 `placement="bottom"` 與兩處 `:placement="popupLayout.placement"`)
- **站點全集**:NodeWrapper 與 EdgeWrapper(`settingsPopupDirection` computed、錨點 class、WPopup `:placement`);mixin `elementPopups`(`popupLayout`、凍結 watcher);預設 `NODE_DEFAULTS` / `CONN_DEFAULTS.popupDirection`;`resolveDefNode` / `resolveDefConn`;設定更新白名單 `NODE_SETTING_KEYS` / `CONN_SETTING_KEYS`;表單 `Advanced` 群(兩表單之 `popupDirectionItems`).資訊 popup 恆 `bottom`(**刻意不套**:與 popupDirection 無關,popupDirection 只管設定 popup).
- **已知限制**:該側空間不足時 popper 之 flip 翻到另一側,翻轉後可能與元素重疊(既有行為,right 亦然).
- **測試**:`unit-popup-policy` Q6;`unit-settings-trigger` G6(節點與連線同一組);`unit-resolve-opt` O2;`unit-direction-contract` R6;E2E-052(節點)、E2E-053(連線).

---

## 4. 設定表單

### R4.1 分群單一來源

- **規則**:群鍵、群成員與順序只定義於 `src/js/settingsGroups.mjs`(`NODE_SETTING_GROUPS` / `CONN_SETTING_GROUPS` / `DEFAULT_OPEN_GROUPS`);欄位鍵 ＝ 資料鍵 ＝ `opt.nodesSettingsExcludes` / `connsSettingsExcludes` 之鍵;整群被排除者不渲染.
- **測試**:`unit-settings-groups` G1~G11;E2E-041、E2E-042.

### R4.2 下拉值域單一來源

- **規則**:形狀(`nodeStyle.SHAPES`)、方位(`anchorPolicy.SIDES`)、邊型(`edgePath.EDGE_TYPES`)、箭頭(`edgeMarker.MARKER_TYPES`)之值域只在各自模組定義,表單只衍生,不另抄.選項一律**以值域迭代**(不以文字表之鍵迭代——否則值域新增之值會變成無文字之空白項);顯示文字見 R4.4.
- **盤點**:`git grep -nE "\b(SHAPES|SIDES|EDGE_TYPES|MARKER_TYPES)\b" -- src`
- **測試**:`unit-settings-text` T4、T5;`unit-settings-texts` X3、X4.

### R4.3 表單不用原生 select 與 text input

- **規則**:下拉一律 `ui/SettingsSelect.vue`(封裝 `WTextSelect`),文字一律 `ui/SettingsText.vue`(封裝 `WText`).
- **理由**:原生 `<select>` 之下拉開在 OS 層,會打亂 WPopup 之 mousedown/mouseup 配對而誤關設定 popup,且 Playwright/CDP 點不開(自動化測不到).
- **盤點**:`git grep -nE "<select|<input[^>]*type=\"text\"" -- src/components`(應為 0)
- **測試**:`unit-settings-controls` C1~C4;E2E-031、E2E-036.

### R4.4 設定彈窗文字:一句一個 opt 鍵(扁平),不內建語系;節點與連線各一組鍵

- **規則**(業主規範,見 CLAUDE.md〈opt 設計規範〉):
  - **對外一律扁平**:每句顯示文字一個 opt 鍵、一個字串,外部逐鍵個別傳入;**不得以物件包多鍵文字**(曾提 `opt.nodesSettingsLabels = { groups, fields, options, … }` 被否決).表單之同一句為一個 String prop(opt 鍵去前綴、首字小寫).宿主可見文字只有工具列 6 個 `opt.menu*Tooltip`、本規則之 74 鍵、子流程 3 鍵(R11.8)與群組 3 鍵(R12.8;`{name}` / `{n}` 佔位),皆同一風格.**不內建語系包**,預設英文.
  - **命名**(參照 w-component-vue 之文字 prop 慣例):`{nodes|conns}Settings` + 群標題 `{群鍵}GroupTitle` / 欄位標籤 `TextLabel{欄位鍵}` / 選項 `{類別}TextFor{值}`(類別 = 欄位共同字根 `position` / `marker`;值 kebab → PascalCase,`''` 為 `None`)/ 按鈕 `DeleteText`、`ColorConfirmText` / 圖示鈕 `PointsAddBtnTooltip`、`PointsRemoveBtnTooltip` / 空狀態 `PointsTextEmpty` / 座標框 `PointsXTooltip`、`PointsYTooltip`.鍵數:節點 26、連線 48;節點與連線無共用鍵.
  - **鍵名與預設之單一來源** `src/js/settingsTexts.mjs`(內部):以 `settingsGroups`(群與欄位)與值域模組(SHAPES / SIDES / EDGE_TYPES / MARKER_TYPES)產生鍵;欄位標籤之英文手寫一次(共用語彙一個常數);選項預設 = 例外表(`smoothstep`、`arrowclosed`)→ Title Case,不得擴成完整對照表.OPT_SPEC(kind `text`)、表單 props、WFlowVue 之下傳物件皆由同一模組產生,不得另手寫鍵名清單.
  - **逐鍵回退**:非字串或空字串 → 該句預設;純空白照收(與工具列 tooltip 同規則).WFlowVue(OPT_SPEC kind `text`)與表單(`resolveSettingsTexts`)套同一規則,冪等.
  - **內部傳遞屬內部機制**:WFlowVue 由各文字 computed 組成 `nodeFormTexts` / `connFormTexts`(prop 名 → 文字)經 Renderer(`formTexts`)→ Wrapper(`formTexts`)→ 表單 `v-bind` 展開為各文字 prop.可依架構與效能調整,不影響對外鍵名.
  - **模板無字面可見文字**:label、群標題、`title`、`aria-label`、空狀態、按鈕文字一律取自 `txt` / `fieldLabel()` / `groupTitle()`;prop 名之組法(`groupTitleProp` / `fieldLabelProp` / `optionTextProp`)只在 settingsTexts 定義,模板不自行拼字.圖示鈕(＋ / ×)同一鍵同時綁 `title` 與 `aria-label`(HTML-AAM:按鈕可及名稱先取內容).
  - **誤用之可觀察性**(`resolveOpt.collectOptIssues`,WFlowVue 逐則 `console.warn` 一次):已移除之 `settingsColorConfirmText`(點名兩個新鍵,值不生效,非相容層);以 `nodesSettings` / `connsSettings` / `settings` 開頭而不在 OPT_SPEC 之鍵;文字鍵之值非字串.只讀文字鍵之值,不碰資料鍵.
- **單一擁有者**:`src/js/settingsTexts.mjs`(依賴單向 → settingsGroups 與值域模組;`settingsGroups.mjs` 維持零依賴;`resolveOpt` 依賴它產生 OPT_SPEC).
- **對標**:本套件既有扁平文字鍵(`menu*Tooltip`、`nodesSettingsDeleteText`)與 w-component-vue 之文字 prop(`uploadModeTitle`、`textLabelDataName`、`uploadModeTextForReplace`、`saveBtnTooltip`、`textEmpty`)——**必先對照這兩者**;draw.io 語系資源檔整包切換——不採.
- **盤點**(新檔提交前各指令加 `--untracked`):
  - 模板字面文字(應為 0):`git grep -nP ">[^<>{}]*(\p{Han}|[A-Za-z])[^<>{}]*<|<label[^>]*>\s*[^{<\s]|\s(title|aria-label)=\"" -- src/components/ui/NodeSettingsForm.vue src/components/ui/ConnSettingsForm.vue`
  - 物件型文字設定已清(應為 0):`git grep -nE "SettingsLabels|settingsLabels|:labels=|getSettingsText|resolveSettingsText\(" -- src`
  - 傳遞鏈:`git grep -nE "formTexts|form-texts|FormTexts|settingsTextProps\(" -- src/components`
  - 鍵名產生點只在一處:`git grep -nE "TextFor|GroupTitle'|'textLabel'" -- src/js`(應只有 `settingsTexts.mjs`)
  - 預設文字只在一處(應只有 `settingsTexts.mjs`;以物件值為錨,避開 `e.key === 'Delete'` 之鍵名):`git grep -nE "(:|\|\|)\s*'(Delete|Confirm|Face Color|Smooth Step|Arrow Closed|Add Waypoint)'" -- src`
  - 鍵數(應為 節點 26、連線 48、OPT_SPEC 124):`node --input-type=module -e "const t=await import('./src/js/settingsTexts.mjs');const r=await import('./src/js/resolveOpt.mjs');console.log(Object.keys(t.NODE_SETTINGS_TEXTS).length,Object.keys(t.CONN_SETTINGS_TEXTS).length,Object.keys(r.OPT_SPEC).length)"`
- **站點全集**:OPT_SPEC(`...settingsTextOptSpec()`)→ WFlowVue computed `nodeFormTexts` / `connFormTexts`(`pickSettingsTexts`)→ NodeRenderer / EdgeRenderer(`formTexts` prop + `:form-texts`)→ NodeWrapper / EdgeWrapper(`formTexts` prop + `v-bind`)→ NodeSettingsForm / ConnSettingsForm(`...settingsTextProps(kind)`;mixin `settingsForm` 之 `txt` / `groupTitle` / `fieldLabel` / `optItems`).選項文字:兩表單之 `*Items` computed(節點 `shapeItems` / `popupDirectionItems`,連線 `typeItems` / `sideItems` / `markerItems` / `popupDirectionItems`).
- **測試**:`unit-settings-texts` X1~X6(opt 層與文字模組);`unit-settings-text` T1~T7(表單與傳遞鏈);E2E-051(中文文字鍵實機顯示).

---

## 5. 資料語彙

### R5.1 連線兩端一律 from / to

- **規則**:`conn.from` / `to`、`fromPosition` / `toPosition`、`markerFrom*` / `markerTo*`;SVG 之 `marker-start` / `marker-end` 只是渲染屬性名,不外露為資料鍵.
- **盤點**:`git grep -nE "markerStart|markerEnd" -- src`(應只剩 SVG 屬性綁定與 `EdgeMarkerDefs` 內部)

### R5.2 箭頭可改矩陣

- **規則**:Face Color 只有 `arrowclosed` 可改(線式 fill 恆 none);Edge Color 有箭頭(`arrow` / `arrowclosed`)即可改;未給時框色跟隨線色、實心填色為線色加深 20%.
- **單一擁有者**:`edgeMarker.resolveMarker`.
- **測試**:`unit-edge-marker` M7、K5;E2E-043.

### R5.4 箭頭段取直(bezier;2026-12-04,Gitea #280;契約 `spec/流程_互動契約.md` §4.3.1)

- **規則**:`markerStraight` 解析順序 `conn.markerStraight` → `defConn.markerStraight`(`opt.defConnMarkerStraight`)→ `CONN_DEFAULTS.markerStraight = true`;只認布林,其餘視為未給(誤用依契約 §12 第 7 項告知).取直只作用於 bezier:有箭頭之端,曲線端點內縮「箭頭長度」(沿外向法線),以直線段接到端點,控制點與標籤以內縮後之曲線端點計算.箭頭長度只由 `edgeMarker.markerLength` 給(= size × 10 / 12,與 `markerDef` 之三角形同一幾何:改 `markerDef` 之 path、viewBox 或 `refX` 時同步改,`unit-marker-straight` S2 以 `markerDef` 輸出反算).建線預覽線無箭頭,不取直.
- **單一擁有者**:取值 `edgeStyle.effectiveMarkerStraight`;長度 `edgeMarker.markerLength`;幾何 `edgePath.getBezierPath`(`sourceStraight` / `targetStraight`);接線 `EdgeWrapper` computed `straightLens`.
- **盤點**:`git grep -nE "markerStraight|markerLength|sourceStraight|targetStraight|straightLens" -- src`(取直參數寫入 1 處:`EdgeWrapper.pathData`;取直實作 1 處:`getBezierPath`)
- **測試**:`unit-marker-straight` S1~S7、`connStraightLens`(EdgeWrapper 與繞線之上移判定共用之取直長度:開啟時各端 = 箭頭長度、無箭頭之端 0、關閉時兩端 0;2026-12-10 變異檢查補案);E2E-059.
- **已知限制**:①兩端相距小於箭頭長度兩倍時直線段與曲線段重疊(外觀仍為直線);②`step` / `smoothstep` 不在本規則範圍:末段直線約 `defOffset`(24px,smoothstep 另扣圓角 5px),箭頭尺寸大於約 23px(smoothstep)或 29px(step)時箭頭長度超過末段直線,線仍可能由側面進入(既有行為,未動);③設定表單與 `CONN_SETTING_KEYS` 不含此欄(比照 `curvature`).

### R5.5 箭頭 marker 之 id:規格單射、每個圖層元件各自之範圍(2026-12-31)

- **規則**:①規格之識別 `edgeMarker.markerId` 為單射:各欄之非英數字元編為 `_<十六進位碼>_`(結尾之 `_` 標明碼之終點;原無結尾,碼長不一者與其後之英數字相混而使不同規格同 id),欄間以 `-` 分隔.②DOM 之 id 一律經 `markerDomId(spec, scope)`,`scope` 為 `EdgeRenderer` 實例之 `_uid`(同 `clipId`),定義(`EdgeMarkerDefs`)與引用(`EdgeWrapper`)取同一值;同一圖層內同規格仍共用一個 marker.③單獨使用該兩元件而未給 `markerScope` 者,id 即規格之識別,兩端仍相同.
- **理由**:`url(#id)` 取整頁中第一個同 id 之元素;該元素所在之圖台隱藏(`display: none`,如頁籤切換)時,其他圖台之箭頭不繪製(2026-12-31 以無頭瀏覽器取像素:同 id 而第一個隱藏者箭頭 0 點,不同 id 者 50 點;第一個自頁面移除者瀏覽器改取下一個,不受影響).
- **單一擁有者**:`src/js/edgeMarker.mjs`(`markerId`、`markerDomId`、`markerDef`、`markerUrl`).
- **盤點**:`git grep -nE "markerScope|marker-scope|markerDomId\(|MARKER_ID_PREFIX" -- src`(`scope` 之來源恰 1 處:`EdgeRenderer.markerScope`);`git grep -nE "url\(#|:id=\"" -- src`(每個寫入 DOM 之 id 皆須含實例之區分或為單射之規格識別)
- **站點全集**(DOM 之 id 共 3 種):箭頭 marker(本條)、裁切 `EdgeRenderer.clipId`(以 `_uid` 區分,R14.6)、背景圖樣 `BackgroundLayer` 之 `patternId`(以 `_uid` 區分).
- **已知限制**:`_uid` 於同一份 Vue 執行階段內唯一;同頁載入兩份 Vue 者可能同號(裁切與背景圖樣亦然).
- **測試**:`unit-marker-scope` M1～M4;`unit-edge-marker` M7、K5.

### R5.3 形狀值域

- **規則**:`SHAPES` 七種;三角形四向一律帶方向(`triangle-up/right/down/left`),不得有裸 `triangle`.
- **測試**:`unit-settings-text` T4.

---
