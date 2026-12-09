/**
 * 元素 id 之比對(契約 spec/流程_互動契約.md §16; 2026-12-10, 主控裁示 F6 = A)與
 * elementsSelectable=false 之事件(契約 §7; 主控裁示 F16 = A)。每案之斷言註解標明對應之節。
 *
 * E1 §16.1 比對鍵、sameId、IdMap / IdSet(迭代交出原值)、uniqIds、effectiveElements(與順序無關、無略過時回原陣列)
 * E2 §16.1② 連線之端點: conn.from / conn.to 為 1 而節點 id 為 '1' 者照常繪製
 * E3 §16.1② node.parent: parent 1 指 id '1' 之節點(非懸空); 方法以 1 指定, 交回之 id 為原值 '1'
 * E4 §16.1② 群組: nodeIds 之 1 指 id '1' 之節點; group.parent '7' 指 id 7 之群組; 方法以 '7' 指定, 交回原值 7;
 *    群組 id 1 與 '1' 並存為重複, 全部略過並告知(與順序無關)
 * E5 §16.1③ 公開方法之參數: 刪除、panToNode 以 1 指 '1'; 同一呼叫之 1 與 '1' 只算一次; 交回原值
 * E6 §16.1④ 數值 id 之節點以拖曳建線: 兩端為節點之原值(數值), connect-start 之 nodeId 亦然
 * E7 §16.1④ 數值 id 之節點拖曳後寫回位置(拖曳暫存表之鍵為字串)
 * E8 §16.2 無效與重複之 id: 全部略過、與順序無關、每類告知一次(不含 id)、資料不動、不可被參照
 * E9 §16.1 'constructor' 等內建屬性名之 id: 節點照其位置繪製, 連線端點正確; 整批更換清單時無 Vue 之告警或錯誤(Vue key 加前綴)
 * S1 §7 elementsSelectable=false: node-click / conn-click 照發、不改選取; 代理連線之 conn-click 照發(帶 proxy 與 connIds);
 *    activate 不改選取; 旗標為 true 時之次序不變(selection-change 先於 node-click)
 * R1 外部複審(2026-12-10)之補案: 宿主之資料不動(update:* / getFlowData 含被略過之項)、addConn 與建線之 id 避讓被略過之連線、
 *    '' 之節點為建線落點、確認期間之 notFound 與因果、收合框之合成 id 避讓被略過之節點、框選中途關閉旗標、
 *    建線中途改寫起點 id 之寫法、含引號之 id 拖曳、層級與端點與量測表之比對鍵、連線 activate 之旗標守衛
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import NodeWrapper from '../src/components/nodes/NodeWrapper.vue'
import { idKey, isElementId, sameId, IdMap, IdSet, uniqIds, indexOfId, includesId, effectiveElements, indexById } from '../src/js/elementId.mjs'
import { buildSubflowTree } from '../src/js/subflowTree.mjs'
import { buildGroupModel } from '../src/js/groupModel.mjs'
import { previewDelete, applyDelete } from '../src/js/graphMutation.mjs'
import { assessGraphConnection, assessConnection, pairEndpoints } from '../src/js/connectPolicy.mjs'
import { internalsOf } from '../src/js/geometry.mjs'

//告知訊息: 逐字抄自契約 §16.2、§15.2(不引用實作之常數)
const MSG_NODES = 'invalid opt.nodes: node ids must be unique strings or numbers, ignoring those nodes'
const MSG_CONNS = 'invalid opt.conns: conn ids must be unique strings or numbers, ignoring those conns'
const MSG_GROUP_ID = 'invalid opt.groups: group ids must be unique strings or numbers, ignoring those groups'

//節點: 位置與尺寸逐筆相異
const N = (id, x, y, extra) => ({ id, name: 'N-' + String(id), position: { x, y }, width: 100 + x / 10, height: 40 + y / 20, ...(extra || {}) })
const mountFlow = (opt) => mount(WFlowVue, { propsData: { opt: { width: 800, height: 600, fitViewOnInit: false, ...opt } }, attachTo: document.body })
const tick = async (w, n = 3) => {
    for (let i = 0; i < n; i++) await w.vm.$nextTick()
}
const fire = (el, type, init) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...(init || {}) }))
const renderedNodeIds = () => [...document.querySelectorAll('.vue-flow__node')].map(el => el.dataset.id)
const renderedConnIds = () => [...document.querySelectorAll('.vue-flow__edge')].filter(el => !el.dataset.connProxy).map(el => el.dataset.id)
const warnSpy = () => jest.spyOn(console, 'warn').mockImplementation(() => {})
const hits = (spy, msg) => spy.mock.calls.filter(c => String(c[0]).includes(msg))

beforeEach(() => {
    document.elementFromPoint = () => null
})
afterEach(() => {
    jest.restoreAllMocks()
    document.body.innerHTML = ''
})

describe('E1 比對鍵與 IdMap / IdSet(§16.1)', () => {
    test('idKey / isElementId / sameId', () => {
        //字串為其本身, 有限數值為 String(id)
        expect(idKey('a')).toBe('a')
        expect(idKey('')).toBe('')
        expect(idKey(1)).toBe('1')
        expect(idKey(1.5)).toBe('1.5')
        expect(idKey(-0)).toBe('0')
        //其他值無比對鍵
        for (const bad of [NaN, Infinity, -Infinity, true, false, {}, [], undefined, null, () => 1]) {
            expect(idKey(bad)).toBe(null)
            expect(isElementId(bad)).toBe(false)
        }
        //1 與 '1' 同; '01'、'1.0'、' 1' 與 1 不同; 無比對鍵者不與任何值相同(含自身)
        expect(sameId(1, '1')).toBe(true)
        expect(sameId('1.5', 1.5)).toBe(true)
        expect(sameId('01', 1)).toBe(false)
        expect(sameId('1.0', 1)).toBe(false)
        expect(sameId(' 1', 1)).toBe(false)
        expect(sameId(NaN, NaN)).toBe(false)
        expect(sameId(null, null)).toBe(false)
        expect(sameId(undefined, undefined)).toBe(false)
        const o = {}
        expect(sameId(o, o)).toBe(false)
    })
    test('IdMap: 以比對鍵存取, 迭代交出首次寫入之原值; 繼承 Map', () => {
        const m = new IdMap()
        expect(m instanceof Map).toBe(true)
        m.set(1, 'x')
        expect(m.get('1')).toBe('x')
        expect(m.has('1')).toBe(true)
        m.set('1', 'y')
        expect(m.size).toBe(1)
        expect(m.get(1)).toBe('y')
        expect([...m.keys()]).toEqual([1])
        expect([...m]).toEqual([[1, 'y']])
        expect([...m.values()]).toEqual(['y'])
        const seen = []
        m.forEach((v, k) => seen.push([k, v]))
        expect(seen).toEqual([[1, 'y']])
        //null 鍵(子流程之層表以 null 表最上層)照原值, 不與 'null' 相撞
        m.set(null, 'top')
        expect(m.get(null)).toBe('top')
        expect(m.get('null')).toBe(undefined)
        //'__proto__' 為一般之鍵
        m.set('__proto__', 'p')
        expect(m.get('__proto__')).toBe('p')
        const c = new IdMap(m)
        expect(c.get('1')).toBe('y')
        expect([...c.keys()]).toEqual([1, null, '__proto__'])
        expect(c.delete('1')).toBe(true)
        expect(c.has(1)).toBe(false)
        expect(m.has(1)).toBe(true)
    })
    test('IdSet: 以比對鍵判定, 迭代交出原值; 繼承 Set', () => {
        const s = new IdSet([1, '1', 'a'])
        expect(s instanceof Set).toBe(true)
        expect(s.size).toBe(2)
        expect(s.has('1')).toBe(true)
        expect([...s]).toEqual([1, 'a'])
        s.delete('1')
        expect(s.has(1)).toBe(false)
        s.add('1')
        expect([...s]).toEqual(['a', '1'])
    })
    test('uniqIds / indexOfId / includesId / indexById', () => {
        expect(uniqIds([1, '1', 2, null, undefined, '2', 'b'])).toEqual([1, 2, 'b'])
        expect(indexOfId(['a', 1], '1')).toBe(1)
        expect(indexOfId(['a', 1], 'b')).toBe(-1)
        expect(includesId([2], '2')).toBe(true)
        const ix = indexById([{ id: 1 }, { id: 'b' }])
        expect(ix.get('1').id).toBe(1)
    })
    test('IdSet.clear; indexOfId / includesId / indexById 之界線(函式層之契約; 2026-12-10 mutcheck 補案 M034、M036、M038、M056)', () => {
        //§16.1 IdSet 以比對鍵判定: clear 後無任何成員, 之後再加入者照常交出其原值(M034)
        const s = new IdSet([1, 'a'])
        s.clear()
        expect(s.size).toBe(0)
        expect(s.has('1')).toBe(false)
        expect([...s]).toEqual([])
        s.add('1')
        expect([...s]).toEqual(['1'])
        //indexOfId 之 JSDoc「無則 -1」: 第一個引數非陣列(含類陣列)者為 -1, includesId 為 false(M036)
        for (const bad of [null, undefined, 'a1', { 0: 'a', length: 1 }]) {
            expect(indexOfId(bad, 'a')).toBe(-1)
            expect(includesId(bad, 'a')).toBe(false)
        }
        //§16.1 無比對鍵之值不與任何 id 相同: 陣列內有同一個值亦不算找到(M038)
        for (const bad of [null, undefined, NaN, {}]) {
            expect(indexOfId([bad, 'a'], bad)).toBe(-1)
            expect(includesId([bad], bad)).toBe(false)
        }
        //indexById「依比對鍵索引元素」: 非物件之項與 id 無比對鍵者無鍵可索引, 不入表且不拋錯(呼叫端雖只給有效元素, 函式層之契約仍須成立; M056)
        const b = { id: 'b' }
        const ix = indexById([null, 'x', { id: {} }, { id: null }, b])
        expect(ix.size).toBe(1)
        expect(ix.get('b')).toBe(b)
    })
    test('effectiveElements: 無效、非物件、重複者全部略過; 與順序無關; 無略過時回原陣列', () => {
        const a1 = { id: 'a', n: 1 }
        const a2 = { id: 'a', n: 2 }
        const b = { id: 'b' }
        const one = { id: 1 }
        const oneS = { id: '1' }
        const ok = [b, { id: 2 }]
        expect(effectiveElements(ok).list).toBe(ok)
        expect(effectiveElements(ok).skipped).toBe(false)
        const r1 = effectiveElements([a1, b, a2, one, oneS, null, [], { id: NaN }, { id: {} }, { name: 'no id' }])
        expect(r1.list).toEqual([b])
        expect(r1.skipped).toBe(true)
        //順序對調: 結果相同
        const r2 = effectiveElements([oneS, a2, { id: NaN }, b, one, a1])
        expect(r2.list).toEqual([b])
    })
})

describe('E2 連線之端點(§16.1②)', () => {
    test('conn.from 1 / conn.to 2 指 id 為 \'1\' / \'2\' 之節點: 照常繪製', async () => {
        const w = mountFlow({ nodes: [N('1', 0, 0), N('2', 300, 40)], conns: [{ id: 'c', from: 1, to: 2 }] })
        await tick(w)
        expect(renderedConnIds()).toEqual(['c'])
        //端點之節點即該節點(EdgeWrapper 收到之 sourceNode / targetNode)
        const ew = w.findAllComponents({ name: 'EdgeWrapper' }).wrappers.find(c => c.vm.conn.id === 'c')
        expect(ew.vm.sourceNode.id).toBe('1')
        expect(ew.vm.targetNode.id).toBe('2')
        w.destroy()
    })
    test('純函式: 刪除之連帶、建線之判定亦以比對鍵', () => {
        const nodes = [N('1', 0, 0), N('2', 300, 0)]
        const conns = [{ id: 'c', from: 1, to: '2' }]
        //刪節點 '1' 連帶 from 為 1 之連線
        const plan = previewDelete({ nodes, conns }, { nodeIds: ['1'] })
        expect(plan.connIds).toEqual(['c'])
        //建線: 已有 1 → '2' 時, '1' → 2 為重複; 1 → '1' 為自連
        expect(assessGraphConnection({ from: '1', to: 2 }, nodes, conns).reason).toBe('duplicate')
        expect(assessGraphConnection({ from: 1, to: '1' }, nodes, conns).reason).toBe('self')
        expect(assessGraphConnection({ from: 2, to: 1 }, nodes, conns).valid).toBe(true)
    })
})

describe('E3 node.parent(§16.1②、§14.1)', () => {
    test('parent 1 指 id \'1\' 之節點: 非懸空; expandSubflow(1) 展開, 交回原值 \'1\'', async () => {
        const spy = warnSpy()
        const w = mountFlow({ nodes: [N('1', 0, 0), N('k', 10, 10, { parent: 1 })], conns: [] })
        await tick(w)
        expect(hits(spy, 'invalid node.parent')).toHaveLength(0)
        expect(w.vm.expandSubflow(1)).toBe(true)
        expect(w.vm.getExpandedSubflowIds()).toEqual(['1'])
        expect(w.emitted('subflow-expand-change')[0][0].changed).toEqual([{ id: '1', expanded: true }])
        await tick(w)
        expect(renderedNodeIds()).toEqual(expect.arrayContaining(['1', 'k']))
        //以 '1' 收合同一節點
        expect(w.vm.collapseSubflow('1')).toBe(true)
        expect(w.vm.getExpandedSubflowIds()).toEqual([])
        w.destroy()
    })
    test('純函式: 樹以比對鍵連接 parent', () => {
        const t = buildSubflowTree([{ id: '1' }, { id: 2, parent: 1 }, { id: 3, parent: '2' }])
        expect(t.parentOf.get(2)).toBe('1')
        expect(t.parentOf.get('3')).toBe(2)
        expect(t.issues.dangling).toBe(false)
        expect(t.counts.get(1)).toBe(2)
    })
})

describe('E4 群組(§16.1②、§15.1)', () => {
    test('nodeIds 之 1 指 id \'1\'; group.parent \'7\' 指群組 7; 方法以 \'7\' 指定, 交回原值 7', async () => {
        const spy = warnSpy()
        const w = mountFlow({
            nodes: [N('1', 0, 0), N('2', 300, 40), N('3', 600, 80)],
            conns: [],
            groups: [{ id: 7, name: 'Outer', nodeIds: [] }, { id: 'C', name: 'Inner', nodeIds: [1, '2'], parent: '7' }],
        })
        await tick(w)
        expect(hits(spy, 'invalid group.parent')).toHaveLength(0)
        const m = w.vm.groupModel
        expect(m.byId.get('C').depth).toBe(2)
        expect(m.byId.get(7).kids).toEqual(['C'])
        //直屬之節點 id 為節點之原值
        expect(m.byId.get('C').direct).toEqual(['1', '2'])
        expect(w.vm.collapseGroup('7')).toBe(true)
        expect(w.vm.getCollapsedGroupIds()).toEqual([7])
        expect(w.emitted('group-expand-change')[0][0].changed).toEqual([{ id: 7, expanded: false }])
        expect(w.vm.expandGroup(7)).toBe(true)
        w.destroy()
    })
    test('群組 id 1 與 \'1\' 並存: 全部略過並告知一次, 與順序無關', () => {
        const nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
        const g1 = { id: 1, nodeIds: ['a'] }
        const g2 = { id: '1', nodeIds: ['b'] }
        const g3 = { id: 'k', nodeIds: ['c'] }
        for (const gs of [[g1, g2, g3], [g3, g2, g1]]) {
            const m = buildGroupModel(gs, nodes)
            expect(m.list).toEqual(['k'])
            expect(m.issues.invalidId).toBe(true)
        }
    })
    test('元件: 群組 id 1 與 \'1\' 之告知每實例一則', async () => {
        const spy = warnSpy()
        const w = mountFlow({ nodes: [N('a', 0, 0), N('b', 300, 0)], conns: [], groups: [{ id: 1, nodeIds: ['a'] }, { id: '1', nodeIds: ['b'] }] })
        await tick(w)
        expect(hits(spy, MSG_GROUP_ID)).toHaveLength(1)
        //兩者皆略過(§15.2 ①): 無有效群組, 不繪製外框(模型照建, §15.10 只在未給或空陣列時不建)
        expect(w.vm.groupModel.list).toEqual([])
        expect(w.vm.groupLayout).toBe(null)
        expect(w.findAll('[data-group-id]').length).toBe(0)
        w.destroy()
    })
})

describe('E5 公開方法之參數與交回之 id(§16.1③)', () => {
    test('deleteNodes([1]) 刪 id \'1\'; deleted 為原值, requested 為所給之值; 連帶之連線亦以比對鍵', async () => {
        const opt = { nodes: [N('1', 0, 0), N('2', 300, 40)], conns: [{ id: 'c', from: 1, to: '2' }] }
        const w = mountFlow(opt)
        await tick(w)
        w.vm.setSelectedNodes(['1'])
        const r = await w.vm.deleteNodes([1, '1'], { confirm: false })
        expect(r.ok).toBe(true)
        expect(r.requested.nodeIds).toEqual([1])
        expect(r.deleted.nodeIds).toEqual(['1'])
        expect(r.deleted.connIds).toEqual(['c'])
        expect(r.cascades).toEqual([{ nodeId: '1', connIds: ['c'] }])
        expect(opt.nodes.map(n => n.id)).toEqual(['2'])
        expect(opt.conns).toEqual([])
        //選取亦清理
        expect(w.vm.selectedNodes).toEqual([])
        w.destroy()
    })
    test('deleteConns([5]) 刪 id \'5\'; 找不到者照所給之值列 notFound', async () => {
        const opt = { nodes: [N('1', 0, 0), N('2', 300, 40)], conns: [{ id: '5', from: '1', to: '2' }] }
        const w = mountFlow(opt)
        await tick(w)
        const r = await w.vm.deleteElements({ connIds: [5, 6] }, { confirm: false })
        expect(r.ok).toBe(true)
        expect(r.deleted.connIds).toEqual(['5'])
        expect(r.notFound.connIds).toEqual([6])
        w.destroy()
    })
    test('panToNode(2) / fitView({ nodeIds: [1] }) 指 id \'2\' / \'1\'', async () => {
        const w = mountFlow({ nodes: [N('1', 0, 0), N('2', 900, 700)], conns: [] })
        await tick(w)
        expect(w.vm.panToNode(2)).toBe(true)
        const v0 = { ...w.vm.viewport }
        w.vm.fitView(0, { nodeIds: [1] })
        await tick(w)
        //只含節點 '1' 時之視口與含兩者不同(未找到時不改視口)
        expect(w.vm.viewport).not.toEqual(v0)
        w.destroy()
    })
    test('純函式: applyDelete 以比對鍵移除; 同值重複之 plan 只移一次', () => {
        const nodes = [{ id: 1 }, { id: 'b' }]
        const conns = [{ id: 7, from: 1, to: 'b' }]
        const r = applyDelete({ nodes, conns }, { nodeIds: ['1', 1], connIds: ['7'] })
        expect(r.nodes.map(n => n.id)).toEqual([1])
        expect(r.conns.map(c => c.id)).toEqual([7])
        expect(nodes.map(n => n.id)).toEqual(['b'])
    })
})

describe('E6 數值 id 之節點以拖曳建線(§16.1④)', () => {
    test('兩端為節點之原值(數值); connect-start 之 nodeId 亦然', async () => {
        const opt = { nodes: [N(1, 0, 0), N(2, 300, 0)], conns: [] }
        const w = mountFlow(opt)
        await tick(w)
        const origin = document.querySelector('.vue-flow__node[data-id="1"] .vue-flow__handle--bottom')
        const target = document.querySelector('.vue-flow__node[data-id="2"] .vue-flow__handle--top')
        fire(origin, 'mousedown', { buttons: 1 })
        expect(w.vm.isConnecting).toBe(true)
        expect(w.emitted('connect-start')[0][0].nodeId).toBe(1)
        document.elementFromPoint = () => target
        document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 320, clientY: 20 }))
        await tick(w)
        const end = w.emitted('connect-end')[0][1]
        expect(end.reason).toBe(null)
        expect(end.connection.from).toBe(1)
        expect(end.connection.to).toBe(2)
        expect(opt.conns).toHaveLength(1)
        expect(opt.conns[0].from).toBe(1)
        expect(opt.conns[0].to).toBe(2)
        w.destroy()
    })
})

describe('E7 數值 id 之節點拖曳(§16.1④ 拖曳暫存表)', () => {
    test('拖曳後寫回位置並發 update:nodes', async () => {
        const opt = { nodes: [N(1, 0, 0), N(2, 300, 0)], conns: [] }
        const w = mountFlow(opt)
        await tick(w)
        const el = document.querySelector('.vue-flow__node[data-id="1"]')
        el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 10, clientY: 10, button: 0, buttons: 1 }))
        document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 60, clientY: 40, buttons: 1 }))
        el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 60, clientY: 40, buttons: 0 }))
        await tick(w)
        expect(opt.nodes[0].position).toEqual({ x: 50, y: 30 })
        expect(w.emitted('update:nodes')).toBeTruthy()
        expect(w.vm.dragPositions['1']).toBe(null)
        w.destroy()
    })
})

describe('E8 無效與重複之 id(§16.2)', () => {
    test('節點: 同值重複全部略過、每類告知一則(不含 id)、與順序無關、資料不動、不可被參照', async () => {
        for (const order of [0, 1]) {
            const spy = warnSpy()
            const list = [N('a', 0, 0), N('b', 300, 0), N('a', 600, 0)]
            const nodes = order ? list.slice().reverse() : list
            const opt = { nodes, conns: [{ id: 'c1', from: 'a', to: 'b' }, { id: 'c2', from: 'b', to: 'z' }] }
            const w = mountFlow(opt)
            await tick(w)
            expect(renderedNodeIds()).toEqual(['b'])
            //端點為被略過之節點者不畫
            expect(renderedConnIds()).toEqual([])
            const h = hits(spy, MSG_NODES)
            expect(h).toHaveLength(1)
            expect(String(h[0][0]).startsWith('[w-flow-vue]')).toBe(true)
            expect(hits(spy, 'duplicate nodes id')).toHaveLength(0)
            //刪除: 被略過者不存在, 資料不動
            const r = await w.vm.deleteNodes(['a'], { confirm: false })
            expect(r.ok).toBe(false)
            expect(r.reason).toBe('not-found')
            expect(opt.nodes).toHaveLength(3)
            //宿主改動後(仍有重複)不重複告知
            opt.nodes.push(N('d', 50, 300))
            await tick(w)
            expect(hits(spy, MSG_NODES)).toHaveLength(1)
            expect(renderedNodeIds().sort()).toEqual(['b', 'd'])
            w.destroy()
            spy.mockRestore()
        }
    })
    test('節點: 1 與 \'1\' 為重複; 無比對鍵、非物件之項亦略過(同一則告知); parent 指被略過者為懸空', async () => {
        const spy = warnSpy()
        const opt = {
            nodes: [N(1, 0, 0), N('1', 50, 0), N(undefined, 100, 0), N({}, 150, 0), N(NaN, 200, 0), null, N('b', 300, 0), N('k', 10, 10, { parent: 1 })],
            conns: [],
        }
        const w = mountFlow(opt)
        await tick(w)
        expect(renderedNodeIds()).toEqual(['b', 'k'])
        expect(hits(spy, MSG_NODES)).toHaveLength(1)
        expect(hits(spy, 'invalid node.parent: must be the id of another node')).toHaveLength(1)
        expect(w.vm.expandSubflow(1)).toBe(false)
        expect(opt.nodes).toHaveLength(8)
        w.destroy()
    })
    test('連線: 同值重複全部略過並告知一則; 不可被刪除', async () => {
        const spy = warnSpy()
        const opt = { nodes: [N('a', 0, 0), N('b', 300, 0)], conns: [{ id: 'c', from: 'a', to: 'b' }, { id: 'd', from: 'b', to: 'a' }, { id: 'c', from: 'b', to: 'a' }, { from: 'a', to: 'b' }] }
        const w = mountFlow(opt)
        await tick(w)
        expect(renderedConnIds()).toEqual(['d'])
        expect(hits(spy, MSG_CONNS)).toHaveLength(1)
        expect(hits(spy, 'duplicate conns id')).toHaveLength(0)
        //刪節點 a: 連帶只及於有效之連線 d; 被略過之連線留在資料內
        const r = await w.vm.deleteNodes(['a'], { confirm: false })
        expect(r.deleted.connIds).toEqual(['d'])
        expect(opt.conns.map(c => c.id)).toEqual(['c', 'c', undefined])
        w.destroy()
    })
    test('預設路徑: 無被略過之項時渲染之陣列即 opt.nodes / opt.conns 本身', async () => {
        const opt = { nodes: [N('a', 0, 0), N('b', 300, 0)], conns: [{ id: 'c', from: 'a', to: 'b' }] }
        const w = mountFlow(opt)
        await tick(w)
        expect(w.vm.viewNodes).toBe(opt.nodes)
        w.destroy()
    })
})

describe('E9 內建屬性名之 id(§16.1)', () => {
    test('\'constructor\' / \'__proto__\' 之節點照其位置繪製, 連線端點正確', async () => {
        const w = mountFlow({ nodes: [N('constructor', 40, 50), N('__proto__', 300, 60)], conns: [{ id: 'toString', from: 'constructor', to: '__proto__' }] })
        await tick(w)
        const nw = w.findAllComponents(NodeWrapper).wrappers.find(c => c.vm.node.id === 'constructor')
        expect(nw.vm.wrapperStyle.transform).toContain('translate(40px, 50px)')
        expect(renderedConnIds()).toEqual(['toString'])
        const ew = w.findAllComponents({ name: 'EdgeWrapper' }).wrappers[0]
        expect(ew.vm.sourceNode.id).toBe('constructor')
        expect(ew.vm.targetNode.id).toBe('__proto__')
        w.destroy()
    })
    test('內建屬性名之 id 之節點與連線: 掛載與整批更換時無 Vue 之告警或錯誤, 依序繪製(§16.1 不與內建屬性相撞)', async () => {
        const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
        const w = mountFlow({
            nodes: [N('constructor', 0, 0), N('b', 200, 0), N('c', 400, 0)],
            conns: [{ id: 'x', from: 'constructor', to: 'b' }, { id: 'y', from: 'b', to: 'c' }],
        })
        await tick(w)
        //整批換成另一組 id(含內建屬性名), 使清單之比對須查鍵表
        w.vm.opt.nodes = [N('d', 0, 100), N('toString', 200, 100), N('__proto__', 400, 100), N('e', 600, 100)]
        w.vm.opt.conns = [{ id: 'p', from: 'd', to: 'toString' }, { id: 'hasOwnProperty', from: 'toString', to: '__proto__' }, { id: 'valueOf', from: '__proto__', to: 'e' }]
        await tick(w)
        expect(errSpy).not.toHaveBeenCalled()
        expect(renderedNodeIds()).toEqual(['d', 'toString', '__proto__', 'e'])
        expect(renderedConnIds()).toEqual(['p', 'hasOwnProperty', 'valueOf'])
        w.destroy()
    })
})

describe('S1 elementsSelectable=false 之事件(§7)', () => {
    const base = (extra) => ({
        nodes: [N('P', 0, 0), N('Q', 300, 20), N('R', 320, 160)],
        conns: [{ id: 'cPQ', from: 'P', to: 'Q' }, { id: 'cPR', from: 'P', to: 'R' }],
        ...(extra || {}),
    })
    const clickNode = async (w, id) => {
        const el = document.querySelector(`.vue-flow__node[data-id="${id}"]`)
        el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 5, clientY: 5, button: 0, buttons: 1 }))
        el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 5, clientY: 5, buttons: 0 }))
        await tick(w)
    }
    const clickConn = async (w, sel) => {
        const el = document.querySelector(sel).querySelector('.vue-flow__edge-interaction')
        fire(el, 'mousedown', { buttons: 1, clientX: 5, clientY: 5 })
        fire(el, 'mouseup', { clientX: 5, clientY: 5 })
        fire(el, 'click', { clientX: 5, clientY: 5 })
        await tick(w)
    }
    test('點節點: node-click 照發, 不改選取、不發 selection-change', async () => {
        const w = mountFlow(base({ elementsSelectable: false }))
        await tick(w)
        await clickNode(w, 'Q')
        const ev = w.emitted('node-click')
        expect(ev).toHaveLength(1)
        expect(ev[0][0].node.id).toBe('Q')
        expect(ev[0][0].event).toBeInstanceOf(MouseEvent)
        expect(w.vm.selectedNodes).toEqual([])
        expect(w.emitted('selection-change')).toBeFalsy()
        w.destroy()
    })
    test('點連線: conn-click 照發, 不改選取', async () => {
        const w = mountFlow(base({ elementsSelectable: false }))
        await tick(w)
        await clickConn(w, '.vue-flow__edge[data-id="cPQ"]')
        const ev = w.emitted('conn-click')
        expect(ev).toHaveLength(1)
        expect(ev[0][0].conn.id).toBe('cPQ')
        expect(ev[0][0].proxy).toBe(undefined)
        expect(w.vm.selectedConns).toEqual([])
        expect(w.emitted('selection-change')).toBeFalsy()
        w.destroy()
    })
    test('代理連線: conn-click 照發(帶 proxy 與 connIds), 不改選取', async () => {
        const w = mountFlow(base({ elementsSelectable: false, groups: [{ id: 'G', name: 'G', nodeIds: ['Q', 'R'] }] }))
        await tick(w)
        w.vm.collapseGroup('G')
        await tick(w)
        await clickConn(w, '.vue-flow__edge[data-conn-proxy="true"]')
        const ev = w.emitted('conn-click')
        expect(ev).toHaveLength(1)
        expect(ev[0][0].proxy).toBe(true)
        expect(ev[0][0].connIds).toEqual(['cPQ', 'cPR'])
        expect(w.vm.selectedConns).toEqual([])
        w.destroy()
    })
    test('activate(齒輪 / 縮放把手)不改選取; 齒輪之 node-settings-click 照發', async () => {
        const w = mountFlow(base({ elementsSelectable: false }))
        await tick(w)
        const nw = w.findAllComponents(NodeWrapper).wrappers.find(c => c.vm.node.id === 'Q')
        nw.vm.$emit('node-activate', { node: nw.vm.node })
        nw.vm.$emit('node-settings-click', { node: nw.vm.node })
        await tick(w)
        expect(w.vm.selectedNodes).toEqual([])
        expect(w.emitted('selection-change')).toBeFalsy()
        expect(w.emitted('node-settings-click')).toHaveLength(1)
        w.destroy()
    })
    test('對照: 旗標為 true 時先 selection-change 後 node-click(次序不變)', async () => {
        const w = mountFlow(base())
        const order = []
        w.vm.$on('selection-change', () => order.push('selection-change'))
        w.vm.$on('node-click', () => order.push('node-click'))
        await tick(w)
        await clickNode(w, 'Q')
        expect(order).toEqual(['selection-change', 'node-click'])
        expect(w.vm.selectedNodes).toEqual(['Q'])
        w.destroy()
    })
})

describe('R1 外部複審之補案(§16、§7)', () => {
    const handle = (id, side) => [...document.querySelectorAll('.vue-flow__node')].find(el => el.getAttribute('data-id') === id).querySelector('.vue-flow__handle--' + side)
    //拖曳建線: 自 from 節點之下把手按下, 放開於 to 節點之上把手
    const dragConnect = async (w, from, to, beforeUp) => {
        fire(handle(from, 'bottom'), 'mousedown', { buttons: 1 })
        if (beforeUp) await beforeUp()
        const target = handle(to, 'top')
        document.elementFromPoint = () => target
        document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 320, clientY: 20 }))
        await tick(w)
        const ends = w.emitted('connect-end') || []
        return ends.length ? ends[ends.length - 1][1] : null
    }
    test('§16.2 宿主之資料不動: 刪除後 update:nodes / update:conns 與 getFlowData() 含被略過之項', async () => {
        warnSpy()
        const opt = {
            nodes: [N(1, 0, 0), N('1', 50, 0), N('A', 300, 0), N('B', 600, 0)],
            conns: [{ id: 'k', from: 'A', to: 'B' }, { id: 'k', from: 'B', to: 'A' }, { id: 'm', from: 'A', to: 'B' }],
        }
        const w = mountFlow(opt)
        await tick(w)
        const r = await w.vm.deleteNodes(['A'], { confirm: false })
        expect(r.ok).toBe(true)
        //宿主陣列: 被略過之 1、'1' 與兩條 'k' 仍在
        expect(opt.nodes.map(n => n.id)).toEqual([1, '1', 'B'])
        expect(opt.conns.map(c => c.id)).toEqual(['k', 'k'])
        //交出之陣列與宿主陣列同內容(含被略過者)
        expect(w.emitted('update:nodes')[0][0].map(n => n.id)).toEqual([1, '1', 'B'])
        expect(w.emitted('update:conns')[0][0].map(c => c.id)).toEqual(['k', 'k'])
        const fd = w.vm.getFlowData()
        expect(fd.nodes.map(n => n.id)).toEqual([1, '1', 'B'])
        expect(fd.conns.map(c => c.id)).toEqual(['k', 'k'])
        w.destroy()
    })
    test('§16.1 addConn: 與被略過之連線同 id、或為陣列者不加入; 拖曳建線之預設 id 與被略過者相同時另取 id 並繪製', async () => {
        warnSpy()
        const opt = {
            nodes: [N('A', 0, 0), N('B', 300, 0)],
            conns: [{ id: 'eA-B', from: 'B', to: 'A' }, { id: 'eA-B', from: 'B', to: 'A' }],
        }
        const w = mountFlow(opt)
        await tick(w)
        w.vm.addConn({ id: 'eA-B', from: 'A', to: 'B' })
        const arr = ['x']
        arr.id = 'z'
        arr.from = 'A'
        arr.to = 'B'
        w.vm.addConn(arr)
        expect(opt.conns).toHaveLength(2)
        const end = await dragConnect(w, 'A', 'B')
        expect(end.valid).toBe(true)
        expect(opt.conns).toHaveLength(3)
        const added = opt.conns[2]
        expect(added.id).not.toBe('eA-B')
        expect(added.from).toBe('A')
        expect(added.to).toBe('B')
        //新邊為有效之連線: 繪製
        expect(renderedConnIds()).toEqual([added.id])
        w.destroy()
    })
    test('§16.2 \'\' 為有效之 id: 可作為拖曳建線之落點', async () => {
        const opt = { nodes: [N('b', 0, 0), N('', 300, 0)], conns: [] }
        const w = mountFlow(opt)
        await tick(w)
        const end = await dragConnect(w, 'b', '')
        expect(end.reason).toBe(null)
        expect(opt.conns).toHaveLength(1)
        expect(opt.conns[0].from).toBe('b')
        expect(opt.conns[0].to).toBe('')
        w.destroy()
    })
    test('§16.1 確認期間節點消失: notFound 照呼叫端所給之值並含原先找不到者', async () => {
        const opt = { nodes: [N(1, 0, 0), N('b', 300, 0)], conns: [] }
        opt.funConfirmDeleting = async () => {
            opt.nodes.splice(0, 1)
            return true
        }
        const w = mountFlow(opt)
        await tick(w)
        const r = await w.vm.deleteNodes(['1', 'missing'])
        expect(r.ok).toBe(false)
        expect(r.reason).toBe('not-found')
        expect([...r.notFound.nodeIds].sort()).toEqual(['1', 'missing'])
        w.destroy()
    })
    test('§16.1 確認期間連線之 id 寫法改變: deleted 與 cascades 皆為提交當下之原值', async () => {
        const opt = { nodes: [N(1, 0, 0), N(2, 300, 0)], conns: [{ id: 7, from: 1, to: 2 }] }
        opt.funConfirmDeleting = async () => {
            opt.conns.splice(0, 1, { id: '7', from: 1, to: 2 })
            return true
        }
        const w = mountFlow(opt)
        await tick(w)
        const r = await w.vm.deleteNodes([1])
        expect(r.ok).toBe(true)
        expect(r.deleted.connIds).toEqual(['7'])
        expect(r.cascades).toEqual([{ nodeId: 1, connIds: ['7'] }])
        w.destroy()
    })
    test('§15.5、§16.2 收合框之合成 id 避讓被略過之宿主節點: 指向該 id 之連線不畫', async () => {
        const spy = warnSpy()
        const boxLike = '\u{1}g:string:G'
        const opt = {
            nodes: [N(boxLike, 0, 200), N(boxLike, 50, 200), N('a', 0, 0), N('b', 300, 0)],
            conns: [{ id: 'c', from: 'a', to: boxLike }],
            groups: [{ id: 'G', name: 'G', nodeIds: ['b'] }],
        }
        const w = mountFlow(opt)
        await tick(w)
        expect(hits(spy, MSG_NODES)).toHaveLength(1)
        expect(renderedConnIds()).toEqual([])
        w.vm.collapseGroup('G')
        await tick(w)
        //收合框已繪製(對照: 確實走到合成 id 之路徑)
        expect(w.vm.groupLayout.boxes).toHaveLength(1)
        expect(w.vm.groupLayout.boxes[0].boxId).not.toBe(boxLike)
        expect(renderedConnIds()).toEqual([])
        w.destroy()
    })
    test('§7 框選中途關閉 elementsSelectable: 放開時不改選取; 對照: 未關閉時選入', async () => {
        for (const turnOff of [false, true]) {
            const opt = { nodes: [N('P', 0, 0), N('Q', 300, 20)], conns: [], elementsSelectable: true }
            const w = mountFlow(opt)
            await tick(w)
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }))
            fire(w.find('.vue-flow').element, 'mousedown', { clientX: 0, clientY: 0, buttons: 1 })
            document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 120, clientY: 80, buttons: 1 }))
            expect(w.vm.isSelecting).toBe(true)
            if (turnOff) {
                w.vm.opt.elementsSelectable = false
                await tick(w)
            }
            document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 120, clientY: 80, buttons: 0 }))
            document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }))
            await tick(w)
            expect(w.vm.isSelecting).toBe(false)
            if (turnOff) {
                expect(w.vm.selectedNodes).toEqual([])
                expect(w.emitted('selection-change')).toBeFalsy()
            }
            else {
                expect(w.vm.selectedNodes).toEqual(['P'])
                expect(w.emitted('selection-change')).toHaveLength(1)
            }
            w.destroy()
        }
    })
    test('§16.1 建線期間宿主把起點節點之 id 由 1 改寫為 \'1\': validator、connect 與新邊之 from 為當下之原值', async () => {
        const seen = []
        const opt = { nodes: [N(1, 0, 0), N(2, 300, 0)], conns: [] }
        opt.funValidConnCreating = (c) => {
            seen.push(c.from)
            return true
        }
        const w = mountFlow(opt)
        await tick(w)
        const end = await dragConnect(w, '1', '2', async () => {
            opt.nodes.splice(0, 1, N('1', 0, 0))
            await tick(w)
        })
        expect(end.valid).toBe(true)
        expect(seen[seen.length - 1]).toBe('1')
        expect(w.emitted('connect')[0][0].from).toBe('1')
        expect(opt.conns[0].from).toBe('1')
        w.destroy()
    })
    test('§16.1 含引號與反斜線之 id: 拖曳後寫回位置', async () => {
        const id = 'a"b\\c'
        const opt = { nodes: [N(id, 0, 0), N('z', 300, 0)], conns: [] }
        const w = mountFlow(opt)
        await tick(w)
        const el = [...document.querySelectorAll('.vue-flow__node')].find(e => e.getAttribute('data-id') === id)
        el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 10, clientY: 10, button: 0, buttons: 1 }))
        document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 60, clientY: 40, buttons: 1 }))
        el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 60, clientY: 40, buttons: 0 }))
        await tick(w)
        expect(opt.nodes[0].position).toEqual({ x: 50, y: 30 })
        w.destroy()
    })
    test('§16.1 純函式: 層級以比對鍵比較; 無比對鍵之端點非自連; 量測表之一般 Map 與一般物件', () => {
        const nodes = [N('p', 0, 0), N('q', 300, 0)]
        //兩端之層為 1 與 '1': 同層
        const lv = { p: 1, q: '1' }
        expect(assessGraphConnection({ from: 'p', to: 'q' }, nodes, [], null, (id) => lv[id]).valid).toBe(true)
        //對照: 不同層
        expect(assessGraphConnection({ from: 'p', to: 'q' }, nodes, [], null, (id) => (id === 'p' ? 1 : 2)).reason).toBe('different-level')
        //兩端皆無比對鍵: 不是自連, 為缺端點
        expect(pairEndpoints({ nodeId: null, position: 'top' }, { nodeId: null, position: 'bottom' }).reason).toBe(undefined)
        expect(assessConnection({ nodeId: null, position: 'bottom' }, { nodeId: null, position: 'top' }, { nodes, conns: [] }).reason).toBe('no-endpoint')
        //一般 Map 之鍵 1 以 '1' 查得; 一般物件不取原型之內建屬性
        expect(internalsOf(new Map([[1, { width: 5, height: 6 }]]), '1')).toEqual({ width: 5, height: 6 })
        expect(internalsOf({}, 'constructor')).toBe(undefined)
        expect(internalsOf({ 1: { width: 7 } }, 1)).toEqual({ width: 7 })
    })
    test('§7 elementsSelectable=false: 連線之 activate 不改選取(非複選模式)', async () => {
        const w = mountFlow({ nodes: [N('P', 0, 0), N('Q', 300, 20)], conns: [{ id: 'cPQ', from: 'P', to: 'Q' }], elementsSelectable: false })
        await tick(w)
        const conn = w.vm.conns[0]
        expect(w.vm.isMultiSelectActive).toBe(false)
        w.vm.onConnActivate({ conn })
        await tick(w)
        expect(w.vm.selectedConns).toEqual([])
        expect(w.emitted('selection-change')).toBeFalsy()
        //對照: 旗標為 true 時選入
        const w2 = mountFlow({ nodes: [N('P', 0, 0), N('Q', 300, 20)], conns: [{ id: 'cPQ', from: 'P', to: 'Q' }] })
        await tick(w2)
        w2.vm.onConnActivate({ conn: w2.vm.conns[0] })
        expect(w2.vm.selectedConns).toEqual(['cPQ'])
        w.destroy()
        w2.destroy()
    })
})
