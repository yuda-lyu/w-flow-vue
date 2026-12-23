# 規則帳本

本檔為套件設計與開發階段之規則帳本,為要求程式碼須長成什麼樣,或由規格產出之測試(項目/說明/流程)有哪些,包含軸、單一擁有者、已知限制、破壞性變更紀錄,以及對應是哪些測試檔案或指令等,由agent自行編列、擴充與維護.

## 0. 體例

- 以**規則**為單位,不以缺陷站點為單位.每條含:規則本文 / 單一擁有者(唯一定義處)/ 盤點指令 / 站點全集與判準(已套 / 未套 / 刻意不套)/ 測試對應 / 理由或已知限制.
- 盤點一律用 `git grep`(只掃版控檔,與 `.gitignore` 一致,秒回);站點以「檔案 + 函式或模式」記,**不記行號**(行號會漂移,定位一律重跑盤點指令).
- 與規格之分工:行為契約(輸入空間表、每格應然)在 `spec/流程_互動契約.md`;e2e 案例、標準圖對照與斷言在 `spec/流程_圖台互動.md`.本檔只記「程式碼須長成什麼樣」與「怎麼盤點、怎麼驗」.
- 新增或修改規則時同步更新:盤點指令之站點全集、測試對應、§8 已知限制、§9 破壞性變更.

---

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
- **測試**:`unit-gesture-lifecycle` G10(六手勢 × 五終止原因);`unit-pointer-gesture` P4、P5、P8.

### R2.3 雙指捏合

- **規則**:FlowCanvas 以 Map 追蹤非滑鼠指標(新手勢第一指 `isPrimary` 時清空,避免殘影誤判為雙指);兩指時發 `canvas-pinch-start`(取消平移)與 `canvas-pinch`(距離比 + 中點);WFlowVue `onCanvasPinch` 以滾輪同一套 `zoomAroundPoint` + `clampZoom` 縮放;`opt.zoomOnPinch=false` 不縮放;有其他進行中手勢時不介入;三指以上不定義.
- **盤點**:`git grep -nE "canvas-pinch|zoomOnPinch" -- src`
- **測試**:`unit-pointer-gesture` P6、P7;E2E-049.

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

### R5.3 形狀值域

- **規則**:`SHAPES` 七種;三角形四向一律帶方向(`triangle-up/right/down/left`),不得有裸 `triangle`.
- **測試**:`unit-settings-text` T4.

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
- **同一鍵單一解讀**:同一個資料欄位於全庫只經同一個函式解讀——`node.edgeWidth` 之 CSS 外框、把手外推與 SVG 形狀之 `stroke-width`(`NodeFace.strokeWidth`)皆取 `nodeStyle.nodeEdgeWidth`;`conn.edgeWidth` 與 `markerFrom/ToSize` 皆取 `edgeMarker`;轉折點只有 `edgePath.parseWaypoints` 一份(原 `edgeStyle` 另有一份,已移除);元素陣列之項須為一般物件(`isPlainObj`).
- **表單**:表單之數字欄一律經 `settingsForm.parseNumberInput`(忽略無效、有效再夾上下限);`ConnSettingsForm` 之轉折點座標以 `isenum` 判.
- **文字**:顯示文字須為非空原始字串(wsemi `isestr`),否則取預設——`resolveOpt` 之 `text` kind、`settingsTexts.resolveSettingsTexts`(表單文字 prop)、Controls 之 `pickMenuValue`、`deleteElements` 之 `from`;不自寫 `typeof v === 'string' && v !== ''`.
- **循環參照與 BigInt**:`snapshotDeep(v, what)` 維持 `JSON.parse(JSON.stringify(v))` 之往返複製,遇循環參照或 BigInt 拋可讀之訊息(`<入口>: cannot copy the data as JSON …`,不含資料).
- **盤點**:Grep `src/` 之 `Number\(|isFinite\(|Number\.isFinite|parseFloat\(|\|\| def|!== undefined \?`,每筆須屬 R6.3 之站點表(內部嚴格判定)或為通過 `isenum` / `iseint` 後之轉換;新增站點未列入 R6.3 即補列並寫理由.
- **測試**:`unit-input-validation` V1(表單六站點)、V2(`parseWaypoints`)、V3(`edgeMarker` 線寬與箭頭大小)、V4(`nodeEdgeWidth` / `nodeBorderWidth` / `handlePlacementStyle`、NodeWrapper 之 CSS 外框、NodeFace 之 `stroke-width`)、V5(`panToNode`:`zoom` > 0、`duration` 0 ~ 2147483647、`Infinity` 不懸置、`opt` 讀取)、V6(`deleteElements`、`expandSubflow`)、V7(選單)、V8(`snapshotDeep`)、V9(元素與群組須為一般物件)、V10(字級、`zIndex`、草稿座標、取直長度);`unit-group-component` K2(`expandGroupsToLevel`).

### R6.3 內部嚴格判定之站點表(只對「輸入未經 R6.1 / R6.2 檢測之內部量」保留;逐站理由)

規則:內部量(DOM 量得之尺寸、已檢測之 opt 值再傳入之內部純函式、識別字、幾何運算之中間值)之 `typeof x === 'number' && isFinite(x)` 為**型別防線**,不是對使用端輸入之檢測——不接受數字字串(字串不是量測值)、無效即退為預設或略過該項(fail-closed,不拋錯);凡使用端可傳入之數值,依 R6.2.

| 站點(函式) | 輸入來源 | 嚴格判定之理由 |
|---|---|---|
| `viewport.mjs`:`nodesBounds`、`resolveContainerSize`、`resolvePadding`、`computeFitView` 之 `isFinite` / `ok` | 節點包絡(量測)、容器尺寸、已解析之 `fitViewPadding` 與 `zoomMax` | 輸入皆為內部算出之量或已檢測之值;無效即回 `null` 或退回該軸之預設(不套用視口),不使視口成 `NaN` |
| `geometry.mjs`:`resolveNodeSize` 之 `pos` | 節點資料之 `width` / `height`、量測值 | 只有正的有限**數值**才是已知之 px 尺寸;字串寬高為 CSS 長度(如 `'50%'`),無 DOM 即不可解,改取量測值或預設,不得轉為數字 |
| `nodeStyle.mjs`:`sizePx`、`len`、`half` | 節點資料之宣告尺寸(數值或 `'NNpx'`) | 無單位之數字字串**刻意無效**(不是 CSS 長度);由 `sizePx` 單一判定 |
| `groupModel.mjs`:`modeWidth`、`fontSizeOf` | `resolveNodeSize` 之輸出(內部)、已檢測之 opt 字級 | 眾數只統計正的有限值;字級已經 `isenum`,失敗取預設 |
| `groupStyle.mjs`:`groupLineDash` 之線寬與虛線陣列 | 已檢測之 `groupsLineWidth` / `groupsLineStyle` | 內部純函式之邊界防禦(退為 1 與實線);以直接餵無效值之單元測試守住 |
| `avoidRouting.mjs`:`fin` | 節點矩形(量測與位置之導出量) | 非有限之矩形不當障礙(退為不避障),避免 `NaN` 汙染路徑 |
| `elementId.mjs`:`idKey`、`mapKey` | 元素 id | id 是識別字不是數量:有限數值轉字串為鍵,`NaN` / `Infinity` 為無效 id;不得用 `isenum`(`'0x10'` 等字串為合法 id) |
| `subflowScene.mjs`:層數、裁切界、`shift`、`curvature` 之 `Number(…)` / `isFinite` | 場景建構之內部量(深度、常數、連線 `curvature` 僅用於估計裁切餘量) | 無效者略過該項(不加寬),不影響繪製結果;`ownZNumber` 已經 `isenum` |
| `WFlowVue.vue`:`declared`、`onCanvasPinch` 之 `scale`、`Number(maxZoom)` / `Number(duration)` / `Number(k)` | 宣告之寬高(同 `geometry`)、觸控手勢量測之縮放比、`isenum` / `iseint` 已檢測之值 | 前兩者為量測或型別防線;後三者為檢測後之轉換(檢測過之值即所用之值) |
| `settingsForm.mjs`:`parseNumberInput` 之 `Number(val)`、色碼 `isFinite` | 已經 `isenum` 之輸入、色碼剖析之中間值 | 轉換在檢測之後;色碼為內部剖析 |
| `edgeMarker.mjs`:`clampSize`、`edgePath.mjs`:`straightOffset`、`parseWaypoints` 之 `Number(…)` | 已經 `isenum` 之值 | 檢測後之轉換 |
| `resolveOpt.mjs`:`toPoint`、`readSpec` 之 `Number(…)` | 已經 `isenum` 之值 | 檢測後之轉換 |

---

## 7. 測試對應與執行

### 7.1 單元測試(jest + jsdom)

- 指令:`npm test`(= `jest`);單檔 `npx jest test/<檔名>`.
- 基準(2026-12-10,Gitea #323 C 輪,繞線與圖層、裁示 B;含外審修正與變異檢查補案):72 suites / 3748 tests 全綠(新增 `unit-avoid-routing` 37 案〔V1～V9〕、`unit-scene-routing` 41 案〔S1～S8、W1～W8,含 W7 拖曳凍結〕、`unit-conn-gear-lock` 12 案〔K1～K6〕;`unit-marker-straight` 增 `connStraightLens` 1 案).變異檢查(改動之 8 個 src 模組,抽樣 120/1547):首跑殺 98、存活 21、逾時 1;補案 18 項重跑 18/18 殺;等價 3(M081、M082 `rect.mjs` 之 `clip` 相等時賦同值,M119 `sceneRouting.mjs` 之 `own` 重複複製,皆附原碼對變異碼之對拍與負對照);逾時 1(M015 `lowerBound` 之同步無窮迴圈而懸置).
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
| 基準(2026-12-10,Gitea #325、#326 之 4 張入庫後) | 79 案例 / 97 張標準圖(`test/pics/`;新增 E2E-078、079 各 1 張,E2E-074 `-expanded` 與 E2E-075 替換);入庫時以最終碼重產比對認可版:074 `-expanded` 與 078 逐位元相同,075 差 14 像素、079 差 16 像素(最大通道差皆 1,反鋸齒)、pixelmatch 0(測試之設定 threshold 0.1);074 `-collapsed` 重產與 `test/pics` 逐位元相同;比對模式只跑 E2E-074~079 為 59 項全過(pixel 6 張);全跑由發布前之 `npm test` 執行;無待審圖 |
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
- 觸控手勢一律以 CDP `Input.dispatchTouchEvent` 送出(走真實輸入管線;Playwright 無觸控拖曳 API),helper:`touchDrag` / `touchPinch`.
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

## 14. 繞線與圖層(2026-12-10,Gitea #323 C 輪;契約 `spec/流程_互動契約.md` §17)

(節號接 §13,置於此處.)

### R14.1 端點與節點矩形只有一個來源

- **規則**:連線兩端之座標與方位只由 `geometry.resolveConnEndpoints`(內經 `connSourceSide` / `connTargetSide` + `getHandlePosition`)計算,EdgeWrapper 與場景繞線共用;節點之矩形只由 `geometry.nodeRectOf`(`position` + `resolveNodeSize`:量測 > 宣告 > `defNode` > 內建)計算,繞線之障礙與群組版面(無子流程時之成員矩形,`WFlowVue.groupLayout` 之 `rectOf`)共用.不得在繞線、版面或元件內另寫「位置 + 寬高」或「邊中點」之算式.
- **單一擁有者**:`src/js/geometry.mjs`(`resolveConnEndpoints`、`nodeRectOf`).
- **盤點**:`git grep --untracked -nE "resolveConnEndpoints\(|nodeRectOf\(" -- src`(不加 `--untracked` 時,未入版控之 `sceneRouting.mjs` 等新檔搜不到;git 2.53 實測).
- **站點全集與判準**(2026-12-10):**已套**——`EdgeWrapper.vue` computed `endpoints`(`resolveConnEndpoints`)、`sceneRouting.mjs` `routeScene`(`resolveConnEndpoints`、`nodeRectOf`)、`WFlowVue.vue` computed `groupLayout` 之 `rectOf`(`nodeRectOf`).**刻意不套**(不是連線端點或障礙矩形):`WFlowVue` 之 `onConnectStart` 系(`getHandlePosition`,建線之起點,同一底層函式)、`subflowScene.sizeOf`(框之尺寸,宣告優先,R11.9 ①)、`groupLayout` 之 `modeWidth`(收合框寬度眾數)、`NodeFace` / `NodeWrapper` / `nodeStyle`(繪製與角區)、`viewport.nodesBounds`、`geometry.getOverlappingNodes`(框選).**既有、未改**:`stepRouting.mjs` 之 `resolveNodeSize` 未傳 `defNode`(預設路徑之迴避用,宣告與量測皆無之節點取內建尺寸;C 輪不動,於修正報告提出).
- **測試**:`unit-avoid-routing` V6(與 EdgeWrapper 之端點逐值相同、`nodeRectOf` 之量測 > 宣告 > `defNode`);`unit-scene-routing` S4.

### R14.2 避障只在有階層時、只對 step / smoothstep 且無轉折點者

- **規則**:`WFlowVue` computed `sceneRouting` 為唯一呼叫 `routeScene` 處;無子流程之場景且無群組版面時回 `null`(不呼叫 `avoidRoute`,`EdgeRenderer.routes` 為 `null`,路徑字串與先前逐字相同,R11.2、R12.9 之結構守門照舊).避障對象:`effectiveEdgeType` ∈ `ROUTED_EDGE_TYPES`(`step`、`smoothstep`,只定義於 `sceneRouting.mjs`)、`parseWaypoints(conn.points)` 為 `null`、且預設路徑(`calculateStepPoints`,只以兩端節點)穿過同層障礙之內部(`rect.polylineCrossesRect`;沿邊不算)者;其餘照預設路徑.障礙依契約 §17.2(同層之可見節點〔展開之子流程以框〕、收合框連同頁籤〔為一端者只框〕、與兩端皆不相交之群組外框連同頁籤);不可通行區 = 障礙外擴 `defOffset / 2`;**無從避開之障礙不計**:不可通行區含任一端出入段端點者,或其矩形被任一端之出入段穿過者(判定只在 `avoidRouting.unavoidableObstacle`,場景之改道判定與 `avoidRoute` 共用);收合框、外框之框身與頁籤各為一個矩形(相交與穿越分別判定,不以外接矩形);場景之障礙查找以 `SCENE_INDEX`(格 256、跨格逾 64 者改逐項比對)為界(2026-12-10 外審後補正).
- **單一擁有者**:`src/js/sceneRouting.mjs`(`routeScene`、`ROUTED_EDGE_TYPES`、`SCENE_INDEX`);`WFlowVue.vue` 模組層函式 `routeSceneOf`(組輸入)與 computed `sceneRouting`.
- **盤點**:`git grep --untracked -nE "routeScene\(|sceneRouting|ROUTED_EDGE_TYPES|unavoidableObstacle" -- src`(呼叫 `routeScene` 者只應為 `WFlowVue.routeSceneOf`;`unavoidableObstacle` 只在 `avoidRouting.mjs` 定義、`avoidRoute` 與 `routeScene` 兩處呼叫);`git grep -nE ":routes=|routes\.get\(" -- src/components`(`EdgeRenderer` 一處下傳 `route`).
- **測試**:`unit-scene-routing` S1～S3、W1(結構守門:`sceneRouting === null`、`avoidRouteStats.calls` 不增、`routes` 為 `null`、`conns` 為 `opt.conns` 本身)、W2、W5、W6、S7(出入段穿過之窄節點不計、框身與頁籤分別判定、相距 4 × 10⁶ 之查找量)、W8(代理連線〔step〕亦避障)、S8(變異檢查補案:水平相距 4 × 10⁹ 之查找量〔格數含 x、y 兩向〕、遠處外框之讀取次數不隨連線數增加〔格索引與逐項篩選〕、連線所在之層無障礙時不拋錯);`unit-avoid-routing` V4、V8(`unavoidableObstacle`);E2E-074.

### R14.3 避障之演算法與上限只在 `avoidRouting.mjs`

- **規則**:`avoidRoute(p1, s1, p2, s2, obstacles, { stub, region })`:兩端沿法向走出 `stub`(= `defOffset`)為起訖;格網線取自起訖與範圍內各不可通行區之邊界;Dijkstra 之成本 = 曼哈頓長度 + 每次轉折 `AVOID_ROUTE.bend`(30);範圍 = 兩端與所穿過障礙之外接矩形外擴 `AVOID_ROUTE.regionPad`(160);格數上限 `AVOID_ROUTE.maxCells`(40000),超過或無路者回 `null`(照預設路徑,圖層仍依 R14.5;含起訖點之障礙依 §17.2 不計,故起訖點不在不可通行區).常數只定義於 `AVOID_ROUTE`;`avoidRouteStats`(`calls`、`capped`)只供測試觀察,不入公開 API.路徑經 `simplifyOrthogonal` 去共線且同向之中間點(折返點保留).Dijkstra 之狀態含行進之四向、不折返:起點之方向為起點出入段之方向,抵達終點之方向須同終點出入段之方向(不同軸者另加一次轉折,相反者不可;2026-12-10 外審後由「水平/垂直」改四向).
- **單一擁有者**:`src/js/avoidRouting.mjs`.
- **盤點**:Grep 工具於 `src` 搜 `avoidRoute\(|AVOID_ROUTE|avoidRouteStats`(呼叫 `avoidRoute` 者只應為 `sceneRouting.mjs`;`avoidRouteStats` 只在 `avoidRouting.mjs` 自身與測試).
- **測試**:`unit-avoid-routing` V1～V5、V7(V5 為上限之數字:格數超過即回 `null` 且 `capped` 增、上限內之最大場景之耗時)、V8(不折返、抵達方向之轉折懲罰與懲罰值 30 各有鑑別之格局〔以隨機搜尋取得〕、`simplifyOrthogonal` 保留折返點)、V9(變異檢查補案:座標非有限數、範圍外不計 `capped`、範圍邊界對格線之容差、障礙覆蓋範圍角落或上緣〔差分陣列前綴和於索引 0〕、外擴障礙之右下角格點、三障礙之最小代價〔堆序〕、出入段端點重合於範圍角落、`simplifyOrthogonal` 小數共線點、`roundedPolyline` 長度 1 段／零長段／單點).

### R14.4 EdgeWrapper 只在兩端完全相等時採用避障路徑

- **規則**:`routeScene` 之每條路徑帶其兩端(`sourceX` / `sourceY` / `targetX` / `targetY`);`EdgeWrapper.routePoints` 只在當下之 `endpoints` 與之完全相等(`===`,不設容差)時回其點列,否則 `null`(照預設路徑:拖曳 ghost、尺寸尚未量測等);路徑函式(`edgePath` 之 step / smoothstep)收 `route` 時照點列繪製,標籤在正交折線(圓角不計)之長度之一半(同預設路徑).有轉折點者一律照轉折點(不收 `route`).
- **盤點**:`git grep -nE "routePoints|route\b" -- src/components/edges/EdgeWrapper.vue src/js/edgePath.mjs`
- **測試**:`unit-scene-routing` W3;`unit-avoid-routing` V7.

### R14.5 上移與拖曳中不重算

- **規則**:①連線之最終幾何(避障路徑、預設路徑、轉折點路徑;曲線經 `getPathPolyline` 取樣)穿過較其層為高之展開框之內部(兩端之框除外)者,改由所穿過之框之最高層之連線容器繪製(`edgeConnLayers`;z = k × 10000 + 2),不改連線之資料、事件與選取;無上移且無改道時各層之連線陣列為 A、B 輪之陣列本身(identity 不變).②拖曳節點或框頭中(`isDraggingNode`)`sceneRouting` 回傳拖曳前之結果(快取於模組層 `WeakMap` `routingAtRest`,不放 `data`、不在 computed 內寫 `this`——`vue/no-side-effects-in-computed-properties`),放開後重算;判準與實測見契約 §17.7(參考場景 1600 節點 mix 29.71 ms;外審修正與變異補案後之最終碼重測 19.22 ms;皆 > 4 ms).
- **盤點**:`git grep -nE "edgeConnLayers|routingAtRest|isDraggingNode" -- src/components/WFlowVue.vue`
- **測試**:`unit-scene-routing` S5、W4(上移、收合後回第 0 層)、W6(identity)、W7(拖曳框頭中 `sceneRouting` 同一物件、`avoidRouteStats.calls` 不增、路徑不變;放開後重算)、S7(未畫在畫面上之框不使上移、`smoothstep` 以圓角判定上移)、S8(bezier 以該連線之 `curvature` 之曲線判定上移;變異檢查補案)、W8(`openConnInfoPopup` 找得到已上移之連線、被收合之群組藏起之框不使上移、第 2 層 z 20002、第 0 層節點之 `zIndex` 逾界亦不夾值);E2E-075、E2E-076.
- **外審後之補正**(2026-12-10,契約 §17.6):上移之判定只計畫在畫面上之框(其 id 在端點查找用之節點內;被收合之群組藏起之框不計);`smoothstep` 以圓角後之幾何判定(`edgePath.roundedPolyline`,半徑 `SMOOTHSTEP_RADIUS` 5,與 `buildRoundedPath` 同一圓角);公開方法 `openConnInfoPopup` 依上移後之容器(`edgeConnLayers`)尋找連線;拖曳轉折點中亦不重算(場景只讀放開後寫回之 `conn.points`).

### R14.6 框頭與四角鈕在同層連線之上(2026-12-10,Gitea #325;契約 §17.6 第 3 項、§17.8)

- **規則**:展開之框之節點根(transform + z-index = 框身之 z)自成疊層環境,其內之框頭與四角鈕無法以 z-index 越過同層之連線容器(k × 10000 + 2);故第 k ≥ 1 層之連線容器以 CSS `clip-path` 引用串接之 `<clipPath>`(每個 = 大矩形減一組互不重疊之洞,`clip-rule: evenodd`;串接即交集)去除圖層 ≤ k 之框之框頭與四角鈕範圍內之繪製與命中;圖層介於其間之框(e 之圖層 < g 之圖層 ≤ k)之矩形保留.第 0 層之容器不加任何屬性;無展開之框時不產生 `<clipPath>`.洞之幾何只由 `subflowScene.frameControlHoles` / `holePath` 計算,常數與 NodeWrapper 之樣式同源(`SUBFLOW_LAYOUT.frameBorder` 1.5、`frameRadius` 10、`CORNER_BUTTON.size` 22、`anchor` 8、`shift` 26);分組(洞互不重疊)與保留矩形只在 `frameClipLayers`;大矩形之半邊長由 `clipBoundOf`(`FRAME_CLIP.minBound` 10⁶;取場景範圍之兩倍)、範圍由 `frameClipExtent`(框、第 k ≥ 1 層連線之轉折點與畫面上之節點矩形)加 `frameClipCurvePad`(第 k ≥ 1 層 `curvature` > 0 之曲線之控制點之伸出)算出.**外審後之補正**(2026-12-10):圓鈕之洞之半徑 = `size/2 + FRAME_CLIP.holePad`(1;框線 1.5 取整為 1px 時鈕心各軸近角 0.5、對角 0.71);保留為框之圓角矩形(`r` = `frameRadius`,EdgeRenderer 之 `<rect>` 帶 `rx`/`ry`),每組只保留與其洞相交之框;回報表之鍵為 `frameCtlKey(id)`(`'f:'` + `idKey`;`'_isVue'`、`'__ob__'`、`'__proto__'` 等 id 直接作鍵會與 Vue 2 之內部欄位或原型相撞;`'constructor'` 等 `Object.prototype` 之成員名之框未回報時,查表讀得繼承之成員而憑空開洞).四角鈕是否顯示與所在角由框之 NodeWrapper 以內部事件 `frame-controls` 回報(computed `frameControls`;只有框回報,`beforeDestroy` 回報 null),經 NodeRenderer 轉發至 `WFlowVue.onFrameControls`(`frameControlsById`,鍵 `frameCtlKey`,內容相同不寫入),由 computed `frameClipsByLayer` 組成後以 prop `clipGroups` 下傳.不得另行推算鈕之可見與否,不得把框身與框頭拆成兩個元素(理由見 decisions.tsv 與契約 §17.6).
- **單一擁有者**:`src/js/subflowScene.mjs`(`FRAME_CLIP`、`frameCtlKey`、`clipBoundOf`、`frameControlHoles`、`holePath`、`frameClipLayers`、`frameClipExtent`、`frameClipCurvePad`);`NodeWrapper.vue` computed `frameControls`、`gearShown`、`expandCornerShown`;`WFlowVue.vue` computed `frameClipBound`、`frameClipsByLayer`、方法 `onFrameControls`;`EdgeRenderer.vue` 之 `clipList`、`layerStyle`、`clipId`.
- **盤點**:`git grep --untracked -nE "frameControlHoles|frameClipLayers|frameClipExtent|frameClipCurvePad|frameCtlKey|clipBoundOf|FRAME_CLIP|frame-controls|frameControls|clipGroups|clip-groups|clipPath" -- src`(`<clipPath>` 只在 `EdgeRenderer.vue`;`frameClipLayers` 只被 `WFlowVue.frameClipsByLayer` 呼叫;`frame-controls` 只由 NodeWrapper 發、NodeRenderer 轉發、WFlowVue 收;`frameControlsById` 之讀寫皆經 `frameCtlKey`).
- **站點全集與判準**(2026-12-10;框之節點根內、可被點擊而會被同層連線蓋住者):**已套**——①框頭(框之外框盒之上緣至框頭之下緣,含框線;頂角圓角 10;框渲染即有);②展開/收合鈕 `.vue-flow__node-expand`(`expandBtnVisible` 為真即有;四角與同角讓位 26);③齒輪 `.vue-flow__node-settings`(`gearShown` 且 `settingsTrigger === 'hover'`;角取 `popupLayout.corner`,含 popup 開啟中凍結之角).**不適用**——click / dblclick 模式之齒輪錨區(`--silent`,不渲染可見鈕);框之縮放把手與連接點(框為 `resizable: false`、`connectable: false`);框內之節點與其鈕(z = k × 10000 + 3 + `zIndex`,已在連線之上);群組頁籤(+3);第 0 層之連線容器(本在一切框之下).**已知限制**(契約 §17.10 第 7 項):四角鈕以樣式暫時隱藏(複選模式、手勢中之非擁有者齒輪、齒輪淡入)時洞照留;齒輪淡出(0.15 秒)期間洞已撤;洞依場景之幾何(宿主樣式移動框時錯開).
- **測試**:`unit-frame-clip` F1(洞之幾何、四角、讓位〔非有限數以 0 計〕、框線取整之餘裕、與樣式常數同源)、F2(各層只含圖層 ≤ k、分組互不重疊、保留矩形只取相交者且為圓角、相交為外接盒之內部重疊〔四邊相切不保留〕、`frameClipLayers` 之輸入邊界與列舉順序、未回報無洞、大矩形、`frameClipExtent`〔各座標各為唯一最大者〕、`frameClipCurvePad`〔溢位不計〕)、F3(元件:`clip-path` 串接、hover 齒輪出現與消失、收合後無 `<clipPath>`、刪除展開之框即撤回回報、保留之 `<rect>` 之 `rx`/`ry`、同角讓位、click 模式與上鎖無齒輪之洞、遠處端點與極大 `curvature` 使大矩形放大、只有框回報、id 為 `_isVue`/`__ob__`/`__proto__` 之框、未回報之框之 id 為 `constructor`/`toString`/`hasOwnProperty`/`valueOf` 時無洞、選項 `true` 時第 1 層仍裁切)、F4(無階層之結構守門)、F5(z 值之相對次序);E2E-075(框頭內之點命中框頭)、E2E-078(收合鈕、框頭、齒輪之命中與真實點擊;鈕外凸於框外之點;框頭內之標籤;框身上之連線段仍命中連線;視口放大 1.5 倍並平移後鈕、框頭與框身上之連線段之命中).

### R14.7 `opt.nodesSubflowFrameCoversConns`(2026-12-10,Gitea #326;契約 §17.12)

- **規則**:布林,預設 `false`(即 R14.1～R14.6).`true` 時 `WFlowVue.routeSceneOf` 對 `routeScene` 加傳兩個輸入:`obstacleRects`(展開之框 id → 收合時之矩形:左上角 = 框之左上角,寬高 = `resolveNodeSize(宿主節點, nodeInternals, defNode)`)與 `lift: false`(`lifted` 恆空、`connsByLayer` 為輸入之陣列本身);`false` 時不傳(`routes`、`lifted`、`connsByLayer` 與 1.1.77 逐項相同).`obstacleRects` 只覆寫節點類障礙之矩形,端點與兩端矩形照舊以 `nodeRectOf`;群組收合框與外框不變;R14.6 之裁切照舊.值域只認布林(`resolveOpt` 之 kind `'bool'`;`GROUP_VALUE_CHECKS` 告知一次).
- **單一擁有者**:`resolveOpt.mjs` `OPT_SPEC.nodesSubflowFrameCoversConns`;`WFlowVue.vue` `routeSceneOf`;`sceneRouting.mjs` `routeScene` 之 `obstacleRects`、`lift`.
- **盤點**:`git grep -nE "nodesSubflowFrameCoversConns|obstacleRects|lift !== false|lift: false" -- src`(讀取該鍵者只應為 `routeSceneOf`;`obstacleRects` 只在 `routeScene` 讀).
- **測試**:`unit-scene-routing` S9(`obstacleRects` 與 `lift: false`;未給時逐項同先前,並與 1.1.77 之實作算出之 golden 逐項相同)、W9(元件:`true` 時不上移、路徑同收合時、各層陣列為場景之陣列本身;收合時之量測尺寸與宣告不同時以量測為障礙;`false` 與未給同 W4;執行期改值即重算);`unit-resolve-opt`(kind `'bool'`);`unit-subflow-component` C13(值域外告知並回退;同一實例內換值只告知一次);E2E-079(含點框身清除選取、發 `pane-click`).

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
| 捏合只縮放、不同時平移 | 契約 §8 |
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
