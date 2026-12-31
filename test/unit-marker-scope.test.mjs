/**
 * 箭頭 marker 之 id(spec/流程_互動契約.md §4.3; 規則帳本 R5.5)。
 *
 * 規格:
 * M1 同頁多個圖台、同一圖台之各圖層, 其 marker 之 id 互不相同: url(#id) 取整頁中第一個同 id 之元素, 該元素所在之圖台隱藏(display: none)時其他圖台之箭頭即隨之消失。
 * M2 同一圖層內同規格仍共用一個 marker; 每條連線所引用之 id 於同一個 svg 內恰有一個定義。
 * M3 id 由規格單射: 規格之任一欄不同(含顏色中之任何字元)即不同 id; id 只含可直接寫入 url(#…) 之字元。
 * M4 未給範圍(單獨使用該兩元件)時定義與引用仍為同一 id。
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import EdgeMarkerDefs from '../src/components/edges/EdgeMarkerDefs.vue'
import { resolveMarker, markerId, markerDef, markerUrl } from '../src/js/edgeMarker.mjs'

const mkOpt = () => ({
    nodes: [
        { id: '1', name: 'N1', position: { x: 0, y: 0 } },
        { id: '2', name: 'N2', position: { x: 300, y: 0 } },
        { id: 'k1', name: 'K1', position: { x: 0, y: 0 }, parent: '2' },
        { id: 'k2', name: 'K2', position: { x: 200, y: 0 }, parent: '2' },
    ],
    conns: [
        { id: 'e1', from: '1', to: '2', markerTo: 'arrowclosed' },
        { id: 'e2', from: '2', to: '1', markerTo: 'arrowclosed', markerFrom: 'arrow' },
        { id: 'e3', from: 'k1', to: 'k2', markerTo: 'arrowclosed' },
    ],
    fitViewOnInit: false,
})
const mountFlow = () => mount(WFlowVue, { propsData: { opt: mkOpt() }, attachTo: document.body })
const svgsOf = (w) => [...w.element.querySelectorAll('svg.vue-flow__edges')]
const defsOf = (svg) => [...svg.querySelectorAll('marker')].map(m => m.id)
const refsOf = (svg) => [...svg.querySelectorAll('[marker-start], [marker-end]')]
    .flatMap(p => [p.getAttribute('marker-start'), p.getAttribute('marker-end')])
    .filter(u => u && u !== 'none')
    .map(u => /^url\(#(.+)\)$/.exec(u)[1])

describe('M1、M2 同頁兩個圖台, 各有兩個圖層', () => {
    test('全部 marker 之 id 互不相同; 引用皆指向自己之 svg 內之唯一定義', async () => {
        const ws = [mountFlow(), mountFlow()]
        for (const w of ws) {
            await w.vm.$nextTick()
            w.vm.expandSubflow('2')
            await w.vm.$nextTick()
            await w.vm.$nextTick()
        }
        const svgs = ws.flatMap(svgsOf)
        expect(svgs.length).toBe(4)
        const all = svgs.flatMap(defsOf)
        expect(new Set(all).size).toBe(all.length)
        //同規格共用: 第 0 層有 arrowclosed 與 arrow 各一, 第 1 層只有 arrowclosed
        expect(svgs.map(s => defsOf(s).length)).toEqual([2, 1, 2, 1])
        for (const s of svgs) {
            const refs = refsOf(s)
            expect(refs.length).toBeGreaterThan(0)
            for (const r of refs) expect(defsOf(s).filter(id => id === r).length).toBe(1)
        }
        //一個圖台移除後, 另一個之引用仍有定義
        ws[0].destroy()
        for (const s of svgsOf(ws[1])) {
            for (const r of refsOf(s)) expect(document.getElementById(r)).toBeTruthy()
        }
        ws[1].destroy()
    })
})

describe('M3 單射', () => {
    const spec = (o) => ({ type: 'arrowclosed', size: 10, fill: '#b1b1b1', stroke: '#b1b1b1', strokeWidth: 1, ...o })
    test('規格不同即不同 id(含相鄰字元與其字碼之寫法相同者)', () => {
        const fills = ['#ab', String.fromCharCode(0x23ab), '_23_ab', '_23ab', '#a b', '#a' + String.fromCharCode(0x20b), 'a-b', 'a_b', 'a', '-a', 'rgb(1,2,3)', 'rgb(1,23)', 'rgb(12,3)', '']
        const ids = fills.flatMap(f => [markerId(spec({ fill: f })), markerId(spec({ stroke: f }))])
        expect(new Set(ids).size).toBe(new Set(fills).size * 2)
        //欄與欄之分界
        expect(markerId(spec({ fill: 'a-b', stroke: 'c' }))).not.toBe(markerId(spec({ fill: 'a', stroke: 'b-c' })))
        expect(markerId(spec({ size: 1, fill: '2' }))).not.toBe(markerId(spec({ size: 12, fill: '' })))
        for (const id of ids) expect(id).toMatch(/^[A-Za-z][A-Za-z0-9_-]*$/)
    })
    test('只由各欄之值決定: 同值同 id', () => {
        expect(markerId(spec({}))).toBe(markerId({ strokeWidth: 1, stroke: '#b1b1b1', fill: '#b1b1b1', size: 10, type: 'arrowclosed' }))
    })
})

describe('M4 範圍', () => {
    const conn = { id: 'e', from: '1', to: '2', markerTo: 'arrow' }
    const s = resolveMarker(conn, {}, 'to')
    test.each([[undefined], [null], [7], ['a']])('範圍 %s: 定義與引用同一 id', (scope) => {
        expect(markerUrl(s, scope)).toBe(`url(#${markerDef(s, scope).id})`)
        const w = mount({ components: { EdgeMarkerDefs }, data: () => ({ conn, scope }), template: '<svg><EdgeMarkerDefs :conns="[conn]" :marker-scope="scope" /></svg>' })
        expect(w.findAll('marker').wrappers.map(m => m.attributes('id'))).toEqual([markerDef(s, scope).id])
        w.destroy()
    })
    test('不同範圍即不同 id; 0 為範圍; 未給者為規格之 id; 無箭頭者無引用', () => {
        const ids = [undefined, 0, 1, 11, 'a'].map(x => markerDef(s, x).id)
        expect(new Set(ids).size).toBe(5)
        expect(ids[0]).toBe(s.id)
        for (const id of ids) expect(id.indexOf('vue-flow__mk-')).toBe(0)
        expect(markerUrl(null, 1)).toBe(markerUrl(null))
    })
})
