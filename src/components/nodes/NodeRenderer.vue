<template>
  <div class="vue-flow__nodes">
    <!-- key 加前綴: Vue 2 比對 key 之表為一般物件, 'constructor' 等 id 直接作 key 會與內建屬性相撞(§16.1) -->
    <NodeWrapper
      v-for="node in visibleNodes"
      ref="wrappers"
      :key="'n-' + node.id"
      :node="node"
      :def-node="defNode"
      :selected="isSelected(node.id)"
      :dragging="isDragging(node.id)"
      :popup-slot-fn="popupSlotFn"
      :node-slot-fns="nodeSlotFns"
      :info-enabled="infoEnabled"
      :draggable="isDraggable(node)"
      :connectable="isConnectable(node)"
      :resizable="isResizable(node)"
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
      :snap-grid-size="snapGridSize"
      :settings-enabled="settingsEnabled"
      :settings-trigger="settingsTrigger"
      :settings-excludes="settingsExcludes"
      :form-texts="formTexts"
      :subflow="subflowInfo ? (subflowInfo.get(node.id) || null) : null"
      :corner-ui="cornerUi"
      @subflow-toggle="$emit('subflow-toggle', $event)"
      @drag-prepare="$emit('drag-prepare', $event)"
      @drag-start="$emit('drag-start', $event)"
      @node-click="$emit('node-click', $event)"
      @node-double-click="$emit('node-double-click', $event)"
      @node-context-menu="$emit('node-context-menu', $event)"
      @node-settings-click="$emit('node-settings-click', $event)"
      @node-settings-update="$emit('node-settings-update', $event)"
      @node-delete-request="$emit('node-delete-request', $event)"
      @node-mouseenter="$emit('node-mouseenter', $event)"
      @node-mouseleave="$emit('node-mouseleave', $event)"
      @connect-start="$emit('connect-start', $event)"
      @dimensions="$emit('dimensions', $event)"
      @node-resize="$emit('node-resize', $event)"
      @node-resize-end="$emit('node-resize-end', $event)"
      @resize-start="$emit('resize-start', $event)"
      @node-resize-cancel="$emit('node-resize-cancel', $event)"
      @node-activate="$emit('node-activate', $event)"
      @frame-controls="$emit('frame-controls', $event)"
    />
  </div>
</template>

<script>
import NodeWrapper from './NodeWrapper.vue'
import { includesId, sameId } from '../../js/elementId.mjs'
import { flagOf } from '../../js/dataFields.mjs'

export default {
    name: 'NodeRenderer',
    components: { NodeWrapper },
    props: {
        nodes: { type: Array, default: () => [] },
        //節點預設(opt.defNode* 解析結果): 低頻配置以 props 下傳(高頻手勢狀態才走 getter inject)
        defNode: { type: Object, default: () => ({}) },
        selectedNodeIds: { type: Array, default: () => [] },
        //拖曳中節點之集合(無原型之表, 屬性名為 nodeId 之比對鍵, §16), 由WFlowVue於真正接受拖曳後下傳其dragNodeStartPositions;
        //未接受(locked/nodesDraggable=false)或未拖曳時為null
        draggingNodeMap: { type: Object, default: null },
        //宿主自訂popup內容之scoped slot函式, 原樣下傳NodeWrapper(取代條件式slot轉發, 見SlotOutlet之why)
        popupSlotFn: { type: Function, default: null },
        //宿主自訂之節點內容與外圍區 scoped slot 函式組, 原樣下傳 NodeWrapper(見 NodeWrapper.nodeSlotFns)
        nodeSlotFns: { type: Object, default: null },
        //資訊 popup 開關(opt.nodesInfoPopupEnabled)
        infoEnabled: { type: Boolean, default: true },
        nodesDraggable: { type: Boolean, default: true },
        nodesConnectable: { type: Boolean, default: true },
        nodesResizable: { type: Boolean, default: true },
        locked: { type: Boolean, default: false },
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
        settingsTrigger: { type: String, default: 'dblclick' },
        settingsExcludes: { type: Array, default: () => [] },
        //設定表單之顯示文字(內部傳遞, 見 NodeWrapper.formTexts)
        formTexts: { type: Object, default: () => ({}) },
        //子流程(§14): 節點 id → { count, frame, host } 之 IdMap(以 id 之比對鍵為鍵, §16; 無子流程時為 null, 各節點收 null)
        subflowInfo: { type: Map, default: null },
        //節點四角按鈕之設定與子流程之顯示文字(內部傳遞, 見 NodeWrapper.cornerUi), 原樣下傳
        cornerUi: { type: Object, default: null },
    },
    computed: {
        visibleNodes() {
            return this.nodes.filter(n => !n.hidden)
        },
    },
    methods: {
        isSelected(id) {
            return includesId(this.selectedNodeIds, id)
        },
        //以自有鍵判定, 不看值之truthiness(起點座標可能為{x:0,y:0}), 亦不誤取原型上之同名屬性
        isDragging(id) {
            return !!this.draggingNodeMap && Object.prototype.hasOwnProperty.call(this.draggingNodeMap, id)
        },
        isDraggable(node) {
            return flagOf(node.draggable, this.nodesDraggable)
        },
        //能力旗標: 全域 false 一律擋(契約 §7 任一為 false 即不可連); 節點層只能於全域允許時再收緊
        isConnectable(node) {
            return this.nodesConnectable && node.connectable !== false
        },
        isResizable(node) {
            return flagOf(node.resizable, this.nodesResizable)
        },
        openNodeInfoPopup(nodeId) {
            let wrappers = this.$refs.wrappers || []
            let w = wrappers.find(c => c.node && sameId(c.node.id, nodeId))
            if (!w) return false
            //回傳 wrapper 之裁決(複選/手勢中拒開回 false), 不得一律回 true
            return w.openInfoPopup() !== false
        },
    },
}
</script>

<style scoped>
.vue-flow__nodes {
  position: absolute;
  top: 0;
  left: 0;
  width: 0;
  height: 0;
}
</style>
