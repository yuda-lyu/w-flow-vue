/**
 * 子流程之連帶刪除(spec/流程_互動契約.md §4.4、§14.1、§14.2、§14.4; Gitea #323 A 輪, 業主裁示 D1)。
 *
 * 規格:
 * S1 (§4.4 連帶)刪節點時其子孫(依有效之樹)一律連帶, 子孫之相鄰連線亦連帶; 連帶不看任何屬性(deletable 已移除)。
 * S2 (§4.4 預覽)閘門 payload 之 nodes = 直接指定者(依請求之順序, 去重)後接連帶之子孫(依圖內順序);
 *    conns = 直接指定之連線(依請求之順序)後接連帶之連線(依圖內順序); 皆為 opt 內之原物件(§14.4)。
 * S3 (§4.4)elements-deleted: requested 只含直接指定者, deleted 含子孫; descendants:[{nodeId,nodeIds}]
 *    子孫同時被直接指定者歸直接指定; 同為多個直接指定之節點之子孫者歸請求中較先者; nodeIds 依圖內順序。
 *    序列 update:nodes → update:conns → elements-deleted。
 * S4 (§4.4 await)期間出現未經確認之新子孫或新相鄰邊 → stale 不刪; 已確認而期間消失之子孫併入 notFound, descendants 只留仍被刪者。
 * S5 (§14.1)有效之樹: 懸空與成環之 parent 視為最上層, 不連帶。
 * S6 (§14.2)刪除使展開之節點不存在或不再有子節點 → 自展開集合移除, 不發 subflow-expand-change。
 * S7 (§14.4)框內子節點之設定表單刪除與框之刪除鍵: 皆以原物件走同一刪除路徑。
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import NodeWrapper from '../src/components/nodes/NodeWrapper.vue'
import { previewDelete } from '../src/js/graphMutation.mjs'
import { buildSubflowTree } from '../src/js/subflowTree.mjs'

//節點之圖內順序刻意與樹之順序不同(§6.2: 依圖內順序 vs 依樹之走訪順序可分辨)
//樹: P → { P2, P1 }, P1 → { P1a }; Q → { Q1, Q1b }
const N = (id, parent, extra) => ({ id, name: 'N-' + id, position: { x: id.length * 37, y: id.charCodeAt(0) }, width: 100, height: 40, ...(parent ? { parent } : {}), ...(extra || {}) })
const graphOf = () => ({
    nodes: [N('P1a', 'P1'), N('Q'), N('P'), N('Q1', 'Q'), N('P2', 'P'), N('P1', 'P'), N('Q1b', 'Q')],
    conns: [
        { id: 'c3', from: 'P1a', to: 'P1' },
        { id: 'c1', from: 'P', to: 'Q' },
        { id: 'c2', from: 'P1', to: 'P2' },
        { id: 'c4', from: 'Q1', to: 'Q1b' },
    ],
})
const ids = (arr) => arr.map(x => x.id)
//cascades 之因果(§4.4: 哪條邊因哪個節點而刪): 每條連帶邊恰出現一次, 且其歸屬之節點為該邊之一端並在刪除集合內
const checkCascades = (p) => {
    const flat = p.cascades.flatMap(c => c.connIds)
    expect(new Set(flat).size).toBe(flat.length)
    for (const c of p.cascades) {
        expect(p.nodeIds).toContain(c.nodeId)
        for (const cid of c.connIds) {
            const e = p.conns.find(x => x.id === cid)
            expect([e.from, e.to]).toContain(c.nodeId)
        }
    }
    return flat.slice().sort()
}

describe('S1/S2/S3 previewDelete 之連帶子孫(純函式)', () => {
    test('未給樹(預設路徑): 不連帶子孫, descendants 為空陣列', () => {
        const g = graphOf()
        for (const t of [undefined, { tree: null }]) {
            const p = previewDelete(g, { nodeIds: ['P'] }, t)
            expect(p.nodeIds).toEqual(['P'])
            expect(p.connIds).toEqual(['c1'])
            expect(p.descendants).toEqual([])
        }
    })

    test('給樹: 子孫(含孫)依圖內順序接於直接指定者之後; 子孫之相鄰邊依圖內順序連帶; 物件為原物件', () => {
        const g = graphOf()
        const p = previewDelete(g, { nodeIds: ['P'] }, { tree: buildSubflowTree(g.nodes) })
        expect(p.nodeIds).toEqual(['P', 'P1a', 'P2', 'P1'])
        p.nodes.forEach((n, i) => expect(n).toBe(g.nodes.find(x => x.id === p.nodeIds[i])))
        expect(p.connIds).toEqual(['c3', 'c1', 'c2'])
        expect(p.descendants).toEqual([{ nodeId: 'P', nodeIds: ['P1a', 'P2', 'P1'] }])
        expect(p.requested).toEqual({ nodeIds: ['P'], connIds: [] })
        expect(checkCascades(p)).toEqual(['c1', 'c2', 'c3'])
        //其他子流程(Q)不受影響
        expect(p.nodeIds).not.toContain('Q1')
    })

    test('子孫同時被直接指定者歸直接指定; 同為多個直接指定者之子孫者歸請求中較先者', () => {
        const g = graphOf()
        const tree = buildSubflowTree(g.nodes)
        const a = previewDelete(g, { nodeIds: ['P1', 'P'] }, { tree })
        expect(a.nodeIds).toEqual(['P1', 'P', 'P1a', 'P2'])
        expect(a.descendants).toEqual([{ nodeId: 'P1', nodeIds: ['P1a'] }, { nodeId: 'P', nodeIds: ['P2'] }])
        const b = previewDelete(g, { nodeIds: ['P', 'P1'] }, { tree })
        expect(b.nodeIds).toEqual(['P', 'P1', 'P1a', 'P2'])
        expect(b.descendants).toEqual([{ nodeId: 'P', nodeIds: ['P1a', 'P2'] }])
        //重複之請求去重
        const c = previewDelete(g, { nodeIds: ['P', 'P', 'P1'] }, { tree })
        expect(c.nodeIds).toEqual(b.nodeIds)
    })

    test('葉節點: 無子孫; 直接指定之連線在前且不列入 cascades; 不存在者歸 notFound', () => {
        const g = graphOf()
        const tree = buildSubflowTree(g.nodes)
        const leaf = previewDelete(g, { nodeIds: ['P1a'] }, { tree })
        expect(leaf.nodeIds).toEqual(['P1a'])
        expect(leaf.connIds).toEqual(['c3'])
        expect(leaf.descendants).toEqual([])
        const mixed = previewDelete(g, { nodeIds: ['ZZ', 'P'], connIds: ['c2'] }, { tree })
        expect(mixed.notFound).toEqual({ nodeIds: ['ZZ'], connIds: [] })
        expect(mixed.connIds).toEqual(['c2', 'c3', 'c1'])
        expect(mixed.cascades.flatMap(c => c.connIds)).not.toContain('c2')
    })

    test('連帶不看任何屬性: 帶 deletable:false 之子孫與連線照常連帶(D1)', () => {
        const g = graphOf()
        g.nodes.find(n => n.id === 'P2').deletable = false
        g.conns.find(c => c.id === 'c2').deletable = false
        const p = previewDelete(g, { nodeIds: ['P'] }, { tree: buildSubflowTree(g.nodes) })
        expect(p.nodeIds).toContain('P2')
        expect(p.connIds).toContain('c2')
        expect(p).not.toHaveProperty('excluded')
    })
})

describe('S5 有效之樹: 懸空與成環之 parent 不連帶', () => {
    test('成環之 X↔Y 皆為最上層: 刪 X 不連帶 Y; 懸空之 Z 為最上層: 刪 Z 只刪 Z; 通往環之鏈上之節點保留 parent', () => {
        const nodes = [N('X', 'Y'), N('Y', 'X'), N('W', 'X'), N('Z', 'nope'), N('Z1', 'Z')]
        const g = { nodes, conns: [] }
        const tree = buildSubflowTree(nodes)
        const px = previewDelete(g, { nodeIds: ['X'] }, { tree })
        //W 之 parent 為 X(X 雖在環上被斷開, W 不在環上): W 為 X 之子
        expect(px.nodeIds).toEqual(['X', 'W'])
        const pz = previewDelete(g, { nodeIds: ['Z'] }, { tree })
        expect(pz.nodeIds).toEqual(['Z', 'Z1'])
        const py = previewDelete(g, { nodeIds: ['Y'] }, { tree })
        expect(py.nodeIds).toEqual(['Y'])
    })
})

//---- 元件層 ----
const mountFlow = (extra, listeners) => {
    const g = graphOf()
    const opt = { width: 800, height: 600, nodes: g.nodes, conns: g.conns, deleteKeyEnabled: true, ...(extra || {}) }
    const w = mount(WFlowVue, { propsData: { opt }, attachTo: document.body, listeners: listeners || {} })
    return { w, opt, orig: (id) => opt.nodes.find(n => n.id === id) }
}
const tick = async (w, n = 2) => {
    for (let i = 0; i < n; i++) await w.vm.$nextTick()
}
const nw = (w, id) => w.findAllComponents(NodeWrapper).wrappers.find(c => c.vm.node.id === id)
function deferred() {
    let resolve
    const promise = new Promise((_resolve) => {
        resolve = _resolve
    })
    return { promise, resolve }
}

//c3(P1a → P1)為跨層之連線: 不畫且告知一次(§14.5), 但仍在資料內而照常連帶刪除(§4.4 連帶不看層級)
let warnSpy
beforeEach(() => {
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
    warnSpy.mockRestore()
    document.body.innerHTML = ''
})

describe('S2/S3 元件: 閘門 payload 與 elements-deleted', () => {
    test('閘門收到原物件: nodes = [P, 子孫依圖內順序], conns 含子孫之相鄰邊; 序列 update:nodes → update:conns → elements-deleted', async () => {
        const log = []
        let gp = null
        const { w, opt } = mountFlow({
            funConfirmDeleting: async (p) => {
                gp = p
                return true
            },
        }, {
            'update:nodes': () => log.push('update:nodes'),
            'update:conns': () => log.push('update:conns'),
            'elements-deleted': (p) => log.push(['elements-deleted', p]),
        })
        await tick(w)
        //刪除前先取原物件(刪後已不在 opt 內)
        const before = new Map([...opt.nodes, ...opt.conns].map(x => [x.id, x]))
        const r = await w.vm.deleteNodes(['P'])
        expect(r.ok).toBe(true)
        expect(ids(gp.nodes)).toEqual(['P', 'P1a', 'P2', 'P1'])
        gp.nodes.forEach(n => expect(n).toBe(before.get(n.id)))
        expect(ids(gp.conns)).toEqual(['c3', 'c1', 'c2'])
        gp.conns.forEach(c => expect(c).toBe(before.get(c.id)))
        expect(gp.from).toBe('api')
        //序列
        expect(log.map(x => (Array.isArray(x) ? x[0] : x))).toEqual(['update:nodes', 'update:conns', 'elements-deleted'])
        const ev = log[2][1]
        expect(ev.requested).toEqual({ nodeIds: ['P'], connIds: [] })
        expect(ev.deleted.nodeIds).toEqual(['P', 'P1a', 'P2', 'P1'])
        expect(ev.deleted.connIds).toEqual(['c3', 'c1', 'c2'])
        expect(ev.descendants).toEqual([{ nodeId: 'P', nodeIds: ['P1a', 'P2', 'P1'] }])
        expect(ev.notFound).toEqual({ nodeIds: [], connIds: [] })
        //回傳值與事件同一 payload
        expect(r.descendants).toEqual(ev.descendants)
        //跨層之 c3 只告知、仍被連帶(唯一之告知即跨層一則)
        expect(warnSpy.mock.calls.map(c => c[0])).toEqual(['[w-flow-vue] conns across subflow levels are not drawn'])
        //刪後: 只剩 Q 之子流程
        expect(ids(opt.nodes)).toEqual(['Q', 'Q1', 'Q1b'])
        expect(ids(opt.conns)).toEqual(['c4'])
        w.destroy()
    })

    test('閘門否決: 子孫與連線皆不刪, 不發 elements-deleted', async () => {
        const { w, opt } = mountFlow({ funConfirmDeleting: async () => false })
        await tick(w)
        const r = await w.vm.deleteNodes(['P'])
        expect(r).toEqual({ ok: false, reason: 'cancelled' })
        expect(opt.nodes.length).toBe(7)
        expect(opt.conns.length).toBe(4)
        expect(w.emitted('elements-deleted')).toBeUndefined()
        w.destroy()
    })
})

describe('S4 await 期間之圖變動', () => {
    test('期間新增孫節點(未經確認之新子孫) → stale, 不刪', async () => {
        const d = deferred()
        const { w, opt } = mountFlow({ funConfirmDeleting: () => d.promise })
        await tick(w)
        const pr = w.vm.deleteNodes(['P'])
        await tick(w)
        opt.nodes.push(N('P1b', 'P1'))
        await tick(w)
        d.resolve(true)
        expect(await pr).toEqual({ ok: false, reason: 'stale' })
        expect(opt.nodes.length).toBe(8)
        expect(opt.conns.length).toBe(4)
        expect(w.emitted('elements-deleted')).toBeUndefined()
        w.destroy()
    })

    test('期間新增子孫之相鄰邊 → stale, 不刪', async () => {
        const d = deferred()
        const { w, opt } = mountFlow({ funConfirmDeleting: () => d.promise })
        await tick(w)
        const pr = w.vm.deleteNodes(['P'])
        await tick(w)
        opt.conns.push({ id: 'c9', from: 'P2', to: 'P1a' })
        await tick(w)
        d.resolve(true)
        expect(await pr).toEqual({ ok: false, reason: 'stale' })
        expect(opt.nodes.length).toBe(7)
        expect(opt.conns.length).toBe(5)
        w.destroy()
    })

    test('期間某子孫已被他途移除: 其餘照刪; 該子孫併入 notFound, descendants 只留仍被刪者; 已確認之邊仍刪', async () => {
        const d = deferred()
        const { w, opt } = mountFlow({ funConfirmDeleting: () => d.promise })
        await tick(w)
        const pr = w.vm.deleteNodes(['P'])
        await tick(w)
        opt.nodes.splice(opt.nodes.findIndex(n => n.id === 'P2'), 1)
        await tick(w)
        d.resolve(true)
        const r = await pr
        expect(r.ok).toBe(true)
        expect(r.deleted.nodeIds).toEqual(['P', 'P1a', 'P1'])
        expect(r.descendants).toEqual([{ nodeId: 'P', nodeIds: ['P1a', 'P1'] }])
        expect(r.notFound).toEqual({ nodeIds: ['P2'], connIds: [] })
        //c2(P1→P2)已確認: P2 已不在仍刪(不留孤兒邊)
        expect(r.deleted.connIds).toEqual(['c3', 'c1', 'c2'])
        expect(ids(opt.nodes)).toEqual(['Q', 'Q1', 'Q1b'])
        expect(ids(opt.conns)).toEqual(['c4'])
        w.destroy()
    })
})

describe('S6 刪除展開之節點: 自展開集合移除且不發事件', () => {
    test('刪展開之 P(其子 P1 亦展開): 展開集合清空, 不發 subflow-expand-change, 框消失', async () => {
        const { w } = mountFlow()
        await tick(w)
        expect(w.vm.expandSubflow('P1')).toBe(true)
        await tick(w, 3)
        expect(w.vm.getExpandedSubflowIds()).toEqual(['P', 'P1'])
        expect(w.findAll('.vue-flow__subflow-head').length).toBe(2)
        const nEv = w.emitted('subflow-expand-change').length
        const r = await w.vm.deleteNodes(['P'])
        expect(r.ok).toBe(true)
        await tick(w, 3)
        expect(w.vm.getExpandedSubflowIds()).toEqual([])
        expect(w.vm.subflowExpanded).toEqual([])
        expect(w.emitted('subflow-expand-change').length).toBe(nEv)
        expect(w.findAll('.vue-flow__subflow-head').length).toBe(0)
        w.destroy()
    })

    test('刪展開之 P1(P 仍有子 P2): 只移除 P1, P 保持展開', async () => {
        const { w } = mountFlow()
        await tick(w)
        w.vm.expandSubflow('P1')
        await tick(w, 3)
        const nEv = w.emitted('subflow-expand-change').length
        await w.vm.deleteNodes(['P1'])
        await tick(w, 3)
        expect(w.vm.getExpandedSubflowIds()).toEqual(['P'])
        expect(w.emitted('subflow-expand-change').length).toBe(nEv)
        w.destroy()
    })

    test('刪最後一個子節點使 P 不再有子節點: P 自展開集合移除(不發事件)', async () => {
        const { w } = mountFlow()
        await tick(w)
        w.vm.expandSubflow('P')
        await tick(w, 3)
        const nEv = w.emitted('subflow-expand-change').length
        await w.vm.deleteNodes(['P2', 'P1'])
        await tick(w, 3)
        expect(w.vm.getExpandedSubflowIds()).toEqual([])
        expect(w.vm.subflowExpanded).toEqual([])
        expect(w.emitted('subflow-expand-change').length).toBe(nEv)
        w.destroy()
    })
})

describe('S7 入口: 框內子節點之設定表單刪除、框之刪除鍵', () => {
    test('框內子節點 P1(場景副本)之設定表單刪除: 閘門收到原物件, 連帶其子 P1a, from = node-settings', async () => {
        let gp = null
        const { w, orig, opt } = mountFlow({
            funConfirmDeleting: async (p) => {
                gp = p
                return true
            },
        })
        await tick(w)
        w.vm.expandSubflow('P')
        await tick(w, 3)
        const c = nw(w, 'P1')
        const p1 = orig('P1')
        //圖台上為場景副本(§14.4), 交給宿主者為原物件
        expect(c.vm.node).not.toBe(p1)
        c.vm.onSettingsDelete()
        await tick(w, 3)
        expect(gp.from).toBe('node-settings')
        expect(gp.nodes[0]).toBe(p1)
        expect(ids(gp.nodes)).toEqual(['P1', 'P1a'])
        const ev = w.emitted('elements-deleted')[0][0]
        expect(ev.descendants).toEqual([{ nodeId: 'P1', nodeIds: ['P1a'] }])
        expect(ids(opt.nodes)).toEqual(['Q', 'P', 'Q1', 'P2', 'Q1b'])
        w.destroy()
    })

    test('選取展開之框 P 後按刪除鍵: 連帶全部子孫, from = delete-key, 選取清空', async () => {
        const { w, opt } = mountFlow()
        await tick(w)
        w.vm.expandSubflow('P')
        await tick(w, 3)
        w.vm.setSelectedNodes(['P', 'P2'])
        expect(await w.vm.deleteSelectedElements()).toBe(true)
        const ev = w.emitted('elements-deleted')[0][0]
        expect(ev.from).toBe('delete-key')
        expect(ev.requested.nodeIds).toEqual(['P', 'P2'])
        expect(ev.deleted.nodeIds).toEqual(['P', 'P2', 'P1a', 'P1'])
        //P2 直接指定 → 不列於 descendants
        expect(ev.descendants).toEqual([{ nodeId: 'P', nodeIds: ['P1a', 'P1'] }])
        expect(w.vm.selectedNodes).toEqual([])
        expect(ids(opt.nodes)).toEqual(['Q', 'Q1', 'Q1b'])
        w.destroy()
    })
})
