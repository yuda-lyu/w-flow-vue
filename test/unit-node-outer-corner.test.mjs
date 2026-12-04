/**
 * 外圍四角區之錨點(spec/流程_互動契約.md §13.2〈四角之錨點〉; WFlowVue JSDoc opt.defNodeOuterCornerAnchor):
 * C1 錨點來源: node.outerCornerAnchor → opt.defNodeOuterCornerAnchor → 'arc'(預設); 值域 'box' | 'arc', 其餘(含大小寫不同、前後空白、非字串、原型鏈名稱)視為未給。
 * C2 CSS 實際採用之圓角: 相鄰兩角半徑和超過邊長時四角同乘 f = min(1, W/(左上+右上), H/(右上+右下), W/(右下+左下), H/(左上+左下));
 *    W/H 為外框盒寬高, 非有限正數之邊不參與。
 * C3 內縮量: 'arc' 時各角 = max(0, r_eff − bw/2) × (1 − cos45°)(外框線〔中心線, 距外緣 bw/2〕之圓弧上 45° 之點,
 *    距外框線之直角角點之距離; bw 為外框寬, 未給或無效以 0 計); 'box'、非矩形、node.style 自給圓角、兩層皆未給圓角 → null
 *    (依外框線之直角角點)。
 * C4 注入: 只為有渲染之角區寫 --vf-node-oc-tl/tr/br/bl(px), 值依該節點之外框寬(nodeBorderWidth: node.edgeWidth → opt.defNodeEdgeWidth → 1);
 *    'box'、無角區、無外圍區、圓角未知時節點根之行內樣式不含任何此類變數, 且與明確 'box' 逐字相同。
 * C5 尺寸: 佈局尺寸為數值或 px 字串者依之縮放, 其餘(百分比、無單位字串〔CSS 不採用〕)取實測值。
 * C6 誤用之可觀察性: opt 層經 collectOptIssues、節點層經 reportOptIssue, 皆以 console.warn 每實例每則一次(不含傳入之值), 值仍視為未給。
 *
 * jsdom 無版面且 SFC 之 scoped 樣式不注入文件, 故「角區中心落在外框線之弧上(距弧心 = r_eff − bw/2, 方向 45°)」「'box' 在外框線之直角角點」
 * 由真瀏覽器驗(E2E-058); 本檔驗純函式與注入之變數。測試資料之四角半徑與寬高逐一相異, 角之錯置、邊之錯置皆可觀察。
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import NodeWrapper from '../src/components/nodes/NodeWrapper.vue'
import {
    isOuterCornerAnchor, nodeOuterCornerAnchor, effectiveBorderRadii, outerCornerInsets, outerCornerVars, sizePx, boxSide, nodeBorderRadii, nodeBorderRadius
} from '../src/js/nodeStyle.mjs'
import { resolveDefNode, collectOptIssues } from '../src/js/resolveOpt.mjs'
import { NODE_DEFAULTS, NODE_OUTER_CORNER_ANCHORS, NODE_SETTING_KEYS } from '../src/js/defaults.mjs'

//oracle: 圓角弧線上 45° 之點距兩邊之距離比例(以三角函數另算, 不取實作所用之 Math.SQRT1_2)
const K = 1 - Math.cos(Math.PI / 4)
//oracle: 外框線(中心線)之半徑 rc = max(0, r − bw/2) 之內縮量; 掛載之節點未給 edgeWidth 時外框寬為預設 1
const KB = (r, bw = 1) => Math.max(0, r - bw / 2) * K
const CORNERS = ['top-left', 'top-right', 'bottom-right', 'bottom-left']
const VAR = { 'top-left': '--vf-node-oc-tl', 'top-right': '--vf-node-oc-tr', 'bottom-right': '--vf-node-oc-br', 'bottom-left': '--vf-node-oc-bl' }
//非預期之錨點值(大小寫、空白、非字串、陣列包裝、原型鏈名稱、空字串)
const BAD_ANCHORS = ['ARC', 'Arc', ' arc', 'arc ', 'Box', 'circle', '', 0, 1, true, false, {}, ['arc'], 'toString', 'constructor', NaN]

const expectArrClose = (got, want) => {
    expect(Array.isArray(got) && got.length === want.length).toBe(true) //形狀: 四值陣列
    want.forEach((v, i) => expect(got[i]).toBeCloseTo(v, 6))
}

describe('C1 錨點來源與值域', () => {
    test(`值域為 box / arc; 預設 'arc'`, () => {
        expect(NODE_OUTER_CORNER_ANCHORS).toEqual(['box', 'arc']) //[值域] 兩值
        expect(NODE_DEFAULTS.outerCornerAnchor).toBe('arc') //[預設] arc
        expect(isOuterCornerAnchor('box')).toBe(true) //[值域] box
        expect(isOuterCornerAnchor('arc')).toBe(true) //[值域] arc
        for (const v of BAD_ANCHORS) expect(isOuterCornerAnchor(v)).toBe(false) //[值域] 其餘皆無效
        expect(isOuterCornerAnchor(undefined)).toBe(false)
        expect(isOuterCornerAnchor(null)).toBe(false)
    })
    test(`node → defNode → 'arc'; 無效值視為未給(回退上一層)`, () => {
        expect(nodeOuterCornerAnchor({}, {})).toBe('arc') //[來源] 皆未給 → 預設
        expect(nodeOuterCornerAnchor(null, null)).toBe('arc') //[來源] 無物件 → 預設
        expect(nodeOuterCornerAnchor({}, { outerCornerAnchor: 'box' })).toBe('box') //[來源] defNode
        expect(nodeOuterCornerAnchor({ outerCornerAnchor: 'arc' }, { outerCornerAnchor: 'box' })).toBe('arc') //[來源] node 優先(arc 蓋 box)
        expect(nodeOuterCornerAnchor({ outerCornerAnchor: 'box' }, { outerCornerAnchor: 'arc' })).toBe('box') //[來源] node 優先(box 蓋 arc)
        for (const v of BAD_ANCHORS) {
            expect(nodeOuterCornerAnchor({ outerCornerAnchor: v }, { outerCornerAnchor: 'box' })).toBe('box') //[無效] node 無效 → defNode
            expect(nodeOuterCornerAnchor({ outerCornerAnchor: v }, { outerCornerAnchor: v })).toBe('arc') //[無效] 兩層皆無效 → 預設
        }
        expect(nodeOuterCornerAnchor({ outerCornerAnchor: null }, { outerCornerAnchor: 'box' })).toBe('box') //[未給] null 視為未給
    })
    test(`resolveDefNode: opt.defNodeOuterCornerAnchor 有效則取之, 未給或無效 → 'arc'`, () => {
        expect(resolveDefNode({}).outerCornerAnchor).toBe('arc') //[opt] 未給
        expect(resolveDefNode({ defNodeOuterCornerAnchor: 'arc' }).outerCornerAnchor).toBe('arc') //[opt] arc
        expect(resolveDefNode({ defNodeOuterCornerAnchor: 'box' }).outerCornerAnchor).toBe('box') //[opt] box
        expect(resolveDefNode({ defNodeOuterCornerAnchor: null }).outerCornerAnchor).toBe('arc') //[opt] null 視為未給
        for (const v of BAD_ANCHORS) expect(resolveDefNode({ defNodeOuterCornerAnchor: v }).outerCornerAnchor).toBe('arc') //[opt] 無效視為未給
    })
    test('NODE_SETTING_KEYS 不含 outerCornerAnchor(同 borderRadius; 設定表單不提供此欄)', () => {
        expect(NODE_SETTING_KEYS).not.toContain('outerCornerAnchor')
        expect(NODE_SETTING_KEYS).not.toContain('borderRadius')
    })
})

describe('C2 CSS 實際採用之圓角(相鄰半徑和超過邊長即等比縮小)', () => {
    test('不需縮放: 原值', () => {
        expectArrClose(effectiveBorderRadii([10, 20, 30, 40], 200, 100), [10, 20, 30, 40]) //[縮放] 各邊皆夠長 → f = 1
        expectArrClose(effectiveBorderRadii([32, 32, 32, 32], 64, 64), [32, 32, 32, 32]) //[縮放] 恰等於邊長 → f = 1(界線)
    })
    test('四邊各自為最緊之邊時, f 取該邊之比例(四角同乘)', () => {
        //上邊最緊: W/(左上+右上) = 50/70
        expectArrClose(effectiveBorderRadii([30, 40, 5, 10], 50, 200), [30, 40, 5, 10].map(x => x * 50 / 70))
        //右邊最緊: H/(右上+右下) = 40/50
        expectArrClose(effectiveBorderRadii([5, 30, 20, 8], 300, 40), [5, 30, 20, 8].map(x => x * 40 / 50))
        //下邊最緊: W/(右下+左下) = 40/50
        expectArrClose(effectiveBorderRadii([5, 8, 30, 20], 40, 300), [5, 8, 30, 20].map(x => x * 40 / 50))
        //左邊最緊: H/(左上+左下) = 50/60(上邊 64/72 亦需縮放, 取較小者)
        expectArrClose(effectiveBorderRadii([40, 32, 12, 20], 64, 50), [40, 32, 12, 20].map(x => x * 50 / 60))
    })
    test('寬或高非有限正數: 該向之邊不參與', () => {
        for (const bad of [null, undefined, NaN, Infinity, -1, 0, '64']) {
            //只剩高: 右 50/44 不需、左 50/60 → f = 50/60
            expectArrClose(effectiveBorderRadii([40, 32, 12, 20], bad, 50), [40, 32, 12, 20].map(x => x * 50 / 60))
            //只剩寬: 上 64/72、下 64/32 → f = 64/72
            expectArrClose(effectiveBorderRadii([40, 32, 12, 20], 64, bad), [40, 32, 12, 20].map(x => x * 64 / 72))
        }
        expectArrClose(effectiveBorderRadii([40, 32, 12, 20], null, null), [40, 32, 12, 20]) //[縮放] 皆未知 → 原值
    })
    test('半徑 0: 原值(不除以 0)', () => {
        expectArrClose(effectiveBorderRadii([0, 0, 0, 0], 64, 50), [0, 0, 0, 0]) //[縮放] 全 0
        expectArrClose(effectiveBorderRadii([0, 70, 0, 0], 64, 50), [0, 70 * 50 / 70, 0, 0]) //[縮放] 右邊 50/70 最緊
    })
})

describe('C3 內縮量 outerCornerInsets', () => {
    const arc = { outerCornerAnchor: 'arc' }
    test('單值 14、64×64: 四角皆 r(1 − cos45°) ≈ 4.1005', () => {
        const ins = outerCornerInsets({ borderRadius: 14 }, arc, 64, 64)
        expectArrClose(ins, [14 * K, 14 * K, 14 * K, 14 * K]) //[內縮] 45° 之點
        expect(ins[0]).toBeCloseTo(4.1005, 4) //[內縮] 數值核對
    })
    test('預設即 arc: 錨點未給亦內縮', () => {
        expectArrClose(outerCornerInsets({ borderRadius: 14 }, {}, 64, 64), [14 * K, 14 * K, 14 * K, 14 * K])
    })
    test('四角相異: 各角取自己之半徑(不錯置)', () => {
        expectArrClose(outerCornerInsets({ borderRadius: [18, 6, 10, 14] }, arc, 120, 50), [18, 6, 10, 14].map(x => x * K))
        //半徑由 defNode 層給(opt.defNodeBorderRadius 解析後之四值)
        expectArrClose(outerCornerInsets({}, { ...arc, borderRadius: [32, 12, 12, 32] }, 64, 64), [32, 12, 12, 32].map(x => x * K))
    })
    test('需縮放: 依 CSS 實際之半徑', () => {
        expectArrClose(outerCornerInsets({ borderRadius: [40, 32, 12, 20] }, arc, 64, 50), [40, 32, 12, 20].map(x => x * (50 / 60) * K))
    })
    test('半徑 0: 內縮 0(與直角同位)', () => {
        expectArrClose(outerCornerInsets({ borderRadius: 0 }, arc, 64, 50), [0, 0, 0, 0])
    })
    test('依外框線之直角角點(null)之情形', () => {
        expect(outerCornerInsets({ borderRadius: 14 }, { outerCornerAnchor: 'box' }, 64, 64)).toBeNull() //[box] opt 層 box
        expect(outerCornerInsets({ borderRadius: 14, outerCornerAnchor: 'box' }, arc, 64, 64)).toBeNull() //[box] node 指定 box
        for (const shape of ['diamond', 'ellipse', 'triangle-up', 'triangle-right', 'triangle-down', 'triangle-left']) {
            expect(outerCornerInsets({ shape, borderRadius: 14 }, arc, 64, 64)).toBeNull() //[SVG 形狀] 以外接矩形為準
        }
        expect(outerCornerInsets({}, { ...arc, shape: 'ellipse', borderRadius: [14, 14, 14, 14] }, 64, 64)).toBeNull() //[SVG 形狀] 預設形狀亦然
        expect(outerCornerInsets({ borderRadius: 14 }, { ...arc, shape: 'diamond' }, 64, 64)).toBeNull() //[SVG 形狀] defNode 之形狀
        expect(outerCornerInsets({ borderRadius: 14, style: { borderTopLeftRadius: '9px' } }, arc, 64, 64)).toBeNull() //[style 圓角] 實際值由宿主決定 → box
        expect(outerCornerInsets({ borderRadius: 14, style: { 'border-radius': '9px' } }, arc, 64, 64)).toBeNull() //[style 圓角] 連字號寫法
        expect(outerCornerInsets({}, arc, 64, 64)).toBeNull() //[未給圓角] 樣式表 3px 或宿主 CSS → box
        expect(outerCornerInsets({ borderRadius: '8px' }, arc, 64, 64)).toBeNull() //[未給圓角] 無效之圓角視為未給
    })
    test('外框寬 bw: 依外框線(中心線)之半徑 max(0, r − bw/2)', () => {
        const ins = outerCornerInsets({ borderRadius: 14 }, arc, 64, 64, 2)
        expectArrClose(ins, [13 * K, 13 * K, 13 * K, 13 * K]) //[外框線] r 14、bw 2 → rc 13
        expect(ins[0]).toBeCloseTo(3.8076, 4) //[外框線] 數值核對(距外緣共 1 + 3.8076 = 4.8076)
        //四角相異、bw 3: 各角各自減 1.5(不錯置)
        expectArrClose(outerCornerInsets({ borderRadius: [18, 6, 10, 14] }, arc, 120, 50, 3), [16.5, 4.5, 8.5, 12.5].map(x => x * K))
        //需縮放: 先依 CSS 縮放外緣半徑, 再減 bw/2(f = 50/60)。若先減再縮放, 值為 (r − 1) × f, 與此不同
        expectArrClose(outerCornerInsets({ borderRadius: [40, 32, 12, 20] }, arc, 64, 50, 2), [40, 32, 12, 20].map(x => (x * 50 / 60 - 1) * K))
    })
    test('外框寬 bw: r ≤ bw/2 之角內縮 0(外框線之角為直角), 他角照算; 恰高於界線者 > 0', () => {
        expectArrClose(outerCornerInsets({ borderRadius: [1, 6, 2, 14] }, arc, 120, 50, 4), [0, 4 * K, 0, 12 * K]) //[界線] r 1 < 2 → 0; r 2 = bw/2 → 0
        expectArrClose(outerCornerInsets({ borderRadius: [2.5, 2, 1.5, 3] }, arc, 120, 50, 4), [0.5 * K, 0, 0, 1 * K]) //[界線] 恰高於 bw/2 者照算, 不取整
        expectArrClose(outerCornerInsets({ borderRadius: 0 }, arc, 64, 50, 3), [0, 0, 0, 0]) //[界線] 半徑 0
    })
    test('外框寬 bw: 未給、0 或無效 → 以 0 計(外緣之圓弧, 與舊算法同值)', () => {
        const want = [18, 6, 10, 14].map(x => x * K)
        for (const bw of [undefined, null, 0, -1, NaN, Infinity, -Infinity, '2', {}, true, [2]]) {
            expectArrClose(outerCornerInsets({ borderRadius: [18, 6, 10, 14] }, arc, 120, 50, bw), want) //[無效 bw] 以 0 計
        }
    })
    test('node.style 之空值圓角鍵不算給了(照用本套件之圓角)', () => {
        expectArrClose(outerCornerInsets({ borderRadius: [18, 6, 10, 14], style: { borderTopLeftRadius: null } }, arc, 120, 50), [18, 6, 10, 14].map(x => x * K))
    })
    test('nodeBorderRadius 之輸出不變(重構為 nodeBorderRadii 後)', () => {
        expect(nodeBorderRadii({ borderRadius: [18, 6, 10, 14] }, {})).toEqual([18, 6, 10, 14]) //[圓角] 四值
        expect(nodeBorderRadius({ borderRadius: [18, 6, 10, 14] }, {})).toBe('18px 6px 10px 14px') //[圓角] CSS 簡寫同前
        expect(nodeBorderRadius({ shape: 'diamond', borderRadius: 5 }, {})).toBeNull() //[圓角] 非矩形同前
    })
})

describe('C4 outerCornerVars 與 C5 sizePx', () => {
    const arc = { outerCornerAnchor: 'arc' }
    test('只為有渲染之角區寫出, 變數名與角一一對應', () => {
        const v = outerCornerVars({ borderRadius: [18, 6, 10, 14] }, arc, ['top', 'top-left', 'bottom-right'], 120, 50)
        expect(Object.keys(v).sort()).toEqual(['--vf-node-oc-br', '--vf-node-oc-tl']) //[注入] 只有渲染之角(邊區不寫)
        expect(parseFloat(v['--vf-node-oc-tl'])).toBeCloseTo(18 * K, 4) //[注入] 左上取左上之半徑
        expect(parseFloat(v['--vf-node-oc-br'])).toBeCloseTo(10 * K, 4) //[注入] 右下取右下之半徑
        const all = outerCornerVars({ borderRadius: [18, 6, 10, 14] }, arc, CORNERS, 120, 50)
        CORNERS.forEach((r, i) => {
            expect(all[VAR[r]].endsWith('px')).toBe(true) //[注入] 單位 px
            expect(parseFloat(all[VAR[r]])).toBeCloseTo([18, 6, 10, 14][i] * K, 4) //[注入] 四角各自之值
        })
    })
    test('數值格式: 小數 4 位、去尾零', () => {
        expect(outerCornerVars({ borderRadius: 14 }, arc, ['top-right'], 64, 64)).toEqual({ '--vf-node-oc-tr': '4.1005px' }) //[格式]
        expect(outerCornerVars({ borderRadius: 0 }, arc, ['top-right'], 64, 64)).toEqual({ '--vf-node-oc-tr': '0px' }) //[格式] 0
    })
    test('外框寬傳入 outerCornerInsets: 值依外框線之半徑', () => {
        expect(outerCornerVars({ borderRadius: 14 }, arc, ['top-right'], 64, 64, 2)).toEqual({ '--vf-node-oc-tr': '3.8076px' }) //[外框線] rc 13
        const v = outerCornerVars({ borderRadius: [18, 6, 10, 14] }, arc, CORNERS, 120, 50, 3)
        CORNERS.forEach((r, i) => expect(parseFloat(v[VAR[r]])).toBeCloseTo(KB([18, 6, 10, 14][i], 3), 4)) //[外框線] 四角各自減 1.5
    })
    test('不寫任何變數之情形: box、無角區、無外圍區、圓角未知', () => {
        expect(outerCornerVars({ borderRadius: 14 }, { outerCornerAnchor: 'box' }, CORNERS, 64, 64)).toEqual({}) //[box]
        expect(outerCornerVars({ borderRadius: 14 }, arc, ['top', 'right', 'bottom', 'left'], 64, 64)).toEqual({}) //[無角區]
        expect(outerCornerVars({ borderRadius: 14 }, arc, [], 64, 64)).toEqual({}) //[無外圍區]
        expect(outerCornerVars({ borderRadius: 14 }, arc, null, 64, 64)).toEqual({}) //[無外圍區] null
        expect(outerCornerVars({}, arc, CORNERS, 64, 64)).toEqual({}) //[圓角未知]
    })
    test('sizePx: 數值與帶 px 之字串轉數值; 無單位字串(CSS 不採用)與其餘 null', () => {
        expect(sizePx(64)).toBe(64)
        expect(sizePx('64px')).toBe(64)
        expect(sizePx(' 64.5PX ')).toBe(64.5)
        expect(sizePx('.5px')).toBe(0.5)
        for (const v of ['64', '50%', 'auto', '', 'px', '6 4px', '-3px', NaN, Infinity, null, undefined, {}, []]) expect(sizePx(v)).toBeNull()
    })
    test('boxSide: 實測為準(宿主 CSS 可使外框盒異於宣告), 相差不足 1px 取宣告值; 未量到取宣告值', () => {
        expect(boxSide(100, 60)).toBe(60) //宿主 max-width 之類: 實測
        expect(boxSide('100px', 60)).toBe(60)
        expect(boxSide(120.4, 120)).toBe(120.4) //offsetWidth 之整數化誤差: 取宣告值
        expect(boxSide(120.6, 121)).toBe(120.6)
        expect(boxSide(100, 101)).toBe(101) //相差恰 1px: 實測
        expect(boxSide(64, null)).toBe(64) //未量到
        expect(boxSide(64, 0)).toBe(64) //jsdom / 尚未版面
        expect(boxSide('50%', 54)).toBe(54) //非 px 值取實測
        expect(boxSide('50%', 0)).toBeNull() //兩者皆未知
        expect(boxSide(undefined, null)).toBeNull()
    })
})

//掛載: 四角半徑與寬高逐一相異
const nodes = () => [
    { id: 'a', name: 'A', position: { x: 0, y: 0 }, width: 120, height: 50, borderRadius: [18, 6, 10, 14] },
    { id: 'b', name: 'B', position: { x: 300, y: 0 }, width: 64, height: 50, borderRadius: [40, 32, 12, 20] }, //需縮放 f = 50/60
    { id: 'c', name: 'C', position: { x: 600, y: 0 }, width: 80, height: 80, shape: 'diamond', borderRadius: 12 },
    { id: 'd', name: 'D', position: { x: 0, y: 200 }, width: 100, height: 40 }, //未給圓角
    { id: 'e', name: 'E', position: { x: 300, y: 200 }, width: 90, height: 60, borderRadius: 15, style: { borderTopLeftRadius: '9px' } },
    { id: 'f', name: 'F', position: { x: 600, y: 200 }, width: '64px', height: '50px', borderRadius: [40, 32, 12, 20] }, //px 字串尺寸
    { id: 'g', name: 'G', position: { x: 0, y: 400 }, width: '50%', height: 50, borderRadius: [40, 32, 12, 20] }, //寬為百分比
    { id: 'h', name: 'H', position: { x: 300, y: 400 }, width: 120, height: 50, edgeWidth: 3, borderRadius: [18, 6, 1, 14] }, //外框寬 3(右下 r 1 < 1.5 → 0)
    { id: 'i', name: 'I', position: { x: 600, y: 400 }, width: 120, height: 50, edgeWidth: 0, borderRadius: [18, 6, 10, 14] }, //外框寬 0(外緣之圓弧)
    { id: 'j', name: 'J', position: { x: 0, y: 600 }, width: 120, height: 50, edgeWidth: '4', borderRadius: [18, 6, 10, 14] }, //外框寬為數字字串
]
const cornerSlot = (r) => function (p) {
    return this.$createElement('i', { class: `host-${r}` }, `${r}:${p.node.id}`)
}
const slotsOf = (regions) => {
    const s = {}
    for (const r of regions) s['node-' + r] = cornerSlot(r)
    return s
}
const mountFlow = (scopedSlots, opt = {}, ns = nodes()) => mount(WFlowVue, {
    propsData: { opt: { width: 800, height: 600, nodes: ns, conns: [], ...opt } },
    scopedSlots,
    attachTo: document.body,
})
const tick = async (w, n = 2) => {
    for (let i = 0; i < n; i++) await w.vm.$nextTick()
}
const nodeEl = (w, id) => w.find(`.vue-flow__node[data-id="${id}"]`)
const varOf = (w, id, name) => nodeEl(w, id).element.style.getPropertyValue(name)
const styleOf = (w, id) => nodeEl(w, id).attributes('style')

beforeEach(() => {
    document.elementFromPoint = () => null
})

describe('C4 掛載: 注入之變數', () => {
    test(`未給 opt(預設 'arc') + 四角 slot: 各節點依自己之圓角與尺寸注入`, async () => {
        const w = mountFlow(slotsOf(CORNERS))
        await tick(w)
        CORNERS.forEach((r, i) => {
            expect(parseFloat(varOf(w, 'a', VAR[r]))).toBeCloseTo(KB([18, 6, 10, 14][i]), 4) //[注入] a 四角各自之值(外框寬預設 1)
            expect(parseFloat(varOf(w, 'b', VAR[r]))).toBeCloseTo(KB([40, 32, 12, 20][i] * (50 / 60)), 4) //[注入] b 依縮放後之半徑
            expect(parseFloat(varOf(w, 'f', VAR[r]))).toBeCloseTo(KB([40, 32, 12, 20][i] * (50 / 60)), 4) //[尺寸] px 字串照樣縮放
            //g: 寬 50% 取實測寬(jsdom offsetWidth 0 → 視為未知, 寬向不參與), 高 50 → 左邊 50/60 最緊
            expect(parseFloat(varOf(w, 'g', VAR[r]))).toBeCloseTo(KB([40, 32, 12, 20][i] * (50 / 60)), 4) //[尺寸] 非 px 寬不致出錯
            expect(parseFloat(varOf(w, 'h', VAR[r]))).toBeCloseTo(KB([18, 6, 1, 14][i], 3), 4) //[外框寬] edgeWidth 3 → 各角減 1.5, 右下為 0
            expect(parseFloat(varOf(w, 'i', VAR[r]))).toBeCloseTo([18, 6, 10, 14][i] * K, 4) //[外框寬] edgeWidth 0 → 外緣之圓弧
            expect(parseFloat(varOf(w, 'j', VAR[r]))).toBeCloseTo(KB([18, 6, 10, 14][i], 4), 4) //[外框寬] 數字字串 '4' → 減 2(與 --vf-node-bw 同一解析)
            for (const id of ['c', 'd', 'e']) expect(varOf(w, id, VAR[r])).toBe('') //[box] 菱形、未給圓角、style 自給圓角 → 不注入
        })
        expect(varOf(w, 'h', '--vf-node-oc-br')).toBe('0px') //[界線] r ≤ bw/2 之角寫 0px(非不寫)
        expect(varOf(w, 'a', '--vf-node-bw')).toBe('1px') //[不變] --vf-node-bw 照舊注入
        expect(varOf(w, 'h', '--vf-node-bw')).toBe('3px') //[不變] 角區之 CSS 以同一外框寬減其一半
        expect(varOf(w, 'j', '--vf-node-bw')).toBe('4px')
        expect(varOf(w, 'c', '--vf-node-bw')).toBe('0px') //[SVG 形狀] 容器外框寬 0 → 角區之 CSS 減 0
        //g: 實測寬(jsdom 無版面, 以該節點根元素之 offsetWidth 模擬量得 54px; 經 reportDimensions 寫入實測快取)→ 上邊 54/72 = 0.75 成為最緊之邊
        const gw = w.findAllComponents(NodeWrapper).wrappers.find(x => x.props('node').id === 'g')
        Object.defineProperty(gw.element, 'offsetWidth', { configurable: true, get: () => 54 })
        gw.vm.$forceUpdate()
        await tick(w, 3)
        expect(gw.vm.cachedW).toBe(54) //前提: 實測快取已為 54
        CORNERS.forEach((r, i) => {
            expect(parseFloat(varOf(w, 'g', VAR[r]))).toBeCloseTo(KB([40, 32, 12, 20][i] * 0.75), 4) //[尺寸] 非 px 寬取實測值參與縮放
        })
        //f: 宣告寬 64px 而實測 40px(宿主 max-width 之類)→ 以實測 40 縮放(上邊 40/72 最緊), 不用宣告值
        const fw = w.findAllComponents(NodeWrapper).wrappers.find(x => x.props('node').id === 'f')
        Object.defineProperty(fw.element, 'offsetWidth', { configurable: true, get: () => 40 })
        fw.vm.$forceUpdate()
        await tick(w, 3)
        expect(fw.vm.cachedW).toBe(40) //前提
        CORNERS.forEach((r, i) => {
            expect(parseFloat(varOf(w, 'f', VAR[r]))).toBeCloseTo(KB([40, 32, 12, 20][i] * (40 / 72)), 4) //[尺寸] 實測為準
        })
        w.destroy()
    })
    test(`opt 'arc' 與未給逐字相同`, async () => {
        const w1 = mountFlow(slotsOf(CORNERS))
        const w2 = mountFlow(slotsOf(CORNERS), { defNodeOuterCornerAnchor: 'arc' })
        await tick(w1)
        await tick(w2)
        for (const n of nodes()) expect(styleOf(w2, n.id)).toBe(styleOf(w1, n.id))
        w1.destroy()
        w2.destroy()
    })
    test('只給兩角: 只注入該兩角', async () => {
        const w = mountFlow(slotsOf(['top-right', 'bottom-left', 'top']))
        await tick(w)
        expect(parseFloat(varOf(w, 'a', '--vf-node-oc-tr'))).toBeCloseTo(KB(6), 4) //[注入] 右上
        expect(parseFloat(varOf(w, 'a', '--vf-node-oc-bl'))).toBeCloseTo(KB(14), 4) //[注入] 左下
        expect(varOf(w, 'a', '--vf-node-oc-tl')).toBe('') //[注入] 未渲染之角不寫
        expect(varOf(w, 'a', '--vf-node-oc-br')).toBe('') //[注入] 未渲染之角不寫
        w.destroy()
    })
    test('node.outerCornerAnchor 覆寫 opt(兩方向)', async () => {
        const ns = nodes()
        ns[0].outerCornerAnchor = 'box' //opt 未給(arc), 節點 box
        const w = mountFlow(slotsOf(CORNERS), {}, ns)
        await tick(w)
        expect(varOf(w, 'a', '--vf-node-oc-tl')).toBe('') //[來源] node box 蓋預設 arc
        expect(varOf(w, 'b', '--vf-node-oc-tl')).not.toBe('') //對照: 同一實例之他節點照預設 arc
        w.destroy()
        const ns2 = nodes()
        ns2[0].outerCornerAnchor = 'arc' //opt box, 節點 arc
        const w2 = mountFlow(slotsOf(CORNERS), { defNodeOuterCornerAnchor: 'box' }, ns2)
        await tick(w2)
        expect(parseFloat(varOf(w2, 'a', '--vf-node-oc-tl'))).toBeCloseTo(KB(18), 4) //[來源] node arc 蓋 opt box
        expect(varOf(w2, 'b', '--vf-node-oc-tl')).toBe('') //對照: 他節點照 opt box
        w2.destroy()
    })
    test('執行期改 node.outerCornerAnchor 與 node.borderRadius: 即時反映', async () => {
        const ns = nodes()
        ns[0].outerCornerAnchor = 'box'
        const w = mountFlow(slotsOf(['top-left']), {}, ns)
        await tick(w)
        expect(varOf(w, 'a', '--vf-node-oc-tl')).toBe('') //前提: box
        w.vm.nodes[0].outerCornerAnchor = 'arc'
        await tick(w)
        expect(parseFloat(varOf(w, 'a', '--vf-node-oc-tl'))).toBeCloseTo(KB(18), 4) //[反應性] 改為 arc
        w.vm.nodes[0].borderRadius = [24, 6, 10, 14]
        await tick(w)
        expect(parseFloat(varOf(w, 'a', '--vf-node-oc-tl'))).toBeCloseTo(KB(24), 4) //[反應性] 半徑改變
        w.vm.$set(w.vm.nodes[0], 'edgeWidth', 5)
        await tick(w)
        expect(parseFloat(varOf(w, 'a', '--vf-node-oc-tl'))).toBeCloseTo(KB(24, 5), 4) //[反應性] 外框寬改變亦即時反映
        expect(varOf(w, 'a', '--vf-node-bw')).toBe('5px') //[反應性] 與 CSS 所減之寬同步
        w.destroy()
    })
    test('外框寬之來源: node.edgeWidth → opt.defNodeEdgeWidth → 1; 執行期改 opt 即時反映', async () => {
        const ns = nodes() //a 未給 edgeWidth(取 opt 層), h 自給 3(蓋過 opt 層)
        const w = mountFlow(slotsOf(CORNERS), { defNodeEdgeWidth: 4 }, ns)
        await tick(w)
        CORNERS.forEach((r, i) => {
            expect(parseFloat(varOf(w, 'a', VAR[r]))).toBeCloseTo(KB([18, 6, 10, 14][i], 4), 4) //[外框寬] opt 層 4 → 減 2
            expect(parseFloat(varOf(w, 'h', VAR[r]))).toBeCloseTo(KB([18, 6, 1, 14][i], 3), 4) //[外框寬] node 層 3 蓋 opt 層 4
        })
        expect(varOf(w, 'a', '--vf-node-bw')).toBe('4px')
        w.vm.opt.defNodeEdgeWidth = 6
        await tick(w)
        expect(parseFloat(varOf(w, 'a', '--vf-node-oc-tl'))).toBeCloseTo(KB(18, 6), 4) //[反應性] opt 層改變
        expect(varOf(w, 'a', '--vf-node-bw')).toBe('6px')
        expect(parseFloat(varOf(w, 'h', '--vf-node-oc-tl'))).toBeCloseTo(KB(18, 3), 4) //[反應性] node 層自給者不受影響
        w.destroy()
    })
    test(`'box'、無外圍區、只有邊區、只有 node-content: 不寫任何角區變數, 行內樣式與明確 'box' 逐字相同`, async () => {
        const base = { defNodeBorderRadius: [18, 6, 10, 14] }
        const cases = [
            undefined, //無任何 slot
            { 'node-content': cornerSlot('content') }, //只有內容區
            slotsOf(['top', 'right', 'bottom', 'left']), //只有邊區
        ]
        for (const slots of cases) {
            const ref = mountFlow(slots, { ...base, defNodeOuterCornerAnchor: 'box' })
            const w = mountFlow(slots, base) //預設 arc, 但無角區
            await tick(ref)
            await tick(w)
            for (const id of ['a', 'b', 'd']) {
                expect(styleOf(w, id)).toBe(styleOf(ref, id)) //[不變] 節點根之行內樣式逐字相同
                expect(styleOf(w, id)).not.toContain('--vf-node-oc') //[不變] 不寫角區變數
            }
            ref.destroy()
            w.destroy()
        }
        const b = mountFlow(slotsOf(CORNERS), { ...base, defNodeOuterCornerAnchor: 'box' })
        await tick(b)
        for (const id of ['a', 'b', 'd']) expect(styleOf(b, id)).not.toContain('--vf-node-oc') //[box] 有角區而 box 亦不寫
        b.destroy()
    })
})

describe('C6 誤用之可觀察性(不靜默回退)', () => {
    const OPT_MSG = `invalid opt.defNodeOuterCornerAnchor: must be one of 'box', 'arc', using default 'arc'`
    const NODE_MSG = `invalid node.outerCornerAnchor: must be one of 'box', 'arc', using opt.defNodeOuterCornerAnchor`
    const mine = (warn) => warn.mock.calls.map(c => String(c[0])).filter(m => m.indexOf('OuterCornerAnchor') >= 0)
    //案末之 mockRestore 於斷言失敗時不會執行, 後續案讀到殘留之警告而連帶失敗; 於每案後一律還原
    afterEach(() => jest.restoreAllMocks())

    test('collectOptIssues: 無效值一則訊息; 有效值、未給、null 無訊息; 不含傳入之值', () => {
        for (const v of BAD_ANCHORS) expect(collectOptIssues({ defNodeOuterCornerAnchor: v })).toEqual([OPT_MSG]) //[誤用] 無效值
        for (const v of ['box', 'arc', undefined, null]) expect(collectOptIssues({ defNodeOuterCornerAnchor: v })).toEqual([]) //[誤用] 非誤用不警告
        expect(collectOptIssues({ defNodeOuterCornerAnchor: 'zz-secret-zz' })[0].indexOf('zz-secret-zz')).toBe(-1) //[誤用] 不含傳入之值
    })
    test('兩個列舉/布林群組鍵同時無效: 各一則', () => {
        expect(collectOptIssues({ defNodeOuterCornerAnchor: 'x', defConnMarkerStraight: 'x' })).toEqual([
            OPT_MSG,
            'invalid opt.defConnMarkerStraight: must be a boolean, using default true',
        ])
    })
    test(`掛載: opt 層無效 → console.warn 一次(帶前綴), 錨點取預設 'arc'`, async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
        const w = mountFlow(slotsOf(CORNERS), { defNodeOuterCornerAnchor: 'Box' })
        await tick(w)
        expect(mine(warn)).toEqual(['[w-flow-vue] ' + OPT_MSG]) //[誤用] 一則、一次
        expect(parseFloat(varOf(w, 'a', '--vf-node-oc-tl'))).toBeCloseTo(KB(18), 4) //[誤用] 值視為未給 → 預設 arc
        w.destroy()
        warn.mockRestore()
    })
    test('掛載: 節點層無效 → console.warn 每實例一次(多個節點無效亦然), 該節點回退 opt 層', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
        const ns = nodes()
        ns[0].outerCornerAnchor = 'ARC'
        ns[1].outerCornerAnchor = 1
        ns[3].outerCornerAnchor = null //null 為未給: 不警告
        ns[6].outerCornerAnchor = 'box'
        const w = mountFlow(slotsOf(CORNERS), { defNodeOuterCornerAnchor: 'box' }, ns)
        await tick(w)
        expect(mine(warn)).toEqual(['[w-flow-vue] ' + NODE_MSG]) //[誤用] 一則、一次
        expect(varOf(w, 'a', '--vf-node-oc-tl')).toBe('') //[誤用] 回退 opt 層之 box
        expect(varOf(w, 'b', '--vf-node-oc-tl')).toBe('')
        //執行期把 g 改為無效值: 判定成立(正向證據)而同一則不再警告(每實例一次)
        const wrapG = w.findAllComponents(NodeWrapper).wrappers.find(c => c.vm.node.id === 'g')
        expect(wrapG.vm.outerCornerAnchorInvalid).toBe(false) //前提: 改前有效
        w.vm.nodes[6].outerCornerAnchor = 'nope'
        await tick(w)
        expect(wrapG.vm.outerCornerAnchorInvalid).toBe(true) //正向證據: 該節點之無效判定已成立(警告路徑已執行)
        expect(mine(warn)).toHaveLength(1) //[誤用] 不洗版
        w.destroy()
        warn.mockRestore()
    })
    test('掛載: 全部有效之實例, 執行期首次改為無效值 → 當下告知一次, 再一筆無效亦不重複', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
        const w = mountFlow(slotsOf(CORNERS), {}, nodes())
        await tick(w)
        expect(mine(warn)).toEqual([]) //前提: 掛載當下無誤用
        w.vm.$set(w.vm.nodes[0], 'outerCornerAnchor', 'x')
        await tick(w)
        expect(mine(warn)).toEqual(['[w-flow-vue] ' + NODE_MSG]) //[誤用] 執行期改錯亦告知(非只掛載時)
        w.vm.$set(w.vm.nodes[1], 'outerCornerAnchor', 'y')
        await tick(w)
        expect(mine(warn)).toHaveLength(1) //[誤用] 每實例一次
        w.destroy()
        warn.mockRestore()
    })
    test('掛載: 有效值、null、未給皆不警告', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
        const ns = nodes()
        ns[0].outerCornerAnchor = 'box'
        ns[1].outerCornerAnchor = null //null 為未給: 單獨存在時亦不得警告(同訊息會去重, 不可與無效值混放)
        ns[3].outerCornerAnchor = undefined
        const w = mountFlow(slotsOf(CORNERS), { defNodeOuterCornerAnchor: 'arc' }, ns)
        await tick(w)
        expect(mine(warn)).toHaveLength(0) //[誤用] 非誤用不警告
        w.destroy()
        warn.mockRestore()
    })
    test('NodeWrapper 單獨掛載(無 WFlowVue 提供之警告通道): 無效值不拋錯', () => {
        const w = mount(NodeWrapper, { propsData: { node: { id: 'x', position: { x: 0, y: 0 }, outerCornerAnchor: 'bad' } } })
        expect(w.find('.vue-flow__node').exists()).toBe(true) //[誤用] 照常渲染
        expect(w.vm.outerCornerAnchorInvalid).toBe(true)
        w.destroy()
    })
})
