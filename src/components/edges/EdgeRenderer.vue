<template>
  <svg class="vue-flow__edges" :style="layerStyle">
    <EdgeMarkerDefs :conns="conns" :def-conn="defConn" :marker-scope="markerScope" />
    <!-- 框頭與四角鈕在同層連線之上(§17.6 第 3 項): 第 k ≥ 1 層挖去圖層 ≤ k 之框之框頭與圓鈕(連線不畫、不可命中);
         一組一個 clipPath(evenodd 之大矩形挖洞 + 保留之框之圓角矩形, 子元素取聯集), 以 clip-path 串接取交集; 無洞(含無階層)時不渲染任何元素 -->
    <clipPath
      v-for="(g, i) in clipList"
      :key="'clip-' + i"
      :id="clipId(i)"
      clipPathUnits="userSpaceOnUse"
      :clip-path="i < clipList.length - 1 ? 'url(#' + clipId(i + 1) + ')' : null"
    >
      <path clip-rule="evenodd" :d="g.d" />
      <rect v-for="(r, j) in g.keep" :key="'keep-' + j" :x="r.x" :y="r.y" :width="r.w" :height="r.h" :rx="r.r" :ry="r.r" />
    </clipPath>
    <!-- key 加前綴: Vue 2 比對 key 之表為一般物件, 'constructor' 等 id 直接作 key 會與內建屬性相撞(§16.1) -->
    <EdgeWrapper
      v-for="conn in visibleConns"
      ref="wrappers"
      :key="'c-' + conn.id"
      :conn="conn"
      :host="connHosts ? (connHosts.get(conn.id) || null) : null"
      :def-node="defNode"
      :def-conn="defConn"
      :source-node="nodeMap[conn.from]"
      :target-node="nodeMap[conn.to]"
      :selected="isSelected(conn.id)"
      :popup-slot-fn="popupSlotFn"
      :info-enabled="infoEnabled"
      :node-internals="nodeInternals"
      :route="routes ? (routes.get(conn.id) || null) : null"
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
      :settings-enabled="settingsEnabled"
      :settings-trigger="settingsTrigger"
      :settings-excludes="settingsExcludes"
      :form-texts="formTexts"
      :marker-scope="markerScope"
      @conn-click="$emit('conn-click', $event)"
      @conn-double-click="$emit('conn-double-click', $event)"
      @conn-context-menu="$emit('conn-context-menu', $event)"
      @conn-mouseenter="$emit('conn-mouseenter', $event)"
      @conn-mouseleave="$emit('conn-mouseleave', $event)"
      @conn-settings-click="$emit('conn-settings-click', $event)"
      @conn-settings-update="$emit('conn-settings-update', $event)"
      @conn-delete-request="$emit('conn-delete-request', $event)"
      @conn-activate="$emit('conn-activate', $event)"
      @conn-waypoint-start="$emit('conn-waypoint-start', $event)"
      @conn-waypoint-end="$emit('conn-waypoint-end', $event)"
    />
  </svg>
</template>

<script>
import EdgeWrapper from './EdgeWrapper.vue'
import EdgeMarkerDefs from './EdgeMarkerDefs.vue'
import { subflowLayerZ } from '../../js/subflowScene.mjs'
import { IdSet, includesId, sameId, idTable } from '../../js/elementId.mjs'

export default {
    name: 'EdgeRenderer', // lock support
    components: { EdgeWrapper, EdgeMarkerDefs },
    props: {
        conns: { type: Array, default: () => [] },
        nodes: { type: Array, default: () => [] },
        //節點/連線預設(opt.def* 解析結果): 低頻配置以 props 下傳
        defNode: { type: Object, default: () => ({}) },
        defConn: { type: Object, default: () => ({}) },
        //量測尺寸表(WFlowVue 為 IdMap, 以 id 之比對鍵為鍵, §16; 見 EdgeWrapper)
        nodeInternals: { type: [Map, Object], default: () => new Map() },
        selectedConnIds: { type: Array, default: () => [] },
        //宿主自訂popup內容之scoped slot函式, 原樣下傳EdgeWrapper(取代條件式slot轉發, 見SlotOutlet之why)
        popupSlotFn: { type: Function, default: null },
        //資訊 popup 開關(opt.connsInfoPopupEnabled)
        infoEnabled: { type: Boolean, default: true },
        locked: { type: Boolean, default: false },
        //避障路徑(sceneRouting.routeScene 之 routes, 以連線 id 之比對鍵為鍵; 無階層時為 null, §17.8)
        routes: { type: Map, default: null },
        settingsPopupBackgroundColor: { type: String, default: '#fff' },
        settingsPopupTextColor: { type: String, default: '#333' },
        settingsPopupTextFontSize: { type: String, default: '12px' },
        settingsPopupMaxHeight: { type: String, default: '400px' },
        inforPopupBackgroundColor: { type: String, default: '#fff' },
        inforPopupTitleTextColor: { type: String, default: '#333' },
        inforPopupTitleTextFontSize: { type: String, default: '12px' },
        inforPopupDescriptionTextColor: { type: String, default: '#888' },
        inforPopupDescriptionTextFontSize: { type: String, default: '10px' },
        settingsEnabled: { type: Boolean, default: true },
        settingsTrigger: { type: String, default: 'dblclick' },
        settingsExcludes: { type: Array, default: () => [] },
        //設定表單之顯示文字(內部傳遞, 見 EdgeWrapper.formTexts)
        formTexts: { type: Object, default: () => ({}) },
        //子流程之圖層(§14.7): 0 為最上層(不設 z-index, 與無子流程時同一疊序); k ≥ 1 為第 k 個展開之框內之連線
        layer: { type: Number, default: 0 },
        //場景副本之連線 id → 宿主原物件(Map; 只在子流程內之圖層有值), 交給 EdgeWrapper 換回事件之 payload
        connHosts: { type: Map, default: null },
        //本層之裁切(subflowScene.frameClipLayers 之第 k 項: [{ d, keep }…]; 第 0 層與無洞時為 null, §17.6 第 3 項)
        clipGroups: { type: Array, default: null },
    },
    computed: {
        clipList() {
            return this.clipGroups || []
        },
        //箭頭 marker 之 id 範圍: 與 clipId 同以實例之 uid 區分。url(#id) 取整頁第一個同名者, 不區分時第一個圖台隱藏(display: none), 其他圖台之箭頭即隨之消失
        markerScope() {
            return this._uid
        },
        //根元素固定為 svg(各圖層同一結構), 只以 z-index 疊於其框之上、框內節點之下; 有裁切時另以 clip-path 指向首個 clipPath
        layerStyle() {
            const z = subflowLayerZ(this.layer, 'edge')
            if (z === null) return null
            return this.clipList.length ? { zIndex: z, clipPath: 'url(#' + this.clipId(0) + ')' } : { zIndex: z }
        },
        visibleConns() {
            //id 以比對鍵比對(§16): 連線 from 為 1 者接到節點 '1'
            const visibleNodeIds = new IdSet(this.nodes.filter(n => !n.hidden).map(n => n.id))
            const list = this.conns.filter(
                e => !e.hidden && visibleNodeIds.has(e.from) && visibleNodeIds.has(e.to)
            )
            //選取之連線移至最後渲染(SVG疊序=文件順序即置頂): 該線與其轉折點不被其他線遮擋, 便於檢視與編修
            const sel = this.selectedConnIds || []
            if (!sel.length) return list
            return [...list.filter(c => !includesId(sel, c.id)), ...list.filter(c => includesId(sel, c.id))]
        },
        //無原型之表(屬性名即比對鍵): 'constructor' 等 id 不與內建屬性相撞; 模板以 nodeMap[conn.from] 取, 數值自動換成字串
        nodeMap() {
            const map = idTable()
            this.nodes.forEach(n => {
                map[n.id] = n
            })
            return map
        },
    },
    methods: {
        //clipPath 之 id: 以元件實例之 uid 區分(同頁多個圖台、多個圖層不相撞)
        clipId(i) {
            return 'vf-clip-' + this._uid + '-' + i
        },
        //(效能重構)錨點座標/方位解析下沉至EdgeWrapper自算(含拖曳ghost):
        //  本層render不再讀取各節點position, 拖曳節點時EdgeRenderer不重渲染, 僅相連邊之EdgeWrapper更新
        isSelected(id) {
            return includesId(this.selectedConnIds, id)
        },
        openConnInfoPopup(connId) {
            let wrappers = this.$refs.wrappers || []
            let w = wrappers.find(c => c.conn && sameId(c.conn.id, connId))
            //代理連線無資訊 popup(§15.5)
            if (!w || w.isProxy) return false
            return w.openInfoPopup() !== false
        },
    },
}
</script>

<style scoped>
.vue-flow__edges {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}
</style>
