/**
 * 宿主更換節點清單時之內部表(spec/流程_互動契約.md §5、§16.1; 規則帳本 R13.3)。
 *
 * 規格:
 * T1 暫時幾何表(dragPositions)與量測表(nodeInternals)只含現有節點: 宿主換掉節點者(整個換新、就地增減)隨即剪除, 兩表不隨更換次數累積。
 * T2 移除後再放入同一 id 者為未量測, 不沿用前一節點之尺寸。
 * T3 以同一 id 直接換入另一節點(不同物件且內容不同)者, 前一節點之量測不作數: 畫面上者取其實際尺寸, 未渲染者(hidden)與展開之框回復為宣告尺寸,
 *    框收合後量得其實際尺寸(即使與前一節點之尺寸相同)。
 * T4 只換物件而內容相同, 或只有位置、開關、說明等不影響尺寸之欄位不同者, 量測不變。
 * T5 拖曳、縮放中之節點不因清單改變而中斷(契約 §5: 放開時才判); 其間保留之鍵於手勢結束後剪除。
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'

//jsdom 無版面: 節點元素之尺寸由其節點之 name 決定(寬 = 名稱字數 × 20 + 100, 高 60)
const sizeOf = (el) => {
    const vm = el.__vue__
    const n = vm && vm.node
    return n ? { w: String(n.name).length * 20 + 100, h: 60 } : { w: 0, h: 0 }
}
const saved = {}
beforeAll(() => {
    for (const k of ['offsetWidth', 'offsetHeight']) {
        saved[k] = Object.getOwnPropertyDescriptor(HTMLElement.prototype, k)
        const side = k === 'offsetWidth' ? 'w' : 'h'
        Object.defineProperty(HTMLElement.prototype, k, {
            configurable: true,
            get() {
                return sizeOf(this)[side]
            },
        })
    }
})
afterAll(() => {
    for (const k of Object.keys(saved)) Object.defineProperty(HTMLElement.prototype, k, saved[k])
})

const node = (id, extra = {}) => ({ id, name: 'N', position: { x: 0, y: 0 }, ...extra })
const mountFlow = (opt) => mount(WFlowVue, { propsData: { opt: { conns: [], fitViewOnInit: false, ...opt } }, attachTo: document.body })
const flush = async (w) => {
    for (let i = 0; i < 4; i++) await w.vm.$nextTick()
}
const sizes = (w, id) => {
    const c = w.vm.nodeInternals.get(id)
    return c ? { width: c.width, height: c.height } : undefined
}
const NONE = { width: null, height: null }
const tables = (w) => ({ ghost: Object.keys(w.vm.dragPositions).sort(), measured: [...w.vm.nodeInternals.keys()].sort() })
const mouse = (type, x, y, buttons = 1) => document.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, buttons, clientX: x, clientY: y }))
const evt = () => ({ button: 0, clientX: 10, clientY: 10, preventDefault() {}, stopPropagation() {} })
const downNode = (w, id) => w.find(`.vue-flow__node[data-id="${id}"]`).element
    .dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, buttons: 1, clientX: 10, clientY: 10 }))
const nw = (w, id) => w.vm.$refs.nodeRenderer.$refs.wrappers.find(c => c.node.id === id)

describe('T1 兩表只含現有節點', () => {
    test('連續更換 40 批、每批 3 個節點: 兩表各 3 筆', async () => {
        const w = mountFlow({ nodes: [node('a0'), node('b0'), node('c0')] })
        await flush(w)
        for (let i = 1; i <= 40; i++) {
            await w.setProps({ opt: { conns: [], fitViewOnInit: false, nodes: [node('a' + i), node('b' + i, { hidden: true }), node('c' + i)] } })
        }
        await flush(w)
        expect(tables(w)).toEqual({ ghost: ['a40', 'b40', 'c40'], measured: ['a40', 'b40', 'c40'] })
        expect(sizes(w, 'a40')).toEqual({ width: 120, height: 60 })
        w.destroy()
    })
    test('就地增減(splice、push)與換掉一部分者亦同; 留下之節點之量測不變', async () => {
        const nodes = [node('a'), node('b', { name: 'NN' }), node('c')]
        const w = mountFlow({ nodes })
        await flush(w)
        nodes.splice(0, 1)
        await flush(w)
        expect(tables(w)).toEqual({ ghost: ['b', 'c'], measured: ['b', 'c'] })
        nodes.splice(1, 1, node('d'))
        nodes.push(node('e'))
        await flush(w)
        expect(tables(w)).toEqual({ ghost: ['b', 'd', 'e'], measured: ['b', 'd', 'e'] })
        expect(sizes(w, 'b')).toEqual({ width: 140, height: 60 })
        //只減一筆而另一表已相符者(兩表各自判定)
        w.vm.nodeInternals.set('x', w.vm.newInternalsCell(1, 1))
        nodes.push(node('f'))
        await flush(w)
        expect(tables(w)).toEqual({ ghost: ['b', 'd', 'e', 'f'], measured: ['b', 'd', 'e', 'f'] })
        w.destroy()
    })
    test('全部移除: 兩表皆空', async () => {
        const nodes = [node('a'), node('b')]
        const w = mountFlow({ nodes })
        await flush(w)
        nodes.splice(0, 2)
        await flush(w)
        expect(tables(w)).toEqual({ ghost: [], measured: [] })
        w.destroy()
    })
})

describe('T2 移除後再放入同一 id', () => {
    test('再放入者為 hidden: 未量測', async () => {
        const nodes = [node('a', { name: 'NNNNN' }), node('b')]
        const w = mountFlow({ nodes })
        await flush(w)
        expect(sizes(w, 'a')).toEqual({ width: 200, height: 60 }) //前提
        nodes.splice(0, 1)
        await flush(w)
        nodes.push(node('a', { hidden: true }))
        await flush(w)
        expect(sizes(w, 'a')).toEqual(NONE)
        w.destroy()
    })
})

describe('T3 以同一 id 直接換入另一節點', () => {
    const swap = async (w, nodes, i, n) => {
        nodes.splice(i, 1, n)
        await flush(w)
    }
    test('換入 hidden 者: 回復為未量測', async () => {
        const nodes = [node('a', { name: 'NNNNN' }), node('b')]
        const w = mountFlow({ nodes })
        await flush(w)
        await swap(w, nodes, 0, node('a', { name: 'B', hidden: true }))
        expect(sizes(w, 'a')).toEqual(NONE)
        expect(sizes(w, 'b')).toEqual({ width: 120, height: 60 }) //未換者不受影響
        w.destroy()
    })
    test('換入畫面上者: 為其實際尺寸; 尺寸與前者相同者仍為該尺寸', async () => {
        const nodes = [node('a', { name: 'NNNNN' })]
        const w = mountFlow({ nodes })
        await flush(w)
        await swap(w, nodes, 0, node('a', { name: 'B' }))
        expect(sizes(w, 'a')).toEqual({ width: 120, height: 60 })
        await swap(w, nodes, 0, node('a', { name: 'C', fontSize: 20 }))
        expect(sizes(w, 'a')).toEqual({ width: 120, height: 60 })
        w.destroy()
    })
    test('展開之框: 換入後為未量測, 收合後為其實際尺寸(與前一節點之尺寸相同者亦量得)', async () => {
        const nodes = [node('p', { name: 'NNNNN' }), node('k', { parent: 'p' })]
        const w = mountFlow({ nodes })
        await flush(w)
        w.vm.expandSubflow('p')
        await flush(w)
        expect(nw(w, 'p').frame).toBeTruthy()
        expect(sizes(w, 'p')).toEqual({ width: 200, height: 60 }) //前提: 收合時之量測
        await swap(w, nodes, 0, node('p', { name: 'MMMMM' }))
        expect(nw(w, 'p').frame).toBeTruthy()
        expect(sizes(w, 'p')).toEqual(NONE)
        w.vm.collapseSubflow('p')
        await flush(w)
        expect(sizes(w, 'p')).toEqual({ width: 200, height: 60 })
        w.destroy()
    })
    test('圖台於換入後隨即銷毀: 不拋錯', async () => {
        const nodes = [node('a')]
        const w = mountFlow({ nodes })
        await flush(w)
        const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
        nodes.splice(0, 1, node('a', { name: 'NN' }))
        w.vm.$options.watch && w.vm._trackReplacedNodes()
        w.destroy()
        await new Promise(resolve => setTimeout(resolve, 0))
        expect(spy).not.toHaveBeenCalled()
        spy.mockRestore()
    })
})

describe('T4 內容相同者量測不變', () => {
    const NEXT = {
        內容相同之新物件: (n) => ({ ...n, position: { ...n.position }, data: { k: [1, { a: 2 }] } }),
        只改位置: (n) => ({ ...n, position: { x: 99, y: 1 } }),
        只改開關與說明: (n) => ({ ...n, draggable: false, resizable: false, connectable: false, zIndex: 3, description: 'd', popupDirection: 'top' }),
    }
    test.each(Object.keys(NEXT))('hidden 之節點、%s: 保留先前之量測', async (k) => {
        const nodes = [node('a', { name: 'NNNNN', data: { k: [1, { a: 2 }] } })]
        const w = mountFlow({ nodes })
        await flush(w)
        nodes.splice(0, 1, { ...nodes[0], hidden: true })
        await flush(w)
        expect(sizes(w, 'a')).toEqual({ width: 200, height: 60 })
        nodes.splice(0, 1, NEXT[k](nodes[0]))
        await flush(w)
        expect(sizes(w, 'a')).toEqual({ width: 200, height: 60 })
        //對照: 影響尺寸之欄位(含深層)改變者即不作數
        nodes.splice(0, 1, { ...nodes[0], data: { k: [1, { a: 3 }] } })
        await flush(w)
        expect(sizes(w, 'a')).toEqual(NONE)
        w.destroy()
    })
})

describe('T5 手勢中之節點', () => {
    test('拖曳中其他節點被換掉: 拖曳照常, 放開寫回一次, 表內無殘留', async () => {
        const nodes = [node('a'), node('b'), node('c')]
        const w = mountFlow({ nodes })
        await flush(w)
        downNode(w, 'a')
        mouse('mousemove', 40, 40)
        nodes.splice(1, 2, node('d'))
        await flush(w)
        expect(w.vm.activeGesture).toBe('drag')
        expect(tables(w)).toEqual({ ghost: ['a', 'd'], measured: ['a', 'd'] })
        mouse('mousemove', 60, 50)
        expect(w.vm.dragPositions.a).toEqual({ x: 50, y: 40 })
        mouse('mouseup', 60, 50, 0)
        expect(nodes[0].position).toEqual({ x: 50, y: 40 })
        expect(w.emitted('update:nodes').length).toBe(1)
        w.destroy()
    })
    test('拖曳中之節點被移除: 手勢保留至放開才判, 放開不寫回, 其後表內無該節點', async () => {
        const nodes = [node('a'), node('b')]
        const w = mountFlow({ nodes })
        await flush(w)
        w.vm.setSelectedNodes(['a', 'b'])
        downNode(w, 'a')
        mouse('mousemove', 40, 40)
        const gone = nodes.splice(1, 1)[0]
        await flush(w)
        expect(w.vm.activeGesture).toBe('drag')
        expect(tables(w).ghost).toEqual(['a', 'b'])
        mouse('mousemove', 60, 50)
        mouse('mouseup', 60, 50, 0)
        expect([nodes[0].position, gone.position]).toEqual([{ x: 0, y: 0 }, { x: 0, y: 0 }])
        expect(w.emitted('update:nodes')).toBeFalsy()
        expect(tables(w)).toEqual({ ghost: ['a'], measured: ['a'] })
        w.destroy()
    })
    test('縮放中以同一 id 換入另一節點: 預覽尺寸不被重設, 放開照常寫回', async () => {
        const nodes = [node('a', { width: 100, height: 40 })]
        const w = mountFlow({ nodes })
        await flush(w)
        nw(w, 'a').onResizeStart(evt(), 'bottom-right')
        mouse('mousemove', 40, 40)
        nodes.splice(0, 1, node('a', { name: 'B', width: 100, height: 40 }))
        await flush(w)
        expect(w.vm.dragPositions.a).toEqual({ x: 0, y: 0, width: 130, height: 70 })
        mouse('mouseup', 40, 40, 0)
        await flush(w)
        expect(nodes[0]).toMatchObject({ width: 130, height: 70 })
        expect(tables(w)).toEqual({ ghost: ['a'], measured: ['a'] })
        w.destroy()
    })
    test('縮放中之節點被移除: 手勢取消, 表內無殘留, 不拋錯', async () => {
        const nodes = [node('a', { width: 100, height: 40 }), node('b')]
        const w = mountFlow({ nodes })
        await flush(w)
        nw(w, 'a').onResizeStart(evt(), 'bottom-right')
        mouse('mousemove', 40, 40)
        nodes.splice(0, 1)
        await flush(w)
        expect(w.vm.activeGesture).toBeNull()
        expect(tables(w)).toEqual({ ghost: ['b'], measured: ['b'] })
        expect(w.emitted('update:nodes')).toBeFalsy()
        mouse('mouseup', 40, 40, 0)
        w.destroy()
    })
})
