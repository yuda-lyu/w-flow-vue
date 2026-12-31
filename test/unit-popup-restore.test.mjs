/**
 * 手勢結束後資訊 popup 之開關一律還原(spec/流程_互動契約.md §5 終止列、§6; 規則帳本 R2.4)。
 *
 * 規格:
 * I1 拖曳、四角縮放、連線標籤位移期間暫停該元素之資訊 popup 開關(放開後之 click 不得開 popup)。
 * I2 不論手勢以何種方式結束皆還原: 放開(滑鼠、觸控)、失焦、按鍵已放開(buttons 為 0)、系統中斷(pointercancel)、上鎖、
 *    場景改變、同組之其他節點被移除、停用於 keep-alive 內後放開。
 * I3 還原後點擊照常開啟、可關閉。
 * I4 前一手勢之還原不得蓋掉緊接著之下一手勢之暫停(計時器到期時已有新手勢者不還原)。
 * I5 手勢中元件被銷毀者不留計時器。
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'

const mkOpt = () => ({
    nodes: [
        { id: '1', name: 'N1', description: 'd1', position: { x: 0, y: 0 }, width: 100, height: 40 },
        { id: '2', name: 'N2', position: { x: 300, y: 0 }, width: 100, height: 40 },
        { id: '3', name: 'N3', position: { x: 0, y: 200 }, width: 100, height: 40 },
    ],
    conns: [{ id: 'e1', from: '1', to: '2', name: 'L', description: 'dl' }],
})
const mountFlow = (opt = mkOpt()) => mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
const nw = (vm, id) => vm.$refs.nodeRenderer.$refs.wrappers.find(c => c.node.id === id)
const ew = (vm, id) => vm.$refs.edgeRenderer.$refs.wrappers.find(c => c.conn.id === id)
const nodeEl = (vm, id) => [...vm.$el.querySelectorAll('.vue-flow__node')].find(el => el.getAttribute('data-id') === id)
const mouse = (type, x, y, buttons = 1) => document.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, buttons, clientX: x, clientY: y }))
const ptr = (type, x, y) => {
    const e = new MouseEvent(type, { bubbles: true, buttons: 1, clientX: x, clientY: y })
    Object.defineProperty(e, 'pointerType', { value: 'touch' })
    Object.defineProperty(e, 'pointerId', { value: 1 })
    document.dispatchEvent(e)
}
const evt = (extra = {}) => ({ button: 0, clientX: 10, clientY: 10, preventDefault() {}, stopPropagation() {}, ...extra })
const settle = async (vm) => {
    await vm.$nextTick()
    await new Promise(resolve => setTimeout(resolve, 5))
    await vm.$nextTick()
}

//手勢 → { 啟動, 持有暫停之元件 }
const GESTURES = {
    '節點拖曳': {
        start: (vm) => {
            nodeEl(vm, '1').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, buttons: 1, clientX: 10, clientY: 10 }))
            mouse('mousemove', 40, 40)
        },
        of: (vm) => nw(vm, '1'),
    },
    '四角縮放(按下未移動)': { start: (vm) => nw(vm, '1').onResizeStart(evt(), 'bottom-right'), of: (vm) => nw(vm, '1') },
    '四角縮放(已移動)': {
        start: (vm) => {
            nw(vm, '1').onResizeStart(evt(), 'bottom-right')
            mouse('mousemove', 40, 40)
        },
        of: (vm) => nw(vm, '1'),
    },
    '連線標籤位移': {
        start: (vm) => {
            ew(vm, 'e1').onLabelMouseDown(evt())
            mouse('mousemove', 40, 40)
        },
        of: (vm) => ew(vm, 'e1'),
    },
}
const ENDS = {
    '放開(滑鼠)': () => mouse('mouseup', 40, 40, 0),
    '放開(觸控)': () => ptr('pointerup', 40, 40),
    '失焦': () => window.dispatchEvent(new Event('blur')),
    '按鍵已放開(buttons 為 0)': () => mouse('mousemove', 60, 60, 0),
    '系統中斷': () => ptr('pointercancel', 0, 0),
    '上鎖': async (vm) => {
        vm.toggleInteractive()
        await vm.$nextTick()
        vm.toggleInteractive()
    },
    '場景改變': (vm) => vm.cancelGesturesForSceneChange(),
}

describe('I1、I2 手勢 × 結束方式', () => {
    const cases = []
    for (const g of Object.keys(GESTURES)) {
        for (const e of Object.keys(ENDS)) {
            //同一輪: 啟動與結束之間沒有重繪; 下一輪: 已重繪
            for (const tick of ['同一輪', '下一輪']) cases.push([g, e, tick])
        }
    }
    test.each(cases)('%s × %s(%s)', async (g, e, tick) => {
        const w = mountFlow()
        await w.vm.$nextTick()
        const c = GESTURES[g].of(w.vm)
        GESTURES[g].start(w.vm)
        if (tick === '下一輪') {
            await w.vm.$nextTick()
            expect(c.infoPopupEditable).toBe(false) //I1: 手勢期間暫停
        }
        await ENDS[e](w.vm)
        await settle(w.vm)
        expect(c.infoPopupEditable).toBe(true)
        expect(w.vm.activeGesture).toBeNull()
        mouse('mouseup', 0, 0, 0)
        w.destroy()
    })
    test('拖曳中同組之其他節點被宿主移除、放開後, 仍在之節點還原', async () => {
        const opt = mkOpt()
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        w.vm.setSelectedNodes(['1', '3'])
        GESTURES['節點拖曳'].start(w.vm)
        await w.vm.$nextTick()
        opt.nodes.splice(2, 1)
        await w.vm.$nextTick()
        mouse('mouseup', 40, 40, 0)
        await settle(w.vm)
        expect(nw(w.vm, '1').infoPopupEditable).toBe(true)
        w.destroy()
    })
    test.each(Object.keys(GESTURES))('%s 中圖台停用於 keep-alive 內, 其後放開並重新啟用', async (g) => {
        const opt = mkOpt()
        const Host = {
            components: { WFlowVue },
            data: () => ({ show: true, opt }),
            template: '<keep-alive><WFlowVue v-if="show" ref="flow" :opt="opt" /></keep-alive>',
        }
        const w = mount(Host, { attachTo: document.body })
        await w.vm.$nextTick()
        const vm = w.vm.$refs.flow
        const c = GESTURES[g].of(vm)
        GESTURES[g].start(vm)
        await w.vm.$nextTick()
        w.vm.show = false
        await w.vm.$nextTick()
        mouse('mouseup', 40, 40, 0)
        await settle(w.vm)
        w.vm.show = true
        await w.vm.$nextTick()
        expect(c.infoPopupEditable).toBe(true)
        w.destroy()
    })
})

describe('I3 還原後照常開關', () => {
    test.each(['節點拖曳', '四角縮放(已移動)', '連線標籤位移'])('%s 因場景改變而取消後: 可開可關', async (g) => {
        const w = mountFlow()
        await w.vm.$nextTick()
        const c = GESTURES[g].of(w.vm)
        GESTURES[g].start(w.vm)
        await w.vm.$nextTick()
        ENDS['場景改變'](w.vm)
        await settle(w.vm)
        c.openInfoPopup()
        await w.vm.$nextTick()
        expect(c.infoPopupShow).toBe(true)
        c.onInfoPopupInput(false)
        await w.vm.$nextTick()
        expect(c.infoPopupShow).toBe(false)
        mouse('mouseup', 0, 0, 0)
        w.destroy()
    })
})

describe('I4 緊接之下一手勢', () => {
    test('放開後同一輪內又開始縮放: 前者之計時器到期不還原, 後者結束才還原', async () => {
        const w = mountFlow()
        await w.vm.$nextTick()
        const c = nw(w.vm, '1')
        GESTURES['節點拖曳'].start(w.vm)
        mouse('mouseup', 40, 40, 0)
        c.onResizeStart(evt(), 'bottom-right')
        await settle(w.vm)
        expect(c.infoPopupEditable).toBe(false)
        mouse('mouseup', 10, 10, 0)
        await settle(w.vm)
        expect(c.infoPopupEditable).toBe(true)
        w.destroy()
    })
})

describe('I5 手勢中被銷毀', () => {
    test.each(Object.keys(GESTURES))('%s: 不排程還原', async (g) => {
        const w = mountFlow()
        await w.vm.$nextTick()
        const c = GESTURES[g].of(w.vm)
        GESTURES[g].start(w.vm)
        await w.vm.$nextTick()
        const spy = jest.spyOn(global, 'setTimeout')
        w.destroy()
        const n = spy.mock.calls.length
        spy.mockRestore()
        expect(n).toBe(0)
        expect(c._isDestroyed).toBe(true)
        mouse('mouseup', 0, 0, 0)
    })
    test('放開後、還原之計時器到期前被銷毀: 計時器已清除, 不再改寫該元件', async () => {
        const w = mountFlow()
        await w.vm.$nextTick()
        const c = nw(w.vm, '1')
        GESTURES['節點拖曳'].start(w.vm)
        mouse('mouseup', 40, 40, 0)
        expect(c.infoPopupEditable).toBe(false) //前提: 還原尚未執行
        w.destroy()
        await new Promise(resolve => setTimeout(resolve, 5))
        expect(c.infoPopupEditable).toBe(false)
    })
})
