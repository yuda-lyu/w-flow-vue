/**
 * 資料欄位之 null 與數字名稱(spec/流程_互動契約.md §4.1、§13; 規則帳本 R6.4、R6.5)。
 *
 * 規格:
 * U1 null 與 undefined 同為未給, 取 opt 之預設: node.draggable、node.resizable、conn.animated、node.zIndex。
 * U2 node.draggable 於單獨拖曳、多選拖曳之成員、設定入口、設定表單為同一判定; conn.animated 於線之 class 與設定表單為同一判定。
 * U3 名稱與說明為數字者以其文字顯示(0 顯示 '0'): 節點本體、連線標籤、資訊 popup、設定表單、群組頁籤與收合框同一規則; 空字串與未給者仍不顯示。
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import NodeSettingsForm from '../src/components/ui/NodeSettingsForm.vue'
import ConnSettingsForm from '../src/components/ui/ConnSettingsForm.vue'
import { effectiveField } from '../src/components/mixins/settingsForm.mjs'
import { computeEdgeClasses, computeConnStyle } from '../src/js/edgeStyle.mjs'
import { hostNodeZ } from '../src/js/subflowScene.mjs'
import * as DF from '../src/js/dataFields.mjs'

const mkOpt = (extra = {}) => ({
    nodes: [
        { id: '1', name: 'N1', position: { x: 0, y: 0 }, width: 100, height: 40 },
        { id: '2', name: 'N2', position: { x: 300, y: 0 }, width: 100, height: 40 },
    ],
    conns: [{ id: 'e1', from: '1', to: '2' }],
    fitViewOnInit: false,
    ...extra,
})
const mountFlow = (opt) => mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
const nw = (w, id) => w.vm.$refs.nodeRenderer.$refs.wrappers.find(c => c.node.id === id)
const ew = (w, id) => w.vm.$refs.edgeRenderer.$refs.wrappers.find(c => c.conn.id === id)
const mouse = (type, x, y, buttons = 1) => document.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, buttons, clientX: x, clientY: y }))
const dragNode = (w, id) => {
    w.find(`.vue-flow__node[data-id="${id}"]`).element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, buttons: 1, clientX: 10, clientY: 10 }))
    mouse('mousemove', 60, 40)
    mouse('mouseup', 60, 40, 0)
}

describe('U1、U2 node.draggable', () => {
    //[欄位之值, opt.nodesDraggable, 是否可拖]
    const TABLE = [
        ['未給', undefined, true, true],
        ['null', null, true, true],
        ['true', true, true, true],
        ['false', false, true, false],
        //給了而為假值者視為 false(四處皆同, 不是只有某處以 false 判定)
        ['0', 0, true, false],
        ['空字串', '', true, false],
        ['null', null, false, false],
        ['未給', undefined, false, false],
    ]
    test.each(TABLE)('%s、opt.nodesDraggable %s 之列: 四處同一判定', async (name, v, nodesDraggable, want) => {
        //單獨拖曳
        const opt = mkOpt({ nodesDraggable })
        opt.nodes[1].draggable = v
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        dragNode(w, '2')
        expect(opt.nodes[1].position).toEqual(want ? { x: 350, y: 30 } : { x: 300, y: 0 })
        //設定入口
        expect(!!nw(w, '2').settingsInteractive).toBe(want)
        expect(w.vm.$refs.nodeRenderer.isDraggable(opt.nodes[1])).toBe(want)
        w.destroy()
        //多選拖曳之成員(自節點 1 拖)
        const opt2 = mkOpt({ nodesDraggable })
        opt2.nodes[1].draggable = v
        const w2 = mountFlow(opt2)
        await w2.vm.$nextTick()
        w2.vm.setSelectedNodes(['1', '2'])
        dragNode(w2, '1')
        expect(opt2.nodes[1].position).toEqual(want ? { x: 350, y: 30 } : { x: 300, y: 0 })
        w2.destroy()
    })
    test('node.resizable: null 與未給同取 opt.nodesResizable; false 為不可', async () => {
        for (const nodesResizable of [true, false]) {
            const opt = mkOpt({ nodesResizable })
            const w = mountFlow(opt)
            await w.vm.$nextTick()
            const r = (v) => w.vm.$refs.nodeRenderer.isResizable({ id: '9', resizable: v })
            expect([r(undefined), r(null), r(false), r(true)]).toEqual([nodesResizable, nodesResizable, false, true])
            opt.nodes[0].resizable = null
            await w.vm.$nextTick()
            expect(nw(w, '1').resizable).toBe(nodesResizable)
            w.destroy()
        }
    })
})

describe('U1、U2 conn.animated 與 node.zIndex', () => {
    test.each([[undefined, true, true], [null, true, true], [false, true, false], [true, false, true], [null, false, false], [undefined, undefined, false]])('animated %s、預設 %s → %s: 線之 class 與設定表單相同', (v, def, want) => {
        const conn = { id: 'e', animated: v }
        const dc = { animated: def }
        expect(computeEdgeClasses(conn, dc, {}).pop()['vue-flow__edge--animated']).toBe(want)
        expect(!!effectiveField('animated', conn, dc)).toBe(want)
    })
    test('線之虛線: conn.edgeDasharray 為 null 者取預設(與未給相同)', () => {
        const dc = { edgeDasharray: '4 2' }
        const dash = (v) => computeConnStyle({ id: 'e', edgeDasharray: v }, dc, false).strokeDasharray
        expect([dash(undefined), dash(null), dash('1 1')]).toEqual(['4 2', '4 2', '1 1'])
    })
    test('疊序: style.zIndex 為 null 者落回下一層, 與未給相同', () => {
        const z = (style, zIndex) => hostNodeZ({ id: 'a', style, zIndex })
        expect(z({ zIndex: null }, 7)).toBe(z({}, 7))
        expect(z({ 'z-index': null }, 7)).toBe(z({}, 7))
        expect(z({ zIndex: 3 }, 7)).not.toBe(z({}, 7))
    })
    test('isGiven / flagOf / textOf 之值表', () => {
        expect([undefined, null, 0, '', false, NaN].map(DF.isGiven)).toEqual([false, false, true, true, true, true])
        expect([[undefined, true], [null, true], [undefined, 0], [0, true], ['', true], [1, false], [true, false]].map(([v, d]) => DF.flagOf(v, d)))
            .toEqual([true, true, false, false, false, true, true])
        expect([0, 5, -1.5, NaN, '', 'a', undefined, null, false].map(DF.textOf)).toEqual(['0', '5', '-1.5', 'NaN', '', 'a', '', '', ''])
    })
})

describe('U3 數字之名稱', () => {
    const openInfo = async (w, c) => {
        c.openInfoPopup()
        await w.vm.$nextTick()
        await new Promise(resolve => setTimeout(resolve, 20))
        await w.vm.$nextTick()
    }
    test.each([[0, '0'], [5, '5'], ['A', 'A']])('名稱 %s: 節點本體、連線標籤、節點與連線之資訊 popup 皆顯示 %s', async (v, text) => {
        const opt = mkOpt()
        opt.nodes[0].name = v
        opt.conns[0].name = v
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        expect(w.find('.vue-flow__node[data-id="1"]').text()).toBe(text)
        const label = w.find('.vue-flow__edge[data-id="e1"] .vue-flow__edge-label')
        expect(label.exists()).toBe(true)
        expect(label.text()).toBe(text)
        for (const c of [nw(w, '1'), ew(w, 'e1')]) {
            const before = document.body.textContent.split(text).length
            await openInfo(w, c)
            expect(c.infoPopupShow).toBe(true)
            expect(document.body.textContent.split(text).length).toBeGreaterThan(before)
            c.closePopups()
            await w.vm.$nextTick()
        }
        w.destroy()
    })
    test.each([[0, '0'], [7, '7']])('說明 %s: 節點與連線之資訊 popup 皆顯示 %s', async (v, text) => {
        const opt = mkOpt()
        for (const x of [opt.nodes[0], opt.conns[0]]) Object.assign(x, { name: 'X', description: v })
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        //名稱與說明兩個區塊相鄰(中間只有模板之空白): 去空白後計「X0」之出現次數
        const count = () => document.body.textContent.replace(/\s+/g, '').split('X' + text).length - 1
        //名稱為標題: 字重 500, 說明不指定字重
        const weights = (s) => [...document.body.querySelectorAll('div')].filter(d => !d.children.length && d.textContent.trim() === s && d.style.fontSize).map(d => d.style.fontWeight)
        for (const c of [nw(w, '1'), ew(w, 'e1')]) {
            const before = count()
            const titles = weights('X').filter(x => x === '500').length
            await openInfo(w, c)
            expect(c.infoPopupShow).toBe(true)
            expect(count()).toBe(before + 1)
            expect(weights('X').filter(x => x === '500').length).toBe(titles + 1)
            expect(weights(text).filter(x => x !== '')).toEqual([])
            c.closePopups()
            await w.vm.$nextTick()
        }
        w.destroy()
    })
    test('說明為 0 而無名稱之連線: 有資訊 popup; 兩者皆空者沒有', async () => {
        const opt = mkOpt()
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        const set = async (name, description) => {
            w.vm.$set(opt.conns[0], 'name', name)
            w.vm.$set(opt.conns[0], 'description', description)
            await w.vm.$nextTick()
            return [ew(w, 'e1').hasInfoPopup, w.find('.vue-flow__edge[data-id="e1"] .vue-flow__edge-label').exists()]
        }
        expect(await set(undefined, 0)).toEqual([true, false])
        expect(await set(0, undefined)).toEqual([true, true])
        expect(await set('', '')).toEqual([false, false])
        expect(await set(null, undefined)).toEqual([false, false])
        w.destroy()
    })
    test.each([[NodeSettingsForm, 'node'], [ConnSettingsForm, 'conn']])('設定表單之名稱與說明欄顯示 0(%#)', (Form, key) => {
        const item = { id: 'a', name: 0, description: 0, from: '1', to: '2' }
        const w = mount(Form, { propsData: { [key]: item, [key === 'node' ? 'defNode' : 'defConn']: {} } })
        const vals = w.findAll('input, textarea').wrappers.map(x => x.element.value)
        expect(vals.filter(x => x === '0').length).toBeGreaterThanOrEqual(2)
        w.destroy()
    })
    test('群組名稱為 0: 頁籤與提示文字皆為 0; 收合後亦同', async () => {
        const opt = mkOpt({ groups: [{ id: 'G', name: 0, nodeIds: ['1', '2'] }], groupsCollapseBtnTooltip: 'close <{name}>', groupsExpandBtnTooltip: 'open <{name}>' })
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        const tab = () => w.find('.vue-flow__group-tab')
        expect(tab().text()).toContain('close <0>')
        expect(tab().text().replace('close <0>', '')).toContain('0')
        w.vm.collapseGroup('G')
        await w.vm.$nextTick()
        expect(tab().text()).toContain('open <0>')
        w.destroy()
    })
})
