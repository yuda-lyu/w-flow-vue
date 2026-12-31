/**
 * 展開多個框時各層裁切之元素數與等價性(spec/流程_互動契約.md §17.6 第 3 項; 規則帳本 R14.6)。
 *
 * 規格:
 * S1 彼此不重疊之框, 每層之裁切元素(<clipPath> 與保留矩形)數為常數, 不隨框數增加; 掛載後之 DOM 亦同。
 * S2 裁切之結果與定義相同: 第 k 層之點被裁去, 若且唯若它在某圖層 ≤ k 之框之洞內, 且沒有圖層在 (該框, k] 之框之圓角矩形蓋住它。
 *    以隨機之框(含大量重疊)逐點與該定義比對。
 * S3 同一組之洞兩兩不重疊(evenodd 之重疊處會互相抵消)。
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import { frameClipLayers, frameControlHoles, SUBFLOW_LAYOUT } from '../src/js/subflowScene.mjs'

//固定種子之亂數(mulberry32)
const rng = (a) => () => {
    a |= 0
    a = a + 0x6D2B79F5 | 0
    let t = Math.imul(a ^ a >>> 15, 1 | a)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
}
const CTL = { expand: 'top-left', shift: 0, gear: 'top-right' }
const inRound = (r, p) => {
    if (p.x < r.x || p.x > r.x + r.w || p.y < r.y || p.y > r.y + r.h) return false
    const cx = Math.min(Math.max(p.x, r.x + r.r), r.x + r.w - r.r)
    const cy = Math.min(Math.max(p.y, r.y + r.r), r.y + r.h - r.r)
    return (p.x - cx) ** 2 + (p.y - cy) ** 2 <= r.r * r.r
}
const inHole = (h, p) => {
    if (h.kind !== 'head') return (p.x - h.cx) ** 2 + (p.y - h.cy) ** 2 <= h.r * h.r
    //框頭: 只有頂角為圓角
    if (p.y > h.y + h.r) return p.x >= h.x && p.x <= h.x + h.w && p.y <= h.y + h.h
    return inRound({ x: h.x, y: h.y, w: h.w, h: h.h + 2 * h.r, r: h.r }, p)
}
const visibleAt = (groups, p) => (groups || []).every(g => g.holes.filter(h => inHole(h, p)).length % 2 === 0 || g.keep.some(r => inRound(r, p)))
const boxOf = (h) => (h.kind === 'head' ? [h.x, h.y, h.w, h.h] : [h.cx - h.r, h.cy - h.r, 2 * h.r, 2 * h.r])
const overlap = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]
const elems = (L) => L.map(gs => (gs || []).reduce((s, g) => s + 1 + g.keep.length, 0))

describe('S1 元素數', () => {
    const grid = (n) => new Map(Array.from({ length: n }, (_, i) => ['F' + i, { layer: i + 1, x: (i % 10) * 400, y: Math.floor(i / 10) * 300, width: 300, height: 200, headHeight: 30 }]))
    test('彼此不重疊之 10、50、100 框: 每層之元素數相同且為常數', () => {
        const max = [10, 50, 100].map(n => Math.max(...elems(frameClipLayers(grid(n), () => CTL, n))))
        expect(max[0]).toBeLessThanOrEqual(2) //框頭一組、圓鈕一組(兩者相鄰而重疊)
        expect(max[1]).toBe(max[0])
        expect(max[2]).toBe(max[0])
    })
    test('各層含圖層不大於該層之全部框之洞, 不含較高者', () => {
        const L = frameClipLayers(grid(6), () => CTL, 6)
        for (let k = 1; k <= 6; k++) {
            expect([...new Set(L[k].flatMap(g => g.holes.map(h => h.frameId)))].sort()).toEqual(Array.from({ length: k }, (_, i) => 'F' + i))
            expect(L[k].reduce((s, g) => s + g.holes.length, 0)).toBe(3 * k)
        }
    })
    test('掛載 12 個展開之框: 每個連線容器內之 <clipPath> 不多於 2 個', async () => {
        const nodes = []
        for (let i = 0; i < 12; i++) {
            nodes.push({ id: 'p' + i, name: 'P' + i, position: { x: (i % 4) * 600, y: Math.floor(i / 4) * 500 }, width: 100, height: 40 })
            nodes.push({ id: 'k' + i, name: 'K' + i, position: { x: 0, y: 0 }, width: 100, height: 40, parent: 'p' + i })
        }
        const w = mount(WFlowVue, { propsData: { opt: { nodes, conns: [], fitViewOnInit: false } }, attachTo: document.body })
        await w.vm.$nextTick()
        w.vm.expandAllSubflows()
        for (let i = 0; i < 4; i++) await w.vm.$nextTick()
        const per = [...w.element.querySelectorAll('svg.vue-flow__edges')].map(s => s.querySelectorAll('clipPath').length)
        expect(per.length).toBe(13)
        expect(per[0]).toBe(0)
        expect(Math.max(...per)).toBeLessThanOrEqual(2)
        expect(per[12]).toBeGreaterThan(0)
        w.destroy()
    })
})

describe('S2、S3 與定義逐點比對', () => {
    test.each([1, 2, 3, 4, 5, 6])('隨機之框(種子 %s)', (seed) => {
        const r = rng(seed)
        const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right', null]
        const n = 8
        const frames = new Map()
        const ctl = {}
        for (let i = 0; i < n; i++) {
            const f = { layer: i + 1, x: Math.round(r() * 300), y: Math.round(r() * 200), width: 60 + Math.round(r() * 200), height: 60 + Math.round(r() * 120), headHeight: 20 + Math.round(r() * 20) }
            frames.set('F' + i, f)
            ctl['F' + i] = { expand: corners[Math.floor(r() * 5)], shift: r() < 0.5 ? 0 : 26, gear: corners[Math.floor(r() * 5)] }
        }
        const L = frameClipLayers(frames, id => ctl[id], n)
        const rects = [...frames.values()].map(f => ({ layer: f.layer, x: f.x, y: f.y, w: f.width, h: f.height, r: SUBFLOW_LAYOUT.frameRadius }))
        const holes = [...frames].map(([id, f]) => ({ layer: f.layer, hs: frameControlHoles(f, ctl[id]) }))
        const bad = []
        let hidden = 0
        for (let t = 0; t < 1500; t++) {
            const p = { x: r() * 600 - 20, y: r() * 420 - 20 }
            const k = 1 + Math.floor(r() * n)
            const cut = holes.some(h => h.layer <= k && h.hs.some(x => inHole(x, p)) && !rects.some(q => q.layer > h.layer && q.layer <= k && inRound(q, p)))
            if (cut) hidden++
            if (visibleAt(L[k], p) !== !cut) bad.push({ k, p })
        }
        expect(bad).toEqual([])
        expect(hidden).toBeGreaterThan(50) //前提: 取樣確有落在洞內者
        for (const gs of L) {
            for (const g of (gs || [])) {
                for (let i = 0; i < g.holes.length; i++) {
                    for (let j = i + 1; j < g.holes.length; j++) expect(overlap(boxOf(g.holes[i]), boxOf(g.holes[j]))).toBe(false)
                }
            }
        }
    })
})
