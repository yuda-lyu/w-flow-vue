/**
 * 資訊 popup 開關(spec/流程_互動契約.md §13.3; WFlowVue JSDoc opt.nodesInfoPopupEnabled / opt.connsInfoPopupEnabled, 預設 true):
 * P1 解析: 未給 → true; 明確 false → false(OPT_SPEC kind notFalse); 非布林視為未給(true)。
 * P2 節點 false: 點擊照常選取並發 node-click, 但不開資訊 popup(hover 模式立即開、dblclick 模式延後開皆然);
 *    openNodeInfoPopup() 回 false; panToNode({ openPopup: true }) 不開; 元件之 openInfoPopup() 回 false。
 *    對照組(預設 true)同一操作會開——證明 false 之結果非環境所致。
 * P3 連線 false: 點擊照常選取並發 conn-click, 不開資訊 popup; openConnInfoPopup() 回 false。
 * P4 兩開關互不影響(節點關不影響連線, 反之亦然)。
 * P5 執行期改為 false: 已排定之延後開啟(dblclick 模式)期滿不開; 已開之資訊 popup 關閉; 改回 true 後點擊可再開。
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import NodeWrapper from '../src/components/nodes/NodeWrapper.vue'
import EdgeWrapper from '../src/components/edges/EdgeWrapper.vue'

const base = () => ({
    width: 800,
    height: 600,
    nodes: [
        { id: 'a', name: 'NA', description: 'dA', position: { x: 0, y: 0 }, width: 100, height: 40 },
        { id: 'b', name: 'NB', description: 'dB', position: { x: 300, y: 200 }, width: 100, height: 40 },
    ],
    conns: [{ id: 'e', from: 'a', to: 'b', name: 'E', description: 'dE' }],
})
const mountFlow = (opt) => mount(WFlowVue, { propsData: { opt: { ...base(), ...opt } }, attachTo: document.body })
const tick = async (w, n = 2) => {
    for (let i = 0; i < n; i++) await w.vm.$nextTick()
}
const nw = (w, id) => w.findAllComponents(NodeWrapper).wrappers.find(c => c.vm.node.id === id)
const ew = (w, id) => w.findAllComponents(EdgeWrapper).wrappers.find(c => c.vm.conn.id === id)
const clickNodeBody = async (w, id) => {
    const el = w.find(`.vue-flow__node[data-id="${id}"] .vue-flow__node-body`)
    await el.trigger('mousedown', { button: 0, clientX: 10, clientY: 10 })
    await el.trigger('mouseup', { button: 0, clientX: 10, clientY: 10 })
    await el.trigger('click', { button: 0, clientX: 10, clientY: 10 })
}
const clickConn = async (w) => {
    await w.find('.vue-flow__edge[data-id="e"] .vue-flow__edge-interaction').trigger('click')
}

beforeEach(() => {
    document.elementFromPoint = () => null
})

describe('P1 解析', () => {
    test('未給 → true; false → false', () => {
        const w0 = mountFlow({})
        expect(w0.vm.nodesInfoPopupEnabled).toBe(true) //[功能4] 預設 true
        expect(w0.vm.connsInfoPopupEnabled).toBe(true) //[功能4] 預設 true
        const w1 = mountFlow({ nodesInfoPopupEnabled: false, connsInfoPopupEnabled: false })
        expect(w1.vm.nodesInfoPopupEnabled).toBe(false) //[功能4] false 關閉
        expect(w1.vm.connsInfoPopupEnabled).toBe(false) //[功能4] false 關閉
        expect(nw(w1, 'a').props('infoEnabled')).toBe(false) //[功能4] 經 NodeRenderer 下傳至節點
        expect(ew(w1, 'e').props('infoEnabled')).toBe(false) //[功能4] 經 EdgeRenderer 下傳至連線
        expect(nw(w0, 'a').props('infoEnabled')).toBe(true) //[功能4] 預設 true 亦下傳
        w0.destroy(); w1.destroy()
    })
    test.each([
        ['字串 false', 'false'],
        ['0', 0],
        ['null', null],
    ])('非布林(%s)視為未給 → true(參數檢測: 無效取預設)', (label, v) => {
        const w = mountFlow({ nodesInfoPopupEnabled: v, connsInfoPopupEnabled: v })
        expect(w.vm.nodesInfoPopupEnabled).toBe(true) //[功能4] 只有明確 false 才關閉
        expect(w.vm.connsInfoPopupEnabled).toBe(true) //[功能4] 只有明確 false 才關閉
        w.destroy()
    })
})

describe('P2 節點', () => {
    test('hover 模式: false 時點擊照常選取並發 node-click 但不開; 對照 true 會開', async () => {
        for (const enabled of [false, true]) {
            const w = mountFlow({ nodesSettingsTrigger: 'hover', nodesInfoPopupEnabled: enabled })
            await tick(w)
            await clickNodeBody(w, 'b')
            await tick(w)
            expect(w.vm.selectedNodes.slice()).toEqual(['b']) //[功能4] 照常選取
            expect(w.emitted('node-click')).toHaveLength(1) //[功能4] 照發 node-click
            expect(w.emitted('node-click')[0][0].node.id).toBe('b') //[功能4] node-click 之節點正確
            expect(nw(w, 'b').vm.infoPopupShow).toBe(enabled) //[功能4] false 不開; true(對照)開
            w.destroy()
        }
    })
    describe('dblclick 模式(預設; 資訊 popup 延後開)', () => {
        beforeEach(() => jest.useFakeTimers())
        afterEach(() => jest.useRealTimers())
        test('false: 延後期滿仍不開; 對照 true: 期滿開', async () => {
            for (const enabled of [false, true]) {
                const w = mountFlow({ nodesInfoPopupEnabled: enabled })
                await tick(w)
                expect(w.vm.nodesSettingsTrigger).toBe('dblclick') //前提: 預設為 dblclick 模式(資訊 popup 走延後路徑)
                await clickNodeBody(w, 'a')
                jest.advanceTimersByTime(1000)
                await tick(w)
                expect(w.vm.selectedNodes.slice()).toEqual(['a']) //[功能4] 照常選取
                expect(w.emitted('node-click')).toHaveLength(1) //[功能4] 照發 node-click
                expect(nw(w, 'a').vm.infoPopupShow).toBe(enabled) //[功能4] false 不開(延後路徑亦擋); true 對照開
                w.destroy()
            }
        })
    })
    test('false: openNodeInfoPopup 回 false 且不開; 元件 openInfoPopup 回 false; 對照 true 回 true 且開', async () => {
        const w = mountFlow({ nodesInfoPopupEnabled: false })
        await tick(w)
        expect(w.vm.openNodeInfoPopup('a')).toBe(false) //[功能4] 公開 API 回 false
        expect(nw(w, 'a').vm.openInfoPopup()).toBe(false) //[功能4] elementPopups.openInfoPopup 回 false
        expect(nw(w, 'a').vm.infoPopupShow).toBe(false) //[功能4] 不開
        const w2 = mountFlow({})
        await tick(w2)
        expect(w2.vm.openNodeInfoPopup('a')).toBe(true) //對照: 預設回 true
        expect(nw(w2, 'a').vm.infoPopupShow).toBe(true) //對照: 預設會開
        w.destroy(); w2.destroy()
    })
    test('false: panToNode({ openPopup: true }) 照常移動但不開; 對照 true 開', async () => {
        for (const enabled of [false, true]) {
            const w = mountFlow({ nodesInfoPopupEnabled: enabled })
            await tick(w)
            expect(w.vm.panToNode('b', { duration: 0, zoom: 1, openPopup: true })).toBe(true) //[功能4] panToNode 照常執行(開關只擋 popup)
            await tick(w)
            expect({ ...w.vm.viewport }).toEqual({ x: 400 - 350, y: 300 - 220, zoom: 1 }) //panToNode 之移動不受影響(b 中心 350,220)
            expect(nw(w, 'b').vm.infoPopupShow).toBe(enabled) //[功能4] false 不開
            w.destroy()
        }
    })
})

describe('P3 連線', () => {
    test('false: 點擊照常選取並發 conn-click 但不開; openConnInfoPopup 回 false; 對照 true', async () => {
        for (const enabled of [false, true]) {
            const w = mountFlow({ connsSettingsTrigger: 'hover', connsInfoPopupEnabled: enabled })
            await tick(w)
            await clickConn(w)
            await tick(w)
            expect(w.vm.selectedConns.slice()).toEqual(['e']) //[功能4] 照常選取
            expect(w.emitted('conn-click')).toHaveLength(1) //[功能4] 照發 conn-click
            expect(ew(w, 'e').vm.infoPopupShow).toBe(enabled) //[功能4] false 不開; true 對照開
            ew(w, 'e').vm.infoPopupShow = false
            expect(w.vm.openConnInfoPopup('e')).toBe(enabled) //[功能4] 公開 API: false 時回 false
            expect(ew(w, 'e').vm.infoPopupShow).toBe(enabled) //[功能4] 公開 API: false 時不開
            w.destroy()
        }
    })
})

describe('P4 兩開關互不影響', () => {
    test('節點關: 連線照開; 連線關: 節點照開', async () => {
        const w1 = mountFlow({ nodesInfoPopupEnabled: false, nodesSettingsTrigger: 'hover', connsSettingsTrigger: 'hover' })
        await tick(w1)
        await clickConn(w1)
        await tick(w1)
        expect(ew(w1, 'e').vm.infoPopupShow).toBe(true) //[功能4] 節點開關不影響連線
        expect(w1.vm.openNodeInfoPopup('a')).toBe(false) //[功能4] 節點開關仍生效
        w1.destroy()
        const w2 = mountFlow({ connsInfoPopupEnabled: false, nodesSettingsTrigger: 'hover', connsSettingsTrigger: 'hover' })
        await tick(w2)
        await clickNodeBody(w2, 'a')
        await tick(w2)
        expect(nw(w2, 'a').vm.infoPopupShow).toBe(true) //[功能4] 連線開關不影響節點
        expect(w2.vm.openConnInfoPopup('e')).toBe(false) //[功能4] 連線開關仍生效
        w2.destroy()
    })
})

describe('P5 執行期改為 false', () => {
    test('改開關後同一事件處理器內即呼叫公開 API(子元件尚未收到新值): 回 false 且不開', async () => {
        const w = mountFlow({ nodesInfoPopupEnabled: true, connsInfoPopupEnabled: true })
        await tick(w)
        w.vm.opt.nodesInfoPopupEnabled = false
        w.vm.opt.connsInfoPopupEnabled = false
        expect(w.vm.openNodeInfoPopup('a')).toBe(false) //[功能4] 公開 API 依 opt 當下值
        expect(w.vm.openConnInfoPopup('e')).toBe(false) //[功能4] 連線同
        expect(nw(w, 'a').vm.infoPopupShow).toBe(false)
        expect(ew(w, 'e').vm.infoPopupShow).toBe(false)
        w.destroy()
    })
    describe('dblclick 模式(延後開啟)', () => {
        beforeEach(() => jest.useFakeTimers())
        afterEach(() => jest.useRealTimers())
        test('關閉即取消已排定者: 期滿前改回 true, 舊的那次仍不開', async () => {
            const w = mountFlow({ nodesInfoPopupEnabled: true })
            await tick(w)
            await clickNodeBody(w, 'a')
            w.vm.opt.nodesInfoPopupEnabled = false
            await tick(w)
            w.vm.opt.nodesInfoPopupEnabled = true
            await tick(w)
            jest.advanceTimersByTime(1000)
            await tick(w)
            expect(nw(w, 'a').vm.infoPopupShow).toBe(false) //[功能4] 取消即作廢, 非只在期滿時看開關
            w.destroy()
        })
        test('點擊後、延後期滿前改為 false: 期滿不開; 對照不改: 期滿開', async () => {
            const res = {}
            for (const toggle of [false, true]) {
                const w = mountFlow({ nodesInfoPopupEnabled: true })
                await tick(w)
                expect(w.vm.nodesSettingsTrigger).toBe('dblclick') //前提: 預設為 dblclick 模式(資訊 popup 走延後路徑)
                await clickNodeBody(w, 'a')
                if (toggle) {
                    w.vm.opt.nodesInfoPopupEnabled = false
                    await tick(w)
                    expect(nw(w, 'a').props('infoEnabled') === false).toBe(true) //前提: false 已下傳至節點
                }
                jest.advanceTimersByTime(1000)
                await tick(w)
                res[toggle ? 'toggled' : 'control'] = nw(w, 'a').vm.infoPopupShow
                w.destroy()
            }
            expect(res.control).toBe(true) //對照: 不改開關時延後路徑會開
            expect(res.toggled).toBe(false) //[功能4] 改為 false 後, 先前排定之延後開啟期滿不開
        })
    })
    test('已開之資訊 popup 於改為 false 時關閉; 改回 true 後點擊可再開', async () => {
        //opt 預先含此鍵(Vue 2 對事後新增之鍵不具反應性; 宿主改既有鍵或整個替換 opt)
        const w = mountFlow({ nodesSettingsTrigger: 'hover', nodesInfoPopupEnabled: true })
        await tick(w)
        expect(w.vm.openNodeInfoPopup('a')).toBe(true) //前提: true 時可開
        expect(nw(w, 'a').vm.infoPopupShow).toBe(true) //前提: 已開
        w.vm.opt.nodesInfoPopupEnabled = false
        await tick(w)
        expect(nw(w, 'a').props('infoEnabled') === false).toBe(true) //前提: false 已下傳至節點
        expect(nw(w, 'a').vm.infoPopupShow).toBe(false) //[功能4] 改為 false 即關閉已開者
        w.vm.opt.nodesInfoPopupEnabled = true
        await tick(w)
        expect(nw(w, 'a').vm.infoPopupShow).toBe(false) //[功能4] 改回 true 不自動重開
        await clickNodeBody(w, 'a')
        await tick(w)
        expect(nw(w, 'a').vm.infoPopupShow).toBe(true) //[功能4] 改回 true 後點擊照常開
        w.destroy()
    })
    test('連線: 已開之資訊 popup 於改為 false 時關閉', async () => {
        const w = mountFlow({ connsSettingsTrigger: 'hover', connsInfoPopupEnabled: true })
        await tick(w)
        expect(w.vm.openConnInfoPopup('e')).toBe(true) //前提: true 時可開
        expect(ew(w, 'e').vm.infoPopupShow).toBe(true) //前提: 已開
        w.vm.opt.connsInfoPopupEnabled = false
        await tick(w)
        expect(ew(w, 'e').props('infoEnabled') === false).toBe(true) //前提: false 已下傳至連線
        expect(ew(w, 'e').vm.infoPopupShow).toBe(false) //[功能4] 連線之開關改為 false 亦關閉已開者
        w.destroy()
    })
})
