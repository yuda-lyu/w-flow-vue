/**
 * 子流程之預設路徑守門(spec/流程_互動契約.md §14.1、§14.8; Gitea #323 A 輪)。
 *
 * 規格:
 * P1 (§14.8)未給任何有效之 node.parent 時: 不建樹、不建場景、不逐節點查祖先——
 *    渲染之節點與連線陣列即 opt.nodes / opt.conns 本身; 結構守門: subflowScene / subflowInfo 為 null。
 * P2 (§14.8, V4)DOM: EdgeRenderer 之根為單一 <svg class="vue-flow__edges">(無 z-index); 無框、無展開鈕;
 *    NodeWrapper 之 subflow 為 null, EdgeWrapper 之 host 為 null。
 * P3 (§14.1)parent 為 undefined / null / '' 皆為最上層; 懸空或成環之 parent 只告知, 不建場景(仍為預設路徑之渲染)。
 * P4 (§14.2)預設路徑下展開類方法回 false、不發事件; getExpandedSubflowIds() 為 []。
 * P5 (§14.2、§14.8)宿主抽換為不含 parent 之資料: 回到預設路徑, 展開集合清空(不發事件), 第 0 層之 svg 不換元素。
 * P6 (§14.8 效能之結構守門)NodeWrapper 之 prop 只增 cornerUi 與 subflow(無逐項之角鈕與子流程文字鍵);
 *    cornerUi 參照穩定: 與節點無關之重繪不使任何 NodeWrapper 重渲染, 選取只重渲染該節點(有無子流程皆然)。
 *    1600 節點之重繪耗時為一次性量測, 不入測試(jsdom 之計時受負載影響)。
 * P7 (§14.8 DOM 之「相同」)節點根元素與連線 svg 之元素、屬性與文字與本功能前逐字相同; 每個節點根元素內之註解恰多 2 個(框身與展開鈕之空位)。
 *    對照夾具 test/jsons/subflow-default-path-dom.json 為本功能前(HEAD 9ed35a4)以同一 opt 掛載之傾印。
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import NodeWrapper from '../src/components/nodes/NodeWrapper.vue'
import EdgeWrapper from '../src/components/edges/EdgeWrapper.vue'
import EdgeRenderer from '../src/components/edges/EdgeRenderer.vue'
import NodeRenderer from '../src/components/nodes/NodeRenderer.vue'
import domRef from './jsons/subflow-default-path-dom.json'

const N = (id, x, y, extra) => ({ id, name: 'N-' + id, position: { x, y }, width: 100 + x % 7, height: 40 + y % 5, ...(extra || {}) })
const base = () => ({
    width: 800,
    height: 600,
    nodes: [N('a', 10, 20), N('b', 300, 40), N('c', 120, 260)],
    conns: [{ id: 'e1', from: 'a', to: 'b' }, { id: 'e2', from: 'b', to: 'c', points: [[200, 150]] }],
})
const mountFlow = (opt) => mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
const tick = async (w, n = 2) => {
    for (let i = 0; i < n; i++) await w.vm.$nextTick()
}

let warnSpy
beforeEach(() => {
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
    warnSpy.mockRestore()
    document.body.innerHTML = ''
})

//預設路徑之結構守門(P1、P2): 各處皆不經場景
const expectDefaultPath = (w, opt) => {
    const vm = w.vm
    expect(vm.subflowScene).toBeNull()
    expect(vm.subflowInfo).toBeNull()
    expect(vm.subflowLayerCount).toBe(0)
    //渲染之陣列即 opt 本身(不複製、不逐節點換算)
    expect(vm.viewNodes).toBe(opt.nodes)
    expect(vm.viewInternals).toBe(vm.nodeInternals)
    const nr = w.findComponent(NodeRenderer)
    expect(nr.props('nodes')).toBe(opt.nodes)
    expect(nr.props('subflowInfo')).toBeNull()
    //EdgeRenderer: 只有第 0 層, 根為 svg.vue-flow__edges, 無 z-index, 無場景之查找表
    const ers = w.findAllComponents(EdgeRenderer).wrappers
    expect(ers.length).toBe(1)
    expect(ers[0].props('layer')).toBe(0)
    expect(ers[0].props('connHosts')).toBeNull()
    expect(ers[0].props('conns')).toBe(opt.conns)
    const svgs = w.findAll('svg.vue-flow__edges').wrappers
    expect(svgs.length).toBe(1)
    expect(svgs[0].element).toBe(ers[0].element)
    expect(svgs[0].element.style.zIndex).toBe('')
    //無框、無展開鈕
    expect(w.findAll('.vue-flow__subflow-head').length).toBe(0)
    expect(w.findAll('.vue-flow__subflow-body').length).toBe(0)
    expect(w.findAll('.vue-flow__node-expand').length).toBe(0)
    expect(w.findAll('.vue-flow__node--subflow-frame').length).toBe(0)
    for (const c of w.findAllComponents(NodeWrapper).wrappers) expect(c.props('subflow')).toBeNull()
    for (const c of w.findAllComponents(EdgeWrapper).wrappers) expect(c.props('host')).toBeNull()
}

describe('P1/P2 未給 parent: 預設路徑', () => {
    test('不建樹、不建場景; 渲染陣列即 opt 本身; 單一 svg; 無框與展開鈕', async () => {
        const opt = base()
        const w = mountFlow(opt)
        await tick(w)
        expect(w.vm.subflowTree).toBeNull()
        expectDefaultPath(w, opt)
        expect(w.findAll('.vue-flow__node').length).toBe(3)
        expect(w.findAll('.vue-flow__edge').length).toBe(2)
        expect(warnSpy).not.toHaveBeenCalled()
        w.destroy()
    })

    test('節點移動與尺寸回報後仍為預設路徑(不因重繪而建場景)', async () => {
        const opt = base()
        const w = mountFlow(opt)
        await tick(w)
        w.vm.onNodeDimensions({ nodeId: 'a', width: 120, height: 50 })
        opt.nodes[1].position.x = 333
        await tick(w)
        expect(w.vm.subflowTree).toBeNull()
        expectDefaultPath(w, opt)
        w.destroy()
    })
})

describe('P3 parent 之空值、懸空、成環', () => {
    test.each([
        ['undefined', undefined],
        ['null', null],
        ['空字串', ''],
    ])('parent 為 %s: 最上層, 不建樹, 不告知', async (label, v) => {
        const opt = base()
        for (const n of opt.nodes) n.parent = v
        const w = mountFlow(opt)
        await tick(w)
        expect(w.vm.subflowTree).toBeNull()
        expectDefaultPath(w, opt)
        expect(warnSpy).not.toHaveBeenCalled()
        w.destroy()
    })

    test('懸空與指向自身之 parent: 只告知一次, 不建場景', async () => {
        const opt = base()
        opt.nodes[0].parent = 'nope'
        opt.nodes[1].parent = 'b'
        const w = mountFlow(opt)
        await tick(w)
        expectDefaultPath(w, opt)
        expect(warnSpy.mock.calls.map(c => c[0])).toEqual(['[w-flow-vue] invalid node.parent: must be the id of another node, using top level'])
        w.destroy()
    })

    test('成環之 parent: 只告知一次, 不建場景', async () => {
        const opt = base()
        opt.nodes[0].parent = 'b'
        opt.nodes[1].parent = 'a'
        const w = mountFlow(opt)
        await tick(w)
        expectDefaultPath(w, opt)
        expect(warnSpy.mock.calls.map(c => c[0])).toEqual(['[w-flow-vue] invalid node.parent: parent chain forms a cycle, using top level'])
        w.destroy()
    })
})

describe('P4 預設路徑之展開類方法', () => {
    test('皆回 false、不發 subflow-expand-change; getExpandedSubflowIds() 為 []', async () => {
        const opt = base()
        const w = mountFlow(opt)
        await tick(w)
        expect(w.vm.expandSubflow('a')).toBe(false)
        expect(w.vm.expandSubflow('a', { fit: true })).toBe(false)
        expect(w.vm.collapseSubflow('a')).toBe(false)
        expect(w.vm.expandAllSubflows()).toBe(false)
        expect(w.vm.collapseAllSubflows()).toBe(false)
        expect(w.vm.getExpandedSubflowIds()).toEqual([])
        expect(w.emitted('subflow-expand-change')).toBeUndefined()
        await tick(w)
        expectDefaultPath(w, opt)
        w.destroy()
    })
})

describe('P6 效能之結構守門(§14.8: 每個 NodeWrapper 之 prop 只增 cornerUi 與 subflow; cornerUi 參照穩定)', () => {
    //逐項下傳之鍵(實測每個 NodeWrapper 多 6 個 prop 使 1600 節點之重繪多約 25%); 一律併入 cornerUi / subflow
    const PER_ITEM = ['expandEnabled', 'expandCorner', 'settingsCorner', 'expandBtnTooltip', 'collapseBtnTooltip', 'subflowCountText', 'subflowCount', 'subflowFrame', 'subflowHost']
    test('NodeWrapper / NodeRenderer 之 props: 有 cornerUi 與 subflow(subflowInfo), 無逐項之鍵; 數目為本功能前 25 個 + 2', () => {
        const nwKeys = Object.keys(NodeWrapper.props)
        const nrKeys = Object.keys(NodeRenderer.props)
        expect(nwKeys).toEqual(expect.arrayContaining(['cornerUi', 'subflow']))
        expect(nrKeys).toEqual(expect.arrayContaining(['cornerUi', 'subflowInfo']))
        for (const k of PER_ITEM) {
            expect(nwKeys).not.toContain(k)
            expect(nrKeys).not.toContain(k)
        }
        //新增 prop 須先評估 1600 節點之重繪成本(規則帳本 R11.2), 再改此數
        expect(nwKeys.length).toBe(27)
        expect(nrKeys.length).toBe(27)
    })

    for (const withSubflow of [false, true]) {
        test(`與節點無關之重繪: cornerUi 參照不變、NodeWrapper 重渲染 0 次; 選取一個節點只重渲染該節點(${withSubflow ? '有子流程(收合)' : '預設路徑'})`, async () => {
            const opt = base()
            if (withSubflow) opt.nodes.push(N('a1', 0, 0, { parent: 'a' }))
            const w = mountFlow(opt)
            await tick(w, 3)
            expect(!!w.vm.subflowScene).toBe(withSubflow) //前提: 兩種路徑
            const ui0 = w.vm.nodeCornerUi
            const wrappers = w.findAllComponents(NodeWrapper).wrappers
            for (const c of wrappers) expect(c.props('cornerUi')).toBe(ui0)
            const counts = {}
            wrappers.forEach(c => c.vm.$on('hook:updated', () => {
                counts[c.vm.node.id] = (counts[c.vm.node.id] || 0) + 1
            }))
            w.vm.$forceUpdate()
            await tick(w, 3)
            expect(w.vm.nodeCornerUi).toBe(ui0)
            expect(counts).toEqual({})
            w.vm.setSelectedNodes(['b'])
            await tick(w, 3)
            expect(Object.keys(counts)).toEqual(['b'])
            expect(w.vm.nodeCornerUi).toBe(ui0)
            w.destroy()
        })
    }
})

describe('P7 預設路徑之 DOM 與本功能前相同(§14.8)', () => {
    //與夾具同一 opt(含菱形、description、連線名稱與轉折點)
    const optDom = () => ({
        width: 800,
        height: 600,
        nodes: [N('a', 10, 20), N('b', 300, 40, { shape: 'diamond', description: 'desc b' }), N('c', 120, 260)],
        conns: [{ id: 'e1', from: 'a', to: 'b', name: 'E1' }, { id: 'e2', from: 'b', to: 'c', points: [[200, 150]] }],
    })
    //比對前去除註解與純空白文字節點: 單元測試之 vue2-jest 以 whitespace 'preserve' 編譯, 框身空位之後多一個純空白文字節點;
    //建置(vue-cli 之 vue-loader 設 whitespace 'condense')刪除含換行之純空白文字節點, 不產生之
    //另去除 w-component-vue 提示窗觸發層(`div[changevalue] > div`)之 class 與 style: 其標記屬元件庫之內部(2.5.108 由 inline `outline: none` 改為 class `WTooltipTrigger`),
    //非本套件之 DOM; 本案只比本套件所產生之元素、屬性與文字, 夾具與實際 DOM 經同一正規化後再比
    const normTrigger = (c) => {
        for (const t of c.querySelectorAll('div[changevalue] > div')) {
            t.removeAttribute('class')
            t.removeAttribute('style')
        }
    }
    const normHtml = (el) => {
        const c = el.cloneNode(true)
        const walk = (n) => {
            for (const ch of [...n.childNodes]) {
                if (ch.nodeType === 8 || (ch.nodeType === 3 && !/\S/.test(ch.nodeValue))) n.removeChild(ch)
                else walk(ch)
            }
        }
        walk(c)
        normTrigger(c)
        return c.outerHTML
    }
    //夾具之 html 字串以同一正規化處理(svg 根經 template 解析仍為 svg 命名空間)
    const normRef = (html) => {
        const tpl = document.createElement('template')
        tpl.innerHTML = html
        return normHtml(tpl.content.firstElementChild)
    }
    const countComments = (el) => {
        let k = 0
        const it = document.createTreeWalker(el, 128) //NodeFilter.SHOW_COMMENT
        while (it.nextNode()) k++
        return k
    }
    test('節點根與連線 svg 之元素、屬性與文字同本功能前; 每個節點根內之註解恰多 2 個, 連線 svg 之註解數不變', async () => {
        const w = mountFlow(optDom())
        await tick(w, 3)
        expect(w.vm.subflowScene).toBeNull() //前提: 預設路徑
        const nodes = [...document.querySelectorAll('.vue-flow__node')]
        const edges = [...document.querySelectorAll('svg.vue-flow__edges')]
        expect(nodes.length).toBe(domRef.nodes.length)
        expect(edges.length).toBe(domRef.edges.length)
        nodes.forEach((el, i) => {
            expect(normHtml(el)).toBe(normRef(domRef.nodes[i].html))
            expect(countComments(el)).toBe(domRef.nodes[i].comments + 2)
        })
        edges.forEach((el, i) => {
            expect(normHtml(el)).toBe(normRef(domRef.edges[i].html))
            expect(countComments(el)).toBe(domRef.edges[i].comments)
        })
        w.destroy()
    })
})

describe('P5 由子流程回到預設路徑', () => {
    test('宿主抽換為不含 parent 之資料: 展開集合清空(不發事件), 多出之圖層 svg 移除, 第 0 層 svg 不換元素', async () => {
        const opt = base()
        opt.nodes.push(N('a1', 0, 0, { parent: 'a' }), N('a2', 160, 30, { parent: 'a' }))
        opt.conns.push({ id: 'e3', from: 'a1', to: 'a2' })
        const w = mountFlow(opt)
        await tick(w)
        const svg0 = w.find('svg.vue-flow__edges').element
        expect(w.vm.expandSubflow('a')).toBe(true)
        await tick(w, 3)
        expect(w.findAll('svg.vue-flow__edges').length).toBe(2)
        const nEv = w.emitted('subflow-expand-change').length
        //抽換: 同一陣列內移除子節點與其連線
        opt.nodes.splice(3, 2)
        opt.conns.splice(2, 1)
        await tick(w, 3)
        expect(w.vm.subflowTree).toBeNull()
        expectDefaultPath(w, opt)
        expect(w.vm.getExpandedSubflowIds()).toEqual([])
        expect(w.vm.subflowExpanded).toEqual([])
        expect(w.emitted('subflow-expand-change').length).toBe(nEv)
        expect(w.find('svg.vue-flow__edges').element).toBe(svg0)
        w.destroy()
    })
})
