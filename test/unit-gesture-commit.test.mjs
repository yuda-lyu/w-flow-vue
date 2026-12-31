/**
 * 拖曳與縮放放開時之寫回(契約 spec/流程_互動契約.md §5、§14.4、§18.4; 規則帳本 R6.2)。
 *
 * C1 手勢未放開期間宿主換入之節點與開始時不在同一層(有效之 parent 改變、所在之框不再展開, 或該節點已不存在)者:
 *    放開時一律取消——不寫回位置與寬高、不發 update:nodes 與 node-drag-stop、預覽還原; 同一層者照常寫回
 * C2 按下縮放把手而指標未移動即放開者, 或移動後回到開始處放開者, 視為沒有縮放: 不改寬高與位置、不發 update:nodes
 * C3 縮放寫回之 width、height 原無此鍵者為反應式之欄: 宿主以其計算之值隨之更新
 * C4 拖曳轉折點期間其連線換層(兩端之節點之層與開始時不同, 或連線已不存在)者: 放開時取消, 不寫回 points(與 C1 同因)
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import NodeWrapper from '../src/components/nodes/NodeWrapper.vue'
import EdgeWrapper from '../src/components/edges/EdgeWrapper.vue'

const tick = async (w, n = 3) => {
    for (let i = 0; i < n; i++) await w.vm.$nextTick()
}
const mountFlow = (opt) => mount(WFlowVue, { propsData: { opt: { width: 800, height: 600, fitViewOnInit: false, conns: [], ...opt } }, attachTo: document.body })
const nodeEl = (w, id) => w.element.querySelector(`.vue-flow__node[data-id="${id}"]`)
const nwOf = (w, id) => w.findAllComponents(NodeWrapper).wrappers.find(c => String(c.vm.node.id) === String(id))
const mouse = (type, x, y) => new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mouseup' ? 0 : 1, clientX: x, clientY: y })
const move = async (w, x, y) => {
    document.dispatchEvent(mouse('mousemove', x, y))
    await tick(w)
}
const release = async (w, x, y) => {
    document.dispatchEvent(mouse('mouseup', x, y))
    await tick(w)
}

let warnSpy, errSpy
beforeEach(() => {
    document.elementFromPoint = () => null
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
    errSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
    const errs = errSpy.mock.calls.map(c => String(c[0]))
    warnSpy.mockRestore()
    errSpy.mockRestore()
    expect(errs).toStrictEqual([])
})

describe('C1 放開時節點已換層或不存在', () => {
    const N = (id, x, y, extra) => ({ id, name: 'N' + id, position: { x, y }, width: 80, height: 40, ...(extra || {}) })
    //A、C 為最上層; P、Q 為展開之框, 各有子節點 K、M; R 不展開
    const base = () => [
        N('A', 100, 80), N('C', 100, 200), N('P', 300, 80), N('K', 20, 30, { parent: 'P' }), N('K2', 160, 30, { parent: 'P' }),
        N('Q', 300, 400), N('M', 20, 30, { parent: 'Q' }), N('R', 40, 400), N('S', 20, 30, { parent: 'R' }),
    ]
    const swap = (id, patch) => base().map(n => (n.id === id ? { ...n, ...patch } : n)).reverse()
    const without = (id) => base().filter(n => n.id !== id).reverse()
    const gestures = {
        拖曳: async (w, id) => {
            nodeEl(w, id).dispatchEvent(mouse('mousedown', 10, 10))
            await move(w, 40, 30)
        },
        多選拖曳: async (w, id) => {
            //另一成員與 id 同層, 由另一成員起拖
            const other = id === 'K' ? 'K2' : 'C'
            w.vm.setSelectedNodes([id, other])
            nodeEl(w, other).dispatchEvent(mouse('mousedown', 10, 10))
            await move(w, 40, 30)
            expect(Object.keys(w.vm.dragNodeStartPositions).sort()).toStrictEqual([id, other].sort())
        },
        縮放: async (w, id) => {
            nwOf(w, id).vm.onResizeStart(mouse('mousedown', 10, 10), 'top-left')
            await move(w, 40, 30)
        },
    }
    const run = async (gesture, id, next) => {
        const opt = { nodes: base() }
        const w = mountFlow(opt)
        await tick(w)
        w.vm.expandSubflow('P')
        w.vm.expandSubflow('Q')
        await tick(w)
        await gestures[gesture](w, id)
        expect(w.vm.dragPositions[id]).toBeTruthy() //前提: 手勢進行中且有預覽
        w.vm.opt.nodes = next
        await tick(w)
        const before = JSON.stringify(w.vm.opt.nodes)
        await release(w, 40, 30)
        const r = {
            unchanged: JSON.stringify(w.vm.opt.nodes) === before,
            updates: (w.emitted('update:nodes') || []).length,
            stops: (w.emitted('node-drag-stop') || []).length,
            gesture: w.vm.activeGesture,
            dragging: w.vm.isDraggingNode,
            ghosts: Object.keys(w.vm.dragPositions).filter(k => w.vm.dragPositions[k]),
        }
        //預覽還原: 各節點之位置與以同一資料新掛載者相同
        const f = mountFlow({ nodes: JSON.parse(JSON.stringify(w.vm.opt.nodes)) })
        await tick(f)
        for (const p of ['P', 'Q']) if (w.vm.getExpandedSubflowIds().includes(p)) f.vm.expandSubflow(p)
        await tick(f)
        const place = (x) => [...x.element.querySelectorAll('.vue-flow__node')].map(e => [e.getAttribute('data-id'), e.style.transform, e.style.width, e.style.height]).sort()
        r.preview = JSON.stringify(place(w)) === JSON.stringify(place(f))
        f.destroy()
        w.destroy()
        return r
    }
    const cancelled = { unchanged: true, updates: 0, stops: 0, gesture: null, dragging: false, ghosts: [], preview: true }
    const CHANGES = [
        ['最上層 → 展開之框', 'A', () => swap('A', { parent: 'P', position: { x: 200, y: 60 } })],
        ['最上層 → 未展開之節點', 'A', () => swap('A', { parent: 'R', position: { x: 200, y: 60 } })],
        ['框 → 最上層', 'K', () => swap('K', { parent: undefined, position: { x: 200, y: 60 } })],
        ['框 → 另一框', 'K', () => swap('K', { parent: 'Q', position: { x: 200, y: 60 } })],
        ['parent 不變而其框被宿主隱藏', 'K', () => swap('P', { hidden: true })],
        ['parent 所指之節點已移除', 'K', () => without('P')],
        ['節點已不存在', 'A', () => without('A')],
        ['框內之節點已不存在', 'K', () => without('K')],
    ]
    for (const g of Object.keys(gestures)) {
        test.each(CHANGES)(`${g}: %s → 取消`, async (_, id, next) => {
            expect(await run(g, id, next())).toStrictEqual(cancelled)
        })
    }
    //同一層之替換照常寫回(對照: 上列非因任何替換皆取消)
    const SAME = [
        ['最上層, 換入同層之新物件', 'A', () => swap('A', { name: 'A2' })],
        ['最上層, parent 懸空者仍為最上層', 'A', () => swap('A', { parent: 'none' })],
        ['最上層, 期間子流程全部移除(場景由有變無)', 'A', () => base().filter(n => n.parent === undefined).reverse()],
        ['框內, 換入同層之新物件', 'K', () => swap('K', { name: 'K-2' })],
    ]
    for (const g of Object.keys(gestures)) {
        test.each(SAME)(`${g}: %s → 照常寫回`, async (_, id, next) => {
            const r = await run(g, id, next())
            expect([r.unchanged, r.updates, r.gesture, r.ghosts, r.preview]).toStrictEqual([false, 1, null, [], true])
        })
    }
    test('parent 之數值與同字面之字串為同一層', async () => {
        const mk = (parent) => [N(1, 100, 80), N(2, 20, 30, { parent })]
        for (const g of ['拖曳', '縮放']) {
            const w = mountFlow({ nodes: mk(1) })
            await tick(w)
            w.vm.expandSubflow(1)
            await tick(w)
            await gestures[g](w, 2)
            w.vm.opt.nodes = mk('1')
            await tick(w)
            await release(w, 40, 30)
            expect([g, w.vm.opt.nodes[1].position]).toStrictEqual([g, { x: 50, y: 50 }])
            expect(w.emitted('update:nodes').length).toBe(1)
            w.destroy()
        }
    })
    test('取消後之手勢照常', async () => {
        const w = mountFlow({ nodes: base() })
        await tick(w)
        w.vm.expandSubflow('P')
        await tick(w)
        await gestures.拖曳(w, 'A')
        w.vm.opt.nodes = swap('A', { parent: 'P' })
        await tick(w)
        await release(w, 40, 30)
        await gestures.拖曳(w, 'C')
        await release(w, 40, 30)
        const c = w.vm.opt.nodes.find(n => n.id === 'C')
        expect(c.position).toStrictEqual({ x: 130, y: 220 })
        await gestures.縮放(w, 'C')
        await release(w, 40, 30)
        expect([c.position, c.width, c.height]).toStrictEqual([{ x: 160, y: 240 }, 50, 20])
        expect(w.emitted('update:nodes').length).toBe(2)
        w.destroy()
    })
})

describe('C2 按下縮放把手而指標未移動即放開', () => {
    const mk = (v) => {
        const n = { id: 'a', name: 'A', description: 'D', position: { x: '30', y: 40 } }
        if (v !== undefined) Object.assign(n, { width: v, height: v })
        return n
    }
    const start = async (v, opt) => {
        const w = mountFlow({ nodes: [mk(v)], ...(opt || {}) })
        await tick(w)
        const el = nodeEl(w, 'a')
        Object.defineProperty(el, 'offsetWidth', { value: 77, configurable: true })
        Object.defineProperty(el, 'offsetHeight', { value: 33, configurable: true })
        nwOf(w, 'a').vm.onResizeStart(mouse('mousedown', 10, 10), 'top-left')
        await tick(w)
        return w
    }
    const VALUES = [['未給', undefined], ['0', 0], ['null', null], ['空字串', ''], ['50%', '50%'], ['字串 200', '200'], ['100', 100], ['小數', 42.4]]
    const ENDS = {
        '放開': () => document.dispatchEvent(mouse('mouseup', 10, 10)),
        '同座標之 mousemove 後放開': () => {
            document.dispatchEvent(mouse('mousemove', 10, 10))
            document.dispatchEvent(mouse('mouseup', 10, 10))
        },
        '視窗失焦': () => window.dispatchEvent(new Event('blur')),
    }
    for (const k of Object.keys(ENDS)) {
        test.each(VALUES)(`${k}: 寬高為%s者, 宿主之資料不變且不發 update:nodes`, async (_, v) => {
            const w = await start(v)
            const before = JSON.stringify(mk(v))
            expect(w.vm.activeGesture).toBe('resize') //前提
            ENDS[k]()
            await tick(w)
            expect(JSON.stringify(w.vm.opt.nodes[0])).toBe(before)
            expect('width' in w.vm.opt.nodes[0]).toBe(v !== undefined)
            expect(w.emitted('update:nodes')).toBe(undefined)
            expect([w.vm.activeGesture, w.vm.dragPositions.a]).toStrictEqual([null, null])
            w.destroy()
        })
    }
    test('移動後回到起點放開者: 與開始時相同, 不寫回(寬高維持宿主原給之寫法), 預覽還原', async () => {
        const w = await start('50%')
        const before = JSON.stringify(w.vm.opt.nodes[0])
        await move(w, 30, 30)
        expect(w.vm.dragPositions.a || w.vm.nodeInternals.get('a')).toBeTruthy() //前提: 預覽已生效
        await move(w, 10, 10)
        await release(w, 10, 10)
        expect(JSON.stringify(w.vm.opt.nodes[0])).toBe(before)
        expect(w.emitted('update:nodes')).toBe(undefined)
        expect([w.vm.activeGesture, w.vm.dragPositions.a]).toStrictEqual([null, null])
        w.destroy()
    })
    test('只有一軸移動者為縮放', async () => {
        for (const [x, y, exp] of [[5, 10, [82, 33]], [10, 5, [77, 38]]]) {
            const w = await start(undefined)
            await move(w, x, y)
            await release(w, x, y)
            const n = w.vm.opt.nodes[0]
            expect([n.width, n.height]).toStrictEqual(exp)
            w.destroy()
        }
    })
    test('放開後資訊 popup 照常可編輯', async () => {
        const w = await start(100)
        expect(nwOf(w, 'a').vm.infoPopupEditable).toBe(false) //前提: 手勢期間關閉
        document.dispatchEvent(mouse('mouseup', 10, 10))
        await new Promise(resolve => setTimeout(resolve, 0))
        expect(nwOf(w, 'a').vm.infoPopupEditable).toBe(true)
        w.destroy()
    })
    test('按住期間節點之實際尺寸改變者: 放開後量測值為改變後之尺寸', async () => {
        const w = await start(undefined)
        const el = nodeEl(w, 'a')
        Object.defineProperty(el, 'offsetWidth', { value: 120, configurable: true })
        w.vm.$set(w.vm.opt.nodes[0], 'width', '120px')
        await tick(w)
        expect(w.vm.nodeInternals.get('a').width).toBe(120) //前提: 已回報
        document.dispatchEvent(mouse('mouseup', 10, 10))
        await tick(w)
        expect(w.vm.nodeInternals.get('a').width).toBe(120)
        w.destroy()
    })
})

describe('C1 C2 取消後之量測', () => {
    test('換層取消者: 節點之新尺寸恰為預覽之尺寸時, 量測值為新尺寸而非開始前之尺寸', async () => {
        const N = (id, x, extra) => ({ id, name: id, position: { x, y: 80 }, ...(extra || {}) })
        const w = mountFlow({ nodes: [N('A', 100, { width: '77px', height: '33px' }), N('P', 300), N('K', 20, { parent: 'P' })] })
        await tick(w)
        w.vm.expandSubflow('P')
        await tick(w)
        const el = nodeEl(w, 'A')
        const size = (x, y) => {
            Object.defineProperty(el, 'offsetWidth', { value: x, configurable: true })
            Object.defineProperty(el, 'offsetHeight', { value: y, configurable: true })
        }
        size(77, 33)
        nwOf(w, 'A').vm.reportDimensions()
        nwOf(w, 'A').vm.onResizeStart(mouse('mousedown', 10, 10), 'bottom-right')
        size(97, 43)
        await move(w, 30, 20)
        expect(w.vm.nodeInternals.get('A').width).toBe(97) //前提: 預覽之尺寸
        w.vm.opt.nodes = [N('A', 40, { width: '97px', height: '43px', parent: 'P' }), N('P', 300), N('K', 20, { parent: 'P' })]
        await tick(w)
        expect(nodeEl(w, 'A') === el).toBe(true) //前提: 沿用同一元件
        await release(w, 30, 20)
        const c = w.vm.nodeInternals.get('A')
        expect([c.width, c.height]).toStrictEqual([97, 43])
        w.destroy()
    })
})

describe('C4 拖曳轉折點期間其連線換層', () => {
    const N = (id, x, y, extra) => ({ id, name: id, position: { x, y }, width: 80, height: 40, ...(extra || {}) })
    //P、Q 為展開之框(各有其圖層, 依節點之次序); K1、K2 為連線之兩端. 換層後連線仍在同一圖層者沿用同一元件, 手勢續行至放開
    const mk = (parent, extra) => [
        N('P', 100, 60), N('Q', 100, 400), N('PX', 20, 20, { parent: 'P' }), N('QX', 60, 120, { parent: 'Q' }),
        N('K1', 20, 100, { parent, ...(extra || {}) }), N('K2', 260, 100, { parent }),
    ]
    const conns = () => [{ id: 'e', from: 'K1', to: 'K2', type: 'step', points: [[150, 60], [200, 160]] }]
    const run = async (next, nextConns) => {
        const w = mountFlow({ nodes: mk('P'), conns: conns() })
        await tick(w)
        w.vm.expandSubflow('P')
        w.vm.expandSubflow('Q')
        await tick(w)
        const ew = w.findAllComponents(EdgeWrapper).wrappers.find(c => c.vm.conn.id === 'e')
        ew.vm.onWaypointMouseDown(0, mouse('mousedown', 10, 10))
        await move(w, 40, 30)
        expect(w.vm.activeGesture).toBe('waypoint') //前提
        if (next) w.vm.opt.nodes = next
        if (nextConns) w.vm.opt.conns = nextConns
        await tick(w)
        await release(w, 40, 30)
        const c = w.vm.opt.conns.find(x => x.id === 'e')
        const r = { points: c && c.points, updates: (w.emitted('conn-settings-update') || []).length, gesture: w.vm.activeGesture }
        w.destroy()
        return r
    }
    const kept = { points: conns()[0].points, updates: 0, gesture: null }
    const written = { points: [[180, 80], [200, 160]], updates: 1, gesture: null }
    test.each([
        ['兩端移至另一框(圖層不同, 連線之元件重建)', () => [mk('Q')]],
        ['兩端移至另一框而節點之次序對調(圖層相同, 元件沿用)', () => [mk('Q').reverse()]],
        ['兩端移至最上層(疊在框上而上移至同一圖層, 元件沿用)', () => [mk(undefined)]],
        ['一端移至最上層(成為跨層而不畫)', () => [mk('P', { parent: undefined })]],
        ['連線改接另一框之節點而次序對調(元件沿用)', () => [[...mk('P'), N('Q2', 200, 20, { parent: 'Q' })].reverse(), [{ ...conns()[0], from: 'QX', to: 'Q2' }]]],
    ])('%s → 取消, 轉折點維持宿主之資料', async (_, next) => {
        expect(await run(...next())).toStrictEqual(kept)
    })
    test('連線已不存在 → 取消', async () => {
        expect(await run(null, [])).toStrictEqual({ points: undefined, updates: 0, gesture: null })
    })
    test.each([
        ['未替換', () => []],
        ['換入同層之新物件', () => [mk('P', { name: 'K1-2' }), conns()]],
    ])('對照: %s → 照常寫回', async (_, next) => {
        expect(await run(...next())).toStrictEqual(written)
    })
})

describe('C3 縮放寫回之寬高為反應式', () => {
    const Host = {
        components: { WFlowVue },
        data: () => ({ opt: { width: 800, height: 600, fitViewOnInit: false, conns: [], nodes: [{ id: 'a', name: 'A', position: { x: 0, y: 0 } }] } }),
        computed: {
            size() {
                const n = this.opt.nodes[0]
                return `${n.width} x ${n.height}`
            },
        },
        render(h) {
            return h('div', [h('p', { class: 'size' }, this.size), h(WFlowVue, { props: { opt: this.opt } })])
        },
    }
    test('原無 width、height 之鍵: 縮放後宿主之計算值與畫面更新, 其後直接改寫亦更新', async () => {
        const w = mount(Host, { attachTo: document.body })
        await tick(w)
        expect(w.find('.size').text()).toBe('undefined x undefined')
        const el = w.element.querySelector('.vue-flow__node')
        Object.defineProperty(el, 'offsetWidth', { value: 77, configurable: true })
        Object.defineProperty(el, 'offsetHeight', { value: 33, configurable: true })
        nwOf(w, 'a').vm.onResizeStart(mouse('mousedown', 0, 0), 'bottom-right')
        await move(w, 5, 5)
        await release(w, 5, 5)
        expect(w.vm.opt.nodes[0].width).toBe(82) //前提: 已寫回
        expect(w.find('.size').text()).toBe('82 x 38')
        w.vm.opt.nodes[0].width = 90
        w.vm.opt.nodes[0].height = 50
        await tick(w)
        expect(w.find('.size').text()).toBe('90 x 50')
        w.destroy()
    })
})
