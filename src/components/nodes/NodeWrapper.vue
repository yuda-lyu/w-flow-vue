<template>
  <div
    v-if="!node.hidden"
    :class="classes"
    :style="wrapperStyle"
    :data-id="node.id"
    @mousedown="onMouseDown"
    @pointerdown="onPointerDown"
    @mouseup="onMouseUp"
    @mouseenter="onMouseEnter"
    @mouseleave="onMouseLeave"
    @dblclick="onDoubleClick"
    @contextmenu="onContextMenu"
    @dragstart="onNativeDragStart"
    @click="onRootClick"
  >
    <!-- dblclick/contextmenu 於 handler 內 stopPropagation(同原 .stop): 唯子流程之框身空白屬畫布(§14.4), 讓其冒泡至 FlowCanvas -->
    <!-- 子流程之框身(§14.3): 白底, 位於框頭之下; 其空白屬畫布(hitTest 歸為 canvas), 不在資訊 popup 之 trigger 內 -->
    <div v-if="frame" class="vue-flow__subflow-body" :style="{ top: frame.headHeight + 'px' }"></div>
    <WPopup
      :value="infoPopupShow"
      @input="onInfoPopupInput"
      placement="bottom"
      modeHide="mousedown"
      :editable="infoPopupEditable"
      :minWidth="null"
      :maxWidth="null"
      :autoFitMinWidth="false"
      :autoFitMaxWidth="false"
      :backgroundColor="inforPopupBackgroundColor"
      :textFontSize="inforPopupTitleTextFontSize"
      :paddingStyle="{v:8,h:12}"
    >
      <template v-slot:trigger>
        <!-- 子流程之框頭(§14.3): 標題(照原文分行, 單行過長以 … 截斷, title 為全文)與子孫數; 點擊/拖曳/設定皆同該節點 -->
        <div v-if="frame" class="vue-flow__subflow-head" :style="frameHeadStyle" :title="frame.title">
          <div class="vue-flow__subflow-title">
            <div v-for="(line, i) in frame.lines" :key="i" class="vue-flow__subflow-title-line">{{ line }}</div>
          </div>
          <div class="vue-flow__subflow-count">{{ countLabel }}</div>
        </div>
        <NodeBody
          v-else
          :node="node"
          :def-node="dn"
          :shape="shape"
          :connectable="connectable"
          :selected="selected"
          :resizable="resizable"
          :locked="locked"
          :hovered="hovered"
          :lastW="cachedW"
          :lastH="cachedH"
          :content-slot-fn="nodeSlotFns ? nodeSlotFns.content : null"
          :slot-scope-data="slotScope"
          @resize-start="onResizeStart($event.event, $event.edge)"
          @connect-start="onConnectStart"
        />
      </template>
      <template v-slot:content>
        <!-- 宿主自訂popup內容以「普通函式prop」傳入(SlotOutlet呼叫), 取代條件式slot轉發鏈
             why: v-if slot轉發使本元件$stable=false, 上游每次re-render都強制全部wrapper重渲染(實測10/10 vs 0/10) -->
        <SlotOutlet v-if="popupSlotFn" :render="popupSlotFn" :scope="{ node: hostNode }" />
        <slot v-else name="node-popup" :node="hostNode">
          <div v-if="nameText || descriptionText" style="min-width:120px">
            <div v-if="nameText" :style="{ fontSize: inforPopupTitleTextFontSize, color: inforPopupTitleTextColor, fontWeight: 500 }">{{ nameText }}</div>
            <div v-if="descriptionText" :style="{ fontSize: inforPopupDescriptionTextFontSize, color: inforPopupDescriptionTextColor, marginTop: '4px' }">{{ descriptionText }}</div>
          </div>
        </slot>
      </template>
    </WPopup>
    <!-- 節點外圍之宿主自訂區(四邊 top/right/bottom/left、四角 top-left/top-right/bottom-right/bottom-left; scoped slot 經函式 prop 下傳, 見 SlotOutlet 之 why):
         絕對定位於節點盒外(四邊貼齊該邊外側並置中, 四角以中心對齊外框線〔中心線〕之角, 圓角者依錨點), 不改變節點之實測尺寸——連線端點與 fit 範圍仍以節點盒為準;
         位於 WPopup trigger 之外, 點擊不開資訊 popup, 但按下拖曳/點擊仍屬本節點(冒泡至根之 mousedown/mouseup) -->
    <div v-for="r in outerRegions" :key="r" class="vue-flow__node-outer" :class="'vue-flow__node-outer--' + r">
      <SlotOutlet :render="nodeSlotFns[r]" :scope="slotScope" />
    </div>
    <!-- Settings popup -->
    <!-- activate掛@click而非@mousedown: mousedown當下改選取會於down與up之間觸發重渲染,
         元素若被patch替換, up落在新元素上使click(popup開啟訊號)根本不發生(已於e2e重現於edge齒輪);
         click時WPopup trigger之內層handler先跑(popup先開), 冒泡至此才轉移active, 同一手勢內完成且不掛@show -->
    <transition name="vue-flow__fade">
    <!-- 齒輪錨區: hover 模式=移入顯示齒輪, 點齒輪開設定; click/dblclick 模式=不顯示齒輪, 該動作直接開設定 popup
         (錨區仍於 popup 開啟時渲染供 WPopup 定位, 但齒輪 icon 以 --silent 隱藏) -->
    <!-- 錨點(齒輪)所在角隨設定 popup 之開啟方向(popupDirection)而定, popup 才會開在節點外之該側, 見 popupPolicy.settingsPopupLayout -->
    <div v-if="gearShown" class="vue-flow__node-settings-anchor" :class="['vue-flow__node-settings-anchor--' + popupLayout.corner, { 'vue-flow__node-settings-anchor--silent': settingsTrigger !== 'hover' }]" @click="onSettingsAnchorClick">
      <!-- 受控而非v-model: 開啟請求須經onSettingsPopupInput裁決(複選模式中拒開);
           WPopup非isolated, trigger點擊只是$emit請求, @show跟隨實際開啟故拒開時不會幽靈emit。
           paddingStyle 歸零: 設定表單之內距由 ui/settingsForm.css 掌管, 使群標題列能 full-bleed 貼齊 popup
           左右邊緣; popup 若自帶水平 padding, 標題底色會成為浮在中間的色塊而非分區用的 section header -->
      <WPopup
        :value="settingsPopupShow"
        @input="onSettingsPopupInput"
        :placement="popupLayout.placement"
        modeHide="mousedown"
        :minWidth="null"
        :maxWidth="null"
        :autoFitMinWidth="false"
        :autoFitMaxWidth="false"
        :backgroundColor="settingsPopupBackgroundColor"
        :textColor="settingsPopupTextColor"
        :paddingStyle="{v:0,h:0}"
        @show="$emit('node-settings-click', { node: hostNode })"
      >
        <template v-slot:trigger>
          <div class="vue-flow__node-settings">
            <svg viewBox="0 0 20 20" width="14" height="14" fill="currentColor">
              <path :d="gearPath" transform="translate(0 3)"/>
            </svg>
          </div>
        </template>
        <template v-slot:content>
          <NodeSettingsForm
            :node="hostNode"
            :def-node="dn"
            :text-font-size="settingsPopupTextFontSize"
            :max-height="settingsPopupMaxHeight"
            :background-color="settingsPopupBackgroundColor"
            :excludes="settingsExcludes"
            v-bind="formTexts"
            @update="onSettingsUpdate"
            @delete="onSettingsDelete"
          />
        </template>
      </WPopup>
    </div>
    </transition>
    <!-- 子流程之展開鈕(有子節點者)/ 收合鈕(展開之框), §14.2: 與齒輪同款之圓鈕, 外凸於 opt.nodesExpandCorner;
         齒輪占用同角時沿水平邊向內讓出 26px(§6); 不受 locked 影響(檢視操作); 點擊不選取、不開 popup、不武裝拖曳(hitTest node-expand) -->
    <div
      v-if="expandBtnVisible"
      class="vue-flow__node-expand"
      :class="'vue-flow__node-expand--' + expandCorner"
      :style="expandBtnStyle"
      role="button"
      :title="expandBtnTooltip"
      :aria-label="expandBtnTooltip"
      @click="onExpandClick"
    >
      <svg viewBox="0 0 20 20" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
        <path :d="frame ? 'M4 10 H16' : 'M4 10 H16 M10 4 V16'"/>
      </svg>
    </div>
  </div>
</template>

<script>
import NodeBody from './NodeBody.vue'
import NodeSettingsForm from '../ui/NodeSettingsForm.vue'
import SlotOutlet from '../ui/SlotOutlet.vue'
import WPopup from 'w-component-vue/src/components/WPopup.vue'
import { classifyHit, isAffordanceHit } from '../../js/hitTest.mjs'
import { resolveNodeSize, computeResize } from '../../js/geometry.mjs'
import { nodePosition, pxSize, fontSizeOf, textOf } from '../../js/dataFields.mjs'
import elementPopups from '../mixins/elementPopups.mjs'
import { GEAR_PATH } from '../../js/icons.mjs'
import { startDocumentGesture, crossedThreshold, gestureBlockedReason, preventNativeDefault } from '../../js/domGesture.mjs'
import pointerGesture from '../mixins/pointerGesture.mjs'
import { nodeShape, isTriangleShape, nodeBorderRadius, nodeBorderWidth, nodeEdgeWidth, hasStyleRadius, omitEmptyRadius, isOuterCornerAnchor, outerCornerVars, boxSide } from '../../js/nodeStyle.mjs'
import { FIELD_ISSUES } from '../../js/resolveOpt.mjs'
import { NODE_OUTER_REGIONS as OUTER_REGIONS } from '../../js/defaults.mjs'
import { gearTakesCorner, expandButtonShift, subflowHeadInsets, subflowPalette, SUBFLOW_LAYOUT, CORNER_BUTTON, hostNodeZ } from '../../js/subflowScene.mjs'
import { isNodeCorner } from '../../js/popupPolicy.mjs'

//縮放手勢所改之幾何(與開始時全同即沒有縮放)
const RESIZE_KEYS = ['x', 'y', 'width', 'height']

export default {
    name: 'NodeWrapper',
    components: { NodeBody, NodeSettingsForm, SlotOutlet, WPopup },
    //popup 狀態機(資訊/設定互斥、複選關閉、開啟閘門、設定入口三模式)與 pointer 通道接線共用 mixin
    mixins: [elementPopups, pointerGesture],
    inject: {
        getDragGhost: { default: () => () => null },
        //視口縮放(client 位移 → 畫布位移換算; 高頻手勢狀態走 getter)
        getViewportZoom: { default: () => () => 1 },
        //進行中手勢(一次一手勢, spec/流程_互動契約.md §5): 有手勢時不啟動縮放/拖曳
        getActiveGesture: { default: () => () => null },
        //資料欄位誤用之告知(WFlowVue.warnOptIssues, 每實例同一則一次; 單獨掛載時不告知)
        reportOptIssue: { default: () => () => {} },
    },
    props: {
        node: { type: Object, required: true },
        //節點預設(opt.defNode*): 低頻配置 props 下傳, 算一次 shape/dn 再往下傳
        defNode: { type: Object, default: () => ({}) },
        selected: { type: Boolean, default: false },
        draggable: { type: Boolean, default: true },
        connectable: { type: Boolean, default: true },
        resizable: { type: Boolean, default: true },
        locked: { type: Boolean, default: false },
        //拖曳態: 由WFlowVue下傳(其dragNodeStartPositions之成員), 代表父層已真正接受此次拖曳。
        //不用NodeWrapper本地旗標: 本地只擋draggable不擋nodesDraggable, 於
        //nodesDraggable=false + node.draggable=true 時會誤判為拖曳中(父層其實拒絕);
        //且多選拖曳為整組移動, 本地旗標只會套到被滑鼠抓住的那一顆
        dragging: { type: Boolean, default: false },
        //宿主自訂popup內容之scoped slot函式(無則null走內建fallback), 由WFlowVue經Renderer原樣下傳
        popupSlotFn: { type: Function, default: null },
        //宿主自訂之節點內容與外圍區 scoped slot 函式組({ content, top, right, bottom, left, 'top-left', 'top-right', 'bottom-right', 'bottom-left' }, 無則 null),
        //由 WFlowVue 以各函式 identity 不變即沿用同一物件之方式組成(prop 參照穩定, 不致全部 wrapper 白重渲染)
        nodeSlotFns: { type: Object, default: null },
        //資訊 popup 是否開啟(opt.nodesInfoPopupEnabled); false 時點擊照常選取並發 node-click
        infoEnabled: { type: Boolean, default: true },
        settingsPopupBackgroundColor: { type: String, default: '#fff' },
        settingsPopupTextColor: { type: String, default: '#333' },
        settingsPopupTextFontSize: { type: String, default: '12px' },
        settingsPopupMaxHeight: { type: String, default: '400px' },
        inforPopupBackgroundColor: { type: String, default: '#fff' },
        inforPopupTitleTextColor: { type: String, default: '#333' },
        inforPopupTitleTextFontSize: { type: String, default: '12px' },
        inforPopupDescriptionTextColor: { type: String, default: '#888' },
        inforPopupDescriptionTextFontSize: { type: String, default: '10px' },
        snapGridSize: { type: Number, default: null },
        settingsEnabled: { type: Boolean, default: true },
        //設定入口方式: 'hover'(移入顯示齒輪, 點齒輪開設定) | 'click' | 'dblclick'(該動作直接開設定 popup, 不顯示齒輪)
        settingsTrigger: { type: String, default: 'dblclick' },
        settingsExcludes: { type: Array, default: () => [] },
        //設定表單之顯示文字(內部傳遞: 表單文字 prop 名 → 文字, 由 WFlowVue 依 opt.nodesSettings* 文字鍵組成), 展開為表單之各文字 prop
        formTexts: { type: Object, default: () => ({}) },
        //子流程(§14; 無子流程時為 null): { count(子孫數), frame(展開之框: { headHeight, lines, title } 或 null), host(場景副本之宿主原物件或 null) }
        subflow: { type: Object, default: null },
        //四角按鈕之設定與子流程之顯示文字(內部傳遞, 由 WFlowVue.nodeCornerUi 組成; 單獨掛載未給時用下列 computed 之預設):
        //{ expandEnabled(opt.nodesExpandEnabled), expandCorner(opt.nodesExpandCorner), settingsCorner(opt.nodesSettingsCorner, 'auto' 依開啟方向),
        //  expandBtnTooltipText / collapseBtnTooltipText / subflowCountText(opt.nodesExpandBtnTooltip / opt.nodesCollapseBtnTooltip / opt.nodesSubflowCountText) }
        //why 併為一物件: 逐項下傳使預設路徑每個 wrapper 多 6 個 prop 之比對與檢核(見 WFlowVue.nodeCornerUi)
        cornerUi: { type: Object, default: null },
    },
    computed: {
        expandEnabled() {
            return !this.cornerUi || this.cornerUi.expandEnabled !== false
        },
        expandCorner() {
            return (this.cornerUi && this.cornerUi.expandCorner) || 'top-left'
        },
        settingsCorner() {
            return (this.cornerUi && this.cornerUi.settingsCorner) || 'auto'
        },
        expandBtnTooltipText() {
            return this.cornerUi && typeof this.cornerUi.expandBtnTooltipText === 'string' ? this.cornerUi.expandBtnTooltipText : 'Expand'
        },
        collapseBtnTooltipText() {
            return this.cornerUi && typeof this.cornerUi.collapseBtnTooltipText === 'string' ? this.cornerUi.collapseBtnTooltipText : 'Collapse'
        },
        subflowCountText() {
            return this.cornerUi && typeof this.cornerUi.subflowCountText === 'string' ? this.cornerUi.subflowCountText : '{n} nodes'
        },
        //交給宿主之節點物件(事件 payload、slot、設定表單): 場景副本(框、框內之節點)換回宿主原物件(§14.4)
        hostNode() {
            return (this.subflow && this.subflow.host) || this.node
        },
        //資訊 popup 之文字(dataFields.textOf: 數字以其文字顯示, 0 不當作空白)
        nameText() {
            return textOf(this.node.name)
        },
        descriptionText() {
            return textOf(this.node.description)
        },
        //展開之框(無則 null)
        frame() {
            return (this.subflow && this.subflow.frame) || null
        },
        expandBtnVisible() {
            return !!this.subflow && this.subflow.count > 0 && this.expandEnabled
        },
        expandBtnTooltip() {
            return this.frame ? this.collapseBtnTooltipText : this.expandBtnTooltipText
        },
        //占用其角之齒輪所在角(不占用為 null): hover 模式、設定入口開啟、可編修(不含上鎖)
        gearCorner() {
            return gearTakesCorner(this.settingsTrigger, this.settingsEnabled, this.draggable) ? this.popupLayout.corner : null
        },
        //齒輪錨區是否渲染(hover 模式移入或設定 popup 開啟中; 可編修、未上鎖、設定入口開啟)
        gearShown() {
            return (this.gearVisible || this.settingsPopupShow) && this.draggable && !this.locked && this.settingsEnabled
        },
        //收合鈕所在角(值域外回退左上, 同 expandBtnStyle)
        expandCornerShown() {
            return isNodeCorner(this.expandCorner) ? this.expandCorner : 'top-left'
        },
        expandBtnStyle() {
            const shift = expandButtonShift(this.expandCorner, this.gearCorner)
            const c = this.expandCornerShown
            const v = c.indexOf('top') === 0 ? 'top' : 'bottom'
            const h = c.slice(-4) === 'left' ? 'left' : 'right'
            const a = CORNER_BUTTON.anchor
            return { [v]: -a + 'px', [h]: (shift - a) + 'px' }
        },
        //展開之框之四角鈕(§17.6 第 3 項; 供 WFlowVue 於同層連線容器挖去框頭與圓鈕): 非框為 null;
        //expand 為收合鈕之角(不顯示為 null)、shift 為其讓位、gear 為可見之齒輪之角(click/dblclick 模式之齒輪不顯示, 為 null)
        frameControls() {
            if (!this.frame) return null
            return {
                expand: this.expandBtnVisible ? this.expandCornerShown : null,
                shift: this.expandBtnVisible ? expandButtonShift(this.expandCorner, this.gearCorner) : 0,
                gear: this.gearShown && this.settingsTrigger === 'hover' ? this.popupLayout.corner : null,
            }
        },
        frameHeadStyle() {
            const f = this.frame
            const pal = subflowPalette(this.node, this.dn)
            const ins = subflowHeadInsets(this.expandBtnVisible ? this.expandCorner : null, this.gearCorner)
            return { height: f.headHeight + 'px', background: pal.head, color: pal.ink, borderBottomColor: pal.line, paddingLeft: ins.left + 'px', paddingRight: ins.right + 'px' }
        },
        countLabel() {
            return this.subflowCountText.split('{n}').join(String(this.subflow ? this.subflow.count : 0))
        },
        dn() {
            return this.defNode
        },
        //有效形狀(nodeStyle.nodeShape 單一解析; 與節點面/把手/邊端點同一基準)
        shape() {
            return nodeShape(this.node, this.dn)
        },
        isDiamond() {
            return this.shape === 'diamond'
        },
        isEllipse() {
            return this.shape === 'ellipse'
        },
        isTriangle() {
            return isTriangleShape(this.shape)
        },
        isSvgShape() {
            return this.isDiamond || this.isEllipse || this.isTriangle
        },
        //設定 popup 之可互動旗標(elementPopups.canOpenSettings): 節點以 draggable 為準
        settingsInteractive() {
            return this.draggable
        },
        //設定 popup 之開啟方向: node.popupDirection → defNode.popupDirection(opt.defNodePopupDirection)→ right;
        //方向 → 錨點角 + placement 與開啟中凍結由 mixins/elementPopups 之 popupLayout 處理(與連線同一份)
        settingsPopupDirection() {
            return this.node.popupDirection || this.dn.popupDirection
        },
        gearPath() {
            return GEAR_PATH
        },
        //外圍區: 依固定順序取宿主有給 slot 者(未給之區不渲染)
        outerRegions() {
            const fns = this.nodeSlotFns
            if (!fns) return []
            return OUTER_REGIONS.filter(r => typeof fns[r] === 'function')
        },
        //node.outerCornerAnchor 給了而無效(undefined / null 為未給): 回退 opt 層, 另經 reportOptIssue 告知(見 watch)
        outerCornerAnchorInvalid() {
            const v = this.node.outerCornerAnchor
            return v !== undefined && v !== null && !isOuterCornerAnchor(v)
        },
        //宿主 slot 之 scope: 節點資料與本節點之選取/hover 態(供宿主依態變化呈現)
        slotScope() {
            return { node: this.hostNode, selected: this.selected, hovered: this.hovered }
        },
        classes() {
            const nodeClasses = this.node.class
                ? (Array.isArray(this.node.class) ? this.node.class : [this.node.class])
                : []
            return [
                'vue-flow__node',
                ...nodeClasses,
                {
                    'vue-flow__node--selected': this.selected,
                    'vue-flow__node--dragging': this.dragging,
                    'vue-flow__node--locked': this.locked,
                    'vue-flow__node--diamond': this.isDiamond,
                    'vue-flow__node--ellipse': this.isEllipse,
                    'vue-flow__node--triangle': this.isTriangle,
                    'vue-flow__node--subflow-frame': !!this.frame,
                },
            ]
        },
        wrapperStyle() {
            const d = this.dn
            const n = this.node
            //拖曳/縮放ghost(細粒度): 進行中之暫時幾何優先(per-key反應式, 只有本節點被拖/縮放時才觸發重渲染)
            const g = this.getDragGhost(n.id)
            const { x: px, y: py } = g || nodePosition(n)
            //佈局尺寸: ghost > 節點明確尺寸 > defNode(opt.defNodeWidth/Height); 實測值不回寫為佈局來源(resolveNodeSize live=null)
            const declared = resolveNodeSize(n, null, d)
            const w = (g && g.width !== undefined) ? g.width : (n.width || declared.width)
            const h = (g && g.height !== undefined) ? g.height : (n.height || declared.height)
            //圓角(僅矩形, 有給才寫; nodeStyle.nodeBorderRadius): 宿主以 node.style 給任一圓角者整組不寫(宿主優先)
            const radius = hasStyleRadius(n.style) ? null : nodeBorderRadius(n, d)
            //容器外框(CSS border)寬(只在有外圍區時用; SVG 形狀為 0, 見 nodeStyle.nodeBorderWidth)
            const bw = this.outerRegions.length ? nodeBorderWidth(n, d) : 0
            //外圍四角區之錨點變數(nodeStyle.outerCornerVars): 只在 'arc' 且有角區、圓角已知時寫出, 否則為空物件。
            //圓角之縮放依外框盒寬高(nodeStyle.boxSide: 實測為準, cachedW/H 為 offsetWidth/Height 即外框盒; 未量到時取宣告之 px 值);
            //內縮量依外框線(中心線)之半徑, 故傳外框寬(與 --vf-node-bw 同一值)
            const cornerVars = this.outerRegions.length
                ? outerCornerVars(n, d, this.outerRegions, boxSide(w, this.cachedW), boxSide(h, this.cachedH), bw)
                : {}
            const style = {
                transform: `translate(${px}px, ${py}px)`,
                zIndex: hostNodeZ(n),
                // Nodes with an explicit width wrap long names instead of
                // overflowing (base CSS is nowrap); per-node style can override.
                ...(w ? { whiteSpace: 'pre-line' } : {}),
                ...(radius !== null ? { borderRadius: radius } : {}),
                //容器外框寬(只在有外圍區時注入): 四邊之區以此外推至外框盒之外緣, 四角之區以其一半外推至外框線(中心線)
                ...(this.outerRegions.length ? { '--vf-node-bw': bw + 'px' } : {}),
                ...cornerVars,
                ...(radius !== null ? omitEmptyRadius(n.style) : (n.style || {})),
            }
            //疊序單一解讀(subflowScene.hostNodeZ): 宿主之 style.zIndex / z-index 亦經同一判準, 與場景之疊序、被框蓋住之判定同值
            style.zIndex = hostNodeZ(n)
            delete style['z-index']
            if (w) style.width = typeof w === 'number' ? `${w}px` : w
            if (h) style.height = typeof h === 'number' ? `${h}px` : h
            //外框色/寬亦以 CSS 變數供選取態使用(選取態外框加粗 1px: 矩形以 box-shadow ring 外加, 不改 border 以免 padding box 位移使把手漂移;
            //SVG 形狀以 stroke-width 加 1px)
            let eColor = n.edgeColor || d.edgeColor
            let eWidth = nodeEdgeWidth(n, d) //nodeStyle.nodeEdgeWidth: 無效值落回下一層, 與把手外推(nodeBorderWidth)同值
            if (eColor) style['--vf-node-edge'] = eColor
            style['--vf-node-ew'] = (eWidth !== undefined ? eWidth : 1) + 'px'
            if (!this.isSvgShape) {
                let fColor = n.faceColor || d.faceColor
                if (fColor) style.background = fColor
                if (eColor) style.borderColor = eColor
                if (eWidth !== undefined) style.borderWidth = eWidth + 'px'
            }
            let fs = fontSizeOf(n.fontSize, fontSizeOf(d.fontSize)) //無效值落回下一層, 兩層皆無效則不寫
            if (fs !== undefined) style.fontSize = fs + 'px'
            let fc = n.fontColor || d.fontColor
            if (fc) style.color = fc
            //子流程之框(§14.3): 圓角框、框線取節點外框色(透明者灰)、框身白底; 選取環同框線色
            if (this.frame) {
                const pal = subflowPalette(n, d)
                style.background = '#fff'
                style.borderColor = pal.line
                style.borderWidth = SUBFLOW_LAYOUT.frameBorder + 'px'
                style.borderRadius = SUBFLOW_LAYOUT.frameRadius + 'px'
                style['--vf-node-edge'] = pal.line
            }
            return style
        },
    },
    data() {
        return {
            //實測尺寸快取初值 null: 首次量測即使為 0×0 亦回報一次(初始尺寸 barrier 需要每個節點皆回報)
            cachedW: null,
            cachedH: null,
        }
    },
    watch: {
        //上鎖切換(契約 §5): 本節點持有之 document 手勢(拖曳追蹤/縮放)取消提交——縮放經 node-resize-cancel 通知 WFlowVue 清手勢與 ghost
        locked(val) {
            if (val) this.cancelLocalGestures()
        },
        //node.outerCornerAnchor 無效: 視為未給(回退 opt 層)之外另告知一次, 不靜默回退(訊息不含傳入之值)
        outerCornerAnchorInvalid: {
            immediate: true,
            handler(val) {
                if (val) this.reportOptIssue(FIELD_ISSUES.nodeOuterCornerAnchor)
            },
        },
        //展開之框之四角鈕之回報(§17.6 第 3 項): 只在框(或剛收合)時發出, 非框之節點不發(無階層時不增事件)
        frameControls: {
            immediate: true,
            handler(val, old) {
                if (val || old) this.$emit('frame-controls', { nodeId: this.node.id, controls: val || null })
            },
        },
    },
    mounted() {
        this.$nextTick(() => this.reportDimensions())
    },
    updated() {
        this.reportDimensions()
    },
    beforeDestroy() {
        //拖曳/縮放進行中被銷毀時, 掛在document上的監聽器與插入document.head之全域游標樣式
        //都不會自行移除, 於此一併收尾
        this.cancelLocalGestures()
        //展開之框被移除(不再渲染): 撤回其四角鈕之回報(其洞隨之移除)
        if (this.frameControls) this.$emit('frame-controls', { nodeId: this.node.id, controls: null })
    },
    methods: {
        //本節點持有之 document 手勢一併取消(destroy / 上鎖共用): 縮放不提交(node-resize-cancel)
        cancelLocalGestures() {
            //含尚未跨門檻之 pointer 閘門(觸控按住但還沒動, 此刻上鎖/銷毀不應再啟動手勢)
            this.disposePointerArm()
            this.endMouseGesture()
            this.endResizeGesture(true)
        },
        //宿主以同一 id 換入另一節點時由 WFlowVue 呼叫: 前一節點之量測不作數, 重新回報(展開之框只清快取, 收合後量得者才回報得出去)
        remeasure() {
            this.cachedW = null
            this.cachedH = null
            this.reportDimensions()
        },
        reportDimensions() {
            if (!this.$el) return
            //展開之框不回報(其尺寸由場景決定; 回報會使節點之收合尺寸被框之尺寸取代)
            if (this.frame) return
            const w = this.$el.offsetWidth
            const h = this.$el.offsetHeight
            if (w === this.cachedW && h === this.cachedH) return
            this.cachedW = w
            this.cachedH = h
            this.$emit('dimensions', { nodeId: this.node.id, width: w, height: h })
        },
        //收掉本次mousedown手勢之document監聽與暫存態(任何結束方式皆還原資訊 popup, 見 elementPopups.releaseInfoPopup)
        endMouseGesture() {
            const g = this._mouseGesture
            if (!g) return
            this._mouseGesture = null
            this._mouseDownPos = null
            g.dispose()
            this.releaseInfoPopup()
        },
        //收掉本次resize手勢之document監聽與插入document.head之全域游標樣式;
        //cancelled: 非正常路徑(銷毀、上鎖、場景改變、pointercancel、被新手勢取代)收尾, 另發 node-resize-cancel;
        //回傳是否確實收到一個進行中之手勢(供onMouseUp判斷該不該再發node-resize-end)
        //why: 全域樣式為`* { cursor: X !important; }`, 若因元件銷毀或視窗外放開而未移除,
        //     整頁每個元素都會卡在該游標直到重新整理(已於jsdom確定性重現: 銷毀後樣式仍留在head)
        endResizeGesture(cancelled = false) {
            const g = this._resizeGesture
            if (!g) return false
            this._resizeGesture = null
            g.dispose()
            //縮放結束後重新回報一次實際尺寸: 取消時 WFlowVue 之量測值回復為開始前者, 而期間宿主換入之尺寸恰與預覽相同時,
            //快取與實際相等即不回報, 量測值會停在舊值
            this.cachedW = null
            this.cachedH = null
            this.releaseInfoPopup()
            //通知 WFlowVue 清 activeGesture 與 ghost, 不提交尺寸
            if (cancelled) this.$emit('node-resize-cancel', { nodeId: this.node.id })
            return true
        },
        //pointer 通道(觸控/觸控筆): 跨門檻才以按下當下之事件走與滑鼠完全相同的 onMouseDown(見 mixins/pointerGesture)
        onPointerDown(event) {
            this.armPointer(event, (down) => this.onMouseDown(down))
        },
        onMouseDown(event) {
            //新手勢開始前先收掉上一次殘留者(如上次mouseup落在視窗外未送達document), 避免監聽器疊加
            this.endMouseGesture()
            //點設定齒輪(及其popup錨區)不啟動節點拖曳/點擊: 齒輪刻意不用@mousedown.stop(stopPropagation會擋掉window層WPopup互斥協調),
            //故於此明確排除, 使點齒輪只開設定popup、不移動節點座標(避免尚未變更設定就先改到座標→誤觸發變更儲存)
            if (event.target.closest && event.target.closest('.vue-flow__node-settings-anchor')) {
                this._mouseDownPos = null
                return
            }
            //子流程之展開/收合鈕(affordance)與框身空白(屬畫布, 由 FlowCanvas 處理平移/框選/pane-click): 不武裝拖曳、不發 node-click(§14.4)
            const kind = classifyHit(event.target, this.$el)
            if (kind === 'node-expand' || kind === 'canvas') {
                this._mouseDownPos = null
                return
            }
            //非主鍵(右鍵/中鍵)不啟動拖曳與點擊: 判準對齊畫布平移之onCanvasMouseDown(event.button === 0),
            //使同套件內「按下開始拖動」採同一套判準; contextmenu走@contextmenu.stop另一條路徑不受影響
            if (event.button !== 0) {
                this._mouseDownPos = null
                return
            }
            //一次一手勢: 他手勢進行中(如另一節點之縮放尚未收尾)不再啟動選取/拖曳
            if (this.getActiveGesture()) {
                this._mouseDownPos = null
                return
            }
            this._mouseDownPos = { x: event.clientX, y: event.clientY }
            if (!this.draggable) return
            //展開之框: 框頭整體為拖曳區(node.dragHandle 所指之自訂內容於框中不渲染, 套用即無處可拖, §14.4)
            if (this.node.dragHandle && !this.frame) {
                const handle = event.target.closest(this.node.dragHandle)
                if (!handle) return
            }
            //互動元素與明確opt-out區域(.vue-flow__nodrag): 不武裝拖曳手勢, 保留原生行為(輸入聚焦/點連結/選字);
            //點擊仍經onMouseUp發node-click, 選取不受影響
            //why: 若只免除下方preventDefault而仍武裝手勢, 於輸入框內選字移動超過2px門檻會連節點一起拖走
            if (event.target.closest && event.target.closest('input, textarea, select, button, a[href], label, [contenteditable=""], [contenteditable="true"], .vue-flow__nodrag')) {
                return
            }
            //節點面上拖曳=移動節點: 阻止原生預設行為(形成文字選取/自既有選取啟動原生drag)
            //why: 宿主節點內容若可選字(user-select:text), 拖曳中會形成選取且殘留; 之後mousedown落在選取上
            //     即啟動原生文字層drag接管事件流, mousemove斷流使節點於門檻跨越後凍結
            //     (真瀏覽器實測: mousemove 11→2次, dragstart=1, 節點僅移8px後卡住)
            //僅滑鼠通道阻止(domGesture.preventNativeDefault): 觸控之 down 事件一旦 preventDefault, 該次點按之相容滑鼠事件全被抑制
            preventNativeDefault(event)
            this.infoPopupShow = false
            //選取仍於mousedown完成(與修正前一致): 拖曳延後但選取不可延後,
            //否則按住節點未移動時, 原本立即出現的選取回饋會拖到mouseup才出現
            this.$emit('drag-prepare', { node: this.hostNode, event })
            const startX = event.clientX
            const startY = event.clientY
            let crossed = false
            //document 層手勢(domGesture): mouseup / blur / buttons-lost(視窗外放開)皆同一收尾;
            //拖曳提交與否由 WFlowVue 之 document 監聽決定, 此處只管本地手勢與 popup 態
            this._mouseGesture = startDocumentGesture({
                onMove: (e) => {
                    if (crossed) return
                    if (crossedThreshold(startX, startY, e.clientX, e.clientY)) {
                        crossed = true
                        this.holdInfoPopup()
                        //拖曳延後至跨越位移門檻才啟動
                        //why: 若於mousedown即emit drag-start, 無位移之純點擊於mouseup仍會走endDrag→回寫座標→emit update:nodes,
                        //     宿主收到未變更之全量節點而誤判有未儲存變更
                        //event傳原始mousedown事件, 使WFlowVue之dragStartPos取按下當下座標(改傳本次mousemove會少算門檻位移);
                        //moveEvent供WFlowVue於啟動當下立即補跑一次doDrag, 否則跨門檻後立刻放開會完全沒有位移
                        this.$emit('drag-start', { node: this.hostNode, event, moveEvent: e })
                    }
                },
                onEnd: () => this.endMouseGesture(),
            })
        },
        //點齒輪=元素專屬操作: 該節點成為唯一active(掛@click之時序理由見模板註解)
        onSettingsAnchorClick(event) {
            this.emitActivate(event)
        },
        onMouseUp(event) {
            if (!this._mouseDownPos) return
            const dx = event.clientX - this._mouseDownPos.x
            const dy = event.clientY - this._mouseDownPos.y
            this._mouseDownPos = null
            if (Math.abs(dx) < 3 && Math.abs(dy) < 3) {
                //click 模式: 點擊節點本體直接開設定 popup——於 click 事件(document mouseup 之後)開啟,
                //此刻 mousedown 武裝之拖曳手勢已收尾(popup 閘門於手勢中拒開; 節點 mouseup 先於 document mouseup 觸發)
                if (this.settingsTrigger === 'click') this._settingsClickPending = true
                this.$emit('node-click', { node: this.hostNode, event })
            }
        },
        onRootClick(event) {
            if (!this._settingsClickPending) return
            this._settingsClickPending = false
            if (this.isAffordanceEvent(event)) return
            this.openSettingsPopup(event)
        },
        //affordance(齒輪/四角/把手)上的雙擊/右鍵不代表節點(spec §3): 與 EdgeWrapper 之 isGestureTarget 對稱
        //(修正前: root 之 @dblclick/@contextmenu 無條件接收後代事件, 雙擊齒輪發 node-double-click、右鍵把手發 node-context-menu, 實測已重現)
        isAffordanceEvent(event) {
            return isAffordanceHit(classifyHit(event && event.target, this.$el))
        },
        //雙擊/右鍵之冒泡: 一律止於節點(同原 .stop), 唯子流程之框身空白屬畫布而放行(FlowCanvas 發 canvas-dblclick / pane-context-menu, §14.4)
        stopUnlessCanvas(event) {
            if (classifyHit(event && event.target, this.$el) === 'canvas') return true
            if (event && event.stopPropagation) event.stopPropagation()
            return false
        },
        onDoubleClick(event) {
            if (this.stopUnlessCanvas(event)) return
            if (this.isAffordanceEvent(event)) return
            //dblclick 模式: 雙擊節點本體直接開設定 popup; 取消單擊排定之資訊 popup(不閃現)
            if (this.settingsTrigger === 'dblclick') {
                this.cancelPendingInfo()
                this.openSettingsPopup(event)
            }
            this.$emit('node-double-click', { node: this.hostNode, event })
        },
        //直接開設定/點齒輪/縮放: 本節點成為唯一 active(elementPopups.openSettingsPopup 亦經此發出)
        emitActivate(event) {
            this.$emit('node-activate', { node: this.hostNode, event })
        },
        //展開/收合鈕: 由 WFlowVue 切換展開狀態(§14.2)
        onExpandClick() {
            this.$emit('subflow-toggle', { node: this.hostNode })
        },
        //手勢武裝中阻止原生HTML5 drag(拖曳選取文字/圖片/連結): 原生drag一旦接管, mousemove事件流被drag事件流取代;
        //未武裝時(齒輪/nodrag區/非主鍵/未按下)不干涉, 宿主自訂拖放不受影響
        onNativeDragStart(event) {
            if (this._mouseGesture) {
                event.preventDefault()
            }
        },
        onContextMenu(event) {
            if (this.stopUnlessCanvas(event)) return
            if (this.isAffordanceEvent(event)) return
            this.$emit('node-context-menu', { node: this.hostNode, event })
        },
        onConnectStart(payload) {
            this.$emit('connect-start', { ...payload, nodeId: this.node.id })
        },
        onMouseEnter(event) {
            this.hovered = true
            this.$emit('node-mouseenter', { node: this.hostNode, event })
        },
        onMouseLeave(event) {
            this.hovered = false
            this.$emit('node-mouseleave', { node: this.hostNode, event })
        },
        onSettingsUpdate(key, value) {
            this.$emit('node-settings-update', { node: this.hostNode, key, value })
        },
        onSettingsDelete() {
            //刪除「請求」(內部通道, 由 WFlowVue.runDelete 裁決與提交; 對宿主之完成事件只有 elements-deleted)
            this.$emit('node-delete-request', { node: this.hostNode })
        },
        onResizeStart(event, edge) {
            //啟動守衛(domGesture.gestureBlockedReason): 複選模式 / 進行中手勢不啟動(主鍵判準在 NodeBody 之 DOM 入口); 守衛先於任何 emit/preventDefault/樣式建立
            if (gestureBlockedReason({ multiSelectActive: this.getMultiSelectActive(), activeGesture: this.getActiveGesture() })) return
            //新手勢開始前先收掉上一次殘留者(視窗外放開未送達 mouseup 時), 避免監聽器與全域游標樣式疊加
            this.endResizeGesture(true)
            //縮放=元素專屬操作: 該節點成為唯一active(elementsSelectable守衛在WFlowVue.onNodeActivate)
            this.$emit('node-activate', { node: this.hostNode, event })
            //手勢生命週期上報(WFlowVue 據此設 activeGesture / 關閉全部 popup / 標記擁有者)
            this.$emit('resize-start', { node: this.hostNode, event, el: this.$el })
            this.infoPopupShow = false
            //已開之 popup 須先收到關閉才停用開關, 故延一個 tick; 其間手勢已結束(同一輪內上鎖等)者不得再停用
            this.$nextTick(() => {
                if (this._resizeGesture) this.holdInfoPopup()
            })
            preventNativeDefault(event)

            const cursorMap = {
                'top-left': 'nwse-resize',
                'bottom-right': 'nwse-resize',
                'top-right': 'nesw-resize',
                'bottom-left': 'nesw-resize',
            }
            const startX = event.clientX
            const startY = event.clientY
            //起始尺寸: 只有正的有限數值才是 px 尺寸(與 resolveNodeSize 同一 pxSize), 其餘(CSS 長度字串等)取量測值
            const start = {
                ...nodePosition(this.node),
                width: pxSize(this.node.width) || this.$el.offsetWidth,
                height: pxSize(this.node.height) || this.$el.offsetHeight,
            }
            const snap = this.snapGridSize
            const zoom = this.getViewportZoom() || 1
            //closure追蹤縮放最終值供resize-end發送
            //why: 縮放中node本體不變動(ghost僅作用於視覺), this.node.*是原值, 不可作為結果
            //null = 指標尚未移動(同座標之 mousemove 不算): 按一下角把手不是縮放, 放開時走取消路徑
            let last = null
            //document 層手勢(domGesture): 期間鎖定整頁游標; mouseup / blur / buttons-lost 皆以最後 ghost 提交(同一收尾)
            this._resizeGesture = startDocumentGesture({
                cursor: cursorMap[edge] || 'default',
                onMove: (e) => {
                    const still = e.clientX === startX && e.clientY === startY
                    if (last === null && still) return
                    //指標回到按下處即回到開始時之幾何(寬高含小數者不因取整而算作有改動); 有格線者照常吸附(與拖曳相同)
                    last = still && !snap ? { ...start } : computeResize(edge, start, { dx: (e.clientX - startX) / zoom, dy: (e.clientY - startY) / zoom }, { snap, minSize: snap || 10 })
                    this.$emit('node-resize', { nodeId: this.node.id, ...last })
                },
                onEnd: (reason) => {
                    //pointercancel(手勢被系統中斷)不提交尺寸: 使用者沒有放開過, 與上鎖/銷毀同走取消路徑
                    if (reason === 'cancel') {
                        this.endResizeGesture(true)
                        return
                    }
                    if (!this.endResizeGesture()) return
                    //沒有移動過, 或移動後回到開始時之寬高與位置, 即沒有縮放: 不改寬高與位置, 不發 update:nodes(寬高為未給、0、'50%' 等者維持原樣)
                    if (last === null || RESIZE_KEYS.every(k => last[k] === start[k])) {
                        this.$emit('node-resize-cancel', { nodeId: this.node.id })
                        return
                    }
                    this.$emit('node-resize-end', { nodeId: this.node.id, ...last })
                },
            })
        },
    },
}
</script>

<style scoped>
.vue-flow__node {
  position: absolute;
  cursor: grab;
  user-select: none;
  pointer-events: all;
  box-sizing: border-box;
  border: 1px solid #bbb;
  border-radius: 3px;
  background: #fff;
  font-family: 'Microsoft JhengHei', '微軟正黑體', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  font-size: 12px;
  text-align: center;
  white-space: nowrap;
  transition: border-color 0.2s ease, box-shadow 0.3s ease;
  /* 外圍四角區之內縮量('arc' 時以行內樣式覆寫): 每個節點先歸零, 使巢狀於節點內之另一圖台不繼承外層節點之值(CSS 變數預設會繼承) */
  --vf-node-oc-tl: 0px;
  --vf-node-oc-tr: 0px;
  --vf-node-oc-br: 0px;
  --vf-node-oc-bl: 0px;
}
.vue-flow__node:hover {
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.15);
}
/* 選取態: 外框加粗 1px(box-shadow ring, 顏色同外框; 不改 border 以免版面/把手位移)+ 淡光暈 rgba(0,0,0,0.1) */
.vue-flow__node--selected,
.vue-flow__node--selected:hover {
  box-shadow: 0 0 0 1px var(--vf-node-edge, #bbb), 0 0 8px 2px rgba(0, 0, 0, 0.1);
}
/* 拖曳中僅改變游標, 刻意不提升z-index: 節點層級由node.zIndex/node.style決定(見:163),
   固定的1000 !important會把自訂較高層級之節點反向降級, 且1000亦壓不過另一顆自訂5000之節點,
   故不提供[拖曳置頂], 疊放順序維持既有規則 */
.vue-flow__node--dragging {
  cursor: grabbing;
}

/* 節點外圍之宿主自訂區: 絕對定位不影響節點之 offsetWidth/offsetHeight(連線端點、fit 範圍皆以節點盒為準);
   width:max-content 使內容不被節點寬度擠壓換行(宿主可於自身內容設 max-width); white-space 還原為 normal(節點本體為 nowrap/pre-line);
   --vf-node-bw 為容器外框寬(由 wrapperStyle 注入), 四邊之區以外框盒之外緣為準、四角之區以外框線(中心線)為準
   (非矩形節點之外框寬為 0, 即外接矩形; 與四角縮放把手、齒輪錨點同基準)。
   z-index:0: 蓋在節點本體(文字/形狀面)之上、四角縮放(1)/齒輪錨區(2)/連接點(3)之下——宿主內容放在邊中點或角上時,
   內建操作仍點得到; 同時自成堆疊層, 宿主內容之 z-index 不會越過這些操作點 */
.vue-flow__node-outer {
  position: absolute;
  z-index: 0;
  width: max-content;
  white-space: normal;
}
.vue-flow__node-outer--top { bottom: calc(100% + var(--vf-node-bw, 1px)); left: 50%; transform: translateX(-50%); }
.vue-flow__node-outer--bottom { top: calc(100% + var(--vf-node-bw, 1px)); left: 50%; transform: translateX(-50%); }
.vue-flow__node-outer--left { right: calc(100% + var(--vf-node-bw, 1px)); top: 50%; transform: translateY(-50%); text-align: right; }
.vue-flow__node-outer--right { left: calc(100% + var(--vf-node-bw, 1px)); top: 50%; transform: translateY(-50%); text-align: left; }
/* 四角: 以外框線(中心線, 距外緣 bw/2)為準——減 bw/2 即中心線之直角角點('box');
   --vf-node-oc-xx 為該角之內縮量(opt.defNodeOuterCornerAnchor / node.outerCornerAnchor 為 'arc' 且圓角已知時由 wrapperStyle 注入,
   = 中心線之圓弧上 45° 之點距中心線之直角角點之距離, 見 nodeStyle.outerCornerInsets), 未注入即 0(中心對齊中心線之直角角點)。
   四邊之區(上/右/下/左)仍貼齊外框盒之外緣(內容在節點外), 不受影響 */
.vue-flow__node-outer--top-left { top: calc(var(--vf-node-oc-tl, 0px) - var(--vf-node-bw, 1px) / 2); left: calc(var(--vf-node-oc-tl, 0px) - var(--vf-node-bw, 1px) / 2); transform: translate(-50%, -50%); }
.vue-flow__node-outer--top-right { top: calc(var(--vf-node-oc-tr, 0px) - var(--vf-node-bw, 1px) / 2); right: calc(var(--vf-node-oc-tr, 0px) - var(--vf-node-bw, 1px) / 2); transform: translate(50%, -50%); }
.vue-flow__node-outer--bottom-right { bottom: calc(var(--vf-node-oc-br, 0px) - var(--vf-node-bw, 1px) / 2); right: calc(var(--vf-node-oc-br, 0px) - var(--vf-node-bw, 1px) / 2); transform: translate(50%, 50%); }
.vue-flow__node-outer--bottom-left { bottom: calc(var(--vf-node-oc-bl, 0px) - var(--vf-node-bw, 1px) / 2); left: calc(var(--vf-node-oc-bl, 0px) - var(--vf-node-bw, 1px) / 2); transform: translate(-50%, 50%); }

/* Settings icon anchor (positioning only) */
/* click/dblclick 模式: 錨區只供 popup 定位, 齒輪 icon 不可見亦不可點 */
/* 齒輪錨點: 外凸 8px 坐在節點之一角; 哪一角由設定 popup 之開啟方向決定(popupPolicy.settingsPopupLayout),
   popup 以錨點為定位參考, 錨點在彈窗那一側之角, 彈窗才會開在節點外而不蓋住節點 */
.vue-flow__node-settings-anchor {
  position: absolute;
  z-index: 2;
  pointer-events: all;
}
.vue-flow__node-settings-anchor--top-right {
  top: -8px;
  right: -8px;
}
.vue-flow__node-settings-anchor--top-left {
  top: -8px;
  left: -8px;
}
.vue-flow__node-settings-anchor--bottom-right {
  bottom: -8px;
  right: -8px;
}
/* opt.nodesSettingsCorner 指定左下角時(popupPolicy.settingsPopupLayoutAt) */
.vue-flow__node-settings-anchor--bottom-left {
  bottom: -8px;
  left: -8px;
}

/* ─── 子流程(spec §14) ─── */
/* 展開/收合鈕: 與齒輪同款之白底灰框圓鈕(外徑 22 = 20 + 框線各 1); 位置由 expandBtnStyle 依角與讓位寫入 */
.vue-flow__node-expand {
  position: absolute;
  z-index: 2;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #fff;
  border: 1px solid #ccc;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  pointer-events: all;
  color: #888;
  transition: border-color 0.15s ease, background 0.15s ease;
}
.vue-flow__node-expand:hover {
  border-color: #666;
  background: #f0f0f0;
  color: #333;
}
/* 展開之框: 框頭(標題、子孫數)與框身(白底, 其空白屬畫布) */
.vue-flow__node--subflow-frame {
  white-space: nowrap;
}
.vue-flow__subflow-head {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 8px;
  border-bottom: 1.5px solid;
  border-radius: 8.5px 8.5px 0 0;
  font-size: 13px;
  text-align: left;
  overflow: hidden;
}
.vue-flow__subflow-title {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  font-weight: 600;
  line-height: 17px;
}
.vue-flow__subflow-title-line {
  min-height: 17px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.vue-flow__subflow-count {
  flex: 0 0 auto;
  font-size: 11.5px;
  opacity: 0.8;
}
.vue-flow__subflow-body {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  background: #fff;
  border-radius: 0 0 8.5px 8.5px;
  cursor: default;
}
/* Settings icon (appearance only) */
.vue-flow__node-settings {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #fff;
  border: 1px solid #ccc;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
  color: #888;
}
.vue-flow__node-settings:hover {
  border-color: #666;
  background: #f0f0f0;
  color: #333;
}


/* Shared SVG shape base styles: 外框由 SVG stroke 繪製, 容器 border 為 0(非透明 1px)——
   使 padding box 與外框盒重合, 形狀 stroke、把手圓心、連線端點同以外框盒為基準(見 nodeStyle.nodeBorderWidth) */
.vue-flow__node--diamond,
.vue-flow__node--ellipse,
.vue-flow__node--triangle {
  background: transparent !important;
  border-width: 0 !important;
  border-radius: 0 !important;
}
.vue-flow__node--diamond:hover,
.vue-flow__node--ellipse:hover,
.vue-flow__node--triangle:hover {
  box-shadow: none !important;
}
.vue-flow__node--diamond.vue-flow__node--selected,
.vue-flow__node--ellipse.vue-flow__node--selected,
.vue-flow__node--triangle.vue-flow__node--selected {
  border-color: transparent !important;
  box-shadow: none !important;
}
.vue-flow__node--diamond.vue-flow__node--selected:hover,
.vue-flow__node--ellipse.vue-flow__node--selected:hover,
.vue-flow__node--triangle.vue-flow__node--selected:hover {
  border-color: transparent !important;
  box-shadow: none !important;
}
/* SVG 形狀外框之選取/hover 過場(stroke 加粗與光暈漸變, 與矩形 box-shadow 0.3s 一致) */
.vue-flow__node ::v-deep .vue-flow__shape-svg polygon,
.vue-flow__node ::v-deep .vue-flow__shape-svg ellipse {
  transition: stroke-width 0.2s ease, filter 0.3s ease;
}
/* SVG shape hover */
/* polygon/ellipse live inside the NodeFace child component, so ::v-deep is
   required — a plain scoped selector would pin this component's data-v
   attribute onto the child's inner elements and never match. */
.vue-flow__node--diamond:hover ::v-deep .vue-flow__shape-svg polygon,
.vue-flow__node--triangle:hover ::v-deep .vue-flow__shape-svg polygon,
.vue-flow__node--ellipse:hover ::v-deep .vue-flow__shape-svg ellipse {
  filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.15));
}
/* SVG shape selected: 外框 stroke 加粗 1px + 淡光暈 rgba(0,0,0,0.1)(與矩形同一語義) */
.vue-flow__node--diamond.vue-flow__node--selected ::v-deep .vue-flow__shape-svg polygon,
.vue-flow__node--triangle.vue-flow__node--selected ::v-deep .vue-flow__shape-svg polygon,
.vue-flow__node--ellipse.vue-flow__node--selected ::v-deep .vue-flow__shape-svg ellipse {
  stroke-width: calc(var(--vf-node-ew, 1px) + 1px);
  filter: drop-shadow(0 0 6px rgba(0, 0, 0, 0.1));
}
/* Fade transition for settings icon and resize handles */
</style>
