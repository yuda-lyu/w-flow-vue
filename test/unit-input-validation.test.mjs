/**
 * 數值輸入之檢測(輸入參數之檢測機制 K4/K9: 以 wsemi isenum / iseint / getOptReader 檢測, 通過檢測之值即所用之值; 無效值取預設或忽略該次輸入):
 * V1 表單數值輸入(字級 / 線寬 / 箭頭大小 / 轉折點座標): 有效數字(含十進位數字字串)才採用, '0x10' / ' ' / 'Infinity' / 'abc' 一律忽略; 界限內夾取。
 * V2 parseWaypoints(全專案唯一實作): 座標以 isenum 檢測, 任一座標無效即整批無效(回 null → 回退自動路由); 四個路徑函式與渲染皆同一判準。
 * V3 edgeMarker: 線寬與箭頭大小以 isenum 檢測; 無效者落回 defConn 與預設。
 * V4 nodeStyle: 節點外框寬(CSS 寬、把手外推)同取 nodeEdgeWidth; 無效值落回 defNode。
 * V5 panToNode(nodeId, opt): zoom 為 > 0 之有效數字(無效取目前視口之 zoom)、duration 為 0..2147483647(無效取 400, Infinity 不致使動畫永不結束);
 *    opt 非一般物件、繼承之鍵不讀; opt.debug 為 true 時警告且不含傳入之值。
 * V6 expandGroupsToLevel 之 k 為 ≥ 0 之整數(含十進位整數字串): 見 unit-group-component.test.mjs; 本檔補 deleteElements 與 expandSubflow(opt.fit) 之 opt / target 讀取。
 * V7 Controls 選單設定: 只讀 menu 之自有屬性; 數值鍵為有效數字(含數字字串)。
 * V8 snapshotDeep: 循環參照 / BigInt 時拋固定詞彙之明確訊息(含呼叫方法名, 不含資料內容)。
 * V9 elementId / groupModel: 元素與群組須為一般物件(wsemi isPlainObj; 陣列、函數、類別實例視為無效)。
 * V10 字級與 zIndex 之數值: groupModel 之標題字級(> 0)、subflowScene 之節點 zIndex、ConnSettingsForm 草稿座標、edgePath 之取直長度皆以 isenum 檢測。
 * 每條斷言對應上列一句; 新舊版對照見 sgud 之 R 條目與先紅後綠紀錄。
 */
import { mount } from '@vue/test-utils'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import WFlowVue from '../src/components/WFlowVue.vue'
import NodeSettingsForm from '../src/components/ui/NodeSettingsForm.vue'
import ConnSettingsForm from '../src/components/ui/ConnSettingsForm.vue'
import Controls from '../src/components/ui/Controls.vue'
import * as SF from '../src/components/mixins/settingsForm.mjs'
import * as ES from '../src/js/edgeStyle.mjs'
import { parseWaypoints, getPathFunction, getPathPolyline, getBezierPath } from '../src/js/edgePath.mjs'
import { resolveLineStyle, resolveMarker, MARKER_SIZE_DEFAULT, MARKER_SIZE_MAX, MARKER_SIZE_MIN } from '../src/js/edgeMarker.mjs'
import * as NS from '../src/js/nodeStyle.mjs'
import { snapshotDeep } from '../src/js/graphMutation.mjs'
import { effectiveElements, hasId, indexById } from '../src/js/elementId.mjs'
import { buildGroupModel, estimateTextWidth, groupTabMetrics } from '../src/js/groupModel.mjs'
import { buildSubflowScene, subflowNodeZ, subflowLayerZ } from '../src/js/subflowScene.mjs'
import { buildSubflowTree } from '../src/js/subflowTree.mjs'

const tick = async (w, n = 3) => {
    for (let i = 0; i < n; i++) await w.vm.$nextTick()
}
//類別實例(非一般物件): 自有屬性一律不讀
class Inst {
    constructor(o) {
        Object.assign(this, o)
    }
}
//安全標籤(Symbol / Proxy 等不可序列化之值不拋錯)
const lab = (v) => {
    try {
        return typeof v === 'function' ? 'fn' : (typeof v === 'symbol' ? 'symbol' : JSON.stringify(v))
    }
    catch (e) {
        return String(typeof v)
    }
}

//表單夾具(同 unit-WFlowVue-features): 字級 1..72
const defNode = {
    shape: 'rectangle', width: 100, height: 40, fontSize: 12, fontSizeMin: 1, fontSizeMax: 72,
    fontColor: '#333333', faceColor: '#ffffff', edgeColor: '#bbbbbb', edgeWidth: 1, popupDirection: 'right',
    handleFaceColor: '#555555', handleEdgeColor: '#ffffff', handleEdgeWidth: 1, handleSize: 10,
}
const defConn = {
    type: 'bezier', fontSize: 10, fontSizeMin: 1, fontSizeMax: 72, fontColor: '#333333', edgeColor: '#b1b1b1', edgeWidth: 1,
    edgeDasharray: '', fromPosition: 'bottom', toPosition: 'top',
    markerFrom: '', markerFromSize: 10, markerFromFaceColor: '', markerTo: '', markerToSize: 10, markerToFaceColor: '',
    animated: false, defOffset: 24, popupDirection: 'right',
}
const nodeForm = () => mount(NodeSettingsForm, { propsData: { node: { id: '1', name: 'T', shape: 'rectangle', fontSize: 14, edgeWidth: 2 }, defNode } })
const connForm = (ov) => mount(ConnSettingsForm, { propsData: { conn: { id: 'e1', from: '1', to: '2', name: 'C', type: 'bezier', markerTo: 'arrow', points: [[10, 20], [30, 40]], ...(ov || {}) }, defConn } })

//----------------------------------------------------------------------------------------------------
// V1 表單數值輸入
//----------------------------------------------------------------------------------------------------
describe('V1 表單數值輸入(parseNumberInput 及其六個站點)', () => {
    //無效輸入: 一律忽略(不 emit)。'0x10'(舊版得 16)、'Infinity'(舊版夾至上限)、' '(座標舊版得 0)為修前行為不同者
    const BAD = ['', ' ', 'abc', '0x10', '0b11', 'Infinity', '-Infinity', '1e999', '1,5', '1 2', null, undefined, true, false, NaN, Infinity, [], {}]
    //六個站點: [標籤, 掛載, 呼叫(w, val), 預期之 emit 鍵, 一個有效輸入與其取值]
    const SITES = [
        ['Node.onFontSizeInput', nodeForm, (w, v) => w.vm.onFontSizeInput(v), 'fontSize', ['20', 20]],
        ['Conn.onFontSizeInput', connForm, (w, v) => w.vm.onFontSizeInput(v), 'fontSize', ['20', 20]],
        ['Node.onEdgeWidthInput', nodeForm, (w, v) => w.vm.onEdgeWidthInput(v), 'edgeWidth', ['3', 3]],
        ['Conn.onEdgeWidthInput', connForm, (w, v) => w.vm.onEdgeWidthInput(v), 'edgeWidth', ['3', 3]],
        ['Conn.onMarkerSizeInput', connForm, (w, v) => w.vm.onMarkerSizeInput('markerToSize', v), 'markerToSize', ['12', 12]],
        ['Conn.onWaypointInput', connForm, (w, v) => w.vm.onWaypointInput(0, 0, v), 'points', ['7', 7]],
    ]
    test.each(SITES)('%s: 無效輸入一律忽略(不 emit)', (name, mk, call) => {
        for (const bad of BAD) {
            const w = mk()
            call(w, bad)
            expect([lab(bad), (w.emitted('update') || []).length]).toEqual([lab(bad), 0]) //[V1] 無效輸入不 emit
            w.destroy()
        }
    })
    test.each(SITES)('%s: 有效數字字串轉為 Number 採用', (name, mk, call, key, [inp, out]) => {
        const w = mk()
        call(w, inp)
        const ev = w.emitted('update')
        expect(ev).toHaveLength(1) //[V1] 有效輸入 emit 一次
        expect(ev[0][0]).toBe(key)
        if (key === 'points') expect(ev[0][1][0][0]).toBe(out) //座標: 第 0 點之 x
        else expect(ev[0][1]).toBe(out) //[V1] 取值為 Number
        w.destroy()
    })
    test('下界與上限: 字級 1..72、線寬 1..24、箭頭大小 MIN..MAX; 界外之下界忽略、上限夾取', () => {
        const run = (mk, call, key, lo, hi) => {
            const get = (v) => {
                const w = mk()
                call(w, v)
                const ev = w.emitted('update')
                w.destroy()
                return ev ? ev[0][1] : null
            }
            expect(get(String(lo - 1))).toBe(null) //[V1] 低於下界忽略
            expect(get(String(lo))).toBe(lo) //[V1] 下界本身採用
            expect(get(String(hi))).toBe(hi)
            expect(get(String(hi + 1))).toBe(hi) //[V1] 高於上限夾至上限
            expect(get(' ' + String(hi + 100) + ' ')).toBe(hi) //去頭尾空白
            return key
        }
        run(nodeForm, (w, v) => w.vm.onFontSizeInput(v), 'fontSize', 1, 72)
        run(nodeForm, (w, v) => w.vm.onEdgeWidthInput(v), 'edgeWidth', 1, 24)
        run(connForm, (w, v) => w.vm.onMarkerSizeInput('markerFromSize', v), 'markerFromSize', MARKER_SIZE_MIN, MARKER_SIZE_MAX)
    })
    test('轉折點座標不設界限: 負數與小數、科學記號皆採用', () => {
        const w = connForm()
        w.vm.onWaypointInput(1, 1, '-5.5')
        w.vm.onWaypointInput(1, 0, ' 1e1 ')
        const ev = w.emitted('update')
        expect(ev[0][1][1][1]).toBe(-5.5)
        expect(ev[1][1][1][0]).toBe(10)
        w.destroy()
    })
    test('parseNumberInput 本身: min / max 未給或無效即不設該側界限', () => {
        expect(typeof SF.parseNumberInput).toBe('function') //[V1] 單一來源已匯出
        expect(SF.parseNumberInput('5')).toBe(5)
        expect(SF.parseNumberInput('5', 6)).toBe(null)
        expect(SF.parseNumberInput('5', undefined, 3)).toBe(3)
        expect(SF.parseNumberInput('5', 'x', 'y')).toBe(5) //界限本身無效: 不設界限
        expect(SF.parseNumberInput('0x10', 1, 72)).toBe(null)
        expect(SF.parseNumberInput(0, 0)).toBe(0) //0 為有效值(舊版以 !val 排除之式不再適用)
    })
})

//----------------------------------------------------------------------------------------------------
// V2 parseWaypoints
//----------------------------------------------------------------------------------------------------
describe('V2 parseWaypoints(全專案唯一實作)', () => {
    test('edgeStyle 不再有第二份實作', () => {
        expect(ES.parseWaypoints).toBeUndefined() //[V2] 只有 edgePath 匯出
        expect(typeof parseWaypoints).toBe('function')
    })
    test('有效座標(數字、十進位數字字串; 陣列與物件兩種寫法)轉為 Number', () => {
        expect(parseWaypoints([[1, 2], { x: '3', y: ' 4 ' }, ['5.5', '1e1']])).toEqual([{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5.5, y: 10 }])
        expect(parseWaypoints([[0, 0]])).toEqual([{ x: 0, y: 0 }]) //0 為有效座標
    })
    //任一點之任一座標無效 → 整批無效(null)。修前: null / '' / true / [] 皆被 Number() 轉為 0 或 1 而採用, '0x10' 得 16
    const BADC = [null, undefined, '', ' ', 'abc', '0x10', 'Infinity', NaN, Infinity, true, false, [], {}, [1], () => 1]
    test.each([['陣列寫法 x', (c) => [[c, 1]]], ['陣列寫法 y', (c) => [[1, c]]], ['物件寫法 x', (c) => [{ x: c, y: 1 }]], ['物件寫法 y', (c) => [{ x: 1, y: c }]]])(
        '無效座標(%s): 整批 null', (name, mk) => {
            for (const bad of BADC) expect([lab(bad), parseWaypoints(mk(bad))]).toEqual([lab(bad), null]) //[V2] 無效座標整批 null
        })
    test('整批: 前面之點皆有效、其後之點含無效座標 → 整批 null(不保留前面之點)', () => {
        expect(parseWaypoints([[1, 2], [3, 4], [5, null]])).toBeNull()
        expect(parseWaypoints([[1, 2], { x: 3 }])).toBeNull() //缺 y
        expect(parseWaypoints([[1, 2], [3]])).toBeNull() //陣列長度不足
        expect(parseWaypoints([[1, 2], 'ab'])).toBeNull()
    })
    test('空 / 非陣列 → null', () => {
        for (const v of [[], 'nope', null, undefined, 3, {}]) expect(parseWaypoints(v)).toBeNull()
    })
    //四個路徑函式與折線函式之接線(單一包裝套到 N 個呼叫點): 無效座標之轉折點與未給轉折點之結果逐字相同
    const P = { sourceX: 100, sourceY: 20, sourcePosition: 'right', targetX: 300, targetY: 220, targetPosition: 'left' }
    test.each(['bezier', 'straight', 'step', 'smoothstep'])('路徑函式 %s: 無效轉折點回退自動路由(與未給相同)', (type) => {
        const fn = getPathFunction(type)
        const plain = fn({ ...P })
        for (const bad of [null, '', true, [], '0x10']) {
            expect([lab(bad), fn({ ...P, points: [[bad, 5]] })]).toEqual([lab(bad), plain]) //[V2] 無效座標回退自動路由
        }
        //前提: 有效轉折點確實改變路徑(否則上列相等無鑑別力)
        expect(fn({ ...P, points: [[150, 5]] })).not.toEqual(plain)
        //數字字串與數字同結果
        expect(fn({ ...P, points: [['150', '5']] })).toEqual(fn({ ...P, points: [[150, 5]] }))
    })
    test.each(['bezier', 'straight', 'step', 'smoothstep'])('getPathPolyline %s: 無效轉折點回退自動路由', (type) => {
        const plain = getPathPolyline(type, { ...P })
        expect(getPathPolyline(type, { ...P, points: [[null, 5]] })).toEqual(plain)
        expect(getPathPolyline(type, { ...P, points: [[150, 5]] })).not.toEqual(plain) //前提
        expect(getPathPolyline(type, { ...P, points: [['0x10', 5]] })).toEqual(plain) //'0x10' 舊版得 16
    })
    //渲染接線(EdgeWrapper 經 parseWaypoints): 實際掛載
    const mountEdge = (points) => {
        const conn = { id: 'e1', from: 'a', to: 'b', name: 'E1', type: 'step', ...(points !== undefined ? { points } : {}) }
        return mount(WFlowVue, {
            propsData: { opt: { width: 800, height: 600, fitViewOnInit: false, nodes: [
                { id: 'a', name: 'A', position: { x: 0, y: 0 }, width: 100, height: 40 },
                { id: 'b', name: 'B', position: { x: 300, y: 200 }, width: 100, height: 40 },
            ], conns: [conn] } },
            attachTo: document.body,
        })
    }
    const visD = (w) => w.find('.vue-flow__edge[data-id="e1"] path:not(.vue-flow__edge-interaction)').attributes('d')
    test('EdgeWrapper(實際掛載): 無效座標之轉折點畫出與未給相同之路徑; 有效者(含數字字串)改變路徑', async () => {
        const w0 = mountEdge()
        const w1 = mountEdge([[null, 5]])
        const w2 = mountEdge([['0x10', 5]])
        const w3 = mountEdge([['250', '150']])
        const w4 = mountEdge([[250, 150]])
        for (const w of [w0, w1, w2, w3, w4]) await tick(w)
        expect(visD(w1)).toBe(visD(w0)) //[V2] null 座標回退
        expect(visD(w2)).toBe(visD(w0)) //[V2] '0x10' 回退
        expect(visD(w4)).not.toBe(visD(w0)) //前提: 有效轉折點確實改變路徑
        expect(visD(w3)).toBe(visD(w4)) //數字字串同數字
        for (const w of [w0, w1, w2, w3, w4]) w.destroy()
    })
})

//----------------------------------------------------------------------------------------------------
// V3 edgeMarker
//----------------------------------------------------------------------------------------------------
describe('V3 edgeMarker 線寬與箭頭大小', () => {
    //conn.edgeWidth 無效 → 落回 defConn(5); 兩層皆無效 → 1。修前: '' / ' ' / [] 得 0, '0x10' 得 16, true 得 1(不落回 defConn)
    const BADW = [null, undefined, '', ' ', 'abc', '0x10', 'Infinity', NaN, Infinity, -1, '-1', true, false, [], {}]
    test('線寬: conn 無效落回 defConn; 兩層皆無效回 1', () => {
        for (const bad of BADW) {
            expect([lab(bad), resolveLineStyle({ edgeWidth: bad }, { edgeWidth: 5 }).width]).toEqual([lab(bad), 5]) //[V3] conn 無效落回 defConn
            expect(resolveLineStyle({ edgeWidth: bad }, { edgeWidth: bad }).width).toBe(1)
            expect(resolveLineStyle({ edgeWidth: 3 }, { edgeWidth: bad }).width).toBe(3) //conn 有效即用之, defConn 之無效值不影響
        }
        expect(resolveLineStyle({}, {}).width).toBe(1)
        expect(resolveLineStyle(null, null).width).toBe(1)
    })
    test('線寬: 0 合法(不正規化成 1); 數字字串轉 Number; 空白去除', () => {
        expect(resolveLineStyle({ edgeWidth: 0 }, { edgeWidth: 5 }).width).toBe(0)
        expect(resolveLineStyle({ edgeWidth: '0' }, { edgeWidth: 5 }).width).toBe(0)
        expect(resolveLineStyle({ edgeWidth: '2.5' }, {}).width).toBe(2.5)
        expect(resolveLineStyle({ edgeWidth: ' 4 ' }, {}).width).toBe(4)
        expect(resolveLineStyle({}, { edgeWidth: '3' }).width).toBe(3)
    })
    //箭頭大小: 無效 → 預設 10(修前: true 得 MIN 4、[] / ' ' 得 4、'0x10' 得 16); 有效夾在 MIN..MAX
    test('箭頭大小(markerToSize / markerFromSize 兩端): 無效取預設, 有效夾在 MIN..MAX', () => {
        for (const bad of [' ', 'abc', '0x10', 'Infinity', NaN, Infinity, true, false, [], {}]) {
            expect([lab(bad), resolveMarker({ markerTo: 'arrow', markerToSize: bad }, {}, 'to').size]).toEqual([lab(bad), MARKER_SIZE_DEFAULT]) //[V3] 無效取預設
            expect(resolveMarker({ markerFrom: 'arrow', markerFromSize: bad }, {}, 'from').size).toBe(MARKER_SIZE_DEFAULT)
        }
        const s = (v) => resolveMarker({ markerTo: 'arrow', markerToSize: v }, {}, 'to').size
        expect(s('20')).toBe(20)
        expect(s(1)).toBe(MARKER_SIZE_MIN)
        expect(s(999)).toBe(MARKER_SIZE_MAX)
        expect(s(' 12 ')).toBe(12)
    })
    test('箭頭大小: 未給(undefined / null / "")落回 defConn 之值(pick 之既有語意不變)', () => {
        for (const v of [undefined, null, '']) {
            expect(resolveMarker({ markerTo: 'arrow', markerToSize: v }, { markerToSize: 18 }, 'to').size).toBe(18)
        }
    })
})

//----------------------------------------------------------------------------------------------------
// V4 nodeStyle
//----------------------------------------------------------------------------------------------------
describe('V4 節點外框寬(nodeEdgeWidth / nodeBorderWidth / handlePlacementStyle)', () => {
    //node.edgeWidth 無效 → 落回 defNode(4); 兩層皆無效 → undefined(nodeBorderWidth 取 1)。修前: null / '' / 'abc' 得 0, -3 得 -3, true 得 1, '0x10' 得 16
    const BAD = [null, '', ' ', 'abc', '0x10', -3, '-3', true, false, [], {}, NaN, Infinity]
    test('nodeEdgeWidth: node 無效落回 defNode, 兩層皆無效回 undefined', () => {
        expect(typeof NS.nodeEdgeWidth).toBe('function')
        for (const bad of BAD) {
            expect([lab(bad), NS.nodeEdgeWidth({ edgeWidth: bad }, { edgeWidth: 4 })]).toEqual([lab(bad), 4]) //[V4] node 無效落回 defNode
            expect(NS.nodeEdgeWidth({ edgeWidth: bad }, { edgeWidth: bad })).toBeUndefined()
        }
        expect(NS.nodeEdgeWidth({}, {})).toBeUndefined()
        expect(NS.nodeEdgeWidth(null, null)).toBeUndefined()
        expect(NS.nodeEdgeWidth({ edgeWidth: 0 }, { edgeWidth: 4 })).toBe(0) //0 合法
        expect(NS.nodeEdgeWidth({ edgeWidth: '3' }, { edgeWidth: 4 })).toBe(3)
        expect(NS.nodeEdgeWidth({}, { edgeWidth: ' 2 ' })).toBe(2)
    })
    test('nodeBorderWidth: SVG 形狀為 0; 其餘取 nodeEdgeWidth, 皆未給為 1', () => {
        for (const bad of BAD) expect(NS.nodeBorderWidth({ edgeWidth: bad }, { edgeWidth: 4 })).toBe(4)
        expect(NS.nodeBorderWidth({ edgeWidth: 'abc' }, {})).toBe(1)
        expect(NS.nodeBorderWidth({}, {})).toBe(1)
        expect(NS.nodeBorderWidth({ edgeWidth: 0 }, {})).toBe(0)
        expect(NS.nodeBorderWidth({ shape: 'diamond', edgeWidth: 5 }, {})).toBe(0) //SVG 形狀(既有語意)
    })
    test('handlePlacementStyle: 外框寬無效以 0 計(修前 true 得 1、"0x10" 得 16、負數照用)', () => {
        const at = (b) => NS.handlePlacementStyle('rectangle', 'right', b)
        const zero = at(0)
        for (const bad of [undefined, null, '', ' ', 'abc', '0x10', true, -2, '-2', [], {}, NaN, Infinity]) expect([lab(bad), at(bad)]).toEqual([lab(bad), zero]) //[V4] 外框寬無效以 0 計
        expect(at('3')).toEqual(at(3)) //數字字串同數字
        expect(at(3)).not.toEqual(zero) //前提: 有效外框寬確實改變位置
    })
    //渲染接線: NodeWrapper 之 CSS 外框寬與把手外推取同一值(實際掛載)
    const mountNode = (ov, defOv) => mount(WFlowVue, {
        propsData: { opt: { width: 800, height: 600, fitViewOnInit: false, ...(defOv || {}), nodes: [
            { id: 'a', name: 'A', position: { x: 10, y: 10 }, width: 100, height: 40, ...ov },
        ], conns: [] } },
        attachTo: document.body,
    })
    const styleOf = (w) => w.find('.vue-flow__node[data-id="a"]').attributes('style') || ''
    test('NodeWrapper: node.edgeWidth 無效落回 defNodeEdgeWidth(CSS border-width 與 --vf-node-ew); 有效(含數字字串)採用', async () => {
        const wBad = mountNode({ edgeWidth: 'abc' }, { defNodeEdgeWidth: 4 })
        const wNull = mountNode({ edgeWidth: null }, { defNodeEdgeWidth: 4 })
        const wHex = mountNode({ edgeWidth: '0x10' }, { defNodeEdgeWidth: 4 })
        const wStr = mountNode({ edgeWidth: '3' }, { defNodeEdgeWidth: 4 })
        const wZero = mountNode({ edgeWidth: 0 }, { defNodeEdgeWidth: 4 })
        for (const w of [wBad, wNull, wHex, wStr, wZero]) await tick(w)
        for (const w of [wBad, wNull, wHex]) {
            expect(styleOf(w)).toContain('border-width: 4px') //[V4] 無效值落回 defNode
            expect(styleOf(w)).toContain('--vf-node-ew: 4px')
        }
        expect(styleOf(wStr)).toContain('border-width: 3px')
        expect(styleOf(wStr)).toContain('--vf-node-ew: 3px')
        expect(styleOf(wZero)).toContain('border-width: 0px') //0 合法
        for (const w of [wBad, wNull, wHex, wStr, wZero]) w.destroy()
    })
    //SVG 形狀(菱形 / 橢圓 / 三角形)之外框由 NodeFace 以 stroke-width 繪製, 與其餘形狀之 CSS 外框同取 nodeEdgeWidth(同一鍵單一解讀; 修前直接把 node.edgeWidth 原值交給 SVG 屬性)
    test('NodeFace: SVG 形狀之 stroke-width 與 nodeEdgeWidth 同值(無效落回 defNodeEdgeWidth, 兩層皆無效為 1; 有效含數字字串採用)', async () => {
        const strokeOf = async (shape, ov, defOv) => {
            const w = mountNode({ shape, ...ov }, defOv)
            await tick(w)
            const el = w.find('.vue-flow__node[data-id="a"] svg polygon, .vue-flow__node[data-id="a"] svg ellipse')
            expect(el.exists()).toBe(true)
            const v = el.attributes('stroke-width')
            w.destroy()
            return v
        }
        for (const shape of ['diamond', 'ellipse', 'triangle-up']) {
            for (const bad of ['abc', '0x10', null, -3, true, '']) {
                expect([shape, lab(bad), await strokeOf(shape, { edgeWidth: bad }, { defNodeEdgeWidth: 4 })]).toEqual([shape, lab(bad), '4']) //[V4] 無效落回 defNode
            }
            expect(await strokeOf(shape, { edgeWidth: 'abc' }, {})).toBe('1') //兩層皆無效 → 1
            expect(await strokeOf(shape, { edgeWidth: '3' }, { defNodeEdgeWidth: 4 })).toBe('3') //數字字串採用
            expect(await strokeOf(shape, { edgeWidth: 0 }, { defNodeEdgeWidth: 4 })).toBe('0') //0 合法
            expect(await strokeOf(shape, {}, { defNodeEdgeWidth: 4 })).toBe('4')
        }
    })
})

//----------------------------------------------------------------------------------------------------
// V5 panToNode
//----------------------------------------------------------------------------------------------------
describe('V5 panToNode(zoom / duration / opt 之讀取)', () => {
    let rafQ = []
    let rafId = 0
    let origRaf, origCaf
    beforeEach(() => {
        getOptReader.resetWarned()
        origRaf = global.requestAnimationFrame
        origCaf = global.cancelAnimationFrame
        rafQ = []
        rafId = 0
        global.requestAnimationFrame = (cb) => {
            const id = ++rafId
            rafQ.push({ id, cb })
            return id
        }
        global.cancelAnimationFrame = (id) => {
            rafQ = rafQ.filter(f => f.id !== id)
        }
    })
    afterEach(() => {
        global.requestAnimationFrame = origRaf
        global.cancelAnimationFrame = origCaf
    })
    const frame = (ts) => {
        const f = rafQ.shift()
        if (!f) throw new Error('沒有待執行之動畫幀')
        f.cb(ts)
    }
    //節點 n1: 中心 (150, 220); 容器 800 × 600 → 置中之視口 x = 400 − 150·zoom, y = 300 − 220·zoom(獨立於 computeCenterView 之手算)
    const mountFlow = () => mount(WFlowVue, {
        propsData: { opt: { width: 800, height: 600, fitViewOnInit: false, nodes: [
            { id: 'n1', name: 'N1', position: { x: 100, y: 200 }, width: 100, height: 40 },
        ], conns: [] } },
        attachTo: document.body,
    })
    const centered = (zoom) => ({ x: 400 - 150 * zoom, y: 300 - 220 * zoom, zoom })
    const same = (a, b) => {
        expect(a.x).toBeCloseTo(b.x, 9)
        expect(a.y).toBeCloseTo(b.y, 9)
        expect(a.zoom).toBeCloseTo(b.zoom, 9)
    }
    const vp = (w) => ({ ...w.vm.viewport })

    //zoom 無效 → 取目前視口之 zoom(1.3)。修前: null / true / [] / 0 / NaN / 'abc' 之 zoom 直接進 computeCenterView
    const BADZ = [null, '', ' ', 'abc', '0x10', 'Infinity', NaN, Infinity, 0, '0', -1, true, false, [], {}]
    test('zoom 無效: 取目前視口之 zoom', async () => {
        for (const bad of BADZ) {
            const w = mountFlow()
            await tick(w)
            w.vm.setViewport({ x: 7, y: 9, zoom: 1.3 })
            expect(w.vm.panToNode('n1', { zoom: bad, duration: 0 })).toBe(true)
            expect({ in: lab(bad), vp: vp(w) }).toEqual({ in: lab(bad), vp: expect.objectContaining({ zoom: 1.3 }) }) //[V5] zoom 無效取目前視口之 zoom(以輸入標籤定位失敗者)
            same(vp(w), centered(1.3))
            w.destroy()
        }
    })
    test('zoom 有效(含數字字串)採用', async () => {
        for (const [inp, z] of [[2, 2], ['2', 2], [' 1.5 ', 1.5], [0.5, 0.5]]) {
            const w = mountFlow()
            await tick(w)
            w.vm.panToNode('n1', { zoom: inp, duration: 0 })
            same(vp(w), centered(z)) //[V5] zoom 為 > 0 之有效數字
            w.destroy()
        }
    })
    //duration 無效 → 400: 起點 (0,0,1)、目標 (250, 80, 1); 動畫進行至一半(ts 0 起算 200ms)時視口在中點
    //修前: Infinity 之 t 恆為 0(動畫永不結束); NaN / null / 負數 / '' 即刻完成; true 於 1ms 完成; '0x10' 以 16ms 完成
    const BADD = [Infinity, -Infinity, NaN, null, -1, '-1', '', ' ', 'abc', '0x10', 'Infinity', true, false, [], {}, 2147483648, 3e9]
    test('duration 無效: 取 400 毫秒(動畫行進至一半時視口在中點, 400 時結束且不再排幀)', async () => {
        for (const bad of BADD) {
            const w = mountFlow()
            await tick(w)
            w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
            expect(w.vm.panToNode('n1', { duration: bad })).toBe(true)
            expect([lab(bad), rafQ.length]).toEqual([lab(bad), 1]) //[V5] 以動畫進行(未即刻完成)
            frame(0)
            frame(200)
            same(vp(w), { x: 125, y: 40, zoom: 1 }) //[V5] 400ms 之一半(緩動 easeInOutCubic(0.5) = 0.5)
            frame(400)
            same(vp(w), { x: 250, y: 80, zoom: 1 }) //[V5] 400ms 結束於目標
            expect(rafQ).toHaveLength(0) //[V5] 動畫結束(Infinity 不致永不結束)
            w.destroy()
        }
    })
    test('duration 未給: 預設 400(與無效者同)', async () => {
        const w = mountFlow()
        await tick(w)
        w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
        w.vm.panToNode('n1')
        frame(0)
        frame(200)
        same(vp(w), { x: 125, y: 40, zoom: 1 })
        w.destroy()
    })
    test('duration 有效: 0 與 "0" 即刻; 數字字串、上限 2147483647 採用', async () => {
        for (const d of [0, '0', ' 0 ']) {
            const w = mountFlow()
            await tick(w)
            w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
            w.vm.panToNode('n1', { duration: d })
            expect(rafQ).toHaveLength(0) //[V5] 0 即刻完成
            same(vp(w), { x: 250, y: 80, zoom: 1 })
            w.destroy()
        }
        for (const d of [200, '200', ' 200 ']) {
            const w = mountFlow()
            await tick(w)
            w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
            w.vm.panToNode('n1', { duration: d })
            frame(0)
            frame(100)
            same(vp(w), { x: 125, y: 40, zoom: 1 }) //[V5] duration 200 之一半
            w.destroy()
        }
        const w = mountFlow()
        await tick(w)
        w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
        w.vm.panToNode('n1', { duration: 2147483647 })
        frame(0)
        frame(2147483647 / 2)
        same(vp(w), { x: 125, y: 40, zoom: 1 }) //[V5] 上限值採用(非 400)
        w.destroy()
    })
    test('opt 為類別實例或繼承之鍵: 視為未給(取目前 zoom、400ms)', async () => {
        for (const o of [new Inst({ zoom: 2, duration: 0 }), Object.create({ zoom: 2, duration: 0 }), [], () => 1, 'str', 5]) {
            const w = mountFlow()
            await tick(w)
            w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
            expect(w.vm.panToNode('n1', o)).toBe(true)
            expect(rafQ).toHaveLength(1) //[V5] duration 0 未被讀到, 仍為動畫
            frame(0)
            frame(400)
            same(vp(w), centered(1)) //[V5] zoom 2 未被讀到
            expect(rafQ).toHaveLength(0)
            w.destroy()
        }
    })
    test('opt.openPopup 須為布林 true(其餘不開); 非一般物件之 opt 不讀', async () => {
        const w = mountFlow()
        await tick(w)
        const spy = jest.spyOn(w.vm, 'openNodeInfoPopup').mockImplementation(() => true)
        for (const v of ['true', 1, {}, null]) {
            w.vm.panToNode('n1', { duration: 0, openPopup: v })
            await tick(w)
        }
        w.vm.panToNode('n1', new Inst({ duration: 0, openPopup: true }))
        await tick(w)
        expect(spy).not.toHaveBeenCalled() //[V5] 非 true 不開
        w.vm.panToNode('n1', { duration: 0, openPopup: true })
        await tick(w)
        expect(spy).toHaveBeenCalledTimes(1)
        w.destroy()
    })
    test('opt.debug 為 true: 無效鍵經 opt.funLog 警告一次, 訊息不含傳入之值', async () => {
        const w = mountFlow()
        await tick(w)
        const msgs = []
        w.vm.panToNode('n1', { debug: true, funLog: (m) => msgs.push(m), zoom: 'abc-secret', duration: 0 })
        expect(msgs).toHaveLength(1)
        expect(msgs[0]).toMatch(/^\[w-flow-vue panToNode\] invalid opt\.zoom: must be a positive number, using default /) //[V5] 警告指出方法與鍵
        expect(msgs.join('\n')).not.toMatch(/secret/) //[V5] 不含傳入之值
        w.destroy()
    })
    test('nodeId 不存在: 回 false 且不動視口', async () => {
        const w = mountFlow()
        await tick(w)
        w.vm.setViewport({ x: 3, y: 4, zoom: 1.1 })
        expect(w.vm.panToNode('nope', { duration: 0 })).toBe(false)
        same(vp(w), { x: 3, y: 4, zoom: 1.1 })
        w.destroy()
    })
})

//----------------------------------------------------------------------------------------------------
// V6 deleteElements / expandSubflow 之 opt 讀取
//----------------------------------------------------------------------------------------------------
describe('V6 deleteElements 與 expandSubflow(opt.fit)之 opt 讀取', () => {
    const nodes = () => [
        { id: 'a', name: 'A', position: { x: 0, y: 0 }, width: 100, height: 40 },
        { id: 'b', name: 'B', position: { x: 300, y: 0 }, width: 100, height: 40 },
        { id: 'c', name: 'C', position: { x: 600, y: 0 }, width: 100, height: 40 },
    ]
    const conns = () => [{ id: 'ab', from: 'a', to: 'b', name: 'AB' }, { id: 'bc', from: 'b', to: 'c', name: 'BC' }]
    const mountDel = (extra) => {
        const funConfirmDeleting = jest.fn(async () => true)
        const w = mount(WFlowVue, {
            propsData: { opt: { width: 800, height: 600, fitViewOnInit: false, nodes: nodes(), conns: conns(), funConfirmDeleting, ...(extra || {}) } },
            attachTo: document.body,
        })
        return { w, funConfirmDeleting }
    }
    test('target 為類別實例或繼承之鍵: nodeIds / connIds 視為空 → ok:false reason empty', async () => {
        for (const t of [new Inst({ nodeIds: ['a'] }), Object.create({ nodeIds: ['a'] }), [], () => 1, 'a', null, undefined]) {
            const { w } = mountDel()
            await tick(w)
            const r = await w.vm.deleteElements(t, { confirm: false })
            expect(r).toEqual({ ok: false, reason: 'empty' }) //[V6] 非一般物件之 target 讀不到 nodeIds
            expect(w.vm.getFlowData().nodes.map(n => n.id)).toEqual(['a', 'b', 'c']) //未刪
            w.destroy()
        }
    })
    test('nodeIds / connIds 非陣列視為空; 一般物件正常刪除', async () => {
        const { w } = mountDel()
        await tick(w)
        expect(await w.vm.deleteElements({ nodeIds: 'a', connIds: 5 }, { confirm: false })).toEqual({ ok: false, reason: 'empty' })
        const r = await w.vm.deleteElements({ nodeIds: ['c'] }, { confirm: false })
        expect(r.ok).toBe(true)
        expect(w.vm.getFlowData().nodes.map(n => n.id)).toEqual(['a', 'b'])
        w.destroy()
    })
    test('opt.confirm 須為布林: false 不經閘門; 其餘(含 "false" / 0 / null)經閘門; opt 為類別實例時 confirm:false 不被讀到(經閘門)', async () => {
        const gateCalls = async (opt) => {
            const { w, funConfirmDeleting } = mountDel()
            await tick(w)
            await w.vm.deleteElements({ connIds: ['ab'] }, opt)
            const n = funConfirmDeleting.mock.calls.length
            w.destroy()
            return n
        }
        expect(await gateCalls({ confirm: false })).toBe(0) //[V6] 布林 false 不經閘門
        expect(await gateCalls({ confirm: true })).toBe(1)
        for (const v of ['false', 0, null, '', [], {}]) expect(await gateCalls({ confirm: v })).toBe(1) //[V6] 非布林視為未給(預設 true)
        expect(await gateCalls(new Inst({ confirm: false }))).toBe(1) //[V6] 類別實例之 opt 不讀
        expect(await gateCalls(Object.create({ confirm: false }))).toBe(1) //[V6] 繼承之鍵不讀
    })
    test('opt.from 須為非空字串(預設 api): 事件 elements-deleted 之 from; 類別實例之 opt 不讀', async () => {
        const fromOf = async (opt) => {
            const { w } = mountDel()
            await tick(w)
            await w.vm.deleteElements({ connIds: ['ab'] }, { confirm: false, ...(opt || {}) })
            const ev = w.emitted('elements-deleted')
            w.destroy()
            return ev[0][0].from
        }
        expect(await fromOf({ from: 'host-x' })).toBe('host-x')
        for (const v of ['', 5, null, true, [], {}]) expect(await fromOf({ from: v })).toBe('api') //[V6] 非空字串以外取預設
        const { w } = mountDel()
        await tick(w)
        await w.vm.deleteElements({ connIds: ['bc'] }, new Inst({ from: 'inst-x' }))
        expect(w.emitted('elements-deleted')[0][0].from).toBe('api') //[V6] 類別實例不讀(此時 confirm 預設 true, 閘門恆通過)
        w.destroy()
    })
    //子流程: A 之子 A1; expandSubflow('A', opt) 之 opt.fit
    const mountSub = () => mount(WFlowVue, {
        propsData: { opt: { width: 800, height: 600, fitViewOnInit: false, nodes: [
            { id: 'A', name: 'A', position: { x: 10, y: 20 }, width: 100, height: 40 },
            { id: 'A1', name: 'A1', position: { x: 0, y: 0 }, width: 100, height: 40, parent: 'A' },
        ], conns: [] } },
        attachTo: document.body,
    })
    test('expandSubflow opt.fit: 須為布林 true 才 fitView; 類別實例 / 繼承 / 非布林皆不 fit', async () => {
        const fitCount = async (opt) => {
            const w = mountSub()
            await tick(w)
            const spy = jest.spyOn(w.vm, 'fitView')
            expect(w.vm.expandSubflow('A', opt)).toBe(true)
            await tick(w, 4)
            const n = spy.mock.calls.length
            w.destroy()
            return n
        }
        expect(await fitCount({ fit: true })).toBe(1) //[V6] 布林 true 才 fit
        expect(await fitCount({ fit: false })).toBe(0)
        expect(await fitCount(undefined)).toBe(0)
        for (const v of ['true', 1, {}, null, []]) expect(await fitCount({ fit: v })).toBe(0)
        expect(await fitCount(new Inst({ fit: true }))).toBe(0) //[V6] 類別實例之 opt 不讀(修前 typeof object 即讀)
        expect(await fitCount(Object.create({ fit: true }))).toBe(0)
        expect(await fitCount([])).toBe(0)
    })
})

//----------------------------------------------------------------------------------------------------
// V7 Controls
//----------------------------------------------------------------------------------------------------
describe('V7 Controls 選單設定', () => {
    const cfgOf = (menu) => {
        const w = mount(Controls, { propsData: { menu }, attachTo: document.body })
        const c = w.vm.cfg
        w.destroy()
        return c
    }
    const DEF = cfgOf({})
    test('數值鍵: 有效數字(含數字字串)採用, 無效取預設(修前數字字串被拒; true / " " 之判定不同)', () => {
        expect(DEF.menuIconSize).toBe(22) //前提: 預設值
        expect(cfgOf({ menuIconSize: 30 }).menuIconSize).toBe(30)
        expect(cfgOf({ menuIconSize: '30' }).menuIconSize).toBe(30) //[V7] 數字字串採用(Number)
        expect(cfgOf({ menuIconSize: ' 31 ' }).menuIconSize).toBe(31)
        for (const bad of ['', ' ', 'abc', '0x10', 'Infinity', NaN, Infinity, true, false, null, [], {}]) {
            expect([lab(bad), cfgOf({ menuIconSize: bad }).menuIconSize]).toEqual([lab(bad), 22]) //[V7] 無效取預設
        }
        expect(cfgOf({ menuYShift: '12' }).menuYShift).toBe(12)
    })
    test('字串鍵須非空字串、布林鍵須為布林', () => {
        expect(cfgOf({ menuIconColor: '#123456' }).menuIconColor).toBe('#123456')
        for (const bad of ['', 5, true, null, [], {}]) expect(cfgOf({ menuIconColor: bad }).menuIconColor).toBe(DEF.menuIconColor)
        expect(cfgOf({ menuShadow: false }).menuShadow).toBe(false)
        for (const bad of ['false', 0, 1, '', null, [], {}]) expect(cfgOf({ menuShadow: bad }).menuShadow).toBe(DEF.menuShadow)
    })
    test('menu 為類別實例、繼承之鍵: 整份視為未給(全取預設)', () => {
        const o = { menuIconSize: 40, menuIconColor: '#abcdef', menuShadow: false, menuPosition: 'bottom-right' }
        expect(cfgOf(new Inst(o))).toEqual(DEF) //[V7] 類別實例之自有屬性不讀
        expect(cfgOf(Object.create(o))).toEqual(DEF) //[V7] 繼承之鍵不讀
        expect(cfgOf(o).menuPosition).toBe('bottom-right') //前提: 一般物件照讀
    })
    test('useSetting 初值同取 menu.useSetting(布林)', () => {
        const w = mount(Controls, { propsData: { menu: { useSetting: false } }, attachTo: document.body })
        expect(w.vm.useSetting).toBe(false)
        w.destroy()
        const w2 = mount(Controls, { propsData: { menu: new Inst({ useSetting: false }) }, attachTo: document.body })
        expect(w2.vm.useSetting).toBe(true) //類別實例不讀 → 預設 true
        w2.destroy()
    })
})

//----------------------------------------------------------------------------------------------------
// V8 snapshotDeep
//----------------------------------------------------------------------------------------------------
describe('V8 snapshotDeep 之錯誤訊息', () => {
    const circ = () => {
        const a = { id: 'a', secret: 'top-secret-xyz' }
        a.self = a
        return a
    }
    test('循環參照: 拋固定詞彙之訊息(含呼叫方法名, 不含資料內容與原錯誤文字)', () => {
        let err
        try {
            snapshotDeep(circ(), 'getFlowData')
        }
        catch (e) {
            err = e
        }
        expect(err).toBeInstanceOf(Error)
        expect(err.message).toBe('getFlowData: cannot copy the data as JSON (it contains a circular reference or a BigInt); remove it from nodes / conns before calling') //[V8]
        expect(err.message).not.toMatch(/secret|Converting circular/)
    })
    test('BigInt: 同上; what 未給取 snapshotDeep', () => {
        expect(() => snapshotDeep({ n: 10n })).toThrow(/^snapshotDeep: cannot copy the data as JSON/)
        expect(() => snapshotDeep(circ(), '')).toThrow(/^snapshotDeep: /)
        expect(() => snapshotDeep(circ(), 5)).toThrow(/^snapshotDeep: /)
    })
    test('一般資料: 深複製(與原物件脫鉤), 函式 / undefined 欄位不保留(既有語意)', () => {
        const src = { a: [1, { b: 2 }], f: () => 1, u: undefined }
        const c = snapshotDeep(src, 'x')
        expect(c).toEqual({ a: [1, { b: 2 }] })
        c.a[1].b = 9
        expect(src.a[1].b).toBe(2)
    })
    //接線: 兩個呼叫點(getFlowData、elements-deleted)皆帶方法 / 事件名
    const mountCirc = () => {
        const nodes = [{ id: 'a', name: 'A', position: { x: 0, y: 0 }, width: 100, height: 40 }, { id: 'b', name: 'B', position: { x: 300, y: 0 }, width: 100, height: 40 }]
        const meta = { tag: 'top-secret-xyz' }
        meta.self = meta
        nodes[0].meta = meta
        return mount(WFlowVue, { propsData: { opt: { width: 800, height: 600, fitViewOnInit: false, nodes, conns: [] } }, attachTo: document.body })
    }
    test('getFlowData 接線: 訊息以 getFlowData 起首', async () => {
        const w = mountCirc()
        await tick(w)
        expect(() => w.vm.getFlowData()).toThrow(/^getFlowData: cannot copy the data as JSON/)
        w.destroy()
    })
    test('elements-deleted 接線: 刪除含循環參照之節點, 訊息以 elements-deleted 起首', async () => {
        const w = mountCirc()
        await tick(w)
        await expect(w.vm.deleteElements({ nodeIds: ['a'] }, { confirm: false })).rejects.toThrow(/^elements-deleted: cannot copy the data as JSON/)
        w.destroy()
    })
})

//----------------------------------------------------------------------------------------------------
// V9 isPlainObj
//----------------------------------------------------------------------------------------------------
describe('V9 元素與群組須為一般物件', () => {
    const date = new Date(0)
    date.id = 'd'
    const fn = Object.assign(() => 1, { id: 'f' })
    const arr = Object.assign([], { id: 'r' })
    const inst = new Inst({ id: 'i' })
    const nul = Object.assign(Object.create(null), { id: 'n' }) //無原型之物件為一般物件
    test('effectiveElements: 類別實例 / 陣列 / 函數 / Date 略過(skipped), 一般物件與無原型物件保留', () => {
        const ok = { id: 'o' }
        const r = effectiveElements([ok, inst, arr, fn, date, nul])
        expect(r.skipped).toBe(true) //[V9]
        expect(r.list).toEqual([ok, nul])
        expect(effectiveElements([ok, nul]).skipped).toBe(false) //前提: 全為一般物件不略過
    })
    test('hasId / indexById 同一判準', () => {
        const ok = { id: 'o' }
        expect(hasId(ok, 'o')).toBe(true)
        expect(hasId(nul, 'n')).toBe(true)
        for (const e of [inst, arr, fn, date]) expect(hasId(e, e.id)).toBe(false) //[V9]
        const m = indexById([ok, inst, arr, fn, date, nul])
        expect([...m.keys()].sort()).toEqual(['n', 'o'])
    })
    test('buildGroupModel: 類別實例 / 陣列 / 函數之群組無效(issues.invalidId), 一般物件之群組有效', () => {
        const nodes = [{ id: 'q' }, { id: 'r' }]
        const good = { id: 'G', name: 'g', nodeIds: ['q'] }
        const m0 = buildGroupModel([good], nodes)
        expect(m0.issues.invalidId).toBeFalsy() //前提
        expect(m0.list).toEqual(['G'])
        for (const g of [new Inst({ id: 'G2', nodeIds: ['r'] }), Object.assign([], { id: 'G2' }), Object.assign(() => 1, { id: 'G2' })]) {
            const m = buildGroupModel([good, g], nodes)
            expect(m.issues.invalidId).toBe(true) //[V9]
            expect(m.list).toEqual(['G'])
        }
    })
})

//----------------------------------------------------------------------------------------------------
// V10 字級、zIndex、草稿座標、取直長度
//----------------------------------------------------------------------------------------------------
describe('V10 字級 / zIndex / 草稿座標 / 取直長度', () => {
    test('estimateTextWidth / groupTabMetrics 字級: > 0 之有效數字(含數字字串)採用, 其餘取預設(12 / 12.5)', () => {
        const w12 = estimateTextWidth('ab', 12)
        expect(w12).toBeCloseTo(2 * 12 * 0.56, 9) //前提: 預設 12 之手算
        for (const bad of [undefined, null, '', ' ', 0, '0', -3, '-3', 'abc', '0x10', 'Infinity', NaN, Infinity, true, false, [], {}, [7]]) {
            expect(estimateTextWidth('ab', bad)).toBeCloseTo(w12, 9) //[V10] 字級無效取 12(修前: 負數 / true / "0x10" 照用)
            expect(groupTabMetrics(bad)).toEqual(groupTabMetrics(12.5))
        }
        expect(estimateTextWidth('ab', '20')).toBeCloseTo(2 * 20 * 0.56, 9) //數字字串採用
        expect(estimateTextWidth('ab', ' 20 ')).toBeCloseTo(2 * 20 * 0.56, 9)
        expect(groupTabMetrics('30')).toEqual(groupTabMetrics(30))
        expect(groupTabMetrics(30)).not.toEqual(groupTabMetrics(12.5)) //前提: 有效字級確實改變結果
    })
    test('subflowNodeZ: 節點 zIndex 為有效數字(含數字字串)採用, 其餘當 0', () => {
        const base = subflowLayerZ(1, 'node')
        expect(subflowNodeZ(base, 5)).toBe(base + 5)
        expect(subflowNodeZ(base, '5')).toBe(base + 5) //[V10]
        expect(subflowNodeZ(base, ' 5 ')).toBe(base + 5)
        for (const bad of [undefined, null, '', ' ', 'auto', '0x10', 'Infinity', NaN, Infinity, true, false, [], [7], {}]) {
            expect(subflowNodeZ(base, bad)).toBe(base) //[V10] 無效當 0(修前 true 得 1、"0x10" 得 16、[7] 得 7)
        }
    })
    //scene 之 zOf(被蓋住判定): 與 subflowNodeZ 同一個 ownZNumber; '0x2711'(= 10001)舊版高於框(10000)而不算被蓋住
    test('buildSubflowScene covered: 節點 zIndex / style.zIndex 之無效值當 0(仍被框蓋住), 有效數字字串依其值', () => {
        const N = (id, parent, x, y, w, h, extra = {}) => {
            const n = { id, name: 'name-' + id, position: { x, y }, width: w, height: h, ...extra }
            if (parent !== null) n.parent = parent
            return n
        }
        const nodes = [
            N('P', null, 0, 0, 120, 50),
            N('c', 'P', 0, 0, 80, 30), //框 300 × 118, 第 1 層框之 z-index = 10000
            N('Hx', null, 10, 10, 40, 20, { zIndex: '0x2711' }), //十六進位字串: 無效 → 0 → 被蓋住
            N('Arr', null, 60, 10, 40, 20, { zIndex: [10001] }), //單元素陣列: 無效 → 0 → 被蓋住
            N('Ok', null, 110, 10, 40, 20, { zIndex: '10001' }), //十進位字串: 10001 → 高於框, 不算被蓋住
            N('StHx', null, 160, 10, 40, 20, { style: { zIndex: '0x2711' } }),
            N('StOk', null, 210, 10, 40, 20, { style: { zIndex: '10001' } }),
        ]
        const s = buildSubflowScene(buildSubflowTree(nodes), [], ['P'])
        expect(subflowLayerZ(1, 'body')).toBe(10000) //前提
        expect(s.covered.has('Hx')).toBe(true) //[V10]
        expect(s.covered.has('Arr')).toBe(true)
        expect(s.covered.has('StHx')).toBe(true)
        expect(s.covered.has('Ok')).toBe(false)
        expect(s.covered.has('StOk')).toBe(false)
    })
    test('框內節點之 zIndex(subflowNodeZ 經場景): 數字字串採用、十六進位字串當 0', () => {
        const N = (id, parent, extra = {}) => ({ id, name: id, position: { x: 0, y: 0 }, width: 40, height: 20, ...(parent ? { parent } : {}), ...extra })
        const s = buildSubflowScene(buildSubflowTree([N('P', null), N('a', 'P', { zIndex: '5' }), N('b', 'P', { zIndex: '0x5' })]), [], ['P'])
        expect(s.viewById.get('a').zIndex).toBe(subflowLayerZ(1, 'node') + 5) //[V10]
        expect(s.viewById.get('b').zIndex).toBe(subflowLayerZ(1, 'node'))
    })
    test('ConnSettingsForm.draftWaypoints: 座標無效當 0(修前 true 得 1、"0x10" 得 16、[7] 得 7)', () => {
        const w = connForm()
        expect(w.vm.draftWaypoints([[true, '0x10'], { x: '5', y: null }, [' 3 ', 4], { x: [7], y: 'abc' }, null])).toEqual([[0, 0], [5, 0], [3, 4], [0, 0]]) //[V10] null 之點略過(既有)
        expect(w.vm.draftWaypoints('x')).toEqual([])
        w.destroy()
    })
    //取直長度: getBezierPath 之 sourceStraight / targetStraight(內部由箭頭大小導出; 匯出函式之參數須以 isenum 檢測)
    const P = { sourceX: 100, sourceY: 20, sourcePosition: 'right', targetX: 300, targetY: 220, targetPosition: 'left' }
    test('getBezierPath 取直長度: > 0 之有效數字(含數字字串)才取直, 其餘與未給相同', () => {
        const plain = getBezierPath(P).path
        for (const bad of [0, '0', -5, '-5', '', ' ', 'abc', '0x10', 'Infinity', NaN, Infinity, true, false, null, [], [7], {}]) {
            expect(getBezierPath({ ...P, sourceStraight: bad, targetStraight: bad }).path).toBe(plain) //[V10] 無效不取直(修前 true 得 1、"0x10" 得 16)
        }
        const num = getBezierPath({ ...P, targetStraight: 14 }).path
        expect(num).not.toBe(plain) //前提
        expect(getBezierPath({ ...P, targetStraight: '14' }).path).toBe(num) //數字字串同數字
        expect(getBezierPath({ ...P, targetStraight: ' 14 ' }).path).toBe(num)
    })
})
