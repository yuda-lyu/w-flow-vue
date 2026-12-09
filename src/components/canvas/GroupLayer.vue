<template>
  <!-- 群組(opt.groups, 契約 §15): 一層一組. part='body' 畫外框與收合框(於該層連線之下), part='controls' 畫頁籤(於該層節點之後).
       外框與收合框不收事件以外之語義: 外框 pointer-events none; 收合框屬畫布(hitTest .vue-flow__group-box → canvas).
       頁籤為 affordance(hitTest group-tab): 不 .stop(R3.1, window 之 WPopup 互斥照常), 畫布層據分類不平移、不發 pane-click -->
  <svg
    class="vue-flow__groups"
    :class="'vue-flow__groups--' + part"
    :style="layerStyle"
  >
    <template v-if="part === 'body'">
      <rect
        v-for="o in outlines"
        :key="'o-' + o.key"
        class="vue-flow__group-outline"
        :data-group-id="String(o.id)"
        :x="o.rect.x"
        :y="o.rect.y"
        :width="o.rect.w"
        :height="o.rect.h"
        :rx="radius"
        :fill="groupStyle.backgroundColor"
        :stroke="groupStyle.lineColor"
        :stroke-width="groupStyle.lineWidth"
        :stroke-dasharray="groupStyle.lineDasharray"
        :stroke-linecap="groupStyle.lineCap"
      />
      <g
        v-for="b in boxes"
        :key="'b-' + b.key"
        class="vue-flow__group-box"
        :data-group-id="String(b.id)"
      >
        <rect
          :x="b.rect.x"
          :y="b.rect.y"
          :width="b.rect.w"
          :height="b.rect.h"
          :rx="boxRadius"
          :fill="groupStyle.boxBackgroundColor"
          :stroke="groupStyle.lineColor"
          :stroke-width="groupStyle.lineWidth"
        />
        <template v-for="(s, i) in swatchesOf(b)">
          <polygon
            v-if="s.kind === 'polygon'"
            :key="'s-' + i"
            :points="s.points"
            :fill="s.face"
            :stroke="s.edge"
            :stroke-dasharray="s.dash"
          />
          <ellipse
            v-else-if="s.kind === 'ellipse'"
            :key="'s-' + i"
            :cx="s.cx"
            :cy="s.cy"
            rx="5.5"
            ry="4.5"
            :fill="s.face"
            :stroke="s.edge"
            :stroke-dasharray="s.dash"
          />
          <rect
            v-else
            :key="'s-' + i"
            :x="s.x"
            :y="s.y"
            width="11"
            height="9"
            :rx="s.rx"
            :fill="s.face"
            :stroke="s.edge"
            :stroke-dasharray="s.dash"
          />
        </template>
        <text
          v-if="countFits(b)"
          class="vue-flow__group-box-count"
          :x="countX(b)"
          :y="b.rect.y + b.rect.h / 2 + 4"
          font-size="12"
          :fill="groupStyle.boxTextColor"
        >{{ countOf(b) }}</text>
      </g>
    </template>
    <template v-else>
      <g
        v-for="t in tabs"
        :key="'t-' + t.key"
        class="vue-flow__group-tab"
        :class="{ 'vue-flow__group-tab--collapsed': t.collapsed }"
        :data-group-id="String(t.id)"
        role="button"
        :aria-label="tipOf(t)"
        @click="onTabClick(t, $event)"
      >
        <title>{{ tipOf(t) }}</title>
        <path
          class="vue-flow__group-tab-bg"
          :d="tabPath(t.rect)"
          :fill="groupStyle.titleBackgroundColor"
          :stroke="groupStyle.titleBorderColor"
          stroke-width="1.1"
        />
        <path
          :d="iconPath(t)"
          :stroke="groupStyle.titleColor"
          stroke-width="1.6"
          stroke-linecap="round"
          fill="none"
        />
        <!-- 名稱照原文: 依原文之換行分行(每行一個 tspan, 各給絕對 y) -->
        <text
          :font-size="groupStyle.titleFontSize"
          font-weight="600"
          :fill="groupStyle.titleColor"
        >
          <tspan
            v-for="(ln, i) in linesOf(t)"
            :key="i"
            :x="t.rect.x + iconWidth"
            :y="lineY(t, i)"
          >{{ ln }}</tspan>
        </text>
      </g>
    </template>
  </svg>
</template>

<script>
import { nodeShape, nodeBorderRadii } from '../../js/nodeStyle.mjs'
import { subflowLayerZ } from '../../js/subflowScene.mjs'
import { GROUP_LAYOUT, estimateTextWidth, groupTitleLines, groupTabMetrics } from '../../js/groupModel.mjs'
import { idKey } from '../../js/elementId.mjs'

const TRANSPARENT = /^(transparent|none|rgba\([^)]*,\s*0\))$/i
//群組之 key: 有效群組之 id 以比對鍵唯一(§16; 1 與 '1' 並存者皆略過, §15.2 ①), 故以比對鍵為 Vue key
const keyOf = (id) => idKey(id)

export default {
    name: 'GroupLayer',
    props: {
        part: { type: String, default: 'body' },
        //圖層(0 為最上層, 不設 z-index; 契約 §15.9)
        layer: { type: Number, default: 0 },
        //本層之外框與收合框(groupModel.buildGroupLayout 之結果, 已依層篩選)
        outlineList: { type: Array, default: () => [] },
        boxList: { type: Array, default: () => [] },
        //繪製樣式(色、線; 不影響版面)
        groupStyle: { type: Object, default: () => ({}) },
        defNode: { type: Object, default: () => ({}) },
        //顯示文字(opt.groupsExpandBtnTooltip / groupsCollapseBtnTooltip / groupsCountText; {name} / {n} 佔位)
        expandBtnTooltipText: { type: String, default: 'Expand {name}' },
        collapseBtnTooltipText: { type: String, default: 'Collapse {name}' },
        countText: { type: String, default: '{n} nodes' },
    },
    computed: {
        layerStyle() {
            const z = subflowLayerZ(this.layer, this.part === 'body' ? 'group' : 'node')
            return z === null ? null : { zIndex: z }
        },
        radius() {
            return GROUP_LAYOUT.outlineRadius
        },
        boxRadius() {
            return GROUP_LAYOUT.boxRadius
        },
        iconWidth() {
            return GROUP_LAYOUT.tabIconWidth
        },
        outlines() {
            return this.outlineList.map(o => ({ ...o, key: keyOf(o.id) }))
        },
        boxes() {
            return this.boxList.map(b => ({ ...b, key: keyOf(b.id) }))
        },
        tabs() {
            const r = []
            for (const o of this.outlineList) r.push({ id: o.id, key: 'o' + keyOf(o.id), name: o.name, collapsed: false, rect: o.tab })
            for (const b of this.boxList) r.push({ id: b.id, key: 'b' + keyOf(b.id), name: b.name, collapsed: true, rect: b.tab })
            return r
        },
    },
    methods: {
        onTabClick(t, event) {
            this.$emit('toggle', { id: t.id, collapsed: t.collapsed, event })
        },
        linesOf(t) {
            return groupTitleLines(t.name)
        },
        //各行之基線: 全部行於頁籤內垂直置中
        lineY(t, i) {
            const fs = this.groupStyle.titleFontSize
            const lh = groupTabMetrics(fs).lineHeight
            const n = this.linesOf(t).length
            const top = t.rect.y + (t.rect.h - n * lh) / 2
            return top + lh / 2 + fs * 0.36 + i * lh
        },
        countOf(b) {
            return String(this.countText).split('{n}').join(String(b.count))
        },
        //框寬不足以容納節點數文字(左右各留 12px)時不顯示該文字(§15.4), 不溢出框外
        countFits(b) {
            return estimateTextWidth(this.countOf(b), 12) + 24 <= b.rect.w
        },
        tipOf(t) {
            return String(t.collapsed ? this.expandBtnTooltipText : this.collapseBtnTooltipText).split('{name}').join(t.name)
        },
        //縮影個數: 最多 6 個, 且框內(左右各留 12px)放得下縮影與節點數文字; 放不下時減少縮影
        swatchCount(b) {
            const room = b.rect.w - 24 - estimateTextWidth(this.countOf(b), 12) - 6
            const fit = Math.max(0, Math.floor((room + 4) / 15))
            return Math.min(b.members.length, GROUP_LAYOUT.maxSwatches, fit)
        },
        contentWidth(b) {
            const n = this.swatchCount(b)
            return (n > 0 ? n * 15 - 4 + 6 : 0) + estimateTextWidth(this.countOf(b), 12)
        },
        contentX(b) {
            return b.rect.x + Math.max(12, (b.rect.w - this.contentWidth(b)) / 2)
        },
        countX(b) {
            const n = this.swatchCount(b)
            return this.contentX(b) + (n > 0 ? n * 15 - 4 + 6 : 0)
        },
        //成員節點之縮影: 依形狀、底色與框線色
        swatchesOf(b) {
            const d = this.defNode || {}
            const x0 = this.contentX(b)
            const y0 = b.rect.y + b.rect.h / 2 - 4.5
            return b.members.slice(0, this.swatchCount(b)).map((n, i) => {
                const face0 = String(n.faceColor || d.faceColor || '#ffffff').trim()
                const edge0 = String(n.edgeColor || d.edgeColor || '#555555').trim()
                const face = TRANSPARENT.test(face0) ? '#ffffff' : face0
                const clear = TRANSPARENT.test(edge0)
                const edge = clear ? '#aaaaaa' : edge0
                const dash = clear ? '2 1.5' : null
                const x = x0 + i * 15
                const shape = nodeShape(n, d)
                if (shape === 'diamond') return { kind: 'polygon', points: `${x + 5.5},${y0 - 1} ${x + 11},${y0 + 4.5} ${x + 5.5},${y0 + 10} ${x},${y0 + 4.5}`, face, edge, dash }
                if (shape === 'ellipse') return { kind: 'ellipse', cx: x + 5.5, cy: y0 + 4.5, face, edge, dash }
                if (shape === 'triangle-up') return { kind: 'polygon', points: `${x + 5.5},${y0} ${x + 11},${y0 + 9} ${x},${y0 + 9}`, face, edge, dash }
                if (shape === 'triangle-down') return { kind: 'polygon', points: `${x},${y0} ${x + 11},${y0} ${x + 5.5},${y0 + 9}`, face, edge, dash }
                if (shape === 'triangle-right') return { kind: 'polygon', points: `${x},${y0} ${x + 11},${y0 + 4.5} ${x},${y0 + 9}`, face, edge, dash }
                if (shape === 'triangle-left') return { kind: 'polygon', points: `${x + 11},${y0} ${x},${y0 + 4.5} ${x + 11},${y0 + 9}`, face, edge, dash }
                const radii = nodeBorderRadii(n, d)
                const rx = (radii && radii.some(v => v > 0)) ? 3 : 0
                return { kind: 'rect', x, y: y0, rx, face, edge, dash }
            })
        },
        //頁籤外形: 上方圓角, 貼外框之下緣不畫線
        tabPath(c) {
            const r = 6
            return `M${c.x},${c.y + c.h} V${c.y + r} Q${c.x},${c.y} ${c.x + r},${c.y} H${c.x + c.w - r} Q${c.x + c.w},${c.y} ${c.x + c.w},${c.y + r} V${c.y + c.h}`
        },
        //展開中為「－」(點擊收合), 收合中為「＋」(點擊展開)
        iconPath(t) {
            const c = t.rect
            const cy = c.y + Math.min(c.h, groupTabMetrics(this.groupStyle.titleFontSize).singleHeight) / 2
            const minus = `M${c.x + 9},${cy} h8`
            return t.collapsed ? `${minus} M${c.x + 13},${cy - 4} v8` : minus
        },
    },
}
</script>

<style scoped>
.vue-flow__groups {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
  font-family: 'Microsoft JhengHei', '微軟正黑體', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
}
.vue-flow__group-tab {
  cursor: pointer;
  pointer-events: all;
}
.vue-flow__group-box {
  pointer-events: all;
}
.vue-flow__group-tab text {
  user-select: none;
}
.vue-flow__group-tab-bg {
  transition: filter 0.15s ease;
}
@media (hover: hover) {
  .vue-flow__group-tab:hover .vue-flow__group-tab-bg {
    filter: brightness(0.94);
  }
}
</style>
