/**
 * 節點自訂區之 scoped slot(spec/流程_互動契約.md §13.2; WFlowVue JSDoc「Node slots」):
 * S1 node-content: 取代名稱文字; 內容區加 vue-flow__node-content--slot; scope = { node, selected, hovered };
 *    未給時仍顯示 node.name; 仍位於節點盒內(點擊照常開資訊 popup)。
 * S2 外圍 8 區 node-top|right|bottom|left、node-top-left|top-right|bottom-right|bottom-left:
 *    只渲染有給者(.vue-flow__node-outer.vue-flow__node-outer--<區>, 依固定順序), scope 同上;
 *    外圍區在節點盒(.vue-flow__node-body)與資訊 popup 觸發區之外, 為節點根之直接子元素; 沒有外圍區就不注入 --vf-node-bw。
 * S3 按在外圍區視同節點: node-click 照發、選取, 按下即 drag-prepare, 雙擊/右鍵/click 模式之設定入口同節點; 但不開資訊 popup。
 * S4 WFlowVue.pickNodeSlotFns: 各函式 identity 不變 → 回傳同一物件(下傳之 prop 參照穩定); 任一變 → 新物件; 全無 → null。
 * S5 宿主以 template slot 提供時: 與節點無關之宿主資料改變不重渲染節點; 選取只重渲染選取狀態改變之節點; 宿主資料改變仍傳達到 slot。
 *
 * jsdom 無版面(offsetWidth 恆 0)且 SFC 之 scoped 樣式不注入文件, 故「外圍區不改變節點之實測尺寸」「內容區內距 0」
 * 「外圍區疊在把手/四角之下」由 e2e 以真瀏覽器驗(E2E-055、E2E-056); 本檔驗其結構前提。
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import NodeWrapper from '../src/components/nodes/NodeWrapper.vue'

const REGIONS = ['top', 'right', 'bottom', 'left', 'top-left', 'top-right', 'bottom-right', 'bottom-left']

const nodes = () => [
    { id: 'a', name: 'Alpha', position: { x: 0, y: 0 }, width: 100, height: 40 },
    { id: 'b', name: 'Beta', position: { x: 300, y: 120 }, width: 120, height: 50, edgeWidth: 3 },
    { id: 'c', name: 'Gamma', position: { x: 600, y: 0 }, width: 80, height: 80, shape: 'diamond' },
]
//scope 之三欄寫入輸出文字, 斷言可逐欄核對(區名:節點id:selected:hovered)
const regionSlot = (r) => function (p) {
    return this.$createElement('i', { class: `host-${r}` }, `${r}:${p.node.id}:${p.selected}:${p.hovered}`)
}
const contentSlot = function (p) {
    return this.$createElement('b', { class: 'host-content' }, `C:${p.node.id}:${p.selected}:${p.hovered}`)
}
const mountFlow = (scopedSlots, opt = {}) => mount(WFlowVue, {
    propsData: { opt: { width: 800, height: 600, nodes: nodes(), conns: [], nodesSettingsTrigger: 'hover', ...opt } },
    scopedSlots,
    attachTo: document.body,
})
const tick = async (w, n = 2) => {
    for (let i = 0; i < n; i++) await w.vm.$nextTick()
}
const nodeEl = (w, id) => w.find(`.vue-flow__node[data-id="${id}"]`)
const nodeWrapperOf = (w, id) => w.findAllComponents(NodeWrapper).wrappers.find(c => c.vm.node.id === id)
const press = async (el, x = 10, y = 10) => {
    await el.trigger('mousedown', { button: 0, clientX: x, clientY: y })
    await el.trigger('mouseup', { button: 0, clientX: x, clientY: y })
    await el.trigger('click', { button: 0, clientX: x, clientY: y })
}

beforeEach(() => {
    document.elementFromPoint = () => null
})

describe('S1 node-content', () => {
    test('取代名稱文字; 內容區帶 --slot; scope 各欄正確(各節點各自之 node)', async () => {
        const w = mountFlow({ 'node-content': contentSlot })
        await tick(w)
        for (const id of ['a', 'b', 'c']) {
            const content = nodeEl(w, id).find('.vue-flow__node-body .vue-flow__node-content')
            expect(content.classes()).toContain('vue-flow__node-content--slot') //[內容區] 加 --slot(內距 0 之 class)
            expect(content.find('.host-content').text()).toBe(`C:${id}:false:false`) //[內容區] scope = { node, selected, hovered }
            expect(content.find('.vue-flow__node-label').exists()).toBe(false) //[內容區] 取代名稱文字
        }
        expect(nodeEl(w, 'a').text()).not.toContain('Alpha') //[內容區] 名稱不再顯示
        w.destroy()
    })
    test('scope.node 為該節點之資料物件本身(同一參照)', async () => {
        let seen = null
        const w = mountFlow({
            'node-content': function (p) {
                if (p.node.id === 'b') seen = p.node; return this.$createElement('b', 'x')
            }
        })
        await tick(w)
        expect(seen !== null && seen === w.vm.nodes[1]).toBe(true) //[內容區] scope.node 即節點資料(反應式物件帶 __ob__ 循環, 以布林比對)
        w.destroy()
    })
    test('選取與 hover 反映於 scope', async () => {
        const w = mountFlow({ 'node-content': contentSlot })
        await tick(w)
        await press(nodeEl(w, 'b').find('.vue-flow__node-body'))
        await tick(w)
        expect(w.vm.selectedNodes.slice()).toEqual(['b']) //前提: b 已選取
        expect(nodeEl(w, 'b').find('.host-content').text()).toBe('C:b:true:false') //[內容區] scope.selected
        expect(nodeEl(w, 'a').find('.host-content').text()).toBe('C:a:false:false') //[內容區] 他節點不受影響
        await nodeEl(w, 'a').trigger('mouseenter')
        await tick(w)
        expect(nodeEl(w, 'a').find('.host-content').text()).toBe('C:a:false:true') //[內容區] scope.hovered
        w.destroy()
    })
    test('未給 node-content: 顯示 node.name, 無 --slot(即使給了外圍 slot)', async () => {
        for (const slots of [undefined, { 'node-top': regionSlot('top') }]) {
            const w = mountFlow(slots)
            await tick(w)
            const content = nodeEl(w, 'a').find('.vue-flow__node-content')
            expect(content.classes()).not.toContain('vue-flow__node-content--slot') //[內容區] 未給不加 --slot
            expect(content.find('.vue-flow__node-label').text()).toBe('Alpha') //[內容區] 未給仍顯示 node.name
            w.destroy()
        }
    })
    test('node-content 仍在節點盒內: 點擊其內容照常開資訊 popup', async () => {
        const w = mountFlow({ 'node-content': contentSlot })
        await tick(w)
        await press(nodeEl(w, 'a').find('.host-content'))
        await tick(w)
        expect(nodeWrapperOf(w, 'a').vm.infoPopupShow).toBe(true) //[內容區] 位於觸發區內: 點擊照常開資訊 popup
        w.destroy()
    })
})

describe('S2 外圍 8 區', () => {
    test('只渲染有給者; 未給之區不出現', async () => {
        const w = mountFlow({ 'node-top': regionSlot('top'), 'node-bottom-left': regionSlot('bottom-left') })
        await tick(w)
        for (const id of ['a', 'b', 'c']) {
            const outer = nodeEl(w, id).findAll('.vue-flow__node-outer')
            expect(outer).toHaveLength(2) //[外圍] 只渲染有給者
            expect(outer.at(0).classes()).toContain('vue-flow__node-outer--top') //[外圍] 區之 class
            expect(outer.at(1).classes()).toContain('vue-flow__node-outer--bottom-left') //[外圍] 區之 class
            expect(outer.at(0).text()).toBe(`top:${id}:false:false`) //[外圍] scope 同 content
            expect(outer.at(1).text()).toBe(`bottom-left:${id}:false:false`) //[外圍] scope 同 content
        }
        for (const r of REGIONS.filter(x => x !== 'top' && x !== 'bottom-left')) {
            expect(w.find(`.vue-flow__node-outer--${r}`).exists()).toBe(false) //[外圍] 未給之區不渲染
        }
        w.destroy()
    })
    test('8 區全給: 依固定順序各一, 各帶自己之內容', async () => {
        const slots = {}
        for (const r of REGIONS) slots['node-' + r] = regionSlot(r)
        const w = mountFlow(slots)
        await tick(w)
        const outer = nodeEl(w, 'b').findAll('.vue-flow__node-outer')
        expect(outer).toHaveLength(8) //[外圍] 8 區
        REGIONS.forEach((r, i) => {
            expect(outer.at(i).classes()).toContain(`vue-flow__node-outer--${r}`) //[外圍] 固定順序
            expect(outer.at(i).find(`.host-${r}`).text()).toBe(`${r}:b:false:false`) //[外圍] 區與 slot 對應不錯置
        })
        w.destroy()
    })
    test('外圍區為節點根之直接子元素, 不在節點盒與資訊 popup 觸發區內', async () => {
        const w = mountFlow({ 'node-right': regionSlot('right'), 'node-content': contentSlot })
        await tick(w)
        const root = nodeEl(w, 'a').element
        const outer = root.querySelector('.vue-flow__node-outer--right')
        //DOM 元素帶 __vue__(循環結構), 失敗時 jest-worker 序列化實際值即崩潰而整檔報錯; 一律以布林比對(實際值不入失敗訊息)
        expect(!!outer && outer.parentElement === root).toBe(true) //[外圍] 掛在節點根(絕對定位於節點盒外之結構前提)
        expect(root.querySelector('.vue-flow__node-body .vue-flow__node-outer') === null).toBe(true) //[外圍] 不在節點盒內(不撐大節點盒)
        expect(!!outer && outer.closest('[tabindex="0"]') === null).toBe(true) //[外圍] 不在 WPopup 觸發區(tabindex=0 之 trigger div)內
        expect(root.querySelector('.vue-flow__node-body').closest('[tabindex="0"]') !== null).toBe(true) //對照: 節點盒在觸發區內
        w.destroy()
    })
    test('外圍定位依據 --vf-node-bw = 容器外框寬(矩形取 edgeWidth, SVG 形狀 0)', async () => {
        const w = mountFlow({ 'node-top': regionSlot('top') })
        await tick(w)
        const bw = (id) => nodeEl(w, id).element.style.getPropertyValue('--vf-node-bw')
        expect(bw('a')).toBe('1px') //[外圍] 預設 edgeWidth 1
        expect(bw('b')).toBe('3px') //[外圍] node.edgeWidth 3
        expect(bw('c')).toBe('0px') //[外圍] 菱形外框由 SVG 繪製 → 0
        w.destroy()
    })
    test('沒有外圍區(未給任何外圍 slot, 或只給 node-content)即不注入 --vf-node-bw', async () => {
        for (const slots of [undefined, { 'node-content': contentSlot }]) {
            const w = mountFlow(slots)
            await tick(w)
            expect(nodeEl(w, 'b').attributes('style')).not.toContain('--vf-node-bw') //[不變] 節點根之行內樣式與修改前相同
            w.destroy()
        }
    })
    test('選取與 hover 反映於外圍區之 scope', async () => {
        const w = mountFlow({ 'node-bottom': regionSlot('bottom') })
        await tick(w)
        await press(nodeEl(w, 'a').find('.vue-flow__node-body'))
        await nodeEl(w, 'c').trigger('mouseenter')
        await tick(w)
        expect(nodeEl(w, 'a').find('.host-bottom').text()).toBe('bottom:a:true:false') //[外圍] scope.selected
        expect(nodeEl(w, 'c').find('.host-bottom').text()).toBe('bottom:c:false:true') //[外圍] scope.hovered
        expect(nodeEl(w, 'b').find('.host-bottom').text()).toBe('bottom:b:false:false') //[外圍] 他節點不變
        w.destroy()
    })
})

describe('S3 按在外圍區視同節點, 但不開資訊 popup', () => {
    test('點外圍區: node-click 照發、選取該節點、不開資訊 popup; 對照: 點節點盒會開', async () => {
        const w = mountFlow({ 'node-top': regionSlot('top'), 'node-top-right': regionSlot('top-right') })
        await tick(w)
        await press(nodeEl(w, 'b').find('.vue-flow__node-outer--top-right'))
        await tick(w)
        const clicks = w.emitted('node-click') || []
        expect(clicks).toHaveLength(1) //[外圍] node-click 照發
        expect(clicks[0][0].node.id).toBe('b') //[外圍] 視同該節點
        expect(w.vm.selectedNodes.slice()).toEqual(['b']) //[外圍] 選取照常
        expect(nodeWrapperOf(w, 'b').vm.infoPopupShow).toBe(false) //[外圍] 不開資訊 popup
        //對照(hover 模式之資訊 popup 立即開): 同一節點按節點盒 → 開
        await press(nodeEl(w, 'b').find('.vue-flow__node-body'))
        await tick(w)
        expect(nodeWrapperOf(w, 'b').vm.infoPopupShow).toBe(true) //對照組: 證明上條之 false 非環境所致
        expect(w.emitted('node-click')).toHaveLength(2) //[外圍] 兩次按下各發一次 node-click
        w.destroy()
    })
    test('按下外圍區即 drag-prepare(與節點盒同一手勢入口)', async () => {
        const w = mountFlow({ 'node-left': regionSlot('left') })
        await tick(w)
        await nodeEl(w, 'a').find('.vue-flow__node-outer--left').trigger('mousedown', { button: 0, clientX: 3, clientY: 4 })
        const prep = nodeWrapperOf(w, 'a').emitted('drag-prepare') || []
        expect(prep).toHaveLength(1) //[外圍] 按下外圍區 = 按下節點
        expect(prep[0][0].node.id).toBe('a') //[外圍] drag-prepare 屬該節點
        document.dispatchEvent(new MouseEvent('mouseup', { clientX: 3, clientY: 4 }))
        w.destroy()
    })
    test('雙擊與右鍵: 同節點(node-double-click、node-context-menu; dblclick 模式開設定)', async () => {
        const w = mountFlow({ 'node-bottom': regionSlot('bottom') }, { nodesSettingsTrigger: 'dblclick' })
        await tick(w)
        const area = nodeEl(w, 'a').find('.vue-flow__node-outer--bottom')
        await area.trigger('contextmenu')
        await area.trigger('dblclick')
        await tick(w)
        expect((w.emitted('node-context-menu') || []).map(e => e[0].node.id)).toEqual(['a']) //[外圍] 右鍵視同節點
        expect((w.emitted('node-double-click') || []).map(e => e[0].node.id)).toEqual(['a']) //[外圍] 雙擊視同節點
        expect(nodeWrapperOf(w, 'a').vm.settingsPopupShow).toBe(true) //[外圍] dblclick 模式之設定入口同節點
        w.destroy()
    })
})

describe('S3b click 設定模式', () => {
    test('點外圍區: 發 node-click 並開設定 popup(同節點), 資訊 popup 不開', async () => {
        const w = mountFlow({ 'node-top': regionSlot('top') }, { nodesSettingsTrigger: 'click' })
        await tick(w)
        await press(nodeEl(w, 'a').find('.vue-flow__node-outer--top'))
        await tick(w)
        expect((w.emitted('node-click') || []).map(e => e[0].node.id)).toEqual(['a']) //[外圍] 視同節點
        expect(nodeWrapperOf(w, 'a').vm.settingsPopupShow).toBe(true) //[外圍] click 模式之設定入口同節點
        expect(nodeWrapperOf(w, 'a').vm.infoPopupShow).toBe(false) //[外圍] 不開資訊 popup
        w.destroy()
    })
})

describe('S4 pickNodeSlotFns', () => {
    test('全無節點 slot → null; 只有非節點 slot(node-popup)亦 null; NodeWrapper 收到 null 且無外圍區', async () => {
        const w = mountFlow(undefined)
        await tick(w)
        expect(w.vm.pickNodeSlotFns()).toBeNull() //[參照] 全無 → null
        expect(nodeWrapperOf(w, 'a').props('nodeSlotFns')).toBeNull() //[參照] 下傳 null
        expect(w.find('.vue-flow__node-outer').exists()).toBe(false) //[外圍] 無外圍 slot 即無外圍區
        w.destroy()
        const w2 = mountFlow({
            'node-popup': function () {
                return this.$createElement('p', 'pp')
            }
        })
        await tick(w2)
        expect(w2.vm.pickNodeSlotFns()).toBeNull() //[參照] node-popup 不屬節點自訂區
        w2.destroy()
    })
    test('函式組: 9 鍵, 未給者為 null', async () => {
        const top = regionSlot('top')
        const w = mountFlow({ 'node-top': top, 'node-content': contentSlot })
        await tick(w)
        const fns = w.vm.pickNodeSlotFns()
        expect(Object.keys(fns).sort()).toEqual(['content', ...REGIONS].sort()) //[參照] content + 8 區
        expect(typeof fns.content).toBe('function') //[參照] 有給者為函式(content)
        expect(typeof fns.top).toBe('function') //[參照] 有給者為函式(top)
        for (const r of REGIONS.filter(x => x !== 'top')) expect(fns[r]).toBeNull() //[參照] 未給 → null
        w.destroy()
    })
    test('identity 不變 → 同一物件(含重渲染後下傳之 prop); 任一函式改變 → 新物件; 改為全無 → null', async () => {
        const w = mountFlow({ 'node-top': regionSlot('top'), 'node-content': contentSlot })
        await tick(w)
        const a = w.vm.pickNodeSlotFns()
        //identity 一律以布林比對(實際值含 Vue 正規化後之 slot 函式, 不入失敗訊息)
        expect(w.vm.pickNodeSlotFns() === a).toBe(true) //[參照] 連續呼叫同一物件
        const propBefore = nodeWrapperOf(w, 'b').props('nodeSlotFns')
        await press(nodeEl(w, 'a').find('.vue-flow__node-body')) //選取變更 → WFlowVue 重渲染
        await tick(w)
        expect(w.vm.selectedNodes.slice()).toEqual(['a']) //前提: 選取確已變更(WFlowVue 已重渲染)
        expect(propBefore !== null && nodeWrapperOf(w, 'b').props('nodeSlotFns') === propBefore).toBe(true) //[參照] 重渲染後 prop 參照不變
        //以新函式取代 node-top(模擬宿主 slot 定義變更)
        const newTop = regionSlot('top')
        w.vm.$scopedSlots = { ...w.vm.$scopedSlots, 'node-top': newTop }
        const c = w.vm.pickNodeSlotFns()
        expect(c !== a).toBe(true) //[參照] identity 改變 → 新物件
        expect(c.top === newTop).toBe(true) //[參照] 新物件帶新函式
        expect(c.content === a.content).toBe(true) //其餘鍵沿用
        expect(w.vm.pickNodeSlotFns() === c).toBe(true) //[參照] 之後不變 → 同一物件
        w.vm.$scopedSlots = {}
        expect(w.vm.pickNodeSlotFns()).toBeNull() //[參照] 全無 → null
        w.destroy()
    })
})

describe('S5 宿主以 template slot 提供: 重渲染範圍', () => {
    const N = 12
    const makeHost = () => ({
        components: { WFlowVue },
        data() {
            const ns = []
            for (let i = 0; i < N; i++) ns.push({ id: `n${i}`, name: `N${i}`, position: { x: (i % 4) * 150, y: Math.floor(i / 4) * 100 }, width: 100, height: 40 })
            return { title: 't0', badge: { n3: 'x' }, opt: { width: 800, height: 600, nodes: ns, conns: [], nodesSettingsTrigger: 'hover' } }
        },
        template: `<div><p class="title">{{ title }}</p><WFlowVue ref="wf" :opt="opt">
<template #node-content="{ node, selected }"><span class="host-c">{{ node.name }}:{{ selected }}</span></template>
<template #node-top-right="{ node }"><span class="host-b">{{ badge[node.id] || '-' }}</span></template>
</WFlowVue></div>`,
    })
    const countUpdates = (w) => {
        const counts = {}
        w.findAllComponents(NodeWrapper).wrappers.forEach(c => c.vm.$on('hook:updated', () => {
            counts[c.vm.node.id] = (counts[c.vm.node.id] || 0) + 1
        }))
        return counts
    }

    test('與節點無關之宿主資料改變: 節點重渲染 0 次; 選取: 只有該節點重渲染; slot 依賴之宿主資料改變: 內容更新', async () => {
        const w = mount(makeHost(), { attachTo: document.body })
        await tick(w, 4)
        expect(w.findAll('.host-c').length).toBe(N) //前提: 12 個節點皆以 slot 渲染
        const counts = countUpdates(w)
        w.vm.title = 't1'
        await tick(w, 3)
        expect(w.find('.title').text()).toBe('t1') //前提: 宿主確已重渲染
        expect(counts).toEqual({}) //[參照穩定] 全部節點 0 次(slot 函式組沿用同一物件)

        w.vm.$refs.wf.selectedNodes.push('n5')
        await tick(w, 3)
        expect(Object.keys(counts)).toEqual(['n5']) //[參照穩定] 只有選取狀態改變之節點重渲染
        expect(w.findAll('.host-c').at(5).text()).toBe('N5:true') //[scope] selected 傳到 slot

        w.vm.badge = { n3: 'y' }
        await tick(w, 3)
        expect(w.findAll('.host-b').at(3).text()).toBe('y') //[反應性] slot 依賴之宿主資料改變照常傳達
        w.destroy()
    })
})
