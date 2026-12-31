/**
 * 節點與連線之資料欄位於元件之行為(契約 spec/流程_互動契約.md §4.1、§13、§17.5、§18.3、§18.4、§18.5; 規則帳本 R6.2、R6.3)。
 * 純函式之值域見 unit-data-fields.test.mjs; 本檔驗各元件確實經同一讀法, 以及寫回宿主資料之結果。
 *
 * F1 縮放起始尺寸: 只有正的有限數值為 px 尺寸, 其餘取量測值; 未移動即放開走取消路徑(整圖之行為見 unit-gesture-commit C2)
 * F2 位置: 字串座標之圖與同值數字座標之圖, 畫面、選取、拖曳、對齊格線、縮放之結果逐值相同; 未拖曳前宿主之資料不被改寫;
 *    拖曳與縮放寫回數字; 缺漏或無效之位置以 0 計而整圖照常顯示; opt.debug 為 true 時每實例告知一次, 不含節點之值
 * F3 彎度無效之連線照常顯示
 * F4 節點字級無效取 defNode, 再無則不寫樣式
 * F5 defOffset 0: 正式邊與建線草稿同取 0, 放開後之路徑與草稿一致
 * F6 倍率恆為正: 滾輪、捏合、按鈕、panToNode、動畫各入口; fitView、opt.zoom、setViewport 不低於 1e-100
 * F7 邊型非邊型名之字串者(繼承鍵名、陣列、物件)以 bezier 繪製; 格距 0 不畫背景圖樣
 */
import { mount } from '@vue/test-utils'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import WFlowVue from '../src/components/WFlowVue.vue'
import NodeWrapper from '../src/components/nodes/NodeWrapper.vue'
import BackgroundLayer from '../src/components/canvas/BackgroundLayer.vue'
import FlowCanvas from '../src/components/canvas/FlowCanvas.vue'
import ConnSettingsForm from '../src/components/ui/ConnSettingsForm.vue'
import SettingsSelect from '../src/components/ui/SettingsSelect.vue'

const tick = async (w, n = 3) => {
    for (let i = 0; i < n; i++) await w.vm.$nextTick()
}
const mountFlow = (opt) => mount(WFlowVue, { propsData: { opt: { width: 800, height: 600, fitViewOnInit: false, conns: [], ...opt } }, attachTo: document.body })
const nodeEl = (w, id) => w.element.querySelector(`.vue-flow__node[data-id="${id}"]`)
const edgeD = (w, id) => w.element.querySelector(`.vue-flow__edge[data-id="${id}"] path`).getAttribute('d')
const mouse = (type, x, y, extra) => new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mouseup' ? 0 : 1, clientX: x, clientY: y, ...(extra || {}) })
//以真實事件拖曳節點: 按下於節點, 移動與放開於 document
const drag = async (w, id, dx, dy) => {
    nodeEl(w, id).dispatchEvent(mouse('mousedown', 10, 10))
    document.dispatchEvent(mouse('mousemove', 10 + dx, 10 + dy))
    await tick(w)
    document.dispatchEvent(mouse('mouseup', 10 + dx, 10 + dy))
    await tick(w)
}
const nwOf = (w, id) => w.findAllComponents(NodeWrapper).wrappers.find(c => c.vm.node.id === id)
//縮放: 自右下角把手移動(手勢開始後之移動與放開皆為 document 事件)
const resize = async (w, id, dx, dy) => {
    nwOf(w, id).vm.onResizeStart(mouse('mousedown', 0, 0), 'bottom-right')
    if (dx !== 0 || dy !== 0) document.dispatchEvent(mouse('mousemove', dx, dy))
    await tick(w)
    document.dispatchEvent(mouse('mouseup', dx, dy))
    await tick(w)
}

let warnSpy, errSpy
beforeEach(() => {
    document.elementFromPoint = () => null
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
    errSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
    //元件渲染之錯誤由 Vue 以 console.error 輸出: 任何一案皆不得有
    const errs = errSpy.mock.calls.map(c => String(c[0]))
    warnSpy.mockRestore()
    errSpy.mockRestore()
    expect(errs).toStrictEqual([])
})

describe('F1 縮放起始尺寸', () => {
    //量測值 77 × 33; 拖 (+5, +5); 下限 10 px
    const run = (v, dx, dy) => {
        const w = mount(NodeWrapper, { propsData: { node: { id: 'a', name: 'A', position: { x: 10, y: 20 }, width: v, height: v }, selected: true } })
        Object.defineProperty(w.vm.$el, 'offsetWidth', { value: 77, configurable: true })
        Object.defineProperty(w.vm.$el, 'offsetHeight', { value: 33, configurable: true })
        w.vm.onResizeStart(mouse('mousedown', 0, 0), 'bottom-right')
        if (dx || dy) document.dispatchEvent(mouse('mousemove', dx, dy))
        document.dispatchEvent(mouse('mouseup', dx, dy))
        const p = w.emitted()['node-resize-end'][0][0]
        w.destroy()
        return { width: p.width, height: p.height, x: p.x, y: p.y }
    }
    test.each([
        ['未給', undefined], ['null', null], ['空字串', ''], ['空白字串', ' '], ['abc', 'abc'], ['64px', '64px'], ['14px', '14px'], ['50%', '50%'],
        ['0x10', '0x10'], ['字串 100', '100'], ['字串 200', '200'], ['0', 0], ['-0', -0], ['負數', -5], ['NaN', NaN], ['Infinity', Infinity],
        ['true', true], ['空陣列', []], ['物件', {}],
    ])('%s: 起始尺寸取量測值', (_, v) => {
        expect(run(v, 5, 5)).toStrictEqual({ width: 82, height: 38, x: 10, y: 20 })
    })
    test('正的有限數值: 起始尺寸即該值', () => {
        expect(run(100, 5, 5)).toStrictEqual({ width: 105, height: 105, x: 10, y: 20 })
        expect(run(42.4, 5, 5)).toStrictEqual({ width: 47, height: 47, x: 10, y: 20 }) //縮放之結果取整數 px
    })
    test.each([['50%', '50%'], ['字串 200', '200'], ['100', 100], ['0', 0], ['未給', undefined]])('未移動即放開: 寬高為%s者走取消路徑, 不送出尺寸', (_, v) => {
        const w = mount(NodeWrapper, { propsData: { node: { id: 'a', name: 'A', position: { x: 10, y: 20 }, width: v, height: v }, selected: true } })
        w.vm.onResizeStart(mouse('mousedown', 0, 0), 'bottom-right')
        document.dispatchEvent(mouse('mouseup', 0, 0))
        expect([w.emitted()['node-resize'], w.emitted()['node-resize-end']]).toStrictEqual([undefined, undefined])
        expect(w.emitted()['node-resize-cancel']).toStrictEqual([[{ nodeId: 'a' }]])
        w.destroy()
    })
    test('整圖: CSS 長度之節點縮放後寫回正的有限數值; 位置字串寫回數字', async () => {
        const opt = { nodes: [{ id: 'a', name: 'A', position: { x: '30', y: '40' }, width: '64px', height: '50%' }] }
        const w = mountFlow(opt)
        await tick(w)
        const el = nodeEl(w, 'a')
        Object.defineProperty(el, 'offsetWidth', { value: 64, configurable: true })
        Object.defineProperty(el, 'offsetHeight', { value: 44, configurable: true })
        await resize(w, 'a', 15, 6)
        expect(opt.nodes[0].width).toBe(79)
        expect(opt.nodes[0].height).toBe(50)
        expect(opt.nodes[0].position.x).toBe(30)
        expect(opt.nodes[0].position.y).toBe(40)
        w.destroy()
    })
})

describe('F2 位置: 字串座標與數字座標', () => {
    //位置逐筆相異, 含負值、小數、零; 含子流程(P 之子 K、M)與群組(G: Q、R), 四種邊型與有轉折點者
    const XY = { A: [0, 0], B: [420.5, 60], P: [100, 200], K: [20, 30], M: [240, 90], Q: [-260, 320], R: [-250.25, 420], S: [640, 300] }
    const mk = (cast) => ({
        nodes: Object.keys(XY).map((id, i) => ({
            id,
            name: 'N' + id,
            position: { x: cast(XY[id][0]), y: cast(XY[id][1]) },
            width: 100 + i,
            height: 40 + i,
            ...(id === 'K' || id === 'M' ? { parent: 'P' } : {}),
        })),
        conns: [
            { id: 'c1', from: 'A', to: 'B', type: 'step', markerTo: 'arrow' },
            { id: 'c2', from: 'A', to: 'P', type: 'bezier', name: 'L2' },
            { id: 'c3', from: 'K', to: 'M', type: 'smoothstep' },
            { id: 'c4', from: 'Q', to: 'R', type: 'straight' },
            { id: 'c5', from: 'B', to: 'S', type: 'step', points: [[600, 150]] },
            { id: 'c6', from: 'Q', to: 'S', type: 'step' },
        ],
        groups: [{ id: 'G', name: 'Grp', nodeIds: ['Q', 'R'] }],
        platformBackgroundPattern: 'dots',
    })
    //畫面(HTML 含節點之 transform、路徑、框、群組外框、視口); 各實例之識別碼以固定字串代之
    const dump = (w) => w.html().split(w.vm.flowId).join('FLOW').replace(/vf-clip-\d+/g, 'vf-clip').replace(/vue-flow__mk-\d+--/g, 'vue-flow__mk-')
    const positions = (opt) => opt.nodes.map(n => [n.id, n.position.x, n.position.y])

    test('各步驟之畫面、範圍與選取逐值相同; 未拖曳前宿主之資料不被改寫', async () => {
        const [so, no] = [mk(String), mk(Number)]
        const before = JSON.stringify(so.nodes)
        const [s, d] = [mountFlow(so), mountFlow(no)]
        await tick(s)
        await tick(d)
        const same = async (label) => {
            await tick(s)
            await tick(d)
            const h = dump(d)
            expect([label, dump(s) === h, /NaN|undefinedpx/.test(h)]).toStrictEqual([label, true, false])
            expect(s.vm.viewport).toStrictEqual(d.vm.viewport)
        }
        const both = (f) => [f(s), f(d)]
        expect(dump(d).includes('translate(420.5px, 60px)')).toBe(true) //前提: 畫面確含座標
        await same('初始')
        both(w => w.vm.fitView(20, { duration: 0 }))
        await same('全圖範圍(fitView)')
        expect(d.vm.viewport.zoom).not.toBe(1) //前提: fitView 確有作用
        both(w => w.vm.expandSubflow('P'))
        await same('展開子流程')
        expect(d.vm.subflowScene.frames.size).toBe(1)
        both(w => w.vm.collapseGroup('G'))
        await same('收合群組')
        both(w => w.vm.expandGroup('G'))
        both(w => w.vm.panToNode('K', { duration: 0, zoom: 1 }))
        await same('移至節點')
        //框選: 螢幕框涵蓋 A、B 之左上部分
        both(w => {
            w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
            w.vm.startSelection({ clientX: 5, clientY: 5 })
            w.vm.doSelection({ clientX: 430, clientY: 80 })
            return w.vm.endSelection()
        })
        await same('框選')
        expect([...s.vm.selectedNodes]).toStrictEqual([...d.vm.selectedNodes])
        expect([...d.vm.selectedNodes]).toStrictEqual(['A', 'B'])
        //至此未拖曳亦未縮放: 宿主之字串原樣
        expect(JSON.stringify(so.nodes)).toBe(before)
        //整組拖曳(A、B 已選取)
        for (const w of [s, d]) await drag(w, 'A', 33, 17)
        await same('拖曳')
        expect(positions(no).slice(0, 2)).toStrictEqual([['A', 33, 17], ['B', 453.5, 77]])
        expect(positions(so).slice(0, 2)).toStrictEqual([['A', 33, 17], ['B', 453.5, 77]])
        //未拖曳之節點不改寫
        expect(so.nodes[7].position).toStrictEqual({ x: '640', y: '300' })
        //框內之節點拖曳(畫面座標換回資料座標)與縮放
        both(w => w.vm.clearSelection())
        for (const w of [s, d]) await drag(w, 'K', 12, 9)
        await same('拖曳框內之節點')
        expect(positions(so)[3]).toStrictEqual(positions(no)[3])
        expect(positions(no)[3]).toStrictEqual(['K', 32, 39])
        for (const w of [s, d]) await resize(w, 'S', 20, 10)
        await same('縮放')
        expect(so.nodes[7]).toStrictEqual(no.nodes[7])
        expect(no.nodes[7].width).toBe(127)
        s.destroy()
        d.destroy()
    })
    test('對齊格線之拖曳: 字串座標之結果為格線上之數字', async () => {
        const run = async (cast) => {
            const opt = { ...mk(cast), snapToGrid: true, snapGridSize: 25 }
            const w = mountFlow(opt)
            await tick(w)
            await drag(w, 'S', 33, 17)
            const p = { ...opt.nodes[7].position }
            const t = nodeEl(w, 'S').style.transform
            w.destroy()
            return { p, t }
        }
        const r = await run(String)
        //640 + 33 = 673 → 675; 300 + 17 = 317 → 325
        expect(r).toStrictEqual({ p: { x: 675, y: 325 }, t: 'translate(675px, 325px)' })
        expect(await run(Number)).toStrictEqual(r)
    })
})

describe('F2 位置: 缺漏與無效', () => {
    test.each([
        ['未給', undefined], ['null', null], ['字串', 'abc'], ['數值', 5], ['空陣列', []], ['空物件', {}], ['兩軸無效', { x: 'abc', y: NaN }],
    ])('position 為%s: 以 (0, 0) 顯示, 其餘節點與連線照常; 拖曳後寫回數字', async (_, position) => {
        const opt = {
            nodes: [{ id: 'a', name: 'A', position, width: 100, height: 40 }, { id: 'b', name: 'B', position: { x: 300, y: 200 }, width: 100, height: 40 }],
            conns: [{ id: 'c', from: 'a', to: 'b', type: 'straight', fromPosition: 'right', toPosition: 'left' }],
        }
        const w = mountFlow(opt)
        await tick(w)
        expect(w.element.querySelectorAll('.vue-flow__node').length).toBe(2)
        expect(nodeEl(w, 'a').style.transform).toBe('translate(0px, 0px)')
        expect(edgeD(w, 'c')).toBe('M 100,20 L 300,220')
        await drag(w, 'a', 30, 20)
        expect(opt.nodes[0].position.x).toBe(30)
        expect(opt.nodes[0].position.y).toBe(20)
        expect(Array.isArray(opt.nodes[0].position)).toBe(false)
        expect(nodeEl(w, 'a').style.transform).toBe('translate(30px, 20px)')
        //寫回之欄為反應式: 宿主其後改值, 畫面隨之
        opt.nodes[0].position.x = 77
        opt.nodes[0].position.y = 88
        await tick(w)
        expect(nodeEl(w, 'a').style.transform).toBe('translate(77px, 88px)')
        w.destroy()
    })
    test('只缺一軸者: 就地補寫, 物件參照不變', async () => {
        const position = { x: '7' }
        const opt = { nodes: [{ id: 'a', name: 'A', position, width: 100, height: 40 }] }
        const w = mountFlow(opt)
        await tick(w)
        expect(nodeEl(w, 'a').style.transform).toBe('translate(7px, 0px)')
        await drag(w, 'a', 30, 20)
        expect(opt.nodes[0].position === position).toBe(true)
        expect([position.x, position.y]).toStrictEqual([37, 20])
        opt.nodes[0].position.y = 55
        await tick(w)
        expect(nodeEl(w, 'a').style.transform).toBe('translate(37px, 55px)')
        w.destroy()
    })
    test.each([['未給', undefined], ['null', null], ['數值', 5], ['空物件', {}]])('position 為%s: 縮放後寫回數字', async (_, position) => {
        const opt = { nodes: [{ id: 'a', name: 'A', position, width: 100, height: 40 }] }
        const w = mountFlow(opt)
        await tick(w)
        await resize(w, 'a', 15, 6)
        expect([opt.nodes[0].width, opt.nodes[0].height]).toStrictEqual([115, 46])
        expect([opt.nodes[0].position.x, opt.nodes[0].position.y]).toStrictEqual([0, 0])
        w.destroy()
    })
    test.each([['未給', undefined, [30, 20]], ['字串座標', { x: '7', y: '9' }, [37, 29]]])('不可選取之圖直接拖曳(拖曳前不選取): position 為%s', async (_, position, expected) => {
        const opt = { nodes: [{ id: 'a', name: 'A', position, width: 100, height: 40 }], elementsSelectable: false }
        const w = mountFlow(opt)
        await tick(w)
        await drag(w, 'a', 30, 20)
        expect([...w.vm.selectedNodes]).toStrictEqual([]) //前提: 起點不經選取集合取得
        expect([opt.nodes[0].position.x, opt.nodes[0].position.y]).toStrictEqual(expected)
        w.destroy()
    })
    test.each([['未給', undefined, { x: 0, y: 0 }], ['字串座標', { x: '300', y: '200' }, { x: 300, y: 200 }]])('panToNode 與展開之框之裁切範圍: position 為%s者同其有效值', async (_, position, same) => {
        const run = async (p) => {
            //d 甚寬: 裁切之大矩形之半邊長由它決定(下限 1000000 之外), 漏計即不同
            const w = mountFlow({ nodes: [{ id: 'd', name: 'D', position: p, width: 3000000, height: 40 }, { id: 'P', name: 'P', position: { x: 10, y: 300 }, width: 120, height: 40 }, { id: 'K', name: 'K', parent: 'P', position: { x: 0, y: 0 }, width: 100, height: 40 }] })
            await tick(w)
            w.vm.expandSubflow('P')
            await tick(w)
            const ok = w.vm.panToNode('d', { duration: 0, zoom: 0.5 })
            await tick(w)
            const r = { ok, vp: { ...w.vm.viewport }, bound: w.vm.frameClipBound }
            w.destroy()
            return r
        }
        const r = await run(same)
        //容器 800 × 600: 節點中心移至 (400, 300)
        expect(r.vp).toStrictEqual({ x: 400 - (same.x + 1500000) * 0.5, y: 300 - (same.y + 20) * 0.5, zoom: 0.5 })
        expect(r.bound >= 3000000).toBe(true)
        expect(await run(position)).toStrictEqual(r)
    })
    test('缺 position 之節點計入全圖範圍與群組外框', async () => {
        const nodes = (p) => [{ id: 'a', name: 'A', ...p, width: 100, height: 40 }, { id: 'b', name: 'B', position: { x: 300, y: 200 }, width: 100, height: 40 }]
        const run = async (p) => {
            const w = mountFlow({ nodes: nodes(p), groups: [{ id: 'G', name: 'Grp', nodeIds: ['a', 'b'] }] })
            await tick(w)
            w.vm.fitView(20, { duration: 0 })
            await tick(w)
            const el = w.element.querySelector('.vue-flow__group-outline[data-group-id="G"]')
            const r = { box: ['x', 'y', 'width', 'height'].map(k => Number(el.getAttribute(k))), vp: { ...w.vm.viewport } }
            w.destroy()
            return r
        }
        const r = await run({ position: { x: 0, y: 0 } })
        //外框涵蓋兩成員(0,0)～(400,240): 左上不大於 0、右下不小於成員之右下
        expect(r.box[0] <= 0 && r.box[1] <= 0 && r.box[0] + r.box[2] >= 400 && r.box[1] + r.box[3] >= 240).toBe(true)
        expect(await run({})).toStrictEqual(r)
        expect(Number.isFinite(r.vp.zoom)).toBe(true)
    })
})

describe('F2 位置: opt.debug 之告知', () => {
    const MSG = '[w-flow-vue opt] invalid node.position.x, node.position.y: must be a number, using default 0 (nodes: 2)'
    const nodes = () => [
        { id: 'secret-id-1', name: 'A', position: { x: 'secret-x', y: 5 } },
        { id: 'secret-id-2', name: 'B' },
        { id: 'c', name: 'C', position: { x: '10', y: 20 } },
    ]
    const posWarns = (calls) => calls.map(c => String(c[0])).filter(m => m.includes('node.position'))

    test('debug 為 true: 每實例經 console.warn 告知一次, 只寫節點數與欄名; 重繪與增減節點不再告知', async () => {
        const opt = { debug: true, nodes: nodes() }
        const w = mountFlow(opt)
        await tick(w)
        expect(posWarns(warnSpy.mock.calls)).toStrictEqual([MSG])
        w.vm.opt.nodes.push({ id: 'd', name: 'D' })
        await tick(w)
        w.setProps({ opt: { ...w.vm.opt, nodes: nodes() } })
        await tick(w)
        expect(posWarns(warnSpy.mock.calls)).toStrictEqual([MSG])
        w.destroy()
        //另一實例再告知一次
        const w2 = mountFlow({ debug: true, nodes: nodes() })
        await tick(w2)
        expect(posWarns(warnSpy.mock.calls)).toStrictEqual([MSG, MSG])
        w2.destroy()
    })
    test('起初有效、其後變為無效者亦告知', async () => {
        const opt = { debug: true, nodes: [{ id: 'a', name: 'A', position: { x: 1, y: 2 } }] }
        const w = mountFlow(opt)
        await tick(w)
        expect(posWarns(warnSpy.mock.calls)).toStrictEqual([])
        opt.nodes[0].position.y = 'abc'
        await tick(w)
        expect(posWarns(warnSpy.mock.calls)).toStrictEqual(['[w-flow-vue opt] invalid node.position.y: must be a number, using default 0 (nodes: 1)'])
        w.destroy()
    })
    test('有 opt.funLog 者經 funLog, 不出 console', async () => {
        const got = []
        const w = mountFlow({ debug: true, nodes: nodes(), funLog: (msg, info) => got.push([msg, info]) })
        await tick(w)
        expect(got.filter(g => g[0].includes('node.position'))).toStrictEqual([[MSG, { fn: 'w-flow-vue opt', reason: 'invalid', key: 'nodes' }]])
        expect(posWarns(warnSpy.mock.calls)).toStrictEqual([])
        w.destroy()
    })
    test.each([
        ['拋錯', () => {
            throw new Error('host')
        }],
        ['回傳被拒絕之 promise', () => Promise.reject(new Error('host'))],
    ])('funLog %s: 不影響顯示', async (_, funLog) => {
        const unhandled = []
        const onUnhandled = (e) => unhandled.push(String(e))
        process.on('unhandledRejection', onUnhandled)
        const w = mountFlow({ debug: true, nodes: nodes(), funLog })
        await tick(w)
        expect(w.element.querySelectorAll('.vue-flow__node').length).toBe(3)
        //unhandledRejection 於微任務清空後發出: 讓出一次巨集任務
        await new Promise(resolve => setTimeout(resolve, 0))
        process.removeListener('unhandledRejection', onUnhandled)
        expect(unhandled).toStrictEqual([])
        w.destroy()
    })
    test.each([['未給', undefined], ['false', false], ['字串 true', 'true'], ['1', 1]])('debug 為%s: 不告知', async (_, debug) => {
        const w = mountFlow({ debug, nodes: nodes() })
        await tick(w)
        expect(posWarns(warnSpy.mock.calls)).toStrictEqual([])
        w.destroy()
    })
    test('位置皆有效(含數字字串): 不告知', async () => {
        const w = mountFlow({ debug: true, nodes: [{ id: 'a', name: 'A', position: { x: '-1.5', y: 0 } }] })
        await tick(w)
        expect(posWarns(warnSpy.mock.calls)).toStrictEqual([])
        w.destroy()
    })
})

describe('F3 F4 F7 整圖: 無效之彎度、字級、邊型', () => {
    const nodes = (extra) => [
        { id: 'a', name: 'A', position: { x: 0, y: 0 }, width: 100, height: 40, ...(extra || {}) },
        { id: 'b', name: 'B', position: { x: 300, y: 400 }, width: 100, height: 40 },
    ]
    const conn = (extra) => [{ id: 'c', from: 'a', to: 'b', fromPosition: 'bottom', toPosition: 'top', type: 'bezier', ...extra }]
    const dOf = async (extra, more) => {
        const w = mountFlow({ nodes: nodes(), conns: conn(extra), ...(more || {}) })
        await tick(w)
        const d = edgeD(w, 'c')
        w.destroy()
        return d
    }
    test.each([['null', null], ['空字串', ''], ['空白字串', ' '], ['abc', 'abc'], ['14px', '14px'], ['0x10', '0x10'], ['NaN', NaN], ['Infinity', Infinity], ['true', true], ['空陣列', []], ['物件', {}]])('彎度 %s: 同未給', async (_, curvature) => {
        const d = await dOf({})
        expect(/NaN|Infinity/.test(d)).toBe(false)
        expect(await dOf({ curvature })).toBe(d)
    })
    test('彎度為數字字串者同該數值, 與未給不同', async () => {
        expect(await dOf({ curvature: '0.6' })).toBe(await dOf({ curvature: 0.6 }))
        expect(await dOf({ curvature: '0.6' })).not.toBe(await dOf({}))
    })
    test.each([['constructor'], ['toString'], ['__proto__'], ['hasOwnProperty'], ['valueOf']])('邊型 %s: 視為未知邊型, 以 bezier 顯示', async (type) => {
        const d = await dOf({ type: 'bezier' })
        expect(await dOf({ type })).toBe(d)
    })
    test.each([['陣列 [step]', ['step']], ['物件', {}], ['toString 為 null 之物件', { toString: null }], ['數值', 5]])('邊型為%s: 不拋錯, 以 bezier 顯示; 設定表單顯示 bezier', async (_, type) => {
        const w = mountFlow({ nodes: nodes(), conns: conn({ type }), defConnType: 'step' })
        await tick(w)
        expect(edgeD(w, 'c')).toBe(await dOf({ type: 'bezier' }))
        expect(w.element.querySelector('.vue-flow__edge[data-id="c"]').getAttribute('class')).toMatch(/ vue-flow__edge-bezier( |$)/)
        const f = mount(ConnSettingsForm, { propsData: { conn: conn({ type })[0], defConn: { type: 'step' } } })
        expect(f.findAllComponents(SettingsSelect).at(0).props('value')).toBe('bezier')
        f.destroy()
        w.destroy()
    })
    test.each([
        ['14px', '14px', '13px'], ['空白字串', ' ', '13px'], ['abc', 'abc', '13px'], ['負數', -5, '13px'], ['true', true, '13px'], ['物件', {}, '13px'],
        ['Infinity', Infinity, '13px'], ['0', 0, '13px'], ['null', null, '13px'], ['字串 18', '18', '18px'], ['18', 18, '18px'], ['小數', 9.5, '9.5px'],
    ])('節點字級 %s', async (_, fontSize, exp) => {
        const w = mountFlow({ nodes: nodes({ fontSize }), defNodeFontSize: 13 })
        await tick(w)
        expect(nwOf(w, 'a').vm.wrapperStyle.fontSize).toBe(exp)
        w.destroy()
    })
    test('節點字級兩層皆無效: 不寫樣式', () => {
        const w = mount(NodeWrapper, { propsData: { node: nodes({ fontSize: 'abc' })[0], defNode: { fontSize: '12px' } } })
        expect('fontSize' in w.vm.wrapperStyle).toBe(false)
        w.destroy()
    })
})

describe('F5 出入段長 0', () => {
    const nodes = () => [
        { id: 'a', name: 'A', position: { x: 0, y: 0 }, width: 100, height: 40 },
        { id: 'b', name: 'B', position: { x: 200, y: 200 }, width: 100, height: 40 },
    ]
    test.each([
        [0, 'M 50,0 L 300,0 L 300,220'],
        ['0', 'M 50,0 L 300,0 L 300,220'],
        [24, 'M 50,0 L 50,-24 L 324,-24 L 324,220 L 300,220'],
        ['abc', 'M 50,0 L 50,-24 L 324,-24 L 324,220 L 300,220'],
    ])('opt.defOffset 為 %p: 建線草稿與放開後之路徑一致', async (defOffset, exp) => {
        const opt = { nodes: nodes(), conns: [], defOffset, defConnType: 'step', defConnCreatingType: 'step' }
        const w = mountFlow(opt)
        await tick(w)
        nodeEl(w, 'a').querySelector('.vue-flow__handle--top').dispatchEvent(mouse('mousedown', 50, 0))
        const target = nodeEl(w, 'b').querySelector('.vue-flow__handle--right')
        document.elementFromPoint = () => target
        document.dispatchEvent(mouse('mousemove', 300, 220))
        await tick(w)
        const draft = w.element.querySelector('.vue-flow__connection-line path').getAttribute('d')
        expect(draft).toBe(exp)
        document.dispatchEvent(mouse('mouseup', 300, 220))
        await tick(w)
        expect(w.vm.conns.length).toBe(1)
        expect(edgeD(w, w.vm.conns[0].id)).toBe(draft)
        w.destroy()
    })
    test('有階層(群組)之場景: 0 與 24 之避障路徑不同, 皆無非有限值', async () => {
        const run = async (defOffset) => {
            const w = mountFlow({
                nodes: [
                    { id: 'a', name: 'A', position: { x: 0, y: 0 }, width: 100, height: 40 },
                    { id: 'b', name: 'B', position: { x: 500, y: 10 }, width: 100, height: 40 },
                    { id: 'm', name: 'M', position: { x: 200, y: -10 }, width: 60, height: 70 },
                    { id: 'q', name: 'Q', position: { x: 0, y: 400 }, width: 100, height: 40 },
                ],
                conns: [{ id: 'c', from: 'a', to: 'b', type: 'step', fromPosition: 'right', toPosition: 'left' }],
                groups: [{ id: 'G', name: 'Grp', nodeIds: ['q'] }],
                defOffset,
            })
            await tick(w)
            const d = edgeD(w, 'c')
            w.destroy()
            return d
        }
        const d0 = await run(0)
        const d24 = await run(24)
        expect(d0).toBe('M 100,20 L 200,20 L 200,-10 L 500,-10 L 500,30')
        expect(d24).toBe('M 100,20 L 188,20 L 188,72 L 476,72 L 476,30 L 500,30')
    })
})

describe('F6 倍率恆為正', () => {
    const one = () => [{ id: 'a', name: 'A', position: { x: 0, y: 0 }, width: 100, height: 40 }]
    const finiteVp = (vp) => Number.isFinite(vp.x) && Number.isFinite(vp.y) && Number.isFinite(vp.zoom) && vp.zoom > 0
    const wheel = (w, deltaY) => w.vm.onCanvasWheel({ clientX: 100, clientY: 60, deltaY, preventDefault() {} })

    test.each([[1000], [-1000], [100000], [-100000]])('滾輪滾動量 %d 連續 200 次後反向 200 次: 每一步皆為有限數值且倍率為正', async (delta) => {
        const w = mountFlow({ nodes: one(), zoomMin: 0, zoomMax: 2 })
        await tick(w)
        const bad = []
        const zooms = []
        for (let i = 0; i < 400; i++) {
            wheel(w, i < 200 ? delta : -delta)
            const vp = w.vm.viewport
            if (!finiteVp(vp)) bad.push([i, vp.x, vp.y, vp.zoom])
            zooms.push(vp.zoom)
        }
        expect(bad).toStrictEqual([])
        //向下滾到下限, 反向後回到上限(可復原); 向上滾先到上限
        expect(Math.min(...zooms)).toBe(1e-6)
        expect(Math.max(...zooms)).toBe(2)
        w.destroy()
    })
    test('真實之 wheel 事件: zoomMin 0 時畫面不含 NaN', async () => {
        const w = mountFlow({ nodes: one(), zoomMin: 0, platformBackgroundPattern: 'dots' })
        await tick(w)
        const cv = w.findComponent(FlowCanvas).element
        for (const dy of [100000, 100000, -100000]) {
            cv.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: dy, clientX: 50, clientY: 50 }))
            await tick(w)
            expect(/NaN/.test(w.html())).toBe(false)
        }
        expect(w.emitted('viewport-change').length).toBe(3)
        expect(finiteVp(w.vm.viewport)).toBe(true)
        w.destroy()
    })
    test('捏合、縮放按鈕: 縮到下限後可復原', async () => {
        const w = mountFlow({ nodes: one(), zoomMin: 0 })
        await tick(w)
        for (let i = 0; i < 5; i++) w.vm.onCanvasPinch({ scale: 1e-300, clientX: 100, clientY: 60 })
        expect(w.vm.viewport.zoom).toBe(1e-6)
        w.vm.onCanvasPinch({ scale: 1e9, clientX: 100, clientY: 60 })
        expect(w.vm.viewport.zoom).toBe(2)
        for (let i = 0; i < 200; i++) w.vm.zoomOut()
        expect(w.vm.viewport.zoom).toBe(1e-6)
        w.vm.zoomIn()
        expect(w.vm.viewport.zoom).toBeCloseTo(1.2e-6, 12)
        expect(finiteVp(w.vm.viewport)).toBe(true)
        w.destroy()
    })
    test('zoomMin 大於 0 者: 下界照舊為 zoomMin', async () => {
        const w = mountFlow({ nodes: one(), zoomMin: 0.25 })
        await tick(w)
        wheel(w, 100000)
        expect(w.vm.viewport.zoom).toBe(0.25)
        w.destroy()
    })
    test('panToNode 之明示倍率: 過小者夾至下限, 其餘照用(不受 zoomMin、zoomMax 限制)', async () => {
        const w = mountFlow({ nodes: one(), zoomMin: 0.5, zoomMax: 2 })
        await tick(w)
        const zoomTo = (zoom) => {
            w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
            w.vm.panToNode('a', { zoom, duration: 0 })
            return w.vm.viewport.zoom
        }
        expect([zoomTo(1e-300), zoomTo(1e-6), zoomTo(0.1), zoomTo(5)]).toStrictEqual([1e-6, 1e-6, 0.1, 5])
        w.vm.panToNode('a', { zoom: 5e-324, duration: 0 })
        wheel(w, -1000)
        expect(finiteVp(w.vm.viewport)).toBe(true)
        w.destroy()
    })
    test('panToNode: 當前倍率低於下限時, 明給之倍率仍夾至下限; 未給或無效者維持當前倍率', async () => {
        const w = mountFlow({ nodes: one(), zoomMin: 0.5, zoomMax: 2 })
        await tick(w)
        const zoomTo = (current, opt) => {
            w.vm.setViewport({ x: 0, y: 0, zoom: current })
            w.vm.panToNode('a', { duration: 0, ...opt })
            return w.vm.viewport.zoom
        }
        for (const zoom of [5e-7, 1e-9, 1e-8, '1e-9', 5e-324]) expect([zoom, zoomTo(1e-8, { zoom })]).toStrictEqual([zoom, 1e-6])
        expect([zoomTo(1e-8, { zoom: 1e-6 }), zoomTo(1e-8, { zoom: 2e-6 }), zoomTo(1e-8, { zoom: '0.3' })]).toStrictEqual([1e-6, 2e-6, 0.3])
        expect(zoomTo(1e-8, {})).toBe(1e-8)
        for (const zoom of [undefined, null, 0, -1, 'abc', NaN, Infinity]) expect([zoom, zoomTo(1e-8, { zoom })]).toStrictEqual([zoom, 1e-8])
        w.destroy()
    })
    test('panToNode 之 opt.debug 為 true 時, 無效之倍率告知一次: 載明範圍與所取之值, 不含傳入之值', async () => {
        getOptReader.resetWarned()
        const w = mountFlow({ nodes: one() })
        await tick(w)
        warnSpy.mockClear()
        w.vm.panToNode('a', { zoom: 'abc', duration: 0, debug: true })
        expect(warnSpy.mock.calls).toStrictEqual([['[w-flow-vue panToNode] invalid opt.zoom: must be a positive number, using default the current zoom']])
        w.destroy()
    })
    test('倍率小於 1e-100 者以其計: fitView、opt.zoom、setViewport; 其後放大恆能前進', async () => {
        const entries = {
            'fitView': (w) => w.vm.fitView(0, { maxZoom: Number.MIN_VALUE }),
            'fitView 動畫之末': async (w) => {
                w.vm.fitView(0, { maxZoom: Number.MIN_VALUE, duration: 20 })
                await new Promise(resolve => setTimeout(resolve, 200))
            },
            'setViewport': (w) => w.vm.setViewport({ x: 1, y: 2, zoom: 5e-324 }),
            'setViewport 0': (w) => w.vm.setViewport({ zoom: 0 }),
            'opt.zoom': () => {},
        }
        for (const k of Object.keys(entries)) {
            const w = mountFlow({ nodes: one(), zoom: k === 'opt.zoom' ? 5e-324 : 1 })
            await tick(w)
            await entries[k](w)
            expect([k, w.vm.viewport.zoom]).toStrictEqual([k, 1e-100])
            let prev = 1e-100
            for (let i = 0; i < 10; i++) {
                w.vm.zoomIn()
                expect(w.vm.viewport.zoom > prev).toBe(true)
                prev = w.vm.viewport.zoom
            }
            expect(finiteVp(w.vm.viewport)).toBe(true)
            await tick(w)
            expect(/NaN|Infinity/.test(w.html())).toBe(false)
            w.destroy()
        }
    })
    test('setViewport 只給 x、y 者倍率不變; 一般倍率原樣', async () => {
        const w = mountFlow({ nodes: one(), zoom: 0.7 })
        await tick(w)
        w.vm.setViewport({ x: 3, y: 4 })
        expect(w.vm.viewport).toStrictEqual({ x: 3, y: 4, zoom: 0.7 })
        w.vm.setViewport({ zoom: 1e-8 })
        expect(w.vm.viewport).toStrictEqual({ x: 3, y: 4, zoom: 1e-8 })
        w.destroy()
    })
    test('fitView 已低於下限者: 滾輪不跳回, 以當前值為下界', async () => {
        const w = mountFlow({ nodes: one(), zoomMin: 0.5 })
        await tick(w)
        w.vm.setViewport({ x: 0, y: 0, zoom: 1e-8 })
        wheel(w, 1000)
        expect(w.vm.viewport.zoom).toBe(1e-8)
        w.destroy()
    })
    test('視口動畫: 自極大倍率移至極小倍率, 每一幀之倍率皆為正', async () => {
        const q = []
        const [raf, caf] = [global.requestAnimationFrame, global.cancelAnimationFrame]
        global.requestAnimationFrame = (cb) => q.push(cb)
        global.cancelAnimationFrame = () => {}
        const w = mountFlow({ nodes: one() })
        await tick(w)
        q.length = 0
        w.vm.setViewport({ x: 0, y: 0, zoom: 1e20 })
        w.vm.panToNode('a', { zoom: 1e-6, duration: 100 })
        const zooms = []
        //逐幀接續至結束; 最後一幀 t = 1 先內插再收於目標, 故攔 setViewport 取每次寫入之值
        const orig = w.vm.setViewport
        w.vm.setViewport = (v) => {
            zooms.push(v.zoom)
            return orig.call(w.vm, v)
        }
        for (let ts = 0; q.length && ts <= 200; ts += 10) q.shift()(ts)
        global.requestAnimationFrame = raf
        global.cancelAnimationFrame = caf
        expect(zooms.length).toBe(12) //0～100 每 10 ms 一幀, 加上收尾
        expect(zooms.every(z => z > 0 && Number.isFinite(z))).toBe(true)
        expect(w.vm.viewport.zoom).toBe(1e-6)
        w.destroy()
    })
})

describe('F7 背景圖樣之格距', () => {
    const mountBg = (gap, zoom = 1) => mount(BackgroundLayer, { propsData: { gap, patternId: 'p', bgColor: '#eee', viewport: { x: 5, y: 6, zoom } } })
    test('格距 0: 不畫圖樣與其填滿之矩形, 底色照畫, 不含 NaN', () => {
        const w = mountBg(0)
        expect(w.findAll('pattern').length).toBe(0)
        expect(w.findAll('rect').length).toBe(1)
        expect(w.find('rect').attributes('fill')).toBe('#eee')
        expect(/NaN/.test(w.html())).toBe(false)
        w.destroy()
    })
    test('格距大於 0: 圖樣之偏移與格寬照舊', () => {
        const w = mountBg(20, 0.5)
        const p = w.find('pattern')
        expect(['x', 'y', 'width', 'height'].map(k => p.attributes(k))).toStrictEqual(['5', '6', '10', '10'])
        expect(w.findAll('rect').length).toBe(2)
        expect(w.findAll('rect').at(1).attributes('fill')).toBe('url(#p)')
        w.destroy()
    })
    test.each([[1, 1], [0.5, 1], [20, 1e-6]])('格距 %d、倍率 %d: 畫面上之格寬雖不足 1px, 圖樣照畫', (gap, zoom) => {
        const w = mountBg(gap, zoom)
        expect(w.findAll('pattern').length).toBe(1)
        expect(Number(w.find('pattern').attributes('width'))).toBe(gap * zoom)
        expect(/NaN/.test(w.html())).toBe(false)
        w.destroy()
    })
    test('整圖: opt.platformBackgroundPatternGap 為 0 時畫面不含 NaN', async () => {
        const run = async (gap) => {
            const w = mountFlow({ nodes: [{ id: 'a', name: 'A', position: { x: 0, y: 0 } }], platformBackgroundPattern: 'dots', platformBackgroundPatternGap: gap })
            await tick(w)
            const r = [w.element.querySelectorAll('.vue-flow__background pattern').length, /NaN/.test(w.html())]
            w.destroy()
            return r
        }
        expect(await run(0)).toStrictEqual([0, false])
        expect(await run(20)).toStrictEqual([1, false])
    })
})
