/**
 * 連線之齒輪與轉折點只綁上鎖(spec/流程_互動契約.md §17.9、§7; 主控裁示 B, Gitea #323 C 輪, 破壞性變更)。
 *
 * 規格(每案之斷言註解標明對應之節):
 * K1 §17.9 elementsSelectable:false(hover 模式): 移入連線顯示齒輪; 點齒輪開設定 popup、發 conn-settings-click 一次; 選取不改、不發 selection-change。
 * K2 §17.9 elementsSelectable:false(dblclick 預設與 click 模式): 該動作直接開設定 popup; 選取不改。
 * K3 §17.9 elementsSelectable:false: 轉折點顯示且可拖曳(發 conn-waypoint-start, 放開寫回 points 並發 conn-settings-update); 選取不改。
 * K4 §17.9/§5 上鎖: 齒輪與轉折點皆不顯示、雙擊不開設定(不論 elementsSelectable); connsSettingsEnabled:false 亦同。
 * K5 §17.9 EdgeWrapper / EdgeRenderer 無 interactive prop(移除); 代理連線仍無齒輪(§15.5, unit-group-component 另驗)。
 * K6 §17.9/§15.5 代理連線(click、dblclick 模式)點擊或雙擊皆不開設定、不 activate、不發 conn-settings-click; conn-click 照發。
 * (K2 之 dblclick 模式另驗單擊不開; 2026-12-10 外審補案 F12、F14)
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import EdgeWrapper from '../src/components/edges/EdgeWrapper.vue'
import EdgeRenderer from '../src/components/edges/EdgeRenderer.vue'

//兩節點各異之位置與尺寸(§6.2); 連線帶一個轉折點
const base = (extra) => ({
    nodes: [
        { id: 'p', name: 'P', position: { x: 10, y: 20 }, width: 100, height: 40 },
        { id: 'q', name: 'Q', position: { x: 330, y: 170 }, width: 120, height: 50 },
    ],
    conns: [{ id: 'cPQ', from: 'p', to: 'q', name: 'PQ', points: [[200, 130]] }],
    ...(extra || {}),
})
const mountFlow = (opt) => mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
const tick = async (w, n = 2) => {
    for (let i = 0; i < n; i++) await w.vm.$nextTick()
}
const ew = (w) => w.findAllComponents(EdgeWrapper).wrappers.find(c => c.vm.conn.id === 'cPQ')
const anchor = (w) => w.find('.vue-flow__edge[data-id="cPQ"] .vue-flow__edge-settings-anchor')
const waypoints = (w) => w.findAll('.vue-flow__edge[data-id="cPQ"] .vue-flow__edge-waypoint')
const hover = async (w) => {
    await w.find('.vue-flow__edge[data-id="cPQ"]').trigger('mouseenter')
    await tick(w)
}

beforeEach(() => {
    document.elementFromPoint = () => null
})
afterEach(() => {
    document.body.innerHTML = ''
})

describe('K1 elementsSelectable:false 時齒輪可用(hover 模式, §17.9)', () => {
    test('移入顯示齒輪; 點齒輪開設定 popup 並發 conn-settings-click 一次; 選取不改', async () => {
        const w = mountFlow(base({ elementsSelectable: false, connsSettingsTrigger: 'hover' }))
        await tick(w)
        expect(anchor(w).exists()).toBe(false) //未移入不顯示
        await hover(w)
        expect(anchor(w).exists()).toBe(true) //§17.9 齒輪顯示(依 connsSettingsTrigger)
        expect(anchor(w).classes()).not.toContain('vue-flow__edge-settings-anchor--silent')
        //點齒輪: 錨區之 click 冒泡至 WPopup 之 trigger(開設定), 錨區自身做 activate
        await w.find('.vue-flow__edge[data-id="cPQ"] .vue-flow__edge-settings').trigger('click')
        await tick(w)
        expect(ew(w).vm.settingsPopupShow).toBe(true) //§17.9 可開設定 popup
        expect(w.emitted('conn-settings-click')).toHaveLength(1) //§17.9 發 conn-settings-click
        expect(w.emitted('conn-settings-click')[0][0].conn).toBe(w.vm.opt.conns[0]) //payload 為宿主原物件
        expect(w.vm.selectedConns).toEqual([]) //§17.9 選取照舊不改
        expect(w.emitted('selection-change')).toBeFalsy()
        w.destroy()
    })
    test('對照: elementsSelectable:true 時同樣可用且齒輪之 activate 選入', async () => {
        const w = mountFlow(base({ connsSettingsTrigger: 'hover' }))
        await tick(w)
        await hover(w)
        await w.find('.vue-flow__edge[data-id="cPQ"] .vue-flow__edge-settings').trigger('click')
        await tick(w)
        expect(ew(w).vm.settingsPopupShow).toBe(true)
        expect(w.vm.selectedConns).toEqual(['cPQ'])
        w.destroy()
    })
})

describe('K2 elementsSelectable:false 時直接開設定之模式(§17.9)', () => {
    test.each([['dblclick', 'dblclick'], ['click', 'click']])('%s 模式: 該動作開設定 popup, 選取不改', async (trigger, ev) => {
        const opt = base({ elementsSelectable: false })
        if (trigger !== 'dblclick') opt.connsSettingsTrigger = trigger //dblclick 為預設
        const w = mountFlow(opt)
        await tick(w)
        const g = w.find('.vue-flow__edge[data-id="cPQ"] .vue-flow__edge-interaction')
        await g.trigger('click')
        if (ev === 'dblclick') {
            await tick(w)
            expect(ew(w).vm.settingsPopupShow).toBe(false) //dblclick 模式: 單擊不開(外審補案 F14)
            await g.trigger('dblclick')
        }
        await tick(w)
        expect(ew(w).vm.settingsPopupShow).toBe(true)
        expect(w.vm.selectedConns).toEqual([])
        expect(w.emitted('selection-change')).toBeFalsy()
        w.destroy()
    })
})

describe('K3 elementsSelectable:false 時轉折點可拖曳(§17.9)', () => {
    test('轉折點顯示; 拖曳發 conn-waypoint-start, 放開寫回 points 並發 conn-settings-update; 選取不改', async () => {
        const w = mountFlow(base({ elementsSelectable: false }))
        await tick(w)
        const wps = waypoints(w)
        expect(wps.length).toBe(2) //命中區 + 實繪圓(一個轉折點)
        const starts = []
        ew(w).vm.$on('conn-waypoint-start', (e) => starts.push(e))
        const el = wps.wrappers[1].element
        el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: 200, clientY: 130 }))
        document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, buttons: 1, clientX: 230, clientY: 150 }))
        document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 230, clientY: 150 }))
        await tick(w, 3)
        expect(starts).toHaveLength(1)
        //寫回宿主之連線: 位移 = 滑鼠位移 / 視口縮放(四捨五入)
        const z = ew(w).vm.getViewportZoom() || 1
        expect(w.vm.opt.conns[0].points).toEqual([[200 + Math.round(30 / z), 130 + Math.round(20 / z)]])
        expect(w.vm.opt.conns[0].points).not.toEqual([[200, 130]])
        const up = w.emitted('conn-settings-update')
        expect(up).toHaveLength(1)
        expect(up[0][0].key).toBe('points')
        expect(w.vm.selectedConns).toEqual([])
        expect(w.emitted('selection-change')).toBeFalsy()
        w.destroy()
    })
})

describe('K4 上鎖或關閉設定: 齒輪與轉折點不可用(§17.9、§5)', () => {
    test.each([
        ['locked', { locked: true }],
        ['locked + elementsSelectable:false', { locked: true, elementsSelectable: false }],
        ['connsSettingsEnabled:false', { connsSettingsEnabled: false }],
        ['connsSettingsEnabled:false + elementsSelectable:false', { connsSettingsEnabled: false, elementsSelectable: false }],
    ])('%s: 無齒輪、無轉折點、雙擊不開設定', async (_l, extra) => {
        const w = mountFlow(base({ connsSettingsTrigger: 'hover', ...extra }))
        await tick(w)
        await hover(w)
        expect(anchor(w).exists()).toBe(false)
        expect(waypoints(w).length).toBe(0)
        //直接開設定之入口(click / dblclick 模式所經)亦拒開
        ew(w).vm.openSettingsPopup(new MouseEvent('dblclick'))
        await tick(w)
        expect(ew(w).vm.settingsPopupShow).toBe(false)
        expect(w.emitted('conn-settings-click')).toBeFalsy()
        w.destroy()
        //dblclick 模式(預設)之雙擊亦不開
        const w2 = mountFlow(base(extra))
        await tick(w2)
        const g = w2.find('.vue-flow__edge[data-id="cPQ"] .vue-flow__edge-interaction')
        await g.trigger('click')
        await g.trigger('dblclick')
        await tick(w2)
        expect(ew(w2).vm.settingsPopupShow).toBe(false)
        w2.destroy()
    })
})

describe('K5 interactive prop 已移除(§17.9)', () => {
    test('EdgeWrapper / EdgeRenderer 無 interactive; 有 route / routes(§17.4)', () => {
        expect(Object.keys(EdgeWrapper.props)).not.toContain('interactive')
        expect(Object.keys(EdgeRenderer.props)).not.toContain('interactive')
        expect(Object.keys(EdgeWrapper.props)).toContain('route')
        expect(Object.keys(EdgeRenderer.props)).toContain('routes')
    })
})

describe('K6 代理連線無設定入口(§17.9、§15.5; 外審補案 F12)', () => {
    //q 收合於群組 G: cPQ 改接收合框而成代理連線
    test.each([['click'], ['dblclick']])('%s 模式: 點擊或雙擊代理連線不開設定、不 activate、不發 conn-settings-click', async (trigger) => {
        const opt = base({ connsSettingsTrigger: trigger, groups: [{ id: 'G', name: 'G', nodeIds: ['q'] }] })
        opt.conns[0].points = undefined
        const w = mountFlow(opt)
        await tick(w)
        expect(w.vm.collapseGroup('G')).toBe(true)
        await tick(w, 3)
        const px = w.findAllComponents(EdgeWrapper).wrappers.find(c => c.vm.isProxy)
        expect(px).toBeTruthy() //前提: 代理連線
        const acts = []
        px.vm.$on('conn-activate', (e) => acts.push(e))
        const g = px.find('.vue-flow__edge-interaction')
        await g.trigger('click')
        await g.trigger('dblclick')
        await tick(w)
        expect(px.vm.settingsPopupShow).toBe(false)
        expect(acts).toHaveLength(0)
        expect(w.emitted('conn-settings-click')).toBeFalsy()
        expect(w.vm.selectedConns).toEqual([])
        expect(w.emitted('conn-click')).toHaveLength(1) //點擊類事件照發(§15.5)
        w.destroy()
    })
})
