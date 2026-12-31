/**
 * 放開時與開始時相同之手勢不改資料、不發更新事件(spec/流程_互動契約.md §5; 規則帳本 R2.5)。
 *
 * 規格:
 * N1 轉折點: 按下未移動、移動後回到按下處者, conn.points 之內容與寫法({x,y} 物件、字串數字)維持原樣, 不發 conn-settings-update; 手勢照常結束。
 * N2 節點拖曳: 放開時回到起點者, position 不改寫、不發 update:nodes; node-drag-stop 照發(與 node-drag-start 成對)。多選時逐一判定。
 * N3 四角縮放: 放開時寬高與位置皆同開始時者, 不寫 width / height、不發 update:nodes(寬高含小數者不因取整而算作有改動)。
 * N4 有改變者照常寫回並各發一次; 有格線者以吸附後之結果判定。
 * N5 標籤位移不改任何資料、不發更新事件。
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'

const mkOpt = (extra = {}) => ({
    nodes: [
        { id: '1', name: 'N1', position: { x: 10, y: 20 }, width: 100.5, height: 40 },
        { id: '2', name: 'N2', position: { x: '300', y: 0 }, width: 100, height: 40 },
        { id: '3', name: 'N3', position: { x: 0, y: 200 } },
    ],
    conns: [{ id: 'e1', from: '1', to: '2', name: 'L', points: [{ x: '150.4', y: 100 }, { x: 200, y: 120 }] }],
    fitViewOnInit: false,
    ...extra,
})
const mountFlow = (opt) => mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
const nw = (w, id) => w.vm.$refs.nodeRenderer.$refs.wrappers.find(c => c.node.id === id)
const ew = (w, id) => w.vm.$refs.edgeRenderer.$refs.wrappers.find(c => c.conn.id === id)
const mouse = (type, x, y, buttons = 1) => document.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, buttons, clientX: x, clientY: y }))
const evt = () => ({ button: 0, clientX: 50, clientY: 50, preventDefault() {}, stopPropagation() {} })
const downNode = (w, id) => w.find(`.vue-flow__node[data-id="${id}"]`).element
    .dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, buttons: 1, clientX: 50, clientY: 50 }))
const count = (w, name) => (w.emitted(name) || []).length
const copy = (o) => JSON.parse(JSON.stringify(o))
//指標之行經: 回到按下處 (50,50) 者資料不變
const BACK = { '未移動': [], '同座標之移動': [[50, 50]], '移動後回到按下處': [[90, 80], [50, 50]] }

describe('N1 轉折點', () => {
    test.each(Object.keys(BACK))('%s: points 維持原樣, 不發 conn-settings-update', async (k) => {
        const opt = mkOpt()
        const was = copy(opt.conns)
        const ref = opt.conns[0].points
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        ew(w, 'e1').onWaypointMouseDown(0, evt())
        expect(w.vm.activeGesture).toBe('waypoint') //前提: 手勢已開始
        for (const [x, y] of BACK[k]) mouse('mousemove', x, y)
        mouse('mouseup', 50, 50, 0)
        expect(count(w, 'conn-settings-update')).toBe(0)
        expect(opt.conns).toEqual(was)
        expect(opt.conns[0].points === ref).toBe(true)
        expect(w.vm.activeGesture).toBeNull()
        expect(ew(w, 'e1').dragPts).toBeNull()
        w.destroy()
    })
    test('移動後放開處取整仍為原座標者亦同; 有位移者發一次, 只改該點', async () => {
        const opt = mkOpt()
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        w.vm.setViewport({ x: 0, y: 0, zoom: 2 })
        const was = copy(opt.conns)
        //第 2 點 (200,120): zoom 2 時指標 1px 為 0.5, 取整為 (201,120) 或原座標
        ew(w, 'e1').onWaypointMouseDown(1, evt())
        mouse('mousemove', 50, 49)
        mouse('mouseup', 50, 49, 0)
        expect(opt.conns).toEqual(was) //120 − 0.5 取整為 120
        expect(count(w, 'conn-settings-update')).toBe(0)
        ew(w, 'e1').onWaypointMouseDown(1, evt())
        mouse('mousemove', 70, 50)
        mouse('mouseup', 70, 50, 0)
        expect(count(w, 'conn-settings-update')).toBe(1)
        expect(w.emitted('conn-settings-update')[0][0]).toMatchObject({ key: 'points', value: [[150.4, 100], [210, 120]] })
        expect(opt.conns[0].points).toEqual([[150.4, 100], [210, 120]])
        //只有一軸改變者亦為有改變
        ew(w, 'e1').onWaypointMouseDown(1, evt())
        mouse('mousemove', 50, 70)
        mouse('mouseup', 50, 70, 0)
        expect(count(w, 'conn-settings-update')).toBe(2)
        expect(opt.conns[0].points[1]).toEqual([210, 130])
        w.destroy()
    })
})

describe('N2 節點拖曳', () => {
    test('回到起點放開: position 不改寫, 不發 update:nodes, node-drag-stop 照發', async () => {
        const opt = mkOpt()
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        const was = copy(opt.nodes)
        downNode(w, '2')
        mouse('mousemove', 90, 80)
        expect(w.vm.activeGesture).toBe('drag')
        mouse('mousemove', 50, 50)
        mouse('mouseup', 50, 50, 0)
        expect(count(w, 'update:nodes')).toBe(0)
        expect(opt.nodes).toEqual(was) //'300' 維持字串
        expect(count(w, 'node-drag-start')).toBe(1)
        expect(count(w, 'node-drag-stop')).toBe(1)
        expect(w.vm.activeGesture).toBeNull()
        expect(w.vm.dragPositions['2']).toBeNull()
        w.destroy()
    })
    test.each([['x', 90, 50, { x: 340, y: 0 }], ['y', 50, 90, { x: 300, y: 40 }]])('只有 %s 軸改變: 寫回並發一次', async (axis, x, y, want) => {
        const opt = mkOpt()
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        downNode(w, '2')
        mouse('mousemove', x, y)
        mouse('mouseup', x, y, 0)
        expect(count(w, 'update:nodes')).toBe(1)
        expect(opt.nodes[1].position).toEqual(want)
        w.destroy()
    })
    test('格線吸附以結果判定: 不在格線上之成員被吸附者寫回, 原在格線上者不改寫', async () => {
        const opt = mkOpt({ snapToGrid: true, snapGridSize: 25 })
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        w.vm.setSelectedNodes(['1', '2'])
        const pos2 = copy(opt.nodes[1].position)
        downNode(w, '2')
        mouse('mousemove', 90, 80)
        mouse('mousemove', 50, 50)
        mouse('mouseup', 50, 50, 0)
        expect(opt.nodes[0].position).toEqual({ x: 0, y: 25 }) //(10,20) 吸附
        expect(opt.nodes[1].position).toEqual(pos2)
        expect(count(w, 'update:nodes')).toBe(1)
        w.destroy()
    })
})

describe('N3 四角縮放', () => {
    const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right']
    const cases = CORNERS.flatMap(c => Object.keys(BACK).map(k => [c, k]))
    test.each(cases)('%s、%s: 不改寫, 不發 update:nodes', async (corner, k) => {
        const opt = mkOpt()
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        const was = copy(opt.nodes)
        for (const id of ['1', '3']) {
            nw(w, id).onResizeStart(evt(), corner)
            expect(w.vm.activeGesture).toBe('resize')
            for (const [x, y] of BACK[k]) mouse('mousemove', x, y)
            mouse('mouseup', 50, 50, 0)
        }
        expect(count(w, 'update:nodes')).toBe(0)
        expect(opt.nodes).toEqual(was) //100.5 不取整; 未給寬高者仍未給
        expect('width' in opt.nodes[2]).toBe(false)
        expect(w.vm.activeGesture).toBeNull()
        expect(w.vm.dragPositions['1']).toBeNull()
        w.destroy()
    })
    test.each([['寬', 'bottom-right', 60, 50, { width: 111, height: 40 }, { x: 10, y: 20 }], ['高', 'bottom-right', 50, 60, { width: 101, height: 50 }, { x: 10, y: 20 }], ['左上角之高', 'top-left', 50, 40, { width: 101, height: 50 }, { x: 9.5, y: 10 }]])('只改 %s: 寫回並發一次', async (name, corner, x, y, size, pos) => {
        const opt = mkOpt()
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        nw(w, '1').onResizeStart(evt(), corner)
        mouse('mousemove', x, y)
        mouse('mouseup', x, y, 0)
        expect(count(w, 'update:nodes')).toBe(1)
        expect(opt.nodes[0]).toMatchObject({ ...size, position: pos })
        w.destroy()
    })
    test('寬高為整數者回到原值(指標不在按下處)亦不發', async () => {
        const opt = mkOpt()
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        w.vm.setViewport({ x: 0, y: 0, zoom: 2 })
        nw(w, '2').onResizeStart(evt(), 'top-left')
        mouse('mousemove', 90, 90)
        mouse('mousemove', 50.5, 50.5) //0.25 取整為 0
        mouse('mouseup', 50.5, 50.5, 0)
        expect(count(w, 'update:nodes')).toBe(0)
        w.destroy()
    })
    test('有格線者照常吸附: 回到按下處時寬高為吸附後之值, 與原值不同者寫回', async () => {
        const opt = mkOpt({ snapToGrid: true, snapGridSize: 25 })
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        nw(w, '2').onResizeStart(evt(), 'bottom-right')
        mouse('mousemove', 90, 80)
        mouse('mousemove', 50, 50)
        mouse('mouseup', 50, 50, 0)
        expect(opt.nodes[1]).toMatchObject({ width: 100, height: 50 }) //40 吸附為 50
        expect(count(w, 'update:nodes')).toBe(1)
        w.destroy()
    })
})

describe('N5 標籤位移', () => {
    test('移動後放開: 不改資料, 不發更新事件', async () => {
        const opt = mkOpt()
        const w = mountFlow(opt)
        await w.vm.$nextTick()
        const was = copy({ n: opt.nodes, c: opt.conns })
        ew(w, 'e1').onLabelMouseDown(evt())
        mouse('mousemove', 90, 80)
        mouse('mouseup', 90, 80, 0)
        expect(copy({ n: opt.nodes, c: opt.conns })).toEqual(was)
        for (const k of ['update:nodes', 'update:conns', 'conn-settings-update']) expect(count(w, k)).toBe(0)
        w.destroy()
    })
})
