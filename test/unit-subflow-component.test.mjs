/**
 * 子流程(節點含子節點, node.parent)之元件行為(spec/流程_互動契約.md §14、§6〈與子流程鈕同角之讓位〉、§3 node-expand 列)。
 *
 * 規格(每案之斷言註解標明對應之節):
 * C1  §14.2 展開鈕: 有子節點者於 opt.nodesExpandCorner(預設左上)顯示圓鈕, 只有圖示(＋), title/aria-label = opt.nodesExpandBtnTooltip;
 *     無子節點者無鈕; nodesExpandEnabled:false 不顯示兩鈕(公開方法仍可展開); 兩鈕不受 locked 影響。
 * C2  §14.2/§3 鈕之點擊不選取、不發 node-click、不武裝拖曳; 展開後框頭同角為收合鈕(圖示 −, nodesCollapseBtnTooltip); 點下即收合。
 * C3  §14.2 事件 subflow-expand-change { expandedIds, changed:[{ id, expanded }] }; 無改變者不發。
 * C4  §14.3 框: 左上角即節點左上角; 寬高與子節點之畫面位置依 SUBFLOW_LAYOUT; 框頭標題照原文分行、title 為全文、子孫數文字;
 *     框一律為矩形(收合後回復原形狀); 框無四角縮放與連接點; 其他節點不移動; 展開不移動視口(fit:true 才 fit)。
 * C5  §14.3 圖層: 框 k×10000、框內節點 +3(+ 自身 zIndex 夾於 [−3, 9996])、框內連線之 svg +2; 第 0 層連線之 svg 不設 z-index 且元素不換(V4)。
 * C6  §14.4 命中: 框頭 = 該節點(node-click 交原物件、選取); 框身空白 = 畫布(pane-click 並清除選取, 不發 node-click)。
 * C7  §14.4 交給宿主之物件為原物件: 框內子節點之 node-click / 設定更新、框內連線之 conn-click、selection-change。
 * C8  §14.4 寫回座標: 拖曳框內子節點寫回資料座標; 拖框頭移動該節點(子孫資料不變); 框與其子孫同拖時子孫資料不變;
 *     縮放框內子節點以縮放開始時之內容原點換算; 框內連線之轉折點(畫面座標)寫回時換為資料座標。
 * C9  §14.6 次序: 取消手勢 → 寫入 → 被隱藏者自選取移除 → subflow-expand-change → selection-change(有變動才發, 一次)。
 * C10 §14.2 公開方法之回傳與型別檢查(必填參數型別不符回 false)、祖先一併展開、子孫展開狀態保留、getExpandedSubflowIds 依 opt.nodes 順序;
 *     宿主抽換 nodes 使展開者已無子節點時自展開集合移除(不發事件)。
 * C11 §14.7 panToNode / fitView: 不可見者以最近之可見祖先代之; 可見者以畫面矩形。
 * C12 §6 同角讓位: 齒輪可能出現之角(hover、設定開啟、可拖曳, 不看上鎖)與展開/收合鈕同角時, 鈕往內移 26px; 框頭內距讓位。
 * C13 §12 第 7 項 / §14.1 / §14.5 告知: 懸空、成環、跨層各一次; 四角鍵值域外告知並回退; §17.12 opt.nodesSubflowFrameCoversConns 非布林告知並回退。
 * C14 §14.5 建線: 不同層 → 'different-level'(missing-node 之後、duplicate 之前); 無子流程時不判定; 被框蓋住之節點不作落點(§14.4)。
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import NodeWrapper from '../src/components/nodes/NodeWrapper.vue'
import EdgeWrapper from '../src/components/edges/EdgeWrapper.vue'
import { assessGraphConnection } from '../src/js/connectPolicy.mjs'
import { collectOptIssues } from '../src/js/resolveOpt.mjs'

//節點位置逐個相異(§6.2): A 之子 A1/A2, A2 之子 A2x
const N = (id, x, y, parent, extra) => ({ id, name: 'N-' + id, position: { x, y }, width: 100, height: 40, ...(parent ? { parent } : {}), ...(extra || {}) })
const base = () => ({
    width: 800,
    height: 600,
    nodes: [N('A', 10, 20), N('B', 400, 30), N('A1', 0, 0, 'A'), N('A2', 200, 0, 'A'), N('A2x', 5, 7, 'A2')],
    conns: [{ id: 'e1', from: 'A', to: 'B', name: 'E1' }, { id: 'e3', from: 'A1', to: 'A2', name: 'E3', points: [[150, 20]] }],
})
const mountFlow = (extra, listeners) => {
    const opt = { ...base(), ...(extra || {}) }
    const w = mount(WFlowVue, { propsData: { opt }, attachTo: document.body, listeners: listeners || {} })
    return { w, opt, orig: (id) => opt.nodes.find(n => n.id === id) }
}
const tick = async (w, n = 2) => {
    for (let i = 0; i < n; i++) await w.vm.$nextTick()
}
const nodeEl = (w, id) => w.find(`.vue-flow__node[data-id="${id}"]`)
const nw = (w, id) => w.findAllComponents(NodeWrapper).wrappers.find(c => c.vm.node.id === id)
const ew = (w, id) => w.findAllComponents(EdgeWrapper).wrappers.find(c => c.vm.conn.id === id)
const renderedIds = (w) => w.findAll('.vue-flow__nodes > .vue-flow__node').wrappers.map(x => x.attributes('data-id')).sort()
const btnOf = (w, id) => w.find(`.vue-flow__node[data-id="${id}"] > .vue-flow__node-expand`)
const translateOf = (el) => {
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(el.style.transform)
    return m ? { x: Number(m[1]), y: Number(m[2]) } : null
}
//滑鼠事件(jsdom): 按下於元素, 移動與放開於 document
const press = (el, x, y) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: x, clientY: y }))
const move = (x, y) => document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, buttons: 1, clientX: x, clientY: y }))
const release = (x, y) => document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: x, clientY: y }))
const clickOn = async (w, el) => {
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: 5, clientY: 5 }))
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0, clientX: 5, clientY: 5 }))
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 5, clientY: 5 }))
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, clientX: 5, clientY: 5 }))
    await tick(w, 3)
}

let warnSpy
beforeEach(() => {
    document.elementFromPoint = () => null
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
    warnSpy.mockRestore()
    document.elementFromPoint = () => null
    document.body.innerHTML = ''
})

describe('C1 展開鈕(§14.2)', () => {
    test('未展開: 只渲染最上層; 有子節點者顯示展開鈕(左上, 只有圖示, title/aria-label 為 Expand); 無子節點者無鈕; 框內連線不畫', async () => {
        const { w } = mountFlow()
        await tick(w)
        expect(renderedIds(w)).toEqual(['A', 'B'])
        const btn = btnOf(w, 'A')
        expect(btn.exists()).toBe(true)
        //§14.2: 圖示 ＋, 無文字與數字
        expect(btn.text()).toBe('')
        expect(btn.findAll('svg').length).toBe(1)
        expect(btn.find('path').attributes('d')).toBe('M4 10 H16 M10 4 V16')
        expect(btn.classes()).toContain('vue-flow__node-expand--top-left')
        expect(btn.attributes('title')).toBe('Expand')
        expect(btn.attributes('aria-label')).toBe('Expand')
        expect(btn.attributes('role')).toBe('button')
        expect(btnOf(w, 'B').exists()).toBe(false)
        //§14.5: 一端因祖先收合而不可見者不畫
        expect(ew(w, 'e3')).toBeUndefined()
        expect(ew(w, 'e1')).toBeTruthy()
        w.destroy()
    })

    test.each(['top-right', 'bottom-right', 'bottom-left'])('opt.nodesExpandCorner=%s 改角; opt.nodesExpandBtnTooltip 改提示', async (corner) => {
        const { w } = mountFlow({ nodesExpandCorner: corner, nodesExpandBtnTooltip: '展開子流程' })
        await tick(w)
        const btn = btnOf(w, 'A')
        expect(btn.classes()).toContain('vue-flow__node-expand--' + corner)
        expect(btn.attributes('title')).toBe('展開子流程')
        expect(btn.attributes('aria-label')).toBe('展開子流程')
        w.destroy()
    })

    test('nodesExpandEnabled:false 不顯示兩鈕; 公開方法仍可展開與收合', async () => {
        const { w } = mountFlow({ nodesExpandEnabled: false })
        await tick(w)
        expect(w.findAll('.vue-flow__node-expand').length).toBe(0)
        expect(w.vm.expandSubflow('A')).toBe(true)
        await tick(w, 3)
        expect(renderedIds(w)).toEqual(['A', 'A1', 'A2', 'B'])
        expect(w.findAll('.vue-flow__node-expand').length).toBe(0)
        expect(w.vm.collapseSubflow('A')).toBe(true)
        w.destroy()
    })

    test('locked:true 仍顯示並可點(檢視操作, 不改資料)', async () => {
        const { w, opt } = mountFlow({ locked: true })
        await tick(w)
        const before = JSON.stringify(opt.nodes)
        await clickOn(w, btnOf(w, 'A').element)
        expect(w.vm.getExpandedSubflowIds()).toEqual(['A'])
        expect(btnOf(w, 'A').attributes('title')).toBe('Collapse')
        //展開狀態不寫回宿主
        expect(JSON.stringify(opt.nodes)).toBe(before)
        w.destroy()
    })
})

describe('C2/C3 點鈕展開與收合、事件(§14.2、§3 node-expand 列)', () => {
    test('點展開鈕: 不發 node-click、不選取、不發 node-drag-start; 發 subflow-expand-change; 框與子節點出現; 收合鈕在同角', async () => {
        const { w } = mountFlow({ nodesCollapseBtnTooltip: '收合' })
        await tick(w)
        const btnEl = btnOf(w, 'A').element
        //按下後移動超過門檻: 不武裝拖曳(§3 node-expand: 無手勢)
        press(btnEl, 5, 5)
        move(60, 60)
        release(60, 60)
        btnEl.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }))
        await tick(w, 3)
        expect(w.emitted('node-click')).toBeFalsy()
        expect(w.emitted('node-drag-start')).toBeFalsy()
        expect(w.vm.selectedNodes).toEqual([])
        expect(w.emitted('selection-change')).toBeFalsy()
        expect(w.emitted('subflow-expand-change')).toHaveLength(1)
        expect(w.emitted('subflow-expand-change')[0][0]).toEqual({ expandedIds: ['A'], changed: [{ id: 'A', expanded: true }] })
        expect(renderedIds(w)).toEqual(['A', 'A1', 'A2', 'B'])
        expect(nodeEl(w, 'A').classes()).toContain('vue-flow__node--subflow-frame')
        //§14.2: 收合鈕(圖示 −)在同角, 文字為 opt.nodesCollapseBtnTooltip
        const col = btnOf(w, 'A')
        expect(col.classes()).toContain('vue-flow__node-expand--top-left')
        expect(col.find('path').attributes('d')).toBe('M4 10 H16')
        expect(col.text()).toBe('')
        expect(col.attributes('title')).toBe('收合')
        expect(col.attributes('aria-label')).toBe('收合')
        //A2 仍有子節點: 框內亦有展開鈕
        expect(btnOf(w, 'A2').exists()).toBe(true)
        //框內連線出現
        expect(ew(w, 'e3')).toBeTruthy()
        //點收合鈕: 收合
        await clickOn(w, col.element)
        expect(renderedIds(w)).toEqual(['A', 'B'])
        expect(w.findAll('.vue-flow__node--subflow-frame').length).toBe(0)
        expect(w.emitted('subflow-expand-change')[1][0]).toEqual({ expandedIds: [], changed: [{ id: 'A', expanded: false }] })
        expect(w.emitted('node-click')).toBeFalsy()
        w.destroy()
    })

    test('無改變之呼叫(回 false)不發任何事件', async () => {
        const { w } = mountFlow()
        await tick(w)
        expect(w.vm.collapseSubflow('A')).toBe(false)
        expect(w.vm.expandSubflow('B')).toBe(false)
        expect(w.vm.collapseAllSubflows()).toBe(false)
        expect(w.emitted('subflow-expand-change')).toBeFalsy()
        expect(w.emitted('selection-change')).toBeFalsy()
        w.destroy()
    })
})

describe('C4 框之呈現(§14.3)', () => {
    test('框之左上角即節點左上角; 寬高與子節點位置依版面; 其他節點不移動', async () => {
        const { w } = mountFlow()
        await tick(w)
        const b0 = translateOf(nodeEl(w, 'B').element)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        const fa = nodeEl(w, 'A').element
        //框之左上角 = 節點 A 之資料位置(10, 20)
        expect(translateOf(fa)).toEqual({ x: 10, y: 20 })
        //子內容: A1(0,0,100×40)、A2(200,0,100×40) → 包絡 300×40; W = max(100, 300+56, 300) = 356; H = max(40, 62+40+26) = 128
        expect(fa.style.width).toBe('356px')
        expect(fa.style.height).toBe('128px')
        //子節點之畫面座標 = 框之內容原點(10 + (356−300)/2, 20 + 62) + 資料座標
        expect(translateOf(nodeEl(w, 'A1').element)).toEqual({ x: 38, y: 82 })
        expect(translateOf(nodeEl(w, 'A2').element)).toEqual({ x: 238, y: 82 })
        //其他節點不移動(不推擠)
        expect(translateOf(nodeEl(w, 'B').element)).toEqual(b0)
        w.destroy()
    })

    test('框頭: 標題照原文、子孫數(opt.nodesSubflowCountText 之 {n} 換數字); 框身在框頭之下', async () => {
        const { w } = mountFlow({ nodesSubflowCountText: '子流程 {n} 節點' })
        await tick(w)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        const head = w.find('.vue-flow__node[data-id="A"] .vue-flow__subflow-head')
        expect(head.attributes('title')).toBe('N-A')
        expect(head.findAll('.vue-flow__subflow-title-line').wrappers.map(x => x.text())).toEqual(['N-A'])
        //子孫: A1、A2、A2x 共 3
        expect(head.find('.vue-flow__subflow-count').text()).toBe('子流程 3 節點')
        expect(head.element.style.height).toBe('32px')
        expect(w.find('.vue-flow__node[data-id="A"] .vue-flow__subflow-body').element.style.top).toBe('32px')
        //預設文字
        w.destroy()
        const r2 = mountFlow()
        await tick(r2.w)
        r2.w.vm.expandSubflow('A')
        await tick(r2.w, 3)
        expect(r2.w.find('.vue-flow__node[data-id="A"] .vue-flow__subflow-count').text()).toBe('3 nodes')
        r2.w.destroy()
    })

    test.each([
        ['兩行', '外層材料\n(REF R-01/Solver)', ['外層材料', '(REF R-01/Solver)'], 49],
        ['空行', 'a\n\nb', ['a', '', 'b'], 66],
        ['CRLF', 'x\r\ny', ['x', 'y'], 49],
    ])('框頭標題照原文分行(%s): 每行文字逐字、title 為全文、框頭高 32 + 17×(行數−1); 子節點下移同量', async (_, name, lines, headH) => {
        const { w, orig } = mountFlow()
        orig('A').name = name
        await tick(w)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        const head = w.find('.vue-flow__node[data-id="A"] .vue-flow__subflow-head')
        expect(head.findAll('.vue-flow__subflow-title-line').wrappers.map(x => x.element.textContent)).toEqual(lines)
        expect(head.attributes('title')).toBe(name)
        expect(head.element.style.height).toBe(headH + 'px')
        expect(translateOf(nodeEl(w, 'A1').element).y).toBe(20 + 62 + headH - 32)
        //宿主資料未改
        expect(orig('A').name).toBe(name)
        w.destroy()
    })

    test('opt.funGetSubflowTitle 回字串者為標題(照原文); 回非字串或拋錯者用 node.name', async () => {
        const r1 = mountFlow({ funGetSubflowTitle: (n) => `${n.id}  標題\n第二行` })
        await tick(r1.w)
        r1.w.vm.expandSubflow('A')
        await tick(r1.w, 3)
        const h1 = r1.w.find('.vue-flow__node[data-id="A"] .vue-flow__subflow-head')
        expect(h1.findAll('.vue-flow__subflow-title-line').wrappers.map(x => x.element.textContent)).toEqual(['A  標題', '第二行'])
        r1.w.destroy()
        const thrower = () => {
            throw new Error('x')
        }
        for (const fn of [() => 123, thrower]) {
            const r = mountFlow({ funGetSubflowTitle: fn })
            await tick(r.w)
            r.w.vm.expandSubflow('A')
            await tick(r.w, 3)
            expect(r.w.find('.vue-flow__node[data-id="A"] .vue-flow__subflow-head').attributes('title')).toBe('N-A')
            r.w.destroy()
        }
    })

    test('框一律為矩形: 菱形節點展開後不帶菱形 class、無四角縮放與連接點; 收合後回復菱形', async () => {
        const { w, orig } = mountFlow({ nodesSettingsTrigger: 'hover' })
        //新增之鍵以 $set 寫入(Vue 2 對新增之屬性不追蹤; 宿主之慣例同)
        w.vm.$set(orig('A'), 'shape', 'diamond')
        await tick(w)
        expect(nodeEl(w, 'A').classes()).toContain('vue-flow__node--diamond')
        w.vm.expandSubflow('A')
        await tick(w, 3)
        const fa = nodeEl(w, 'A')
        expect(fa.classes()).not.toContain('vue-flow__node--diamond')
        //hover 與選取時一般節點會出現四角, 框則無; 框亦無連接點
        await fa.trigger('mouseenter')
        w.vm.setSelectedNodes(['A'])
        await tick(w)
        expect(fa.findAll('.vue-flow__resize').length).toBe(0)
        expect(fa.findAll('.vue-flow__handle').length).toBe(0)
        expect(nw(w, 'A').props('resizable')).toBe(false)
        expect(nw(w, 'A').props('connectable')).toBe(false)
        //宿主之 shape 未改
        expect(orig('A').shape).toBe('diamond')
        w.vm.collapseSubflow('A')
        await tick(w, 3)
        expect(nodeEl(w, 'A').classes()).toContain('vue-flow__node--diamond')
        w.destroy()
    })

    test('展開不移動視口; fit:true 時 fitView({ nodeIds: [id] })', async () => {
        const { w } = mountFlow()
        await tick(w)
        w.vm.setViewport({ x: 11, y: 22, zoom: 1.5 })
        w.vm.expandSubflow('A')
        await tick(w, 3)
        expect(w.vm.getViewport()).toEqual({ x: 11, y: 22, zoom: 1.5 })
        w.vm.collapseSubflow('A')
        await tick(w, 3)
        //fit:true: 結果等於對 A(展開後之框)單獨 fitView
        w.vm.expandSubflow('A', { fit: true })
        await tick(w, 3)
        const vpFit = w.vm.getViewport()
        w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
        w.vm.fitView(undefined, { nodeIds: ['A'] })
        expect(w.vm.getViewport()).toEqual(vpFit)
        expect(vpFit).not.toEqual({ x: 11, y: 22, zoom: 1.5 })
        w.destroy()
    })
})

describe('C5 圖層(§14.3)與 V4', () => {
    test('框 k×10000、框內節點 +3(+ 自身 zIndex 夾於 [−3, 9996])、巢狀框為下一層; 框內連線之 svg z-index +2', async () => {
        const opt = base()
        opt.nodes.push(N('A3', 0, 100, 'A', { zIndex: 5 }), N('A4', 120, 100, 'A', { zIndex: 50000 }), N('A5', 240, 100, 'A', { zIndex: -9 }))
        const w = mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
        await tick(w)
        w.vm.expandSubflow('A2')
        await tick(w, 3)
        const z = (id) => nodeEl(w, id).element.style.zIndex
        //深度優先: A 第 1 層、A2 第 2 層
        expect(z('A')).toBe('10000')
        expect(z('A1')).toBe('10003')
        expect(z('A3')).toBe('10008')
        expect(z('A4')).toBe(String(10003 + 9996))
        expect(z('A5')).toBe('10000')
        expect(z('A2')).toBe('20000')
        expect(z('A2x')).toBe('20003')
        //第 0 層之節點不設圖層 z-index(與無子流程時同一疊序)
        expect(z('B')).toBe('0')
        const svgs = w.findAll('svg.vue-flow__edges').wrappers
        expect(svgs.map(s => s.element.style.zIndex)).toEqual(['', '10002', '20002'])
        //框內連線畫在其框之層
        expect(svgs[1].findAll('.vue-flow__edge').length).toBe(1)
        w.destroy()
    })

    test('V4: 第 0 層連線之容器為同一個 <svg class="vue-flow__edges">, 不因宿主加入 parent 或展開而換元素', async () => {
        const opt = base()
        for (const n of opt.nodes) delete n.parent
        const w = mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
        await tick(w)
        const el0 = w.vm.$refs.edgeRenderer.$el
        expect(el0.tagName.toLowerCase()).toBe('svg')
        expect(el0.getAttribute('class')).toBe('vue-flow__edges')
        //宿主改為含子流程之資料(同一陣列加 parent)
        w.vm.$set(opt.nodes.find(n => n.id === 'A1'), 'parent', 'A')
        w.vm.$set(opt.nodes.find(n => n.id === 'A2'), 'parent', 'A')
        await tick(w, 3)
        expect(w.vm.subflowScene).not.toBe(null)
        expect(w.vm.$refs.edgeRenderer.$el).toBe(el0)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        expect(w.vm.$refs.edgeRenderer.$el).toBe(el0)
        expect(el0.style.zIndex).toBe('')
        expect(w.findAll('svg.vue-flow__edges').length).toBe(2)
        w.destroy()
    })
})

describe('C6 命中(§14.4)', () => {
    test('框頭 = 該節點: 點擊選取並發 node-click(原物件)', async () => {
        const { w, orig } = mountFlow()
        await tick(w)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        await clickOn(w, w.find('.vue-flow__node[data-id="A"] .vue-flow__subflow-head .vue-flow__subflow-title').element)
        const ev = w.emitted('node-click')
        expect(ev).toHaveLength(1)
        expect(ev[0][0].node).toBe(orig('A'))
        expect(w.vm.selectedNodes).toEqual(['A'])
        w.destroy()
    })

    test('框身空白 = 畫布: 單擊清除選取並發 pane-click, 不發 node-click; 雙擊發 canvas-dblclick 不發 node-double-click', async () => {
        const { w } = mountFlow()
        await tick(w)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        w.vm.setSelectedNodes(['B'])
        const body = w.find('.vue-flow__node[data-id="A"] .vue-flow__subflow-body').element
        await clickOn(w, body)
        expect(w.emitted('node-click')).toBeFalsy()
        expect(w.emitted('pane-click')).toHaveLength(1)
        expect(w.vm.selectedNodes).toEqual([])
        body.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, button: 0 }))
        await tick(w)
        expect(w.emitted('node-double-click')).toBeFalsy()
        expect(w.emitted('canvas-dblclick')).toBeTruthy()
        w.destroy()
    })
})

describe('C7 交給宿主之物件為原物件(§14.4)', () => {
    test('框內子節點之 node-click、selection-change 與設定更新皆為原物件', async () => {
        const { w, orig } = mountFlow()
        await tick(w)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        await clickOn(w, w.find('.vue-flow__node[data-id="A1"] .vue-flow__node-body').element)
        expect(w.emitted('node-click')[0][0].node).toBe(orig('A1'))
        const sel = w.emitted('selection-change')
        expect(sel[sel.length - 1][0].nodes[0]).toBe(orig('A1'))
        //設定表單之更新(NodeWrapper.onSettingsUpdate → WFlowVue)寫回原物件
        nw(w, 'A1').vm.onSettingsUpdate('faceColor', '#ff0000')
        await tick(w)
        expect(orig('A1').faceColor).toBe('#ff0000')
        const up = w.emitted('node-settings-update')
        expect(up[up.length - 1][0].node).toBe(orig('A1'))
        w.destroy()
    })

    test('框內連線: 渲染者為副本(轉折點已平移), conn-click 交原物件; 最上層連線即原物件', async () => {
        const { w, opt } = mountFlow()
        await tick(w)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        expect(ew(w, 'e1').props('conn')).toBe(opt.conns[0])
        const view = ew(w, 'e3').props('conn')
        expect(view).not.toBe(opt.conns[1])
        //轉折點 = 資料 (150,20) + 內容原點 (38, 82)
        expect(view.points).toEqual([[188, 102]])
        expect(opt.conns[1].points).toEqual([[150, 20]])
        ew(w, 'e3').vm.onClick({})
        const ev = w.emitted('conn-click')
        expect(ev[ev.length - 1][0].conn).toBe(opt.conns[1])
        w.destroy()
    })
})

describe('C8 寫回座標(§14.4)', () => {
    test('拖曳框內子節點: ghost 跟手(畫面座標), 放開寫回資料座標(扣內容原點), update:nodes / node-drag-stop 交原物件', async () => {
        const { w, orig } = mountFlow()
        await tick(w)
        w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
        w.vm.expandSubflow('A')
        await tick(w, 3)
        press(w.find('.vue-flow__node[data-id="A1"] .vue-flow__node-body').element, 100, 100)
        move(140, 130)
        await tick(w)
        //ghost: 畫面座標 (38,82) + (40,30)
        expect(translateOf(nodeEl(w, 'A1').element)).toEqual({ x: 78, y: 112 })
        //放開前宿主資料不變
        expect(orig('A1').position).toEqual({ x: 0, y: 0 })
        release(140, 130)
        await tick(w, 3)
        expect(orig('A1').position).toEqual({ x: 40, y: 30 })
        expect(orig('A2').position).toEqual({ x: 200, y: 0 })
        expect(orig('A').position).toEqual({ x: 10, y: 20 })
        const stop = w.emitted('node-drag-stop')
        expect(stop[stop.length - 1][0].node).toBe(orig('A1'))
        const up = w.emitted('update:nodes')
        expect(up[up.length - 1][0].find(n => n.id === 'A1')).toBe(orig('A1'))
        w.destroy()
    })

    test('拖曳框頭: 移動該節點, 子孫隨之(畫面), 子孫之資料座標不變', async () => {
        const { w, orig } = mountFlow()
        await tick(w)
        w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
        w.vm.expandSubflow('A')
        await tick(w, 3)
        press(w.find('.vue-flow__node[data-id="A"] .vue-flow__subflow-head').element, 100, 100)
        move(150, 120)
        await tick(w)
        //拖曳中框之子節點隨框之 ghost 移動
        expect(translateOf(nodeEl(w, 'A').element)).toEqual({ x: 60, y: 40 })
        expect(translateOf(nodeEl(w, 'A1').element)).toEqual({ x: 88, y: 102 })
        release(150, 120)
        await tick(w, 3)
        expect(orig('A').position).toEqual({ x: 60, y: 40 })
        expect(orig('A1').position).toEqual({ x: 0, y: 0 })
        expect(orig('A2').position).toEqual({ x: 200, y: 0 })
        w.destroy()
    })

    test('框與其子孫同時拖曳: 先依拖曳當下之場景全部換算再寫回 → 框移動、子孫資料不變', async () => {
        const { w, orig } = mountFlow()
        await tick(w)
        w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
        w.vm.expandSubflow('A')
        await tick(w, 3)
        w.vm.setSelectedNodes(['A', 'A1', 'B'])
        press(w.find('.vue-flow__node[data-id="A"] .vue-flow__subflow-head').element, 100, 100)
        move(130, 110)
        release(130, 110)
        await tick(w, 3)
        expect(orig('A').position).toEqual({ x: 40, y: 30 })
        expect(orig('A1').position).toEqual({ x: 0, y: 0 })
        expect(orig('B').position).toEqual({ x: 430, y: 40 })
        w.destroy()
    })

    test('縮放框內子節點: 以縮放開始時之內容原點換算寫回(縮放中框之內容原點改變亦然)', async () => {
        //R 之子內容較窄(包絡 180 < 300 − 56): 框寬取最小寬 300, 子內容置中; 縮放 R2 使包絡變寬 → 內容原點於縮放中左移
        const opt = {
            width: 800,
            height: 600,
            nodes: [N('R', 0, 0), N('R1', 0, 0, 'R'), N('R2', 120, 0, 'R', { width: 60 })],
            conns: [],
        }
        const w = mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
        await tick(w)
        w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
        w.vm.expandSubflow('R')
        await tick(w, 3)
        //開始: 內容原點 x = (300 − 180)/2 = 60; R2 之畫面 x = 180
        expect(translateOf(nodeEl(w, 'R2').element)).toEqual({ x: 180, y: 62 })
        await nodeEl(w, 'R2').trigger('mouseenter')
        await tick(w)
        press(w.find('.vue-flow__node[data-id="R2"] .vue-flow__resize--bottom-right').element, 300, 300)
        move(340, 310)
        await tick(w, 3)
        //縮放中框依即時尺寸重排: 包絡 220 → 內容原點 x = 40
        expect(w.vm.subflowScene.offsets.get('R2')).toEqual({ x: 40, y: 62 })
        release(340, 310)
        await tick(w, 3)
        //右下角縮放不移動左上: 資料位置不變(以開始時之內容原點 60 換算; 以即時者 40 換算會得 140)
        expect(opt.nodes[2].position).toEqual({ x: 120, y: 0 })
        expect(opt.nodes[2].width).toBe(100)
        expect(opt.nodes[2].height).toBe(50)
        expect(opt.nodes[1].position).toEqual({ x: 0, y: 0 })
        w.destroy()
    })

    test('框內連線之轉折點: 設定更新之座標為畫面座標, 寫回時換為資料座標', async () => {
        const { w, opt } = mountFlow()
        await tick(w)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        ew(w, 'e3').vm.onSettingsUpdate('points', [[200, 110], { x: 300, y: 90 }])
        await tick(w)
        //內容原點 (38, 82)
        expect(opt.conns[1].points).toEqual([[162, 28], { x: 262, y: 8 }])
        const up = w.emitted('conn-settings-update')
        expect(up[up.length - 1][0].conn).toBe(opt.conns[1])
        //最上層連線不換算
        ew(w, 'e1').vm.onSettingsUpdate('points', [[50, 60]])
        expect(opt.conns[0].points).toEqual([[50, 60]])
        w.destroy()
    })
})

describe('C9 收合之選取清理與次序(§14.6)', () => {
    test('被隱藏者自選取移除; 次序: subflow-expand-change(監聽器內已為清理後之選取)→ selection-change 一次', async () => {
        const log = []
        let wref = null
        const { w, orig } = mountFlow({}, {
            'subflow-expand-change': (p) => log.push(['expand', p.expandedIds.slice(), wref.vm.selectedNodes.slice(), wref.vm.selectedConns.slice()]),
            'selection-change': (p) => log.push(['selection', p.nodes.map(n => n.id), p.conns.map(c => c.id)]),
        })
        wref = w
        await tick(w)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        w.vm.setSelectedNodes(['A1', 'B'])
        w.vm.setSelectedConns(['e3'])
        log.length = 0
        expect(w.vm.collapseSubflow('A')).toBe(true)
        expect(log).toEqual([
            ['expand', [], ['B'], []],
            ['selection', ['B'], []],
        ])
        //selection-change 交原物件
        expect(w.emitted('selection-change').slice(-1)[0][0].nodes[0]).toBe(orig('B'))
        w.destroy()
    })

    test('選取未受影響者不發 selection-change; 展開不改選取', async () => {
        const { w } = mountFlow()
        await tick(w)
        w.vm.setSelectedNodes(['B'])
        w.vm.expandSubflow('A')
        w.vm.collapseSubflow('A')
        expect(w.emitted('subflow-expand-change')).toHaveLength(2)
        expect(w.emitted('selection-change')).toBeFalsy()
        expect(w.vm.selectedNodes).toEqual(['B'])
        w.destroy()
    })

    test('展開/收合時取消進行中之拖曳: ghost 復原, 不寫回、不發 update:nodes', async () => {
        const { w, orig } = mountFlow()
        await tick(w)
        w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
        press(w.find('.vue-flow__node[data-id="B"] .vue-flow__node-body').element, 100, 100)
        move(150, 150)
        await tick(w)
        expect(w.vm.activeGesture).toBe('drag')
        w.vm.expandSubflow('A')
        await tick(w)
        expect(w.vm.activeGesture).toBe(null)
        release(150, 150)
        await tick(w, 3)
        expect(orig('B').position).toEqual({ x: 400, y: 30 })
        expect(translateOf(nodeEl(w, 'B').element)).toEqual({ x: 400, y: 30 })
        expect(w.emitted('update:nodes')).toBeFalsy()
        w.destroy()
    })

    test('展開/收合時取消進行中之縮放: 不提交尺寸', async () => {
        const { w, orig } = mountFlow()
        await tick(w)
        w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
        await nodeEl(w, 'B').trigger('mouseenter')
        await tick(w)
        press(w.find('.vue-flow__node[data-id="B"] .vue-flow__resize--bottom-right').element, 300, 300)
        move(350, 350)
        await tick(w)
        expect(w.vm.activeGesture).toBe('resize')
        w.vm.expandSubflow('A')
        await tick(w)
        expect(w.vm.activeGesture).toBe(null)
        release(350, 350)
        await tick(w, 3)
        expect(orig('B').width).toBe(100)
        expect(orig('B').height).toBe(40)
        expect(w.emitted('update:nodes')).toBeFalsy()
        w.destroy()
    })
})

describe('C10 公開方法(§14.2)', () => {
    test('回傳、祖先一併展開、子孫展開狀態保留、全部展開/收合', async () => {
        const { w } = mountFlow()
        await tick(w)
        expect(w.vm.isSubflowHost('A')).toBe(true)
        expect(w.vm.expandSubflow('B')).toBe(false) //無子節點
        expect(w.vm.expandSubflow('nope')).toBe(false) //不存在
        //展開 A2: 祖先 A 一併展開; changed 依祖先 → 自身
        expect(w.vm.expandSubflow('A2')).toBe(true)
        expect(w.emitted('subflow-expand-change')[0][0]).toEqual({ expandedIds: ['A', 'A2'], changed: [{ id: 'A', expanded: true }, { id: 'A2', expanded: true }] })
        expect(w.vm.expandSubflow('A2')).toBe(false) //已展開且祖先皆展開
        await tick(w, 3)
        expect(renderedIds(w)).toEqual(['A', 'A1', 'A2', 'A2x', 'B'])
        //收合 A: A2 之展開狀態保留(含祖先收合而暫不可見者)
        expect(w.vm.collapseSubflow('A')).toBe(true)
        expect(w.vm.getExpandedSubflowIds()).toEqual(['A2'])
        await tick(w, 3)
        expect(renderedIds(w)).toEqual(['A', 'B'])
        expect(w.vm.expandSubflow('A')).toBe(true)
        await tick(w, 3)
        expect(renderedIds(w)).toEqual(['A', 'A1', 'A2', 'A2x', 'B'])
        expect(w.vm.collapseAllSubflows()).toBe(true)
        expect(w.emitted('subflow-expand-change').slice(-1)[0][0]).toEqual({ expandedIds: [], changed: [{ id: 'A', expanded: false }, { id: 'A2', expanded: false }] })
        expect(w.vm.expandAllSubflows()).toBe(true)
        expect(w.vm.expandAllSubflows()).toBe(false)
        w.destroy()
    })

    test('getExpandedSubflowIds 依 opt.nodes 之順序(非展開之先後)', async () => {
        const { w } = mountFlow()
        await tick(w)
        w.vm.expandSubflow('A')
        w.vm.expandSubflow('A2')
        w.vm.collapseSubflow('A')
        w.vm.expandSubflow('A')
        //展開先後為 A2、A; opt.nodes 順序為 A、A2
        expect(w.vm.subflowExpanded).toEqual(['A2', 'A'])
        expect(w.vm.getExpandedSubflowIds()).toEqual(['A', 'A2'])
        w.destroy()
    })

    test.each([
        ['undefined', undefined], ['null', null], ['物件', { id: 'A' }], ['陣列', ['A']], ['布林', true], ['函式', () => 'A'],
    ])('必填參數型別不符(%s)回 false, 不拋錯、不發事件', async (_, bad) => {
        const { w } = mountFlow()
        await tick(w)
        expect(w.vm.expandSubflow(bad)).toBe(false)
        expect(w.vm.collapseSubflow(bad)).toBe(false)
        expect(w.emitted('subflow-expand-change')).toBeFalsy()
        w.destroy()
    })

    test('數值 id 照收; 以 "1" 指定 id 1 亦可, 交回之 id 為原值(§16.1; 原載嚴格相等而 "1" 不收, 2026-12-10 改)', async () => {
        const opt = { width: 800, height: 600, nodes: [N(1, 0, 0), N(2, 0, 0, 1)], conns: [] }
        const w = mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
        await tick(w)
        expect(w.vm.expandSubflow('1')).toBe(true)
        expect(w.vm.getExpandedSubflowIds()).toEqual([1])
        expect(w.emitted('subflow-expand-change')[0][0].changed).toEqual([{ id: 1, expanded: true }])
        //已展開: 以 1 再展開為無變動
        expect(w.vm.expandSubflow(1)).toBe(false)
        expect(w.vm.collapseSubflow('1')).toBe(true)
        expect(w.vm.getExpandedSubflowIds()).toEqual([])
        expect(w.emitted('subflow-expand-change')[1][0].changed).toEqual([{ id: 1, expanded: false }])
        w.destroy()
    })

    test('宿主抽換 nodes 使展開者已無子節點: 自展開集合移除, 不發事件', async () => {
        const { w, opt } = mountFlow()
        await tick(w)
        w.vm.expandSubflow('A2')
        const n0 = w.emitted('subflow-expand-change').length
        //A2x 改為最上層: A2 已無子節點
        opt.nodes.find(n => n.id === 'A2x').parent = null
        await tick(w, 3)
        expect(w.vm.getExpandedSubflowIds()).toEqual(['A'])
        expect(w.emitted('subflow-expand-change').length).toBe(n0)
        w.destroy()
    })
})

describe('C11 視口(§14.7)', () => {
    const centerOf = (w) => {
        const vp = w.vm.getViewport()
        const c = w.vm.containerSize()
        return { x: (c.width / 2 - vp.x) / vp.zoom, y: (c.height / 2 - vp.y) / vp.zoom }
    }
    test('panToNode: 不可見者移至最近之可見祖先之中心; 可見之框內子節點以框內位置; 展開之節點以框之矩形', async () => {
        const { w } = mountFlow()
        await tick(w)
        w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
        //A2x 不可見(A 收合): 以 A(10,20,100×40)之中心
        expect(w.vm.panToNode('A2x', { duration: 0 })).toBe(true)
        expect(centerOf(w)).toEqual({ x: 60, y: 40 })
        w.vm.expandSubflow('A')
        await tick(w, 3)
        //A2x 仍不可見(A2 收合): 以 A2 之畫面矩形(238, 82, 100×40)
        w.vm.panToNode('A2x', { duration: 0 })
        expect(centerOf(w)).toEqual({ x: 288, y: 102 })
        //A 展開: 以框之矩形(10, 20, 356×128)
        w.vm.panToNode('A', { duration: 0 })
        expect(centerOf(w)).toEqual({ x: 188, y: 84 })
        w.destroy()
    })

    test('fitView({ nodeIds }): 不可見者以最近之可見祖先代之(與 panToNode 一致)', async () => {
        const { w } = mountFlow()
        await tick(w)
        w.vm.fitView(undefined, { nodeIds: ['A'] })
        const vpA = w.vm.getViewport()
        w.vm.setViewport({ x: 3, y: 4, zoom: 0.7 })
        expect(w.vm.fitView(undefined, { nodeIds: ['A2x'] })).toBe(true)
        expect(w.vm.getViewport()).toEqual(vpA)
        w.destroy()
    })
})

describe('C12 同角讓位(§6〈與子流程鈕同角之讓位〉)', () => {
    const leftOf = (btn) => btn.element.style.left
    test.each([
        //[opt, 是否讓位]
        [{ nodesSettingsTrigger: 'hover', nodesSettingsCorner: 'top-left' }, true],
        [{ nodesSettingsTrigger: 'hover', nodesSettingsCorner: 'top-right' }, false],
        [{ nodesSettingsTrigger: 'dblclick', nodesSettingsCorner: 'top-left' }, false],
        [{ nodesSettingsTrigger: 'click', nodesSettingsCorner: 'top-left' }, false],
        [{ nodesSettingsTrigger: 'hover', nodesSettingsCorner: 'top-left', nodesSettingsEnabled: false }, false],
        [{ nodesSettingsTrigger: 'hover', nodesSettingsCorner: 'top-left', nodesDraggable: false }, false],
        //不看是否上鎖(上鎖與解鎖之間鈕不跳動)
        [{ nodesSettingsTrigger: 'hover', nodesSettingsCorner: 'top-left', locked: true }, true],
    ])('展開鈕(左上): %j → 讓位 %s', async (o, shifted) => {
        const { w } = mountFlow(o)
        await tick(w)
        //讓位: 沿水平邊往內移 26px(鈕寬 22 + 間隙 4); 外凸 −8px
        expect(leftOf(btnOf(w, 'A'))).toBe(shifted ? '18px' : '-8px')
        //收合鈕同一套規則
        w.vm.expandSubflow('A')
        await tick(w, 3)
        expect(leftOf(btnOf(w, 'A'))).toBe(shifted ? '18px' : '-8px')
        w.destroy()
    })

    test('nodesSettingsCorner:auto 依開啟方向(預設 right → 右上); 展開鈕在右上時讓位(right 屬性)', async () => {
        const { w } = mountFlow({ nodesSettingsTrigger: 'hover', nodesExpandCorner: 'top-right' })
        await tick(w)
        expect(btnOf(w, 'A').element.style.right).toBe('18px')
        w.destroy()
    })

    test('同一實例上鎖 → 解鎖: 讓位不變', async () => {
        const { w } = mountFlow({ nodesSettingsTrigger: 'hover', nodesSettingsCorner: 'top-left' })
        await tick(w)
        expect(leftOf(btnOf(w, 'A'))).toBe('18px')
        w.vm.toggleInteractive()
        await tick(w)
        expect(leftOf(btnOf(w, 'A'))).toBe('18px')
        w.vm.toggleInteractive()
        await tick(w)
        expect(leftOf(btnOf(w, 'A'))).toBe('18px')
        w.destroy()
    })

    test.each([
        [{}, ['17.5px', '12px']],
        [{ nodesExpandCorner: 'top-right' }, ['12px', '17.5px']],
        [{ nodesExpandCorner: 'bottom-left' }, ['12px', '12px']],
        [{ nodesSettingsTrigger: 'hover', nodesSettingsCorner: 'top-left' }, ['43.5px', '12px']],
        [{ nodesSettingsTrigger: 'hover' }, ['17.5px', '17.5px']],
        [{ nodesSettingsTrigger: 'hover', nodesSettingsCorner: 'top-left', locked: true }, ['43.5px', '12px']],
        [{ nodesSettingsTrigger: 'hover', nodesSettingsCorner: 'top-left', nodesSettingsEnabled: false }, ['17.5px', '12px']],
        [{ nodesExpandEnabled: false }, ['12px', '12px']],
    ])('框頭內距: 上緣有圓鈕之側讓出其寬(%j)', async (o, want) => {
        const { w } = mountFlow(o)
        await tick(w)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        const s = w.find('.vue-flow__node[data-id="A"] .vue-flow__subflow-head').element.style
        expect([s.paddingLeft, s.paddingRight]).toEqual(want)
        w.destroy()
    })

    test.each([
        ['auto', 'top-right'], ['top-left', 'top-left'], ['top-right', 'top-right'], ['bottom-left', 'bottom-left'], ['bottom-right', 'bottom-right'],
    ])('nodesSettingsCorner=%s → 齒輪錨點角 %s(框頭 hover 時齒輪亦在框之該角)', async (corner, cls) => {
        const { w } = mountFlow({ nodesSettingsTrigger: 'hover', nodesSettingsCorner: corner })
        await tick(w)
        await nodeEl(w, 'B').trigger('mouseenter')
        await tick(w)
        expect(w.find('.vue-flow__node[data-id="B"] .vue-flow__node-settings-anchor').classes()).toContain('vue-flow__node-settings-anchor--' + cls)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        await nodeEl(w, 'A').trigger('mouseenter')
        await tick(w)
        expect(w.find('.vue-flow__node[data-id="A"] .vue-flow__node-settings-anchor').classes()).toContain('vue-flow__node-settings-anchor--' + cls)
        w.destroy()
    })
})

describe('C13 告知(§12 第 7 項、§14.1、§14.5)', () => {
    const warned = () => warnSpy.mock.calls.map(c => c[0])
    test('懸空與自身 parent: 一則(不含 id); 不建場景', async () => {
        const opt = { width: 800, height: 600, nodes: [N('a', 0, 0, 'zzz'), N('b', 0, 0, 'b'), N('c', 0, 0, 'yyy')], conns: [] }
        const w = mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
        await tick(w)
        expect(warned().filter(m => m.indexOf('node.parent') >= 0)).toEqual(['[w-flow-vue] invalid node.parent: must be the id of another node, using top level'])
        expect(w.vm.subflowScene).toBe(null)
        expect(renderedIds(w)).toEqual(['a', 'b', 'c'])
        w.destroy()
    })

    test('成環: 一則; 環上全部為最上層', async () => {
        const opt = { width: 800, height: 600, nodes: [N('p', 0, 0, 'q'), N('q', 0, 0, 'p'), N('r', 0, 0, 'r2'), N('r2', 0, 0, 'r')], conns: [] }
        const w = mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
        await tick(w)
        expect(warned().filter(m => m.indexOf('node.parent') >= 0)).toEqual(['[w-flow-vue] invalid node.parent: parent chain forms a cycle, using top level'])
        expect(renderedIds(w)).toEqual(['p', 'q', 'r', 'r2'])
        w.destroy()
    })

    test('跨層連線: 不畫, 一則(不含 id), 收合與展開不重複告知', async () => {
        const opt = base()
        opt.conns.push({ id: 'x1', from: 'A2', to: 'B' }, { id: 'x2', from: 'A1', to: 'B' })
        const w = mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
        await tick(w)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        w.vm.collapseSubflow('A')
        await tick(w, 3)
        expect(ew(w, 'x1')).toBeUndefined()
        expect(warned().filter(m => m.indexOf('across') >= 0)).toEqual(['[w-flow-vue] conns across subflow levels are not drawn'])
        w.destroy()
    })

    test('四角鍵值域外: 告知並回退預設', async () => {
        const { w } = mountFlow({ nodesExpandCorner: 'middle', nodesSettingsCorner: 'center' })
        await tick(w)
        expect(w.vm.nodesExpandCorner).toBe('top-left')
        expect(w.vm.nodesSettingsCorner).toBe('auto')
        expect(btnOf(w, 'A').classes()).toContain('vue-flow__node-expand--top-left')
        const ms = warned()
        expect(ms).toContain('[w-flow-vue] invalid opt.nodesExpandCorner: must be one of \'top-left\', \'top-right\', \'bottom-right\', \'bottom-left\', using default \'top-left\'')
        expect(ms).toContain('[w-flow-vue] invalid opt.nodesSettingsCorner: must be one of \'auto\', \'top-left\', \'top-right\', \'bottom-right\', \'bottom-left\', using default \'auto\'')
        //子流程之 opt 鍵不被當成未知鍵
        expect(ms.filter(m => m.indexOf('unknown opt keys') >= 0)).toEqual([])
        w.destroy()
    })

    //§17.12: 布林鍵, 非布林者告知一次並視為未給(false); 未給、null、布林皆不告知; 不被當成未知鍵(nodesSubflow 前綴)
    test('opt.nodesSubflowFrameCoversConns 值域外: 告知並回退 false', async () => {
        const msg = '[w-flow-vue] invalid opt.nodesSubflowFrameCoversConns: must be a boolean, using default false'
        for (const v of ['true', 1]) {
            warnSpy.mockClear()
            const { w } = mountFlow({ nodesSubflowFrameCoversConns: v })
            await tick(w)
            expect(w.vm.nodesSubflowFrameCoversConns).toBe(false)
            const ms = warned()
            expect(ms.filter(m => m.indexOf('nodesSubflowFrameCoversConns') >= 0)).toEqual([msg])
            w.destroy()
        }
        for (const v of [true, false, undefined, null]) {
            expect(collectOptIssues({ nodesSubflowFrameCoversConns: v })).toEqual([])
        }
        expect(collectOptIssues({ nodesSubflowFrameCoversConns: 'true' })).toEqual([msg.replace('[w-flow-vue] ', '')])
    })

    //§17.12「告知一次」: 同一實例內值由 'true' 改為 1(同一訊息)不再告知; 改為 true 生效
    test('opt.nodesSubflowFrameCoversConns 同一實例內換另一個值域外之值: 只告知一次; 改為 true 即生效', async () => {
        const msg = '[w-flow-vue] invalid opt.nodesSubflowFrameCoversConns: must be a boolean, using default false'
        warnSpy.mockClear()
        const { w, opt } = mountFlow({ nodesSubflowFrameCoversConns: 'true' })
        await tick(w)
        await w.setProps({ opt: { ...opt, nodesSubflowFrameCoversConns: 1 } })
        await tick(w)
        expect(w.vm.nodesSubflowFrameCoversConns).toBe(false)
        expect(warned().filter(m => m.indexOf('nodesSubflowFrameCoversConns') >= 0)).toEqual([msg])
        await w.setProps({ opt: { ...opt, nodesSubflowFrameCoversConns: true } })
        await tick(w)
        expect(w.vm.nodesSubflowFrameCoversConns).toBe(true)
        expect(warned().filter(m => m.indexOf('nodesSubflowFrameCoversConns') >= 0)).toEqual([msg])
        w.destroy()
    })

    //§14.2 / §6: 值域內之每個值皆不告知(只有值域外才告知; 未給或 null 視為未給)
    test.each([
        ['nodesExpandCorner', ['top-left', 'top-right', 'bottom-right', 'bottom-left', undefined, null]],
        ['nodesSettingsCorner', ['auto', 'top-left', 'top-right', 'bottom-right', 'bottom-left', undefined, null]],
    ])('四角鍵值域內(%s): 不告知', (key, values) => {
        for (const v of values) {
            expect(collectOptIssues({ [key]: v })).toEqual([])
        }
        //對照: 同鍵之值域外確會告知(證明本案走到該鍵之檢查)
        expect(collectOptIssues({ [key]: 'middle' }).length).toBe(1)
    })
})

describe('C14 建線(§14.5、§14.4)', () => {
    const levelOf = (m) => (id) => (Object.prototype.hasOwnProperty.call(m, id) ? m[id] : null)
    test('assessGraphConnection: 不同層 → different-level; 優先序在 missing-node 之後、duplicate 之前; 未給 levelOf 不判定', () => {
        const nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
        const lv = levelOf({ c: 'a' })
        let calls = 0
        const validator = () => {
            calls++
            return true
        }
        //不同層
        expect(assessGraphConnection({ from: 'b', to: 'c' }, nodes, [], validator, lv)).toEqual({ valid: false, reason: 'different-level' })
        //validator 不會收到不同層之候選
        expect(calls).toBe(0)
        //missing-node 先於 different-level
        expect(assessGraphConnection({ from: 'b', to: 'zz' }, nodes, [], null, lv).reason).toBe('missing-node')
        //different-level 先於 duplicate
        expect(assessGraphConnection({ from: 'b', to: 'c' }, nodes, [{ from: 'b', to: 'c' }], null, lv).reason).toBe('different-level')
        //同層照常
        expect(assessGraphConnection({ from: 'a', to: 'b' }, nodes, [], null, lv)).toEqual({ valid: true, reason: null })
        //未給 levelOf(無子流程): 不判定層級
        expect(assessGraphConnection({ from: 'b', to: 'c' }, nodes, [], null, null)).toEqual({ valid: true, reason: null })
    })

    test('元件: 自框內子節點拖線至最上層節點之把手 → 不建, connect-end 之 reason 為 different-level; 同層者照常建線', async () => {
        const { w, opt } = mountFlow()
        await tick(w)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        const handleOf = (id, side) => w.find(`.vue-flow__node[data-id="${id}"] .vue-flow__handle[data-handle-position="${side}"]`).element
        const dragLine = (fromId, toEl) => {
            handleOf(fromId, 'bottom').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: 1, clientY: 1 }))
            document.elementFromPoint = () => toEl
            document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, buttons: 1, clientX: 50, clientY: 50 }))
            document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 50, clientY: 50 }))
        }
        const n0 = opt.conns.length
        const tgtB = handleOf('B', 'top')
        dragLine('A1', tgtB)
        expect(opt.conns.length).toBe(n0)
        expect(w.emitted('connect-end').slice(-1)[0][1]).toMatchObject({ valid: false, reason: 'different-level' })
        //同層(A1 → A2, 已有 e3: A2 → A1 不重複)照常
        dragLine('A2', handleOf('A1', 'top'))
        expect(opt.conns.length).toBe(n0 + 1)
        expect(opt.conns[opt.conns.length - 1]).toMatchObject({ from: 'A2', to: 'A1' })
        w.destroy()
    })

    test('被較高圖層之框整個蓋住之節點不作為建線落點(視同游標下無把手)', async () => {
        //C 位於 A 展開後之框內(資料座標同層, 畫面被框身蓋住)
        const opt = base()
        opt.nodes.push(N('C', 100, 60))
        const w = mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
        await tick(w)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        expect(w.vm.subflowScene.covered.has('C')).toBe(true)
        const handleOf = (id, side) => w.find(`.vue-flow__node[data-id="${id}"] .vue-flow__handle[data-handle-position="${side}"]`).element
        handleOf('B', 'bottom').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: 1, clientY: 1 }))
        document.elementFromPoint = () => handleOf('C', 'top')
        document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 50, clientY: 50 }))
        expect(opt.conns.find(c => c.from === 'B' && c.to === 'C')).toBeUndefined()
        expect(w.emitted('connect-end').slice(-1)[0][1]).toMatchObject({ valid: false, reason: 'no-endpoint' })
        w.destroy()
    })
})

//外審(2026-12-09)指出而補之規格句; 每案先以不觸發缺陷之對照確認情境有鑑別力
describe('C15 外審補案(§14.2、§14.3、§14.4、§14.6)', () => {
    test('§14.4 node.dragHandle 不套用於框: 框頭整體可拖曳(收合時仍只能自 dragHandle 拖)', async () => {
        const opt = base()
        opt.nodes[0].dragHandle = '.grip'
        const w = mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
        await tick(w)
        w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
        //對照: 收合時按在節點本體(非 .grip)不拖
        press(nodeEl(w, 'A').element, 30, 30)
        move(80, 60)
        release(80, 60)
        await tick(w, 3)
        //以純物件副本比對: 失敗時 jest 格式化 Vue 響應式物件之差異會崩潰而遮掉訊息
        expect({ ...opt.nodes[0].position }).toEqual({ x: 10, y: 20 })
        w.vm.expandSubflow('A')
        await tick(w, 3)
        expect(w.find('.vue-flow__node[data-id="A"] .grip').exists()).toBe(false) //前提: 框中無自訂內容
        press(w.find('.vue-flow__node[data-id="A"] .vue-flow__subflow-head').element, 100, 100)
        move(150, 120)
        release(150, 120)
        await tick(w, 3)
        expect({ ...opt.nodes[0].position }).toEqual({ x: 60, y: 40 })
        w.destroy()
    })

    test('§14.6 複選模式下展開/收合鈕之點擊不切換; 放開複選鍵後照常', async () => {
        const { w } = mountFlow()
        await tick(w)
        w.vm.keysPressed = { Shift: true }
        await tick(w)
        expect(w.vm.isMultiSelectActive).toBe(true) //前提: 已進入複選模式
        btnOf(w, 'A').element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }))
        await tick(w, 3)
        expect(w.vm.getExpandedSubflowIds()).toEqual([])
        expect(w.emitted('subflow-expand-change')).toBeUndefined()
        w.vm.keysPressed = {}
        await tick(w)
        btnOf(w, 'A').element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }))
        await tick(w, 3)
        expect(w.vm.getExpandedSubflowIds()).toEqual(['A'])
        w.destroy()
    })

    test('§14.6 場景改變取消尚未跨拖曳門檻之按住追蹤: 其後移動不啟動拖曳', async () => {
        const { w, orig } = mountFlow()
        await tick(w)
        w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
        //對照: 不改變場景時, 同一操作會拖動 B
        press(nodeEl(w, 'B').element, 30, 30)
        move(80, 60)
        release(80, 60)
        await tick(w, 3)
        //以純物件副本比對(同上案)
        expect({ ...orig('B').position }).toEqual({ x: 450, y: 60 })
        //按住(未跨門檻)→ 宿主以公開方法展開 → 移動跨門檻並放開: 不拖
        press(nodeEl(w, 'B').element, 30, 30)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        move(80, 60)
        release(80, 60)
        await tick(w, 3)
        expect({ ...orig('B').position }).toEqual({ x: 450, y: 60 })
        expect(w.vm.activeGesture).toBe(null)
        w.destroy()
    })

    test('§14.3 縮放因展開而取消: 量測還原為縮放前之值, 框之寬不取縮放預覽', async () => {
        //A 未宣告寬高(框之「節點寬」取量測), 縮放預覽寫入 nodeInternals
        const mk = () => {
            const opt = base()
            delete opt.nodes[0].width
            delete opt.nodes[0].height
            return opt
        }
        //對照: 未縮放即展開之框寬
        const w0 = mount(WFlowVue, { propsData: { opt: mk() }, attachTo: document.body })
        await tick(w0)
        w0.vm.expandSubflow('A')
        await tick(w0, 3)
        const W0 = w0.vm.subflowScene.frames.get('A').width
        w0.destroy()
        const opt = mk()
        const w = mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
        await tick(w)
        w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
        //nodeInternals 為 Map(裁示 8), 值為量測格(未量測之欄位為 null): 比對格之欄位
        const snapA = () => {
            const c = w.vm.nodeInternals.get('A')
            return c ? JSON.stringify({ width: c.width, height: c.height }) : null
        }
        const before = snapA()
        await nodeEl(w, 'A').trigger('mouseenter')
        await tick(w)
        press(w.find('.vue-flow__node[data-id="A"] .vue-flow__resize--bottom-right').element, 300, 300)
        move(300 + W0 + 200, 310)
        await tick(w, 3)
        expect(w.vm.nodeInternals.get('A').width).toBeGreaterThan(W0) //前提: 預覽寬大於框寬(取預覽即可觀察)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        expect(w.vm.activeGesture).toBe(null)
        expect(snapA()).toBe(before)
        expect(w.vm.subflowScene.frames.get('A').width).toBe(W0)
        release(300 + W0 + 200, 310)
        await tick(w, 3)
        expect(opt.nodes[0].width).toBeUndefined() //取消不提交
        w.destroy()
    })

    test('§14.3 展開期間宿主改寬高: 框以宣告之寬高優先(不沿用收合時之量測)', async () => {
        const { w, orig } = mountFlow()
        await tick(w)
        //模擬真瀏覽器之量測(jsdom 之 offsetWidth 為 0, 不會覆蓋宣告值)
        w.vm.onNodeDimensions({ nodeId: 'A', width: 100, height: 40 })
        w.vm.expandSubflow('A')
        await tick(w, 3)
        expect(w.vm.subflowScene.frames.get('A').width).toBe(356) //max(100, 300 + 56, 300)
        orig('A').width = 520
        orig('A').height = 300
        await tick(w, 3)
        expect(w.vm.subflowScene.frames.get('A').width).toBe(520)
        expect(w.vm.subflowScene.frames.get('A').height).toBe(300)
        w.destroy()
    })

    test('§14.2 getExpandedSubflowIds 於 elements-deleted 監聽器內即不列已無子節點者', async () => {
        let seen = null
        const listeners = {
            'elements-deleted': () => {
                seen = w.vm.getExpandedSubflowIds()
            }
        }
        const { w } = mountFlow(null, listeners)
        await tick(w)
        w.vm.expandSubflow('A2')
        await tick(w, 3)
        expect(w.vm.getExpandedSubflowIds()).toEqual(['A', 'A2']) //前提: A2 展開(祖先 A 一併)
        const r = await w.vm.deleteNodes(['A2x'], { confirm: false })
        expect(r.ok).toBe(true)
        expect(seen).toEqual(['A'])
        await tick(w, 3)
        expect(w.vm.getExpandedSubflowIds()).toEqual(['A'])
        w.destroy()
    })

    test('§16.1 subflowInfo 以比對鍵為鍵(數字 id 之子流程照常展開與計數; parent 寫 7 或 "7" 者皆計入; 原載嚴格相等, 2026-12-10 改)', async () => {
        const opt = {
            width: 800,
            height: 600,
            nodes: [N(7, 10, 20), N('7x', 0, 0, 7), N('7y', 150, 0, '7'), N('Q', 500, 20)],
            conns: [],
        }
        const w = mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
        await tick(w)
        expect(w.vm.subflowInfo.get(7).count).toBe(2)
        expect(w.vm.subflowInfo.get('7')).toBe(w.vm.subflowInfo.get(7))
        expect([...w.vm.subflowInfo.keys()]).toEqual([7])
        expect(w.vm.expandSubflow(7)).toBe(true)
        await tick(w, 3)
        expect(w.find('.vue-flow__node[data-id="7"] .vue-flow__subflow-head').text()).toContain('2 nodes')
        w.destroy()
    })
})
