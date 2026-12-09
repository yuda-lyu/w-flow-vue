/**
 * 既有編修功能於「帶子流程／群組設定之圖」中不得消失或改變對外契約(回歸保護; 2026-12-08 新增)。
 *
 * 緣由: 子流程(node.parent)與群組(opt.groups)為後加之功能, 加入時曾使既有功能於展開中消失(拖曳、設定 popup)。
 *   本檔只用既有之互動(滑鼠、鍵盤、既有公開方法與事件)驗既有功能, 對「畫面上看得到之每個節點與連線」逐一驗;
 *   子流程之展開、群組之收合只經「存在才呼叫」之公開方法——不支援子流程之版本忽略 parent／groups(節點平鋪),
 *   同一組斷言在該版本亦須成立(本檔先於未改版本跑綠, 再驗改版)。
 *
 * 資料: 最上層 A、B(A 右方)、C(B 下方)、D(A 下方)、E(B 右方); A 之子節點 A1、A2、A3(parent 模式才帶 parent);
 *   連線 eAB(A→B)、eBC(B→C, 帶轉折點)、eDC(D→C)、eA21(A2→A1)。
 *
 * 場景:
 *  S0 無 parent、無 groups
 *  S1 帶 parent, 皆未展開(只見最上層)
 *  S2 帶 parent, 展開 A(A 以框呈現: 操作框頭即操作 A; 框內有子節點; 框為上層、其他節點不移動)
 *     ——2026-12-08 起框不再推擠其他節點, 改為上層展示而遮蔽下層: 框(0,0)～(556,128)整個蓋住 B, 連線 eAB(框→B)亦全在框下,
 *        二者已非「畫面上看得到」者, 自 S2 之清單移除(原載 S2 含 B、eAB, 係讓位時期之可見清單); 被遮蔽者之行為(框選不入選、
 *        點擊落在框上)由 unit-subflow-component.test.mjs K12 驗
 *  S3 帶 groups(G = C、D), 群組展開
 *  S4 帶 groups, 收合 G(只驗群組外之節點; 收合之群組框不是節點, 不在本檔範圍)
 *
 * 節點功能(對各場景之每個可見節點):
 *  F1 點擊: 選取為該節點; node-click 之 node 為宿主資料之原物件
 *  F2 拖曳 (+40, +30)(zoom 1): 原物件之 position 同量移動, 其他節點不變; node-drag-start／stop 之 node 為原物件; 發 update:nodes
 *  F3 縮放(右下角把手 +20, +10): 原物件之寬高同量增加、position 不變
 *     ——展開中之節點(以框呈現)不提供縮放把手(框之大小由框內之子節點決定), 其寬高改由設定表單(F4)修改
 *  F4 雙擊(預設 dblclick 模式): 開設定 popup; 表單之 node 為原物件; 表單改名寫回原物件, node-settings-update 之 node 為原物件;
 *     node-double-click、node-settings-click 之 node 為原物件
 *  F5 單擊之資訊 popup(dblclick 模式延後 250ms 開): 開啟; node-popup slot 之 node 為原物件
 *  F6 右鍵: node-context-menu 之 node 為原物件
 *  F7 滑鼠移入／移出: node-mouseenter／leave 之 node 為原物件; hover 模式出設定齒輪
 *  F8 上鎖: 拖曳不移動、雙擊不開設定 popup; 點擊仍選取
 *  F9 建線: 自該節點之右把手拉至同層另一節點之左把手 → 新增一條連線(from／to 正確)
 *  F10 框選(按住 Shift 拖出框住該節點之框): 該節點入選
 *  F11 刪除鍵(opt.deleteKeyEnabled): 選取該節點後按 Delete → 自資料移除, 相連之連線一併移除, 其他節點仍在
 *     ——支援子流程之版本(帶 parent 之場景)刪除節點時其子孫一併刪除(2026-12-08: 否則子孫之 parent 懸空, 帶著子流程之座標落到最上層),
 *        故 S1、S2 刪 A 時 A1～A3 與 eA21 一併移除; 不支援者(節點平鋪)只刪該節點
 *  F12 panToNode: 該節點(畫面上之位置)之中心移至展示窗中心
 * 連線功能(對各場景之每條可見連線):
 *  C1 點擊: 選取為該連線; conn-click 之 conn 為原物件
 *  C2 雙擊: 開設定 popup; 表單呈現該連線之設定; 改名寫回原物件, conn-settings-update 之 conn 為原物件;
 *     conn-double-click、conn-settings-click 之 conn 為原物件
 *  C3 右鍵: conn-context-menu 之 conn 為原物件
 *  C4 滑鼠移入: conn-mouseenter 之 conn 為原物件
 *  C5 拖曳轉折點 (+10, +5)(eBC): 原物件之轉折點同量移動
 *  C6 於設定表單改轉折點(eBC): 表單之數值即畫面上之位置(與拖曳轉折點一致); 改為 (+10, +5) → 原物件之轉折點同量移動
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'

const N = (id, x, y, extra) => ({ id, name: 'N-' + id, description: 'd-' + id, position: { x, y }, width: 100, height: 40, ...(extra || {}) })
const mkOpt = (mode, extra) => {
    const par = mode === 'parent' ? { parent: 'A' } : {}
    const opt = {
        width: 900,
        height: 700,
        fitViewOnInit: false,
        nodes: [
            N('A', 0, 0), N('B', 300, 0), N('C', 300, 200), N('D', 0, 200), N('E', 600, 0),
            //子節點之座標於平鋪(不支援子流程之版本)時為絕對座標, 故置於不與最上層重疊之處
            N('A1', 0, 400, par), N('A2', 200, 400, par), N('A3', 400, 400, par),
        ],
        conns: [
            { id: 'eAB', from: 'A', to: 'B', name: 'AB' },
            { id: 'eBC', from: 'B', to: 'C', name: 'BC', points: [[420, 100]] },
            { id: 'eDC', from: 'D', to: 'C', name: 'DC' },
            { id: 'eA21', from: 'A2', to: 'A1', name: 'A21' },
        ],
        ...(extra || {}),
    }
    if (mode === 'groups') opt.groups = [{ id: 'G', name: 'G', nodeIds: ['C', 'D'] }]
    return opt
}

//建線之對象(同層、且不與既有連線同向重複)
const PARTNER = { A: 'E', B: 'E', C: 'A', D: 'E', E: 'A', A1: 'A3', A2: 'A3', A3: 'A1' }
//PARTNER 以框呈現(無連接點)時之替代對象(同層、不與既有連線同向重複)
const PARTNER_ALT = { C: 'E', E: 'D' }

const SCENES = {
    S0: { mode: 'plain', prep: () => {}, nodes: ['A', 'B', 'C', 'D', 'E', 'A1', 'A2', 'A3'], conns: ['eAB', 'eBC', 'eDC', 'eA21'] },
    S1: { mode: 'parent', prep: () => {}, nodes: ['A', 'B', 'C', 'D', 'E'], conns: ['eAB', 'eBC', 'eDC'] },
    S2: {
        mode: 'parent',
        prep: (w) => {
            if (typeof w.vm.expandSubflow === 'function') w.vm.expandSubflow('A')
        },
        //B、eAB 被框遮蔽(見檔頭 S2), 不列
        nodes: ['A', 'C', 'D', 'E', 'A1', 'A2', 'A3'],
        conns: ['eBC', 'eDC', 'eA21'],
    },
    S3: { mode: 'groups', prep: () => {}, nodes: ['A', 'B', 'C', 'D', 'E'], conns: ['eAB', 'eBC', 'eDC'] },
    S4: {
        mode: 'groups',
        prep: (w) => {
            if (typeof w.vm.collapseGroup === 'function') w.vm.collapseGroup('G')
        },
        nodes: ['A', 'B', 'E'],
        conns: ['eAB'],
    },
}

const tick = async (w, n = 3) => {
    for (let i = 0; i < n; i++) await w.vm.$nextTick()
}
const flush = () => new Promise(resolve => setTimeout(resolve, 0))

//掛載場景: 回傳 w、opt 與取原物件之函數; 事件之 payload 一律比對原物件(同一參照)
const mountScene = async (sk, extra, scopedSlots) => {
    const sc = SCENES[sk]
    const opt = mkOpt(sc.mode, extra)
    const w = mount(WFlowVue, { propsData: { opt }, attachTo: document.body, ...(scopedSlots ? { scopedSlots } : {}) })
    await tick(w)
    w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
    sc.prep(w)
    await tick(w)
    const node = (id) => opt.nodes.find(n => n.id === id)
    const conn = (id) => opt.conns.find(c => c.id === id)
    return { w, opt, node, conn }
}

//使用者操作節點之處: 以框呈現者(展開中)為框頭, 否則為節點本身
//本套件之框即該節點之 wrapper(`.vue-flow__node[data-id]`)改以框呈現, 框頭為其內之 `.vue-flow__subflow-head`(契約 §14.3; 2026-12-09 依本套件之 DOM 改寫選擇器)
const frameHead = (id) => document.querySelector(`.vue-flow__node[data-id="${id}"] .vue-flow__subflow-head`)
const nodeEl = (id) => document.querySelector(`.vue-flow__node[data-id="${id}"]`)
const actor = (id) => frameHead(id) || nodeEl(id)
//點擊用之處: 節點本體(資訊 popup 之觸發區在本體上)
const clickEl = (id) => frameHead(id) || document.querySelector(`.vue-flow__node[data-id="${id}"] .vue-flow__node-body`) || nodeEl(id)
const nodeWrapper = (w, id) => w.vm.$refs.nodeRenderer.$refs.wrappers.find(c => c.node.id === id)
//框內之連線畫於該框之圖層(契約 §14.3: 第 k 層之 EdgeRenderer), 故第 0 層與各圖層之 wrapper 皆找
const edgeWrapper = (w, id) => [w.vm.$refs.edgeRenderer, ...(w.vm.$refs.edgeLayerRenderers || [])]
    .flatMap(r => (r && r.$refs.wrappers) || []).find(c => c.conn.id === id)
const edgeHit = (id) => document.querySelector(`.vue-flow__edge[data-id="${id}"] .vue-flow__edge-interaction`)

const fire = (el, type, init) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...(init || {}) }))
const press = (el, x, y) => fire(el, 'mousedown', { buttons: 1, clientX: x, clientY: y })
const move = (x, y) => document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, buttons: 1, clientX: x, clientY: y }))
const release = (x, y) => document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: x, clientY: y }))
const click = (el) => {
    fire(el, 'mousedown', { buttons: 1, clientX: 5, clientY: 5 })
    fire(el, 'mouseup', { clientX: 5, clientY: 5 })
    fire(el, 'click', { clientX: 5, clientY: 5 })
}
const keyDown = (key) => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
const keyUp = (key) => document.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }))
const lastPayload = (w, ev) => {
    const a = w.emitted(ev)
    return a ? a[a.length - 1][0] : undefined
}
//畫面上之矩形(自節點元素之 style: translate 與寬高)
const shownRect = (id) => {
    const el = nodeEl(id)
    const m = /translate\(([-\d.e]+)px,\s*([-\d.e]+)px\)/.exec(el.style.transform)
    return { x: Number(m[1]), y: Number(m[2]), width: parseFloat(el.style.width), height: parseFloat(el.style.height) }
}
//同一參照之斷言: 失敗時只印簡短說明(以 toBe 比對 Vue 之反應式物件失敗時, jest 之差異輸出會走訪整個元件樹而使行程崩潰)
const expectSame = (actual, expected, what) => {
    if (actual === expected) return
    const desc = (o) => (o === undefined ? 'undefined' : o === null ? 'null' : `{ id: ${o.id} }(${o === expected ? '同一參照' : '另一物件'})`)
    throw new Error(`${what} 應為宿主資料之原物件 ${desc(expected)}, 實為 ${desc(actual)}`)
}
//元件內之表單(以 name 找, 不依賴其內部結構)
const findForm = (vm, name) => {
    if (vm.$options.name === name) return vm
    for (const c of vm.$children) {
        const r = findForm(c, name)
        if (r) return r
    }
    return null
}

let warnSpy
beforeEach(() => {
    document.elementFromPoint = () => null
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
    warnSpy.mockRestore()
    keyUp('Shift')
    document.body.innerHTML = ''
})

const nodeCases = Object.entries(SCENES).flatMap(([sk, sc]) => sc.nodes.map(id => [sk, id]))
const connCases = Object.entries(SCENES).flatMap(([sk, sc]) => sc.conns.map(id => [sk, id]))

describe('F1 點擊', () => {
    test.each(nodeCases)('%s %s', async (sk, id) => {
        const { w, node } = await mountScene(sk)
        click(clickEl(id))
        await tick(w)
        expect(w.vm.selectedNodes).toEqual([id])
        expectSame(lastPayload(w, 'node-click').node, node(id), `lastPayload(w, 'node-click').node`)
        w.destroy()
    })
})

describe('F2 拖曳', () => {
    test.each(nodeCases)('%s %s', async (sk, id) => {
        const { w, opt, node } = await mountScene(sk)
        const before = Object.fromEntries(opt.nodes.map(n => [n.id, { ...n.position }]))
        press(actor(id), 100, 100)
        move(120, 115)
        move(140, 130)
        await tick(w)
        release(140, 130)
        await tick(w)
        expect(node(id).position.x).toBeCloseTo(before[id].x + 40, 6)
        expect(node(id).position.y).toBeCloseTo(before[id].y + 30, 6)
        for (const n of opt.nodes) {
            if (n.id !== id) expect(n.position).toEqual(before[n.id])
        }
        expectSame(lastPayload(w, 'node-drag-start').node, node(id), `lastPayload(w, 'node-drag-start').node`)
        expectSame(lastPayload(w, 'node-drag-stop').node, node(id), `lastPayload(w, 'node-drag-stop').node`)
        expect(w.emitted('update:nodes')).toBeTruthy()
        w.destroy()
    })
})

describe('F3 縮放', () => {
    test.each(nodeCases)('%s %s', async (sk, id) => {
        const { w, node } = await mountScene(sk)
        const n = node(id)
        const p0 = { ...n.position }
        fire(actor(id), 'mouseenter')
        await tick(w)
        const h = document.querySelector(`.vue-flow__node[data-id="${id}"] .vue-flow__resize--bottom-right`)
        if (frameHead(id)) {
            //以框呈現者: 不提供縮放把手(框之大小由內容決定), 資料不變
            expect(h).toBe(null)
            expect([n.width, n.height]).toEqual([100, 40])
            w.destroy()
            return
        }
        expect(h).not.toBe(null)
        press(h, 200, 200)
        move(210, 205)
        move(220, 210)
        release(220, 210)
        await tick(w)
        expect(n.width).toBeCloseTo(120, 6)
        expect(n.height).toBeCloseTo(50, 6)
        expect(n.position).toEqual(p0)
        w.destroy()
    })
})

describe('F4 雙擊開設定 popup', () => {
    test.each(nodeCases)('%s %s', async (sk, id) => {
        const { w, node } = await mountScene(sk)
        const el = clickEl(id)
        click(el)
        fire(el, 'dblclick')
        await tick(w)
        const wr = nodeWrapper(w, id)
        expect(wr.settingsPopupShow).toBe(true)
        expectSame(lastPayload(w, 'node-double-click').node, node(id), `lastPayload(w, 'node-double-click').node`)
        const form = findForm(wr, 'NodeSettingsForm')
        expect(form).not.toBe(null)
        expectSame(form.node, node(id), `form.node`)
        expectSame(lastPayload(w, 'node-settings-click').node, node(id), `lastPayload(w, 'node-settings-click').node`)
        //表單改名: 寫回原物件
        form.$emit('update', 'name', 'renamed-' + id)
        await tick(w)
        expect(node(id).name).toBe('renamed-' + id)
        expectSame(lastPayload(w, 'node-settings-update').node, node(id), `lastPayload(w, 'node-settings-update').node`)
        w.destroy()
    })
})

describe('F5 單擊之資訊 popup', () => {
    beforeEach(() => jest.useFakeTimers())
    afterEach(() => jest.useRealTimers())
    test.each(nodeCases)('%s %s', async (sk, id) => {
        const seen = {}
        const slots = {
            'node-popup': function (props) {
                seen[props.node.id] = props.node
                return this.$createElement('div', { class: 'probe-popup' }, props.node.name)
            },
        }
        const { w, node } = await mountScene(sk, null, slots)
        click(clickEl(id))
        await tick(w)
        jest.advanceTimersByTime(300)
        await tick(w)
        expect(nodeWrapper(w, id).infoPopupShow).toBe(true)
        expectSame(seen[id], node(id), `seen[id]`)
        w.destroy()
    })
})

describe('F6 右鍵', () => {
    test.each(nodeCases)('%s %s', async (sk, id) => {
        const { w, node } = await mountScene(sk)
        fire(clickEl(id), 'contextmenu')
        await tick(w)
        expectSame(lastPayload(w, 'node-context-menu').node, node(id), `lastPayload(w, 'node-context-menu').node`)
        w.destroy()
    })
})

describe('F7 移入／移出', () => {
    test.each(nodeCases)('%s %s', async (sk, id) => {
        const { w, node } = await mountScene(sk, { nodesSettingsTrigger: 'hover' })
        fire(actor(id), 'mouseenter')
        await tick(w)
        expectSame(lastPayload(w, 'node-mouseenter').node, node(id), `lastPayload(w, 'node-mouseenter').node`)
        expect(document.querySelector(`.vue-flow__node[data-id="${id}"] .vue-flow__node-settings-anchor`)).not.toBe(null)
        fire(actor(id), 'mouseleave')
        await tick(w)
        expectSame(lastPayload(w, 'node-mouseleave').node, node(id), `lastPayload(w, 'node-mouseleave').node`)
        expect(document.querySelector(`.vue-flow__node[data-id="${id}"] .vue-flow__node-settings-anchor`)).toBe(null)
        w.destroy()
    })
})

describe('F8 上鎖', () => {
    test.each(nodeCases)('%s %s', async (sk, id) => {
        const { w, node } = await mountScene(sk)
        w.vm.toggleInteractive()
        await tick(w)
        const p0 = { ...node(id).position }
        press(actor(id), 100, 100)
        move(140, 130)
        release(140, 130)
        await tick(w)
        expect(node(id).position).toEqual(p0)
        const el = clickEl(id)
        click(el)
        fire(el, 'dblclick')
        await tick(w)
        expect(nodeWrapper(w, id).settingsPopupShow).toBe(false)
        expect(w.vm.selectedNodes).toEqual([id])
        w.destroy()
    })
})

describe('F9 建線', () => {
    test.each(nodeCases)('%s %s', async (sk, id) => {
        const { w, opt } = await mountScene(sk)
        //契約 §14.3「框無四角縮放、無連接點(建線請於收合時自該節點出發, 或自框內子節點出發)」: 以框呈現者無把手;
        //  對象為框者改連同層之另一節點(不與既有連線同向重複)
        if (frameHead(id)) {
            expect(document.querySelector(`.vue-flow__node[data-id="${id}"] .vue-flow__handle`)).toBe(null)
            w.destroy()
            return
        }
        const to = frameHead(PARTNER[id]) ? PARTNER_ALT[id] : PARTNER[id]
        const n0 = opt.conns.length
        const from = document.querySelector(`.vue-flow__node[data-id="${id}"] .vue-flow__handle--right`)
        const target = document.querySelector(`.vue-flow__node[data-id="${to}"] .vue-flow__handle--left`)
        expect(from).not.toBe(null)
        expect(target).not.toBe(null)
        press(from, 300, 300)
        document.elementFromPoint = () => target
        move(320, 310)
        release(330, 320)
        document.elementFromPoint = () => null
        await tick(w)
        const conns = w.vm.conns
        expect(conns.length).toBe(n0 + 1)
        expect(conns[conns.length - 1]).toEqual(expect.objectContaining({ from: id, to }))
        w.destroy()
    })
})

describe('F10 框選', () => {
    test.each(nodeCases)('%s %s', async (sk, id) => {
        const { w } = await mountScene(sk)
        const r = shownRect(id)
        const canvas = w.find('.vue-flow').element
        keyDown('Shift')
        await tick(w)
        press(canvas, r.x - 5, r.y - 5)
        move(r.x + r.width / 2, r.y + r.height / 2)
        move(r.x + r.width + 5, r.y + r.height + 5)
        release(r.x + r.width + 5, r.y + r.height + 5)
        keyUp('Shift')
        await tick(w)
        expect(w.vm.selectedNodes).toContain(id)
        w.destroy()
    })
})

describe('F11 刪除鍵', () => {
    test.each(nodeCases)('%s %s', async (sk, id) => {
        const { w, opt } = await mountScene(sk, { deleteKeyEnabled: true })
        const ids0 = opt.nodes.map(n => n.id)
        //子孫(本檔之資料只有一層): 支援子流程之版本且帶 parent 之場景才連帶刪除(檔頭 F11)
        const sub = typeof w.vm.expandSubflow === 'function' && SCENES[sk].mode === 'parent'
        const desc = sub ? opt.nodes.filter(n => n.parent === id).map(n => n.id) : []
        click(clickEl(id))
        await tick(w)
        expect(w.vm.selectedNodes).toEqual([id])
        keyDown('Delete')
        keyUp('Delete')
        await flush()
        await tick(w)
        const nodes = w.vm.nodes
        const conns = w.vm.conns
        expect(nodes.find(n => n.id === id)).toBeUndefined()
        const gone = [id, ...desc]
        expect(conns.filter(c => gone.includes(c.from) || gone.includes(c.to))).toEqual([])
        //其他節點仍在(確切之集合)
        expect(nodes.map(n => n.id).sort()).toEqual(ids0.filter(x => !gone.includes(x)).sort())
        w.destroy()
    })
})

describe('F12 panToNode', () => {
    test.each(nodeCases)('%s %s', async (sk, id) => {
        const { w } = await mountScene(sk)
        expect(w.vm.panToNode(id, { duration: 0 })).toBe(true)
        await tick(w)
        const r = shownRect(id)
        const vp = w.vm.viewport
        const cs = w.vm.containerSize()
        expect((r.x + r.width / 2) * vp.zoom + vp.x).toBeCloseTo(cs.width / 2, 3)
        expect((r.y + r.height / 2) * vp.zoom + vp.y).toBeCloseTo(cs.height / 2, 3)
        w.destroy()
    })
})

describe('C1 點擊連線', () => {
    test.each(connCases)('%s %s', async (sk, id) => {
        const { w, conn } = await mountScene(sk)
        fire(edgeHit(id), 'click')
        await tick(w)
        expect(w.vm.selectedConns).toEqual([id])
        expectSame(lastPayload(w, 'conn-click').conn, conn(id), `lastPayload(w, 'conn-click').conn`)
        w.destroy()
    })
})

describe('C2 雙擊連線開設定 popup', () => {
    test.each(connCases)('%s %s', async (sk, id) => {
        const { w, conn } = await mountScene(sk)
        fire(edgeHit(id), 'click')
        fire(edgeHit(id), 'dblclick')
        await tick(w)
        const er = edgeWrapper(w, id)
        expect(er.settingsPopupShow).toBe(true)
        expectSame(lastPayload(w, 'conn-double-click').conn, conn(id), `lastPayload(w, 'conn-double-click').conn`)
        expectSame(lastPayload(w, 'conn-settings-click').conn, conn(id), `lastPayload(w, 'conn-settings-click').conn`)
        const form = findForm(er, 'ConnSettingsForm')
        expect(form).not.toBe(null)
        //表單呈現該連線之設定(轉折點之數值見 C6)
        expect(form.conn.id).toBe(id)
        expect(form.conn.name).toBe(conn(id).name)
        form.$emit('update', 'name', 'renamed-' + id)
        await tick(w)
        expect(conn(id).name).toBe('renamed-' + id)
        expectSame(lastPayload(w, 'conn-settings-update').conn, conn(id), `lastPayload(w, 'conn-settings-update').conn`)
        w.destroy()
    })
})

describe('C3 右鍵連線', () => {
    test.each(connCases)('%s %s', async (sk, id) => {
        const { w, conn } = await mountScene(sk)
        fire(edgeHit(id), 'contextmenu')
        await tick(w)
        expectSame(lastPayload(w, 'conn-context-menu').conn, conn(id), `lastPayload(w, 'conn-context-menu').conn`)
        w.destroy()
    })
})

describe('C4 移入連線', () => {
    test.each(connCases)('%s %s', async (sk, id) => {
        const { w, conn } = await mountScene(sk)
        fire(document.querySelector(`.vue-flow__edge[data-id="${id}"]`), 'mouseenter')
        await tick(w)
        expectSame(lastPayload(w, 'conn-mouseenter').conn, conn(id), `lastPayload(w, 'conn-mouseenter').conn`)
        w.destroy()
    })
})

describe('C5 拖曳轉折點', () => {
    test.each(connCases.filter(([, id]) => id === 'eBC'))('%s %s', async (sk, id) => {
        const { w, conn } = await mountScene(sk)
        const wp = document.querySelector(`.vue-flow__edge[data-id="${id}"] .vue-flow__edge-waypoint`)
        expect(wp).not.toBe(null)
        press(wp, 400, 400)
        move(405, 402)
        move(410, 405)
        release(410, 405)
        await tick(w)
        const p = conn(id).points.map(q => Array.isArray(q) ? q : [q.x, q.y])
        expect(p[0][0]).toBeCloseTo(430, 6)
        expect(p[0][1]).toBeCloseTo(105, 6)
        w.destroy()
    })
})

describe('C6 於設定表單改轉折點', () => {
    test.each(connCases.filter(([, id]) => id === 'eBC'))('%s %s', async (sk, id) => {
        const { w, conn } = await mountScene(sk)
        fire(edgeHit(id), 'click')
        fire(edgeHit(id), 'dblclick')
        await tick(w)
        const form = findForm(edgeWrapper(w, id), 'ConnSettingsForm')
        expect(form).not.toBe(null)
        //表單之數值即畫面上之轉折點位置
        const wp = document.querySelector(`.vue-flow__edge[data-id="${id}"] .vue-flow__edge-waypoint`)
        const sx = Number(wp.getAttribute('cx'))
        const sy = Number(wp.getAttribute('cy'))
        expect(form.ptsLocal[0]).toEqual([sx, sy])
        //輸入框之 input 事件所呼叫者(onWaypointInput): 逐軸改值
        form.onWaypointInput(0, 0, String(sx + 10))
        await tick(w)
        form.onWaypointInput(0, 1, String(sy + 5))
        await tick(w)
        const p = conn(id).points.map(q => Array.isArray(q) ? q : [q.x, q.y])
        expect(p[0][0]).toBeCloseTo(430, 6)
        expect(p[0][1]).toBeCloseTo(105, 6)
        w.destroy()
    })
})
