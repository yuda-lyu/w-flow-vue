/**
 * fitView(padding, opt) 之選配與動畫中之圖台尺寸改變(spec/流程_互動契約.md §13.4; WFlowVue fitView 註解、canvasSize watcher):
 * F1 opt.nodeIds: 只取這些節點之範圍; 不存在/隱藏者略過; 全無效(含空陣列)回 false 且 viewport 不變、不發 viewport-change;
 *    nodeIds 未給(undefined/null)、非陣列、與 opt 未給或非一般物件 → 全部節點; 回傳布林(已套用/開始 → true)。
 * F2 opt.maxZoom: 本次之 zoom 上限, 再與 zoomMax 取小; 正數(含數字字串); 其餘視為未給 → 只受 zoomMax。
 * F3 opt.duration: 正之有效數字(含數字字串, 上限 2147483647)以 requestAnimationFrame 逐幀移動(與 panToNode 同一緩動),
 *    結束時發 viewport-change 一次; 其餘 → 即刻; 開始前取消進行中之視口動畫。
 * F4 fitView 動畫中圖台尺寸改變: 下一 tick 以新尺寸重算 fit 目標, 以剩餘時間續行(不做「維持原中心」補正);
 *    剩餘時間已用盡 → 即刻套用新目標; 續行前宿主之其他視口操作(含 resize 事件內)優先, 不被續行覆寫。
 * F5 非 fitView 動畫(panToNode)或無動畫: 照原本「維持原中心」補正; fitView 動畫結束或被取消(滾輪手勢、
 *    cancelViewportAnimation、另起 panToNode)後之尺寸改變亦同。
 *
 * 容器尺寸: jsdom 之 rect 為 0, containerSize 逐軸回退 opt.width/height(既有契約), 故改 opt.width 即改變 fit 之容器。
 * 時間: requestAnimationFrame 以可控佇列替換(逐幀餵時間戳), Date.now 以可控時鐘替換(剩餘時間之計算依它)。
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import { nodesBounds, computeFitView, recenterForResize, easeInOutCubic } from '../src/js/viewport.mjs'

const PAD = 20
const nodes = () => [
    { id: 'a', name: 'A', position: { x: 0, y: 0 }, width: 100, height: 40 },
    { id: 'b', name: 'B', position: { x: 1000, y: 600 }, width: 100, height: 40 },
    { id: 'c', name: 'C', position: { x: 2000, y: 1400 }, width: 200, height: 100 },
    { id: 'h', name: 'H', position: { x: 5000, y: 5000 }, width: 100, height: 40, hidden: true },
]
//oracle: 以同一份節點資料另行挑出子集, 經 viewport.mjs 之包絡與 fit 公式求得(與元件內之篩選路徑分離)
const fitOf = (ids, size, maxZoom = 2) => computeFitView(nodesBounds(nodes().filter(n => ids.includes(n.id)), null, null), size, { padding: PAD, maxZoom })
const S800 = { width: 800, height: 600 }
const S400 = { width: 400, height: 600 }
const S400x300 = { width: 400, height: 300 }

let rafQ = []
let rafId = 0
let clock = 1000
let origRaf, origCaf
beforeEach(() => {
    origRaf = global.requestAnimationFrame
    origCaf = global.cancelAnimationFrame
    rafQ = []
    rafId = 0
    global.requestAnimationFrame = (cb) => {
        const id = ++rafId; rafQ.push({ id, cb }); return id
    }
    global.cancelAnimationFrame = (id) => {
        rafQ = rafQ.filter(f => f.id !== id)
    }
    clock = 1000
    jest.spyOn(Date, 'now').mockImplementation(() => clock)
})
afterEach(() => {
    global.requestAnimationFrame = origRaf
    global.cancelAnimationFrame = origCaf
    jest.restoreAllMocks()
})
const frame = (ts) => {
    const f = rafQ.shift()
    if (!f) throw new Error('沒有待執行之動畫幀')
    f.cb(ts)
}

const mountFlow = (opt = {}) => mount(WFlowVue, { propsData: { opt: { width: 800, height: 600, nodes: nodes(), conns: [], ...opt } }, attachTo: document.body })
const tick = async (w, n = 3) => {
    for (let i = 0; i < n; i++) await w.vm.$nextTick()
}
const vpOf = (w) => ({ ...w.vm.viewport })
//斷言輔助(三軸逐一比對): 對應之功能項標於各呼叫處
const expectVp = (actual, exp) => {
    expect(actual.x).toBeCloseTo(exp.x, 9)
    expect(actual.y).toBeCloseTo(exp.y, 9)
    expect(actual.zoom).toBeCloseTo(exp.zoom, 9)
}
const differ = (p, q) => Math.abs(p.x - q.x) > 1e-6 || Math.abs(p.y - q.y) > 1e-6 || Math.abs(p.zoom - q.zoom) > 1e-6
const vcCount = (w) => (w.emitted('viewport-change') || []).length
const lerp = (from, to, k) => ({ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, zoom: from.zoom + (to.zoom - from.zoom) * k })

//合成資料之鑑別力前提: 子集與全圖之 fit 不同; 新舊尺寸之 fit 不同(否則下列斷言無法分辨篩選/重算是否發生)
test('前提: 子集 fit ≠ 全圖 fit; 800 寬 fit ≠ 400 寬 fit', () => {
    expect(differ(fitOf(['a', 'b'], S800), fitOf(['a', 'b', 'c'], S800))).toBe(true)
    expect(differ(fitOf(['a', 'b'], S800), fitOf(['a', 'b'], S400))).toBe(true)
    expect(differ(fitOf(['a', 'b'], S400), fitOf(['a', 'b'], S400x300))).toBe(true) //寬受限時高之改變仍移動中心, 兩次尺寸改變可分辨
    //手算對照(與 oracle 同值, 防 oracle 與實作同錯): a+b 包絡 0..1100 × 0..640, 可視 760×560 → zoom = 760/1100
    expectVp(fitOf(['a', 'b'], S800), { x: 20, y: 20 + 280 - 320 * (760 / 1100), zoom: 760 / 1100 })
    expectVp(fitOf(['a', 'b'], S400), { x: 20, y: 20 + 280 - 320 * (360 / 1100), zoom: 360 / 1100 })
})

describe('F1 opt.nodeIds', () => {
    test('子集: 只取這些節點之範圍, 回 true', async () => {
        const w = mountFlow()
        await tick(w)
        expect(w.vm.fitView(PAD, { nodeIds: ['a', 'b'] })).toBe(true) //[fitView] 回傳布林
        expectVp(vpOf(w), fitOf(['a', 'b'], S800)) //[fitView] 只取 a、b 之範圍(與全圖不同)
        w.destroy()
    })
    test('不存在與隱藏者略過', async () => {
        const w = mountFlow()
        await tick(w)
        expect(w.vm.fitView(PAD, { nodeIds: ['ghost', 'b', 'h', 'c'] })).toBe(true) //[fitView] 有任一有效者即改變
        expectVp(vpOf(w), fitOf(['b', 'c'], S800)) //[fitView] ghost(不存在)、h(隱藏)略過
        expect(differ(fitOf(['b', 'c'], S800), fitOf(['a', 'b', 'c'], S800))).toBe(true) //前提: 與全圖不同
        w.destroy()
    })
    test.each([
        ['全不存在', ['ghost', 'nope']],
        ['只有隱藏', ['h']],
        ['空陣列', []],
    ])('全無效(%s): 回 false, viewport 不變, 不發 viewport-change', async (label, ids) => {
        const w = mountFlow()
        await tick(w)
        w.vm.setViewport({ x: 7, y: -9, zoom: 1.3 })
        const n0 = vcCount(w)
        expect(w.vm.fitView(PAD, { nodeIds: ids })).toBe(false) //[fitView] 全無效回 false
        expect(vpOf(w)).toEqual({ x: 7, y: -9, zoom: 1.3 }) //[fitView] viewport 不變
        expect(vcCount(w)).toBe(n0) //[fitView] 未改變即不發事件
        w.destroy()
    })
    test('全無效之呼叫不取消進行中之動畫(視口不改)', async () => {
        const w = mountFlow()
        await tick(w)
        w.vm.panToNode('c', { duration: 400, zoom: 1 })
        expect(w.vm.fitView(PAD, { nodeIds: ['ghost'] })).toBe(false) //[fitView] 全無效即不改視口
        expect(rafQ).toHaveLength(1) //[fitView] 進行中之動畫照舊
        w.destroy()
    })
    test('nodeIds 未給(undefined/null)、非陣列, 或 opt 未給/非一般物件 → 全部可見節點; 回 true', async () => {
        const w = mountFlow()
        await tick(w)
        for (const o of [undefined, null, {}, { nodeIds: undefined }, { nodeIds: null }, { nodeIds: 'a' }, { nodeIds: 3 }, 'x', ['a'], 5]) {
            w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
            expect(w.vm.fitView(PAD, o)).toBe(true) //[fitView] 回傳布林
            expectVp(vpOf(w), fitOf(['a', 'b', 'c'], S800)) //[fitView] 無效取預設(全圖, 隱藏者不計)
        }
        w.destroy()
    })
    test('無任何節點時 fitView() 回 false', async () => {
        const w = mountFlow({ nodes: [] })
        await tick(w)
        expect(w.vm.fitView()).toBe(false) //[fitView] 回傳布林(未改變)
        w.destroy()
    })
})

describe('F2 opt.maxZoom', () => {
    test('本次上限: 單一小節點 b 之 fit 受 maxZoom; 大於 zoomMax 時取 zoomMax; 非法回退 zoomMax', async () => {
        const w = mountFlow({ zoomMax: 3 })
        await tick(w)
        //b 單獨 fit 之自然 zoom = min(760/100, 560/40) = 7.6, 故上限決定結果
        w.vm.fitView(PAD, { nodeIds: ['b'], maxZoom: 1.25 })
        expectVp(vpOf(w), fitOf(['b'], S800, 1.25)) //[fitView] maxZoom 為本次上限
        expect(w.vm.viewport.zoom).toBeCloseTo(1.25, 9) //[fitView] zoom 恰為本次 maxZoom
        w.vm.fitView(PAD, { nodeIds: ['b'], maxZoom: 5 })
        expect(w.vm.viewport.zoom).toBeCloseTo(3, 9) //[fitView] 再與 zoomMax(3)取小
        for (const bad of [0, -1, NaN, Infinity, 'abc', '1.25x', null, true]) {
            w.vm.fitView(PAD, { nodeIds: ['b'], maxZoom: bad })
            expect(w.vm.viewport.zoom).toBeCloseTo(3, 9) //[fitView] 無效 maxZoom → 只受 zoomMax
        }
        w.vm.fitView(PAD, { nodeIds: ['b'], maxZoom: '1.5' })
        expect(w.vm.viewport.zoom).toBeCloseTo(1.5, 9) //[fitView] 數字字串依有效數字規則轉換後使用
        w.vm.fitView(PAD, { nodeIds: ['b'] })
        expect(w.vm.viewport.zoom).toBeCloseTo(3, 9) //[fitView] maxZoom 只作用於該次呼叫
        w.destroy()
    })
})

describe('F3 opt.duration', () => {
    test('> 0: 經 requestAnimationFrame 逐幀以緩動移動, 結束才到目標並發 viewport-change 一次', async () => {
        const w = mountFlow()
        await tick(w)
        const from = vpOf(w)
        const target = fitOf(['a', 'b'], S800)
        expect(differ(from, target)).toBe(true) //前提: 起點(全圖 fit)與目標不同
        const n0 = vcCount(w)
        expect(w.vm.fitView(PAD, { nodeIds: ['a', 'b'], duration: 300 })).toBe(true) //[fitView] 動畫開始亦回 true
        expect(vpOf(w)).toEqual(from) //[fitView] 不即刻跳
        expect(rafQ).toHaveLength(1) //[fitView] 以 requestAnimationFrame 排幀
        frame(0)
        expectVp(vpOf(w), from) //[fitView] 第一幀(t=0)仍在起點
        frame(75)
        expectVp(vpOf(w), lerp(from, target, easeInOutCubic(0.25))) //[fitView] 與 panToNode 同一緩動(0.25 處與線性可分辨)
        frame(150)
        expectVp(vpOf(w), lerp(from, target, easeInOutCubic(0.5))) //[fitView] 半程
        expect(vcCount(w)).toBe(n0) //[fitView] 途中不發 viewport-change
        frame(299)
        expect(differ(vpOf(w), target)).toBe(true) //[fitView] 未滿 duration 不到目標
        frame(300)
        expectVp(vpOf(w), target) //[fitView] 結束於目標
        expect(vcCount(w)).toBe(n0 + 1) //[fitView] 結束時發 viewport-change 一次
        expect(rafQ).toHaveLength(0) //[fitView] 結束後不再排幀
        w.destroy()
    })
    test.each([
        ['0', 0],
        ['負數', -50],
        ['NaN', NaN],
        ['未給', undefined],
        ['非數字字串', 'abc'],
        ['帶單位字串', '300ms'],
        ['Infinity', Infinity],
        ['超過計時上限', 2147483648],
        ['布林', true],
    ])('duration %s → 即刻(不排幀)', async (label, d) => {
        const w = mountFlow()
        await tick(w)
        expect(w.vm.fitView(PAD, { nodeIds: ['b', 'c'], duration: d })).toBe(true) //[fitView] 回傳布林
        expectVp(vpOf(w), fitOf(['b', 'c'], S800)) //[fitView] 即刻
        expect(rafQ).toHaveLength(0) //[fitView] 不排幀
        w.destroy()
    })
    test('數字字串 duration 轉換後使用: 時長與數值相同', async () => {
        const w = mountFlow()
        await tick(w)
        const from = vpOf(w)
        const target = fitOf(['a', 'b'], S800)
        w.vm.fitView(PAD, { nodeIds: ['a', 'b'], duration: '300' })
        frame(0)
        frame(150)
        expectVp(vpOf(w), lerp(from, target, easeInOutCubic(0.5))) //[fitView] '300' 即 300ms
        frame(300)
        expectVp(vpOf(w), target) //[fitView] 結束於目標
        w.destroy()
    })
    test('debug: 無效之鍵另出警告(不含傳入之值); 未開 debug 靜默', async () => {
        const w = mountFlow()
        await tick(w)
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
        w.vm.fitView(PAD, { nodeIds: ['b'], maxZoom: 'secret-value' })
        expect(warn).not.toHaveBeenCalled() //[fitView] 預設靜默改用預設
        w.vm.fitView(PAD, { nodeIds: ['b'], maxZoom: 'secret-value', debug: true })
        const msgs = warn.mock.calls.map(c => String(c[0]))
        expect(msgs.some(m => m.indexOf('opt.maxZoom') >= 0)).toBe(true) //[fitView] debug 時點名鍵
        expect(msgs.some(m => m.indexOf('secret-value') >= 0)).toBe(false) //[fitView] 訊息不回顯值
        w.destroy()
    })
    test('開始前取消進行中之視口動畫(panToNode)', async () => {
        const w = mountFlow()
        await tick(w)
        w.vm.panToNode('c', { duration: 400 })
        expect(rafQ).toHaveLength(1) //前提: panToNode 動畫已排幀
        frame(0)
        w.vm.fitView(PAD, { nodeIds: ['a', 'b'] })
        expect(rafQ).toHaveLength(0) //[fitView] panToNode 之下一幀已取消
        expectVp(vpOf(w), fitOf(['a', 'b'], S800)) //[fitView] 即刻至 fit 目標
        w.destroy()
    })
    test('panToNode 開始前亦取消進行中之 fit 動畫(兩者共用), openPopup 仍於結束後開', async () => {
        const w = mountFlow({ nodesSettingsTrigger: 'hover' })
        await tick(w)
        w.vm.fitView(PAD, { nodeIds: ['a', 'b'], duration: 400 })
        w.vm.panToNode('c', { duration: 200, zoom: 1, openPopup: true })
        expect(rafQ).toHaveLength(1) //[共用] fit 之幀已取消, 只剩 panToNode
        frame(0)
        frame(200)
        await tick(w)
        expectVp(vpOf(w), { x: 400 - 2100, y: 300 - 1450, zoom: 1 }) //[panToNode] 目標不變(c 中心 2100,1450)
        expect(w.vm.openNodeInfoPopup('c')).toBe(true) //[panToNode] 節點之資訊 popup 可開
        w.destroy()
    })
})

describe('F4 fitView 動畫中圖台尺寸改變: 以新尺寸重算並以剩餘時間續行', () => {
    test('寬 800→400: 不做維持原中心之補正; 下一 tick 以剩餘 300ms 動畫至新尺寸之 fit', async () => {
        const w = mountFlow()
        await tick(w)
        const from = vpOf(w)
        const oldTarget = fitOf(['a', 'b'], S800)
        const newTarget = fitOf(['a', 'b'], S400)
        clock = 1000
        w.vm.fitView(PAD, { nodeIds: ['a', 'b'], duration: 400 })
        frame(0)
        frame(100)
        const mid = vpOf(w)
        expectVp(mid, lerp(from, oldTarget, easeInOutCubic(0.25))) //前提: 動畫進行至 1/4
        clock = 1100 //已過 100ms, 剩 300ms
        const n0 = vcCount(w)
        w.vm.opt.width = 400
        await tick(w)
        expect(w.emitted('resize')).toHaveLength(1) //[resize] 照發一次
        expect(w.emitted('resize')[0][0]).toMatchObject({ width: 400, height: 600, oldWidth: 800, oldHeight: 600 }) //[resize] 尺寸欄
        expectVp(w.emitted('resize')[0][0].viewport, mid) //[resize] fit 續行時所帶 viewport 為發出當下之值(動畫中途)
        const recentered = recenterForResize(mid, S800, S400)
        expect(differ(recentered, mid)).toBe(true) //前提: 兩種處置可分辨
        expectVp(vpOf(w), mid) //[續行] 不做維持原中心之補正
        expect(rafQ).toHaveLength(1) //[續行] 已以新目標重新排幀(舊幀已取消)
        frame(5000)
        expectVp(vpOf(w), mid) //[續行] 自 mid 起(t=0)
        frame(5150)
        expectVp(vpOf(w), lerp(mid, newTarget, easeInOutCubic(0.5))) //[續行] 時長 = 剩餘 300ms
        expect(vcCount(w)).toBe(n0) //[續行] 途中不發 viewport-change
        frame(5300)
        expectVp(vpOf(w), newTarget) //[續行] 終點 = 以新尺寸重算之 fit
        expect(differ(newTarget, oldTarget)).toBe(true) //前提: 新舊目標不同
        expect(vcCount(w)).toBe(n0 + 1) //[續行] 結束發 viewport-change 一次
        expect(rafQ).toHaveLength(0) //[續行] 結束後不再排幀
        w.destroy()
    })
    test('剩餘時間已用盡 → 下一 tick 即刻套用新尺寸之 fit', async () => {
        const w = mountFlow()
        await tick(w)
        clock = 1000
        w.vm.fitView(PAD, { nodeIds: ['a', 'b'], duration: 400 })
        frame(0)
        frame(100)
        clock = 1500
        w.vm.opt.width = 400
        await tick(w)
        expectVp(vpOf(w), fitOf(['a', 'b'], S400)) //[續行] 剩餘 0 → 即刻
        expect(rafQ).toHaveLength(0)
        w.destroy()
    })
    test('數字字串 duration 之續行: 剩餘時間以數值計算', async () => {
        const w = mountFlow()
        await tick(w)
        clock = 1000
        w.vm.fitView(PAD, { nodeIds: ['a', 'b'], duration: '400' })
        frame(0)
        frame(100)
        const mid = vpOf(w)
        clock = 1100
        w.vm.opt.width = 400
        await tick(w)
        frame(0)
        frame(150)
        expectVp(vpOf(w), lerp(mid, fitOf(['a', 'b'], S400), easeInOutCubic(0.5))) //[續行] 剩 300ms(字串串接會失真)
        frame(300)
        expectVp(vpOf(w), fitOf(['a', 'b'], S400))
        w.destroy()
    })
    test('沿用原呼叫之 padding 與 maxZoom; nodeIds 取呼叫當下之快照', async () => {
        const w = mountFlow()
        await tick(w)
        clock = 1000
        const ids = ['b']
        w.vm.fitView(5, { nodeIds: ids, maxZoom: 1.5, duration: 200 })
        ids[0] = 'c' //宿主事後改自己的陣列
        frame(0)
        clock = 1300
        w.vm.opt.width = 400
        await tick(w)
        const exp = computeFitView(nodesBounds([nodes()[1]], null, null), S400, { padding: 5, maxZoom: 1.5 })
        expectVp(vpOf(w), exp) //[續行] 沿用 padding=5、maxZoom=1.5、節點 b
        w.destroy()
    })
    test('padding 為部分物件(對 opt.fitViewPadding 逐邊覆寫): 即刻與續行皆沿用同一組四邊', async () => {
        const w = mountFlow({ fitViewPadding: 30 })
        await tick(w)
        const sides = { top: 30, right: 30, bottom: 30, left: 150 }
        const exp = (size) => computeFitView(nodesBounds(nodes().slice(0, 2), null, null), size, { padding: sides, maxZoom: 2 })
        w.vm.fitView({ left: 150 }, { nodeIds: ['a', 'b'] })
        expectVp(vpOf(w), exp(S800)) //[fitView] 未給之邊取 opt.fitViewPadding
        clock = 1000
        w.vm.fitView({ left: 150 }, { nodeIds: ['a', 'b'], duration: 200 })
        frame(0)
        clock = 1300
        w.vm.opt.width = 400
        await tick(w)
        expectVp(vpOf(w), exp(S400)) //[續行] 沿用呼叫當下解析之四邊
        w.destroy()
    })
    //本案只驗「宿主之呼叫取代續行」; 真瀏覽器於 resize 事件當下圖台 DOM 尚為舊尺寸(既有行為, README 已寫明須包 $nextTick),
    //jsdom 無版面故以 opt 尺寸計算
    test('resize 事件內宿主另行 fitView(即刻): 以宿主為準, 續行不得覆寫', async () => {
        const w = mountFlow()
        await tick(w)
        w.vm.fitView(PAD, { nodeIds: ['a', 'b'], duration: 400 })
        frame(0)
        w.vm.$on('resize', () => {
            w.vm.fitView(PAD, { nodeIds: ['c'] })
        })
        w.vm.opt.width = 400
        await tick(w)
        expectVp(vpOf(w), fitOf(['c'], S400)) //[續行] 宿主之操作優先
        expect(rafQ).toHaveLength(0) //[續行] 未排續行之幀
        w.destroy()
    })
    test('resize 事件內宿主另起 panToNode 動畫: 續行不得取代之', async () => {
        const w = mountFlow()
        await tick(w)
        w.vm.fitView(PAD, { nodeIds: ['a', 'b'], duration: 400 })
        frame(0)
        w.vm.$once('resize', () => {
            w.vm.panToNode('c', { duration: 200, zoom: 1 })
        })
        w.vm.opt.width = 400
        await tick(w)
        expect(rafQ).toHaveLength(1) //[續行] 只有 panToNode 之幀
        frame(0)
        frame(200)
        expectVp(vpOf(w), { x: 200 - 2100, y: 300 - 1450, zoom: 1 }) //[續行] 終點為宿主之 panToNode
        w.destroy()
    })
    test('續行起動前尺寸再改(resize 事件內改高): 仍以最終尺寸續行 fit, 不退回維持原中心', async () => {
        const w = mountFlow()
        await tick(w)
        clock = 1000
        w.vm.fitView(PAD, { nodeIds: ['a', 'b'], duration: 400 })
        frame(0)
        frame(100)
        clock = 1500
        w.vm.$once('resize', () => {
            w.vm.opt.height = 300
        })
        w.vm.opt.width = 400
        await tick(w, 5)
        expect(w.emitted('resize')).toHaveLength(2) //前提: 兩次尺寸改變
        expectVp(vpOf(w), fitOf(['a', 'b'], S400x300)) //[續行] 以最終尺寸之 fit
        expect(rafQ).toHaveLength(0)
        w.destroy()
    })
    test('續行中尺寸再改: 以最新尺寸再重算', async () => {
        const w = mountFlow()
        await tick(w)
        clock = 1000
        w.vm.fitView(PAD, { nodeIds: ['a', 'b'], duration: 400 })
        frame(0)
        clock = 1100
        w.vm.opt.width = 400
        await tick(w)
        frame(0)
        clock = 1500
        w.vm.opt.width = 800
        await tick(w)
        expectVp(vpOf(w), fitOf(['a', 'b'], S800)) //[續行] 續行中者仍為 fit 動畫
        expect(rafQ).toHaveLength(0)
        w.destroy()
    })
    test('續行時目標節點已全數移除: 不續行, 之後之尺寸改變照常維持原中心', async () => {
        const w = mountFlow()
        await tick(w)
        w.vm.fitView(PAD, { nodeIds: ['b'], duration: 400 })
        frame(0)
        const mid = vpOf(w)
        w.vm.$once('resize', () => {
            w.vm.opt.nodes.splice(1, 1)
        }) //移除 b
        w.vm.opt.width = 400
        await tick(w, 5)
        expectVp(vpOf(w), mid) //[續行] 重算不成, 停在發出 resize 當下之值
        w.vm.opt.width = 800
        await tick(w)
        expectVp(vpOf(w), recenterForResize(mid, S400, S800)) //[續行] 不卡在續行狀態
        expect(rafQ).toHaveLength(0)
        w.destroy()
    })
    test('resize 事件內銷毀元件: 續行不執行(不寫 viewport、不發事件)', async () => {
        const w = mountFlow()
        await tick(w)
        w.vm.fitView(PAD, { nodeIds: ['a', 'b'], duration: 400 })
        frame(0)
        const vm = w.vm
        const before = { ...vm.viewport }
        let after = 0
        vm.$once('resize', () => {
            vm.$destroy(); vm.$on('viewport-change', () => {
                after++
            })
        })
        vm.opt.width = 400
        await vm.$nextTick()
        await vm.$nextTick()
        expect({ ...vm.viewport }).toEqual(before) //[續行] 銷毀即取消
        expect(after).toBe(0)
        expect(rafQ).toHaveLength(0)
        w.element.remove()
    })
})

describe('F5 非 fitView 動畫、動畫已結束或已取消: 照原本維持原中心', () => {
    const resizeTo400 = async (w) => {
        w.vm.opt.width = 400
        await tick(w)
    }
    test('panToNode 動畫中改寬: 維持原中心, 動畫取消', async () => {
        const w = mountFlow()
        await tick(w)
        w.vm.panToNode('c', { duration: 400, zoom: 1 })
        frame(0)
        frame(100)
        const mid = vpOf(w)
        await resizeTo400(w)
        expectVp(vpOf(w), recenterForResize(mid, S800, S400)) //[續行] 非 fitView 動畫 → 維持原中心
        expect(rafQ).toHaveLength(0)
        w.destroy()
    })
    test('無動畫時改寬: 維持原中心', async () => {
        const w = mountFlow()
        await tick(w)
        w.vm.fitView(PAD, { nodeIds: ['a', 'b'] })
        const v = vpOf(w)
        await resizeTo400(w)
        expectVp(vpOf(w), recenterForResize(v, S800, S400)) //[續行] 無動畫 → 原本補正
        expect(differ(recenterForResize(v, S800, S400), fitOf(['a', 'b'], S400))).toBe(true) //前提: 與重算 fit 可分辨
        w.destroy()
    })
    test('fitView 動畫結束後改寬: 維持原中心', async () => {
        const w = mountFlow()
        await tick(w)
        w.vm.fitView(PAD, { nodeIds: ['a', 'b'], duration: 200 })
        frame(0)
        frame(200)
        const end = vpOf(w)
        expectVp(end, fitOf(['a', 'b'], S800)) //前提: 動畫已結束
        await resizeTo400(w)
        expectVp(vpOf(w), recenterForResize(end, S800, S400)) //[續行] 動畫結束即清除
        expect(rafQ).toHaveLength(0)
        w.destroy()
    })
    test('fitView 動畫被滾輪手勢取消後改寬: 維持原中心', async () => {
        const w = mountFlow()
        await tick(w)
        w.vm.fitView(PAD, { nodeIds: ['a', 'b'], duration: 400 })
        frame(0)
        frame(100)
        const mid = vpOf(w)
        //以真 WheelEvent 派發(test-utils 1.x 之 trigger 以 MouseEvent 建構, 不能設 clientX)
        w.find('.vue-flow').element.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: 30, clientY: 40, bubbles: true, cancelable: true }))
        await tick(w, 1)
        expect(rafQ).toHaveLength(0) //手勢取消動畫
        expect(w.vm.viewport.zoom).not.toBeCloseTo(mid.zoom, 6) //滾輪確已縮放(手勢生效)
        const afterWheel = vpOf(w)
        await resizeTo400(w)
        expectVp(vpOf(w), recenterForResize(afterWheel, S800, S400)) //[續行] 手勢取消即清除
        expect(rafQ).toHaveLength(0)
        w.destroy()
    })
    test('fitView 動畫被 cancelViewportAnimation 取消後改寬: 維持原中心', async () => {
        const w = mountFlow()
        await tick(w)
        w.vm.fitView(PAD, { nodeIds: ['a', 'b'], duration: 400 })
        frame(0)
        frame(100)
        w.vm.cancelViewportAnimation()
        const v = vpOf(w)
        await resizeTo400(w)
        expectVp(vpOf(w), recenterForResize(v, S800, S400)) //[續行] 取消即清除
        expect(rafQ).toHaveLength(0)
        w.destroy()
    })
    test('fitView 動畫中另起 panToNode(有動畫), 於其進行中改寬: 維持原中心, 不續行 fit', async () => {
        const w = mountFlow()
        await tick(w)
        w.vm.fitView(PAD, { nodeIds: ['a', 'b'], duration: 400 })
        frame(0)
        w.vm.panToNode('c', { duration: 400, zoom: 0.8 })
        expect(rafQ).toHaveLength(1)
        frame(1000)
        frame(1100)
        const mid = vpOf(w)
        await resizeTo400(w)
        expectVp(vpOf(w), recenterForResize(mid, S800, S400)) //[續行] 被 panToNode 取代即清除
        expect(rafQ).toHaveLength(0)
        w.destroy()
    })
})
