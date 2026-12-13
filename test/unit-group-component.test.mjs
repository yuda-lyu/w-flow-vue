/**
 * 群組之元件行為(契約 spec/流程_互動契約.md §15; 2026-12-09 B 輪新增)。每案之斷言註解標明對應之節。
 *
 * K1  §15.10 預設路徑: 未給或空陣列時無群組元素、viewNodes / 第 0 層連線為 opt.nodes / opt.conns 本身(同一參照)
 * K2  §15.3 公開方法之回傳與型別檢查(必填參數型別不符回 false)、上層一併展開、子群組狀態保留、getCollapsedGroupIds 依 opt.groups 順序
 * K3  §15.3 事件 group-expand-change { collapsedIds, changed }; 頁籤 click 切換; 複選模式不切換; 不受 locked 影響
 * K4  §15.6 頁籤命中(R3.1): mousedown 不 .stop(window 收得到)、不平移、不發 pane-click、不改選取; 收合框 = 畫布
 * K5  §15.3 次序: 被隱藏之節點與底層連線自選取移除 → group-expand-change(監聽器內已為清理後之選取)→ selection-change 一次
 * K6  §15.5 代理連線(D4): 不選取、conn-click 帶 proxy 與 connIds(全部底層連線, 依 opt.conns 順序)、data-conn-proxy、無齒輪、不入框選
 * K7  §15.7 刪除後之清理(D3): 就地清 nodeIds、elements-deleted.groups、無變動為 []、未給 opt.groups 時無此欄、子流程之子孫一併清
 * K8  §15.8 視口(D2): fitView 全部 / 指定全部成員 / 只含部分 / 收合時以收合框代之; panToNode 移至收合框中心
 * K9  裁示 8: nodeInternals 以 Map 存, 節點 id 1 與 '1' 之量測互不覆蓋(修前以物件之鍵存而相撞)
 * K10 §15.4 樣式鍵: 色改變不重算群組之版面與子流程之場景; 字級改變只重算版面; 數值鍵接受數字字串
 * K11 §15.2 告知: 每類每實例一次
 * K12 §15.9 圖層: 第 0 層不設 z-index; 展開之框內(第 k 層)外框 k×10000+1、頁籤 k×10000+3
 * K13 2026-12-09 外審補案: 宿主改成員使選取被收合 → 自選取移除; 刪除事件內補回成員 → 視為新群組(展開);
 *     共用 nodeIds 陣列之清理紀錄; 代理連線之資訊 popup API 回 false; 宿主資料帶 groupProxy 者為一般連線; 窄收合框不溢出文字
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import EdgeWrapper from '../src/components/edges/EdgeWrapper.vue'
import { computeFitView } from '../src/js/viewport.mjs'

//告知訊息: 逐字抄自契約 §15.1、§15.2(不引用實作之常數, 故本檔於修前版亦可載入而以斷言判紅)
const GROUP_ISSUE_MESSAGES = {
    notArray: 'invalid opt.groups: must be an array, using no groups',
    multiGroup: 'invalid opt.groups: a node belongs to more than one group, using no group for it',
    dangling: 'invalid group.parent: must be the id of another group, using top level',
}

//節點: 位置與尺寸逐筆相異(§6.2)
const RECT = {
    P: { x: 0, y: 0, w: 100, h: 40 },
    Q: { x: 300, y: 20, w: 120, h: 44 },
    R: { x: 320, y: 160, w: 90, h: 36 },
    S: { x: 700, y: 300, w: 110, h: 42 },
}
const N = (id, extra) => ({ id, name: 'N-' + id, position: { x: RECT[id].x, y: RECT[id].y }, width: RECT[id].w, height: RECT[id].h, ...(extra || {}) })
const base = (extra) => ({
    width: 800,
    height: 600,
    fitViewOnInit: false,
    nodes: ['P', 'Q', 'R', 'S'].map(id => N(id)),
    conns: [
        { id: 'cPQ', from: 'P', to: 'Q', name: 'PQ' },
        { id: 'cQR', from: 'Q', to: 'R', name: 'QR' },
        { id: 'cPR', from: 'P', to: 'R', name: 'PR' },
        { id: 'cSP', from: 'S', to: 'P', name: 'SP' },
    ],
    groups: [{ id: 'G', name: 'Grp', nodeIds: ['Q', 'R'] }],
    ...(extra || {}),
})
const mountFlow = (opt, listeners) => mount(WFlowVue, { propsData: { opt }, attachTo: document.body, listeners: listeners || {} })
const tick = async (w, n = 3) => {
    for (let i = 0; i < n; i++) await w.vm.$nextTick()
}
const tabEl = (id) => document.querySelector(`.vue-flow__groups--controls .vue-flow__group-tab[data-group-id="${id}"]`)
const boxEl = (id) => document.querySelector(`.vue-flow__groups--body .vue-flow__group-box[data-group-id="${id}"]`)
const fire = (el, type, init) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...(init || {}) }))
const clickOn = async (w, el) => {
    fire(el, 'mousedown', { buttons: 1, clientX: 5, clientY: 5 })
    fire(el, 'mouseup', { clientX: 5, clientY: 5 })
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 5, clientY: 5 }))
    fire(el, 'click', { clientX: 5, clientY: 5 })
    await tick(w)
}
//契約 §15.4 之算式(另行計算)
const grow = (r, d) => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d })
const union = (rs) => {
    const x0 = Math.min(...rs.map(r => r.x))
    const y0 = Math.min(...rs.map(r => r.y))
    const x1 = Math.max(...rs.map(r => r.x + r.w))
    const y1 = Math.max(...rs.map(r => r.y + r.h))
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}
//頁籤(§15.4): 上緣 = 錨框上緣 − 單行高 22(字級 12.5), 左緣 = 錨框左緣 + 12。頁籤之寬(24 + 標題估算寬 + 10)不影響本檔之範圍:
//本檔之頁籤之左右緣皆落在同一次 fitView 之其他矩形之左右範圍內(各案以前提斷言 TAB_MAX_W 守住), 故寬取 1
const TAB_MAX_W = 100
const tabOf = (anchor) => ({ x: anchor.x + 12, y: anchor.y - 22, w: 1, h: 22 })
const toBounds = (r) => ({ minX: r.x, minY: r.y, maxX: r.x + r.w, maxY: r.y + r.h })
const expectFit = (w, rects, pad) => {
    const want = computeFitView(toBounds(union(rects)), w.vm.containerSize(), { padding: pad, maxZoom: w.vm.zoomMax })
    const got = w.vm.getViewport()
    expect(got.x).toBeCloseTo(want.x, 6)
    expect(got.y).toBeCloseTo(want.y, 6)
    expect(got.zoom).toBeCloseTo(want.zoom, 9)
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

describe('K1 預設路徑(§15.10)', () => {
    test.each([['未給', undefined], ['空陣列', []]])('%s opt.groups: 無群組元素; viewNodes 與第 0 層連線為 opt.nodes / opt.conns 本身', async (_, groups) => {
        const opt = base({ groups })
        if (groups === undefined) delete opt.groups
        const w = mountFlow(opt)
        await tick(w)
        expect(document.querySelector('.vue-flow__groups')).toBe(null)
        expect(w.vm.groupModel).toBe(null)
        expect(w.vm.groupLayout).toBe(null)
        expect(w.vm.viewNodes).toBe(opt.nodes)
        expect(w.vm.edgeConns0).toBe(opt.conns)
        expect(w.vm.edgeNodes).toBe(opt.nodes)
        expect(w.vm.getCollapsedGroupIds()).toEqual([])
        expect(w.vm.collapseAllGroups()).toBe(false)
        expect(w.vm.expandGroupsToLevel(0)).toBe(false)
        expect(warnSpy).not.toHaveBeenCalled()
        w.destroy()
    })
    test('opt.groups 非陣列: 視為未給, 告知一次(§15.1)', async () => {
        const w = mountFlow(base({ groups: { id: 'G' } }))
        await tick(w)
        expect(document.querySelector('.vue-flow__groups')).toBe(null)
        expect(warnSpy.mock.calls.filter(c => String(c[0]).includes(GROUP_ISSUE_MESSAGES.notArray))).toHaveLength(1)
        w.destroy()
    })
})

describe('K2 公開方法(§15.3)', () => {
    const nested = () => base({
        groups: [
            { id: 'OUT', name: 'Outer', nodeIds: ['P'] },
            { id: 'IN', name: 'Inner', nodeIds: ['Q', 'R'], parent: 'OUT' },
            { id: 'X', name: 'Lone', nodeIds: ['S'] },
            { id: 'EMPTY', name: 'none', nodeIds: ['nope'] },
        ],
    })
    test('型別不符、不存在、無節點之群組回 false; 不拋錯', async () => {
        const w = mountFlow(nested())
        await tick(w)
        for (const bad of [undefined, null, true, {}, ['IN'], 'nope', 'EMPTY', NaN]) {
            expect(w.vm.expandGroup(bad)).toBe(false)
            expect(w.vm.collapseGroup(bad)).toBe(false)
        }
        //k 須為 >= 0 之整數或十進位整數字串(wsemi iseint): 小數、負數、非十進位字串、空白、布林、陣列、物件皆回 false
        for (const bad of [-1, 1.5, '1.5', '-1', '0x1', '', ' ', 'abc', true, [], {}, null, undefined, NaN, Infinity]) expect(w.vm.expandGroupsToLevel(bad)).toBe(false)
        expect(w.emitted('group-expand-change')).toBeFalsy()
        w.destroy()
    })
    test('expandGroupsToLevel 收十進位整數字串: \'1\' 與 1 同(深度 ≤ 1 者展開、> 1 者收合)', async () => {
        const a = mountFlow(nested())
        const b = mountFlow(nested())
        await tick(a)
        await tick(b)
        expect(a.vm.expandGroupsToLevel(1)).toBe(true)
        expect(b.vm.expandGroupsToLevel('1')).toBe(true)
        expect(b.vm.getCollapsedGroupIds()).toEqual(a.vm.getCollapsedGroupIds())
        expect(b.vm.getCollapsedGroupIds()).toEqual(['IN'])
        a.destroy()
        b.destroy()
    })
    test('收合/展開之回傳; 子群組狀態保留; 展開子群組一併展開收合中之上層; getCollapsedGroupIds 依 opt.groups 順序', async () => {
        const w = mountFlow(nested())
        await tick(w)
        expect(w.vm.collapseGroup('IN')).toBe(true)
        expect(w.vm.collapseGroup('IN')).toBe(false)
        expect(w.vm.collapseGroup('OUT')).toBe(true)
        //依 opt.groups 之順序(非收合之先後)
        expect(w.vm.getCollapsedGroupIds()).toEqual(['OUT', 'IN'])
        //展開 OUT: IN 保持收合
        expect(w.vm.expandGroup('OUT')).toBe(true)
        expect(w.vm.getCollapsedGroupIds()).toEqual(['IN'])
        //再收合 OUT 後展開 IN: OUT 一併展開
        w.vm.collapseGroup('OUT')
        expect(w.vm.expandGroup('IN')).toBe(true)
        expect(w.vm.getCollapsedGroupIds()).toEqual([])
        expect(w.emitted('group-expand-change').slice(-1)[0][0]).toEqual({ collapsedIds: [], changed: [{ id: 'OUT', expanded: true }, { id: 'IN', expanded: true }] })
        expect(w.vm.expandGroup('IN')).toBe(false)
        w.destroy()
    })
    test('expandGroupsToLevel: 深度 ≤ k 展開、> k 收合; 0 即全部收合; expandAll / collapseAll', async () => {
        const w = mountFlow(nested())
        await tick(w)
        expect(w.vm.expandGroupsToLevel(1)).toBe(true)
        expect(w.vm.getCollapsedGroupIds()).toEqual(['IN'])
        expect(w.vm.expandGroupsToLevel(1)).toBe(false)
        expect(w.vm.expandGroupsToLevel(0)).toBe(true)
        expect(w.vm.getCollapsedGroupIds()).toEqual(['OUT', 'IN', 'X'])
        expect(w.vm.collapseAllGroups()).toBe(false)
        expect(w.vm.expandAllGroups()).toBe(true)
        expect(w.vm.getCollapsedGroupIds()).toEqual([])
        expect(w.vm.expandAllGroups()).toBe(false)
        expect(w.vm.collapseAllGroups()).toBe(true)
        expect(w.emitted('group-expand-change').slice(-1)[0][0]).toEqual({
            collapsedIds: ['OUT', 'IN', 'X'],
            changed: [{ id: 'OUT', expanded: false }, { id: 'IN', expanded: false }, { id: 'X', expanded: false }],
        })
        w.destroy()
    })
    test('宿主抽換 opt.groups 使收合者不再為有效群組: 自收合集合移除, 不發事件(§15.3)', async () => {
        const opt = nested()
        const w = mountFlow(opt)
        await tick(w)
        w.vm.collapseGroup('X')
        const n0 = w.emitted('group-expand-change').length
        await w.setProps({ opt: { ...opt, groups: opt.groups.filter(g => g.id !== 'X') } })
        await tick(w)
        expect(w.vm.getCollapsedGroupIds()).toEqual([])
        expect(w.vm.groupCollapsed).toEqual([])
        expect(w.emitted('group-expand-change').length).toBe(n0)
        w.destroy()
    })
})

describe('K3 頁籤之切換與事件(§15.3)', () => {
    test('click 頁籤: 收合 → 展開; 每次一個 group-expand-change; 頁籤之 title 與 aria-label', async () => {
        const w = mountFlow(base({ locked: true }))
        await tick(w)
        const t = tabEl('G')
        expect(t.getAttribute('aria-label')).toBe('Collapse Grp')
        expect(t.querySelector('title').textContent).toBe('Collapse Grp')
        await clickOn(w, t.querySelector('.vue-flow__group-tab-bg'))
        //不受 locked 影響
        expect(w.emitted('group-expand-change')).toEqual([[{ collapsedIds: ['G'], changed: [{ id: 'G', expanded: false }] }]])
        expect(tabEl('G').getAttribute('aria-label')).toBe('Expand Grp')
        expect(boxEl('G')).not.toBe(null)
        expect(boxEl('G').querySelector('.vue-flow__group-box-count').textContent).toBe('2 nodes')
        await clickOn(w, tabEl('G'))
        expect(w.emitted('group-expand-change')[1][0]).toEqual({ collapsedIds: [], changed: [{ id: 'G', expanded: true }] })
        expect(boxEl('G')).toBe(null)
        w.destroy()
    })
    test('文字鍵: groupsCollapseBtnTooltip / groupsExpandBtnTooltip 之 {name}、groupsCountText 之 {n}', async () => {
        const w = mountFlow(base({ groupsCollapseBtnTooltip: '收合「{name}」', groupsExpandBtnTooltip: '展開「{name}」', groupsCountText: '共 {n} 個' }))
        await tick(w)
        expect(tabEl('G').getAttribute('aria-label')).toBe('收合「Grp」')
        w.vm.collapseGroup('G')
        await tick(w)
        expect(tabEl('G').getAttribute('aria-label')).toBe('展開「Grp」')
        expect(boxEl('G').querySelector('.vue-flow__group-box-count').textContent).toBe('共 2 個')
        w.destroy()
    })
    test('複選模式下點頁籤不切換(頁籤仍顯示)', async () => {
        const w = mountFlow(base())
        await tick(w)
        w.vm.keysPressed = { Shift: true }
        await tick(w)
        expect(w.vm.isMultiSelectActive).toBe(true) //前提
        await clickOn(w, tabEl('G'))
        expect(w.emitted('group-expand-change')).toBeFalsy()
        expect(tabEl('G')).not.toBe(null)
        w.destroy()
    })
})

describe('K4 頁籤與收合框之命中(§15.6)', () => {
    test('頁籤 mousedown 冒泡至 window(不 .stop, R3.1); 拖動不平移; 不發 pane-click、不改選取', async () => {
        const w = mountFlow(base())
        await tick(w)
        w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
        w.vm.setSelectedNodes(['P'])
        const seen = []
        const onWin = (e) => seen.push(e.target)
        window.addEventListener('mousedown', onWin)
        try {
            const t = tabEl('G').querySelector('.vue-flow__group-tab-bg')
            fire(t, 'mousedown', { buttons: 1, clientX: 100, clientY: 100 })
            document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, buttons: 1, clientX: 160, clientY: 140 }))
            document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 160, clientY: 140 }))
            await tick(w)
            expect(seen).toEqual([t])
            expect(w.vm.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 })
            fire(t, 'click', { clientX: 160, clientY: 140 })
            await tick(w)
            expect(w.emitted('pane-click')).toBeFalsy()
            expect(w.vm.selectedNodes).toEqual(['P'])
            //切換後頁籤重建: 對畫面上現存之頁籤派送(舊元素已脫離 DOM, 事件不會冒泡至畫布)
            const t2 = tabEl('G').querySelector('.vue-flow__group-tab-bg')
            expect(t2.isConnected).toBe(true)
            fire(t2, 'dblclick')
            fire(t2, 'contextmenu')
            await tick(w)
            expect(w.emitted('canvas-dblclick')).toBeFalsy()
            expect(w.emitted('pane-context-menu')).toBeFalsy()
            //對照: 同樣之拖動於畫布空白即平移(證明本案之拖動確實會平移)
            fire(w.find('.vue-flow').element, 'mousedown', { buttons: 1, clientX: 100, clientY: 100 })
            document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, buttons: 1, clientX: 160, clientY: 140 }))
            document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 160, clientY: 140 }))
            await tick(w)
            expect(w.vm.getViewport()).not.toEqual({ x: 0, y: 0, zoom: 1 })
        }
        finally {
            window.removeEventListener('mousedown', onWin)
        }
        w.destroy()
    })
    test('收合框 = 畫布: 單擊清選取並發 pane-click; 雙擊 canvas-dblclick; 不入選取', async () => {
        const w = mountFlow(base())
        await tick(w)
        w.vm.collapseGroup('G')
        await tick(w)
        w.vm.setSelectedNodes(['P'])
        const b = boxEl('G').querySelector('rect')
        await clickOn(w, b)
        expect(w.emitted('pane-click')).toHaveLength(1)
        expect(w.vm.selectedNodes).toEqual([])
        fire(b, 'dblclick')
        await tick(w)
        expect(w.emitted('canvas-dblclick')).toBeTruthy()
        expect(w.emitted('node-click')).toBeFalsy()
        w.destroy()
    })
})

describe('K5 收合之選取清理與次序(§15.3)', () => {
    test('被隱藏之節點與底層連線自選取移除; group-expand-change 時已清理 → selection-change 一次', async () => {
        const log = []
        let wref = null
        const opt = base()
        const w = mountFlow(opt, {
            'group-expand-change': (p) => log.push(['group', p.collapsedIds.slice(), wref.vm.selectedNodes.slice(), wref.vm.selectedConns.slice()]),
            'selection-change': (p) => log.push(['selection', p.nodes.map(n => n.id), p.conns.map(c => c.id)]),
        })
        wref = w
        await tick(w)
        w.vm.setSelectedNodes(['Q', 'P'])
        w.vm.setSelectedConns(['cPQ', 'cSP'])
        log.length = 0
        expect(w.vm.collapseGroup('G')).toBe(true)
        expect(log).toEqual([
            ['group', ['G'], ['P'], ['cSP']],
            ['selection', ['P'], ['cSP']],
        ])
        //selection-change 交原物件
        expect(w.emitted('selection-change').slice(-1)[0][0].nodes[0]).toBe(opt.nodes[0])
        //選取未受影響者不發 selection-change
        log.length = 0
        w.vm.expandGroup('G')
        expect(log).toEqual([['group', [], ['P'], ['cSP']]])
        w.destroy()
    })
})

describe('K6 代理連線(§15.5, D4)', () => {
    const proxyEl = () => document.querySelector('.vue-flow__edge[data-conn-proxy="true"]')
    test('conn-click 帶 proxy 與全部底層連線之 connIds(依 opt.conns 之順序); 不選取', async () => {
        const w = mountFlow(base())
        await tick(w)
        w.vm.setSelectedConns(['cSP'])
        w.vm.collapseGroup('G')
        await tick(w)
        const els = document.querySelectorAll('.vue-flow__edge[data-conn-proxy="true"]')
        expect(els.length).toBe(1)
        const hit = proxyEl().querySelector('.vue-flow__edge-interaction')
        await clickOn(w, hit)
        const ev = w.emitted('conn-click')
        expect(ev).toHaveLength(1)
        const p = ev[0][0]
        expect(p.proxy).toBe(true)
        expect(p.connIds).toEqual(['cPQ', 'cPR'])
        expect(p.conn.groupProxy).toBe(true)
        expect(typeof p.conn.id === 'string' && p.conn.id.charCodeAt(0) === 1).toBe(true)
        expect(p.event).toBeInstanceOf(MouseEvent)
        //不選取, 既有選取不變
        expect(w.vm.selectedConns).toEqual(['cSP'])
        //dblclick / contextmenu / mouseenter 亦帶 proxy 與 connIds; 不開設定
        fire(hit, 'dblclick')
        fire(hit, 'contextmenu')
        await tick(w)
        expect(w.emitted('conn-double-click')[0][0]).toEqual(expect.objectContaining({ proxy: true, connIds: ['cPQ', 'cPR'] }))
        expect(w.emitted('conn-context-menu')[0][0]).toEqual(expect.objectContaining({ proxy: true, connIds: ['cPQ', 'cPR'] }))
        const ewp = w.findAllComponents(EdgeWrapper).wrappers.find(c => c.vm.conn.groupProxy)
        expect(ewp.vm.settingsPopupShow).toBe(false)
        fire(proxyEl(), 'mouseenter')
        await tick(w)
        expect(w.emitted('conn-mouseenter').slice(-1)[0][0]).toEqual(expect.objectContaining({ proxy: true, connIds: ['cPQ', 'cPR'] }))
        //無齒輪(hover 模式亦無)
        expect(proxyEl().querySelector('.vue-flow__edge-settings-anchor')).toBe(null)
        w.destroy()
    })
    test('hover 設定模式下亦無齒輪; 刪除鍵不刪代理連線; 底層連線未被改寫', async () => {
        const opt = base({ connsSettingsTrigger: 'hover', deleteKeyEnabled: true })
        const w = mountFlow(opt)
        await tick(w)
        w.vm.collapseGroup('G')
        await tick(w)
        fire(proxyEl(), 'mouseenter')
        await tick(w)
        expect(proxyEl().querySelector('.vue-flow__edge-settings-anchor')).toBe(null)
        await clickOn(w, proxyEl().querySelector('.vue-flow__edge-interaction'))
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
        document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Delete', bubbles: true }))
        await tick(w)
        expect(opt.conns.map(c => c.id)).toEqual(['cPQ', 'cQR', 'cPR', 'cSP'])
        expect(opt.conns[0]).toEqual({ id: 'cPQ', from: 'P', to: 'Q', name: 'PQ' })
        w.destroy()
    })
})

describe('K7 刪除後之清理(§15.7, D3)', () => {
    test('就地自 nodeIds 移除(重複者一併); elements-deleted.groups 依 opt.groups 順序; 群組物件不移除', async () => {
        const opt = base({
            groups: [
                { id: 'G', name: 'Grp', nodeIds: ['Q', 'R', 'Q'], extra: 'host' },
                { id: 'H', name: 'Other', nodeIds: ['S'] },
                { id: 'K', name: 'Keep', nodeIds: ['P', 'ghost'] },
            ],
        })
        const g0 = opt.groups[0]
        const ids0 = g0.nodeIds
        const w = mountFlow(opt)
        await tick(w)
        const r = await w.vm.deleteNodes(['S', 'Q'])
        expect(r.ok).toBe(true)
        expect(opt.groups.length).toBe(3)
        expect(opt.groups[0]).toBe(g0)
        expect(g0.nodeIds).toBe(ids0)
        expect(g0.nodeIds).toEqual(['R'])
        expect(g0.extra).toBe('host')
        //無節點之群組不移除
        expect(opt.groups[1].nodeIds).toEqual([])
        expect(opt.groups[2].nodeIds).toEqual(['P', 'ghost'])
        const ev = w.emitted('elements-deleted')
        expect(ev).toHaveLength(1)
        expect(ev[0][0].groups).toEqual([{ id: 'G', nodeIds: ['Q', 'Q'] }, { id: 'H', nodeIds: ['S'] }])
        expect(r.groups).toEqual(ev[0][0].groups)
        w.destroy()
    })
    test('opt.groups 為陣列而無變動: groups 為 []; 未給 opt.groups: 無此欄', async () => {
        const w = mountFlow(base())
        await tick(w)
        await w.vm.deleteNodes(['S'])
        expect(w.emitted('elements-deleted')[0][0].groups).toEqual([])
        w.destroy()
        const opt = base()
        delete opt.groups
        const w2 = mountFlow(opt)
        await tick(w2)
        await w2.vm.deleteNodes(['S'])
        expect('groups' in w2.emitted('elements-deleted')[0][0]).toBe(false)
        w2.destroy()
    })
    test('刪除子流程之父節點: 連帶刪除之子孫亦自 nodeIds 移除', async () => {
        const opt = base({
            nodes: ['P', 'Q', 'R', 'S'].map(id => N(id)).concat([N('P', { id: 'P1', parent: 'P', position: { x: 5, y: 6 } }), N('P', { id: 'P2', parent: 'P', position: { x: 150, y: 7 } })]),
            groups: [{ id: 'GC', name: 'children', nodeIds: ['P1', 'P2'] }, { id: 'G', name: 'Grp', nodeIds: ['Q', 'R'] }],
        })
        const w = mountFlow(opt)
        await tick(w)
        await w.vm.deleteNodes(['P'])
        expect(opt.groups[0].nodeIds).toEqual([])
        expect(w.emitted('elements-deleted')[0][0].groups).toEqual([{ id: 'GC', nodeIds: ['P1', 'P2'] }])
        w.destroy()
    })
})

describe('K8 視口(§15.8, D2)', () => {
    const outline = () => grow(union([RECT.Q, RECT.R]), 16)
    test('fitView(): 範圍含群組外框與頁籤', async () => {
        const w = mountFlow(base())
        await tick(w)
        expect(w.vm.fitView(10)).toBe(true)
        const o = outline()
        //前提: 頁籤之上緣高於全部節點(否則本案分不出有無納入); 頁籤之左右緣在外框內(寬 ≤ TAB_MAX_W 時)
        expect(tabOf(o).y).toBeLessThan(0)
        expect(o.x + 12 + TAB_MAX_W).toBeLessThan(o.x + o.w)
        expectFit(w, [RECT.P, RECT.Q, RECT.R, RECT.S, o, tabOf(o)], 10)
        w.destroy()
    })
    test('fitView({ nodeIds }): 全部成員在內才納入外框; 只含部分者不納入', async () => {
        const w = mountFlow(base())
        await tick(w)
        w.vm.fitView(10, { nodeIds: ['Q', 'R'] })
        const o = outline()
        expectFit(w, [RECT.Q, RECT.R, o, tabOf(o)], 10)
        w.vm.fitView(10, { nodeIds: ['Q', 'S'] })
        expectFit(w, [RECT.Q, RECT.S], 10)
        w.destroy()
    })
    test('收合時: 不可見之成員以收合框與其頁籤代之; fitView() 含收合框; panToNode 移至收合框中心', async () => {
        const w = mountFlow(base())
        await tick(w)
        w.vm.collapseGroup('G')
        await tick(w)
        const u = union([RECT.Q, RECT.R])
        //'auto' 寬 = 節點寬度之眾數(皆一次, 同數取大 → 120); 高 46
        const box = { x: u.x + u.w / 2 - 60, y: u.y + u.h / 2 - 23, w: 120, h: 46 }
        //前提: 頁籤之左右緣在收合框內(寬 ≤ TAB_MAX_W 時)
        expect(box.x + 12 + TAB_MAX_W).toBeLessThan(box.x + box.w)
        w.vm.fitView(10, { nodeIds: ['Q'] })
        expectFit(w, [box, tabOf(box)], 10)
        w.vm.fitView(10)
        expectFit(w, [RECT.P, RECT.S, box, tabOf(box)], 10)
        w.vm.panToNode('R', { duration: 0, zoom: 1 })
        const c = w.vm.containerSize()
        const vp = w.vm.getViewport()
        expect(vp.x).toBeCloseTo(c.width / 2 - (box.x + box.w / 2), 6)
        expect(vp.y).toBeCloseTo(c.height / 2 - (box.y + box.h / 2), 6)
        w.destroy()
    })
})

describe('K9 nodeInternals 之鍵(裁示 8; §16.1 比對鍵)', () => {
    test('節點 id 1 之量測以 1 或 "1" 寫入同一格: fitView 以最後寫入之量測; 表內之鍵為原值(§16.1④; 原載兩者互不覆蓋, 2026-12-10 改)', async () => {
        const opt = { width: 800, height: 600, fitViewOnInit: false, nodes: [{ id: 1, name: 'one', position: { x: 0, y: 0 } }, N('S')], conns: [] }
        const w = mountFlow(opt)
        await tick(w)
        w.vm.updateNodeInternals(1, { width: 300, height: 200 })
        w.vm.updateNodeInternals('1', { width: 260, height: 120 })
        await tick(w)
        w.vm.fitView(0, { nodeIds: ['1'] })
        expectFit(w, [{ x: 0, y: 0, w: 260, h: 120 }], 0)
        expect(w.vm.nodeInternals.get(1).width).toBe(260)
        expect(w.vm.nodeInternals.get('1')).toBe(w.vm.nodeInternals.get(1))
        expect([...w.vm.nodeInternals.keys()]).toEqual([1, 'S'])
        w.destroy()
    })
})

describe('K10 樣式鍵(§15.4)', () => {
    test('色與線樣式改變: 群組模型、版面、子流程之場景皆不重算; 繪製隨之改變', async () => {
        const opt = base({
            nodes: ['P', 'Q', 'R', 'S'].map(id => N(id)).concat([N('S', { id: 'S1', parent: 'S', position: { x: 1, y: 2 } })]),
            groupsLineColor: '#111111',
            groupsLineStyle: 'dashed',
            groupsTitleFontSize: 12.5,
            groupsLineWidth: 1,
        })
        const w = mountFlow(opt)
        await tick(w)
        const gm = w.vm.groupModel
        const gl = w.vm.groupLayout
        const sc = w.vm.subflowScene
        expect(sc).not.toBe(null) //前提: 有子流程
        w.vm.opt.groupsLineColor = '#ff0000'
        w.vm.opt.groupsLineStyle = 'solid'
        await tick(w)
        const o = document.querySelector('.vue-flow__group-outline')
        expect(o.getAttribute('stroke')).toBe('#ff0000')
        expect(o.getAttribute('stroke-dasharray')).toBe(null)
        expect(w.vm.groupModel).toBe(gm)
        expect(w.vm.groupLayout).toBe(gl)
        expect(w.vm.subflowScene).toBe(sc)
        //數值鍵接受數字字串
        w.vm.opt.groupsLineWidth = '2'
        await tick(w)
        expect(o.getAttribute('stroke-width')).toBe('2')
        expect(w.vm.groupLayout).toBe(gl)
        //字級: 只重算版面(頁籤高 max(22, ⌈20 + 9.5⌉) = 30)
        w.vm.opt.groupsTitleFontSize = '20'
        await tick(w)
        expect(w.vm.groupLayout).not.toBe(gl)
        expect(w.vm.groupModel).toBe(gm)
        expect(w.vm.subflowScene).toBe(sc)
        expect(w.vm.groupLayout.outlines[0].tab.h).toBe(30)
        w.destroy()
    })
    test('groupsLineStyle 只套外框; 收合框之框線恆為實線, 色與寬同外框(§15.4; 2026-12-09 外審 C-F4)', async () => {
        const opt = base({
            groups: [{ id: 'G', name: 'Grp', nodeIds: ['Q', 'R'] }, { id: 'H', name: 'H', nodeIds: ['P'] }],
            groupsLineStyle: 'dotted',
            groupsLineColor: '#123456',
            groupsLineWidth: 3,
        })
        const w = mountFlow(opt)
        await tick(w)
        expect(w.vm.collapseGroup('G')).toBe(true)
        await tick(w)
        const o = document.querySelector('.vue-flow__group-outline[data-group-id="H"]')
        const r = boxEl('G').firstElementChild
        //前提: 外框確為點線(線樣式有作用)
        expect(o.getAttribute('stroke-dasharray')).not.toBe(null)
        expect(o.getAttribute('stroke')).toBe('#123456')
        expect(r.tagName.toLowerCase()).toBe('rect')
        expect(r.getAttribute('stroke')).toBe('#123456')
        expect(r.getAttribute('stroke-width')).toBe('3')
        expect(r.getAttribute('stroke-dasharray')).toBe(null)
        w.destroy()
    })
    test('收合框寬高: groupsBoxWidth 數字字串、groupsBoxHeight 值域外取預設', async () => {
        const w = mountFlow(base({ groupsBoxWidth: '150', groupsBoxHeight: 10 }))
        await tick(w)
        w.vm.collapseGroup('G')
        await tick(w)
        const r = boxEl('G').querySelector('rect')
        expect(r.getAttribute('width')).toBe('150')
        expect(r.getAttribute('height')).toBe('46')
        expect(warnSpy.mock.calls.some(c => String(c[0]).includes('opt.groupsBoxHeight'))).toBe(true)
        w.destroy()
    })
})

describe('K11 告知(§15.2)', () => {
    test('每類每實例一次: 重建模型(抽換 opt.groups 之同樣錯誤)不再告知', async () => {
        const groups = [{ id: 'A', name: 'a', nodeIds: ['Q'] }, { id: 'B', name: 'b', nodeIds: ['Q', 'R'] }, { id: 'C', name: 'c', nodeIds: ['S'], parent: 'zzz' }]
        const opt = base({ groups })
        const w = mountFlow(opt)
        await tick(w)
        const count = (msg) => warnSpy.mock.calls.filter(c => String(c[0]).includes(msg)).length
        expect(count(GROUP_ISSUE_MESSAGES.multiGroup)).toBe(1)
        expect(count(GROUP_ISSUE_MESSAGES.dangling)).toBe(1)
        await w.setProps({ opt: { ...opt, groups: groups.map(g => ({ ...g })) } })
        await tick(w)
        w.vm.collapseAllGroups()
        await tick(w)
        expect(count(GROUP_ISSUE_MESSAGES.multiGroup)).toBe(1)
        expect(count(GROUP_ISSUE_MESSAGES.dangling)).toBe(1)
        //Q 屬兩群組 → 不屬任何群組; A 無節點而無效, B 只剩 R
        expect(w.vm.getCollapsedGroupIds()).toEqual(['B', 'C'])
        w.destroy()
    })
})

describe('K12 圖層(§15.9)', () => {
    test('第 0 層之外框與頁籤不設 z-index; 展開之框內(第 1 層)外框 10001、頁籤 10003', async () => {
        const opt = {
            width: 800,
            height: 600,
            fitViewOnInit: false,
            nodes: [N('P'), N('P', { id: 'P1', parent: 'P', position: { x: 0, y: 0 } }), N('P', { id: 'P2', parent: 'P', position: { x: 150, y: 10 } }), N('S')],
            conns: [],
            groups: [{ id: 'GP', name: 'inner', nodeIds: ['P1', 'P2'] }, { id: 'GT', name: 'top', nodeIds: ['S'] }],
        }
        const w = mountFlow(opt)
        await tick(w)
        //子流程收合中: 框內之群組成員不可見 → 不畫
        expect(document.querySelector('.vue-flow__group-outline[data-group-id="GP"]')).toBe(null)
        const body0 = document.querySelector('.vue-flow__group-outline[data-group-id="GT"]').closest('svg')
        expect(body0.style.zIndex).toBe('')
        w.vm.expandSubflow('P')
        await tick(w)
        const inner = document.querySelector('.vue-flow__group-outline[data-group-id="GP"]').closest('svg')
        expect(inner.style.zIndex).toBe('10001')
        const innerTab = tabEl('GP').closest('svg')
        expect(innerTab.style.zIndex).toBe('10003')
        expect(tabEl('GT').closest('svg').style.zIndex).toBe('')
        w.destroy()
    })
})

describe('K13 外審補案(2026-12-09)', () => {
    test('§15.3/§15.7 宿主改成員使選取之節點被收合: 自選取移除並發 selection-change; 刪除鍵不刪看不到之節點', async () => {
        const opt = base({ deleteKeyEnabled: true, groups: [{ id: 'G', name: 'Grp', nodeIds: ['R'] }] })
        const w = mountFlow(opt)
        await tick(w)
        w.vm.setSelectedNodes(['Q'])
        expect(w.vm.collapseGroup('G')).toBe(true)
        await tick(w)
        expect(w.vm.selectedNodes).toEqual(['Q']) //前提: Q 不在群組內, 收合後仍選取
        const sel0 = (w.emitted('selection-change') || []).length
        opt.groups[0].nodeIds.push('Q')
        await tick(w)
        expect(w.vm.selectedNodes).toEqual([])
        expect((w.emitted('selection-change') || []).length).toBe(sel0 + 1)
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
        document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Delete', bubbles: true }))
        await tick(w)
        expect(opt.nodes.map(n => n.id)).toEqual(['P', 'Q', 'R', 'S'])
        w.destroy()
    })
    test('§15.3 刪除使收合之群組失效: 當下即自收合集合移除; 宿主於 elements-deleted 內補回成員者為展開', async () => {
        const opt = base({ groups: [{ id: 'G', name: 'Grp', nodeIds: ['S'] }] })
        let seenInListener = null
        const w = mountFlow(opt, {
            'elements-deleted': () => {
                seenInListener = w.vm.getCollapsedGroupIds()
                opt.nodes.push({ id: 'B', name: 'N-B', position: { x: 520, y: 410 }, width: 104, height: 38 })
                opt.groups[0].nodeIds.push('B')
            },
        })
        await tick(w)
        expect(w.vm.collapseGroup('G')).toBe(true)
        await tick(w)
        await w.vm.deleteNodes(['S'], { confirm: false })
        await tick(w)
        expect(seenInListener).toEqual([])
        expect(w.vm.getCollapsedGroupIds()).toEqual([])
        expect(boxEl('G')).toBe(null)
        expect(document.querySelector('.vue-flow__group-outline[data-group-id="G"]')).not.toBe(null)
        w.destroy()
    })
    test('§15.7 多個群組共用同一個 nodeIds 陣列: 各群組依其原本內容各列一筆(與群組之順序無關)', async () => {
        for (const order of [['G', 'H'], ['H', 'G']]) {
            const ids = ['Q', 'R', 'Q']
            const opt = base({ groups: order.map(id => ({ id, name: id, nodeIds: ids })) })
            const w = mountFlow(opt)
            await tick(w)
            await w.vm.deleteNodes(['Q'], { confirm: false })
            expect(ids).toEqual(['R'])
            expect(w.emitted('elements-deleted')[0][0].groups).toEqual(order.map(id => ({ id, nodeIds: ['Q', 'Q'] })))
            w.destroy()
        }
    })
    test('§15.5 代理連線無資訊 popup: openConnInfoPopup(代理之 id) 回 false; 一般連線照開(對照)', async () => {
        const w = mountFlow(base({ connsInfoPopupEnabled: true }))
        await tick(w)
        w.vm.collapseGroup('G')
        await tick(w)
        const px = [...w.vm.groupLayout.proxies.values()][0]
        expect(px).toBeTruthy()
        expect(w.vm.openConnInfoPopup(px.id)).toBe(false)
        expect(w.vm.openConnInfoPopup('cSP')).toBe(true)
        w.destroy()
    })
    test('§15.5/§15.10 宿主之連線資料自帶 groupProxy 欄位(無群組): 仍為一般連線(可選取、無代理屬性、payload 無 proxy)', async () => {
        const opt = base({ conns: [{ id: 'cPQ', from: 'P', to: 'Q', name: 'PQ', groupProxy: true }] })
        delete opt.groups
        const w = mountFlow(opt)
        await tick(w)
        const el = document.querySelector('.vue-flow__edge')
        expect(el.getAttribute('data-conn-proxy')).toBe(null)
        await clickOn(w, el.querySelector('.vue-flow__edge-interaction'))
        expect(w.vm.selectedConns).toEqual(['cPQ'])
        const p = w.emitted('conn-click')[0][0]
        expect('proxy' in p || 'connIds' in p).toBe(false)
        w.destroy()
    })
    test('§15.5/§15.8 宿主隱藏之成員: 收合後其連線不改接(無代理連線); fitView({ nodeIds:[該成員] }) 回 false; 可見成員照常(對照)', async () => {
        const opt = base({ conns: [{ id: 'cPQ', from: 'P', to: 'Q', name: 'PQ' }, { id: 'cSR', from: 'S', to: 'R', name: 'SR' }] })
        opt.nodes[1].hidden = true
        const w = mountFlow(opt)
        await tick(w)
        w.vm.collapseGroup('G')
        await tick(w)
        expect(boxEl('G')).not.toBe(null)
        const proxies = [...w.vm.groupLayout.proxies.values()].map(p => p.connIds)
        expect(proxies).toEqual([['cSR']])
        expect(w.vm.fitView(undefined, { nodeIds: ['Q'] })).toBe(false)
        expect(w.vm.fitView(undefined, { nodeIds: ['R'] })).toBe(true)
        w.destroy()
    })
    test('§15.4 收合框寬不足以容納節點數文字: 不顯示該文字(不溢出框外); 寬足夠者顯示(對照)', async () => {
        const w = mountFlow(base({ groupsBoxWidth: 10 }))
        await tick(w)
        w.vm.collapseGroup('G')
        await tick(w)
        expect(boxEl('G')).not.toBe(null)
        expect(boxEl('G').querySelector('.vue-flow__group-box-count')).toBe(null)
        w.destroy()
        const w2 = mountFlow(base({ groupsBoxWidth: 160 }))
        await tick(w2)
        w2.vm.collapseGroup('G')
        await tick(w2)
        expect(boxEl('G').querySelector('.vue-flow__group-box-count').textContent).toBe('2 nodes')
        w2.destroy()
    })
})
