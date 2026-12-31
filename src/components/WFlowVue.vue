<template>
  <!-- data-flow-id: 建線 DOM adapter 之 flow 歸屬檢查錨點(頁面可能有多個 flow 實例);
       vue-flow--connecting: 建線期間之根 class, 靜態 CSS 據此切換游標/把手三態/齒輪縮放把手隱藏
       (取代原 document.head 注入全域樣式——全域 * 選擇器會污染整頁與其他 flow 實例) -->
  <div
    :style="`width:${widthInp}px; height:${heightInp}px;`"
    :data-flow-id="flowId"
    :class="{ 'vue-flow--connecting': isConnecting, 'vue-flow--multiselecting': multiSelectMode, 'vue-flow--gesturing': gesturing, 'vue-flow--pending': viewPending }"
    :aria-busy="viewPending ? 'true' : null"
    @dragstart.prevent
  >
  <!-- vue-flow--pending: 初始視口尚未定案(首幀量測節點尺寸並 fit 之前): 圖面內容 visibility:hidden、根 pointer-events:none,
       使用者不會看到 fit 前之一幀, 亦不能於此期間操作; init 事件於解除後之下一 tick 發出 -->
  <!-- @dragstart.prevent(根層): 圖台內任何原生拖曳(選取文字之文字圖層、圖片)一律取消——圖台之拖曳語義只有節點/轉折點/建線/平移,
       原生文字拖曳會接管滑鼠事件流使手勢中斷(NodeWrapper 另於節點層處理, 此為全域縱深) -->
  <FlowCanvas
    v-if="inited"
    ref="canvas"
    @canvas-mousedown="onCanvasMouseDown"
    @canvas-pinch-start="onCanvasPinchStart"
    @canvas-pinch="onCanvasPinch"
    @canvas-wheel="onCanvasWheel"
    @canvas-dblclick="onCanvasDblClick"
    @canvas-click="onCanvasClick"
    @canvas-contextmenu="onCanvasContextMenu"
  >
    <BackgroundLayer
      :variant="platformBackgroundPatternType"
      :gap="platformBackgroundPatternGap"
      :size="platformBackgroundPatternSize"
      :pattern-color="platformBackgroundPatternColor"
      :bg-color="platformBackgroundColor"
      :pattern-id="`vf-bg-${flowId}`"
      :viewport="viewport"
    />

    <ViewportTransform
      :viewport="viewport"
    >
      <!-- 第 0 層之群組外框與收合框(§15.9): 最上層連線之下(DOM 次序在前, 不設 z-index); 無群組時不渲染(§15.10) -->
      <GroupLayer
        v-if="groupLayer0"
        part="body"
        :layer="0"
        :outline-list="groupLayer0.outlines"
        :box-list="groupLayer0.boxes"
        v-bind="groupLayerProps"
      />

      <!-- 第 0 層(最上層)之連線: 無子流程且無群組時即 opt.conns / opt.nodes 本身(§14.8); 容器元素不因有無子流程而換型(V4) -->
      <EdgeRenderer
        ref="edgeRenderer"
        :conns="edgeConns0"
        :nodes="edgeNodes"
        :def-node="defNode"
        :def-conn="defConn"
        :node-internals="viewInternals"
        :routes="sceneRouting ? sceneRouting.routes : null"
        :selected-conn-ids="selectedConns"
        :popup-slot-fn="$scopedSlots['conn-popup'] || null"
        :info-enabled="connsInfoPopupEnabled"
        :locked="locked"
        :settings-popup-background-color="settingsPopupBackgroundColor"
        :settings-popup-text-color="settingsPopupTextColor"
        :settings-popup-text-font-size="settingsPopupTextFontSize"
        :settings-popup-max-height="settingsPopupMaxHeight"
        :infor-popup-background-color="inforPopupBackgroundColor"
        :infor-popup-title-text-color="inforPopupTitleTextColor"
        :infor-popup-title-text-font-size="inforPopupTitleTextFontSize"
        :infor-popup-description-text-color="inforPopupDescriptionTextColor"
        :infor-popup-description-text-font-size="inforPopupDescriptionTextFontSize"
        :settings-enabled="connsSettingsEnabled"
        :settings-trigger="connsSettingsTrigger"
        :settings-excludes="connsSettingsExcludes"
        :form-texts="connFormTexts"
        @conn-click="onConnClick"
        @conn-double-click="onConnDoubleClick"
        @conn-context-menu="onConnContextMenu"
        @conn-mouseenter="onConnMouseEnter"
        @conn-mouseleave="onConnMouseLeave"
        @conn-settings-click="onConnSettingsClick"
        @conn-settings-update="onConnSettingsUpdate"
        @conn-delete-request="onConnSettingsDelete"
        @conn-activate="onConnActivate"
        @conn-waypoint-start="onConnWaypointStart"
        @conn-waypoint-end="onConnWaypointEnd"
      />

      <!-- 子流程之圖層(§14.3): 第 k 個展開之框內之連線, 各以獨立之 svg 疊於其框之上(只在有子流程且有展開之框時渲染) -->
      <EdgeRenderer
        v-for="k in subflowLayerCount"
        ref="edgeLayerRenderers"
        :key="'subflow-layer-' + k"
        :layer="k"
        :conns="edgeConnLayers[k] || []"
        :conn-hosts="subflowScene.connHostById"
        :popup-slot-fn="$scopedSlots['conn-popup'] || null"
        :clip-groups="frameClipsByLayer ? frameClipsByLayer[k] : null"
        v-bind="edgeLayerProps"
        v-on="edgeLayerListeners"
      />

      <!-- 第 k ≥ 1 層(展開之框內)之群組外框與收合框: z-index = k × 10000 + 1(框身之上、框內連線之下, §15.9) -->
      <GroupLayer
        v-for="g in groupDeepLayers"
        :key="'group-body-' + g.layer"
        part="body"
        :layer="g.layer"
        :outline-list="g.outlines"
        :box-list="g.boxes"
        v-bind="groupLayerProps"
      />

      <NodeRenderer
        ref="nodeRenderer"
        :def-node="defNode"
        :nodes="viewNodes"
        :selected-node-ids="selectedNodes"
        :dragging-node-map="isDraggingNode ? dragNodeStartPositions : null"
        :popup-slot-fn="$scopedSlots['node-popup'] || null"
        :node-slot-fns="pickNodeSlotFns()"
        :info-enabled="nodesInfoPopupEnabled"
        :nodes-draggable="nodesDraggable"
        :nodes-connectable="nodesConnectable"
        :locked="locked"
        :nodes-resizable="nodesResizable"
        :settings-popup-background-color="settingsPopupBackgroundColor"
        :settings-popup-text-color="settingsPopupTextColor"
        :settings-popup-text-font-size="settingsPopupTextFontSize"
        :settings-popup-max-height="settingsPopupMaxHeight"
        :infor-popup-background-color="inforPopupBackgroundColor"
        :infor-popup-title-text-color="inforPopupTitleTextColor"
        :infor-popup-title-text-font-size="inforPopupTitleTextFontSize"
        :infor-popup-description-text-color="inforPopupDescriptionTextColor"
        :infor-popup-description-text-font-size="inforPopupDescriptionTextFontSize"
        :snap-grid-size="snapToGrid ? snapGridSize : null"
        :settings-enabled="nodesSettingsEnabled"
        :settings-trigger="nodesSettingsTrigger"
        :settings-excludes="nodesSettingsExcludes"
        :form-texts="nodeFormTexts"
        :subflow-info="subflowInfo"
        :corner-ui="nodeCornerUi"
        @subflow-toggle="onSubflowToggle"
        @frame-controls="onFrameControls"
        @drag-prepare="onNodeDragPrepare"
        @drag-start="onNodeDragStart"
        @node-click="onNodeClick"
        @node-double-click="onNodeDoubleClick"
        @node-context-menu="onNodeContextMenu"
        @node-settings-click="onNodeSettingsClick"
        @node-settings-update="onNodeSettingsUpdate"
        @node-delete-request="onNodeSettingsDelete"
        @node-mouseenter="onNodeMouseEnter"
        @node-mouseleave="onNodeMouseLeave"
        @connect-start="onConnectStart"
        @dimensions="onNodeDimensions"
        @node-resize="onNodeResize"
        @node-resize-end="onNodeResizeEnd"
        @resize-start="onNodeResizeStart"
        @node-resize-cancel="onNodeResizeCancel"
        @node-activate="onNodeActivate"
      />

      <!-- 群組之頁籤(affordance, §15.6): 繪於同層之節點之後(第 0 層 DOM 次序在節點之後; 第 k 層 z-index = k × 10000 + 3) -->
      <GroupLayer
        v-for="g in groupLayers"
        :key="'group-controls-' + g.layer"
        part="controls"
        :layer="g.layer"
        :outline-list="g.outlines"
        :box-list="g.boxes"
        v-bind="groupLayerProps"
        @toggle="onGroupTabToggle"
      />

      <ConnectionLine
        :state="connectionVisual"
        :type="defConnCreatingType"
        :line-style="defConnCreatingStyle"
        :offset="defConn.defOffset"
        :z-index="subflowLayerCount ? subflowTopZ : null"
      />

      <slot name="viewport-overlay" />
    </ViewportTransform>

    <SelectionBox :state="selectionVisual" />

    <Controls
      :locked="locked"
      :menu="menuInp"
      @zoom-in="zoomIn"
      @zoom-out="zoomOut"
      @fit-view="fitView"
      @toggle-interactive="toggleInteractive"
    />

  </FlowCanvas>
  </div>
</template>

<script>
import FlowCanvas from './canvas/FlowCanvas.vue'
import { classifyHit, isCanvasBlank } from '../js/hitTest.mjs'
import ViewportTransform from './canvas/ViewportTransform.vue'
import BackgroundLayer from './canvas/BackgroundLayer.vue'
import SelectionBox from './canvas/SelectionBox.vue'
import NodeRenderer from './nodes/NodeRenderer.vue'
import EdgeRenderer from './edges/EdgeRenderer.vue'
import ConnectionLine from './edges/ConnectionLine.vue'
import Controls from './ui/Controls.vue'
import { getHandlePosition, getOverlappingNodes, snapPosition, clampPosition, resolveNodeSize, nodeRectOf } from '../js/geometry.mjs'
import { nodePosition, pxSize, flagOf, needsRemeasure } from '../js/dataFields.mjs'
import { routeScene } from '../js/sceneRouting.mjs'
import { generateId } from '../js/graph.mjs'
import { crossedThreshold, isFromMouse } from '../js/domGesture.mjs'
import { nodesBounds, resolveContainerSize, computeFitView, resolvePadding, screenToFlow, clientToLocal, zoomAroundPoint, clampZoom, floorZoom, ZOOM_FLOOR, lerpZoom, computeCenterView, recenterForResize, easeInOutCubic } from '../js/viewport.mjs'
import { assessConnection } from '../js/connectPolicy.mjs'
import { findHandleElAt, describeHandleEndpoint, setHandleConnectStatus, setHandleConnectRole, setDomFlag } from '../js/handleDom.mjs'
import { isSide, oppositeSide, SOURCE_FALLBACK, TARGET_FALLBACK } from '../js/anchorPolicy.mjs'
import { NODE_SETTING_KEYS, CONN_SETTING_KEYS, NODE_SLOT_KEYS } from '../js/defaults.mjs'
import { optComputeds, pickMenuOpt, resolveDefNode, resolveDefConn, collectOptIssues, readDataKey, positionIssue, debugWarn } from '../js/resolveOpt.mjs'
import { pickSettingsTexts } from '../js/settingsTexts.mjs'
import { previewDelete, applyDelete, snapshotDeep, cleanGroupNodeIds } from '../js/graphMutation.mjs'
import { IdMap, IdSet, idKey, isElementId, sameId, hasId, includesId, indexOfId, uniqIds, effectiveElements, indexById, idTable } from '../js/elementId.mjs'
import { hasSubflow, buildSubflowTree, ancestorIds, descendantIds } from '../js/subflowTree.mjs'
import { buildSubflowScene, toDataPoints, subflowLayerZ, frameClipLayers, clipBoundOf, frameClipExtent, frameClipCurvePad, frameCtlKey } from '../js/subflowScene.mjs'
import { hasGroups, buildGroupModel, buildGroupLayout, groupLevelExtent, groupIssueMessages, modeWidth } from '../js/groupModel.mjs'
import { groupLineDash } from '../js/groupStyle.mjs'
import GroupLayer from './canvas/GroupLayer.vue'
import { rectContains, bboxOf } from '../js/rect.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import isenum from 'wsemi/src/isenum.mjs'
import iseint from 'wsemi/src/iseint.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import isestr from 'wsemi/src/isestr.mjs'

//各實例最近一次於非拖曳中算得之繞線結果(拖曳中沿用, §17.7); 不放 data, 不觸發重繪
const routingAtRest = new WeakMap()

//場景繞線(§17; 由 computed sceneRouting 呼叫, 讀取之反應式資料即其依賴): 無子流程且無群組時 null(預設路徑, §17.8)
function routeSceneOf(vm) {
    const s = vm.subflowScene
    const g = vm.groupLayout
    if (!s && !g) return null
    const t = vm.subflowTree
    const parentOf = s && t ? t.parentOf : null
    const boxLayer = g ? new IdMap(g.boxes.map(b => [b.boxId, b.layer])) : null
    const input = {
        layers: g ? g.connsByLayer : s.connsByLayer,
        nodes: vm.edgeNodes,
        internals: vm.viewInternals,
        defNode: vm.defNode,
        defConn: vm.defConn,
        //節點所在之層之圖層: 最上層 0, 展開之框 P 內為 P 之圖層; 收合框為其群組之層
        layerOfNode: (n) => {
            if (n.groupBox) return (boxLayer && boxLayer.get(n.id)) || 0
            if (!parentOf) return 0
            const p = parentOf.get(n.id)
            return (p === null || p === undefined) ? 0 : (s.layerOf.get(p) || 0)
        },
        boxes: g ? g.boxes : [],
        outlines: g ? g.outlines : [],
        frames: s ? s.frames : null,
    }
    //opt.nodesSubflowFrameCoversConns(§17.12): 展開之框於其所在層之障礙為收合時之矩形(左上角 = 框之左上角; 寬高 = 收合時之尺寸, 展開期間沿用收合時之量測)、不上移;
    //false 時不傳此二輸入(§17.8)
    if (vm.nodesSubflowFrameCoversConns && s) {
        const obstacleRects = new IdMap()
        for (const [id, f] of s.frames) {
            const { width, height } = resolveNodeSize(s.hostById.get(id), vm.nodeInternals.get(id), vm.defNode)
            obstacleRects.set(id, { x: f.x, y: f.y, w: width, h: height })
        }
        input.obstacleRects = obstacleRects
        input.lift = false
    }
    return routeScene(input)
}

/**
 * WFlowVue — Vue 2 flow/graph editor component.
 *
 * All configuration is passed via the `opt` prop object.
 *
 * Reading rules (every key below): `opt` must be a plain object (an array, function or class instance reads as empty) and only its
 * own properties are read. A key that is missing (undefined / null), has the wrong type, or is outside its range falls back to its
 * default listed below; nothing is thrown, and each such key is reported once per instance with console.warn (the message never
 * contains the value, and `opt.fitViewPadding` falls back per side without a warning; with `opt.debug: true`, `opt.funLog` or
 * console.warn also receives one line per invalid key). A numeric key
 * takes a number or a decimal numeric string (`'2'`, `' 2 '`, `'1e1'`; not `'0x10'`, `'Infinity'` or `''`) and the value used is
 * a Number. A boolean key takes `true` / `false` only (`0`, `1`, `'true'` and `null` are invalid). See Breaking changes in the README.
 *
 * @prop {Object} opt
 *
 * ─── Canvas ────────────────────────────────────────────────────────────
 * @prop {number}   [opt.width=800]                       Canvas width (px, > 0). Changing it after init keeps the content at the old canvas
 *   center at the new center (zoom unchanged) and emits 'resize' — see @event resize.
 * @prop {number}   [opt.height=600]                      Canvas height (px, > 0). Same resize behavior as opt.width.
 * @prop {Array}    [opt.nodes=[]]                        Node data array. Appearance fields include node.borderRadius (px; see
 *   opt.defNodeBorderRadius), node.outerCornerAnchor (see opt.defNodeOuterCornerAnchor) and node.style (CSS object applied to the node root).
 *   node.position.x / y: numbers or decimal numeric strings; a missing or invalid coordinate counts as 0 (with `opt.debug: true` reported
 *   once per instance, without ids or values). Only a drag or a resize writes node.position (as numbers); node.width / height used in
 *   calculations are numbers > 0, any string is CSS text and the measured size is used instead.
 * @prop {Array}    [opt.conns=[]]                        Connection data array. Path fields include conn.markerStraight (see opt.defConnMarkerStraight)
 *   and conn.curvature (bezier; a number or decimal numeric string, anything else is 0.25).
 *   Element ids (node.id, conn.id, conn.from / conn.to, node.parent, group ids, group nodeIds / parent, and the ids passed to the methods)
 *   are strings or finite numbers, compared as strings: 1 and '1' are the same id. A node or conn whose id is neither, or whose id
 *   is shared with another item of the same array, is ignored (all such items; console.warn once per array); ids handed back in events
 *   and results are the element's own value (spec/流程_互動契約.md §16).
 *
 * ─── Interaction ───────────────────────────────────────────────────────
 * @prop {boolean}  [opt.nodesDraggable=true]             Allow node dragging
 * @prop {boolean}  [opt.nodesConnectable=true]           Allow creating connections
 * @prop {boolean}  [opt.nodesResizable=true]            Allow resizing nodes (per-node override: node.resizable)
 * @prop {boolean}  [opt.elementsSelectable=true]         Allow selecting nodes/conns. false blocks only selection (click, pressing a node
 *   before dragging, box select, multi-select) and activation; node-click / conn-click and the other informational events are still emitted.
 * @prop {boolean}  [opt.locked=false]                    Initial interactive-lock state (afterwards toggled via Controls lock button, emits toggle-interactive)
 * @prop {boolean}  [opt.nodesSettingsEnabled=true]       Show built-in node settings popup (gear icon)
 * @prop {boolean}  [opt.connsSettingsEnabled=true]       Show built-in connection settings popup (gear icon)
 * @prop {string}   [opt.nodesSettingsTrigger='dblclick'] How the node settings popup is opened: 'hover' (gear icon appears at the
 *   node's top-right on hover; click it) | 'click' | 'dblclick' (that action on the node body opens the settings popup directly, no gear icon;
 *   in 'click' mode the info popup yields to the settings popup).
 * @prop {string}   [opt.connsSettingsTrigger='dblclick'] Same for connections ('hover': gear at the right of the label).
 * @prop {Array}    [opt.nodesSettingsExcludes=[]]        Field keys hidden in node settings form (e.g. ['name','description'])
 * @prop {Array}    [opt.connsSettingsExcludes=[]]        Field keys hidden in connection settings form
 * @prop {boolean}  [opt.selectNodesOnDrag=true]          Select node when drag starts
 * @prop {boolean}  [opt.deleteKeyEnabled=false]           Enable keyboard deletion of selected elements
 * @prop {string}   [opt.deleteKeyCode='Backspace']       Key to delete selected elements (requires deleteKeyEnabled)
 * @prop {boolean}  [opt.multiSelectEnabled=true]          Enable multi-selection (box select + Shift+Click)
 * @prop {string}   [opt.boxSelectionKeyCode='Shift']     Key to hold for box selection (drag on canvas)
 * @prop {string}   [opt.multiSelectionKeyCode='Shift']   Key to hold for Shift+Click add/remove selection
 *
 * ─── Interaction contract(互動契約, 全文見 spec/流程_互動契約.md)───
 * 不變量(invariants):
 * - 一次一手勢: activeGesture ∈ null|pan|drag|resize|connect|waypoint|boxselect; 啟動即關閉全部 popup,
 *   期間根 class vue-flow--gesturing 抑制非擁有者元素之 hover affordance, 任何 popup 開啟入口(含公開 API)拒開。
 * - 建線: 節點四邊連接點無連出/連入之分, 任一把手皆可出發, 落點為他節點之任一把手; 方向 = 出發 → 落點,
 *   候選 { from, to, fromPosition, toPosition }(兩端方位即各自所在之邊), validator / connect 事件收同形狀。
 *   自我連線一律 not-allowed(出發節點之其他把手於建線期間淡化)。
 * - affordance(齒輪/四角/把手/轉折點/工具列)之 click/dblclick/contextmenu 不代表宿主元素或畫布發事件。
 * - 主鍵限制對所有手勢一致; 終止路徑(mouseup/blur/視窗外放開/destroy/上鎖)走同一收尾。
 * - 上鎖切換時: 進行中之 connect/boxselect 取消, drag/resize/waypoint 取消提交(ghost 復原不寫回)。
 * 事件形狀: connect-start { nodeId, handlePosition }; connect { from, to, fromPosition, toPosition };
 *   connect-end(event, { valid, reason, connection }), reason ∈ no-endpoint | unknown-handle | self |
 *   not-connectable | missing-node | different-level | duplicate | custom | cancelled。
 *   節點齒輪/把手/四角上之雙擊與右鍵不發 node-double-click / node-context-menu; 縮放四角與轉折點只認主鍵;
 *   按住連線本體拖曳不平移畫布; 工具列上之雙擊/右鍵不發 canvas-dblclick / pane-context-menu。
 *
 * ─── Multi-select mode(複選模式契約)───
 * multiSelectionKey 按住(且 multiSelectEnabled、elementsSelectable、未鎖定)期間為「複選模式」:
 * - 統一隱藏所有元素專屬操作 affordance: 節點設定齒輪/四角縮放把手/連出入把手/邊設定齒輪/邊轉折點;
 *   模式中不得啟動建線/縮放/轉折點拖曳, 亦不得開啟任何 popup; 已開之資訊/設定 popup 於進入模式時關閉。
 * - 節點本體點擊 = toggle 加入/移除選取(不清除既有連線選取——連線不參與複選, 點邊不變更選取)。
 * - 拖曳/框選/平移/縮放畫布/Delete/工具列不受模式影響; dblclick 因兩次 click 而 toggle 兩次(淨零)後照發事件。
 * - 手勢優先序: 建線進行中按住複選鍵, 建線續行且落點把手不隱藏; 進行中之縮放/拖曳手勢照常完成。
 * - 鍵盤作用域: 於 input/textarea/select/contenteditable 內按鍵不觸發畫布快捷鍵(含複選鍵與 Delete);
 *   同頁多個 flow 實例監聽同一 document, 按住複選鍵時各實例同時進入模式(全域行為, 刻意)。
 * @prop {boolean}  [opt.zoomOnScroll=true]               Zoom with mouse wheel
 * @prop {boolean}  [opt.zoomOnPinch=true]                Zoom with a two-finger pinch on touch devices (anchored at the midpoint between
 *   the two fingers, same zoom semantics as the wheel). Independent of opt.zoomOnScroll: set both to false to disable zooming entirely.
 *   Pinching is ignored while another gesture (node drag, connect, box select, resize, waypoint) is in progress.
 * @prop {boolean}  [opt.fitViewOnInit=true]              Fit all nodes into view on init: nodes are measured hidden, fitted, then revealed
 *   (no pre-fit frame). While true, opt.center / opt.zoom do not take part in the initial viewport. If nodes are empty at init,
 *   the first non-empty population is fitted once (unless the viewport was already changed). `init` is emitted only after
 *   the initial viewport is settled and the flow is interactive.
 * @prop {number|object} [opt.fitViewPadding=50]          Fit whitespace in **CSS pixels**, independent of zoom (same as Leaflet
 *   fitBounds padding / OpenLayers View.fit padding). Used by the initial fit and by fitView() when no padding is passed.
 *   Either a number (all four sides) or an asymmetric object `{ top, right, bottom, left }` whose missing/invalid sides fall back to 50.
 *   0 is legal and means flush to the edges — nodes may then sit under the Controls menu; fit never reserves space for the menu
 *   automatically (matching Leaflet/OpenLayers/React Flow, where padding is the caller's tool for that). The default 50 keeps the
 *   default menu (right edge at 40px) clear of nodes. If you enlarge the menu (menuIconSize etc.), reserve its side yourself,
 *   e.g. `{ left: 60 }`. An object passed to fitView(padding) is a per-side patch on top of the resolved opt value. On the
 *   constrained axis the margin equals the padding exactly, unless zoomMax caps the zoom (small graphs stay centered with
 *   larger margins). Infeasible padding (opposite sides summing past the container axis) is scaled down proportionally.
 * @prop {number}   [opt.zoom=1]                  Initial viewport zoom level (> 0; below 1e-100 means 1e-100; only when fitViewOnInit is false)
 * @prop {number}   [opt.zoomMin=0.5]                     Minimum zoom level (>= 0; 0 or anything below 0.000001 means 0.000001, so the zoom is always above zero; fitView may go below it; wheel zoom then keeps the current level as its lower bound instead of jumping back).
 *   When it is greater than zoomMax (also when only one of the two is given and the default of the other conflicts), zoomMax is used as the lower limit too, reported once with console.warn
 * @prop {number}   [opt.zoomMax=2]                       Maximum zoom level (> 0); the wheel, pinch and the zoom buttons never go above it
 * @prop {Array}    [opt.center=[0,0]]            Initial viewport offset [x, y] (two numbers or numeric strings; only when fitViewOnInit is false)
 * @prop {boolean}  [opt.panOnDrag=true]                  Pan canvas by dragging background
 * @prop {Array}    [opt.panLimits=null]                  Pan limits [[minX,minY],[maxX,maxY]] (four numbers or numeric strings; any invalid one disables the limits)
 * @prop {boolean}  [opt.snapToGrid=false]                Snap node positions to grid
 * @prop {number}   [opt.snapGridSize=20]                  Grid cell size (px, > 0; used for both drag snap and resize snap)
 *
 * Anchor contract: every node has four connection points (top/right/bottom/left side midpoints,
 * no source/target distinction). A conn owns the direction of both of its ends:
 *   from end: conn.fromPosition → opt.defConnFromPosition → 'bottom'
 *   to end:   conn.toPosition   → opt.defConnToPosition   → 'top'
 * The ray direction is always the normal of that side of the node's bounding box (a triangle's
 * slanted-edge point still leaves horizontally/vertically). Nodes carry no type or direction fields.
 *
 * Node-surface input contract: dragging on a node moves the node — text selection and native
 * HTML5 drag are suppressed there (a formed selection would let the browser's text-layer drag
 * take over the gesture and freeze the node). Interactive elements (input/textarea/select/button/
 * a[href]/label/contenteditable) and any region marked with the `vue-flow__nodrag` class opt out:
 * native behavior (focus/click/text selection) is preserved and node dragging never starts there.
 *
 * ─── Platform ────────────────────────────────────────────────────────
 * @prop {string}   [opt.platformBackgroundPatternType='dots']        Background pattern: 'dots' | 'lines' | 'cross'
 * @prop {number}   [opt.platformBackgroundPatternGap=20]                Pattern spacing (px, >= 0; 0 draws no pattern)
 * @prop {number}   [opt.platformBackgroundPatternSize=1]                Pattern element size (>= 0)
 * @prop {string}   [opt.platformBackgroundPatternColor='#81818a'] Pattern color
 * @prop {string}   [opt.platformBackgroundColor='#fff']          Canvas background color
 *
 * ─── Menu ──────────────────────────────────────────────────────────────
 * Top-left toolbar. Every option is opt-in: omit them all and the toolbar is identical to before.
 * Any value of the wrong type (or an empty string) falls back to the default listed here; the menu is read from its own
 * properties only (a class instance reads as empty) and a numeric option takes a number or a decimal numeric string.
 * @prop {boolean}  [opt.useMenu=true]                    Show the whole toolbar
 * @prop {string}   [opt.menuPosition='top-left']         Toolbar corner: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
 * @prop {number}   [opt.menuYShift=0]                    Toolbar vertical shift (px); positive moves it away from its anchored edge (down for top-*, up for bottom-*)
 * @prop {boolean}  [opt.useSetting=true]                 Initial expanded state (afterwards toggled via the gear button)
 * @prop {string}   [opt.menuSettingIcon=mdiCogOutline]   Gear (collapse/expand) button icon, SVG path string
 * @prop {string}   [opt.menuSettingTooltip='Settings']   Gear button tooltip
 * @prop {boolean}  [opt.useMenuItemZoomIn=true]          Show zoom-in button
 * @prop {string}   [opt.menuZoomInIcon=mdiMagnifyPlusOutline]   Zoom-in icon, SVG path string
 * @prop {string}   [opt.menuZoomInTooltip='Zoom In']     Zoom-in tooltip
 * @prop {boolean}  [opt.useMenuItemZoomOut=true]         Show zoom-out button
 * @prop {string}   [opt.menuZoomOutIcon=mdiMagnifyMinusOutline] Zoom-out icon, SVG path string
 * @prop {string}   [opt.menuZoomOutTooltip='Zoom Out']   Zoom-out tooltip
 * @prop {boolean}  [opt.useMenuItemFitView=true]         Show fit-view button
 * @prop {string}   [opt.menuFitViewIcon=mdiFitToPageOutline]    Fit-view icon, SVG path string
 * @prop {string}   [opt.menuFitViewTooltip='Fit View']   Fit-view tooltip
 * @prop {boolean}  [opt.useMenuItemLock=true]            Show lock button
 * @prop {string}   [opt.menuLockIcon=mdiLockOpenVariantOutline] Lock button icon while unlocked
 * @prop {string}   [opt.menuLockTooltip='Lock']          Lock button tooltip while unlocked (names the action the click performs)
 * @prop {string}   [opt.menuLockIconLocked=mdiLockOutline]      Lock button icon while locked
 * @prop {string}   [opt.menuLockTooltipLocked='Unlock']  Lock button tooltip while locked
 * @prop {string}   [opt.menuIconColor='#555']            Toolbar icon color
 * @prop {string}   [opt.menuIconColorHover='#222']       Toolbar icon color on hover
 * @prop {string}   [opt.menuIconColorFocus='#222']       Toolbar icon color on focus
 * @prop {number}   [opt.menuIconSize=22]                 Toolbar icon size (px)
 * @prop {string}   [opt.menuBackgroundColor='#fefefe']   Toolbar button background
 * @prop {string}   [opt.menuBackgroundColorHover='#f0f0f0']     Toolbar button background on hover
 * @prop {string}   [opt.menuBackgroundColorFocus='#f0f0f0']     Toolbar button background on focus
 * @prop {string}   [opt.menuSeparatorColor='#e6e6e6']    Toolbar separator line color
 * @prop {boolean}  [opt.menuShadow=true]                 Toolbar drop shadow
 * @prop {string}   [opt.menuTooltipTextColor='white']    Toolbar tooltip text color
 * @prop {string}   [opt.menuTooltipTextFontSize='0.7rem']       Toolbar tooltip font size
 * @prop {string}   [opt.menuTooltipBackgroundColor='rgba(60,60,60,0.75)'] Toolbar tooltip background
 *
 * ─── Settings Popup ────────────────────────────────────────────────────
 * @prop {string}   [opt.settingsPopupBackgroundColor='#fff'] Settings popup background
 * @prop {string}   [opt.settingsPopupTextColor='#333']       Settings popup text color
 * @prop {string}   [opt.settingsPopupTextFontSize='12px']    Settings popup font size
 * @prop {string}   [opt.settingsPopupMaxHeight='400px']      Settings form max height (CSS length); scrolls inside the form when exceeded
 *
 * ─── Settings Popup Texts ──────────────────────────────────────────────
 * Every visible text of the two settings popups is its own opt key (no language pack is bundled; all default to English).
 * Node and connection popups have separate keys. A value that is not a string, or '', keeps the default. Unknown keys starting
 * with nodesSettings / connsSettings / settings are ignored and reported once via console.warn.
 * Node settings popup:
 * @prop {string}   [opt.nodesSettingsBasicGroupTitle='Basic']                   Group title
 * @prop {string}   [opt.nodesSettingsAppearanceGroupTitle='Appearance']         Group title
 * @prop {string}   [opt.nodesSettingsTextGroupTitle='Text']                     Group title
 * @prop {string}   [opt.nodesSettingsAdvancedGroupTitle='Advanced']             Group title
 * @prop {string}   [opt.nodesSettingsTextLabelName='Name']                      Field label
 * @prop {string}   [opt.nodesSettingsTextLabelDescription='Description']        Field label
 * @prop {string}   [opt.nodesSettingsTextLabelShape='Shape']                    Field label
 * @prop {string}   [opt.nodesSettingsTextLabelFaceColor='Face Color']           Field label
 * @prop {string}   [opt.nodesSettingsTextLabelEdgeColor='Edge Color']           Field label
 * @prop {string}   [opt.nodesSettingsTextLabelEdgeWidth='Edge Width']           Field label
 * @prop {string}   [opt.nodesSettingsTextLabelFontSize='Font Size']             Field label
 * @prop {string}   [opt.nodesSettingsTextLabelFontColor='Font Color']           Field label
 * @prop {string}   [opt.nodesSettingsTextLabelPopupDirection='Popup Direction'] Field label
 * @prop {string}   [opt.nodesSettingsShapeTextForRectangle='Rectangle']         Shape dropdown option
 * @prop {string}   [opt.nodesSettingsShapeTextForDiamond='Diamond']             Shape dropdown option
 * @prop {string}   [opt.nodesSettingsShapeTextForEllipse='Ellipse']             Shape dropdown option
 * @prop {string}   [opt.nodesSettingsShapeTextForTriangleUp='Triangle Up']      Shape dropdown option
 * @prop {string}   [opt.nodesSettingsShapeTextForTriangleRight='Triangle Right'] Shape dropdown option
 * @prop {string}   [opt.nodesSettingsShapeTextForTriangleDown='Triangle Down']  Shape dropdown option
 * @prop {string}   [opt.nodesSettingsShapeTextForTriangleLeft='Triangle Left']  Shape dropdown option
 * @prop {string}   [opt.nodesSettingsPopupDirectionTextForTop='Top']            Popup Direction dropdown option
 * @prop {string}   [opt.nodesSettingsPopupDirectionTextForRight='Right']        Popup Direction dropdown option
 * @prop {string}   [opt.nodesSettingsPopupDirectionTextForBottom='Bottom']      Popup Direction dropdown option
 * @prop {string}   [opt.nodesSettingsPopupDirectionTextForLeft='Left']          Popup Direction dropdown option
 * @prop {string}   [opt.nodesSettingsDeleteText='Delete']                       Delete button
 * @prop {string}   [opt.nodesSettingsColorConfirmText='Confirm']                Confirm button of the color pickers
 * Connection settings popup:
 * @prop {string}   [opt.connsSettingsBasicGroupTitle='Basic']                   Group title
 * @prop {string}   [opt.connsSettingsPathGroupTitle='Path']                     Group title
 * @prop {string}   [opt.connsSettingsAppearanceGroupTitle='Appearance']         Group title
 * @prop {string}   [opt.connsSettingsArrowsGroupTitle='Arrows']                 Group title
 * @prop {string}   [opt.connsSettingsTextGroupTitle='Text']                     Group title
 * @prop {string}   [opt.connsSettingsAdvancedGroupTitle='Advanced']             Group title
 * @prop {string}   [opt.connsSettingsTextLabelName='Name']                      Field label
 * @prop {string}   [opt.connsSettingsTextLabelDescription='Description']        Field label
 * @prop {string}   [opt.connsSettingsTextLabelType='Type']                      Field label
 * @prop {string}   [opt.connsSettingsTextLabelFromPosition='From Anchor']       Field label
 * @prop {string}   [opt.connsSettingsTextLabelToPosition='To Anchor']           Field label
 * @prop {string}   [opt.connsSettingsTextLabelPoints='Waypoints']               Field label (waypoint block title)
 * @prop {string}   [opt.connsSettingsTextLabelEdgeColor='Edge Color']           Field label
 * @prop {string}   [opt.connsSettingsTextLabelEdgeWidth='Edge Width']           Field label
 * @prop {string}   [opt.connsSettingsTextLabelAnimated='Animated']              Field label
 * @prop {string}   [opt.connsSettingsTextLabelMarkerFrom='From Marker']         Field label
 * @prop {string}   [opt.connsSettingsTextLabelMarkerFromSize='From Marker Size'] Field label
 * @prop {string}   [opt.connsSettingsTextLabelMarkerFromFaceColor='From Marker Face Color'] Field label
 * @prop {string}   [opt.connsSettingsTextLabelMarkerFromEdgeColor='From Marker Edge Color'] Field label
 * @prop {string}   [opt.connsSettingsTextLabelMarkerTo='To Marker']             Field label
 * @prop {string}   [opt.connsSettingsTextLabelMarkerToSize='To Marker Size']    Field label
 * @prop {string}   [opt.connsSettingsTextLabelMarkerToFaceColor='To Marker Face Color'] Field label
 * @prop {string}   [opt.connsSettingsTextLabelMarkerToEdgeColor='To Marker Edge Color'] Field label
 * @prop {string}   [opt.connsSettingsTextLabelFontSize='Font Size']             Field label
 * @prop {string}   [opt.connsSettingsTextLabelFontColor='Font Color']           Field label
 * @prop {string}   [opt.connsSettingsTextLabelPopupDirection='Popup Direction'] Field label
 * @prop {string}   [opt.connsSettingsTypeTextForBezier='Bezier']                Type dropdown option
 * @prop {string}   [opt.connsSettingsTypeTextForStraight='Straight']            Type dropdown option
 * @prop {string}   [opt.connsSettingsTypeTextForStep='Step']                    Type dropdown option
 * @prop {string}   [opt.connsSettingsTypeTextForSmoothstep='Smooth Step']       Type dropdown option
 * @prop {string}   [opt.connsSettingsPositionTextForTop='Top']                  From / To Anchor dropdown option
 * @prop {string}   [opt.connsSettingsPositionTextForRight='Right']              From / To Anchor dropdown option
 * @prop {string}   [opt.connsSettingsPositionTextForBottom='Bottom']            From / To Anchor dropdown option
 * @prop {string}   [opt.connsSettingsPositionTextForLeft='Left']                From / To Anchor dropdown option
 * @prop {string}   [opt.connsSettingsMarkerTextForNone='None']                  From / To Marker dropdown option (no arrow)
 * @prop {string}   [opt.connsSettingsMarkerTextForArrow='Arrow']                From / To Marker dropdown option
 * @prop {string}   [opt.connsSettingsMarkerTextForArrowclosed='Arrow Closed']   From / To Marker dropdown option
 * @prop {string}   [opt.connsSettingsPopupDirectionTextForTop='Top']            Popup Direction dropdown option
 * @prop {string}   [opt.connsSettingsPopupDirectionTextForRight='Right']        Popup Direction dropdown option
 * @prop {string}   [opt.connsSettingsPopupDirectionTextForBottom='Bottom']      Popup Direction dropdown option
 * @prop {string}   [opt.connsSettingsPopupDirectionTextForLeft='Left']          Popup Direction dropdown option
 * @prop {string}   [opt.connsSettingsPointsAddBtnTooltip='Add Waypoint']        ＋ button tooltip and aria-label
 * @prop {string}   [opt.connsSettingsPointsRemoveBtnTooltip='Remove Waypoint']  × button tooltip and aria-label
 * @prop {string}   [opt.connsSettingsPointsTextEmpty='None (auto-routed)']      Hint shown while there are no waypoints
 * @prop {string}   [opt.connsSettingsPointsXTooltip='X']                        Waypoint X input tooltip
 * @prop {string}   [opt.connsSettingsPointsYTooltip='Y']                        Waypoint Y input tooltip
 * @prop {string}   [opt.connsSettingsDeleteText='Delete']                       Delete button
 * @prop {string}   [opt.connsSettingsColorConfirmText='Confirm']                Confirm button of the color pickers
 *
 * ─── Infor Popup ────────────────────────────────────────────────────────
 * @prop {string}   [opt.inforPopupBackgroundColor='#fff']              Info popup background
 * @prop {string}   [opt.inforPopupTitleTextColor='#333']              Info popup title text color
 * @prop {string}   [opt.inforPopupTitleTextFontSize='12px']           Info popup title font size
 * @prop {string}   [opt.inforPopupDescriptionTextColor='#888']        Info popup description text color
 * @prop {string}   [opt.inforPopupDescriptionTextFontSize='10px']     Info popup description font size
 * @prop {boolean}  [opt.nodesInfoPopupEnabled=true]    Open the info popup (name / description) when a node is clicked. Only an explicit
 *   false turns it off — for hosts that show their own details: the click still selects the node and emits node-click,
 *   openNodeInfoPopup() returns false and panToNode(id, { openPopup: true }) pans without opening it. Changing it to false at runtime
 *   closes an open info popup and cancels a deferred one. As with any opt key changed at runtime, declare it in opt from the start.
 * @prop {boolean}  [opt.connsInfoPopupEnabled=true]    Same for the info popup of connection labels (conn-click is still emitted,
 *   openConnInfoPopup() returns false).
 *
 * ─── Node slots(節點內容與外圍之宿主自訂區; 契約見 spec/流程_互動契約.md §13)───
 * 皆為 scoped slot(以 v-slot / slot-scope 提供), scope = { node, selected, hovered }(hovered: 滑鼠在節點或其外圍區上); 未給之區不渲染。
 * @slot node-content   取代節點內之名稱文字(內容區內距歸零、flex 置中、white-space normal, 版面由宿主決定, 超出不裁切);
 *   仍位於節點盒內, 點擊照常開資訊 popup(若啟用)。三角形節點之文字重心位移不套用於此內容
 * @slot node-top | node-right | node-bottom | node-left
 *   節點外之四邊: 貼齊該邊之外側並於該邊置中(width:max-content, 宿主於自身內容設 max-width 控制換行)
 * @slot node-top-left | node-top-right | node-bottom-right | node-bottom-left
 *   節點外框之四角: 內容之中心對齊角之錨點(如狀態角標), 錨點在外框線(中心線)上; 圓角節點預設對齊其圓弧上 45° 之點, 見 opt.defNodeOuterCornerAnchor
 * 外圍區不改變節點之實測尺寸: 連線端點、fitView 範圍、框選判定與 panToNode 仍以節點盒為準(外圍內容可能超出 fit 範圍, 以 fitViewPadding 預留);
 * 非矩形節點以外接矩形定位(與四角縮放把手、齒輪錨點同基準), 菱形/橢圓之角落區會離開外形;
 * 按下拖曳、點擊、雙擊、右鍵外圍區視同節點(移動節點、發 node-click 等, click / dblclick 設定模式照常開設定), 但不開資訊 popup;
 * 外圍區疊在節點本體之上、四角縮放把手/齒輪/連接點之下, 並會遮住其下之連線(邊中點之區與連線端點重疊, 宿主內容請留意)。
 *
 * ─── Subflow(子流程; 契約見 spec/流程_互動契約.md §14)───
 * 子節點以 node.parent(所屬節點之 id)標示, 其 position 為所屬子流程之座標系。未給任何 node.parent 時行為、DOM 與事件皆與先前相同。
 * 指向自身或不存在之 id、成環者(環上全部節點)視為最上層, 各 console.warn 一次。
 * 有子節點之節點顯示展開鈕; 展開後該節點就地成為框(框頭 = 該節點: 點擊/拖曳/設定同該節點; 框身空白 = 畫布), 子節點排入框內, 其他節點不移動。
 * 連線兩端須同層(跨層者不畫, console.warn 一次); 建線兩端不同層即拒絕(reason 'different-level')。
 * 事件 payload、slot 與設定表單之 node / conn 一律為 opt.nodes / opt.conns 內之原物件; 框內節點之寫回座標為資料座標(已扣除框之內容原點)。
 * 刪除節點時其全部子孫與子孫之相鄰連線一併連帶刪除(見 Deleting 節)。
 * @prop {boolean}  [opt.nodesExpandEnabled=true]        Show the expand / collapse buttons (only false hides them; the methods below still work)
 * @prop {string}   [opt.nodesExpandCorner='top-left']   Corner of the expand / collapse button: 'top-left' | 'top-right' | 'bottom-right' | 'bottom-left'
 *   (other values: 'top-left', reported once with console.warn). When the hover-mode gear takes the same corner, the button moves 26px inward.
 * @prop {string}   [opt.nodesSettingsCorner='auto']     Corner of the node settings gear: 'auto' (decided by the popup direction, as before) or one of the
 *   four corners; the popup still opens outside the node on the side of that corner. Other values: 'auto', reported once with console.warn.
 * @prop {Function} [opt.funGetSubflowTitle=null]       fn(node) → string: title of an expanded frame (non-string results fall back to node.name)
 * @prop {string}   [opt.nodesExpandBtnTooltip='Expand']        Expand button title / aria-label
 * @prop {string}   [opt.nodesCollapseBtnTooltip='Collapse']    Collapse button title / aria-label
 * @prop {string}   [opt.nodesSubflowCountText='{n} nodes']     Count text in the frame head ({n} = number of descendant nodes)
 * @prop {boolean}  [opt.nodesSubflowFrameCoversConns=false]   true: an expanded frame covers lower-layer connections like an opaque node
 *   (outside connections keep the routes of the collapsed node and are not lifted; covered segments are neither visible nor clickable).
 *   false: connections route around the frame or are lifted above it (§17.6). Non-boolean values: false, reported once with console.warn.
 * @method expandSubflow(id, { fit }) → boolean  展開(祖先一併展開); 有改變回 true; id 型別不符、不存在或無子節點回 false; fit 須為布林 true(opt 須為一般物件, 其餘視為未給)時於展開後 fitView({ nodeIds:[id] })
 * @method collapseSubflow(id) → boolean         收合(子孫之展開狀態保留); 未展開回 false
 * @method expandAllSubflows() / collapseAllSubflows() → boolean  有改變回 true
 * @method getExpandedSubflowIds() → Array       目前展開之節點 id(依 opt.nodes 之順序)
 * @event subflow-expand-change  展開狀態有改變時發出, payload { expandedIds, changed:[{ id, expanded }] };
 *   被隱藏者自選取移除, 選取有變動時其後再發 selection-change 一次; 進行中之手勢一律取消(不提交)。
 *
 * ─── Group(群組; 契約見 spec/流程_互動契約.md §15)───
 * opt.groups 以外框與頁籤標示一組節點, 可收合為一個收合框; 群組只以 id 引用節點, 不改節點之 position。未給或空陣列時行為、DOM 與事件皆與先前相同。
 * 衝突(重複 id、節點屬多個群組、直屬節點跨層、parent 懸空/成環/不同層)收斂為較保守之解讀, 與輸入順序無關, 每類 console.warn 一次。
 * 初始全部展開; 狀態由元件持有(不寫回宿主)。收合時連往成員之連線改接到最外層之收合框, 同一對端點併為一條代理連線:
 * 不可選取、刪除、不入框選; conn-click 等事件之 payload 加 proxy:true 與 connIds(全部底層連線之 id)。
 * 刪除節點時自各群組之 nodeIds 就地移除, elements-deleted 增 groups:[{ id, nodeIds }](未給 opt.groups 時不帶); 無節點之群組不自 opt.groups 移除。
 * fitView 含外框、收合框與頁籤; fitView({ nodeIds }) 只納全部成員皆列入之外框; panToNode 之目標被收合時移至收合框之中心。
 * @prop {Array}    [opt.groups]                          Groups: [{ id, name, nodeIds, parent }] (id: string or finite number; parent: id of the enclosing group)
 * @prop {number}   [opt.groupsLineWidth=1.3]             Border width of the outline and the collapsed box (≥ 0; numeric strings accepted)
 * @prop {string}   [opt.groupsLineStyle='dashed']        Outline style: 'solid' | 'dashed' | 'dotted' | dash list such as '6 4' (the collapsed box border is always solid)
 * @prop {string}   [opt.groupsLineColor='#8a94a0']       Border color of the outline and the collapsed box
 * @prop {string}   [opt.groupsBackgroundColor='rgba(138,148,160,0.06)'] Fill inside the outline
 * @prop {number}   [opt.groupsTitleFontSize=12.5]        Tab font size (> 0)
 * @prop {string}   [opt.groupsTitleColor='#3d4753']      Tab text color
 * @prop {string}   [opt.groupsTitleBorderColor='#8a94a0']        Tab border color
 * @prop {string}   [opt.groupsTitleBackgroundColor='#e9edf1']    Tab background
 * @prop {string}   [opt.groupsTitlePosition='auto']      Tab position: 'auto' | 'left' | 'center' | 'right'
 * @prop {string}   [opt.groupsBoxBackgroundColor='#f6f7f9']      Collapsed box background
 * @prop {string}   [opt.groupsBoxTextColor='#5a6470']    Collapsed box text color
 * @prop {number|string} [opt.groupsBoxWidth='auto']      Collapsed box width: 'auto' (most common width among nodes that are not hidden, larger on a tie) or a positive number
 * @prop {number}   [opt.groupsBoxHeight=46]              Collapsed box height (≥ 24)
 * @prop {string}   [opt.groupsExpandBtnTooltip='Expand {name}']     Tab title / aria-label while collapsed ({name} = group name)
 * @prop {string}   [opt.groupsCollapseBtnTooltip='Collapse {name}'] Tab title / aria-label while expanded
 * @prop {string}   [opt.groupsCountText='{n} nodes']     Count in the collapsed box ({n} = number of member nodes; not shown when the box is too narrow)
 * @method expandGroup(id) → boolean             展開(收合中之上層群組一併展開); 有改變回 true; id 型別不符、不存在或非有效群組回 false
 * @method collapseGroup(id) → boolean           收合(子群組之狀態保留)
 * @method expandGroupsToLevel(k) → boolean      深度 ≤ k 者展開、> k 者收合(最上層深度 1; k 為 ≥ 0 之整數或十進位整數字串, 其餘回 false; 0 即全部收合)
 * @method expandAllGroups() / collapseAllGroups() → boolean  有改變回 true
 * @method getCollapsedGroupIds() → Array        目前收合之有效群組 id(依 opt.groups 之順序)
 * @event group-expand-change  收合狀態有改變時發出, payload { collapsedIds, changed:[{ id, expanded }] };
 *   被隱藏者自選取移除, 選取有變動時其後再發 selection-change 一次; 進行中之手勢一律取消(不提交)。
 *
 * ─── Default Node ──────────────────────────────────────────
 * @prop {string}   [opt.defNodeShape='rectangle']        Default shape: 'rectangle' | 'diamond' | 'ellipse' | 'triangle-up' | ...
 * @prop {number}   [opt.defNodeWidth=100]                Default node width (px, > 0)
 * @prop {number}   [opt.defNodeHeight=40]                Default node height (px, > 0)
 * @prop {number}   [opt.defNodeFontSize=12]              Default node font size (px, > 0)
 * @prop {number}   [opt.defNodeFontSizeMin=1]            Min font size in settings (> 0)
 * @prop {number}   [opt.defNodeFontSizeMax=72]           Max font size in settings (> 0)
 * @prop {string}   [opt.defNodeFontColor='#333333']      Default node text color
 * @prop {string}   [opt.defNodeFaceColor='#ffffff']      Default node fill color
 * @prop {string}   [opt.defNodeEdgeColor='#bbbbbb']      Default node border color
 * @prop {number}   [opt.defNodeEdgeWidth=1]              Default node border width (px, >= 0)
 * @prop {number|Array} [opt.defNodeBorderRadius]         Corner radius of rectangle nodes (px): one number for all corners, or 4 numbers
 *   [topLeft, topRight, bottomRight, bottomLeft] (CSS border-radius order). Per-node override: node.borderRadius (same forms).
 *   Numbers >= 0 or numeric strings (0 = square corners). Not given (or invalid) at both levels: no inline radius is written and the
 *   stylesheet default of 3px applies, so host CSS keeps working. If node.style sets any border radius (shorthand or a corner), it wins
 *   and this option is not applied to that node. Not used by diamond / ellipse / triangle shapes.
 * @prop {string}   [opt.defNodeOuterCornerAnchor='arc']  Where the corner slots (node-top-left / node-top-right / node-bottom-right /
 *   node-bottom-left) center their content. Both values sit on the middle of the node's border line (bw / 2 inside the outer
 *   edge, bw = border width), where the outline is seen: 'arc' = the point at 45° on that line's rounded corner, i.e. inset
 *   bw / 2 + rc × (1 − 1/√2) from both outer edges, rc = max(0, r − bw / 2), where r is the outer radius the browser actually
 *   draws (the CSS scale-down when adjacent radii exceed a side is applied) | 'box' = that line's square corner (inset bw / 2).
 *   Per-node override: node.outerCornerAnchor (same values).
 *   'arc' only takes effect on rectangle nodes whose radius comes from node.borderRadius / opt.defNodeBorderRadius; with no radius
 *   given (stylesheet 3px or host CSS), a radius in node.style, or a diamond / ellipse / triangle shape, the square corner is used
 *   (diamond / ellipse / triangle: the square corner of the bounding box, as their container has no border).
 *   The border width is the declared edgeWidth (node.edgeWidth / opt.defNodeEdgeWidth, default 1).
 *   undefined / null mean not given (silent); any other value is treated as not given and is reported once with console.warn
 *   ('[w-flow-vue] invalid opt.… / node.…').
 * @prop {string}   [opt.defNodePopupDirection='right']   Side of the node where its settings popup opens: 'top' | 'right' | 'bottom' | 'left'
 *   (per-node override: node.popupDirection, also editable in the popup's Advanced group; any other value means 'right').
 *   The settings anchor (the gear in hover mode) sits on the matching corner — top-right for 'right' / 'top', top-left for
 *   'left', bottom-right for 'bottom' — and the popup opens outside the node on that side. A direction changed while the
 *   popup is open applies the next time it opens. If there is no room on that side, the popup flips to the opposite side.
 *
 * ─── Default Handle(連接點)───
 * 每節點四邊各一把手(無連出/連入之分, 同一組樣式); 圓心落在節點外框盒上該邊之連接點(與連線端點同一基準); hover 放大 2px 圓心不動。
 * @prop {string}   [opt.defHandleFaceColor='#555555']   把手背景色
 * @prop {string}   [opt.defHandleEdgeColor='#ffffff']   把手框線色
 * @prop {number}   [opt.defHandleEdgeWidth=1]           把手框線寬(px, >= 0)
 * @prop {number}   [opt.defHandleSize=10]               把手大小(px, 外徑含框線, > 0)
 *
 * ─── Default Creating Connection ────────────────────────────────────────────────────────
 * @prop {string}   [opt.defConnCreatingType='bezier']     Drag-line type: 'bezier' | 'straight' | 'step' | 'smoothstep'
 * @prop {string}   [opt.defConnCreatingEdgeColor='#b1b1b1']  Drag-line color
 * @prop {number}   [opt.defConnCreatingEdgeWidth=1]          Drag-line width (px, >= 0)
 * @prop {string}   [opt.defConnCreatingEdgeDasharray='5 5'] Drag-line dash pattern ('' for solid; any string is accepted, a non-string takes the default)
 * ─── Deleting confirmation(刪除確認契約)───
 * @prop {Function} [opt.funConfirmDeleting=null]        Async delete confirmation fn(payload) → Promise<boolean>.
 *   套件不內建二次確認 UI:未提供此 callback 時,刪除按鈕/刪除鍵一律立即刪除;
 *   提供時,全部刪除入口(節點設定表單、連線設定表單、刪除鍵)一律先 await 此 callback,
 *   **嚴格回傳 true 才真的刪除**——回傳 false / undefined / 其他值 / 拋錯一律不刪。
 *   payload = { nodes, conns, from }:
 *     - nodes:即將刪除之節點:直接指定者(依請求之順序)後接其連帶之子孫(依圖內順序; 子流程, 見 Subflow 節)
 *     - conns:即將刪除之連線,含「因節點(含子孫)被刪而連帶刪除」者(供宿主組出確認訊息)
 *     - from:'node-settings' | 'conn-settings' | 'delete-key'
 *   確認進行中(await 尚未回覆)不再受理新的刪除請求,避免重複刪除與多重確認視窗;
 *   await 期間圖若已變動(宿主抽換資料、他途已刪),僅刪除仍存在之目標,`elements-deleted` 之
 *   payload 亦只含實際被刪者;若 await 期間出現「確認 payload 未涵蓋」之新連帶邊或新子孫(如期間新增了
 *   相鄰連線或子節點),整筆刪除以 stale 放棄,不默默擴大刪除範圍。
 *   from 亦可能為 'api'(公開刪除方法)或宿主自訂字串。
 *
 * ─── Deleting(刪除機制契約:核心 / coordinator / 入口三層)───
 * 圖之刪除一律經 src/js/graphMutation.mjs(純函式:解析/去重/連帶/就地套用)+
 * 本元件之 runDelete(coordinator:確認單飛、await 後重 preview、提交、選取與輔助狀態回收、事件排序)。
 * 四個會移除元素之入口——節點設定表單、連線設定表單、刪除鍵、公開方法——共用同一核心與政策:
 *   - 刪節點時其相鄰連線一律連帶移除(參照完整性優先,不留孤兒邊);其子孫節點(node.parent, 見 Subflow 節)與子孫之相鄰連線亦一律連帶;
 *   - 連帶不看任何節點或連線之欄位, 不使整次刪除失敗; 可否刪除只由 opt.funConfirmDeleting 決定。
 *     (破壞性變更: node.deletable / conn.deletable 已移除, 不再讀取; reason 'excluded' 與 excluded 欄位已移除)
 *   - id 以比對鍵比對(字串或有限數值, 1 與 '1' 為同一 id; §16); id 無效或重複之節點/連線自圖中略過(console.warn 一次),
 *     不可被刪除(列入 notFound); 結果與事件中之 id 為元素之原值, requested 與 notFound 為呼叫端所給之值(以比對鍵去重)。
 *
 * @method deleteElements({ nodeIds=[], connIds=[] }, opt={}) → Promise<result>
 *   公開刪除方法。opt.confirm(預設 true; 須為布林)是否經 funConfirmDeleting;opt.from(預設 'api'; 須為非空字串)透傳至閘門與事件;
 *   target 與 opt 須為一般物件(其他視為未給; target 之 nodeIds / connIds 須為陣列, 否則視為空), 只讀自有屬性。
 *   locked 為 UI 手勢鎖,不擋程式化呼叫。
 *   result:{ ok:true, ...elements-deleted payload } 或
 *           { ok:false, reason, notFound? },reason ∈
 *           'empty'(未指定任何 id)|'not-found'(全數不存在)|
 *           'busy'(確認進行中)|'cancelled'(閘門否決)|'confirm-error'(閘門拋錯)|'destroyed'(await 期間元件銷毀)|
 *           'stale'(await 期間出現未經確認之新連帶邊或新子孫)
 * @method deleteNodes(nodeIds, opt) / deleteConns(connIds, opt) — deleteElements 之便捷包裝
 *
 * @method fitView(padding, opt={}) → boolean
 *   padding: CSS 像素, 數值或 { top, right, bottom, left }(對 opt.fitViewPadding 之逐邊覆寫); 未給即 opt.fitViewPadding。
 *   opt.nodeIds(節點 id 陣列): 只取這些節點之範圍, 不存在或隱藏者略過; 未給即全部節點。
 *   opt.maxZoom(正數): 本次之 zoom 上限, 再與 opt.zoomMax 取小。
 *   opt.duration(毫秒, 正數): 動畫移至目標(與 panToNode 同一緩動), 結束時發 viewport-change; 未給或 0 即刻。
 *   數字可為數字字串; 無效之鍵視為未給(opt.debug 為 true 時另出警告)。
 *   回傳是否已套用(或開始套用)新視口; 沒有任何可用節點(含 nodeIds 全數無效、空陣列)時回 false, 視口與進行中之動畫皆不變。
 *   動畫期間圖台尺寸改變(opt.width / opt.height)時, 於下一 tick 以新尺寸重算目標並以剩餘時間續行; 其後之手勢、
 *   fitView、panToNode 使續行作罷(setViewport 不取消動畫, 同既有行為)。padding 沿用既有規則(僅數值)。
 * @method panToNode(nodeId, opt={}) → boolean
 *   將節點移至圖台中心。opt.zoom(> 0 之數值或數字字串, 小於 0.000001 者以 0.000001 計, 不受 opt.zoomMin 與 opt.zoomMax 限制;
 *   未給或無效取目前視口之 zoom); opt.duration(毫秒, 0~2147483647 之數值或數字字串, 0 即刻; 未給或無效取 400);
 *   opt.openPopup(布林 true 時於移動後開啟該節點之資訊彈窗)。opt 須為一般物件, 只讀自有屬性;
 *   opt.debug 為 true 時無效之鍵另出警告(不含傳入之值)。節點不存在回 false。
 *
 * @event resize 圖台尺寸(opt.width / opt.height)變更時發出(於視口補正後), payload { width, height, oldWidth, oldHeight, viewport }.
 *   視口補正: 舊圖台中心之內容於新圖台仍居中(zoom 不變; 地圖庫慣例, 同 Leaflet invalidateSize 之 pan).
 *   fitView 動畫進行中改尺寸者不做上述補正(改由 fit 續行), 此時 viewport 為發出當下之值(動畫中途), 終值見其後之 viewport-change.
 *   本事件於圖台 DOM 更新為新尺寸之前發出: 監聽器內要呼叫 fitView / panToNode 者包在 this.$nextTick 內, 才量得到新尺寸.
 * @event init 初始 viewport 已定案且圖台可互動時發出(首幀後; fitViewOnInit 時於 fit 完成、解除隱藏後之下一 tick), 只發一次.
 * @event elements-deleted 所有刪除路徑完成後皆發出(於 update:* 之後、最後發出),payload:
 *   { from, requested:{nodeIds,connIds}, deleted:{nodeIds,connIds,nodes,conns}, cascades:[{nodeId,connIds}],
 *     descendants:[{nodeId,nodeIds}], notFound:{nodeIds,connIds} }
 *   - deleted.nodes/conns 為被刪當下之深複製快照(JSON 往返,同 getFlowData);id 清單供輕量記帳;deleted 含連帶之子孫;
 *   - cascades 只描述因果(哪條邊因哪個節點而刪),記帳以 deleted.*Ids 為準(已去重);
 *   - descendants 描述哪些子孫因哪個直接指定之節點而刪(子孫同時被直接指定者歸直接指定); 無子流程時為空陣列;
 *   - 不含刪後全量快照(remain):需要者呼叫 getFlowData() 或沿用 update:nodes / update:conns。
 *   刪除只有這一個完成事件。所有入口同一序列:(僅實際變動之集合)update:nodes → update:conns → elements-deleted。
 * @prop {Function} [opt.funValidConnCreating=null]      Custom connection validator fn(connection) → boolean.
 *   須為同步純函式(無副作用): 除放開(commit)外, 拖線中游標移入把手(hover 目標變更)時亦會被呼叫一次,
 *   以即時標示落點可否連線(valid/invalid); 兩處收到之 connection 形狀完全相同({ from, to, fromPosition, toPosition })。
 *   connect-end 事件之第二參數為判定結果 { valid, reason, connection }(第一參數仍為原生 event),
 *   reason ∈ 'no-endpoint'|'unknown-handle'|'self'|'not-connectable'|'missing-node'|'different-level'|'duplicate'|'custom'|'cancelled'|null
 *   ('different-level': 兩端不同層, 只在有子流程時判定; validator 不會收到不同層之候選, 見 Subflow 節)
 *
 * ─── Default Connection ────────────────────────────────────
 * @prop {string}   [opt.defConnType='bezier']            Default conn type: 'bezier' | 'straight' | 'step' | 'smoothstep'
 * @prop {number}   [opt.defConnFontSize=10]              Default conn label font size (px, > 0)
 * @prop {number}   [opt.defConnFontSizeMin=1]            Min font size in settings (> 0)
 * @prop {number}   [opt.defConnFontSizeMax=72]           Max font size in settings (> 0)
 * @prop {string}   [opt.defConnFontColor='#333333']      Default conn label text color
 * @prop {string}   [opt.defConnEdgeColor='#b1b1b1']      Default conn line color
 * @prop {number}   [opt.defConnEdgeWidth=1]              Default conn line width (px, >= 0)
 * @prop {string}   [opt.defConnEdgeDasharray='']         Default conn dash pattern ('' for solid, '5 5' for dashed)
 * @prop {string}   [opt.defConnFromPosition='bottom']   Default from-end side when conn.fromPosition is absent: 'top' | 'right' | 'bottom' | 'left'
 * @prop {string}   [opt.defConnToPosition='top']        Default to-end side when conn.toPosition is absent
 * @prop {string}   [opt.defConnMarkerFrom='']          Default start arrow: '' (none) | 'arrow' (open) | 'arrowclosed' (filled)
 * @prop {number}   [opt.defConnMarkerFromSize=10]      Default start arrow size (px, absolute; > 0, then clamped 4–40)
 * @prop {string}   [opt.defConnMarkerFromFaceColor=''] Default start arrow fill (arrowclosed only; '' = line color darkened 20%)
 * @prop {string}   [opt.defConnMarkerFromEdgeColor=''] Default start arrow outline colour (arrow and arrowclosed; '' = follows line colour)
 * @prop {string}   [opt.defConnMarkerTo='']            Default end arrow: '' | 'arrow' | 'arrowclosed'
 * @prop {number}   [opt.defConnMarkerToSize=10]        Default end arrow size (px, > 0, then clamped 4–40)
 * @prop {string}   [opt.defConnMarkerToFaceColor='']   Default end arrow fill (arrowclosed only; '' = line color darkened 20%)
 * @prop {string}   [opt.defConnMarkerToEdgeColor='']   Default end arrow outline colour (arrow and arrowclosed; '' = follows line colour)
 * @prop {boolean}  [opt.defConnMarkerStraight=true]    Default for conn.markerStraight (bezier only): at each end that has an arrow, the curve
 *   stops at the arrow's base and the last arrow-length segment (size × 10/12) is drawn straight along that side's normal, so the line
 *   enters the arrow through the centre of its base instead of cutting in through a slanted side; false draws the curve to the endpoint.
 *   Per-conn override: conn.markerStraight. Only true / false are accepted; undefined / null mean not given (silent), any other value is
 *   treated as not given and is reported once with console.warn ('[w-flow-vue] invalid opt.… / conn.…'). Not editable in the connection
 *   settings popup.
 * @prop {boolean}  [opt.defConnAnimated=false]           Default conn animation (dashed flow)
 * @prop {number}   [opt.defOffset=24]                    Step/smoothstep routing buffer (px, >= 0; 0 turns right at the connection point)
 * @prop {string}   [opt.defConnPopupDirection='right']   Side of the conn label where its settings popup opens: 'top' | 'right' | 'bottom' | 'left'
 *   (per-conn override: conn.popupDirection, also editable in the popup's Advanced group; any other value means 'right').
 *   Same rule as opt.defNodePopupDirection, relative to the label instead of the node box: the settings anchor (the gear
 *   in hover mode) sits on the label's matching corner, a direction changed while the popup is open applies the next time
 *   it opens, and the popup flips to the opposite side when there is no room.
 */
export default {
    components: {
        FlowCanvas,
        ViewportTransform,
        BackgroundLayer,
        SelectionBox,
        NodeRenderer,
        EdgeRenderer,
        ConnectionLine,
        Controls,
        GroupLayer,
    },
    props: {
        opt: {
            type: Object,
            default: () => ({}),
        },
    },
    provide() {
        return {
            //視口縮放(手勢換算 client 位移 → 畫布位移): getter 注入(高頻手勢狀態, 不進渲染面), 子元件不再自 DOM transform 反解析
            getViewportZoom: () => this.viewport.zoom,
            //拖曳/縮放ghost(細粒度): 回傳該節點進行中之暫時幾何({x,y}或{x,y,width,height}), 無則null
            getDragGhost: (id) => {
                return this.dragPositions[id] || null
            },
            //複選鍵是否生效(行為判準, 非渲染狀態): 供Node/EdgeWrapper之事件handler呼叫;
            //以getter注入而非prop下傳——此值只影響行為不影響渲染輸出, prop形式會使按/放複選鍵時全部wrapper白重渲染一輪
            getMultiSelectActive: () => this.isMultiSelectActive,
            //進行中手勢(一次一手勢)與 popup 開啟閘門(getter注入, 同上慣例; 契約見 spec/流程_互動契約.md §5-§6)
            getActiveGesture: () => this.activeGesture,
            getCanOpenPopup: () => this.canOpenPopup(),
            //刪除確認進行中(getter注入, 同上慣例): 供設定表單之刪除鈕呈現 pending
            getDeleteConfirming: () => this.deleteConfirming,
            //資料欄位誤用之告知(node.outerCornerAnchor、conn.markerStraight 值域不符): 與 opt 誤用同一通道, 每實例同一則只警告一次
            reportOptIssue: (msg) => this.warnOptIssues([msg]),
        }
    },
    data() {
        return {
            inited: false,

            // Viewport
            viewport: { x: 0, y: 0, zoom: 1 },
            //初始視口待定(見根 class vue-flow--pending)
            viewPending: false,

            // Selection
            selectedNodes: [],
            selectedConns: [],

            // UI state
            //框選視覺狀態容器: 容器本身永不替換, 只改box欄位——主模板只讀容器參照,
            //SelectionBox自行依賴box, 拉框每步僅該元件重渲染, WFlowVue不重渲染(與dragPositions同一細粒度模式)
            selectionVisual: { box: null },
            selectionCrossedThreshold: false,
            //節點之量測尺寸(裁示 8): IdMap 以 id 之比對鍵為鍵(§16: 1 與 '1' 同一格); Vue 2 不觀察 Map 之內容, 故
            //值為反應式之格 { width, height }(null = 未量測), 鍵隨 nodes 預建(同 dragPositions): 量測只改格之欄位(讀該格者細粒度更新),
            //鍵集合改變(新增/刪除節點)才換新 Map(讀整個 Map 者更新)
            nodeInternals: new IdMap(),

            // Interactive lock state (opt.locked sets the initial value only;
            // afterwards toggled via the Controls lock button)
            locked: this.opt.locked === true,

            // Drag state
            isDraggingNode: false,
            draggingNodeId: null,
            dragStartPos: null,
            dragNodeStartPositions: null,
            //拖曳/縮放ghost容器: 鍵隨nodes預建(值null=無ghost), 永不整包替換——
            //讀取端(Node/EdgeWrapper)依賴per-key, 拖曳開始/每步/結束皆僅通知被拖節點之讀者, 無全量重渲染;
            //無原型之物件(屬性名即 id 之比對鍵, §16): 'constructor' 等 id 不與內建屬性相撞
            dragPositions: idTable(),

            // Pan state
            isPanning: false,
            panStartPos: null,

            // Connection state
            //建線視覺狀態容器: 同selectionVisual之細粒度模式, active兼作邏輯旗標(單一事實來源,
            //經computed isConnecting供既有守衛/測試讀取); 欄位全數預宣告, 只改欄位不換容器
            connectionVisual: {
                active: false,
                fromX: 0,
                fromY: 0,
                fromPosition: SOURCE_FALLBACK,
                toX: 0,
                toY: 0,
                //游標懸於把手時之曲線進入方位(把手之 data-handle-position; 離開把手回復出發邊之對邊)
                toPosition: TARGET_FALLBACK,
                //游標下落點之即時判定: 'none'(非把手)|'valid'|'invalid'; 僅 ConnectionLine 讀取(細粒度)
                dropStatus: 'none',
            },

            //複選模式(渲染面scalar, 由isMultiSelectActive之watcher維護; 契約見JSDoc「Multi-select mode」)
            multiSelectMode: false,

            //進行中手勢(單值, 一次一手勢): null | 'pan' | 'drag' | 'resize' | 'connect' | 'waypoint' | 'boxselect'
            //(非渲染面; 供守衛與 inject getter 讀取)
            activeGesture: null,
            //根 class 用之渲染面 scalar(僅於 null↔非 null 翻轉時寫入, 與 multiSelectMode 同一慣例)
            gesturing: false,

            //刪除確認進行中(等待宿主 funConfirmDeleting 回覆): 供設定表單之刪除鈕呈現 pending 並防連點
            deleteConfirming: false,

            // Selection state
            isSelecting: false,
            selectionStartPos: null,

            // Key state
            keysPressed: {},

            //子流程之展開狀態(§14.2; 元件持有, 不寫回宿主): 已展開之節點 id(初始全部收合)
            subflowExpanded: [],

            //群組之收合狀態(§15.3; 元件持有, 不寫回宿主): 已收合之群組 id(初始全部展開)
            groupCollapsed: [],

            //展開之框之框頭鈕(§17.6, #325): frameCtlKey(框之 id) → { expand, shift, gear }(NodeWrapper 回報; 只列畫在畫面上之框;
            //鍵加前綴: 響應式之一般物件以 '_isVue'、'__ob__'、'__proto__' 等 id 直接作鍵會與 Vue 2 之內部欄位或原型相撞, §16.1)
            frameControlsById: {},

        }
    },
    watch: {
        //複選模式之transition-only scalar: watcher僅於值真正翻轉時寫入(watcher具值相等檢查),
        //根class綁定此scalar而非isMultiSelectActive推導鏈——keysPressed物件於「任意鍵首按」時整包替換,
        //直接綁computed會使根渲染於無關按鍵時被排程; scalar只在false↔true轉移時觸發一次根渲染
        isMultiSelectActive(v) {
            this.multiSelectMode = v
        },
        //圖台尺寸變更(opt.width/height): 視口補正使舊中心之內容仍居中(zoom 不變), 再發 resize 事件(地圖庫慣例).
        //初始化 pending 中不補正(初始 fit 逕以新尺寸計算); 程式化補正不視為使用者改動 viewport(不影響首次填入節點之初始 fit)
        canvasSize(nv, ov) {
            if (!this.inited || this.viewPending) return
            if (!ov || (nv.width === ov.width && nv.height === ov.height)) return
            //fitView 之動畫進行中(_fitAnim): 改以新尺寸重算 fit 目標並以剩餘時間續行——只維持原中心會停在以舊尺寸算出之目標。
            //重算延至下一 tick(此刻圖台 DOM 尚為舊尺寸, containerSize 取實測 rect); 續行待起期間仍保留 _fitAnim:
            //其間任何視口操作(宿主於 resize 事件內之 fitView / panToNode、手勢、銷毀)皆經 cancelViewportAnimation 清掉它, 續行即作罷;
            //其間尺寸再改仍認得同一請求
            const fa = this._fitAnim
            this.cancelViewportAnimation()
            const touched = this._viewportTouched
            if (fa) {
                this._fitAnim = fa
                this.$nextTick(() => {
                    if (this._fitAnim !== fa) return
                    this._fitAnim = null //重算不成(目標節點已全部移除)時不留續行狀態, 之後之尺寸改變照常維持原中心
                    this.applyFit(fa.req, Math.max(0, fa.end - Date.now()))
                })
            }
            else {
                this.setViewport(recenterForResize(this.viewport, ov, nv))
                this.emitViewportChange()
            }
            this._viewportTouched = touched
            //resize 之 viewport 為發出當下之值: fitView 動畫中者為動畫中途之值(續行於下一 tick 起動), 補正之終值見其後之 viewport-change
            this.$emit('resize', { width: nv.width, height: nv.height, oldWidth: ov.width, oldHeight: ov.height, viewport: { ...this.viewport } })
        },
        //ghost鍵預建: 於節點首次渲染前備妥per-key反應式插槽, 讀者才能建立細粒度依賴
        nodes: {
            immediate: true,
            handler(ns) {
                let addCells = null
                for (const n of (ns || [])) {
                    if (!(n.id in this.dragPositions)) {
                        this.$set(this.dragPositions, n.id, null)
                    }
                    if (n && !this.nodeInternals.has(n.id)) (addCells || (addCells = [])).push(n.id)
                }
                //量測格之鍵預建(一次換一個 Map): 節點首次渲染前備妥, 其後之量測只改格之欄位
                if (addCells) {
                    const m = new IdMap(this.nodeInternals)
                    for (const id of addCells) m.set(id, this.newInternalsCell(null, null))
                    this.nodeInternals = m
                }
                //id 無效或重複之節點已略過(§16.2), 每實例告知一次
                if (this.nodesEff.skipped) this.warnOptIssues(['invalid opt.nodes: node ids must be unique strings or numbers, ignoring those nodes'])
                this.maybeDeferredInitialFit()
                this._pruneNodeTables()
                this._trackReplacedNodes()
            },
        },
        conns: {
            immediate: true,
            handler() {
                if (this.connsEff.skipped) this.warnOptIssues(['invalid opt.conns: conn ids must be unique strings or numbers, ignoring those conns'])
            },
        },
        //子流程之有效樹(§14.1): 懸空/成環之 parent 依 §12 第 7 項各告知一次; 展開集合剔除已不存在或已無子節點者(不發事件, §14.2)
        subflowTree: {
            immediate: true,
            handler(t) {
                if (t) {
                    const msgs = []
                    if (t.issues.dangling) msgs.push('invalid node.parent: must be the id of another node, using top level')
                    if (t.issues.cycle) msgs.push('invalid node.parent: parent chain forms a cycle, using top level')
                    this.warnOptIssues(msgs)
                }
                const ex = this.subflowExpanded
                if (!ex.length) return
                const keep = t ? ex.filter(id => (t.children.get(id) || []).length > 0) : []
                if (keep.length !== ex.length) this.subflowExpanded = keep
            },
        },
        //群組之有效樹(§15.2): 各類收斂每實例告知一次; 收合集合剔除已非有效群組者(不發事件, §15.3)
        groupModel: {
            immediate: true,
            handler(m) {
                //opt.groups 非陣列之告知由 collectOptIssues(optIssues)負責, 宿主日後改為非陣列亦告知
                this.warnOptIssues(groupIssueMessages(m))
                this._pruneCollapsedGroups()
            },
        },
        //宿主改動 opt.groups 或節點而使選取之節點或連線因群組收合不在畫面上者, 自選取移除(§15.3; 刪除鍵只刪看得到之選取)
        groupLayout(g) {
            if (g && this.pruneSelectionForGroups()) this.emitSelectionChange()
        },
        //跨層之連線不畫(§14.5), 每實例告知一次
        subflowCrossLevel: {
            immediate: true,
            handler(v) {
                if (v) this.warnOptIssues(['conns across subflow levels are not drawn'])
            },
        },
        //opt 之誤用(已移除之鍵、設定類鍵族之未知鍵、文字鍵之值非字串): 不擋渲染, 只讓「無聲退回預設」可被觀察
        optIssues: {
            immediate: true,
            handler(msgs) {
                this.warnOptIssues(msgs)
            },
        },
        //節點位置缺漏或無效(以 0 代之): 每實例告知一次(節點數改變而訊息不同者不再告知)
        nodePositionIssue: {
            immediate: true,
            handler(msg) {
                if (!msg || this._positionIssueWarned) return
                this._positionIssueWarned = true
                debugWarn(this.opt, 'nodes', msg)
            },
        },
        opt: {
            handler() {
                if (!this.inited) {
                    this.inited = true
                    //fitViewOnInit 時初始視口由 settleInitialView 於首幀後決定; 否則沿用 center/zoom
                    if (!this.fitViewOnInit) {
                        let vc = this.center
                        this.viewport.x = (vc && vc[0]) || 0
                        this.viewport.y = (vc && vc[1]) || 0
                        this.viewport.zoom = floorZoom(this.zoom)
                    }
                    this.viewPending = true
                }
            },
            immediate: true,
        },
    },
    mounted() {
        this.settleInitialView()
        document.addEventListener('keydown', this.onKeyDown)
        document.addEventListener('keyup', this.onKeyUp)
        document.addEventListener('mousemove', this.onDocMouseMove)
        document.addEventListener('mouseup', this.onDocMouseUp)
        //pointer 通道(觸控/觸控筆, 見 domGesture.isFromMouse): 拖曳期間瀏覽器不補送相容滑鼠事件,
        //平移/拖節點/建線/框選之位移與收尾全在這條鏈上, 故四者共用同一組 pointer 監聽
        document.addEventListener('pointermove', this.onDocPointerMove)
        document.addEventListener('pointerup', this.onDocPointerUp)
        document.addEventListener('pointercancel', this.onDocPointerCancel)
        window.addEventListener('blur', this.onWindowBlur)
    },
    beforeDestroy() {
        //進行中之視口動畫與 fit 之待續行一併取消(銷毀後不得再寫 viewport 或發事件)
        this.cancelViewportAnimation()
        document.removeEventListener('keydown', this.onKeyDown)
        document.removeEventListener('keyup', this.onKeyUp)
        document.removeEventListener('mousemove', this.onDocMouseMove)
        document.removeEventListener('mouseup', this.onDocMouseUp)
        document.removeEventListener('pointermove', this.onDocPointerMove)
        document.removeEventListener('pointerup', this.onDocPointerUp)
        document.removeEventListener('pointercancel', this.onDocPointerCancel)
        window.removeEventListener('blur', this.onWindowBlur)
        //建線進行中被銷毀: 把手上的 data-connect-* 暫態標記為 DOM 屬性, 不隨元件狀態消失,
        //須顯式清理(根 class 隨元素移除自然消失); 此處不發connect-end(元件已在銷毀流程中)
        this.resetConnectGesture()
    },
    computed: {
        //flow 實例識別: DOM adapter 據此檢查 elementFromPoint 撿到的把手是否屬於本實例
        flowId() {
            return `wf-${this._uid}`
        },
        //opt 解析: 單一來源 resolveOpt.mjs(OPT_SPEC 每鍵一個 computed, 名稱即鍵名; 群組型以具名解析函式)
        ...optComputeds(),
        //有效之節點與連線(§16.2): id 無效或重複者全部略過; 無被略過者即 opt.nodes / opt.conns 本身(預設路徑之參照不變, §14.8)
        nodesEff() {
            return effectiveElements(this.rawNodes)
        },
        connsEff() {
            return effectiveElements(this.rawConns)
        },
        nodes() {
            return this.nodesEff.list
        },
        conns() {
            return this.connsEff.list
        },
        //宿主之陣列本身: 新增、刪除就地改之(§4.4); 渲染與查找一律用上列之有效者
        rawNodes() {
            return readDataKey(this.opt, 'nodes') || []
        },
        rawConns() {
            return readDataKey(this.opt, 'conns') || []
        },
        menuInp() {
            return pickMenuOpt(this.opt)
        },
        //圖台尺寸(供 resize 補正之 watcher; 物件形式使寬高同時變更只觸發一次)
        canvasSize() {
            return { width: this.widthInp, height: this.heightInp }
        },
        defConnCreatingStyle() {
            return {
                stroke: this.defConnCreatingEdgeColor,
                strokeWidth: this.defConnCreatingEdgeWidth,
                strokeDasharray: this.defConnCreatingEdgeDasharray,
            }
        },
        //opt 誤用之訊息(僅供警告, 不參與渲染)
        optIssues() {
            return collectOptIssues(this.opt)
        },
        //節點位置缺漏或無效之訊息(只在 opt.debug 為 true 時走訪節點, 否則恆為 '')
        nodePositionIssue() {
            return positionIssue(this.opt, this.nodes)
        },
        //設定表單之顯示文字(內部傳遞): 由各文字 opt 鍵之 computed(OPT_SPEC 之 text kind, 已回退)組成
        //「表單文字 prop 名 → 文字」, 經 Renderer / Wrapper 展開為表單之各文字 prop。對外仍是一句一鍵之 opt
        nodeFormTexts() {
            return pickSettingsTexts('node', this)
        },
        connFormTexts() {
            return pickSettingsTexts('conn', this)
        },
        //節點四角按鈕之設定與子流程之顯示文字(內部傳遞, 對外仍為一句一鍵之 opt): 併為一個物件經 Renderer 下傳, 由 NodeWrapper 展開
        //why: 逐項下傳使預設路徑(無子流程)每個 NodeWrapper 多 6 個 prop 之比對與檢核, NodeRenderer 重繪之常數成本隨之增加;
        //     opt 未變時本物件參照不變, 不致全部 wrapper 白重渲染
        nodeCornerUi() {
            return {
                expandEnabled: this.nodesExpandEnabled,
                expandCorner: this.nodesExpandCorner,
                settingsCorner: this.nodesSettingsCorner,
                expandBtnTooltipText: this.nodesExpandBtnTooltip,
                collapseBtnTooltipText: this.nodesCollapseBtnTooltip,
                subflowCountText: this.nodesSubflowCountText,
            }
        },
        defNode() {
            return resolveDefNode(this.opt)
        },
        defConn() {
            return resolveDefConn(this.opt)
        },

        //(效能重構)拖曳/縮放ghost改由getDragGhost細粒度提供(per-node反應式鍵), 不再整包重建nodes陣列
        //why: 舊renderNodes每步mousemove產新陣列+新物件prop, 使兩Renderer與全部Node/EdgeWrapper(含WPopup/WTooltip子樹)
        //     每步全量重渲染(84節點+95邊實測~128ms/步); 細粒度後僅被拖節點與其相連邊重渲染
        //「複選鍵生效中」而非單純「鍵被按下」: 鎖定 或 宿主關閉multiSelectEnabled 時, 該鍵不具複選語義, 等同沒按
        //why: 單選之active有對應效果(開資訊popup, 宿主據node-click同步外部清單之目前項目), 檢視模式本就該保留;
        //     複選之active則無任何對應效果——選了不能整組拖曳/刪除, 只是一片亮起的框, 反而使人誤認功能故障.
        //     故此處只擋複選與框選, 不動單選; 且該鍵無效時點擊須完整退回單選路徑(照常取得active與popup)
        //觸控裝置不支援複選/框選(業主裁定 2026-09-21, 不另做觸控版):
        //二者之啟動條件是「複選鍵按著」而非某個輸入事件, 無實體鍵盤即恆為 false——
        //補 pointer 通道不能解, 要支援得新增觸控可達之模式切換(長按/工具列 toggle), 屬契約新增, 裁定不做。
        //故觸控下之選取一律為單選(點擊照常取得 active 與 popup), 契約見 spec/流程_互動契約.md §8。
        isBoxSelectActive() {
            return this.can('multiselect') && !!this.keysPressed[this.boxSelectionKeyCode]
        },
        isMultiSelectActive() {
            //elementsSelectable=false 時該鍵無複選語義(等同鎖定之判準): 不進入複選模式, 點擊照常開popup
            return this.can('multiselect') && this.elementsSelectable && !!this.keysPressed[this.multiSelectionKeyCode]
        },
        //建線進行中旗標: 單一事實來源為connectionVisual.active(渲染由ConnectionLine細粒度讀取);
        //此computed供既有守衛與外部測試以原名讀取, 不建立主模板渲染依賴
        isConnecting() {
            return this.connectionVisual.active
        },

        // --- 子流程(§14) ---
        //有效之樹: 無任何 node.parent 時為 null(預設路徑: 不建樹、不建場景, §14.8); hasSubflow 只讀 node.parent
        subflowTree() {
            return hasSubflow(this.nodes) ? buildSubflowTree(this.nodes) : null
        },
        //場景: 只在有效之樹有層級時建立(懸空/成環之 parent 只告知, 不建場景)
        subflowScene() {
            const t = this.subflowTree
            if (!t || !t.hasHierarchy) return null
            const ni = this.nodeInternals
            const dn = this.defNode
            const titleFn = this.funGetSubflowTitle
            const dp = this.dragPositions
            //框內之層有群組者, 其外框、頁籤、收合框併入該框之子內容(§14.3); 群組之模型不讀場景, 故無循環.
            //只有最上層之群組時不注入, 場景亦不讀群組之幾何鍵(§14.8)
            const gm = this.groupModel
            const framed = !!gm && gm.list.some((gid) => {
                const level = gm.byId.get(gid).level
                return level !== null && level !== undefined
            })
            return buildSubflowScene(t, this.conns, this.subflowExpanded, {
                //只讀幾何鍵(字級、頁籤位置、收合框寬高), 不讀收合狀態(收合不改框之大小)與色、線樣式(改色不重算, R12.2)
                levelExtentOf: framed
                    ? (pid, rectOf) => groupLevelExtent(gm, pid, {
                        rectOf,
                        fontSize: this.groupsTitleFontSize,
                        titlePosition: this.groupsTitlePosition,
                        boxWidth: this.groupBoxWidth,
                        boxHeight: this.groupsBoxHeight,
                    })
                    : null,
                //展開之框不量測 DOM(NodeWrapper.reportDimensions 略過框), 收合時之量測於展開期間不再更新(宿主改寬高、縮放取消前之預覽):
                //框以宣告之寬高優先, 未宣告之軸才沿用收合時之量測(§14.3 W/H 之「節點寬/高」)
                sizeOf: (n, asFrame) => {
                    const live = ni.get(n.id)
                    if (!asFrame || !live) return resolveNodeSize(n, live, dn)
                    return resolveNodeSize(n, { width: pxSize(n.width) || live.width, height: pxSize(n.height) || live.height }, dn)
                },
                //框頭標題: opt.funGetSubflowTitle(node) 回字串者, 否則 node.name(§14.3)
                frameTitle: (n) => {
                    if (typeof titleFn === 'function') {
                        let t0
                        try {
                            t0 = titleFn(n)
                        }
                        catch (e) {
                            t0 = undefined
                        }
                        if (typeof t0 === 'string') return t0
                    }
                    return n.name
                },
                //框之拖曳中位置(ghost, 畫面座標): 只讀框之鍵(子孫隨之), 非框之節點之 ghost 不使場景重建
                viewPosOf: (id) => dp[id] || null,
            })
        },
        //畫面上之節點與其尺寸: 無子流程且無群組收合時即 opt.nodes / nodeInternals 本身(identity 不變);
        //群組收合之成員(與其子流程之子孫)不在畫面上(§15.4), 由收合框代之(收合框只供連線端點, 見 edgeNodes)
        viewNodes() {
            const base = this.subflowScene ? this.subflowScene.nodes : this.nodes
            const g = this.groupLayout
            if (!g || !g.hiddenNodes.size) return base
            return base.filter(n => !g.hiddenNodes.has(n.id))
        },
        //量測尺寸(IdMap, 以 id 之比對鍵為鍵, 裁示 8、§16): 展開之框以框之尺寸
        viewInternals() {
            const s = this.subflowScene
            if (!s || s.frames.size === 0) return this.nodeInternals
            const r = new IdMap(this.nodeInternals)
            for (const [id, f] of s.frames) r.set(id, { width: f.width, height: f.height })
            return r
        },
        //節點 id → { count, frame, host }(IdMap, 以 id 之比對鍵為鍵; 只列有子節點者、展開之框與場景副本; 無子流程時為 null)
        subflowInfo() {
            const s = this.subflowScene
            if (!s) return null
            const info = new IdMap()
            for (const v of s.nodes) {
                const count = s.counts.get(v.id) || 0
                const frame = s.frames.get(v.id) || null
                const host = s.hostById.get(v.id) || null
                if (count || frame || host) info.set(v.id, { count, frame, host })
            }
            return info
        },
        subflowLayerCount() {
            return this.subflowScene ? this.subflowScene.layerCount : 0
        },
        //框頭與四角鈕之裁切之大矩形之半邊長(§17.6, #325): 框、第 k ≥ 1 層連線之轉折點與畫面上之節點(上移之連線之端點)所及之範圍,
        //另加第 k ≥ 1 層曲線之控制點之伸出(curvature 大者); 只依場景、繞線與節點(不依框頭鈕之回報, hover 齒輪不使其重算)
        frameClipBound() {
            const s = this.subflowScene
            if (!s || !s.frames.size) return null
            const ni = this.viewInternals
            const dn = this.defNode
            const rects = []
            const rectById = new IdMap()
            for (const n of this.edgeNodes) {
                if (!n) continue
                const r = nodeRectOf(n, ni.get(n.id), dn)
                rects.push(r)
                rectById.set(n.id, r)
            }
            const layers = this.edgeConnLayers
            const pad = frameClipCurvePad(layers, (id) => rectById.get(id) || null)
            return clipBoundOf(frameClipExtent(s.frames, layers, rects) + pad)
        },
        //第 k ≥ 1 層之連線容器之裁切(§17.6, #325): 框頭與四角鈕之洞; 無展開之框時 null(第 k 層不加 clip-path)
        frameClipsByLayer() {
            const s = this.subflowScene
            const bound = this.frameClipBound
            if (!s || bound === null) return null
            const ctl = this.frameControlsById
            return frameClipLayers(s.frames, (id) => ctl[frameCtlKey(id)] || null, this.subflowLayerCount, { bound })
        },
        //建線中之拖線疊於全部圖層之上
        subflowTopZ() {
            return subflowLayerZ(this.subflowLayerCount, 'top')
        },
        subflowCrossLevel() {
            return this.subflowScene ? this.subflowScene.crossLevel : false
        },
        //圖層之 EdgeRenderer 共用之 props(第 0 層者於模板逐一給定, 不經此物件)
        edgeLayerProps() {
            return {
                nodes: this.edgeNodes,
                defNode: this.defNode,
                defConn: this.defConn,
                nodeInternals: this.viewInternals,
                routes: this.sceneRouting ? this.sceneRouting.routes : null,
                selectedConnIds: this.selectedConns,
                infoEnabled: this.connsInfoPopupEnabled,
                locked: this.locked,
                settingsPopupBackgroundColor: this.settingsPopupBackgroundColor,
                settingsPopupTextColor: this.settingsPopupTextColor,
                settingsPopupTextFontSize: this.settingsPopupTextFontSize,
                settingsPopupMaxHeight: this.settingsPopupMaxHeight,
                inforPopupBackgroundColor: this.inforPopupBackgroundColor,
                inforPopupTitleTextColor: this.inforPopupTitleTextColor,
                inforPopupTitleTextFontSize: this.inforPopupTitleTextFontSize,
                inforPopupDescriptionTextColor: this.inforPopupDescriptionTextColor,
                inforPopupDescriptionTextFontSize: this.inforPopupDescriptionTextFontSize,
                settingsEnabled: this.connsSettingsEnabled,
                settingsTrigger: this.connsSettingsTrigger,
                settingsExcludes: this.connsSettingsExcludes,
                formTexts: this.connFormTexts,
            }
        },
        edgeLayerListeners() {
            return {
                'conn-click': this.onConnClick,
                'conn-double-click': this.onConnDoubleClick,
                'conn-context-menu': this.onConnContextMenu,
                'conn-mouseenter': this.onConnMouseEnter,
                'conn-mouseleave': this.onConnMouseLeave,
                'conn-settings-click': this.onConnSettingsClick,
                'conn-settings-update': this.onConnSettingsUpdate,
                'conn-delete-request': this.onConnSettingsDelete,
                'conn-activate': this.onConnActivate,
                'conn-waypoint-start': this.onConnWaypointStart,
                'conn-waypoint-end': this.onConnWaypointEnd,
            }
        },

        // --- 群組(§15) ---
        //有效之群組樹: 未給/空陣列/非陣列為 null(預設路徑不建模型, §15.10); 只讀 opt.groups、節點 id 與子流程之層(不讀樣式與位置)
        groupModel() {
            const gs = readDataKey(this.opt, 'groups')
            if (!hasGroups(gs)) return null
            const t = this.subflowTree
            const levelOf = t ? (id) => (t.parentOf.has(id) ? t.parentOf.get(id) : null) : null
            return buildGroupModel(gs, this.nodes, levelOf)
        },
        //節點 id → 節點(IdMap, 以比對鍵; 只在有群組時建立)
        groupNodeById() {
            if (!this.groupModel) return null
            return indexById(this.nodes)
        },
        //收合框之寬('auto' = 節點寬度之眾數, 同數取大; §15.4)
        groupBoxWidth() {
            const v = this.groupsBoxWidth
            if (v !== 'auto') return v
            const ni = this.nodeInternals
            const dn = this.defNode
            return modeWidth(this.nodes.filter(n => n && !n.hidden).map(n => resolveNodeSize(n, ni.get(n.id), dn).width), resolveNodeSize(null, null, dn).width)
        },
        //群組之版面(外框、頁籤、收合框、被隱藏者、代理連線): 只讀幾何(字級、頁籤位置、收合框寬高), 改色不重算(R12.2);
        //節點拖曳中之 ghost 不讀(外框以放開後之位置更新, §15.11 第 2 項)
        groupLayout() {
            const m = this.groupModel
            if (!m || !m.list.length) return null
            const s = this.subflowScene
            const t = this.subflowTree
            const byId = this.groupNodeById
            const ni = this.nodeInternals
            const dn = this.defNode
            const rectOf = (id) => {
                const n = byId.get(id)
                if (!n || n.hidden) return null
                if (s) return s.visible.has(id) ? (s.rects.get(id) || null) : null
                //節點矩形之單一來源(§17.4; 繞線之障礙同此)
                return nodeRectOf(n, ni.get(id), dn)
            }
            return buildGroupLayout(m, this.groupCollapsed, {
                rectOf,
                levelLayer: (lv) => (s ? (s.layerOf.get(lv) || 0) : 0),
                descendantsOf: (id) => (t && t.hasHierarchy ? descendantIds(t, [id]) : []),
                nodeById: (id) => byId.get(id),
                //合成 id 之避讓含被略過之宿主節點與連線(§15.5、§16.2): 指向被略過節點之連線不得被接到收合框
                idTaken: (id) => this.rawNodes.some(n => hasId(n, id)),
                conns: this.rawConns,
                connsByLayer: s ? s.connsByLayer : [this.conns],
                fontSize: this.groupsTitleFontSize,
                titlePosition: this.groupsTitlePosition,
                boxWidth: this.groupBoxWidth,
                boxHeight: this.groupsBoxHeight,
            })
        },
        //各圖層之外框與收合框([{ layer, outlines, boxes }]; 只列有內容之層)
        groupLayers() {
            const g = this.groupLayout
            if (!g) return []
            const by = new Map()
            const slot = (k) => {
                if (!by.has(k)) by.set(k, { layer: k, outlines: [], boxes: [] })
                return by.get(k)
            }
            for (const o of g.outlines) slot(o.layer).outlines.push(o)
            for (const b of g.boxes) slot(b.layer).boxes.push(b)
            return [...by.values()].sort((a, b) => a.layer - b.layer)
        },
        groupLayer0() {
            const l = this.groupLayers[0]
            return l && l.layer === 0 ? l : null
        },
        groupDeepLayers() {
            return this.groupLayers.filter(l => l.layer > 0)
        },
        //群組之繪製樣式(色、線; 不影響版面)與文字: 經 GroupLayer 下傳
        groupLayerProps() {
            const d = groupLineDash(this.groupsLineStyle, this.groupsLineWidth)
            return {
                groupStyle: {
                    backgroundColor: this.groupsBackgroundColor,
                    lineColor: this.groupsLineColor,
                    lineWidth: this.groupsLineWidth,
                    lineDasharray: d.dasharray,
                    lineCap: d.cap,
                    boxBackgroundColor: this.groupsBoxBackgroundColor,
                    boxTextColor: this.groupsBoxTextColor,
                    titleFontSize: this.groupsTitleFontSize,
                    titleColor: this.groupsTitleColor,
                    titleBorderColor: this.groupsTitleBorderColor,
                    titleBackgroundColor: this.groupsTitleBackgroundColor,
                },
                defNode: this.defNode,
                expandBtnTooltipText: this.groupsExpandBtnTooltip,
                collapseBtnTooltipText: this.groupsCollapseBtnTooltip,
                countText: this.groupsCountText,
            }
        },
        //連線端點之查找用節點: 畫面上之節點 + 收合框(合成節點); 無群組時即 viewNodes
        edgeNodes() {
            const g = this.groupLayout
            if (!g || !g.boxNodes.length) return this.viewNodes
            return this.viewNodes.concat(g.boxNodes)
        },
        //各層之連線(群組收合改接後者); 無群組時同子流程之場景(無子流程時第 0 層即 opt.conns)
        edgeConns0() {
            const r = this.sceneRouting
            if (r) return r.connsByLayer[0]
            return this.conns
        },
        //各層之連線(上移後, §17.6); 無階層時不建(第 0 層經 edgeConns0 即 opt.conns 本身)
        edgeConnLayers() {
            const r = this.sceneRouting
            return r ? r.connsByLayer : []
        },
        //繞線與上移(§17): 只在有階層(子流程之場景或群組之版面)時計算; 無階層為 null, 不呼叫避障(§17.8).
        //拖曳節點或框頭中不重算(§17.7: 參考場景之全場景繞線逾 4 ms; 框頭拖曳時場景隨框之 ghost 逐步重建), 沿用拖曳前之結果;
        //放開後 isDraggingNode 轉 false 即重算(拖曳中本 computed 只依賴 isDraggingNode)
        sceneRouting() {
            if (this.isDraggingNode && routingAtRest.has(this)) return routingAtRest.get(this)
            const r = routeSceneOf(this)
            routingAtRest.set(this, r)
            return r
        },
    },
    methods: {
    // --- Helpers (replace store methods) ---
        //節點自訂區之 scoped slot 函式組(node-content 與外圍 node-top … node-bottom-left): 於渲染時呼叫;
        //各函式 identity 皆未變即回傳上次之同一物件, 使 NodeRenderer/NodeWrapper 之 prop 參照穩定(與 popupSlotFn 同一理由, 見 SlotOutlet 之 why);
        //宿主未給任何一個時回傳 null(節點照舊只顯示 node.name)
        pickNodeSlotFns() {
            const ss = this.$scopedSlots || {}
            const fns = {}
            let any = false
            for (const k of NODE_SLOT_KEYS) {
                const f = ss['node-' + k] || null
                fns[k] = f
                if (f) any = true
            }
            if (!any) {
                this._nodeSlotFns = null
                return null
            }
            const prev = this._nodeSlotFns
            if (prev && NODE_SLOT_KEYS.every(k => prev[k] === fns[k])) return prev
            this._nodeSlotFns = fns
            return fns
        },
        //id 以比對鍵比對(§16): 1 與 '1' 為同一節點; 只查有效之節點(被略過者視為不存在)
        nodeById(id) {
            return this.nodes.find(n => sameId(n.id, id)) || null
        },
        //畫面上之節點(子流程之場景副本; 因祖先收合而不可見者為 null); 無子流程時即 nodeById
        viewNodeById(id) {
            const s = this.subflowScene
            if (!s) return this.nodeById(id)
            return s.viewById.get(id) || null
        },
        //畫面座標 → 資料座標(子流程內之節點減去其層之內容原點, §14.4); 最上層與無子流程時原樣
        toDataPosition(id, p) {
            const s = this.subflowScene
            const off = s ? s.offsets.get(id) : null
            if (!off) return { x: p.x, y: p.y }
            return { x: p.x - off.x, y: p.y - off.y }
        },
        //節點所在之層: 有效之父節點(最上層為 null)與是否在展開之框內; 節點已不存在者為 null
        nodeLayer(id) {
            if (!this.nodeById(id)) return null
            const t = this.subflowTree
            const s = this.subflowScene
            const p = t ? t.parentOf.get(id) : null
            return [p === null ? null : idKey(p), !!(s && s.offsets.has(id))]
        },
        //拖曳、縮放、轉折點拖曳開始時記下所涉節點之層(一次一手勢, 共用 this._gestureLayers), 放開時比對:
        //期間宿主換入之節點換層或已不存在者, 預覽之座標屬原來之層, 一律取消不寫回(§5)
        //idsOf: 回傳所涉節點之 id(開始與放開各呼叫一次; 轉折點拖曳者為連線當下之兩端)
        holdGestureLayers(idsOf) {
            const read = () => JSON.stringify(idsOf().map(id => this.nodeLayer(id)))
            this._gestureLayers = { read, was: read() }
        },
        gestureLayersChanged() {
            const g = this._gestureLayers
            return !!g && g.read() !== g.was
        },
        //拖曳、縮放之位置寫回宿主之節點: position 為物件者就地改 x、y(參照不變), 缺欄者補為反應式之欄; 其餘(未給、非物件)換為新物件
        writeNodePosition(node, p) {
            const o = node.position
            if (o === null || typeof o !== 'object' || Array.isArray(o)) {
                this.$set(node, 'position', { x: p.x, y: p.y })
                return
            }
            for (const k of ['x', 'y']) {
                if (k in o) o[k] = p[k]
                else this.$set(o, k, p[k])
            }
        },
        connById(id) {
            return this.conns.find(c => sameId(c.id, id)) || null
        },
        setSelectedNodes(ids) {
            this.selectedNodes.splice(0, this.selectedNodes.length, ...ids)
        },
        setSelectedConns(ids) {
            this.selectedConns.splice(0, this.selectedConns.length, ...ids)
        },
        clearSelection() {
            this.selectedNodes.splice(0, this.selectedNodes.length)
            this.selectedConns.splice(0, this.selectedConns.length)
        },
        //opt 誤用之警告: 同一則每實例只警告一次(宿主反覆改 opt 不致洗版)
        warnOptIssues(msgs) {
            if (!this._optIssuesWarned) this._optIssuesWarned = {}
            for (const m of (msgs || [])) {
                if (this._optIssuesWarned[m]) continue
                this._optIssuesWarned[m] = true
                console.warn('[w-flow-vue] ' + m)
            }
        },
        //conn 須為物件(陣列等不收), id / from / to 須有比對鍵(§16.1; 0 可用); id 與宿主之任一連線相同者不加入
        //(含被略過之項: 否則加入後與之同值而兩者皆被略過, §16.2); 寫入宿主之陣列本身
        addConn(conn) {
            if (!hasId(conn, conn && conn.id) || !isElementId(conn.from) || !isElementId(conn.to)) return
            if (this.rawConns.some(c => hasId(c, conn.id))) return
            if (!this.nodeById(conn.from) || !this.nodeById(conn.to)) return
            this.rawConns.push(conn)
        },
        //量測格(反應式之 { width, height }): Vue 2 之 Vue.observable(經實例之 $options._base 取得建構子, 元件不 import vue)
        newInternalsCell(width, height) {
            return this.$options._base.observable({ width, height })
        },
        //寫入量測尺寸: 既有之格只改欄位(細粒度); 尚無格者(鍵未預建)才換新 Map
        updateNodeInternals(id, internals) {
            const w = internals ? internals.width : null
            const h = internals ? internals.height : null
            const c = this.nodeInternals.get(id)
            if (c) {
                if (c.width === w && c.height === h) return
                c.width = w
                c.height = h
                return
            }
            const m = new IdMap(this.nodeInternals)
            m.set(id, this.newInternalsCell(w, h))
            this.nodeInternals = m
        },
        //量測尺寸之快照(縮放取消之還原用; 格會被就地改寫, 不可存參照); 未量測者為 null
        snapshotInternals(id) {
            const c = this.nodeInternals.get(id)
            return c && (c.width !== null || c.height !== null) ? { width: c.width, height: c.height } : null
        },
        //節點清單改變、或拖曳與縮放結束後: ghost 表與量測表剪除清單內已無之 id(宿主自行換掉節點者不經 cleanupAfterDelete), 否則兩表只增不減,
        //且日後同 id 之節點會沿用前者之量測。進行中手勢之節點保留, 由該手勢結束時剪除(手勢不因此中斷)。
        //兩表恆含現有之全部節點(watch.nodes 預建), 故筆數相同即無可剪除; 就地刪鍵(不以 $delete 或換 Map 通知: 沒有節點在讀已移除者)
        _pruneNodeTables() {
            const ns = this.nodes || []
            const dp = this.dragPositions
            const ghostIds = Object.keys(dp)
            if (ghostIds.length <= ns.length && this.nodeInternals.size <= ns.length) return
            const keep = new IdSet(ns.map(n => n.id))
            for (const id in this.dragNodeStartPositions) keep.add(id)
            if (this._resizeInternals) keep.add(this._resizeInternals.id)
            for (const id of ghostIds) {
                if (!keep.has(id)) delete dp[id]
            }
            for (const id of [...this.nodeInternals.keys()]) {
                if (!keep.has(id)) this.nodeInternals.delete(id)
            }
        },
        //宿主以同一 id 直接換入另一節點(不同物件且內容不同)者, 前一節點之量測不作數。
        //畫面上之節點於重繪後自行重新量測; 未渲染者(hidden、收合於框或群組內)與展開之框沒有元素可量, 回復為未量測, 尺寸回到宣告值
        _trackReplacedNodes() {
            const prev = this._nodesSeen
            const seen = new IdMap()
            const replaced = []
            for (const n of (this.nodes || [])) {
                seen.set(n.id, n)
                const p = prev && prev.get(n.id)
                if (p && p !== n && needsRemeasure(p, n)) replaced.push(n.id)
            }
            this._nodesSeen = seen
            if (replaced.length) this.$nextTick(() => this._remeasureNodes(replaced))
        },
        _remeasureNodes(ids) {
            if (this._isDestroyed) return
            const byId = new IdMap(((this.$refs.nodeRenderer && this.$refs.nodeRenderer.$refs.wrappers) || []).map(w => [w.node.id, w]))
            for (const id of ids) {
                //縮放中者之量測為預覽值, 結束時另行回報
                if (this._resizeInternals && sameId(this._resizeInternals.id, id)) continue
                const w = byId.get(id)
                if ((!w || w.frame) && this.nodeInternals.has(id)) this.updateNodeInternals(id, null)
                if (w) w.remeasure()
            }
        },
        //倍率之寫入只有此處與初始之 opt.zoom, 皆經 floorZoom(極小之倍率使放大不前進、座標反算為無限大)
        setViewport({ x, y, zoom }) {
            if (x !== undefined) this.viewport.x = x
            if (y !== undefined) this.viewport.y = y
            if (zoom !== undefined) this.viewport.zoom = floorZoom(zoom)
        },

        // --- Initial view(init = 初始 viewport 已定案且可互動) ---
        //首幀(隱藏)已渲染全部節點 → 主動拉取每個節點之實測尺寸(不依賴子元件回報之 tick 數)→ fit → 解除隱藏 → 下一 tick 發 init
        settleInitialView() {
            this.$nextTick(() => {
                if (this.fitViewOnInit && this.hasVisibleNodes()) {
                    this.pullNodeDimensions()
                    this.fitView()
                    this._initialFitDone = true
                }
                this.viewPending = false
                this.$nextTick(() => this.$emit('init'))
            })
        },
        hasVisibleNodes() {
            return this.nodes.some(n => n && !n.hidden)
        },
        pullNodeDimensions() {
            const ws = (this.$refs.nodeRenderer && this.$refs.nodeRenderer.$refs.wrappers) || []
            for (const w of ws) if (w && w.reportDimensions) w.reportDimensions()
        },
        //初始化時無節點者(宿主 mounted 後才填入): 首次由空變非空且使用者尚未改動 viewport → 仍屬初始化, fit 一次
        maybeDeferredInitialFit() {
            if (!this.inited || !this.fitViewOnInit || this._initialFitDone || this._viewportTouched) return
            if (!this.hasVisibleNodes()) return
            this._initialFitDone = true
            this.viewPending = true
            this.$nextTick(() => {
                this.pullNodeDimensions()
                this.fitView()
                this.viewPending = false
            })
        },

        //能力閘門(locked 與各 opt 旗標之組合, 單一表; 各入口不再各自拼寫):
        //  drag / connect / resize / delete-key / multiselect 各對應其 opt 旗標; 其餘動作只看 locked
        can(action) {
            if (this.locked) return false
            switch (action) {
            case 'drag': return this.nodesDraggable
            case 'connect': return this.nodesConnectable
            case 'resize': return this.nodesResizable
            case 'delete-key': return this.deleteKeyEnabled
            case 'multiselect': return this.multiSelectEnabled
            default: return true
            }
        },

        // --- Key handling ---
        //可編輯目標排除: 於輸入框/表單內打字(如設定表單輸入大寫時按Shift)不得被當成畫布快捷鍵——
        //否則Shift會引擎複選模式而關閉使用者正在打字的表單, Delete會誤刪選取節點
        isEditableKeyTarget(e) {
            const t = e.target
            if (!t || !t.tagName) return false
            const tag = t.tagName.toUpperCase()
            //BUTTON 亦排除: 焦點停在設定表單按鈕(如刪除鈕)時按 Delete 不得誤刪畫布選取
            return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || t.isContentEditable === true
        },
        onKeyDown(e) {
            if (this.isEditableKeyTarget(e)) return
            //key-repeat不重建keysPressed: 按住修飾鍵時OS以repeat連發keydown(Windows之Shift亦repeat),
            //每次重建物件會使依賴它之computed失效而重渲染(實測80節點+90邊場景, 20次repeat=全樹渲染20輪);
            //僅首次按下才更新物件; 不early return——Delete長按之連刪語義須保留
            if (!this.keysPressed[e.key]) {
                this.keysPressed = { ...this.keysPressed, [e.key]: true }
            }
            if (this.can('delete-key') && (e.key === this.deleteKeyCode || e.key === 'Delete')) {
                //刪除須經確認閘門(async): 此處不等待其完成, 鍵盤事件不因宿主確認流程而阻塞;
                //長按連發之重複請求由閘門之進行中旗標擋下
                this.deleteSelectedElements()
            }
        },
        onKeyUp(e) {
            //keyup不做編輯目標排除: 若按下發生於畫布而放開時焦點已入輸入框, 仍須清除該鍵避免殘留
            //無此鍵即不重建(如視窗外按下回到視窗才放開), 避免多餘之全樹渲染
            if (!(e.key in this.keysPressed)) return
            const copy = { ...this.keysPressed }
            delete copy[e.key]
            this.keysPressed = copy
        },

        // --- Canvas events ---
        onCanvasClick(event) {
            //只有畫布空白之點擊才代表畫布(分類單一來源 hitTest.classifyHit, 與 onCanvasMouseDown 同一判準)
            if (!isCanvasBlank(event.target, this.$el)) return
            //本次手勢已是框選(於mousedown鎖定)者不清空選取: 是否提交新選取交由endSelection依門檻決定
            //why: canvas-click由FlowCanvas元素層mouseup同步emit, 必先於document層之onDocMouseUp→endSelection,
            //     此處若逕自clearSelection, 框選手勢中途放開會先清掉既有選取
            if (this.isSelecting) {
                this.$emit('pane-click', event)
                return
            }
            this.clearSelection()
            this.$emit('pane-click', event)
        },
        onCanvasContextMenu(event) {
            //工具列(panel)、群組頁籤(group-tab, §15.6)上之右鍵不代表畫布(affordance 不代表宿主, spec §3); 節點/邊自身已 .stop 不會到此
            const kind = classifyHit(event.target, this.$el)
            if (kind === 'panel' || kind === 'group-tab') return
            this.$emit('pane-context-menu', event)
        },
        onCanvasDblClick(event) {
            const kind = classifyHit(event.target, this.$el)
            if (kind === 'panel' || kind === 'group-tab') return
            // Calculate flow-space position from the click
            const rect = this.$refs.canvas.getContainerRect()
            if (!rect) return
            const fp = screenToFlow(clientToLocal(event.clientX, event.clientY, rect), this.viewport)

            this.$emit('canvas-dblclick', {
                event,
                flowX: fp.x,
                flowY: fp.y,
                clientX: event.clientX,
                clientY: event.clientY,
            })
        },
        onCanvasMouseDown(event) {
            //非主鍵不啟動任何畫布層手勢: 判準對齊NodeWrapper.onMouseDown之event.button !== 0
            if (event.button !== 0) return
            //只有按在畫布空白才啟動畫布層手勢(框選/平移); 節點/邊/把手/齒輪/四角/轉折點/工具列各有自己的手勢語義,
            //它們刻意不用@mousedown.stop(stopPropagation會擋掉window層WPopup互斥協調), 故mousedown必定冒泡至此
            if (!isCanvasBlank(event.target, this.$el)) return
            if (this.elementsSelectable && this.isBoxSelectActive) {
                this.startSelection(event)
                return
            }
            if (this.panOnDrag) {
                this.startPan(event)
            }
        },
        //捏合(觸控雙指)之讓位: 第二指落下時單指平移之起點已無意義, 先取消平移再進入捏合
        onCanvasPinchStart() {
            if (this.isPanning) this.cancelPan()
            this._pinch = { scale: 1, from: null }
        },
        //捏合縮放(只縮放不平移): scale 為兩指距離與捏合開始時之比, clientX/Y 為開始時兩指之中點, 兩者於整個手勢固定以開始時為準;
        //每一步皆自開始時之視口算起(與滾輪縮放同一 zoomAroundPoint): 結果只由兩指之現況決定, 與中途之步數及兩指整體之移動無關
        onCanvasPinch({ scale, clientX, clientY }) {
            if (!scale || !isFinite(scale)) return
            const p = this._pinch || (this._pinch = { scale: 1, from: null })
            const prevScale = p.scale
            p.scale = scale
            const rect = this.$refs.canvas.getContainerRect()
            //一次一手勢: 拖節點/建線/框選/縮放/轉折點進行中不介入(其座標換算以當下 zoom 為基準, 中途改 zoom 會錯位); 之後再介入者自當下重新起算
            if (!this.zoomOnPinch || this.activeGesture || !rect) {
                p.from = null
                return
            }
            this.cancelViewportAnimation()
            const vp = this.viewport
            //首步, 或視口於手勢中被他途改寫(宿主之 setViewport 等): 以當下之視口起算, 不蓋掉該次改寫
            if (!p.from || vp.x !== p.to.x || vp.y !== p.to.y || vp.zoom !== p.to.zoom) p.from = { x: vp.x, y: vp.y, zoom: vp.zoom, scale: prevScale }
            //fitView 可低於 zoomMin: 以起算時之值為下界(與滾輪同一判準)
            const newZoom = clampZoom(p.from.zoom * (scale / p.from.scale), this.zoomMin, this.zoomMax, p.from.zoom)
            this.setViewport(zoomAroundPoint(p.from, clientToLocal(clientX, clientY, rect), newZoom))
            p.to = { x: this.viewport.x, y: this.viewport.y, zoom: this.viewport.zoom }
            this.emitViewportChange()
        },
        onCanvasWheel(event) {
            if (!this.zoomOnScroll) return
            //滾輪縮放亦為viewport寫入者, 先取消程式動畫避免二者互相覆寫
            this.cancelViewportAnimation()
            const delta = -event.deltaY * 0.001
            const vp = this.viewport
            //fitView 可低於 zoomMin: 以當前值為下界, 滾輪不得把視圖跳回(viewport.clampZoom)
            const newZoom = clampZoom(vp.zoom + delta * vp.zoom, this.zoomMin, this.zoomMax, vp.zoom)
            const rect = this.$refs.canvas.getContainerRect()
            if (!rect) return
            this.setViewport(zoomAroundPoint(vp, clientToLocal(event.clientX, event.clientY, rect), newZoom))
            this.emitViewportChange()
        },

        // --- Document-level mouse ---
        onDocMouseMove(event) {
            //按鍵已放開卻仍處於進行中狀態: 代表收尾事件未送達(於瀏覽器視窗外放開/視窗失焦/手勢被原生拖曳接管),
            //此時須主動走既有收尾路徑清除狀態; 只return不清狀態無效, 旗標續留為真下次移動仍會誤判
            if ((event.buttons & 1) === 0) {
                //建線不併入onDocMouseUp: endConnect以事件座標做drop落點判定, 而此處是「回到文件後的第一次移動」,
                //其座標已非放開當下位置, 交給endConnect會把途經之target handle誤判為落點, 建立使用者從未放開過的連線
                //(已重現: 回來後第一次mousemove落在另一節點之target handle即產生conn並發update:conns)
                if (this.isConnecting) {
                    this.cancelConnect(event)
                }
                if (this.isPanning || this.isDraggingNode || this.isSelecting) {
                    this.onDocMouseUp(event)
                }
                return
            }
            if (this.isPanning) {
                this.doPan(event)
            }
            else if (this.isDraggingNode) {
                this.doDrag(event)
            }
            else if (this.isConnecting) {
                this.doConnect(event)
            }
            else if (this.isSelecting) {
                this.doSelection(event)
            }
        },
        //pointer 通道之位移/收尾(觸控/觸控筆): 與滑鼠共用同一套判準與狀態機, 只在入口分流
        //(滑鼠同時送 pointer 與 mouse 兩套事件, 此處跳過滑鼠, 否則同一次移動會被處理兩遍)
        onDocPointerMove(event) {
            if (isFromMouse(event)) return
            this.onDocMouseMove(event)
        },
        onDocPointerUp(event) {
            if (isFromMouse(event)) return
            this.onDocMouseUp(event)
        },
        //pointercancel: 手勢被系統中斷(非使用者放開)。其座標實測為 (0,0), 不得交給 endConnect 做落點判定,
        //故一律走取消路徑(與上鎖同一分派), 與 blur 之「平移/拖曳提交」語義區隔
        onDocPointerCancel(event) {
            if (isFromMouse(event)) return
            this.endActiveGesture('cancel', event)
        },
        onWindowBlur(event) {
            //視窗失焦後不會再收到mouseup與keyup, 於此統一收尾避免狀態黏住(終止分派見 endActiveGesture)
            this.endActiveGesture('blur', event)
            this.keysPressed = {}
        },
        onDocMouseUp(event) {
            if (this.isPanning) {
                this.endPan()
            }
            if (this.isDraggingNode) {
                this.endDrag(event)
            }
            if (this.isConnecting) {
                this.endConnect(event)
            }
            if (this.isSelecting) {
                this.endSelection(event)
            }
        },

        // --- Gesture lifecycle(一次一手勢, spec/流程_互動契約.md §5) ---
        //啟動: 設 activeGesture、根 class(渲染面 scalar 僅於翻轉時寫入)、擁有者標記(dataset, 不觸發重渲染)、關閉全部 popup。
        //why 關 popup: 把手/四角之 mousedown 帶 .stop, WPopup 掛在 window 之互斥關閉收不到(實測 A 之 popup 於自 B 拉線/縮放 B
        //期間整段不關); 統一於手勢啟動處關閉, 各手勢入口不再各自為政
        //回傳是否取得手勢: 已有進行中手勢即拒絕(一次一手勢之唯一斷言, 各入口先 acquire 再建立副作用)
        beginGesture(type, ownerEl) {
            if (this.activeGesture) return false
            this.activeGesture = type
            if (!this.gesturing) this.gesturing = true
            this._gestureOwnerEl = ownerEl || null
            setDomFlag(this._gestureOwnerEl, 'data-gesture-owner', true)
            this.closeAllPopups()
            return true
        },
        //結束: 只有同型手勢才清除(防他手勢之收尾誤清), 收尾路徑(mouseup/blur/destroy/上鎖)共用
        endGesture(type) {
            if (this.activeGesture !== type) return
            this.activeGesture = null
            if (this.gesturing) this.gesturing = false
            setDomFlag(this._gestureOwnerEl, 'data-gesture-owner', null)
            this._gestureOwnerEl = null
            //手勢期間保留之節點(已不在清單內者)於此剪除
            if (type === 'drag' || type === 'resize') this._pruneNodeTables()
        },
        //popup 開啟閘門(overlay 規則 §6): 供 Node/EdgeWrapper 經 inject 讀取, 含公開 API 與 panToNode 之延遲開啟
        canOpenPopup() {
            return !this.isMultiSelectActive && !this.activeGesture
        },
        closeAllPopups() {
            const ns = (this.$refs.nodeRenderer && this.$refs.nodeRenderer.$refs.wrappers) || []
            for (const w of ns) if (w && w.closePopups) w.closePopups()
            for (const w of this.edgeWrappers()) if (w && w.closePopups) w.closePopups()
        },
        //全部連線之 EdgeWrapper(第 0 層與子流程之各圖層)
        edgeWrappers() {
            const out = []
            const rs = [this.$refs.edgeRenderer, ...(this.$refs.edgeLayerRenderers || [])]
            for (const r of rs) {
                const ws = (r && r.$refs.wrappers) || []
                for (const w of ws) out.push(w)
            }
            return out
        },
        //上鎖切換時之手勢政策(§5): connect/boxselect/pan 取消; drag 取消提交(ghost 復原不寫回);
        //resize/waypoint 由子元件持有監聽, 子元件監看 locked prop 即時取消(node-resize-cancel / conn-waypoint-end cancelled),
        //其收尾事件若仍到達亦依 locked 拒絕提交(onNodeResizeEnd / onConnSettingsUpdate, 縱深第二層)
        cancelGesturesForLock() {
            this.endActiveGesture('lock')
        },
        //WFlowVue 持有之手勢於 blur / lock 之終止分派(契約 §5 終止列; 單一表, 新增手勢於此登記):
        //  pan:       blur 提交(平移無提交語義, 只發 viewport-change) / lock 取消
        //  drag:      blur 以最後 ghost 提交(event 為 blur 事件, endDrag 不讀座標) / lock 取消提交(ghost 復原不寫回)
        //  boxselect: 皆取消(失焦後回到視窗之過期框不得覆寫選取)
        //  connect:   皆取消(失焦無「放開當下」之有效座標, 不做落點判定)
        //  resize / waypoint: 由子元件持有 document 監聽(blur 經 domGesture 收尾; lock 經 locked prop watcher 取消), 此處不涉
        endActiveGesture(reason, event) {
            switch (this.activeGesture) {
            case 'pan':
                if (reason === 'blur') this.endPan()
                else this.cancelPan()
                break
            case 'drag':
                if (reason === 'blur') this.endDrag(event)
                else this.cancelDrag()
                break
            case 'boxselect':
                this.cancelSelection()
                break
            case 'connect':
                this.cancelConnect(event)
                break
            default:
                break
            }
        },
        cancelDrag() {
            if (this.dragNodeStartPositions) {
                //ghost 插槽於節點被刪時已移除, 只復原仍存在者
                for (let id in this.dragNodeStartPositions) {
                    if (id in this.dragPositions) this.dragPositions[id] = null
                }
            }
            this.isDraggingNode = false
            this.draggingNodeId = null
            this.dragStartPos = null
            this.dragNodeStartPositions = null
            this._gestureLayers = null
            this.endGesture('drag')
        },
        onNodeResizeStart({ node, el }) {
            this.beginGesture('resize', el)
            this.holdGestureLayers(() => (node ? [node.id] : []))
            //子流程內之節點: 記下縮放開始時其層之內容原點(寫回換算用, 見 onNodeResizeEnd); 無子流程時為 null
            const s = this.subflowScene
            this._resizeOffset = (s && node) ? (s.offsets.get(node.id) || null) : null
            //縮放預覽會寫入 nodeInternals(onNodeResize); 取消時還原為開始前之量測——節點若隨即畫成框(場景改變取消縮放)即不再量測, 預覽尺寸會殘留
            this._resizeInternals = node ? { id: node.id, prev: this.snapshotInternals(node.id) } : null
        },
        onNodeResizeCancel({ nodeId }) {
            this._resizeOffset = null
            this._gestureLayers = null
            const ri = this._resizeInternals
            this._resizeInternals = null
            //沒有預覽者(按下而未移動)量測值未被預覽改寫, 不還原: 按住期間節點之實際尺寸改變者已是新值
            if (ri && sameId(ri.id, nodeId) && this.dragPositions[nodeId]) {
                //開始前未量測者回復為未量測(格保留, 欄位為 null: 尺寸回到宣告值)
                if (ri.prev) this.updateNodeInternals(nodeId, ri.prev)
                else if (this.nodeInternals.has(nodeId)) this.updateNodeInternals(nodeId, { width: null, height: null })
            }
            if (nodeId in this.dragPositions) this.dragPositions[nodeId] = null
            this.endGesture('resize')
        },
        onConnWaypointStart({ conn, el }) {
            this.beginGesture('waypoint', el)
            this.holdGestureLayers(() => {
                const c = this.connById(conn.id)
                return c ? [c.from, c.to] : []
            })
        },
        onConnWaypointEnd() {
            this._gestureLayers = null
            this.endGesture('waypoint')
        },

        // --- Pan ---
        startPan(event) {
            //手動平移優先於程式動畫, 否則二者同時寫viewport而互相覆寫
            if (!this.beginGesture('pan', null)) return
            this.cancelViewportAnimation()
            this.isPanning = true
            this.panStartPos = { x: event.clientX, y: event.clientY }
        },
        doPan(event) {
            const dx = event.clientX - this.panStartPos.x
            const dy = event.clientY - this.panStartPos.y
            this.panStartPos = { x: event.clientX, y: event.clientY }

            let x = this.viewport.x + dx
            let y = this.viewport.y + dy

            if (this.panLimits) {
                const clamped = clampPosition({ x, y }, this.panLimits)
                x = clamped.x
                y = clamped.y
            }

            this.viewport.x = x
            this.viewport.y = y
        },
        endPan() {
            this.isPanning = false
            this.panStartPos = null
            this.endGesture('pan')
            this.emitViewportChange()
        },
        //取消平移(上鎖切換): 已平移之 viewport 不回退(平移無提交語義), 只收手勢、不再發 viewport-change
        cancelPan() {
            this.isPanning = false
            this.panStartPos = null
            this.endGesture('pan')
        },

        // --- Node drag ---
        //於節點mousedown當下先行選取(拖曳本身延後至跨越位移門檻才由onNodeDragStart啟動)。
        //守衛與選取條件皆與修正前之onNodeDragStart一致, 故選取時機不因拖曳延後而改變。
        onNodeDragPrepare({ node }) {
            if (!this.can('drag')) return
            //已在選取集合內者不塌陷選取, 否則框選一組後直接拖其中一顆會只搬動該顆
            //(單純點擊仍由onNodeClick收斂為單選, 故單擊改選這顆之行為不變)
            //elementsSelectable=false 不選取(§7: 點擊節點不改選取; 2026-12-10 F16 同類之第 5 處, 原無此守衛, 按下節點即被選取)
            if (this.elementsSelectable && this.selectNodesOnDrag && !this.isMultiSelectActive && !includesId(this.selectedNodes, node.id)) {
                this.setSelectedNodes([node.id])
                this.setSelectedConns([])
            }
        },
        onNodeDragStart({ node, event, moveEvent }) {
            if (!this.can('drag')) return

            // Cache start positions for drag
            //拖曳成員過濾: hidden(未渲染)與draggable:false之節點不得被同組節點連帶搬走, 否則該旗標語義被破壞
            //(過濾與早退須在設isDraggingNode之前, 否則早退會留下isDraggingNode為真之黏住狀態)
            //起點取畫面上之位置(子流程內之節點為框內之畫面座標, ghost 同一座標系; 因祖先收合而不可見者不搬, §14.4)
            const canMove = (n) => !!n && !n.hidden && flagOf(n.draggable, this.nodesDraggable)
            //無原型之表(屬性名即 id 之比對鍵, §16): for...in 取回之鍵為字串, 查找一律經 nodeById / IdMap
            const starts = idTable()
            this.selectedNodes.forEach(id => {
                const n = this.viewNodeById(id)
                if (canMove(n)) starts[id] = nodePosition(n)
            })
            if (!starts[node.id]) {
                const n = this.viewNodeById(node.id)
                if (canMove(n)) starts[node.id] = nodePosition(n)
            }
            if (!starts[node.id]) return
            //一次一手勢(縱深第二層: NodeWrapper.onMouseDown 已擋): 先取得手勢再建立狀態
            //節點元素以 data-id 之值比對(不以 id 組選擇器: 含 " 或 \ 之 id 使選擇器語法錯誤而拋錯, §16.1)
            const ownerEl = [...this.$el.querySelectorAll('.vue-flow__node')].find(el => el.getAttribute('data-id') === idKey(node.id)) || null
            if (!this.beginGesture('drag', ownerEl)) return

            this.isDraggingNode = true
            this.draggingNodeId = node.id
            this.dragStartPos = { x: event.clientX, y: event.clientY }
            this.dragNodeStartPositions = starts
            this.holdGestureLayers(() => Object.keys(starts))

            //啟用被拖節點之ghost(per-key賦值, 僅通知讀該鍵之元件), 之後每步僅原地改x/y
            for (let id in starts) {
                if (!(id in this.dragPositions)) {
                    this.$set(this.dragPositions, id, null)
                }
                this.dragPositions[id] = { x: starts[id].x, y: starts[id].y }
            }

            this.$emit('node-drag-start', { node, event })

            //立即套用跨門檻的這一次mousemove: document層之onDocMouseMove於本輪事件已先看過
            //(當時isDraggingNode仍為false而返回), 不補這一次則跨門檻後立刻放開將完全沒有位移
            if (moveEvent && this.isDraggingNode) {
                this.doDrag(moveEvent)
            }
        },
        doDrag(event) {
            const zoom = this.viewport.zoom
            const dx = (event.clientX - this.dragStartPos.x) / zoom
            const dy = (event.clientY - this.dragStartPos.y) / zoom
            const snap = this.snapToGrid

            for (let id in this.dragNodeStartPositions) {
                const start = this.dragNodeStartPositions[id]
                let x = start.x + dx
                let y = start.y + dy
                if (snap) {
                    const s = snapPosition({ x, y }, this.snapGridSize)
                    x = s.x
                    y = s.y
                }
                const gg = this.dragPositions && this.dragPositions[id]
                if (gg) {
                    gg.x = x
                    gg.y = y
                }
            }
        },
        endDrag(event) {
            //上鎖中之拖曳取消提交(§5): ghost 復原, 不寫回不發 update:nodes; 任一成員已換層或不存在者亦整個取消
            if (this.locked || this.gestureLayersChanged()) {
                this.cancelDrag()
                return
            }
            // Write final positions back to opt.nodes, 並關閉ghost(per-key設回null)
            //子流程(§14.4): ghost 為畫面座標, 寫回減去其層之內容原點(取拖曳當下之場景: 框與其子孫同拖時相對位置不變);
            //先算出全部寫回值再寫入(寫入會使場景重建而改變其他成員之內容原點);
            //放開時回到起點之成員不寫回(position 之寫法維持原樣), 全部皆然即不發 update:nodes(宿主據此判定有未儲存之變更)
            const writes = []
            if (this.dragNodeStartPositions) {
                for (let id in this.dragNodeStartPositions) {
                    let pos = this.dragPositions[id]
                    let node = this.nodeById(id)
                    let start = this.dragNodeStartPositions[id]
                    if (node && pos && (pos.x !== start.x || pos.y !== start.y)) writes.push([node, this.toDataPosition(id, pos)])
                }
                for (const [node, p] of writes) this.writeNodePosition(node, p)
                for (let id in this.dragNodeStartPositions) {
                    this.dragPositions[id] = null
                }
            }
            const dragNode = this.nodeById(this.draggingNodeId)
            this.isDraggingNode = false
            this.draggingNodeId = null
            this.dragStartPos = null
            this.dragNodeStartPositions = null
            this._gestureLayers = null
            this.endGesture('drag')
            if (dragNode) {
                this.$emit('node-drag-stop', { node: dragNode, event })
            }
            if (writes.length) this.emitNodesUpdate()
        },

        // --- Connection ---
        onConnectStart(payload) {
            if (!this.can('connect')) return
            //複選模式中不啟動建線(把手已隱藏, 此為縱深第二層; 守衛先於任何狀態/標記之設定)
            if (this.isMultiSelectActive) return
            //任一邊之把手皆可出發(spec §4); 方位非四值即不啟動
            if (!isSide(payload.handlePosition)) return
            //重入守衛(縱深第二層, Handle已擋非主鍵): 拉線途中他途再送connect-start不得重跑啟動流程,
            //否則出發把手標記/狀態被改寫而失去清理參照; 一次一手勢: 他手勢進行中亦不啟動
            if (this.isConnecting) return
            //節點不存在即不啟動: 此檢查須先於狀態設定, 否則早退會留下isConnecting與把手標記
            //(子流程: 取畫面上之節點, 起點為其畫面座標, §14.5)
            const node = this.viewNodeById(payload.nodeId)
            if (!node) return

            //出發 endpoint(preview/commit 共用之判定輸入; element 供暫態視覺標記與清理)
            const originEl = payload.event
                ? (payload.event.currentTarget || (payload.event.target && payload.event.target.closest && payload.event.target.closest('.vue-flow__handle')))
                : null
            //出發節點元素: 標 data-connect-origin-node 使其全部其他把手立即呈 not-allowed(自我連線, 純 CSS 不需 hover 判定)
            const originNodeEl = originEl && originEl.closest ? originEl.closest('.vue-flow__node') : null
            //一次一手勢: 先取得手勢, 再設出發端點與 DOM 標記(否則被拒時留下標記無人清理)
            if (!this.beginGesture('connect', originNodeEl)) return
            this._connectOrigin = {
                nodeId: payload.nodeId,
                position: payload.handlePosition,
                connectable: true,
                element: originEl || null,
                nodeElement: originNodeEl,
            }
            this._connectHoverEl = null
            setHandleConnectRole(originEl, 'origin')
            setDomFlag(originNodeEl, 'data-connect-origin-node', true)

            this.connectionVisual.active = true

            //起點 = 出發邊之連接點(與把手渲染同一 fraction 基準)
            const pos = getHandlePosition(node, payload.handlePosition, this.viewInternals.get(payload.nodeId) || {}, this.defNode)
            this.connectionVisual.fromX = pos.x
            this.connectionVisual.fromY = pos.y
            this.connectionVisual.fromPosition = payload.handlePosition
            this.connectionVisual.toX = pos.x
            this.connectionVisual.toY = pos.y
            this.connectionVisual.toPosition = this.defaultFarPosition()
            this.connectionVisual.dropStatus = 'none'

            this.$emit('connect-start', {
                nodeId: payload.nodeId,
                handlePosition: payload.handlePosition,
            })
        },
        doConnect(event) {
            const rect = this.$refs.canvas.getContainerRect()
            if (!rect) return
            const vp = this.viewport
            const fp = screenToFlow(clientToLocal(event.clientX, event.clientY, rect), vp)
            this.connectionVisual.toX = fp.x
            this.connectionVisual.toY = fp.y
            //游標下落點之即時判定(對齊 React Flow/Vue Flow: 拖曳中逐 hover 目標評估, 非只在放開時):
            //僅於「游標下把手 identity 改變」時判定一次並標記, 不逐幀重算(validator 呼叫紀律)
            const handleEl = findHandleElAt(event.clientX, event.clientY)
            if (handleEl !== this._connectHoverEl) {
                setHandleConnectStatus(this._connectHoverEl, null)
                this._connectHoverEl = handleEl
                let status = 'none'
                let toPosition = this.defaultFarPosition()
                if (handleEl) {
                    const target = this.uncoveredEndpoint(this.canonicalEndpoint(describeHandleEndpoint(handleEl, this.flowId)))
                    if (target) {
                        //preview 與 commit 共用 assessConnection(相同 endpoint 對必得相同結論);
                        //宿主 validator 拋錯視為 invalid(hover 屬預覽, 不得讓 mousemove listener 逐次拋錯;
                        //commit 路徑之拋錯由 endConnect 之 finally 保證清理後原樣上拋)
                        let r
                        try {
                            r = assessConnection(this.canonicalEndpoint(this._connectOrigin), target, {
                                nodes: this.nodes, conns: this.conns, validator: this.funValidConnCreating, levelOf: this.subflowLevelOf(),
                            })
                        }
                        catch (e) {
                            r = { valid: false }
                        }
                        status = r.valid ? 'valid' : 'invalid'
                        if (target.position) toPosition = target.position
                        setHandleConnectStatus(handleEl, status)
                    }
                    //他 flow 實例之把手(describe 回 null): 不標記不反應, status 維持 'none'
                }
                if (this.connectionVisual.dropStatus !== status) this.connectionVisual.dropStatus = status
                if (this.connectionVisual.toPosition !== toPosition) this.connectionVisual.toPosition = toPosition
            }
        },
        endConnect(event) {
            //落點判定與 commit: 與 doConnect 之 preview 共用 describeHandleEndpoint + assessConnection,
            //不另手組 connection(preview/commit 同源, 不會分家)。
            //候選 { from, to, fromPosition, toPosition }: 出發端為 from, 落點端為 to, 兩端方位即各自所在之邊
            let result = { valid: false, reason: 'no-endpoint', connection: null }
            try {
                const handleEl = findHandleElAt(event.clientX, event.clientY)
                const target = this.uncoveredEndpoint(this.canonicalEndpoint(describeHandleEndpoint(handleEl, this.flowId)))
                if (target && this._connectOrigin) {
                    //起點亦換回節點當下之原值: 拖曳期間宿主改寫同一節點之 id 寫法(1 → '1')時, 候選與新邊取當下之值(§16.1)
                    result = assessConnection(this.canonicalEndpoint(this._connectOrigin), target, {
                        nodes: this.nodes, conns: this.conns, validator: this.funValidConnCreating, levelOf: this.subflowLevelOf(),
                    })
                    if (result.valid) {
                        const connection = result.connection
                        const connId = `e${connection.from}-${connection.to}`
                        //拖曳建線之新邊: to 端自動帶實心箭頭(方向可見; 宿主可於表單改為 None/線式)
                        const conn = {
                            //與宿主之任一連線(含被略過者, §16.2)同 id 即另取, 否則 addConn 拒收
                            id: this.rawConns.some(c => hasId(c, connId)) ? generateId() : connId,
                            ...connection,
                            markerTo: 'arrowclosed',
                        }
                        this.addConn(conn)
                        this.emitConnsUpdate()
                        this.$emit('connect', connection)
                    }
                }
            }
            finally {
                //清理入 finally: validator/addConn/宿主事件handler拋錯時不得留下建線狀態與把手標記
                //(原版清理接在 commit 之後循序執行, 中途拋錯即黏死 isConnecting 與全域樣式)
                //connect-end 第二參數為判定結果(additive): 宿主可據 reason 說明為何未建線
                this.$emit('connect-end', event, { valid: result.valid, reason: result.reason, connection: result.connection })
                this.resetConnectGesture()
            }
        },
        //取消建線: 不做落點判定亦不建立連線, 供視窗失焦與buttons補收尾使用——二者皆無「放開當下」之有效座標,
        //交由endConnect會以錯誤座標做drop hit-test; 仍發connect-end使宿主能收尾自身UI(與endDrag於失焦時照發node-drag-stop同理)
        cancelConnect(event) {
            if (!this.isConnecting) return
            this.$emit('connect-end', event, { valid: false, reason: 'cancelled', connection: null })
            this.resetConnectGesture()
        },
        //建線手勢之統一清理(正常放開/取消/銷毀共用): 重置視覺容器欄位、清除出發與hover把手之暫態標記。
        //把手標記為 DOM dataset(非反應式), 必須顯式清除; 重複呼叫安全(setHandleConnectXxx 對 null 無操作)
        resetConnectGesture() {
            this.connectionVisual.active = false
            this.connectionVisual.dropStatus = 'none'
            this.connectionVisual.toPosition = 'top'
            setHandleConnectStatus(this._connectHoverEl, null)
            this._connectHoverEl = null
            if (this._connectOrigin) {
                setHandleConnectRole(this._connectOrigin.element, null)
                setDomFlag(this._connectOrigin.nodeElement, 'data-connect-origin-node', null)
            }
            this._connectOrigin = null
            this.endGesture('connect')
        },
        //建線之落點: 圖台 DOM 之 data-id 恆為字串, 換回節點 id 之原值(§16.1 第 4 項): 數值 id 之節點方能建線,
        //候選與新邊之 from / to 為兩端節點之原值; 找不到節點者原樣(由 assessConnection 判 missing-node)
        canonicalEndpoint(ep) {
            if (!ep) return ep
            const n = this.nodeById(ep.nodeId)
            return n && n.id !== ep.nodeId ? { ...ep, nodeId: n.id } : ep
        },
        //建線之落點: 整個落在較高圖層之框內者(被框身蓋住)不作為落點(§14.4), 視同游標下無把手; 無子流程時原樣
        uncoveredEndpoint(target) {
            const s = this.subflowScene
            if (target && s && s.covered.has(target.nodeId)) return null
            return target
        },
        //建線之層級判定(§14.5): 有層級時回 (id) => 有效之 parent(最上層 null); 無子流程時回 null(不判定 different-level)
        subflowLevelOf() {
            const t = this.subflowTree
            if (!t || !t.hasHierarchy) return null
            return (id) => (t.parentOf.has(id) ? t.parentOf.get(id) : null)
        },
        //建線中無 hover 把手時之遠端預設方位: 出發邊之對邊(自 right 出發即預覽線以 left 進入游標)
        defaultFarPosition() {
            return oppositeSide(this.connectionVisual.fromPosition)
        },

        // --- Selection ---
        onNodeClick({ node, event }) {
            //本次手勢已被接受為拖曳者不再視為點擊: NodeWrapper之@mouseup綁在節點元素上,
            //必先於document層之onDocMouseUp→endDrag觸發, 故此刻isDraggingNode仍為true即代表拖曳成立。
            //(涵蓋「跨門檻拖出後又移回原點放開」之情形——該情形最終位移為0, 僅靠距離判準無法辨識)
            if (this.isDraggingNode) return
            //複選鍵未生效時(含鎖定/宿主關閉複選)一律走單選路徑: 該節點取得active, 宿主據node-click同步外部清單
            //elementsSelectable=false 只擋選取(不改選取、不發 selection-change), node-click 照發(§7, 2026-12-10 F16)
            if (this.elementsSelectable) {
                if (this.isMultiSelectActive) {
                    const idx = indexOfId(this.selectedNodes, node.id)
                    if (idx === -1) {
                        this.selectedNodes.push(node.id)
                    }
                    else {
                        this.selectedNodes.splice(idx, 1)
                    }
                }
                else {
                    this.setSelectedNodes([node.id])
                    this.setSelectedConns([])
                }
                this.emitSelectionChange()
            }

            this.$emit('node-click', { node, event })
        },
        onNodeDoubleClick(payload) {
            this.$emit('node-double-click', payload)
        },
        onNodeContextMenu(payload) {
            this.$emit('node-context-menu', payload)
        },
        onNodeSettingsClick(payload) {
            this.$emit('node-settings-click', payload)
        },
        //設定更新入口只受理節點 schema 內之欄位(NODE_SETTING_KEYS): 已移除之欄位(type/toPosition/fromPosition)與未知鍵一律拒絕,
        //不寫回亦不發事件(不支援舊欄位; 契約 §4.1)
        onNodeSettingsUpdate({ node, key, value }) {
            const n = this.nodeById(node.id)
            if (!n) return
            this.applySettingUpdate(n, key, value, NODE_SETTING_KEYS, 'node-settings-update', 'node')
        },
        //設定更新之唯一寫入路徑(節點/連線共用): 白名單(schema allowlist)→ 反應式寫入 → 發出事件
        applySettingUpdate(target, key, value, allowedKeys, eventName, payloadKey) {
            if (allowedKeys.indexOf(key) < 0) {
                console.warn(`[w-flow-vue] ${eventName}: unknown field "${key}" rejected`)
                return false
            }
            this.$set(target, key, value)
            this.$emit(eventName, { [payloadKey]: target, key, value })
            return true
        },
        //節點設定表單之刪除入口: 與其他入口共用 runDelete(確認閘門/連帶/政策/事件皆同一核心)
        onNodeSettingsDelete({ node }) {
            return this.runDeleteFromUi({ nodeIds: [node.id] }, { from: 'node-settings', selection: 'ids' })
        },
        onNodeMouseEnter({ node, event }) {
            this.$emit('node-mouseenter', { node, event })
        },
        onNodeMouseLeave({ node, event }) {
            this.$emit('node-mouseleave', { node, event })
        },
        onConnClick(payload) {
            const { conn, event } = payload
            //代理連線(§15.5, D4): 不可選取, conn-click 照發(帶 proxy 與 connIds); elementsSelectable 無關(§7, 2026-12-10 F16)
            if (payload.proxy) {
                this.$emit('conn-click', this.connEventPayload(payload))
                return
            }
            //elementsSelectable=false 只擋選取, conn-click 照發(§7, 2026-12-10 F16);
            //連線不參與多選鍵之複選: 按住多選鍵點連線時不變更任何選取(不加入亦不移除), 單擊路徑維持原樣
            if (!this.elementsSelectable || this.isMultiSelectActive) {
                this.$emit('conn-click', { conn, event })
                return
            }
            this.setSelectedConns([conn.id])
            this.setSelectedNodes([])
            this.emitSelectionChange()

            this.$emit('conn-click', { conn, event })
        },
        onConnDoubleClick(payload) {
            this.$emit('conn-double-click', payload)
        },
        onConnContextMenu(payload) {
            this.$emit('conn-context-menu', payload)
        },
        onConnMouseEnter(payload) {
            this.$emit('conn-mouseenter', this.connEventPayload(payload))
        },
        onConnMouseLeave(payload) {
            this.$emit('conn-mouseleave', this.connEventPayload(payload))
        },
        //連線事件之對外 payload: { conn, event }; 代理連線另帶 proxy: true 與 connIds(§15.5)
        connEventPayload(p) {
            const r = { conn: p.conn, event: p.event }
            if (p.proxy) {
                r.proxy = true
                r.connIds = p.connIds
            }
            return r
        },
        onConnSettingsClick(payload) {
            this.$emit('conn-settings-click', payload)
        },
        onConnSettingsUpdate({ conn, key, value }) {
            //上鎖中之轉折點拖曳取消提交(§5): 拖曳中上鎖後放開, 不寫回 points; 連線於拖曳中換層者亦同
            if (key === 'points' && this.activeGesture === 'waypoint' && (this.locked || this.gestureLayersChanged())) return
            const c = this.connById(conn.id)
            if (!c) return
            //子流程內之連線(§14.4): 表單與轉折點拖曳之座標為畫面座標, 寫回時換算為資料座標
            const s = this.subflowScene
            if (key === 'points' && s && s.connOffsets.has(conn.id)) value = toDataPoints(value, s.connOffsets.get(conn.id))
            this.applySettingUpdate(c, key, value, CONN_SETTING_KEYS, 'conn-settings-update', 'conn')
        },
        onConnSettingsDelete({ conn }) {
            return this.runDeleteFromUi({ connIds: [conn.id] }, { from: 'conn-settings', selection: 'ids' })
        },

        // --- Activate(單元素active轉移) ---
        //齒輪/縮放把手等「元素專屬操作」使該元素成為唯一選取(active)
        //why: 此類操作之作用對象只有該元素, 不沿用拖曳之「已選不塌陷」——沿用會使視覺選取(A+B)與
        //     實際作用對象(B)不一致, 且已在集合內時不發事件, 宿主據以同步之外部清單將停留在舊項目;
        //     按住多選鍵時控制項語義優先, 仍單選不做toggle
        onNodeActivate({ node }) {
            //本體全為選取(不發 node-click 等事件), 故 elementsSelectable=false 時整段不做(§7; 齒輪之 node-settings-click 不經此處)
            if (!this.elementsSelectable) return
            //複選模式中不做sole-select(齒輪/縮放把手已隱藏點不到, 此為縱深invariant):
            //模式中之選取變更只能走onNodeClick之toggle路徑, 程式化選取應走選取API而非借用UI activate
            if (this.isMultiSelectActive) return
            //已是唯一選取即不重發: 重複點同一齒輪不應連發selection-change
            if (this.selectedNodes.length === 1 && sameId(this.selectedNodes[0], node.id) && this.selectedConns.length === 0) return
            this.setSelectedNodes([node.id])
            this.setSelectedConns([])
            this.emitSelectionChange()
        },
        onConnActivate({ conn }) {
            //同 onNodeActivate: 本體全為選取, elementsSelectable=false 時不做(§7)
            if (!this.elementsSelectable) return
            //同onNodeActivate: 複選模式中不做sole-select
            if (this.isMultiSelectActive) return
            if (this.selectedConns.length === 1 && sameId(this.selectedConns[0], conn.id) && this.selectedNodes.length === 0) return
            this.setSelectedConns([conn.id])
            this.setSelectedNodes([])
            this.emitSelectionChange()
        },

        startSelection(event) {
            const rect = this.$refs.canvas.getContainerRect()
            if (!rect) return //rect取不到即不進入框選態, 否則留下isSelecting為真之殘留狀態
            if (!this.beginGesture('boxselect', null)) return
            this.isSelecting = true
            this.selectionCrossedThreshold = false
            this.selectionStartPos = {
                x: event.clientX - rect.left,
                y: event.clientY - rect.top,
            }
            this.selectionVisual.box = {
                x: this.selectionStartPos.x,
                y: this.selectionStartPos.y,
                width: 0,
                height: 0,
            }
        },
        doSelection(event) {
            const rect = this.$refs.canvas.getContainerRect()
            if (!rect || !this.selectionStartPos) return
            const currentX = event.clientX - rect.left
            const currentY = event.clientY - rect.top
            const width = Math.abs(currentX - this.selectionStartPos.x)
            const height = Math.abs(currentY - this.selectionStartPos.y)
            //跨過門檻即鎖住: 供endSelection判定本次是真的拉了框, 或只是原地按放(後者不得覆寫既有選取)
            if (crossedThreshold(this.selectionStartPos.x, this.selectionStartPos.y, currentX, currentY)) {
                this.selectionCrossedThreshold = true
            }
            const x = Math.min(this.selectionStartPos.x, currentX)
            const y = Math.min(this.selectionStartPos.y, currentY)
            this.selectionVisual.box = { x, y, width, height }
        },
        //只清框選手勢狀態, 不提交選取(供視窗失焦與未跨門檻之收尾)
        cancelSelection() {
            this.isSelecting = false
            this.selectionStartPos = null
            this.selectionVisual.box = null
            this.selectionCrossedThreshold = false
            this.endGesture('boxselect')
        },
        endSelection() {
            //未跨門檻(原地按放)不提交選取: 否則零面積框恰落於游標下元素內時會取代既有選取,
            //使Shift+點擊之累加被覆寫, 且Shift+點空白處會清空整組選取
            //框選中途宿主關閉 elementsSelectable(§7): 放開時不改選取(開始時之檢查只涵蓋起點)
            if (this.selectionVisual.box && this.selectionCrossedThreshold && this.elementsSelectable) {
                const box = this.selectionVisual.box
                const vp = this.viewport
                //螢幕框 → 畫布框(viewport.screenToFlow)
                const o = screenToFlow({ x: box.x, y: box.y }, vp)
                const graphBox = { x: o.x, y: o.y, width: box.width / vp.zoom, height: box.height / vp.zoom }
                //hidden節點未渲染於畫布, 不應被框選選入
                //子流程(§14.4): 以畫面矩形判定; 被較高圖層之框整個蓋住者不選; 展開之框須整個在框選範圍內才選取
                const s = this.subflowScene
                let nodesVisible = this.viewNodes.filter(n => !n.hidden)
                if (s) nodesVisible = nodesVisible.filter(n => !s.covered.has(n.id))
                let overlapping = getOverlappingNodes(graphBox, nodesVisible, this.viewInternals, this.defNode)
                if (s && s.frames.size > 0) {
                    const outer = { x: graphBox.x, y: graphBox.y, w: graphBox.width, h: graphBox.height }
                    overlapping = overlapping.filter(n => {
                        const f = s.frames.get(n.id)
                        return !f || rectContains(outer, { x: f.x, y: f.y, w: f.width, h: f.height })
                    })
                }
                const nodeIds = overlapping.map(n => n.id)
                this.setSelectedNodes(nodeIds)
                //連線不參與框選複選: 連線為起訖節點錨點/轉折點/自身設定推得之衍生物, 節點移動時重繪即可,
                //不視為可被複選之項目, 故此處只清空而不依兩端是否入框自動選取
                this.setSelectedConns([])
                this.emitSelectionChange()
            }
            this.cancelSelection()
        },

        // --- Delete ---
        //刪除確認閘門: 全部刪除入口(節點設定表單/連線設定表單/刪除鍵)共用之單一 gate。
        //宿主未提供 opt.funConfirmDeleting 即直接刪除(套件不再內建二次確認UI);
        //提供則 await 其結果, 嚴格為 true 才真的刪除——回傳 false/undefined/拋錯一律不刪(不可預設為准)。
        //閘門之辨識性結果: { ok, reason }, reason ∈ 'busy' | 'cancelled' | 'confirm-error'
        //(舊寫法三者皆壓成 false, 公開 API 呼叫端無從分辨「宿主否決」與「確認進行中」)
        async confirmDeletingResult(payload) {
            const fn = this.funConfirmDeleting
            if (!fn) return { ok: true }
            //確認進行中不再受理新的刪除請求: 避免同一目標連點兩次而重複刪除/重複發事件,
            //或同時開出多個確認流程(宿主之modal通常為單例)
            if (this.deleteConfirming) return { ok: false, reason: 'busy' }
            //反應式旗標(非 this._ 私有屬性): 設定表單之刪除鈕據此呈現 pending——
            //宿主確認若為慢流程(遠端查詢), 按鈕毫無回饋會被當成沒反應而連點
            this.deleteConfirming = true
            try {
                const ok = await fn(payload)
                return ok === true ? { ok: true } : { ok: false, reason: 'cancelled' }
            }
            catch (e) {
                //宿主callback拋錯=無從確認 → 不刪; 不靜默吞掉, 使宿主能發現自身錯誤
                console.error('[w-flow-vue] funConfirmDeleting threw, deletion aborted:', e)
                return { ok: false, reason: 'confirm-error' }
            }
            finally {
                this.deleteConfirming = false
            }
        },
        //刪除鍵入口: 目標=目前選取(其子孫與相鄰連線由核心連帶); 刪除後清空全部選取
        deleteSelectedElements() {
            return this.runDeleteFromUi({ nodeIds: this.selectedNodes.slice(), connIds: this.selectedConns.slice() }, {
                from: 'delete-key',
                selection: 'clear',
            })
        },
        //畫面上之刪除入口(刪除鍵、兩個設定表單)共用: 沒有呼叫端可接 runDelete 之拒絕(資料無法複製而未刪除),
        //於此告知, 不成為未處理之拒絕; 回傳是否已刪除
        async runDeleteFromUi(target, opt) {
            try {
                const r = await this.runDelete(target, opt)
                return r.ok
            }
            catch (e) {
                console.error('[w-flow-vue] deletion aborted:', e)
                return false
            }
        },

        // --- Delete transaction coordinator ---
        //所有刪除入口之唯一提交路徑: preview → (確認閘門) → await 後重 preview 與 stale 判定 → 提交 →
        //選取/輔助狀態/手勢回收 → 清路由 cache → update:nodes / update:conns(僅實際變動之集合) → elements-deleted(最後)。
        //opt.from: 來源標記; opt.selection: 'ids'(僅移除被刪id)|'clear'(清空全部, 刪除鍵語義);
        //opt.confirm: 是否經閘門(預設 true); opt.cascadeNodeId: type 變更路徑之連帶歸因節點
        async runDelete(target, opt) {
            opt = opt || {}
            const from = opt.from || 'api'
            const confirm = opt.confirm !== false
            //解析與連帶以有效之節點與連線(被略過者視為不存在, §16.2); 提交就地改宿主之陣列本身(§4.4)
            const graph = () => ({ nodes: this.nodes, conns: this.conns })
            const hostGraph = () => ({ nodes: this.rawNodes, conns: this.rawConns })

            //子流程(§4.4、§14): 給有效之樹, 直接指定之節點之全部子孫(與其相鄰之邊)一併連帶; 無子流程時樹為 null
            let plan = previewDelete(graph(), target, { tree: this.subflowTree })
            if (plan.empty) return { ok: false, reason: 'empty' }
            if (plan.nodeIds.length === 0 && plan.connIds.length === 0) {
                //全數不存在 → not-found
                return { ok: false, reason: 'not-found', notFound: plan.notFound }
            }

            if (confirm) {
                //閘門 payload 與既有契約一致: { nodes, conns, from }, nodes 含連帶之子孫, conns 含連帶邊
                const gate = await this.confirmDeletingResult({ nodes: plan.nodes, conns: plan.conns, from })
                if (!gate.ok) return { ok: false, reason: gate.reason }
                //元件於await期間被銷毀即不再操作狀態
                if (this._isDestroyed) return { ok: false, reason: 'destroyed' }
                //await 後以「已確認之集合」(節點+連帶邊, 皆為明確目標)重新解析:
                //- 他途已刪者剔除(歸入 notFound);
                //- 已確認之連帶邊即使其節點已被他途移除仍刪除(不留孤兒邊: 使用者確認的就是這組);
                //- 期間新增之相鄰邊或子孫(以 await 後之樹重算)不在確認集合內 → stale, 不得默默擴大刪除。
                //因果(cascades、descendants)沿用確認時之歸屬, 僅保留仍被刪者; requested 沿用原始請求
                const confirmedNodeSet = new IdSet(plan.nodeIds)
                const confirmedConnSet = new IdSet(plan.connIds)
                const plan2 = previewDelete(graph(), { nodeIds: plan.nodeIds, connIds: plan.connIds }, { tree: this.subflowTree })
                if (plan2.nodeIds.some(id => !confirmedNodeSet.has(id)) || plan2.connIds.some(id => !confirmedConnSet.has(id))) {
                    return { ok: false, reason: 'stale' }
                }
                //對帳沿用確認時之結果並併入 await 期間新消失者; 後者為呼叫端所指定者照所給之值列出(§16.1), 連帶者(子孫、相鄰邊)列其原值
                const asGiven = (ids, given) => ids.map(id => {
                    const i = indexOfId(given, id)
                    return i >= 0 ? given[i] : id
                })
                const notFound = {
                    nodeIds: uniqIds([...plan.notFound.nodeIds, ...asGiven(plan2.notFound.nodeIds, plan.requested.nodeIds)]),
                    connIds: uniqIds([...plan.notFound.connIds, ...asGiven(plan2.notFound.connIds, plan.requested.connIds)]),
                }
                if (plan2.nodeIds.length === 0 && plan2.connIds.length === 0) {
                    return { ok: false, reason: 'not-found', notFound }
                }
                //因果沿用確認時之歸屬, 只留仍被刪者, id 換成提交當下之原值(await 期間宿主可能改寫同一元素之 id 寫法, §16.1)
                const curConn = new IdMap(plan2.connIds.map(id => [id, id]))
                const curNode = new IdMap(plan2.nodeIds.map(id => [id, id]))
                const cur = (m, id) => (m.has(id) ? m.get(id) : id)
                plan2.cascades = plan.cascades
                    .map(c => ({ nodeId: cur(curNode, c.nodeId), connIds: c.connIds.filter(id => curConn.has(id)).map(id => curConn.get(id)) }))
                    .filter(c => c.connIds.length > 0)
                plan2.descendants = plan.descendants
                    .map(d => ({ nodeId: cur(curNode, d.nodeId), nodeIds: d.nodeIds.filter(id => curNode.has(id)).map(id => curNode.get(id)) }))
                    .filter(d => d.nodeIds.length > 0)
                plan2.requested = plan.requested
                plan2.notFound = notFound
                plan = plan2
            }

            //elements-deleted 所帶之內容先複製, 再改任何資料: 資料無法複製(循環參照、BigInt)時於此拋出, 節點、連線、選取、群組皆未動, 不發任何事件
            const copies = {
                nodes: new IdMap(snapshotDeep(plan.nodes, 'elements-deleted').map((n, i) => [plan.nodes[i].id, n])),
                conns: new IdMap(snapshotDeep(plan.conns, 'elements-deleted').map((c, i) => [plan.conns[i].id, c])),
            }

            //提交(以 id 重新解析後 splice)
            const removed = applyDelete(hostGraph(), { nodeIds: plan.nodeIds, connIds: plan.connIds })
            //群組之 nodeIds 就地清理(§15.7, D3; 於 elements-deleted 之前): 未給 opt.groups(非陣列)時不清理、payload 不帶 groups
            const groupsOpt = readDataKey(this.opt, 'groups')
            const groupsCleaned = Array.isArray(groupsOpt) ? cleanGroupNodeIds(groupsOpt, removed.nodes.map(n => n.id)) : null
            //因此不再為有效群組者當下即自收合集合移除(不等下一輪 watcher; 宿主於 elements-deleted 內補回成員者視為新群組, 預設展開)
            if (groupsCleaned && groupsCleaned.length) this._pruneCollapsedGroups()
            this.cleanupAfterDelete(removed, { selection: opt.selection || 'ids' })

            //type 變更路徑: 被移除之邊全部歸因於該節點(直接指定之 connIds 於 previewDelete 不算連帶)
            if (opt.cascadeNodeId !== undefined && removed.conns.length > 0) {
                plan.requested = { nodeIds: [], connIds: [] }
                plan.cascades = [{ nodeId: opt.cascadeNodeId, connIds: removed.conns.map(c => c.id) }]
            }
            const payload = this.buildDeletedPayload(plan, removed, copies, from)
            if (groupsCleaned) payload.groups = groupsCleaned
            //所有入口同一事件序列: 僅對實際變動之集合發 update:*, 最後發 elements-deleted
            if (removed.nodes.length > 0) this.emitNodesUpdate()
            if (removed.conns.length > 0) this.emitConnsUpdate()
            this.$emit('elements-deleted', payload)
            return { ok: true, ...payload }
        },
        //提交後之元件本地狀態回收(非 graph domain, 故留在 coordinator):
        //選取清單、nodeInternals/dragPositions(舊寫法從不回收, 長駐 map 隨刪除累積)、進行中之拖曳/建線手勢
        //刪除後之協調層清理: 選取(graph domain)/ 內部 map / 進行中手勢, 三者分開
        cleanupAfterDelete(removed, opt) {
            const nodeIds = new IdSet(removed.nodes.map(n => n.id))
            const connIds = new IdSet(removed.conns.map(c => c.id))
            this.pruneSelectionAfterDelete(nodeIds, connIds, opt && opt.selection)
            let ni = null
            for (const id of nodeIds) {
                if (this.nodeInternals.has(id)) {
                    if (!ni) ni = new IdMap(this.nodeInternals)
                    ni.delete(id)
                }
                if (id in this.dragPositions) this.$delete(this.dragPositions, id)
            }
            if (ni) this.nodeInternals = ni
            this.cancelGesturesForDeleted(nodeIds)
        },
        //選取清理: mode 'clear' 全清, 否則只剔除被刪者(保留其餘選取)
        pruneSelectionAfterDelete(nodeIds, connIds, mode) {
            if (mode === 'clear') {
                this.clearSelection()
                return
            }
            for (let i = this.selectedNodes.length - 1; i >= 0; i--) {
                if (nodeIds.has(this.selectedNodes[i])) this.selectedNodes.splice(i, 1)
            }
            for (let i = this.selectedConns.length - 1; i >= 0; i--) {
                if (connIds.has(this.selectedConns[i])) this.selectedConns.splice(i, 1)
            }
        },
        //被刪節點涉及之進行中手勢一律取消(不提交): 拖曳成員被刪 → cancelDrag; 建線出發節點被刪 → cancelConnect(發 connect-end cancelled)
        cancelGesturesForDeleted(nodeIds) {
            if (this.isDraggingNode && this.dragNodeStartPositions) {
                const hit = Object.keys(this.dragNodeStartPositions).some(id => nodeIds.has(id)) || nodeIds.has(this.draggingNodeId)
                if (hit) this.cancelDrag()
            }
            if (this.isConnecting && this._connectOrigin && nodeIds.has(this._connectOrigin.nodeId)) {
                this.cancelConnect(null)
            }
        },
        //elements-deleted payload: 以 change record 投影; copies 為刪除前所取之深複製(id → 副本), 與內部脫鉤
        buildDeletedPayload(plan, removed, copies, from) {
            return {
                from,
                requested: { nodeIds: plan.requested.nodeIds.slice(), connIds: plan.requested.connIds.slice() },
                deleted: {
                    nodeIds: removed.nodes.map(n => n.id),
                    connIds: removed.conns.map(c => c.id),
                    nodes: removed.nodes.map(n => copies.nodes.get(n.id)),
                    conns: removed.conns.map(c => copies.conns.get(c.id)),
                },
                cascades: plan.cascades.map(c => ({ nodeId: c.nodeId, connIds: c.connIds.slice() })),
                descendants: (plan.descendants || []).map(d => ({ nodeId: d.nodeId, nodeIds: d.nodeIds.slice() })),
                notFound: { nodeIds: plan.notFound.nodeIds.slice(), connIds: plan.notFound.connIds.slice() },
            }
        },

        // --- Node dimensions ---
        onNodeDimensions({ nodeId, width, height }) {
            this.updateNodeInternals(nodeId, { width, height })
        },

        onNodeResize({ nodeId, width, height, x, y }) {
            if (this.locked) return
            //縮放ghost併入dragPositions同一per-key機制: 首步建物件, 之後原地改欄位
            if (!(nodeId in this.dragPositions)) {
                this.$set(this.dragPositions, nodeId, null)
            }
            const g = this.dragPositions[nodeId]
            if (!g) {
                this.dragPositions[nodeId] = { x, y, width, height }
            }
            else {
                g.x = x
                g.y = y
                g.width = width
                g.height = height
            }
            this.updateNodeInternals(nodeId, { width, height })
        },
        onNodeResizeEnd({ nodeId, width, height, x, y }) {
            //上鎖中之縮放取消提交(§5; 與 onNodeResize 之 locked 守衛對稱——預覽已被擋, 不得提交使用者未見之尺寸); 節點已換層或不存在者亦同
            if (this.locked || this.gestureLayersChanged()) {
                this.onNodeResizeCancel({ nodeId })
                return
            }
            this._resizeInternals = null
            this._gestureLayers = null
            this.endGesture('resize')
            let node = this.nodeById(nodeId)
            //子流程內之節點(§14.4): 縮放之位置為畫面座標, 寫回減去縮放開始時其層之內容原點
            //(縮放中框身隨尺寸即時重排, 內容原點可能已變; 以開始時者換算, 同層其他節點之相對位置不變)
            const off = this._resizeOffset
            this._resizeOffset = null
            if (node) {
                const p = off ? { x: x - off.x, y: y - off.y } : { x, y }
                //原無此鍵者補為反應式之欄(與 writeNodePosition 同一做法)
                this.$set(node, 'width', width)
                this.$set(node, 'height', height)
                this.writeNodePosition(node, p)
            }
            if (nodeId in this.dragPositions) this.dragPositions[nodeId] = null
            this.emitNodesUpdate()
        },

        // --- Helpers ---
        getSelectedElements() {
            return {
                nodes: this.nodes.filter(n => includesId(this.selectedNodes, n.id)),
                conns: this.conns.filter(c => includesId(this.selectedConns, c.id)),
            }
        },

        // --- Emit helpers ---
        //交出宿主之陣列(含被略過之項, §16.2 宿主之資料不動): 宿主以 .sync 寫回時不致丟失被略過之項; 無被略過者與有效者相同
        emitNodesUpdate() {
            this.$emit('update:nodes', [...this.rawNodes])
        },
        emitConnsUpdate() {
            this.$emit('update:conns', [...this.rawConns])
        },
        emitViewportChange() {
            //任何 viewport 變動(含程式化)即視為「使用者已有視圖」: 之後節點首次填入不再自動 fit
            this._viewportTouched = true
            this.$emit('viewport-change', { ...this.viewport })
        },
        getViewport() {
            //即時視口: viewport-change僅於手勢結束才發出, 平移途中呼叫端需要當下值時走此方法
            //(呼叫端若以viewport-change快取之值為基準回寫setViewport, 會於平移途中以過期值覆寫使用者正在進行的平移)
            let vp = this.viewport
            return { x: vp.x, y: vp.y, zoom: vp.zoom }
        },
        cancelViewportAnimation() {
            //取消進行中之視口動畫(panToNode / fitView), 否則動畫與手動手勢會同時寫入同一個viewport
            if (this._panAnimId) {
                cancelAnimationFrame(this._panAnimId)
                this._panAnimId = null
            }
            this._fitAnim = null
        },
        emitSelectionChange() {
            this.$emit('selection-change', this.getSelectedElements())
        },

        // --- Public API ---
        //padding(CSS 像素; 數值或 { top,right,bottom,left } 物件, 物件為對 opt 解析值之逐邊 patch)
        //未給/非法之邊回退 opt.fitViewPadding; 0 為合法值 = 貼邊, 節點可進入工具區選單底下——
        //留白一律由 padding 決定, 不為選單自動讓位(同 Leaflet fitBounds / OpenLayers View.fit / React Flow fitView);
        //無可見節點不改 viewport; zoom 上限 zoomMax(下限不設, 見 clampZoom)
        //opt(選配; 經 wsemi getOptReader 讀取: opt 非一般物件、鍵未給或無效皆視為未給而取預設, opt.debug 為 true 時另出警告):
        //  nodeIds  節點 id 陣列: 只取這些節點之範圍(不存在或隱藏者略過; 全數無效即不改 viewport)——宿主要「移至某群節點」時用
        //  maxZoom  正數(含數字字串): 本次之 zoom 上限(再與 zoomMax 取小); 單一節點時即為置中後之 zoom
        //  duration 動畫毫秒(0~2147483647 之數值或數字字串; 0、未給或其他值即刻); 與 panToNode 同一緩動, 進行中之視口動畫先取消
        //回傳是否已套用(或開始套用)新視口; 無任何可用節點時回 false, 視口與進行中之動畫皆不變
        fitView(padding, opt) {
            const rd = getOptReader('w-flow-vue fitView', opt)
            const nodeIds = rd('nodeIds', null, Array.isArray, 'an array of node ids', 'all nodes')
            const maxZoom = rd('maxZoom', null, v => isenum(v, { use: 'positive' }), 'a positive number', 'opt.zoomMax')
            const duration = rd('duration', 0, v => isenum(v, { use: 'timer' }), 'a number of milliseconds from 0 to 2147483647', '0')
            //請求於呼叫當下取定(nodeIds 取複本, padding 逐邊解析, 數字字串轉數值), 供尺寸改變時之續行重算
            return this.applyFit({
                padding: resolvePadding(padding, this.fitViewPadding),
                nodeIds: nodeIds ? nodeIds.slice() : null,
                maxZoom: maxZoom === null ? null : Number(maxZoom),
            }, Number(duration))
        },
        //fitView 之本體(canvasSize watcher 之續行亦用): 依請求算目標並移動; 有動畫時記下請求與預定結束時刻
        applyFit(req, duration) {
            //子流程(§14.7): 範圍以畫面矩形計算; nodeIds 中因祖先收合而不可見者以其最近之可見祖先代之
            const s = this.subflowScene
            let ns = this.viewNodes
            if (req.nodeIds) {
                const ids = new IdSet(s ? req.nodeIds.map(id => s.upVisible(id)).filter(id => id !== null) : req.nodeIds)
                ns = ns.filter(n => n && ids.has(n.id))
            }
            const bounds = this.withGroupDecor(nodesBounds(ns, this.viewInternals, this.defNode), req.nodeIds)
            if (!bounds) return false
            const maxZoom = req.maxZoom === null ? this.zoomMax : Math.min(req.maxZoom, this.zoomMax)
            const vp = computeFitView(bounds, this.containerSize(), { padding: req.padding, maxZoom })
            if (!vp) return false
            this.animateViewportTo(vp, duration)
            //動畫進行中之 fit 請求(圖台尺寸改變時據以重算); 動畫結束或被取消即清除
            if (duration > 0) this._fitAnim = { req, end: Date.now() + duration }
            return true
        },
        //fit 之範圍併入群組之外框、收合框與其頁籤(§15.8, D2): 未給 nodeIds 時全部; 給了時——收合框: 其成員有任一在 nodeIds 內
        //(因收合而不可見者以最外層之收合框代之); 外框: 其全部成員節點皆在 nodeIds 內才納入(只含部分者不納入)
        withGroupDecor(bounds, nodeIds) {
            const g = this.groupLayout
            if (!g || !g.decor.length) return bounds
            const want = nodeIds ? new IdSet(nodeIds) : null
            const boxIds = new Set()
            if (want) for (const id of want) if (g.repOfNode.has(id)) boxIds.add(g.repOfNode.get(id))
            const rs = []
            for (const d of g.decor) {
                if (!want) rs.push(d.rect)
                else if (d.kind === 'box') {
                    if (boxIds.has(d.boxId)) rs.push(d.rect)
                }
                else if (d.leaves.length && d.leaves.every(id => want.has(id))) rs.push(d.rect)
            }
            const u = bboxOf(rs)
            if (!u) return bounds
            if (!bounds) return { minX: u.x, minY: u.y, maxX: u.x + u.w, maxY: u.y + u.h }
            return {
                minX: Math.min(bounds.minX, u.x),
                minY: Math.min(bounds.minY, u.y),
                maxX: Math.max(bounds.maxX, u.x + u.w),
                maxY: Math.max(bounds.maxY, u.y + u.h),
            }
        },
        //視口移至 target(fitView / panToNode 共用): duration > 0 以 easeInOutCubic 逐幀內插, 否則即刻;
        //開始前取消進行中之視口動畫, 結束時發 viewport-change 並呼叫 onDone
        animateViewportTo(target, duration, onDone) {
            this.cancelViewportAnimation()
            const finish = () => {
                this._fitAnim = null
                this.setViewport(target)
                this.emitViewportChange()
                if (onDone) onDone()
            }
            if (!(duration > 0)) {
                finish()
                return
            }
            const from = { x: this.viewport.x, y: this.viewport.y, zoom: this.viewport.zoom }
            let startTs = null
            const stepFrame = (ts) => {
                if (startTs === null) startTs = ts
                const t = Math.min((ts - startTs) / duration, 1)
                const k = easeInOutCubic(t)
                this.setViewport({
                    x: from.x + (target.x - from.x) * k,
                    y: from.y + (target.y - from.y) * k,
                    zoom: lerpZoom(from.zoom, target.zoom, k),
                })
                if (t < 1) {
                    this._panAnimId = requestAnimationFrame(stepFrame)
                }
                else {
                    this._panAnimId = null
                    finish()
                }
            }
            this._panAnimId = requestAnimationFrame(stepFrame)
        },
        //容器尺寸: 逐軸取實測 rect, 未佈局(0)之軸回退 opt 寬高
        containerSize() {
            const rect = this.$refs.canvas ? this.$refs.canvas.getContainerRect() : null
            return resolveContainerSize(rect, { width: this.widthInp, height: this.heightInp })
        },
        zoomAtCenter(factor) {
            this.cancelViewportAnimation()
            const vp = this.viewport
            const newZoom = clampZoom(vp.zoom * factor, this.zoomMin, this.zoomMax, vp.zoom)
            const c = this.containerSize()
            this.setViewport(zoomAroundPoint(vp, { x: c.width / 2, y: c.height / 2 }, newZoom))
            this.emitViewportChange()
        },
        zoomIn() {
            this.zoomAtCenter(1.2)
        },
        zoomOut() {
            this.zoomAtCenter(1 / 1.2)
        },
        toggleInteractive() {
            this.locked = !this.locked
            //進入上鎖: 進行中手勢依 §5 政策取消(原版只翻旗標, 拉線/框選會帶著上鎖態繼續)
            if (this.locked) this.cancelGesturesForLock()
            this.$emit('toggle-interactive', this.locked)
        },
        //opt(選配; 經 wsemi getOptReader 讀取, 與 fitView 同一規則: opt 非一般物件、鍵未給或無效皆視為未給而取預設, opt.debug 為 true 時另出警告):
        //  zoom       正數(含數字字串): 置中後之 zoom; 未給或無效取目前視口之 zoom
        //  duration   動畫毫秒(0~2147483647 之數值或數字字串; 0 即刻); 未給或無效取 400(Infinity 等無效值不致使動畫永不結束)
        //  openPopup  true 時於移動後開啟該節點之資訊彈窗
        panToNode(nodeId, opt) {
            const rd = getOptReader('w-flow-vue panToNode', opt)
            let node = this.nodeById(nodeId)
            if (!node) return false
            //子流程(§14.7): 以畫面矩形之中心; 因祖先收合而不可見者移至其最近之可見祖先
            const s = this.subflowScene
            if (s) {
                const vid = s.upVisible(nodeId)
                const v = vid === null ? null : s.viewById.get(vid)
                if (v) node = v
            }
            //群組(§15.8): 因群組收合而不可見者移至其最外層之收合框之中心
            const g = this.groupLayout
            if (g && g.repOfNode.has(nodeId)) {
                const bid = g.repOfNode.get(nodeId)
                const bn = g.boxNodes.find(b => b.id === bid)
                if (bn) node = bn
            }
            let { width: w, height: h } = resolveNodeSize(node, this.viewInternals.get(node.id), this.defNode)
            //明給之倍率小於 ZOOM_FLOOR 者以其計(不看目前之倍率; opt.zoomMin 與 opt.zoomMax 不適用); 未給或無效者維持目前之倍率
            const z = rd('zoom', null, (v) => isenum(v, { use: 'positive' }), 'a positive number', 'the current zoom')
            const zoom = z === null ? this.viewport.zoom : Math.max(ZOOM_FLOOR, Number(z))
            const duration = rd.num('duration', 400, { use: 'timer' }, 'a number of milliseconds from 0 to 2147483647')
            const openPopup = rd('openPopup', false, isbol, 'a boolean', 'false')
            const p = nodePosition(node)
            let target = computeCenterView({ x: p.x + w / 2, y: p.y + h / 2 }, this.containerSize(), zoom)
            this.animateViewportTo(target, duration, () => {
                if (openPopup === true) {
                    this.$nextTick(() => this.openNodeInfoPopup(nodeId))
                }
            })
            return true
        },
        //開關於此讀 opt 之當下值: 宿主改 opt 後緊接呼叫時, 子元件尚未收到新 prop(其 openInfoPopup 之判斷仍是舊值)
        openNodeInfoPopup(nodeId) {
            let r = this.$refs.nodeRenderer
            if (!r || !this.nodesInfoPopupEnabled) return false
            return r.openNodeInfoPopup(nodeId)
        },
        openConnInfoPopup(connId) {
            let r = this.$refs.edgeRenderer
            if (!r || !this.connsInfoPopupEnabled) return false
            //子流程內之連線位於其框之圖層(§14.3), 上移之連線位於上移後之圖層(§17.6): 依繪製時之各層連線尋找
            const byLayer = this.edgeConnLayers
            const k = byLayer.findIndex(list => Array.isArray(list) && list.some(c => sameId(c.id, connId)))
            if (k > 0) {
                const lr = (this.$refs.edgeLayerRenderers || []).find(x => x.layer === k)
                if (lr) r = lr
            }
            return r.openConnInfoPopup(connId)
        },
        //宿主之資料(含被略過之項, §16.2), 同 update:nodes / update:conns
        getFlowData() {
            return {
                nodes: snapshotDeep(this.rawNodes, 'getFlowData'), //循環參照 / BigInt 時拋明確訊息(指出方法與原因)
                conns: snapshotDeep(this.rawConns, 'getFlowData'),
            }
        },
        //公開刪除方法(契約見檔頭 Deleting 節): 與 UI 入口共用 runDelete; locked 為手勢鎖不擋程式化呼叫
        //target / opt 皆經 wsemi getOptReader 讀取(與 fitView 同一規則: 非一般物件、鍵未給或無效皆視為未給而取預設, 只讀自有屬性,
        //opt.debug 為 true 時另出警告); target.nodeIds / connIds 須為陣列(否則視為空); opt.from 須為非空字串(預設 'api'), opt.confirm 須為布林(預設 true)
        deleteElements(target, opt) {
            const rt = getOptReader('w-flow-vue deleteElements target', target)
            const rd = getOptReader('w-flow-vue deleteElements', opt)
            return this.runDelete({
                nodeIds: rt('nodeIds', [], Array.isArray, 'an array of node ids', 'an empty array'),
                connIds: rt('connIds', [], Array.isArray, 'an array of conn ids', 'an empty array'),
            }, {
                from: rd('from', 'api', isestr, 'a non-empty string', '\'api\''),
                confirm: rd('confirm', true, isbol, 'a boolean', 'true'),
                selection: 'ids',
            })
        },
        deleteNodes(nodeIds, opt) {
            return this.deleteElements({ nodeIds }, opt)
        },
        deleteConns(connIds, opt) {
            return this.deleteElements({ connIds }, opt)
        },

        // --- 子流程之展開與收合(§14.2、§14.6) ---
        //是否為可展開之節點(在有效之樹中且有子節點)
        isSubflowHost(id) {
            const t = this.subflowTree
            return !!t && t.hasHierarchy && (t.children.get(id) || []).length > 0
        },
        //展開之框之框頭鈕回報(NodeWrapper 之 frame-controls, §17.6 #325): controls 為 null 即移除; 內容相同不寫入(不使裁切重算)
        onFrameControls({ nodeId, controls }) {
            const k = frameCtlKey(nodeId)
            if (k === null) return
            const cur = this.frameControlsById[k]
            if (!controls) {
                if (cur) this.$delete(this.frameControlsById, k)
                return
            }
            if (cur && cur.expand === controls.expand && cur.shift === controls.shift && cur.gear === controls.gear) return
            this.$set(this.frameControlsById, k, { expand: controls.expand, shift: controls.shift, gear: controls.gear })
        },
        //展開/收合鈕(NodeWrapper 之 subflow-toggle): 展開者收合, 收合者展開(其祖先已展開, 鈕才可見)
        onSubflowToggle({ node }) {
            //複選模式隱藏全部 affordance(§3 multiselect), 鈕隱藏外另於程式層擋(縱深: 鍵盤焦點、程式化 click)
            if (this.isMultiSelectActive) return
            const id = node && node.id
            if (includesId(this.subflowExpanded, id)) this.collapseSubflow(id)
            else this.expandSubflow(id)
        },
        //展開 id 之子流程, 其祖先一併展開; 回傳是否有改變。opt.fit 為 true 時於展開後(子節點量得尺寸)fitView({ nodeIds: [id] })
        //id 以比對鍵比對(§16); 展開集合與 changed 存節點 id 之原值
        expandSubflow(id, opt) {
            if (!isElementId(id)) return false
            if (!this.isSubflowHost(id)) return false
            id = this.subflowTree.byId.get(id).id
            const cur = new IdSet(this.subflowExpanded)
            const add = [...ancestorIds(this.subflowTree, id), id].filter(k => !cur.has(k))
            if (!add.length) return false
            this.setSubflowExpanded([...this.subflowExpanded, ...add], add.map(k => ({ id: k, expanded: true })))
            //opt.fit 經 wsemi getOptReader 讀取(須為布林 true 才套用; 非一般物件之 opt、非布林之 fit 皆視為未給)
            if (getOptReader('w-flow-vue expandSubflow', opt)('fit', false, isbol, 'a boolean', 'false') === true) {
                this.$nextTick(() => {
                    this.pullNodeDimensions()
                    this.fitView(undefined, { nodeIds: [id] })
                })
            }
            return true
        },
        //收合 id 之子流程(其子孫之展開狀態保留); 未展開回 false
        collapseSubflow(id) {
            if (!isElementId(id)) return false
            const i = indexOfId(this.subflowExpanded, id)
            if (i < 0) return false
            const orig = this.subflowExpanded[i]
            this.setSubflowExpanded(this.subflowExpanded.filter(k => !sameId(k, id)), [{ id: orig, expanded: false }])
            return true
        },
        expandAllSubflows() {
            const t = this.subflowTree
            if (!t || !t.hasHierarchy) return false
            const cur = new IdSet(this.subflowExpanded)
            const add = [...t.byId.keys()].filter(k => !cur.has(k) && (t.children.get(k) || []).length > 0)
            if (!add.length) return false
            this.setSubflowExpanded([...this.subflowExpanded, ...add], add.map(k => ({ id: k, expanded: true })))
            return true
        },
        collapseAllSubflows() {
            if (!this.subflowExpanded.length) return false
            const order = this.getExpandedSubflowIds()
            this.setSubflowExpanded([], order.map(k => ({ id: k, expanded: false })))
            return true
        },
        //目前展開之節點 id(依 opt.nodes 之順序; 含祖先收合而暫不可見者); 已不存在或已無子節點者不列
        //(展開集合之清理由 watcher 於下一輪進行, 刪除之 elements-deleted 監聽器內即呼叫亦須已反映, §14.2)
        getExpandedSubflowIds() {
            const t = this.subflowTree
            if (!t || !this.subflowExpanded.length) return []
            const cur = new IdSet(this.subflowExpanded)
            return [...t.byId.keys()].filter(k => cur.has(k) && (t.children.get(k) || []).length > 0)
        },
        //展開集合之唯一寫入點(場景改變, §5): 進行中之手勢依上鎖同一政策取消 → 寫入 → 被隱藏者自選取移除(V2) →
        //發 subflow-expand-change → 選取有變動即發 selection-change 一次
        setSubflowExpanded(next, changed) {
            this.cancelGesturesForSceneChange()
            this.subflowExpanded = next
            const selChanged = this.pruneSelectionForScene()
            this.$emit('subflow-expand-change', { expandedIds: this.getExpandedSubflowIds(), changed })
            if (selChanged) this.emitSelectionChange()
        },
        //場景改變時之手勢取消(同上鎖切換之政策, §3 終止路徑): WFlowVue 持有者(pan/drag/boxselect/connect)取消;
        //子元件持有者一律取消不提交——縮放/轉折點拖曳, 以及尚未跨拖曳門檻之按住追蹤(activeGesture 仍為 null, 上鎖時由 locked watcher 取消)
        cancelGesturesForSceneChange() {
            this.endActiveGesture('lock')
            const ns = (this.$refs.nodeRenderer && this.$refs.nodeRenderer.$refs.wrappers) || []
            for (const w of ns) if (w && w.cancelLocalGestures) w.cancelLocalGestures()
            for (const w of this.edgeWrappers()) if (w && w.cancelLocalGestures) w.cancelLocalGestures()
        },
        //被場景隱藏之節點與連線自選取移除; 回傳選取是否有變動
        pruneSelectionForScene() {
            const s = this.subflowScene
            const t = this.subflowTree
            if (!s || !t) return false
            let changed = false
            for (let i = this.selectedNodes.length - 1; i >= 0; i--) {
                const id = this.selectedNodes[i]
                if (t.byId.has(id) && !s.visible.has(id)) {
                    this.selectedNodes.splice(i, 1)
                    changed = true
                }
            }
            if (this.selectedConns.length) {
                const drawn = new IdSet()
                for (const list of s.connsByLayer) for (const c of list) drawn.add(c.id)
                for (let i = this.selectedConns.length - 1; i >= 0; i--) {
                    const id = this.selectedConns[i]
                    if (!drawn.has(id) && this.connById(id)) {
                        this.selectedConns.splice(i, 1)
                        changed = true
                    }
                }
            }
            return changed
        },

        // --- 群組之展開與收合(§15.3) ---
        //是否為有效群組(有節點者)
        isEffectiveGroup(id) {
            const m = this.groupModel
            return !!m && isElementId(id) && m.byId.has(id)
        },
        //頁籤(GroupLayer 之 toggle): 收合中者展開, 展開中者收合; 複選模式不切換(§15.3)
        onGroupTabToggle({ id }) {
            if (this.isMultiSelectActive) return
            if (includesId(this.groupCollapsed, id)) this.expandGroup(id)
            else this.collapseGroup(id)
        },
        //展開 id; 收合中之上層群組一併展開。回傳是否有改變; 參數不符或非有效群組回 false
        //id 以比對鍵比對(§16); 收合集合與 changed 存群組 id 之原值
        expandGroup(id) {
            if (!this.isEffectiveGroup(id)) return false
            const m = this.groupModel
            const chain = []
            for (let cur = m.byId.get(id).id; cur !== null && cur !== undefined; cur = m.byId.get(cur).parent) chain.push(cur)
            const drop = new IdSet(chain.filter(k => includesId(this.groupCollapsed, k)))
            if (!drop.size) return false
            this._setCollapsedGroupIds(this.groupCollapsed.filter(k => !drop.has(k)), [...drop].reverse().map(k => ({ id: k, expanded: true })))
            return true
        },
        //收合 id(其子群組之狀態保留)
        collapseGroup(id) {
            if (!this.isEffectiveGroup(id)) return false
            if (includesId(this.groupCollapsed, id)) return false
            const orig = this.groupModel.byId.get(id).id
            this._setCollapsedGroupIds([...this.groupCollapsed, orig], [{ id: orig, expanded: false }])
            return true
        },
        //深度 ≤ k 者展開、> k 者收合(k 為 ≥ 0 之整數或十進位整數字串〔wsemi iseint〕; 0 即全部收合; 其餘回 false)
        expandGroupsToLevel(k) {
            if (!iseint(k, { min: 0 })) return false
            k = Number(k)
            const m = this.groupModel
            if (!m) return false
            const cur = new IdSet(this.groupCollapsed)
            const next = []
            const changed = []
            for (const id of m.list) {
                const want = m.byId.get(id).depth > k
                if (want) next.push(id)
                if (want !== cur.has(id)) changed.push({ id, expanded: !want })
            }
            if (!changed.length) return false
            this._setCollapsedGroupIds(next, changed)
            return true
        },
        expandAllGroups() {
            const ids = this.getCollapsedGroupIds()
            if (!ids.length) return false
            this._setCollapsedGroupIds([], ids.map(id => ({ id, expanded: true })))
            return true
        },
        collapseAllGroups() {
            const m = this.groupModel
            if (!m) return false
            const cur = new IdSet(this.groupCollapsed)
            const add = m.list.filter(id => !cur.has(id))
            if (!add.length) return false
            this._setCollapsedGroupIds([...this.groupCollapsed, ...add], add.map(id => ({ id, expanded: false })))
            return true
        },
        //目前收合之有效群組 id(依 opt.groups 之順序; 含因上層收合而暫不可見者)
        getCollapsedGroupIds() {
            const m = this.groupModel
            if (!m || !this.groupCollapsed.length) return []
            const cur = new IdSet(this.groupCollapsed)
            return m.list.filter(id => cur.has(id))
        },
        //收合集合之唯一寫入點(內部方法, 底線前綴不列 README; 頁籤與五個公開方法共用; 次序同 setSubflowExpanded, §15.3):
        //取消手勢 → 寫入 → 被隱藏之節點與底層連線自選取移除 → group-expand-change → 選取有變動才發 selection-change
        _setCollapsedGroupIds(next, changed) {
            this.cancelGesturesForSceneChange()
            this.groupCollapsed = next
            const selChanged = this.pruneSelectionForGroups()
            this.$emit('group-expand-change', { collapsedIds: this.getCollapsedGroupIds(), changed })
            if (selChanged) this.emitSelectionChange()
        },
        //收合集合剔除已非有效群組者(不發事件, §15.3); 宿主抽換 opt.groups 與刪除後之清理共用
        _pruneCollapsedGroups() {
            const cur = this.groupCollapsed
            if (!cur.length) return
            const m = this.groupModel
            const keep = m ? cur.filter(id => m.byId.has(id)) : []
            if (keep.length !== cur.length) this.groupCollapsed = keep
        },
        //群組收合而不在畫面上之節點與連線(底層連線之端點被收合)自選取移除; 回傳選取是否有變動
        pruneSelectionForGroups() {
            const g = this.groupLayout
            if (!g) return false
            let changed = false
            for (let i = this.selectedNodes.length - 1; i >= 0; i--) {
                if (g.hiddenNodes.has(this.selectedNodes[i])) {
                    this.selectedNodes.splice(i, 1)
                    changed = true
                }
            }
            for (let i = this.selectedConns.length - 1; i >= 0; i--) {
                if (g.hiddenConns.has(this.selectedConns[i])) {
                    this.selectedConns.splice(i, 1)
                    changed = true
                }
            }
            return changed
        },
    },
}
</script>

<style scoped>


</style>

<!-- 建線期間之全域規則(非scoped: 目標元素位於深層子元件, scoped 之 data-v 屬性搆不到);
     一律錨定於根 class .vue-flow--connecting 之下, 只影響建線中的 flow 實例,
     取代原 document.head 注入之 * 全域選擇器(污染整頁與其他 flow 實例, 且拋錯時殘留) -->
<style>
/* 設定表單(節點/連線)之共用版面樣式已移至 components/ui/settingsForm.css,
   由兩個表單元件各自 import —— 使表單被外部單獨引用時亦自帶完整版面。 */
/* 元素 affordance 之淡入淡出(節點四角/齒輪/連線齒輪共用) */
.vue-flow__fade-enter-active,
.vue-flow__fade-leave-active {
  transition: opacity 0.15s ease;
}
.vue-flow__fade-enter,
.vue-flow__fade-leave-to {
  opacity: 0;
}
/* click/dblclick 模式: 齒輪錨區僅供 popup 定位, icon 不顯示 */
.vue-flow__node-settings-anchor--silent .vue-flow__node-settings,
.vue-flow__edge-settings-anchor--silent .vue-flow__edge-settings {
  visibility: hidden;
  pointer-events: none;
}
/* 初始視口待定: 圖面內容不可見(保留佈局供量測)且不可操作, 直到首幀 fit 完成 */
.vue-flow--pending {
  pointer-events: none;
}
.vue-flow--pending .vue-flow__viewport,
.vue-flow--pending .vue-flow__background,
.vue-flow--pending .vue-flow__panel {
  visibility: hidden;
}
/* 鎖游標: 建線期間畫布內一律 default, 僅依把手判定狀態顯示 crosshair/not-allowed */
.vue-flow--connecting,
.vue-flow--connecting * {
  cursor: default !important;
}
/* 出發把手與判定合法之落點: crosshair(可連) */
.vue-flow--connecting .vue-flow__handle[data-connect-role="origin"],
.vue-flow--connecting .vue-flow__handle[data-connect-status="valid"] {
  cursor: crosshair !important;
}
/* 判定不合法之落點、出發節點之其他把手(自我連線, 不需 hover 判定即刻正確, spec §4): not-allowed */
.vue-flow--connecting .vue-flow__handle[data-connect-status="invalid"],
.vue-flow--connecting .vue-flow__node[data-connect-origin-node] .vue-flow__handle:not([data-connect-role="origin"]) {
  cursor: not-allowed !important;
}
/* 建線期間隱藏齒輪/縮放把手/邊轉折點(避免遮擋落點與誤觸; waypoint與齒輪縮放同屬元素專屬操作) */
.vue-flow--connecting .vue-flow__node-settings,
.vue-flow--connecting .vue-flow__edge-settings,
.vue-flow--connecting .vue-flow__resize,
.vue-flow--connecting .vue-flow__edge-waypoint {
  opacity: 0 !important;
  pointer-events: none !important;
}

/* 非建線之手勢進行中: 把手不可作為出發點(一次一手勢), 游標不承諾 crosshair(契約 §5) */
.vue-flow--gesturing:not(.vue-flow--connecting) .vue-flow__handle {
  cursor: default;
}
/* ─── 任何手勢進行中(根 class .vue-flow--gesturing; 契約 §5): 非擁有者元素之 hover affordance 抑制 ───
   實測: 拖曳 A 經過 B 時 B 亮起齒輪/四角/陰影, 邊加深; 手勢中途經之元素不得反應。
   擁有者(data-gesture-owner, 被拖/被縮放之節點或被拖轉折點之邊)保留其手勢所需之 affordance */
.vue-flow--gesturing .vue-flow__node:not([data-gesture-owner]) .vue-flow__node-settings-anchor,
.vue-flow--gesturing .vue-flow__node:not([data-gesture-owner]) .vue-flow__resize-group,
.vue-flow--gesturing .vue-flow__edge:not([data-gesture-owner]) .vue-flow__edge-settings-anchor {
  opacity: 0 !important;
  pointer-events: none !important;
}
.vue-flow--gesturing .vue-flow__node:not([data-gesture-owner]):not(.vue-flow__node--selected):hover {
  box-shadow: none !important;
}
.vue-flow--gesturing .vue-flow__edge--hovered:not([data-gesture-owner]):not(.vue-flow__edge--selected) > path {
  stroke: #b1b1b1;
}
/* 建線中亦為手勢: 齒輪/四角已由上方規則隱藏; 拖曳中之擁有者節點不顯示齒輪與四角(正在移動, 非設定時機) */
.vue-flow--gesturing .vue-flow__node--dragging .vue-flow__node-settings-anchor,
.vue-flow--gesturing .vue-flow__node--dragging .vue-flow__resize-group {
  opacity: 0 !important;
  pointer-events: none !important;
}

/* ─── 複選模式(根class .vue-flow--multiselecting): 按住複選鍵=進行複選操作 ───
   統一隱藏所有「元素專屬操作」affordance(節點齒輪/四角縮放/連出入把手/邊齒輪/邊轉折點/子流程之展開與收合鈕):
   複選中點擊之語義一律為選取, 不得依點中部位給出不同反應(sole-select/開popup/啟動手勢)。
   visibility:hidden 併用: pointer-events:none 擋不住鍵盤焦點(WPopup trigger帶tabindex)與程式化click,
   visibility同時將其移出tab order; 程式層另有守衛為縱深。
   建線手勢進行中(.vue-flow--connecting)把手讓位不隱藏——拖線中按住複選鍵不得使落點把手消失 */
.vue-flow--multiselecting .vue-flow__node-settings-anchor,
.vue-flow--multiselecting .vue-flow__edge-settings-anchor,
.vue-flow--multiselecting .vue-flow__resize-group,
.vue-flow--multiselecting .vue-flow__edge-waypoint,
.vue-flow--multiselecting .vue-flow__node-expand,
.vue-flow--multiselecting:not(.vue-flow--connecting) .vue-flow__handle {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}
/* 群組頁籤兼為群組之標籤, 複選模式仍顯示, 但點擊不切換(§15.3): 游標不承諾可點 */
.vue-flow--multiselecting .vue-flow__group-tab {
  cursor: default;
}
</style>
