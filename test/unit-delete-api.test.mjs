/**
 * 公開刪除 API 與統一刪除事件之驗收(WFlowVue.vue 檔頭「Deleting」節)。
 *
 * 規格:
 * A1 deleteElements/deleteNodes/deleteConns 公開; 刪節點自動連帶相鄰邊; 回傳 { ok:true, ...payload }。
 * A2 四路徑(節點表單/連線表單/刪除鍵/API)皆發 elements-deleted, payload 形狀一致, from 正確。
 * A3 事件順序: 所有入口同一序列——(僅實際變動之集合)update:nodes → update:conns → elements-deleted 最後。
 * A4 API: 僅對實際變動之集合發 update:*。
 * A5 回傳 reason: empty / not-found / busy / cancelled / confirm-error / destroyed / stale(契約 §4.4: 'excluded' 已移除)。
 * A6 deletable 已移除(契約 §4.4, 2026-12-09 業主裁示, 破壞性變更): 資料仍帶 deletable:false 者, API、刪除鍵、
 *    節點/連線表單皆照常刪除(經確認閘門); 表單刪除鈕不因 deletable 停用; 回傳與事件無 excluded 欄位。
 *    (原載「API 與刪除鍵歸 excluded; 表單刪除鈕 disabled 且入口回 false」→ 不成立)
 * A2 之 payload 形狀: { from, requested, deleted, cascades, descendants, notFound }(§4.4: descendants 為連帶之子孫, 無子流程時為空陣列)。
 * A7 locked 不擋 API。
 * A8 opt.confirm=false 靜默刪除(不呼叫 funConfirmDeleting); opt.from 自訂字串透傳至閘門與事件。
 * A9 (已移除: 節點無 type)。
 * A10 快照深複製: 宿主改動 payload 不影響畫布; deleted.nodes/conns 為被刪當下內容。
 * A11 輔助狀態回收: nodeInternals / dragPositions 之被刪 key 移除; 選取清單移除被刪 id。
 * A12 await 期間新增相鄰邊 → stale, 不刪、不發事件。
 * A13 重複 id 於載入時 console.warn(同組只一次)。
 */
/* eslint-env jest */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import NodeSettingsForm from '../src/components/ui/NodeSettingsForm.vue'
import ConnSettingsForm from '../src/components/ui/ConnSettingsForm.vue'
import getOptReader from 'wsemi/src/getOptReader.mjs'

const mkOpt = (extra = {}) => ({
    nodes: [
        { id: '1', name: 'N1', position: { x: 0, y: 0 }, width: 100, height: 40 },
        { id: '2', name: 'N2', position: { x: 300, y: 0 }, width: 100, height: 40 },
        { id: '3', name: 'N3', position: { x: 0, y: 200 }, width: 100, height: 40 },
    ],
    conns: [
        { id: 'e1-2', from: '1', to: '2' },
        { id: 'e2-3', from: '2', to: '3' },
    ],
    deleteKeyEnabled: true,
    ...extra,
})
const mountFlow = (opt) => mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
const deferred = () => {
    let resolve
    const promise = new Promise((_resolve) => {
        resolve = _resolve
    })
    return { promise, resolve }
}
//§4.4: elements-deleted 之欄位(excluded 已移除; descendants 新增)
const PAYLOAD_KEYS = ['from', 'requested', 'deleted', 'cascades', 'descendants', 'notFound'].sort()
const shapeOf = (p) => Object.keys(p).sort()
//事件序列(只取與刪除相關者)
const seq = (w) => {
    const names = ['update:nodes', 'update:conns', 'elements-deleted', 'node-settings-update']
    const out = []
    for (const n of names) {
        const ev = w.emitted(n)
        if (ev) ev.forEach((args, i) => out.push({ n, order: w.vm.__seqIndex[n][i] }))
    }
    return out.sort((a, b) => a.order - b.order).map(x => x.n)
}
//以 $emit 攔截記錄全域順序(test-utils 之 emitted 不含跨事件順序)
const trackOrder = (w) => {
    const orig = w.vm.$emit.bind(w.vm)
    w.vm.__seqIndex = {}
    let k = 0
    w.vm.$emit = (name, ...args) => {
        if (!w.vm.__seqIndex[name]) w.vm.__seqIndex[name] = []
        w.vm.__seqIndex[name].push(k++)
        return orig(name, ...args)
    }
}

describe('A1 公開 API 基本行為', () => {
    test('deleteNodes 連帶相鄰邊; 回傳 ok 與 payload', async () => {
        const w = mountFlow(mkOpt())
        const r = await w.vm.deleteNodes(['2'])
        expect(r.ok).toBe(true)
        expect(r.from).toBe('api')
        expect(r.deleted.nodeIds).toEqual(['2'])
        expect(r.deleted.connIds.sort()).toEqual(['e1-2', 'e2-3'])
        expect(r.cascades).toEqual([{ nodeId: '2', connIds: ['e1-2', 'e2-3'] }])
        expect(w.vm.nodes.map(n => n.id)).toEqual(['1', '3'])
        expect(w.vm.conns).toHaveLength(0)
        w.destroy()
    })
    test('deleteConns 只刪指定連線; deleteElements 混合', async () => {
        const w = mountFlow(mkOpt())
        const r1 = await w.vm.deleteConns(['e1-2'])
        expect(r1.ok).toBe(true)
        expect(w.vm.conns.map(c => c.id)).toEqual(['e2-3'])
        const r2 = await w.vm.deleteElements({ nodeIds: ['1'], connIds: ['e2-3'] })
        expect(r2.deleted.nodeIds).toEqual(['1'])
        expect(r2.deleted.connIds).toEqual(['e2-3'])
        expect(r2.cascades).toEqual([])
        w.destroy()
    })
})

describe('A2/A3 四路徑皆發 elements-deleted, 形狀一致, 同一序列且 elements-deleted 最後', () => {
    test('節點表單', async () => {
        const w = mountFlow(mkOpt())
        trackOrder(w)
        await w.vm.onNodeSettingsDelete({ node: { id: '2' } })
        expect(seq(w)).toEqual(['update:nodes', 'update:conns', 'elements-deleted'])
        //對宿主之完成事件只有 elements-deleted: 其他名稱一律不得發出
        for (const n of ['delete', 'node-settings-delete', 'conn-settings-delete', 'node-delete-request', 'conn-delete-request']) {
            expect(w.emitted(n)).toBeFalsy()
        }
        const p = w.emitted('elements-deleted')[0][0]
        expect(shapeOf(p)).toEqual(PAYLOAD_KEYS)
        expect(p.from).toBe('node-settings')
        expect(p.deleted.connIds.sort()).toEqual(['e1-2', 'e2-3'])
        //§4.4: 無任何 node.parent 時 descendants 為空陣列
        expect(p.descendants).toEqual([])
        w.destroy()
    })
    test('連線表單', async () => {
        const w = mountFlow(mkOpt())
        trackOrder(w)
        await w.vm.onConnSettingsDelete({ conn: { id: 'e1-2' } })
        expect(seq(w)).toEqual(['update:conns', 'elements-deleted'])
        const p = w.emitted('elements-deleted')[0][0]
        expect(shapeOf(p)).toEqual(PAYLOAD_KEYS)
        expect(p.from).toBe('conn-settings')
        expect(p.deleted).toMatchObject({ nodeIds: [], connIds: ['e1-2'] })
        w.destroy()
    })
    test('刪除鍵', async () => {
        const w = mountFlow(mkOpt())
        trackOrder(w)
        w.vm.setSelectedNodes(['1'])
        await w.vm.deleteSelectedElements()
        expect(seq(w)).toEqual(['update:nodes', 'update:conns', 'elements-deleted'])
        const p = w.emitted('elements-deleted')[0][0]
        expect(shapeOf(p)).toEqual(PAYLOAD_KEYS)
        expect(p.from).toBe('delete-key')
        expect(p.deleted.connIds).toEqual(['e1-2'])
        expect(w.vm.selectedNodes).toEqual([])
        w.destroy()
    })
    test('API(A4: 僅實際變動之集合發 update:*)', async () => {
        const w = mountFlow(mkOpt())
        trackOrder(w)
        await w.vm.deleteConns(['e1-2'])
        expect(seq(w)).toEqual(['update:conns', 'elements-deleted'])
        expect(w.emitted('update:nodes')).toBeFalsy()
        const p = w.emitted('elements-deleted')[0][0]
        expect(shapeOf(p)).toEqual(PAYLOAD_KEYS)
        expect(p.from).toBe('api')
        w.destroy()
    })
    test('API 刪節點: update:nodes → update:conns → elements-deleted', async () => {
        const w = mountFlow(mkOpt())
        trackOrder(w)
        await w.vm.deleteNodes(['1'])
        expect(seq(w)).toEqual(['update:nodes', 'update:conns', 'elements-deleted'])
        w.destroy()
    })
})

describe('A5 回傳 reason', () => {
    test('empty / not-found(不再有 excluded)', async () => {
        const opt = mkOpt()
        opt.nodes[0].deletable = false
        const w = mountFlow(opt)
        expect(await w.vm.deleteElements({})).toEqual({ ok: false, reason: 'empty' })
        expect(await w.vm.deleteElements()).toEqual({ ok: false, reason: 'empty' })
        const nf = await w.vm.deleteNodes(['x', 'y'])
        expect(nf.ok).toBe(false)
        expect(nf.reason).toBe('not-found')
        expect(nf.notFound.nodeIds).toEqual(['x', 'y'])
        //§4.4: not-found 之回傳不含 excluded 欄位
        expect(Object.prototype.hasOwnProperty.call(nf, 'excluded')).toBe(false)
        //§4.4: deletable 不再有作用——帶 deletable:false 之節點照刪, 不存在者歸 notFound
        const ex = await w.vm.deleteElements({ nodeIds: ['1', 'zzz'] })
        expect(ex.ok).toBe(true)
        expect(ex.deleted.nodeIds).toEqual(['1'])
        expect(ex.notFound.nodeIds).toEqual(['zzz'])
        expect(Object.prototype.hasOwnProperty.call(ex, 'excluded')).toBe(false)
        expect(w.vm.nodes.map(n => n.id)).toEqual(['2', '3'])
        w.destroy()
    })
    test('opt.from 給了而無效且 opt.debug 為 true: 經 opt.funLog 警告一次, 寫明改用之預設 \'api\'', async () => {
        getOptReader.resetWarned()
        const msgs = []
        const w = mountFlow(mkOpt())
        await w.vm.deleteElements({ nodeIds: ['3'] }, { from: 5, debug: true, funLog: (m) => msgs.push(m) })
        //契約: opt.from 須為非空字串, 預設 'api'(檔頭 Deleting 節); 警告之預設值描述須為 'api'
        expect(msgs).toEqual(['[w-flow-vue deleteElements] invalid opt.from: must be a non-empty string, using default \'api\''])
        expect(w.emitted('elements-deleted')[0][0].from).toBe('api')
        w.destroy()
    })
    test('部分存在: ok:true 且同時帶 notFound', async () => {
        const w = mountFlow(mkOpt())
        const r = await w.vm.deleteNodes(['3', 'nope'])
        expect(r.ok).toBe(true)
        expect(r.notFound.nodeIds).toEqual(['nope'])
        expect(r.requested.nodeIds).toEqual(['3', 'nope'])
        w.destroy()
    })
    test('cancelled / confirm-error / busy', async () => {
        const w = mountFlow(mkOpt({ funConfirmDeleting: async () => false }))
        expect(await w.vm.deleteNodes(['1'])).toEqual({ ok: false, reason: 'cancelled' })
        expect(w.vm.nodes).toHaveLength(3)
        w.destroy()

        const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
        const w2 = mountFlow(mkOpt({
            funConfirmDeleting: async () => {
                throw new Error('boom')
            }
        }))
        expect(await w2.vm.deleteNodes(['1'])).toEqual({ ok: false, reason: 'confirm-error' })
        spy.mockRestore()
        w2.destroy()

        const d = deferred()
        const w3 = mountFlow(mkOpt({ funConfirmDeleting: () => d.promise }))
        const p1 = w3.vm.deleteNodes(['1'])
        expect(await w3.vm.deleteNodes(['2'])).toEqual({ ok: false, reason: 'busy' })
        d.resolve(true)
        expect((await p1).ok).toBe(true)
        w3.destroy()
    })
    test('destroyed', async () => {
        const d = deferred()
        const w = mountFlow(mkOpt({ funConfirmDeleting: () => d.promise }))
        const p = w.vm.deleteNodes(['1'])
        w.destroy()
        d.resolve(true)
        expect(await p).toEqual({ ok: false, reason: 'destroyed' })
    })
    test('await 期間目標全數消失 → not-found, 不發事件', async () => {
        const d = deferred()
        const w = mountFlow(mkOpt({ funConfirmDeleting: () => d.promise }))
        const p = w.vm.deleteConns(['e1-2'])
        w.vm.conns.splice(w.vm.conns.findIndex(c => c.id === 'e1-2'), 1)
        d.resolve(true)
        const r = await p
        expect(r.reason).toBe('not-found')
        expect(w.emitted('elements-deleted')).toBeFalsy()
        w.destroy()
    })
})

describe('A6 deletable 已移除(資料仍帶 deletable:false 者照常可刪)', () => {
    test('表單入口與 API 照常刪除, 經確認閘門; 回傳無 excluded', async () => {
        let calls = 0
        const opt = mkOpt({
            funConfirmDeleting: async () => {
                calls++; return true
            }
        })
        opt.nodes[0].deletable = false
        opt.conns[1].deletable = false
        const w = mountFlow(opt)
        //§4.4: 可否刪除只由確認閘門決定
        expect(await w.vm.onConnSettingsDelete({ conn: { id: 'e2-3' } })).toBe(true)
        expect(calls).toBe(1)
        expect(w.vm.conns.map(c => c.id)).toEqual(['e1-2'])
        expect(await w.vm.onNodeSettingsDelete({ node: { id: '1' } })).toBe(true)
        expect(calls).toBe(2)
        expect(w.vm.nodes.map(n => n.id)).toEqual(['2', '3'])
        //節點 1 之相鄰邊 e1-2 連帶
        expect(w.vm.conns).toHaveLength(0)
        const evs = w.emitted('elements-deleted').map(a => a[0])
        expect(evs).toHaveLength(2)
        for (const p of evs) expect(Object.prototype.hasOwnProperty.call(p, 'excluded')).toBe(false)
        w.destroy()
    })
    test('刪除鍵刪除帶 deletable:false 之選取', async () => {
        const opt = mkOpt()
        opt.nodes[2].deletable = false
        const w = mountFlow(opt)
        w.vm.setSelectedNodes(['3'])
        await w.vm.deleteSelectedElements()
        //§4.4: deletable 不讀取
        expect(w.vm.nodes.map(n => n.id)).toEqual(['1', '2'])
        expect(w.emitted('elements-deleted')[0][0].deleted.nodeIds).toEqual(['3'])
        w.destroy()
    })
    test('表單刪除鈕不因 deletable:false 停用(§4.4: 表單刪除鈕之停用已移除)', () => {
        const provide = { getDeleteConfirming: () => false }
        const nf = mount(NodeSettingsForm, { propsData: { node: { id: '1', deletable: false }, defNode: {} }, provide })
        const cf = mount(ConnSettingsForm, { propsData: { conn: { id: 'e', from: '1', to: '2', deletable: false }, defConn: {} }, provide })
        expect(nf.find('.vue-flow__delete-btn').attributes('disabled')).toBeUndefined()
        expect(cf.find('.vue-flow__delete-btn').attributes('disabled')).toBeUndefined()
        nf.destroy()
        cf.destroy()
        //確認中(閘門等待)時仍停用, 防重入(既有行為)
        const busy = { getDeleteConfirming: () => true }
        const nf2 = mount(NodeSettingsForm, { propsData: { node: { id: '1' }, defNode: {} }, provide: busy })
        expect(nf2.find('.vue-flow__delete-btn').attributes('disabled')).toBe('disabled')
        nf2.destroy()
    })
})

describe('A7/A8 locked 不擋 API; confirm:false 靜默; from 自訂', () => {
    test('locked 下 API 仍可刪', async () => {
        const w = mountFlow(mkOpt({ locked: true }))
        expect(w.vm.locked).toBe(true)
        expect((await w.vm.deleteNodes(['1'])).ok).toBe(true)
        w.destroy()
    })
    test('confirm:false 不呼叫閘門; from 透傳', async () => {
        const seen = []
        const w = mountFlow(mkOpt({
            funConfirmDeleting: async (p) => {
                seen.push(p); return true
            }
        }))
        const r = await w.vm.deleteNodes(['1'], { confirm: false, from: 'my-batch' })
        expect(seen).toHaveLength(0)
        expect(r.from).toBe('my-batch')
        expect(w.emitted('elements-deleted')[0][0].from).toBe('my-batch')
        const r2 = await w.vm.deleteNodes(['2'], { from: 'undo-stack' })
        expect(seen[0].from).toBe('undo-stack')
        expect(seen[0].nodes.map(n => n.id)).toEqual(['2'])
        expect(seen[0].conns.map(c => c.id)).toEqual(['e2-3'])
        expect(r2.ok).toBe(true)
        w.destroy()
    })
})

describe('A10 快照深複製', () => {
    test('宿主改動 payload 不影響畫布; 快照為被刪當下內容', async () => {
        const w = mountFlow(mkOpt())
        const r = await w.vm.deleteNodes(['1'])
        expect(r.deleted.nodes[0]).toEqual({ id: '1', name: 'N1', position: { x: 0, y: 0 }, width: 100, height: 40 })
        r.deleted.nodes[0].name = 'HACK'
        r.deleted.conns[0].from = 'HACK'
        //剩餘資料不受影響, 且事件與回傳為同一份快照(同一 payload)
        expect(w.vm.nodes.find(n => n.name === 'HACK')).toBeUndefined()
        expect(w.vm.conns.map(c => c.id)).toEqual(['e2-3'])
        w.destroy()
    })
})

describe('A11 輔助狀態回收', () => {
    test('nodeInternals / dragPositions / 選取清單移除被刪 id', async () => {
        const w = mountFlow(mkOpt())
        w.vm.updateNodeInternals('2', { width: 10, height: 10 })
        //nodeInternals 為 Map(裁示 8)
        expect(w.vm.nodeInternals.has('2')).toBe(true)
        expect('2' in w.vm.dragPositions).toBe(true)
        w.vm.setSelectedNodes(['1', '2'])
        w.vm.setSelectedConns(['e2-3'])
        await w.vm.deleteNodes(['2'])
        expect(w.vm.nodeInternals.has('2')).toBe(false)
        expect('2' in w.vm.dragPositions).toBe(false)
        //API 之選取政策為僅移除被刪 id(非清空)
        expect(w.vm.selectedNodes).toEqual(['1'])
        expect(w.vm.selectedConns).toEqual([])
        w.destroy()
    })
})

describe('A12 await 期間新增相鄰邊 → stale', () => {
    test('不刪、不發事件、回 stale', async () => {
        const d = deferred()
        const w = mountFlow(mkOpt({ funConfirmDeleting: () => d.promise }))
        const p = w.vm.deleteNodes(['1'])
        //等待期間宿主新增一條連到節點1之邊(未在確認 payload 內)
        w.vm.conns.push({ id: 'e3-1', from: '3', to: '1' })
        d.resolve(true)
        const r = await p
        expect(r).toEqual({ ok: false, reason: 'stale' })
        expect(w.vm.nodes).toHaveLength(3)
        expect(w.vm.conns).toHaveLength(3)
        expect(w.emitted('elements-deleted')).toBeFalsy()
        expect(w.emitted('update:nodes')).toBeFalsy()
        w.destroy()
    })
    test('await 期間部分目標消失: 只刪剩餘, notFound 併入', async () => {
        const d = deferred()
        const w = mountFlow(mkOpt({ funConfirmDeleting: () => d.promise }))
        const p = w.vm.deleteNodes(['1', '3'])
        w.vm.nodes.splice(w.vm.nodes.findIndex(n => n.id === '3'), 1)
        d.resolve(true)
        const r = await p
        expect(r.ok).toBe(true)
        expect(r.deleted.nodeIds).toEqual(['1'])
        expect(r.notFound.nodeIds).toEqual(['3'])
        w.destroy()
    })
})

describe('A13 重複 id 之告知(§16.2; 原告知 duplicate nodes id detected: <ids> 已移除, 2026-12-10 改)', () => {
    test('載入時 console.warn 一則(不含 id), 重複者全部略過不繪製, 宿主資料不動; 同實例不再告知; 刪除時視為不存在', async () => {
        const spy = jest.spyOn(console, 'warn').mockImplementation(() => {})
        const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
        //告知原文: 逐字抄自契約 §16.2
        const MSG = 'invalid opt.nodes: node ids must be unique strings or numbers, ignoring those nodes'
        const hits = () => spy.mock.calls.filter(c => String(c[0]).includes(MSG))
        const opt = mkOpt()
        opt.nodes.push({ id: '1', name: 'dup', position: { x: 0, y: 0 } })
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        expect(hits()).toHaveLength(1)
        expect(String(hits()[0][0])).not.toMatch(/dup|N1/)
        expect(spy.mock.calls.filter(c => String(c[0]).includes('duplicate nodes id'))).toHaveLength(0)
        //兩者皆不繪製(不取第一個); 連到 '1' 之連線同端點不存在而不畫; 宿主之資料不動
        expect(w.findAll('.vue-flow__node[data-id="1"]').length).toBe(0)
        expect(w.findAll('.vue-flow__edge[data-id="e1-2"]').length).toBe(0)
        expect(opt.nodes.filter(n => n.id === '1').length).toBe(2)
        //重複之 key 不送 Vue: 無 Duplicate keys 之告警
        expect(errSpy.mock.calls.filter(c => String(c[0]).includes('Duplicate keys'))).toHaveLength(0)
        //刪除: 被略過之節點列入 notFound, 宿主之兩筆皆不移除
        const r = await w.vm.deleteNodes(['1'], { confirm: false })
        expect(r.reason).toBe('not-found')
        expect(r.notFound.nodeIds).toEqual(['1'])
        expect(opt.nodes.filter(n => n.id === '1').length).toBe(2)
        //再變更而仍有重複: 同實例不再告知
        opt.nodes.push({ id: '2', name: 'dup2', position: { x: 5, y: 5 } })
        await w.vm.$nextTick()
        expect(hits()).toHaveLength(1)
        spy.mockRestore()
        errSpy.mockRestore()
        w.destroy()
    })
})
