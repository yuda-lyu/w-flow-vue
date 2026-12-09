/**
 * 子流程之場景(subflowScene.mjs)與矩形(rect.mjs)之驗收(無框架純函式)。
 *
 * 規格(spec/流程_互動契約.md):
 * §14.3 框之左上角即節點之左上角, 其他節點不移動; W = max(節點寬, 子內容包絡寬 + 2×28, 300);
 *       H = max(節點高, 62 + (框頭高 − 32) + 子內容包絡高 + 26); 子內容水平置中, 上緣距框頂 62 + (框頭高 − 32);
 *       框內子節點之畫面座標 = 框之內容原點 + 資料座標; 框頭高 32 + 17 ×(行數 − 1), 標題照原文換行分行;
 *       色: 框線取外框色(透明 #9e9e9e)、框頭底取底色(白或透明 #ececec)、字色未給 #333333;
 *       圖層: 第 k 層框 z-index = k × 10000, 框內連線 k × 10000 + 2, 框內節點 k × 10000 + 3(加節點 zIndex, 夾在 [−3, 9996]), 第 0 層不設;
 *       框一律為矩形(shape 不套用), 無縮放、無連接點。
 * §14.4 框內子節點與連線為場景副本(宿主資料不改); 整個落在較高圖層之框內者為 covered; 框內連線轉折點之畫面座標與資料座標互換。
 * §14.5 連線兩端須同層, 跨層者不畫; 因祖先收合而不可見者不畫。
 * §14.7 節點因祖先收合而不可見時, 以最近之可見祖先代之; node.hidden 之規則不變(不展開)。
 * §14.1 / §14.8 最上層節點與連線為原物件(預設疊序與寫回路徑不變)。
 * §6 〈與子流程鈕同角之讓位〉: 齒輪占角三條件(hover、設定開啟、可拖曳, 不看上鎖); 同角時展開/收合鈕往內移 26px(鈕寬 22 + 間隙 4)。
 * §10 rect / subflowScene 列。
 */
import { buildSubflowTree } from '../src/js/subflowTree.mjs'
import {
    buildSubflowScene, toDataPoints, subflowLayerZ, subflowNodeZ, subflowHeadInsets, expandButtonShift,
    gearTakesCorner, subflowPalette, titleLines, subflowHeadHeight, SUBFLOW_LAYOUT, CORNER_BUTTON, SUBFLOW_LAYER_Z
} from '../src/js/subflowScene.mjs'
import { bboxOf, rectContains, growRect } from '../src/js/rect.mjs'
import { NODE_DEFAULTS } from '../src/js/defaults.mjs'

const N = (id, parent, x, y, w, h, extra = {}) => {
    const n = { id, name: 'name-' + id, position: { x, y }, width: w, height: h, ...extra }
    if (parent !== null) n.parent = parent
    return n
}
const build = (nodes, conns, expanded, opt) => buildSubflowScene(buildSubflowTree(nodes), conns, expanded, opt)

//夾具 A: 框 P(100,50; 120×50; 菱形) 內有 c1(10,20; 80×30)、c2(200,70; 60×40); 另一個最上層節點 X
const fixA = () => ({
    P: N('P', null, 100, 50, 120, 50, { shape: 'diamond' }),
    c1: N('c1', 'P', 10, 20, 80, 30),
    c2: N('c2', 'P', 200, 70, 60, 40),
    X: N('X', null, 700, 33, 90, 45),
})
const listA = (f) => [f.P, f.c1, f.c2, f.X]

//夾具 B(巢狀): P(100,50; 120×50) > Q(20,10; 90×40; 菱形) > r(5,6; 100×30)、r2(150,60; 70×20)
//子內容包絡: Q 層 x 5..220(w 215) y 6..80(h 74) → Q 框 W = max(90, 215+56, 300) = 300, H = max(40, 62+74+26) = 162
//P 層 Q 之矩形 x 20..320 y 10..172 → P 框 W = max(120, 300+56, 300) = 356, H = max(50, 62+162+26) = 250
const fixB = () => ({
    P: N('P', null, 100, 50, 120, 50),
    Q: N('Q', 'P', 20, 10, 90, 40, { shape: 'diamond' }),
    r: N('r', 'Q', 5, 6, 100, 30),
    r2: N('r2', 'Q', 150, 60, 70, 20),
})
const listB = (f) => [f.P, f.Q, f.r, f.r2]

describe('常數(spec 數值)', () => {
    test('§14.3 框之版面常數: 左右內距 28、上留白 62、下留白 26、最小寬 300、框頭高 32、每多一行 17', () => {
        expect(SUBFLOW_LAYOUT.padX).toBe(28)
        expect(SUBFLOW_LAYOUT.padTop).toBe(62)
        expect(SUBFLOW_LAYOUT.padBottom).toBe(26)
        expect(SUBFLOW_LAYOUT.minFrameWidth).toBe(300)
        expect(SUBFLOW_LAYOUT.headHeight).toBe(32)
        expect(SUBFLOW_LAYOUT.headLineHeight).toBe(17)
    })
    test('§14.2 圓鈕外徑 22; §6 間隙 4(鈕寬 22 + 間隙 4 = 26)', () => {
        expect(CORNER_BUTTON.size).toBe(22)
        expect(CORNER_BUTTON.gap).toBe(4)
    })
    test('§14.3 圖層 z-index: 每層 10000, 框內連線 +2, 框內節點 +3', () => {
        expect(SUBFLOW_LAYER_Z.step).toBe(10000)
        expect(SUBFLOW_LAYER_Z.edge).toBe(2)
        expect(SUBFLOW_LAYER_Z.node).toBe(3)
    })
})

describe('框之版面(§14.3)', () => {
    test('W/H 與子節點畫面座標: 子內容包絡寬 250 + 56 = 306 > 節點寬 120 且 > 300; H = 62 + 90 + 26 = 178', () => {
        const f = fixA()
        const s = build(listA(f), [], ['P'])
        const fr = s.frames.get('P')
        //§14.3: W = max(120, 250 + 56, 300) = 306; H = max(50, 62 + 90 + 26) = 178
        expect(fr.width).toBe(306)
        expect(fr.height).toBe(178)
        //§14.3: 框之左上角即節點之左上角
        expect(fr.x).toBe(100)
        expect(fr.y).toBe(50)
        expect(s.rects.get('P')).toEqual({ x: 100, y: 50, w: 306, h: 178 })
        //§14.3: 子內容水平置中(左右各 (306 − 250)/2 = 28), 上緣距框頂 62; 包絡 x 起於 10、y 起於 20
        expect(s.rects.get('c1')).toEqual({ x: 100 + 28 + 0, y: 50 + 62 + 0, w: 80, h: 30 })
        expect(s.rects.get('c2')).toEqual({ x: 100 + 28 + 190, y: 50 + 62 + 50, w: 60, h: 40 })
        //§14.3: 框內子節點之畫面座標 = 框之內容原點 + 資料座標
        expect(s.viewById.get('c1').position).toEqual({ x: 128, y: 112 })
        expect(s.viewById.get('c2').position).toEqual({ x: 318, y: 162 })
        expect(s.offsets.get('c1')).toEqual({ x: 118, y: 92 })
        expect(s.offsets.get('c2')).toEqual({ x: 118, y: 92 })
    })
    test('框之 view 副本之寬高為 W/H', () => {
        const f = fixA()
        const s = build(listA(f), [], ['P'])
        expect(s.viewById.get('P').width).toBe(306)
        expect(s.viewById.get('P').height).toBe(178)
        expect(s.viewById.get('P').position).toEqual({ x: 100, y: 50 })
    })
    test('最小寬 300 且子內容置中: 子內容包絡寬 80 + 56 = 136, 節點寬 120 → W = 300, 子內容左緣距框 (300 − 80)/2 = 110', () => {
        const f = { P: N('P', null, 100, 50, 120, 50), a: N('a', 'P', 5, 7, 80, 30) }
        const s = build([f.P, f.a], [], ['P'])
        const fr = s.frames.get('P')
        expect(fr.width).toBe(300) //§14.3 minFrameWidth
        expect(fr.height).toBe(118) //max(50, 62 + 30 + 26)
        expect(s.rects.get('a')).toEqual({ x: 100 + 110, y: 50 + 62, w: 80, h: 30 })
    })
    test('節點本身較大時取節點寬高(W = 節點寬 500; H = 節點高 400), 子內容仍水平置中', () => {
        const f = { P: N('P', null, 100, 50, 500, 400), a: N('a', 'P', 5, 7, 80, 30) }
        const s = build([f.P, f.a], [], ['P'])
        const fr = s.frames.get('P')
        expect(fr.width).toBe(500)
        expect(fr.height).toBe(400)
        expect(s.rects.get('a').x).toBe(100 + (500 - 80) / 2)
        expect(s.rects.get('a').y).toBe(50 + 62)
    })
    test('opt.sizeOf 提供佈局尺寸(§14.3 之節點寬高)', () => {
        const f = fixA()
        const sizeOf = (n) => n.id === 'P' ? { width: 500, height: 400 } : { width: n.width, height: n.height }
        const s = build(listA(f), [], ['P'], { sizeOf })
        expect(s.frames.get('P').width).toBe(500)
        expect(s.frames.get('P').height).toBe(400)
        expect(s.rects.get('c1').x).toBe(100 + (500 - 250) / 2)
    })
    test('多行標題: 框頭增高 17 / 行, 上留白同增(§14.3)', () => {
        const f = fixA()
        //2 行: 框頭 49, 上留白 62 + 17 = 79; H = max(50, 79 + 90 + 26) = 195
        const s2 = build(listA(f), [], ['P'], { frameTitle: () => 'L1\nL2' })
        expect(s2.frames.get('P').lines).toEqual(['L1', 'L2'])
        expect(s2.frames.get('P').headHeight).toBe(49)
        expect(s2.frames.get('P').height).toBe(195)
        expect(s2.rects.get('c1').y).toBe(50 + 79)
        //3 行(混用 \r\n): 框頭 66, 上留白 96; H = 96 + 90 + 26 = 212
        const s3 = build(listA(f), [], ['P'], { frameTitle: () => 'a\r\nb\nc' })
        expect(s3.frames.get('P').headHeight).toBe(66)
        expect(s3.frames.get('P').height).toBe(212)
        expect(s3.rects.get('c2').y).toBe(50 + 96 + 50)
        //單行: 框頭 32, 上留白 62
        const s1 = build(listA(f), [], ['P'])
        expect(s1.frames.get('P').headHeight).toBe(32)
        expect(s1.frames.get('P').lines).toEqual(['name-P'])
    })
    test('標題 = opt.frameTitle(node)(字串)否則 node.name, 照原文; 子孫數為 count(§14.3)', () => {
        const f = fixA()
        const s0 = build(listA(f), [], ['P'])
        expect(s0.frames.get('P').title).toBe('name-P')
        expect(s0.frames.get('P').count).toBe(2)
        const s1 = build(listA(f), [], ['P'], { frameTitle: (n) => '  <' + n.id + '>  ' })
        expect(s1.frames.get('P').title).toBe('  <P>  ')
        expect(s1.counts.get('P')).toBe(2)
    })
    test('子孫數以比對鍵計: parent 寫 1 或 \'1\' 者皆計入 id 1 之框; 展開清單以 \'1\' 指定亦展開該框(§16.1; 原載嚴格相等, 2026-12-10 改)', () => {
        const nodes = [
            N(1, null, 0, 0, 100, 40),
            N('k1', 1, 0, 0, 60, 30),
            N('k2', '1', 0, 0, 60, 30),
            N('k3', '1', 100, 0, 60, 30),
            N('k4', '1', 200, 0, 60, 30),
        ]
        const s = build(nodes, [], ['1'])
        expect(s.frames.get(1).count).toBe(4)
        expect(s.frames.get('1').count).toBe(4)
        expect([...s.frames.keys()]).toEqual([1]) //表內之 id 為節點之原值
    })
    test('opt.sizeOf 收到 asFrame: 畫成框之節點為 true, 其他為 false(§14.3 框之節點寬高以宣告優先, 由呼叫端決定)', () => {
        const f = fixA()
        const calls = []
        const sizeOf = (n, asFrame) => {
            calls.push([n.id, asFrame])
            return { width: n.width, height: n.height }
        }
        build(listA(f), [], ['P'], { sizeOf })
        expect(calls.filter(c => c[1] === true).map(c => c[0])).toEqual(['P'])
        expect(calls.filter(c => c[1] === false).map(c => c[0]).sort()).toEqual(['X', 'c1', 'c2'])
    })
    test('框隨節點移動, 子節點之畫面座標同步移動(§14.3 內容原點於框隨節點移動時同步移動)', () => {
        const f1 = fixA()
        const s1 = build(listA(f1), [], ['P'])
        const f2 = fixA()
        f2.P.position = { x: 160, y: -30 } //dx = +60, dy = −80
        const s2 = build(listA(f2), [], ['P'])
        expect(s2.rects.get('c1').x - s1.rects.get('c1').x).toBe(60)
        expect(s2.rects.get('c1').y - s1.rects.get('c1').y).toBe(-80)
        expect(s2.rects.get('c2').x - s1.rects.get('c2').x).toBe(60)
        expect(s2.rects.get('c2').y - s1.rects.get('c2').y).toBe(-80)
    })
})

describe('框與節點之物件(§14.3, §14.4, §14.1)', () => {
    test('其他最上層節點位置不變且為原物件(===); 在 nodes 與 viewById 內', () => {
        const f = fixA()
        const s = build(listA(f), [], ['P'])
        expect(s.viewById.get('X')).toBe(f.X)
        expect(s.nodes.includes(f.X)).toBe(true)
        expect(s.hostById.has('X')).toBe(false)
        expect(f.X.position).toEqual({ x: 700, y: 33 })
    })
    test('有子節點但未展開之最上層節點仍為原物件(收合後回復原形)', () => {
        const f = fixA()
        const s = build(listA(f), [], [])
        expect(s.viewById.get('P')).toBe(f.P)
        expect(s.frames.size).toBe(0)
        expect(s.layerCount).toBe(0)
    })
    test('框為副本: shape 恆為 rectangle(節點為 diamond)、resizable:false、connectable:false; 宿主不被改動(§14.3 框一律為矩形)', () => {
        const f = fixA()
        const s = build(listA(f), [], ['P'])
        const v = s.viewById.get('P')
        expect(v).not.toBe(f.P)
        expect(v.shape).toBe('rectangle')
        expect(v.resizable).toBe(false)
        expect(v.connectable).toBe(false)
        expect(s.hostById.get('P')).toBe(f.P)
        expect(f.P.shape).toBe('diamond')
        expect(f.P.width).toBe(120)
        expect(f.P.height).toBe(50)
        expect(f.P.position).toEqual({ x: 100, y: 50 })
        expect(f.P.resizable).toBe(undefined)
    })
    test('框內子節點為副本, 宿主之資料座標不變, hostById 指回原物件(§14.4)', () => {
        const f = fixA()
        const s = build(listA(f), [], ['P'])
        for (const id of ['c1', 'c2']) {
            const v = s.viewById.get(id)
            expect(v).not.toBe(f[id])
            expect(s.hostById.get(id)).toBe(f[id])
            expect(v.name).toBe('name-' + id)
        }
        expect(f.c1.position).toEqual({ x: 10, y: 20 })
        expect(f.c2.position).toEqual({ x: 200, y: 70 })
    })
    test('展開後框收合其子之內部巢狀: 收合之子節點為副本但保有原形狀與尺寸(§14.3 收合後回復節點原本之形狀)', () => {
        const f = fixB()
        const s = build(listB(f), [], ['P']) //只展開 P, Q 為框內之一般節點
        const v = s.viewById.get('Q')
        expect(v).not.toBe(f.Q)
        expect(v.shape).toBe('diamond')
        expect(v.width).toBe(90)
        expect(v.height).toBe(40)
        expect(s.frames.has('Q')).toBe(false)
    })
    test('展開 id 不存在/無子節點者略過', () => {
        const f = fixA()
        const s = build(listA(f), [], ['nope', 'X', 'c1'])
        expect(s.frames.size).toBe(0)
        expect(s.expanded).toEqual([])
    })
})

describe('巢狀展開(§14.3 圖層與子框)', () => {
    test('子框尺寸與畫面座標: Q 框 300×162, P 框 356×250, 子內容水平置中', () => {
        const f = fixB()
        const s = build(listB(f), [], ['P', 'Q'])
        expect(s.frames.get('Q').width).toBe(300)
        expect(s.frames.get('Q').height).toBe(162)
        expect(s.frames.get('P').width).toBe(356)
        expect(s.frames.get('P').height).toBe(250)
        //Q 之矩形(含子框)為 P 層之子內容: 距 P 左 (356 − 300)/2 = 28, 距頂 62
        expect(s.rects.get('Q')).toEqual({ x: 100 + 28, y: 50 + 62, w: 300, h: 162 })
        //r、r2 於 Q 內: 包絡寬 215 → 左右各 (300 − 215)/2 = 42.5; 上緣 62
        expect(s.rects.get('r')).toEqual({ x: 128 + 42.5, y: 112 + 62, w: 100, h: 30 })
        expect(s.rects.get('r2')).toEqual({ x: 128 + 42.5 + 145, y: 112 + 62 + 54, w: 70, h: 20 })
        expect(s.expanded.sort()).toEqual(['P', 'Q'])
        expect(s.frames.get('P').count).toBe(3) //Q, r, r2
        expect(s.frames.get('Q').count).toBe(2)
    })
    test('子框之 view 亦 shape rectangle、resizable:false、connectable:false', () => {
        const f = fixB()
        const s = build(listB(f), [], ['P', 'Q'])
        const v = s.viewById.get('Q')
        expect(v.shape).toBe('rectangle')
        expect(v.resizable).toBe(false)
        expect(v.connectable).toBe(false)
        expect(f.Q.shape).toBe('diamond')
    })
    test('圖層依深度優先: P=1, Q=2, 後一個最上層框 P2=3; 其餘最上層節點為第 0 層', () => {
        const nodes = [
            N('P1', null, 0, 0, 120, 50),
            N('Q', 'P1', 20, 10, 90, 40),
            N('r', 'Q', 5, 6, 100, 30),
            N('P2', null, 1000, 17, 130, 60),
            N('s', 'P2', 9, 8, 70, 20),
            N('free', null, 2000, 77, 50, 25),
        ]
        const s = build(nodes, [], ['P2', 'Q', 'P1'])
        expect(s.layerOf.get('P1')).toBe(1)
        expect(s.layerOf.get('Q')).toBe(2)
        expect(s.layerOf.get('P2')).toBe(3)
        expect(s.layerOf.get('free')).toBe(0)
        expect(s.layerOf.get('r')).toBe(2)
        expect(s.layerOf.get('s')).toBe(3)
        expect(s.layerCount).toBe(3)
        expect(s.connsByLayer.length).toBe(4)
    })
    test('圖層 z-index: 框 k×10000; 框內節點 k×10000 + 3 + 節點 zIndex(夾在 [−3, 9996]); 第 0 層不設', () => {
        const f = fixB()
        f.r.zIndex = 5
        f.r2.zIndex = -50
        const s = build(listB(f), [], ['P', 'Q'])
        expect(s.viewById.get('P').zIndex).toBe(10000)
        expect(s.viewById.get('Q').zIndex).toBe(20000)
        expect(s.viewById.get('r').zIndex).toBe(20000 + 3 + 5)
        expect(s.viewById.get('r2').zIndex).toBe(20000 + 3 - 3) //夾在下限 −3
    })
    test('框內節點之 zIndex 上限 9996 與一般值(第 1 層)', () => {
        const nodes = [
            N('P', null, 0, 0, 120, 50),
            N('a', 'P', 0, 0, 40, 20),
            N('b', 'P', 100, 0, 40, 20, { zIndex: 5 }),
            N('c', 'P', 200, 0, 40, 20, { zIndex: 99999 }),
            N('d', 'P', 300, 0, 40, 20, { zIndex: -50 }),
        ]
        const s = build(nodes, [], ['P'])
        expect(s.viewById.get('a').zIndex).toBe(10003)
        expect(s.viewById.get('b').zIndex).toBe(10008)
        expect(s.viewById.get('c').zIndex).toBe(10003 + 9996) //夾在上限, 不越入第 2 層
        expect(s.viewById.get('d').zIndex).toBe(10000)
    })
    test('框與框內節點之 style: 不寫出 zIndex / z-index(圖層之值不被蓋掉), 其餘樣式照寫; 節點之 z 取 style 之 z 值, 皆無才取 zIndex; null 或非物件之 style 照原值(§14.3 圖層, 2026-12-09 補)', () => {
        const nodes = [
            N('P', null, 0, 0, 120, 50, { style: { zIndex: '40000', color: 'red' } }),
            N('a', 'P', 0, 0, 40, 20, { zIndex: 5, style: { color: 'blue' } }),
            N('b', 'P', 100, 0, 40, 20, { zIndex: 5, style: { 'z-index': '7', 'color': 'green' } }),
            N('c', 'P', 200, 0, 40, 20, { zIndex: 5, style: { zIndex: 9 } }),
            N('d', 'P', 300, 0, 40, 20, { style: null }),
            N('e', 'P', 400, 0, 40, 20, { style: 'opacity: 0.5' }),
        ]
        const s = build(nodes, [], ['P'])
        const v = (id) => s.viewById.get(id)
        expect(v('P').style).toEqual({ color: 'red' })
        expect(v('P').zIndex).toBe(10000)
        expect(v('a').style).toEqual({ color: 'blue' })
        expect(v('a').zIndex).toBe(10003 + 5) //style 無 z 值 → 取 node.zIndex
        expect(v('b').style).toEqual({ color: 'green' })
        expect(v('b').zIndex).toBe(10003 + 7) //style['z-index'] 優先於 node.zIndex
        expect(v('c').style).toEqual({})
        expect(v('c').zIndex).toBe(10003 + 9) //style.zIndex 優先於 node.zIndex
        expect(v('d').style).toBe(null)
        expect(v('d').zIndex).toBe(10003)
        expect(v('e').style).toBe('opacity: 0.5')
        //宿主之原物件不被改動
        expect(nodes[0].style).toEqual({ zIndex: '40000', color: 'red' })
        expect(nodes[2].style).toEqual({ 'z-index': '7', 'color': 'green' })
    })
    test('第 0 層之最上層節點不改 zIndex(原物件)', () => {
        const x = N('x', null, 5, 5, 50, 20, { zIndex: 77 })
        const nodes = [N('P', null, 100, 100, 120, 50), N('a', 'P', 0, 0, 40, 20), x]
        const s = build(nodes, [], ['P'])
        expect(s.viewById.get('x')).toBe(x)
        expect(x.zIndex).toBe(77)
    })
})

describe('圖層 z-index 純函式(§14.3)', () => {
    test('subflowLayerZ: 第 k 層 body = k×10000、edge = +2、node = +3; 第 0 層(含無效層)回 null', () => {
        expect(subflowLayerZ(1, 'body')).toBe(10000)
        expect(subflowLayerZ(1, 'edge')).toBe(10002)
        expect(subflowLayerZ(1, 'node')).toBe(10003)
        expect(subflowLayerZ(2, 'body')).toBe(20000)
        expect(subflowLayerZ(2, 'edge')).toBe(20002)
        expect(subflowLayerZ(2, 'node')).toBe(20003)
        expect(subflowLayerZ(0, 'body')).toBe(null)
        expect(subflowLayerZ(0, 'node')).toBe(null)
        expect(subflowLayerZ(-1, 'edge')).toBe(null)
    })
    test('subflowLayerZ(k, \'top\') 在全部圖層之上 = (k + 1) × 10000', () => {
        expect(subflowLayerZ(1, 'top')).toBe(20000)
        expect(subflowLayerZ(3, 'top')).toBe(40000)
        //第 k 層之最高節點 z(k×10000 + 3 + 9996)仍低於 top
        expect(subflowNodeZ(subflowLayerZ(3, 'node'), 99999)).toBeLessThan(subflowLayerZ(3, 'top'))
    })
    test('subflowNodeZ: 基準 + zIndex 夾在 [−3, 9996]; 非數值當 0', () => {
        expect(subflowNodeZ(10003, 0)).toBe(10003)
        expect(subflowNodeZ(10003, 12)).toBe(10015)
        expect(subflowNodeZ(10003, 9996)).toBe(19999)
        expect(subflowNodeZ(10003, 9997)).toBe(19999)
        expect(subflowNodeZ(10003, -3)).toBe(10000)
        expect(subflowNodeZ(10003, -4)).toBe(10000)
        expect(subflowNodeZ(10003, undefined)).toBe(10003)
        expect(subflowNodeZ(10003, 'abc')).toBe(10003)
    })
})

describe('連線(§14.3, §14.4, §14.5)', () => {
    test('同層(最上層)連線為原物件, 列於第 0 層; 未跨層則 crossLevel 為 false', () => {
        const f = fixA()
        const y = N('Y', null, 400, 400, 60, 30)
        const cn = { id: 'e-top', from: 'X', to: 'Y', points: [[1, 2]] }
        const s = build([...listA(f), y], [cn], ['P'])
        expect(s.connsByLayer[0].includes(cn)).toBe(true)
        expect(s.connsByLayer[0].find(c => c.id === 'e-top')).toBe(cn)
        expect(cn.points).toEqual([[1, 2]])
        expect(s.crossLevel).toBe(false)
        expect(s.connHostById.has('e-top')).toBe(false)
    })
    test('框內連線在該框之層, 為副本; points 為陣列形時平移至畫面座標; toDataPoints 換回與原資料相等', () => {
        const f = fixA()
        const orig = [[30, 40], [55, 66]]
        const cn = { id: 'e-in', from: 'c1', to: 'c2', points: orig.map(p => p.slice()) }
        const s = build(listA(f), [cn], ['P'])
        const got = s.connsByLayer[1].find(c => c.id === 'e-in')
        expect(got).toBeDefined()
        expect(got).not.toBe(cn)
        expect(s.connHostById.get('e-in')).toBe(cn)
        //內容原點 = (118, 92)
        expect(got.points).toEqual([[148, 132], [173, 158]])
        expect(s.connOffsets.get('e-in')).toEqual({ x: 118, y: 92 })
        expect(cn.points).toEqual(orig) //宿主不被改
        expect(toDataPoints(got.points, s.connOffsets.get('e-in'))).toEqual(orig)
        expect(s.connsByLayer[0].find(c => c.id === 'e-in')).toBeUndefined()
        expect(s.crossLevel).toBe(false)
    })
    test('points 為物件形時平移(保留其他欄位); toDataPoints 換回', () => {
        const f = fixA()
        const orig = [{ x: 30, y: 40, tag: 'k1' }, { x: 55, y: 66, tag: 'k2' }]
        const cn = { id: 'e-obj', from: 'c1', to: 'c2', points: orig.map(p => ({ ...p })) }
        const s = build(listA(f), [cn], ['P'])
        const got = s.connsByLayer[1].find(c => c.id === 'e-obj')
        expect(got.points).toEqual([{ x: 148, y: 132, tag: 'k1' }, { x: 173, y: 158, tag: 'k2' }])
        expect(cn.points).toEqual(orig)
        expect(toDataPoints(got.points, s.connOffsets.get('e-obj'))).toEqual(orig)
    })
    test('無法解析之 points 被刪除(副本不帶 points), 宿主不變', () => {
        const f = fixA()
        const bad = [[1, 2], [3, 'x']]
        const cn = { id: 'e-bad', from: 'c1', to: 'c2', points: bad }
        const s = build(listA(f), [cn], ['P'])
        const got = s.connsByLayer[1].find(c => c.id === 'e-bad')
        expect('points' in got).toBe(false)
        expect(cn.points).toBe(bad)
    })
    test('toDataPoints: 無偏移或無法解析時回原值', () => {
        const pts = [[1, 2]]
        expect(toDataPoints(pts, null)).toBe(pts)
        const bad = [[1, 'x']]
        expect(toDataPoints(bad, { x: 5, y: 6 })).toBe(bad)
        expect(toDataPoints(undefined, { x: 5, y: 6 })).toBe(undefined)
    })
    test('巢狀: 內層框內連線之轉折點平移至內層之內容原點(畫面座標)', () => {
        const f = fixB()
        const cn = { id: 'e-r', from: 'r', to: 'r2', points: [[30, 40]] }
        const s = build(listB(f), [cn], ['P', 'Q'])
        //r 畫面 (170.5, 174), 資料 (5, 6) → 原點 (165.5, 168)
        expect(s.connOffsets.get('e-r')).toEqual({ x: 165.5, y: 168 })
        expect(s.connsByLayer[2].find(c => c.id === 'e-r').points).toEqual([[195.5, 208]])
        expect(s.connsByLayer[1].length).toBe(0)
    })
    test('跨層連線: crossLevel 為 true 且不出現在任何 connsByLayer(§14.5)', () => {
        const f = fixA()
        const cn = { id: 'e-x', from: 'X', to: 'c1' }
        const s = build(listA(f), [cn], ['P'])
        expect(s.crossLevel).toBe(true)
        for (const layer of s.connsByLayer) expect(layer.some(c => c.id === 'e-x')).toBe(false)
        expect(s.connHostById.has('e-x')).toBe(false)
    })
    test('不同框之子節點間之連線亦為跨層(§14.5 兩端須同層)', () => {
        const nodes = [N('P1', null, 0, 0, 100, 40), N('a', 'P1', 1, 2, 30, 20), N('P2', null, 500, 7, 100, 40), N('b', 'P2', 3, 4, 30, 20)]
        const s = build(nodes, [{ id: 'e', from: 'a', to: 'b' }], ['P1', 'P2'])
        expect(s.crossLevel).toBe(true)
        for (const layer of s.connsByLayer) expect(layer.length).toBe(0)
    })
    test('框之收合: 其下之連線不畫(一端或兩端因祖先收合而不可見, §14.5)', () => {
        const f = fixA()
        const cn = { id: 'e-in', from: 'c1', to: 'c2' }
        const s = build(listA(f), [cn], [])
        for (const layer of s.connsByLayer) expect(layer.some(c => c.id === 'e-in')).toBe(false)
        expect(s.crossLevel).toBe(false) //兩端同層, 只是不可見
    })
    test('外層展開而內層收合: 內層子節點間之連線不畫', () => {
        const f = fixB()
        const cn = { id: 'e-r', from: 'r', to: 'r2' }
        const s = build(listB(f), [cn], ['P'])
        for (const layer of s.connsByLayer) expect(layer.some(c => c.id === 'e-r')).toBe(false)
    })
})

describe('可見性與 upVisible(§14.5, §14.7)', () => {
    test('收合之祖先使其下之節點不在 visible', () => {
        const f = fixB()
        const s0 = build(listB(f), [], [])
        expect([...s0.visible]).toEqual(['P'])
        const s1 = build(listB(f), [], ['P'])
        expect([...s1.visible].sort()).toEqual(['P', 'Q'])
        const s2 = build(listB(f), [], ['P', 'Q'])
        expect([...s2.visible].sort()).toEqual(['P', 'Q', 'r', 'r2'])
        //只展開內層 Q 而其祖先 P 收合: Q 不可見, 不成框
        const s3 = build(listB(f), [], ['Q'])
        expect([...s3.visible]).toEqual(['P'])
        expect(s3.frames.size).toBe(0)
        expect(s3.expanded).toEqual([])
    })
    test('upVisible: 可見者為自身; 不可見者為最近之可見祖先; 不在樹中為 null', () => {
        const f = fixB()
        const s0 = build(listB(f), [], [])
        expect(s0.upVisible('P')).toBe('P')
        expect(s0.upVisible('Q')).toBe('P')
        expect(s0.upVisible('r')).toBe('P')
        const s1 = build(listB(f), [], ['P'])
        expect(s1.upVisible('Q')).toBe('Q')
        expect(s1.upVisible('r2')).toBe('Q')
        const s2 = build(listB(f), [], ['P', 'Q'])
        expect(s2.upVisible('r')).toBe('r')
        expect(s2.upVisible('nope')).toBe(null)
    })
    test('node.hidden 之節點不展開: 無框, 其子孫不顯示(§14.7)', () => {
        const f = fixA()
        f.P.hidden = true
        const s = build(listA(f), [], ['P'])
        expect(s.frames.has('P')).toBe(false)
        expect(s.expanded).toEqual([])
        expect(s.visible.has('c1')).toBe(false)
        expect(s.visible.has('c2')).toBe(false)
        expect(s.layerCount).toBe(0)
    })
    test('upVisible: 宿主隱藏(node.hidden)之祖先不算可見, 略過再往上; 祖先皆隱藏者以最近之隱藏祖先代之; 目標自身所在層可見者為自身(§14.7)', () => {
        //A(最上層, 展開) > P(hidden) > X: P 不展開, X 不顯示; X 之最近可見祖先為 A, 不是畫面上沒有之 P
        const A = N('A', null, 0, 0, 100, 40)
        const P = N('P', 'A', 10, 10, 80, 30, { hidden: true })
        const X = N('X', 'P', 5, 5, 60, 20)
        const s = build([A, P, X], [], ['A'])
        expect(s.frames.has('A')).toBe(true) //前提: A 展開
        expect(s.visible.has('P')).toBe(true) //前提: P 所在層可見(其選取之保留同預設路徑)
        expect(s.visible.has('X')).toBe(false)
        expect(s.upVisible('X')).toBe('A')
        expect(s.upVisible('P')).toBe('P')
        //祖先皆隱藏: R(最上層, hidden) > Y → R(同預設路徑對隱藏節點之處置: 移至其位置; fitView 依 §13.4 略過)
        const R = N('R', null, 300, 0, 100, 40, { hidden: true })
        const Y = N('Y', 'R', 5, 5, 60, 20)
        const s2 = build([R, Y], [], ['R'])
        expect(s2.visible.has('Y')).toBe(false)
        expect(s2.upVisible('Y')).toBe('R')
    })
})

describe('covered(§14.4 整個落在較高圖層之框內者)', () => {
    test('第 0 層節點整個落在第 1 層框內 → covered; 僅部分重疊或在框外者不是; 框內子節點與框自身不是', () => {
        const nodes = [
            N('P', null, 0, 0, 120, 50),
            N('c', 'P', 0, 0, 80, 30), //框 = 300 × 118
            N('X', null, 10, 10, 40, 20), //整個在框內
            N('Y', null, 280, 100, 40, 30), //x 至 320 > 300, 只部分重疊
            N('Z', null, 400, 200, 40, 30), //框外
        ]
        const s = build(nodes, [], ['P'])
        expect(s.rects.get('P')).toEqual({ x: 0, y: 0, w: 300, h: 118 })
        expect(s.covered.has('X')).toBe(true)
        expect(s.covered.has('Y')).toBe(false)
        expect(s.covered.has('Z')).toBe(false)
        expect(s.covered.has('c')).toBe(false) //同層(框內)不被自己之框蓋住
        expect(s.covered.has('P')).toBe(false)
    })
    test('最上層節點之 zIndex(或 style.zIndex)高於框者畫在框上 → 不算 covered; 低於者仍 covered; 相等者依 DOM 次序(外審 2026-12-09, §14.4)', () => {
        const nodes = [
            N('EqB', null, 210, 10, 40, 20, { zIndex: 10000 }), //相等且在框之前: 框畫在其上
            N('P', null, 0, 0, 120, 50),
            N('c', 'P', 0, 0, 80, 30), //框 = 300 × 118, 第 1 層框之 z-index = 10000
            N('Hi', null, 10, 10, 40, 20, { zIndex: 10001 }),
            N('EqA', null, 60, 10, 40, 20, { zIndex: 10000 }), //相等且在框之後: 畫在框上
            N('St', null, 110, 10, 40, 20, { style: { zIndex: '20000' } }),
            N('Lo', null, 160, 10, 40, 20, { zIndex: 9999 }),
        ]
        const s = build(nodes, [], ['P'])
        expect(subflowLayerZ(1, 'body')).toBe(10000) //前提: 框之疊序
        const order = s.nodes.map(v => v.id)
        expect(order.indexOf('EqB')).toBeLessThan(order.indexOf('P')) //前提: DOM 次序
        expect(order.indexOf('EqA')).toBeGreaterThan(order.indexOf('P'))
        expect(s.covered.has('Hi')).toBe(false)
        expect(s.covered.has('St')).toBe(false)
        expect(s.covered.has('EqA')).toBe(false)
        expect(s.covered.has('EqB')).toBe(true)
        expect(s.covered.has('Lo')).toBe(true)
    })
    test('無任何展開之框 → covered 為空', () => {
        const f = fixA()
        expect(build(listA(f), [], []).covered.size).toBe(0)
    })
})

describe('viewPosOf(拖曳 ghost 覆寫框位置, §14.3 內容原點同步移動)', () => {
    test('覆寫框位置後, 子孫(含子框之子)一併平移; frames/rects/connOffsets 同步', () => {
        const f = fixB()
        const cn = { id: 'e-r', from: 'r', to: 'r2' }
        const base = build(listB(f), [cn], ['P', 'Q'])
        const s = build(listB(f), [cn], ['P', 'Q'], { viewPosOf: (id) => id === 'P' ? { x: 500, y: 400 } : null })
        //P 由 (100, 50) 移至 (500, 400): dx = 400, dy = 350
        expect(s.frames.get('P').x).toBe(500)
        expect(s.frames.get('P').y).toBe(400)
        expect(s.viewById.get('P').position).toEqual({ x: 500, y: 400 })
        for (const id of ['P', 'Q', 'r', 'r2']) {
            expect(s.rects.get(id).x - base.rects.get(id).x).toBe(400)
            expect(s.rects.get(id).y - base.rects.get(id).y).toBe(350)
            expect(s.rects.get(id).w).toBe(base.rects.get(id).w)
        }
        expect(s.viewById.get('r').position).toEqual({ x: 570.5, y: 524 })
        expect(s.connOffsets.get('e-r').x - base.connOffsets.get('e-r').x).toBe(400)
        //宿主之資料不被改
        expect(f.P.position).toEqual({ x: 100, y: 50 })
        expect(f.r.position).toEqual({ x: 5, y: 6 })
    })
})

describe('配色(§14.3 色)', () => {
    test('框線取外框色; 透明 → #9e9e9e', () => {
        expect(subflowPalette({ edgeColor: '#123456' }).line).toBe('#123456')
        expect(subflowPalette({ edgeColor: 'transparent' }).line).toBe('#9e9e9e')
        expect(subflowPalette({ edgeColor: 'rgba(10, 20, 30, 0)' }).line).toBe('#9e9e9e')
    })
    test('框頭底取底色; 白或透明 → #ececec', () => {
        expect(subflowPalette({ faceColor: '#ffcc00' }).head).toBe('#ffcc00')
        for (const c of ['#fff', '#ffffff', '#FFFFFF', 'white', 'transparent', 'rgba(255,255,255,0)']) {
            expect(subflowPalette({ faceColor: c }).head).toBe('#ececec')
        }
    })
    test('字色取節點字色, 未給 #333333', () => {
        expect(subflowPalette({ fontColor: '#112233' }).ink).toBe('#112233')
        expect(subflowPalette({}).ink).toBe('#333333')
        expect(subflowPalette(null).ink).toBe('#333333')
    })
    test('節點未給時取預設節點(defNode)之值', () => {
        const p = subflowPalette({}, { edgeColor: '#abcdef', faceColor: '#445566', fontColor: '#778899' })
        expect(p).toEqual({ line: '#abcdef', head: '#445566', ink: '#778899' })
        //節點自己之值優先於 defNode
        expect(subflowPalette({ edgeColor: '#010203' }, { edgeColor: '#abcdef' }).line).toBe('#010203')
    })
    test('節點與 defNode 皆未給: 外框依節點預設 #bbbbbb; 底色依節點預設 #ffffff(白)故框頭底 #ececec(§14.3 色, 2026-12-09 補)', () => {
        expect(NODE_DEFAULTS.edgeColor).toBe('#bbbbbb') //前提: 節點之預設外框色
        expect(NODE_DEFAULTS.faceColor).toBe('#ffffff') //前提: 節點之預設底色為白
        expect(subflowPalette({}, {})).toEqual({ line: NODE_DEFAULTS.edgeColor, head: '#ececec', ink: '#333333' })
        expect(subflowPalette(null)).toEqual({ line: NODE_DEFAULTS.edgeColor, head: '#ececec', ink: '#333333' })
    })
})

describe('標題行與框頭高(§14.3 框頭)', () => {
    test('titleLines 依 \\r\\n、\\r、\\n 分行, 照原文不改寫(不裁切空白)', () => {
        expect(titleLines('abc')).toEqual(['abc'])
        expect(titleLines('a\nb')).toEqual(['a', 'b'])
        expect(titleLines('a\r\nb')).toEqual(['a', 'b'])
        expect(titleLines('a\rb')).toEqual(['a', 'b'])
        expect(titleLines('a\r\nb\nc\rd')).toEqual(['a', 'b', 'c', 'd'])
        expect(titleLines('  x y  ')).toEqual(['  x y  '])
        expect(titleLines('a\n')).toEqual(['a', ''])
    })
    test('titleLines: 空字串/未給 → 單行', () => {
        expect(titleLines('')).toEqual([''])
        expect(titleLines(undefined)).toEqual([''])
        expect(titleLines(null)).toEqual([''])
    })
    test('subflowHeadHeight = 32 + 17 ×(行數 − 1)', () => {
        expect(subflowHeadHeight(1)).toBe(32)
        expect(subflowHeadHeight(2)).toBe(49)
        expect(subflowHeadHeight(3)).toBe(66)
        expect(subflowHeadHeight(5)).toBe(100)
    })
})

describe('與子流程鈕同角之讓位(§6)', () => {
    test('gearTakesCorner: hover 模式、設定開啟、可拖曳三條件皆成立才占角(8 種組合僅 1 種為 true)', () => {
        let trues = 0
        for (const trig of ['hover', 'click', 'dblclick']) {
            for (const en of [true, false]) {
                for (const dr of [true, false]) {
                    const r = gearTakesCorner(trig, en, dr)
                    const expected = trig === 'hover' && en && dr
                    expect(r).toBe(expected)
                    if (r) trues++
                }
            }
        }
        expect(trues).toBe(1)
    })
    test('expandButtonShift: 同角 26(= 鈕寬 22 + 間隙 4), 異角或齒輪不占角為 0', () => {
        const corners = ['top-left', 'top-right', 'bottom-right', 'bottom-left']
        for (const e of corners) {
            for (const g of corners) {
                expect(expandButtonShift(e, g)).toBe(e === g ? 26 : 0)
            }
            expect(expandButtonShift(e, null)).toBe(0)
        }
    })
    test('subflowHeadInsets: 無圓鈕之側為基本內距 12; 上緣兩角有圓鈕之側讓出其寬; 下緣之角不影響標題', () => {
        //圓鈕伸入框內之寬 = 外徑 22 − 外凸 7 = 15, 另加間隙 4, 扣框線 1.5 → 17.5(spec §14.3 只規定「讓出其寬」, 數值依 §14.2/§6 之鈕幾何推得)
        const one = (22 - 7) + 4 - 1.5
        expect(subflowHeadInsets('bottom-left', null)).toEqual({ left: 12, right: 12 })
        expect(subflowHeadInsets('bottom-right', null)).toEqual({ left: 12, right: 12 })
        expect(subflowHeadInsets('top-left', null)).toEqual({ left: one, right: 12 })
        expect(subflowHeadInsets('top-right', null)).toEqual({ left: 12, right: one })
        //齒輪在上緣另一角: 兩側各一鈕, 對稱
        expect(subflowHeadInsets('top-left', 'top-right')).toEqual({ left: one, right: one })
        expect(subflowHeadInsets('bottom-left', 'top-right')).toEqual({ left: 12, right: one })
    })
    test('subflowHeadInsets: 齒輪與展開/收合鈕同在上緣之一角 → 該側再讓一鈕寬(26)', () => {
        const one = (22 - 7) + 4 - 1.5
        const two = one + 26
        expect(subflowHeadInsets('top-left', 'top-left')).toEqual({ left: two, right: 12 })
        expect(subflowHeadInsets('top-right', 'top-right')).toEqual({ left: 12, right: two })
        expect(two).toBeGreaterThan(one)
    })
})

describe('rect.mjs(§10 矩形之單一實作)', () => {
    test('bboxOf: 空陣列/非陣列 → null', () => {
        expect(bboxOf([])).toBe(null)
        expect(bboxOf(undefined)).toBe(null)
        expect(bboxOf(null)).toBe(null)
    })
    test('bboxOf: 單一矩形為其自身', () => {
        expect(bboxOf([{ x: 3, y: 4, w: 5, h: 6 }])).toEqual({ x: 3, y: 4, w: 5, h: 6 })
    })
    test('bboxOf: 多矩形之最小外接矩形(含負座標)', () => {
        //左 −10, 上 −4, 右 max(10, 35) = 35, 下 max(15, 46) = 46 → w 45, h 50
        const b = bboxOf([{ x: -10, y: 5, w: 20, h: 10 }, { x: 30, y: -4, w: 5, h: 50 }, { x: 0, y: 0, w: 1, h: 1 }])
        expect(b).toEqual({ x: -10, y: -4, w: 45, h: 50 })
    })
    test('rectContains: 邊界相等算包含; 任一邊超出 1 不算', () => {
        const outer = { x: 10, y: 20, w: 100, h: 60 }
        expect(rectContains(outer, outer)).toBe(true)
        expect(rectContains(outer, { x: 11, y: 22, w: 30, h: 10 })).toBe(true)
        expect(rectContains(outer, { x: 9, y: 20, w: 50, h: 10 })).toBe(false) //左超出 1
        expect(rectContains(outer, { x: 10, y: 19, w: 50, h: 10 })).toBe(false) //上超出 1
        expect(rectContains(outer, { x: 10, y: 20, w: 101, h: 10 })).toBe(false) //右超出 1
        expect(rectContains(outer, { x: 10, y: 20, w: 50, h: 61 })).toBe(false) //下超出 1
        expect(rectContains(outer, { x: 60, y: 30, w: 50, h: 50 })).toBe(true) //右下邊界相等
    })
    test('rectContains: 內矩形較大不算包含', () => {
        expect(rectContains({ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 20, h: 20 })).toBe(false)
    })
    test('growRect: 四周各加 d; d 為負時寬高不小於 0(rect.mjs 契約; 2026-12-09 mutcheck 補案 M082)', () => {
        expect(growRect({ x: 10, y: 20, w: 30, h: 40 }, 5)).toEqual({ x: 5, y: 15, w: 40, h: 50 })
        expect(growRect({ x: 10, y: 20, w: 30, h: 40 }, -5)).toEqual({ x: 15, y: 25, w: 20, h: 30 })
        //w + 2d 介於 0 與 1 之間及小於 0 者皆取 0(不得取 1)
        expect(growRect({ x: 0, y: 0, w: 10, h: 10.5 }, -5)).toEqual({ x: 5, y: 5, w: 0, h: 0.5 })
        expect(growRect({ x: 0, y: 0, w: 4, h: 3 }, -5)).toEqual({ x: 5, y: 5, w: 0, h: 0 })
    })
})
