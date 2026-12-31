/**
 * 刪除時資料無法複製者整次不刪(spec/流程_互動契約.md §4.4; 規則帳本 R11.10)。
 *
 * 規格:
 * D1 elements-deleted 所帶之節點與連線為刪除前內容之副本, 於改動任何資料之前取得。
 * D2 將移除之節點或連線(含連帶之子孫與相鄰連線)無法以 JSON 複製(循環參照、BigInt)時整次不刪:
 *    節點、連線、選取、群組之 nodeIds、收合與展開狀態、量測皆不變, 不發任何事件。
 * D3 公開方法以固定訊息拒絕; 畫面上之入口(刪除鍵、節點設定表單、連線設定表單)沒有呼叫端可接, 以 console.error 告知一次並回 false, 不成為未處理之拒絕。
 * D4 把該欄位移除後再刪即照常完成(前一次失敗不留下任何狀態)。
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'

const MSG = 'elements-deleted: cannot copy the data as JSON (it contains a circular reference or a BigInt); remove it from nodes / conns before calling'

const mkOpt = () => ({
    nodes: [
        { id: '1', name: 'N1', position: { x: 0, y: 0 }, width: 100, height: 40, data: { k: 1 } },
        { id: '2', name: 'N2', position: { x: 300, y: 0 }, width: 100, height: 40 },
        { id: '3', name: 'N3', position: { x: 0, y: 200 }, width: 100, height: 40 },
        { id: '4', name: 'N4', position: { x: 0, y: 0 }, width: 100, height: 40, parent: '3' },
    ],
    conns: [
        { id: 'e12', from: '1', to: '2', data: { k: 2 } },
        { id: 'e23', from: '2', to: '3' },
    ],
    groups: [{ id: 'G', name: 'G', nodeIds: ['1', '2'] }],
    deleteKeyEnabled: true,
})
//無法複製之資料之兩種成因
const BAD = {
    循環參照: (o) => {
        const d = { k: 1 }
        d.self = d
        o.data = d
    },
    BigInt: (o) => {
        o.data = { big: BigInt(1) }
    },
}
const mountFlow = (opt) => mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
const nw = (w, id) => w.vm.$refs.nodeRenderer.$refs.wrappers.find(c => c.node.id === id)
const ew = (w, id) => w.vm.$refs.edgeRenderer.$refs.wrappers.find(c => c.conn.id === id)
const EVENTS = ['update:nodes', 'update:conns', 'elements-deleted', 'selection-change', 'group-expand-change', 'subflow-expand-change']
const events = (w) => EVENTS.filter(k => w.emitted(k)).map(k => `${k}:${w.emitted(k).length}`)
//刪除前後應相同之狀態
const stateOf = (w, opt) => ({
    nodes: opt.nodes.map(n => n.id),
    conns: opt.conns.map(c => c.id),
    groupIds: opt.groups.map(g => g.nodeIds.slice()),
    selectedNodes: w.vm.selectedNodes.slice(),
    selectedConns: w.vm.selectedConns.slice(),
    collapsed: w.vm.getCollapsedGroupIds(),
    ghostIds: Object.keys(w.vm.dragPositions),
    measured: [...w.vm.nodeInternals.keys()],
})
const pressDelete = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
const flush = async (w) => {
    for (let i = 0; i < 5; i++) await w.vm.$nextTick()
}

//全部入口: 目標為節點 1(連帶連線 e12)或連線 e12
const ENTRIES = {
    'deleteElements(節點)': { api: (w) => w.vm.deleteElements({ nodeIds: ['1'] }) },
    'deleteNodes': { api: (w) => w.vm.deleteNodes(['1']) },
    'deleteConns': { api: (w) => w.vm.deleteConns(['e12']), conn: true },
    '節點設定表單': { ui: (w) => nw(w, '1').onSettingsDelete() },
    '連線設定表單': { ui: (w) => ew(w, 'e12').onSettingsDelete(), conn: true },
    '刪除鍵': { ui: () => pressDelete(), select: true },
}

describe('D2、D3 無法複製者整次不刪(入口 × 成因 × 所在)', () => {
    let spy = null
    const unhandled = []
    const onUnhandled = (e) => unhandled.push(e)
    beforeEach(() => {
        spy = jest.spyOn(console, 'error').mockImplementation(() => {})
        unhandled.length = 0
        process.on('unhandledRejection', onUnhandled)
    })
    afterEach(() => {
        process.removeListener('unhandledRejection', onUnhandled)
        spy.mockRestore()
    })
    const cases = []
    for (const [name, entry] of Object.entries(ENTRIES)) {
        for (const cause of Object.keys(BAD)) {
            //連線入口只移除連線; 節點入口之無法複製者可在節點本身, 亦可在連帶之連線
            for (const where of (entry.conn ? ['conn'] : ['node', 'conn'])) cases.push([name, cause, where])
        }
    }
    test.each(cases)('%s、%s、於 %s', async (name, cause, where) => {
        const entry = ENTRIES[name]
        const opt = mkOpt()
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        BAD[cause](where === 'node' ? opt.nodes[0] : opt.conns[0])
        if (entry.select) w.vm.setSelectedNodes(['1'])
        await w.vm.$nextTick()
        const before = stateOf(w, opt)
        expect(before.nodes).toEqual(['1', '2', '3', '4']) //前提
        if (entry.api) {
            await expect(entry.api(w)).rejects.toThrow(MSG)
            expect(spy).not.toHaveBeenCalled()
        }
        else {
            entry.ui(w)
            await flush(w)
            //告知一次, 所帶之錯誤為固定訊息
            const calls = spy.mock.calls.filter(c => String(c[0]).indexOf('[w-flow-vue] deletion aborted') === 0)
            expect(calls.length).toBe(1)
            expect(calls[0][1].message).toBe(MSG)
        }
        await new Promise(resolve => setTimeout(resolve, 0))
        expect(unhandled).toEqual([])
        expect(stateOf(w, opt)).toEqual(before)
        expect(events(w)).toEqual([])
        w.destroy()
    })
    test('連帶之子孫無法複製者亦整次不刪; 經確認閘門者同', async () => {
        const opt = mkOpt()
        const asked = []
        opt.funConfirmDeleting = async (p) => {
            asked.push(p.nodes.map(n => n.id))
            return true
        }
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        BAD.循環參照(opt.nodes[3])
        const before = stateOf(w, opt)
        await expect(w.vm.deleteNodes(['3'], { confirm: true })).rejects.toThrow(MSG)
        expect(asked).toEqual([['3', '4']])
        expect(stateOf(w, opt)).toEqual(before)
        expect(events(w)).toEqual([])
        expect(w.vm.deleteConfirming).toBe(false)
        w.destroy()
    })
    test('畫面上之入口回傳是否已刪除', async () => {
        const opt = mkOpt()
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        BAD.BigInt(opt.nodes[0])
        expect(await w.vm.onNodeSettingsDelete({ node: opt.nodes[0] })).toBe(false)
        expect(await w.vm.onConnSettingsDelete({ conn: opt.conns[1] })).toBe(true)
        w.vm.setSelectedNodes(['1'])
        expect(await w.vm.deleteSelectedElements()).toBe(false)
        w.vm.setSelectedNodes(['2'])
        expect(await w.vm.deleteSelectedElements()).toBe(true)
        expect(opt.nodes.map(n => n.id)).toEqual(['1', '3', '4'])
        w.destroy()
    })
})

describe('D4 移除該欄位後照常刪除', () => {
    test('同一節點第二次刪除完成, 事件各一次, 群組與選取照常清理', async () => {
        const opt = mkOpt()
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        BAD.循環參照(opt.nodes[0])
        w.vm.setSelectedNodes(['1', '2'])
        await expect(w.vm.deleteNodes(['1'])).rejects.toThrow(MSG)
        opt.nodes[0].data = { k: 9 }
        const r = await w.vm.deleteNodes(['1'])
        expect(r.ok).toBe(true)
        expect(opt.nodes.map(n => n.id)).toEqual(['2', '3', '4'])
        expect(opt.conns.map(c => c.id)).toEqual(['e23'])
        expect(opt.groups[0].nodeIds).toEqual(['2'])
        expect(w.vm.selectedNodes).toEqual(['2'])
        expect(events(w)).toEqual(['update:nodes:1', 'update:conns:1', 'elements-deleted:1'])
        w.destroy()
    })
})

describe('D1 所帶之內容為刪除前之副本', () => {
    test('節點、連帶之子孫與相鄰連線逐筆等於刪除前之內容, 次序同 nodeIds / connIds, 且非原物件', async () => {
        const opt = mkOpt()
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        const was = JSON.parse(JSON.stringify({ nodes: opt.nodes, conns: opt.conns }))
        const objs = [...opt.nodes, ...opt.conns]
        const r = await w.vm.deleteNodes(['3', '2'])
        const p = w.emitted('elements-deleted')[0][0]
        expect(p.deleted.nodeIds).toEqual(['3', '2', '4'])
        expect([...p.deleted.connIds].sort()).toEqual(['e12', 'e23'])
        expect(p.deleted.nodes).toEqual(p.deleted.nodeIds.map(id => was.nodes.find(n => n.id === id)))
        expect(p.deleted.conns).toEqual(p.deleted.connIds.map(id => was.conns.find(c => c.id === id)))
        expect(p.deleted.conns.length).toBe(2)
        for (const o of [...p.deleted.nodes, ...p.deleted.conns]) expect(objs.includes(o)).toBe(false)
        expect(r.deleted.nodes).toEqual(p.deleted.nodes)
        w.destroy()
    })
})
