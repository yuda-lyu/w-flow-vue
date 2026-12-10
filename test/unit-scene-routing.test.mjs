/**
 * 場景繞線與連線之上移(spec/流程_互動契約.md §17.1~§17.8; Gitea #323 C 輪)。
 *
 * 規格(每案之斷言註解標明對應之節):
 * S1 §17.1/§17.2 純函式 routeScene: step/smoothstep 無轉折點之連線, 預設路徑穿過同層節點者改道(不穿過該節點之不可通行區);
 *    未穿過者不改道; 其他層、宿主隱藏之節點不為障礙; bezier/straight 與有轉折點者不改道。
 * S2 §17.2 收合框: 非端點之收合框連頁籤為障礙(只穿過頁籤亦改道); 為端點者只計框(穿過自己之頁籤不改道)。
 * S3 §17.2 群組外框: 與兩端皆不相交者為障礙; 與起點或迄點相交者不為障礙。
 * S4 §17.4 節點矩形含量測尺寸(展開之框以框之尺寸); 路徑帶兩端之座標(= resolveConnEndpoints)。
 * S5 §17.6 上移: 穿過較其層為高之展開框之內部者移至所穿過之最高層; 端點之框、同層或較低層之框、改道後不穿過者不上移;
 *    無改道且無上移時各層陣列為輸入本身(§17.8)。
 * S6 §17.5 出入段長 = defConn.defOffset(與 EdgeWrapper 同一 offset)。
 * W1 §17.8 預設路徑之結構守門: 無階層(含 groups 為空陣列)時 sceneRouting 為 null、avoidRoute 之呼叫計數不變、
 *    各 EdgeRenderer 之 routes 與各 EdgeWrapper 之 route 為 null、第 0 層連線陣列即 opt.conns、路徑字串為預設路徑。
 * W2 §17.1/§17.4 子流程(收合與展開): 穿過收合節點與展開之框之 step 連線改道; EdgeWrapper 之路徑即避障路徑。
 * W3 §17.4 EdgeWrapper 只在 route 之兩端與當下兩端完全相等(===)時採用。
 * W4 §17.6 上移: 穿過展開之框之 bezier 畫在第 1 層之容器(z-index 10002), 收合後回第 0 層; 第 0 層節點之 zIndex 不夾值。
 * W5 §17.1 群組: 預設路徑穿過收合框(或其頁籤)之 step 連線改道。
 * W6 §17.8 有階層而無改道且無上移: 各層連線陣列為子流程之場景之陣列本身。
 * W7 §17.7 拖曳中(含框頭拖曳, 場景隨 ghost 重建)不重算繞線, 放開後重算。
 * S7 外審補案(2026-12-10): §17.2 出入段穿過之窄節點不計為改道之原因; 外框之框身與頁籤分別判定; 查找量以障礙數為界;
 *    §17.6 未畫在畫面上之框不使連線上移; smoothstep 以圓角後之幾何判定上移。
 * W8 外審補案(2026-12-10): §17.6 openConnInfoPopup 找得到已上移之連線; 被收合之群組藏起之框不使連線上移;
 *    第 2 層連線容器 z 20002; 第 0 層節點之 zIndex 逾界亦不夾值; §17.1 代理連線(step)亦避障。
 * S8 變異檢查補案(2026-12-10): §17.2 水平遠距之查找量、與查詢範圍不相交之障礙不被逐一判定、連線所在之層無障礙時不拋錯;
 *    §17.6 bezier 以該連線之 curvature 判定上移。
 * S9 §17.12(Gitea #326): routeScene 之 obstacleRects(節點類障礙之矩形覆寫)與 lift:false(不上移)各自生效;
 *    兩者並用時, 未穿過收合矩形之 step 不入 routes(同收合時)、無上移、connsByLayer 為輸入本身; 端點仍接在框之外框;
 *    未給時逐項同先前(§17.8 末項)。
 * W9 §17.12 元件: opt.nodesSubflowFrameCoversConns 為 true 時展開 A 不使 cXYb 上移、cXY 之路徑與收合時逐字相同;
 *    false(與未給)同 W4; 執行期改值即重算。
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import EdgeWrapper from '../src/components/edges/EdgeWrapper.vue'
import EdgeRenderer from '../src/components/edges/EdgeRenderer.vue'
import { calculateStepPoints } from '../src/js/stepRouting.mjs'
import { getStepPath, getPathPolyline } from '../src/js/edgePath.mjs'
import { polylineCrossesRect, growRect } from '../src/js/rect.mjs'
import { resolveConnEndpoints } from '../src/js/geometry.mjs'
import { IdMap } from '../src/js/elementId.mjs'

//本輪新增之模組以動態匯入取得: 修正前之複本(無此二模組)上, 只有用到者之案失敗, 元件層之案(W 段)照跑而以斷言轉紅(先紅後綠之對照)
let routeScene
let avoidRouteStats
beforeAll(async () => {
    try {
        ({ routeScene } = await import('../src/js/sceneRouting.mjs'))
        ;({ avoidRouteStats } = await import('../src/js/avoidRouting.mjs'))
    }
    catch (e) {
        //修正前之複本: 模組不存在
    }
})

//W 段之獨立判定(不沿用實作之 rect.mjs): 正交折線之某段是否進入矩形之內部(沿邊不算)
const crossesOrtho = (pts, r) => pts.some((p, i) => {
    if (i === 0) return false
    const a = pts[i - 1]
    if (a.y === p.y) return a.y > r.y && a.y < r.y + r.h && Math.min(a.x, p.x) < r.x + r.w && Math.max(a.x, p.x) > r.x
    if (a.x === p.x) return a.x > r.x && a.x < r.x + r.w && Math.min(a.y, p.y) < r.y + r.h && Math.max(a.y, p.y) > r.y
    throw new Error('非正交之段')
})
//step 路徑字串('M x,y L x,y ...')之點列
const ptsOfD = (d) => d.split(/[ML]/).map(s => s.trim()).filter(Boolean).map(s => {
    const [x, y] = s.split(',').map(Number)
    return { x, y }
})

const R = (x, y, w, h) => ({ x, y, w, h })
const P = (x, y) => ({ x, y })
const N =(id, x, y, w, h, extra) => ({ id, name: 'N-' + id, position: { x, y }, width: w, height: h, ...(extra || {}) })
const C = (id, from, to, extra) => ({ id, from, to, type: 'step', fromPosition: 'right', toPosition: 'left', ...(extra || {}) })
const rectOf = (n) => R(n.position.x, n.position.y, n.width, n.height)
//預設路徑(與 EdgeWrapper 之 routingNodes 同: 只以兩端節點)
const basePoly = (c, src, tgt, internals) => {
    const ep = resolveConnEndpoints(c, src, tgt, internals || null, {}, {})
    return calculateStepPoints(ep.sourceX, ep.sourceY, ep.sourcePosition, ep.targetX, ep.targetY, ep.targetPosition, 24, [src, tgt], internals || null)
}

describe('S1 節點障礙(§17.1、§17.2)', () => {
    const A = N('a', 0, 0, 100, 40)
    const B = N('b', 400, 10, 100, 40)
    const M = N('m', 200, -10, 60, 70) //擋在 a 與 b 之間
    test('預設路徑穿過同層節點 → 改道; 不穿過其不可通行區(外擴 12); 帶兩端之座標', () => {
        const c = C('c1', 'a', 'b')
        expect(polylineCrossesRect(basePoly(c, A, B), rectOf(M))).toBe(true) //前提
        const r = routeScene({ layers: [[c]], nodes: [A, B, M] })
        const rt = r.routes.get('c1')
        expect(rt).toBeTruthy()
        expect(r.stats).toEqual({ routed: 1, tried: 1, lifted: 0 })
        expect(polylineCrossesRect(rt.points, growRect(rectOf(M), 12))).toBe(false)
        //§17.4 路徑帶兩端之座標(同 resolveConnEndpoints)
        expect({ sourceX: rt.sourceX, sourceY: rt.sourceY, targetX: rt.targetX, targetY: rt.targetY }).toEqual({ sourceX: 100, sourceY: 20, targetX: 400, targetY: 30 })
        expect(rt.points[0]).toEqual({ x: 100, y: 20 })
        expect(rt.points[rt.points.length - 1]).toEqual({ x: 400, y: 30 })
        //§17.2 兩端節點亦為障礙: 路徑不進入兩端節點之內部
        expect(polylineCrossesRect(rt.points, rectOf(A))).toBe(false)
        expect(polylineCrossesRect(rt.points, rectOf(B))).toBe(false)
    })
    test('未穿過 → 不改道(預設路徑與先前相同); 其他層、宿主隱藏之節點不為障礙', () => {
        const c = C('c1', 'a', 'b')
        const far = N('m', 200, 300, 60, 70)
        expect(routeScene({ layers: [[c]], nodes: [A, B, far] }).routes.size).toBe(0)
        const r1 = routeScene({ layers: [[c]], nodes: [A, B, M], layerOfNode: (n) => (n.id === 'm' ? 1 : 0) })
        expect(r1.routes.size).toBe(0)
        expect(r1.stats.tried).toBe(0)
        expect(routeScene({ layers: [[c]], nodes: [A, B, { ...M, hidden: true }] }).routes.size).toBe(0)
    })
    test('smoothstep 亦改道; bezier / straight / 未給 type(預設 bezier)與有轉折點者不改道(§17.1、§17.3)', () => {
        expect(routeScene({ layers: [[C('c1', 'a', 'b', { type: 'smoothstep' })]], nodes: [A, B, M] }).routes.size).toBe(1)
        for (const extra of [{ type: 'bezier' }, { type: 'straight' }, { type: undefined }, { points: [[150, 120]] }]) {
            const r = routeScene({ layers: [[C('c1', 'a', 'b', extra)]], nodes: [A, B, M] })
            expect(r.routes.size).toBe(0)
            expect(r.stats.tried).toBe(0)
        }
        //defConn.type 為 step 時未給 type 之連線改道
        expect(routeScene({ layers: [[C('c1', 'a', 'b', { type: undefined })]], nodes: [A, B, M], defConn: { type: 'step' } }).routes.size).toBe(1)
    })
    test('隱藏之連線、端點缺或隱藏者略過', () => {
        expect(routeScene({ layers: [[C('c1', 'a', 'b', { hidden: true })]], nodes: [A, B, M] }).routes.size).toBe(0)
        expect(routeScene({ layers: [[C('c1', 'a', 'zz')]], nodes: [A, B, M] }).routes.size).toBe(0)
        expect(routeScene({ layers: [[C('c1', 'a', 'b')]], nodes: [A, { ...B, hidden: true }, M] }).routes.size).toBe(0)
    })
    test('多層: 第 k 層之連線只避第 k 層之節點', () => {
        const lo = (n) => (n.id === 'm' ? 2 : (n.id === 'a' || n.id === 'b' ? 2 : 0))
        const r = routeScene({ layers: [[], [], [C('c1', 'a', 'b')]], nodes: [A, B, M], layerOfNode: lo })
        expect(r.routes.size).toBe(1)
        const r0 = routeScene({ layers: [[], [], [C('c1', 'a', 'b')]], nodes: [A, B, M], layerOfNode: (n) => (n.id === 'm' ? 0 : 2) })
        expect(r0.routes.size).toBe(0)
    })
})

describe('S2 收合框(§17.2)', () => {
    //a 在左上, 其右側出線 y=-20 水平經過收合框之頁籤(x 300..400, y -30..0), 不經框身(y ≥ 0)
    const A = N('a', 0, -40, 100, 40)
    const T = N('t', 650, 0, 100, 40) //一般節點, 自上方進入
    const box = { boxId: 'G#box', layer: 0, rect: R(300, 0, 300, 40), tab: R(300, -30, 100, 30) }
    const boxNode = { id: 'G#box', position: { x: 300, y: 0 }, width: 300, height: 40, shape: 'rectangle', groupBox: true }
    test('非端點之收合框: 只穿過頁籤亦改道, 路徑不進入頁籤', () => {
        const c = C('c1', 'a', 't', { toPosition: 'top' })
        const base = basePoly(c, A, T)
        expect(polylineCrossesRect(base, box.tab)).toBe(true) //前提: 穿過頁籤
        expect(polylineCrossesRect(base, box.rect)).toBe(false) //前提: 不穿過框身
        const r = routeScene({ layers: [[c]], nodes: [A, T, boxNode], boxes: [box] })
        const rt = r.routes.get('c1')
        expect(rt).toBeTruthy()
        expect(polylineCrossesRect(rt.points, box.tab)).toBe(false)
    })
    test('為端點之收合框: 只計框身, 穿過自己之頁籤不改道', () => {
        //迄點為收合框之上緣(x 450): 預設路徑經頁籤之高度水平前進
        const c = C('c1', 'a', 'G#box', { toPosition: 'top' })
        const base = basePoly(c, A, boxNode)
        expect(polylineCrossesRect(base, box.tab)).toBe(true) //前提
        const r = routeScene({ layers: [[c]], nodes: [A, boxNode], boxes: [box] })
        expect(r.routes.size).toBe(0)
        expect(r.stats.tried).toBe(0)
    })
})

describe('S3 群組外框(§17.2)', () => {
    const A = N('a', 0, 0, 100, 40)
    const B = N('b', 600, 0, 100, 40)
    const outline = { layer: 0, rect: R(250, -60, 200, 160), tab: R(250, -84, 80, 24) }
    test('與兩端皆不相交之外框為障礙: 改道且不穿過外框連頁籤', () => {
        const c = C('c1', 'a', 'b')
        const r = routeScene({ layers: [[c]], nodes: [A, B], outlines: [outline] })
        const rt = r.routes.get('c1')
        expect(rt).toBeTruthy()
        expect(polylineCrossesRect(rt.points, outline.rect)).toBe(false)
        expect(polylineCrossesRect(rt.points, outline.tab)).toBe(false)
    })
    test('與起點或迄點相交之外框不為障礙(端點在群組內須越過外框)', () => {
        const inS = { ...outline, rect: R(-20, -60, 300, 160) } //含 a
        const inT = { ...outline, rect: R(420, -60, 300, 160) } //含 b
        for (const o of [inS, inT]) {
            const c = C('c1', 'a', 'b')
            expect(polylineCrossesRect(basePoly(c, A, B), o.rect)).toBe(true) //前提
            expect(routeScene({ layers: [[c]], nodes: [A, B], outlines: [o] }).routes.size).toBe(0)
        }
    })
})

describe('S4 量測尺寸與兩端(§17.4)', () => {
    test('障礙之矩形取量測尺寸(展開之框即框之尺寸): 宣告小而量測大者改道', () => {
        const A = N('a', 0, 0, 100, 40)
        const B = N('b', 600, 0, 100, 40)
        const F = N('f', 250, 100, 100, 40) //宣告不擋
        const c = C('c1', 'a', 'b')
        expect(routeScene({ layers: [[c]], nodes: [A, B, F] }).routes.size).toBe(0)
        const internals = new Map([['f', { width: 200, height: 300 }]]) //量測: y 100..400? 不擋; 改 y
        const F2 = N('f', 250, -200, 100, 40)
        expect(routeScene({ layers: [[c]], nodes: [A, B, F2] }).routes.size).toBe(0) //宣告: y -200..-160 不擋
        const r = routeScene({ layers: [[c]], nodes: [A, B, F2], internals })
        expect(r.routes.size).toBe(1) //量測: y -200..100 擋住 y=20
        expect(polylineCrossesRect(r.routes.get('c1').points, R(250, -200, 200, 300))).toBe(false)
    })
})

describe('S5 上移(§17.6)', () => {
    const A = N('a', 0, 0, 100, 40)
    const B = N('b', 600, 0, 100, 40)
    const bz = (extra) => C('c1', 'a', 'b', { type: 'bezier', ...(extra || {}) })
    const frame = (id, layer, x, y, w, h) => [id, { layer, x, y, width: w, height: h }]
    //展開之框即畫面上之節點(§17.6 只計畫在畫面上之框): 未列於 nodes 之框以其矩形補為節點
    const rs = (input) => {
        const nodes = input.nodes.slice()
        for (const [id, f] of (input.frames || [])) {
            if (!nodes.some(n => n.id === id)) nodes.push(N(id, f.x, f.y, f.width, f.height))
        }
        return routeScene({ ...input, nodes })
    }
    test('穿過較高層之框 → 移至所穿過之最高層; 第 0 層陣列移除、該層陣列加入', () => {
        const c = bz()
        const other = C('c2', 'a', 'b', { type: 'bezier', fromPosition: 'top', toPosition: 'top' })
        const frames = new Map([frame('F1', 1, 250, -20, 100, 80), frame('F3', 3, 400, -20, 50, 80), frame('F2', 2, 250, 300, 100, 80)])
        const layers = [[c, other], [], []]
        const r = rs({ layers, nodes: [A, B], frames })
        expect(r.lifted.get('c1')).toBe(3) //穿過 F1(1)與 F3(3), 取最高
        expect(r.connsByLayer[0]).toEqual([other]) //other 自上方繞, 不穿過
        expect(r.connsByLayer[3]).toEqual([c])
        expect(r.connsByLayer[1]).toBe(layers[1]) //未動之層為輸入本身
        expect(layers[0]).toEqual([c, other]) //輸入不被改寫
        expect(r.stats.lifted).toBe(1)
    })
    test('端點之框、同層或較低層之框、框之邊上不上移', () => {
        const c = bz()
        //端點 a 為框(展開之框即其節點)
        expect(rs({ layers: [[c]], nodes: [A, B], frames: new Map([frame('a', 1, 0, 0, 100, 40)]) }).lifted.size).toBe(0)
        //連線在第 1 層, 框為第 1 層
        expect(rs({ layers: [[], [c]], nodes: [A, B], frames: new Map([frame('F', 1, 250, -20, 100, 80)]) }).lifted.size).toBe(0)
        //直線沿框之上緣(邊上不算)
        const s = C('c1', 'a', 'b', { type: 'straight' })
        expect(rs({ layers: [[s]], nodes: [A, B], frames: new Map([frame('F', 1, 250, 20, 100, 80)]) }).lifted.size).toBe(0)
        expect(rs({ layers: [[s]], nodes: [A, B], frames: new Map([frame('F', 1, 250, 19, 100, 80)]) }).lifted.get('c1')).toBe(1)
    })
    test('改道後不穿過之 step 不上移(以避障路徑判定); 有轉折點者以轉折點路徑判定', () => {
        //框之本體亦為同層之節點(第 0 層之障礙), 其內容在第 1 層
        const F = N('F', 250, -20, 100, 80)
        const frames = new Map([frame('F', 1, 250, -20, 100, 80)])
        const lo = () => 0
        const r = routeScene({ layers: [[C('c1', 'a', 'b')]], nodes: [A, B, F], frames, layerOfNode: lo })
        expect(r.routes.size).toBe(1)
        expect(r.lifted.size).toBe(0)
        //轉折點經框內 → 上移; 轉折點在框外 → 不上移
        const w1 = routeScene({ layers: [[C('c1', 'a', 'b', { points: [[300, 20]] })]], nodes: [A, B, F], frames, layerOfNode: lo })
        expect(w1.lifted.get('c1')).toBe(1)
        const w2 = routeScene({ layers: [[C('c1', 'a', 'b', { points: [[300, 200]] })]], nodes: [A, B, F], frames, layerOfNode: lo })
        expect(w2.lifted.size).toBe(0)
    })
    test('bezier 之上移以取樣之曲線判定(非端點直線): 直線不穿過而曲線穿過之框上移', () => {
        //bottom → bottom 之曲線往下彎; 框在兩端連線之正中、略低於端點
        const c = C('c1', 'a', 'b', { type: 'bezier', fromPosition: 'bottom', toPosition: 'bottom' })
        const ep = resolveConnEndpoints(c, A, B, null, {}, {})
        const poly = getPathPolyline('bezier', { ...ep })
        const fr = R(300, 140, 100, 20) //y 140..160: 直線 y=40 之下方; 曲線於中段約 y 148~153 經過
        expect(polylineCrossesRect([{ x: ep.sourceX, y: ep.sourceY }, { x: ep.targetX, y: ep.targetY }], fr)).toBe(false)
        expect(polylineCrossesRect(poly, fr)).toBe(true) //前提: 曲線穿過
        expect(rs({ layers: [[c]], nodes: [A, B], frames: new Map([frame('F', 1, fr.x, fr.y, fr.w, fr.h)]) }).lifted.get('c1')).toBe(1)
    })
    test('無改道且無上移: connsByLayer 為輸入本身(§17.8)', () => {
        const layers = [[bz()], []]
        const r = rs({ layers, nodes: [A, B], frames: new Map([frame('F', 1, 250, 300, 100, 80)]) })
        expect(r.connsByLayer).toBe(layers)
        const r2 = routeScene({ layers, nodes: [A, B] })
        expect(r2.connsByLayer).toBe(layers)
    })
})

describe('S6 出入段長 = defConn.defOffset(§17.5)', () => {
    test('defOffset 40: 改道路徑之第一段 ≥ 40', () => {
        const A = N('a', 0, 0, 100, 40)
        const B = N('b', 500, 10, 100, 40)
        const M = N('m', 200, -10, 60, 70)
        const r = routeScene({ layers: [[C('c1', 'a', 'b')]], nodes: [A, B, M], defConn: { defOffset: 40 } })
        const pts = r.routes.get('c1').points
        expect(pts[1].y).toBe(20)
        expect(pts[1].x - 100).toBeGreaterThanOrEqual(40)
        expect(polylineCrossesRect(pts, growRect(rectOf(M), 20))).toBe(false) //不可通行區 = defOffset / 2
    })
})

describe('S7 外審補案(2026-12-10)', () => {
    test('§17.2 出入段穿過之窄節點無從避開: 不計為改道之原因(不呼叫避障)(F1)', () => {
        const A = N('a', 0, 0, 100, 40)
        const T = N('t', 103, 15, 5, 10) //起點出入段 (100,20)→(124,20) 穿過; 外擴 12 不含 (124,20)
        const B = N('b', 400, 0, 100, 40)
        const c = C('c1', 'a', 'b')
        expect(polylineCrossesRect(basePoly(c, A, B), rectOf(T))).toBe(true) //前提: 預設路徑穿過
        const r = routeScene({ layers: [[c]], nodes: [A, T, B] })
        expect(r.stats.tried).toBe(0)
        expect(r.routes.size).toBe(0)
        //對照: 同一節點移出出入段(x 200)即改道
        const r2 = routeScene({ layers: [[c]], nodes: [A, { ...T, position: { x: 200, y: 15 } }, B] })
        expect(r2.routes.size).toBe(1)
    })
    test('§17.2 外框之框身與頁籤分別判定: 端點只碰外接矩形之空白者, 外框仍為障礙(F6)', () => {
        const outline = { layer: 0, rect: R(300, 0, 300, 40), tab: R(312, -30, 88, 30) }
        const S = N('s', 500, -20, 20, 10) //與框身、頁籤皆不相交, 只與兩者之外接矩形相交
        const T = N('t', 100, -35, 100, 40)
        const c = C('c1', 's', 't', { fromPosition: 'left', toPosition: 'right' })
        const base = basePoly(c, S, T)
        expect(polylineCrossesRect(base, outline.tab)).toBe(true) //前提: 預設路徑穿過頁籤
        const r = routeScene({ layers: [[c]], nodes: [S, T], outlines: [outline] })
        const rt = r.routes.get('c1')
        expect(rt).toBeTruthy()
        expect(crossesOrtho(rt.points, outline.tab)).toBe(false)
        expect(crossesOrtho(rt.points, outline.rect)).toBe(false)
        //對照: 端點與框身相交者照舊不為障礙
        const S2 = N('s', 500, -20, 20, 30) //y -20..10 與框身(y 0..40)相交
        expect(routeScene({ layers: [[C('c1', 's', 't', { fromPosition: 'left', toPosition: 'right' })]], nodes: [S2, T], outlines: [outline] }).routes.size).toBe(0)
    })
    test('§17.6 未畫在畫面上之框(不在端點查找用之節點內)不使連線上移(F7)', () => {
        const A = N('a', 0, 0, 100, 40)
        const B = N('b', 600, 0, 100, 40)
        const c = C('c1', 'a', 'b', { type: 'bezier' })
        const frames = new Map([['F', { layer: 1, x: 250, y: -20, width: 100, height: 80 }]])
        expect(routeScene({ layers: [[c]], nodes: [A, B], frames }).lifted.size).toBe(0)
        expect(routeScene({ layers: [[c]], nodes: [A, B, N('F', 250, -20, 100, 80)], frames }).lifted.get('c1')).toBe(1)
    })
    test('§17.6 smoothstep 以圓角後之幾何判定上移: 折線不穿過而圓角切入框之角者上移(F3)', () => {
        const A = N('a', -100, -20, 100, 40) //右緣中點 (0,0)
        const B = N('b', 100, 0, 100, 40) //左緣中點 (100,20)
        const fr = R(-200, 1, 249, 300) //右緣 x 49、上緣 y 1
        const F = N('F', fr.x, fr.y, fr.w, fr.h)
        const frames = new Map([['F', { layer: 1, x: fr.x, y: fr.y, width: fr.w, height: fr.h }]])
        const step = C('c1', 'a', 'b')
        const base = basePoly(step, A, B)
        expect(base).toEqual([P(0, 0), P(50, 0), P(50, 20), P(100, 20)]) //前提: 轉角 (50,0)
        expect(polylineCrossesRect(base, fr)).toBe(false) //前提: 折線不穿過
        expect(routeScene({ layers: [[step]], nodes: [A, B, F], frames }).lifted.size).toBe(0) //step 不上移
        const sm = C('c1', 'a', 'b', { type: 'smoothstep' })
        expect(routeScene({ layers: [[sm]], nodes: [A, B, F], frames }).lifted.get('c1')).toBe(1) //圓角中點 (48.75,1.25) 在框內
        //有轉折點之 smoothstep(經 getPathPolyline)亦以圓角判定: 轉折點 (50,0) 之正交點列於 (76,0) 轉彎, 圓角中點 (74.75,1.25)
        const fr2 = R(-200, 1, 275, 300) //右緣 x 75
        const frames2 = new Map([['F', { layer: 1, x: fr2.x, y: fr2.y, width: fr2.w, height: fr2.h }]])
        const F2 = N('F', fr2.x, fr2.y, fr2.w, fr2.h)
        const wp = C('c1', 'a', 'b', { type: 'smoothstep', points: [[50, 0]] })
        const ep = resolveConnEndpoints(wp, A, B, null, {}, {})
        const stepPoly = getPathPolyline('step', { ...ep, points: wp.points })
        expect(stepPoly).toContainEqual(P(76, 0)) //前提: 轉角
        expect(polylineCrossesRect(stepPoly, fr2)).toBe(false) //前提: 折線不穿過
        expect(routeScene({ layers: [[{ ...wp, type: 'step' }]], nodes: [A, B, F2], frames: frames2 }).lifted.size).toBe(0)
        expect(routeScene({ layers: [[wp]], nodes: [A, B, F2], frames: frames2 }).lifted.get('c1')).toBe(1)
    })
    test('§17.2 查找量以障礙數為界: 兩端相距 4 × 10⁶ 時仍即時完成且照常改道(F2)', () => {
        const A = N('a', 0, 0, 100, 40)
        const B = N('b', 4e6, 4e6, 100, 40)
        const M = N('m', 1e6, -10, 60, 70)
        const c = C('c1', 'a', 'b')
        expect(polylineCrossesRect(basePoly(c, A, B), rectOf(M))).toBe(true) //前提
        const t0 = Date.now()
        const r = routeScene({ layers: [[c]], nodes: [A, B, M] })
        const ms = Date.now() - t0
        expect(r.routes.size).toBe(1)
        expect(polylineCrossesRect(r.routes.get('c1').points, rectOf(M))).toBe(false)
        //上界只防逐格走訪(修正前: 約 2.4 × 10⁸ 格, 數十秒); 實測數字記於修正報告
        expect(ms).toBeLessThan(1000)
    })
})

describe('S8 變異檢查補案(2026-12-10): §17.2 場景之障礙查找、§17.6 上移之幾何', () => {
    test('§17.2 水平相距 4 × 10⁹ 時仍即時完成且照常改道(查詢之格數含 x 與 y 兩向)', () => {
        //查詢之外接矩形扁長(x 跨約 1.6 × 10⁷ 格、y 跨 1 格): 格數以 x 格數 × y 格數計, 逾上限即逐項, 不逐格走訪
        const A = N('a', 0, 0, 100, 40)
        const B = N('b', 4e9, 0, 100, 40)
        const M = N('m', 2e9, -10, 60, 70)
        const c = C('c1', 'a', 'b')
        expect(polylineCrossesRect(basePoly(c, A, B), rectOf(M))).toBe(true) //前提
        const t0 = Date.now()
        const r = routeScene({ layers: [[c]], nodes: [A, B, M] })
        const ms = Date.now() - t0
        expect(r.routes.size).toBe(1)
        expect(polylineCrossesRect(r.routes.get('c1').points, rectOf(M))).toBe(false)
        //上界只防逐格走訪(少算 x 向之格數時約 1.6 × 10⁷ 格, 數秒); 實測數字記於修正報告
        expect(ms).toBeLessThan(1000)
    })
    test('§17.2 與查詢之範圍不相交之障礙不被逐一判定: 遠處外框之矩形之讀取次數不隨連線數增加(格索引與逐項篩選皆然)', () => {
        //外框之框身矩形為宿主傳入之物件(場景沿用其參照): 以存取子計其讀取次數; 頁籤使索引所用之外接矩形為另一物件,
        //故建索引之後之讀取只來自對候選之判定(§17.2 之框身與頁籤分別判定)
        let reads = 0
        const counted = (r) => {
            const o = {}
            for (const k of ['x', 'y', 'w', 'h']) Object.defineProperty(o, k, { enumerable: true, get() { reads++; return r[k] } })
            return o
        }
        const A = N('a', 0, 0, 100, 40)
        const B = N('b', 400, 10, 100, 40)
        const A2 = N('a2', 0, 200, 100, 40)
        const B2 = N('b2', 400, 210, 100, 40)
        //遠距之一對: 查詢之外接矩形跨格逾上限 → 逐項以外接矩形篩選
        const E = N('e', 0, 1000, 100, 40)
        const F = N('f', 4e6, 1000, 100, 40)
        const nodes = [A, B, A2, B2, E, F]
        //遠處之外框: 在所有查詢之左方(與任何查詢之範圍不相交), 其 y 與遠距之一對之查詢範圍重疊
        const readsOf = (conns) => {
            reads = 0
            const outlines = [{ layer: 0, rect: counted(R(-1e6, 900, 200, 300)), tab: R(-1e6, 876, 80, 24) }]
            routeScene({ layers: [conns], nodes, outlines })
            return reads
        }
        const c1 = C('c1', 'a', 'b')
        const c2 = C('c2', 'a2', 'b2')
        const cFar = C('c3', 'e', 'f')
        const one = readsOf([c1])
        expect(readsOf([c1, c2])).toBe(one) //格索引: 查詢不經遠處之格
        expect(readsOf([c1, cFar])).toBe(one) //逐項: 外接矩形不相交者不成為候選
    })
    test('§17.2 連線所在之層無任何障礙(兩端為收合框之合成節點而未給 boxes)時照預設路徑, 不拋錯', () => {
        //合成節點(groupBox)不以節點計為障礙(收合框由 boxes 給); 未給 boxes 時該層無障礙
        const A = N('ga', 0, 0, 100, 40, { groupBox: true })
        const B = N('gb', 400, 10, 100, 40, { groupBox: true })
        const r = routeScene({ layers: [[C('c1', 'ga', 'gb')]], nodes: [A, B] })
        expect(r.routes.size).toBe(0)
        expect(r.connsByLayer[0]).toHaveLength(1)
    })
    test('§17.6 bezier 以該連線之 curvature 之曲線判定上移(與 EdgeWrapper 同一幾何)', () => {
        const A = N('a', 0, 0, 100, 40)
        const B = N('b', 400, 200, 100, 40)
        const liftedOf = (f, curvature) => {
            const F = N('f', f[0], f[1], f[2], f[3])
            const frames = new Map([['f', { layer: 1, x: f[0], y: f[1], width: f[2], height: f[3] }]])
            const c = { id: 'c1', from: 'a', to: 'b', type: 'bezier', fromPosition: 'right', toPosition: 'left' }
            if (curvature !== undefined) c.curvature = curvature
            return routeScene({ layers: [[c]], nodes: [A, B, F], frames }).lifted.get('c1')
        }
        //curvature 2 之曲線穿過此框而上移; 預設曲率之曲線不穿過(前提: 兩者判定不同)
        expect(liftedOf([140, 190, 50, 100], 2)).toBe(1)
        expect(liftedOf([140, 190, 50, 100], undefined)).toBe(undefined)
        //curvature 1 之曲線不穿過此框; 預設曲率之曲線穿過而上移
        expect(liftedOf([110, 30, 40, 70], 1)).toBe(undefined)
        expect(liftedOf([110, 30, 40, 70], undefined)).toBe(1)
    })
})

describe('S9 框身遮住較低層之連線之輸入(§17.12)', () => {
    //a → b 之間有展開之框 P: 畫面上之節點 376 × 128(框之尺寸), 收合時 100 × 40; 框身之圖層 1(其內容所在之層)
    const A = N('a', 0, 260, 100, 40)
    const B = N('b', 800, 260, 100, 40)
    const FP = N('P', 300, 200, 376, 128)
    const frameRect = R(300, 200, 376, 128)
    const collapsed = R(300, 200, 100, 40)
    const frames = () => new Map([['P', { layer: 1, x: 300, y: 200, width: 376, height: 128 }]])
    //c1: step 無轉折點, 預設路徑 y 280 穿過框(y 200..328)而不穿過收合矩形(y 200..240); c2: 有轉折點(框內)之直線
    const c1 = () => C('c1', 'a', 'b')
    const c2 = () => C('c2', 'a', 'b', { type: 'straight', points: [[400, 300]] })
    const ovr = () => new IdMap([['P', collapsed]])
    const run = (extra, more) => {
        const layers = [[c1(), c2(), ...(more || [])], []]
        return { layers, r: routeScene({ layers, nodes: [A, B, FP], frames: frames(), ...(extra || {}) }) }
    }
    test('前提: c1 之預設路徑穿過框而不穿過收合矩形; c2 之轉折點路徑穿過框', () => {
        const poly = basePoly(c1(), A, B)
        expect(polylineCrossesRect(poly, frameRect)).toBe(true)
        expect(polylineCrossesRect(poly, collapsed)).toBe(false)
        expect(polylineCrossesRect([P(100, 280), P(400, 300), P(800, 280)], frameRect)).toBe(true)
    })
    test('未給(預設 false 之組裝): c1 繞開框之矩形, c2 上移至框之圖層(§17.12 表 ①② false 欄)', () => {
        const { r } = run()
        expect(r.routes.has('c1')).toBe(true)
        expect(polylineCrossesRect(r.routes.get('c1').points, frameRect)).toBe(false)
        expect(r.lifted.get('c2')).toBe(1)
        expect(r.lifted.has('c1')).toBe(false)
        expect(r.connsByLayer[1].map(c => c.id)).toEqual(['c2'])
    })
    test('true 之組裝(obstacleRects + lift:false): c1 不入 routes(同收合時之場景), 無上移, connsByLayer 為輸入本身(§17.12 表 ①②)', () => {
        const { layers, r } = run({ obstacleRects: ovr(), lift: false })
        //收合時之場景: P 為 100 × 40 之節點, 無展開之框
        const rc = routeScene({ layers: [[c1(), c2()], []], nodes: [A, B, N('P', 300, 200, 100, 40)] })
        expect(rc.routes.has('c1')).toBe(false) //前提: 收合時 c1 照預設路徑
        expect(r.routes.has('c1')).toBe(false)
        expect([...r.routes.keys()]).toEqual([...rc.routes.keys()])
        expect(r.lifted.size).toBe(0)
        expect(r.stats.lifted).toBe(0)
        expect(r.connsByLayer).toBe(layers)
    })
    test('只給 obstacleRects: 障礙改為收合矩形(c1 不改道), 上移照舊(c2 上移; 兩輸入各自獨立)', () => {
        const { r } = run({ obstacleRects: ovr() })
        expect(r.routes.has('c1')).toBe(false)
        expect(r.lifted.get('c2')).toBe(1)
        //c1 未改道而其預設路徑穿過框 → 上移(上移之判定以框之矩形, 不受 obstacleRects 影響)
        expect(r.lifted.get('c1')).toBe(1)
    })
    test('只給 lift:false: c1 仍繞開框之矩形, 無任何上移', () => {
        const { layers, r } = run({ lift: false })
        expect(r.routes.has('c1')).toBe(true)
        expect(polylineCrossesRect(r.routes.get('c1').points, frameRect)).toBe(false)
        expect(r.lifted.size).toBe(0)
        expect(r.connsByLayer).toBe(layers)
    })
    test('obstacleRects 之覆寫矩形確為障礙: 穿過覆寫矩形之 step 改道繞開它', () => {
        //覆寫為 (300, 260, 100, 40): 落在 y 280 之上, c1 須改道
        const { r } = run({ obstacleRects: new IdMap([['P', R(300, 260, 100, 40)]]), lift: false })
        expect(r.routes.has('c1')).toBe(true)
        expect(polylineCrossesRect(r.routes.get('c1').points, R(300, 260, 100, 40))).toBe(false)
        //其路徑仍穿過框之矩形(障礙只有覆寫之矩形)
        expect(polylineCrossesRect(r.routes.get('c1').points, frameRect)).toBe(true)
    })
    test('端點為框之連線仍接在框之外框(§17.12 表 ③; obstacleRects 不改端點)', () => {
        //c3: P → b, 中間之 m 迫使改道, 以 route 之兩端觀察端點
        const M = N('m', 720, 230, 40, 100)
        const c3 = C('c3', 'P', 'b')
        const layers = [[c3], []]
        const r = routeScene({ layers, nodes: [A, B, FP, M], frames: frames(), obstacleRects: ovr(), lift: false })
        const rt = r.routes.get('c3')
        expect(rt).toBeTruthy()
        expect([rt.sourceX, rt.sourceY]).toEqual([676, 264]) //框之右緣中點(300 + 376, 200 + 128 / 2)
        expect([rt.targetX, rt.targetY]).toEqual([800, 280])
    })
    //§17.8 末項「false(含未給)時 routes、lifted、connsByLayer 與 1.1.77 逐項相同」: golden 以 1.1.77(版控 HEAD 781dd7a)之 routeScene 對同一場景算出後寫死
    //(s9 = 本 describe 之場景; mix = 端點為框之 c3、穿過框之 smoothstep c4 與 bezier c5、框內之 c6, 另有障礙 m)
    test('未給二輸入: 與 1.1.77 之 routeScene 之輸出逐項相同(golden)', () => {
        const G = {
            s9: { routes: [['c1', { sourceX: 100, sourceY: 280, targetX: 800, targetY: 280, points: [P(100, 280), P(288, 280), P(288, 340), P(776, 340), P(776, 280), P(800, 280)] }]], lifted: [['c2', 1]], layers: [['c1'], ['c2']] },
            mix: {
                routes: [
                    ['c3', { sourceX: 676, sourceY: 264, targetX: 800, targetY: 280, points: [P(676, 264), P(708, 264), P(708, 218), P(776, 218), P(776, 280), P(800, 280)] }],
                    ['c4', { sourceX: 100, sourceY: 280, targetX: 800, targetY: 280, points: [P(100, 280), P(288, 280), P(288, 342), P(776, 342), P(776, 280), P(800, 280)] }],
                ],
                lifted: [['c5', 1]],
                layers: [['c3', 'c4'], ['c6', 'c5']],
            },
        }
        const ser = (r) => ({ routes: [...r.routes.entries()], lifted: [...r.lifted.entries()], layers: r.connsByLayer.map(l => l.map(c => c.id)) })
        expect(ser(run().r)).toEqual(G.s9)
        const mix = routeScene({
            layers: [[C('c3', 'P', 'b'), C('c4', 'a', 'b', { type: 'smoothstep' }), C('c5', 'a', 'b', { type: 'bezier', curvature: 0.5 })], [C('c6', 'i1', 'i2')]],
            nodes: [A, B, FP, N('m', 720, 230, 40, 100), N('i1', 320, 260, 60, 30), N('i2', 560, 260, 60, 30)],
            frames: frames(),
        })
        expect(ser(mix)).toEqual(G.mix)
    })
    test('未給二輸入與給 undefined 逐項相同(§17.8 末項)', () => {
        const a = run().r
        const b = run({ obstacleRects: undefined, lift: undefined }).r
        expect([...b.routes.entries()]).toEqual([...a.routes.entries()])
        expect([...b.lifted.entries()]).toEqual([...a.lifted.entries()])
        expect(b.connsByLayer.map(l => l.map(c => c.id))).toEqual(a.connsByLayer.map(l => l.map(c => c.id)))
    })
})

// ---- 元件(WFlowVue) ----
const tick = async (w, n = 2) => {
    for (let i = 0; i < n; i++) await w.vm.$nextTick()
}
const ewOf = (w, id) => w.findAllComponents(EdgeWrapper).wrappers.find(c => c.vm.conn.id === id)
const pathOf = (w, id) => w.find(`.vue-flow__edge[data-id="${id}"] .vue-flow__edge-interaction`).attributes('d')
//可見之線(透明命中線之後之 path; 外審補案 F10: 兩者須同一路徑)
const visibleOf = (w, id) => w.find(`.vue-flow__edge[data-id="${id}"] .vue-flow__edge-interaction + path`).attributes('d')
//宿主流程(E2E-074~076 同一資料): X → [A(含 A1、A2)] → Y; 展開之框 x 300..656(寬 300 + 2 × 28), Y 在其右側不被蓋住
const hostFlow = () => ({
    width: 1000,
    height: 500,
    nodes: [
        N('X', 80, 120, 100, 40),
        N('A', 300, 110, 100, 40),
        N('A1', 0, 0, 100, 40, { parent: 'A', zIndex: 50000 }),
        N('A2', 200, 0, 100, 40, { parent: 'A' }),
        N('Y', 760, 120, 100, 40, { zIndex: 5 }),
    ],
    conns: [
        C('cXY', 'X', 'Y'),
        { id: 'cXYb', from: 'X', to: 'Y', type: 'bezier', fromPosition: 'right', toPosition: 'left' },
        { id: 'cA', from: 'A1', to: 'A2', type: 'step', fromPosition: 'right', toPosition: 'left' },
    ],
})
const mountFlow = (opt) => mount(WFlowVue, { propsData: { opt }, attachTo: document.body })

beforeEach(() => {
    document.elementFromPoint = () => null
})
afterEach(() => {
    document.body.innerHTML = ''
})

describe('W1 預設路徑之結構守門(§17.8)', () => {
    for (const extra of [{}, { groups: [] }]) {
        test(`無階層${extra.groups ? '(groups 為空陣列)' : ''}: 不建繞線、不呼叫避障; route 皆 null; 路徑為預設路徑`, async () => {
            const opt = { width: 800, height: 400, nodes: [N('a', 0, 0, 100, 40), N('m', 200, -10, 60, 70), N('b', 400, 10, 100, 40)], conns: [C('c1', 'a', 'b')], ...extra }
            const calls0 = avoidRouteStats.calls
            const w = mountFlow(opt)
            await tick(w, 3)
            w.vm.onNodeDimensions({ nodeId: 'a', width: 110, height: 44 })
            opt.nodes[2].position.x = 420
            await tick(w, 3)
            expect(w.vm.sceneRouting).toBeNull()
            expect(avoidRouteStats.calls).toBe(calls0)
            const ers = w.findAllComponents(EdgeRenderer).wrappers
            expect(ers.length).toBe(1)
            expect(ers[0].props('routes')).toBeNull()
            expect(ers[0].props('conns')).toBe(opt.conns)
            expect(w.vm.edgeConns0).toBe(opt.conns)
            expect(w.vm.edgeConnLayers).toEqual([])
            for (const c of w.findAllComponents(EdgeWrapper).wrappers) expect(c.props('route')).toBeNull()
            //路徑字串為預設路徑(穿過 m 而不改道)
            const e = ewOf(w, 'c1').vm
            const d = getStepPath({ sourceX: e.sourceX, sourceY: e.sourceY, sourcePosition: 'right', targetX: e.targetX, targetY: e.targetY, targetPosition: 'left', allNodes: e.routingNodes, nodeInternals: e.nodeInternals }).path
            expect(pathOf(w, 'c1')).toBe(d)
            //逐字之字面值(本輪改動前之 edgePath 所算, 外審補案 F16): 不以本輪之函式產生預期值; 可見之線亦同
            expect(pathOf(w, 'c1')).toBe('M 110,22 L 265,22 L 265,30 L 420,30')
            expect(visibleOf(w, 'c1')).toBe('M 110,22 L 265,22 L 265,30 L 420,30')
            w.destroy()
        })
    }
})

describe('W2 子流程之避障(§17.1、§17.4)', () => {
    test('收合: 穿過 A 之 step 改道; EdgeWrapper 之 route 即場景之路徑且其路徑字串為避障路徑', async () => {
        const w = mountFlow(hostFlow())
        await tick(w, 3)
        //畫面: 路徑不穿過收合之 A(獨立判定; 修正前為直線穿過)
        expect(crossesOrtho(ptsOfD(pathOf(w, 'cXY')), R(300, 110, 100, 40))).toBe(false)
        const sr = w.vm.sceneRouting
        expect(sr).toBeTruthy()
        const rt = sr.routes.get('cXY')
        expect(rt).toBeTruthy()
        const e = ewOf(w, 'cXY')
        expect(e.props('route')).toBe(rt)
        expect(e.vm.routePoints).toBe(rt.points)
        expect(pathOf(w, 'cXY')).toBe(getStepPath({ sourceX: 0, sourceY: 0, targetX: 0, targetY: 0, route: rt.points }).path)
        expect(visibleOf(w, 'cXY')).toBe(pathOf(w, 'cXY')) //可見之線亦為避障路徑(外審補案 F10)
        expect(crossesOrtho(ptsOfD(visibleOf(w, 'cXY')), R(300, 110, 100, 40))).toBe(false)
        expect(polylineCrossesRect(rt.points, R(300, 110, 100, 40))).toBe(false)
        //bezier 不改道
        expect(sr.routes.has('cXYb')).toBe(false)
        expect(ewOf(w, 'cXYb').props('route')).toBeNull()
        w.destroy()
    })
    test('展開 A: 改繞開框之矩形(框之尺寸); 收合後回到繞開節點', async () => {
        const w = mountFlow(hostFlow())
        await tick(w, 3)
        expect(w.vm.expandSubflow('A')).toBe(true)
        await tick(w, 3)
        //展開之框: x 300、y 110, 寬 max(300, 300 + 2 × 28) = 356, 高 62 + 40 + 26 = 128(SUBFLOW_LAYOUT; 先驗場景與之相符)
        const fr = R(300, 110, 356, 128)
        const f = w.vm.subflowScene.frames.get('A')
        expect([f.x, f.y, f.width, f.height]).toEqual([fr.x, fr.y, fr.w, fr.h])
        //畫面: 路徑不穿過框(獨立判定)
        expect(crossesOrtho(ptsOfD(pathOf(w, 'cXY')), fr)).toBe(false)
        const rt = w.vm.sceneRouting.routes.get('cXY')
        expect(rt).toBeTruthy()
        expect(ewOf(w, 'cXY').vm.routePoints).toBe(rt.points)
        expect(w.vm.collapseSubflow('A')).toBe(true)
        await tick(w, 3)
        expect(crossesOrtho(ptsOfD(pathOf(w, 'cXY')), R(300, 110, 100, 40))).toBe(false)
        w.destroy()
    })
})

describe('W3 EdgeWrapper 只在兩端完全相等時採用 route(§17.4)', () => {
    const mk = (route) => mount(EdgeWrapper, {
        propsData: {
            conn: { id: 'e', from: '1', to: '2', type: 'step', fromPosition: 'right', toPosition: 'left' },
            sourceNode: { id: '1', position: { x: 0, y: 0 }, width: 100, height: 40 },
            targetNode: { id: '2', position: { x: 400, y: 0 }, width: 100, height: 40 },
            route,
        },
        attachTo: document.body,
    })
    const pts = [{ x: 100, y: 20 }, { x: 124, y: 20 }, { x: 124, y: -40 }, { x: 376, y: -40 }, { x: 376, y: 20 }, { x: 400, y: 20 }]
    test('相等 → 路徑為 route; 任一端差 0.5 → 預設路徑; 無 route → 預設路徑', () => {
        const ok = mk({ sourceX: 100, sourceY: 20, targetX: 400, targetY: 20, points: pts })
        expect(ok.find('.vue-flow__edge-interaction').attributes('d')).toBe('M 100,20 L 124,20 L 124,-40 L 376,-40 L 376,20 L 400,20')
        const none = mk(null)
        const dflt = none.find('.vue-flow__edge-interaction').attributes('d')
        expect(dflt).not.toBe(ok.find('.vue-flow__edge-interaction').attributes('d'))
        for (const k of ['sourceX', 'sourceY', 'targetX', 'targetY']) {
            const r = { sourceX: 100, sourceY: 20, targetX: 400, targetY: 20, points: pts }
            r[k] += 0.5
            const w = mk(r)
            expect(w.vm.routePoints).toBeUndefined()
            expect(w.find('.vue-flow__edge-interaction').attributes('d')).toBe(dflt)
            w.destroy()
        }
        ok.destroy()
        none.destroy()
    })
})

describe('W4 上移與圖層(§17.6)', () => {
    test('展開 A: 穿過框之 bezier 畫在第 1 層之容器(z-index 10002); 收合後回第 0 層', async () => {
        const w = mountFlow(hostFlow())
        await tick(w, 3)
        const layerOfEdge = (id) => {
            const g = w.find(`.vue-flow__edge[data-id="${id}"]`).element
            return g.closest('svg.vue-flow__edges')
        }
        expect(layerOfEdge('cXYb').style.zIndex).toBe('') //第 0 層
        w.vm.expandSubflow('A')
        await tick(w, 3)
        //畫面: cXYb 所在之容器為第 1 層(z-index 10002); 框內之連線仍在第 1 層; step(cXY)已繞開框, 不上移
        expect(layerOfEdge('cXYb').style.zIndex).toBe('10002')
        expect(layerOfEdge('cA').style.zIndex).toBe('10002')
        expect(layerOfEdge('cXY').style.zIndex).toBe('')
        const f = w.vm.subflowScene.frames.get('A')
        expect(f.layer).toBe(1)
        expect(w.vm.sceneRouting.lifted.get('cXYb')).toBe(1)
        expect(w.vm.edgeConns0.map(c => c.id)).not.toContain('cXYb')
        expect(w.vm.edgeConnLayers[1].map(c => c.id)).toContain('cXYb')
        expect(w.vm.sceneRouting.lifted.has('cXY')).toBe(false)
        //上移不改事件之 payload: 點擊交宿主原物件
        const conns = []
        w.vm.$on('conn-click', (p) => conns.push(p.conn))
        const hit = w.find('.vue-flow__edge[data-id="cXYb"] .vue-flow__edge-interaction')
        await hit.trigger('mousedown', { button: 0, buttons: 1, clientX: 5, clientY: 5 })
        await hit.trigger('mouseup', { button: 0, clientX: 5, clientY: 5 })
        await hit.trigger('click', { button: 0, clientX: 5, clientY: 5 })
        expect(conns).toHaveLength(1)
        expect(conns[0]).toBe(w.vm.opt.conns[1])
        w.vm.collapseSubflow('A')
        await tick(w, 3)
        expect(layerOfEdge('cXYb').style.zIndex).toBe('')
        w.destroy()
    })
    test('迄點被展開之框蓋住(無從避開): 不改道, 以上移使連線不被框身遮住', async () => {
        const opt = hostFlow()
        opt.nodes[4].position.x = 640 //Y 之左緣 640 < 框之右緣 656
        const w = mountFlow(opt)
        await tick(w, 3)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        expect(w.find('.vue-flow__edge[data-id="cXY"]').element.closest('svg.vue-flow__edges').style.zIndex).toBe('10002')
        expect(w.vm.sceneRouting.routes.has('cXY')).toBe(false)
        expect(w.vm.sceneRouting.lifted.get('cXY')).toBe(1)
        w.destroy()
    })
    test('第 0 層節點之 zIndex 不夾值; 第 1 層節點夾於 [−3, 9996]', async () => {
        const w = mountFlow(hostFlow())
        await tick(w, 3)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        const z = (id) => w.find(`.vue-flow__node[data-id="${id}"]`).element.style.zIndex
        expect(z('Y')).toBe('5')
        expect(z('A')).toBe('10000')
        expect(z('A1')).toBe('19999') //10003 + 9996
        expect(z('A2')).toBe('10003')
        w.destroy()
    })
})

describe('W5 群組(§17.1)', () => {
    test('收合之群組: 預設路徑穿過收合框(或其頁籤)之 step 改道', async () => {
        const opt = {
            width: 900,
            height: 500,
            nodes: [N('X', 0, 100, 100, 40), N('M1', 300, 60, 100, 40), N('M2', 300, 160, 100, 40), N('Y', 700, 110, 100, 40), N('Z', 700, 300, 100, 40)],
            conns: [C('cXY', 'X', 'Y'), C('cXM', 'X', 'M1'), C('cMZ', 'M2', 'Z')],
            groups: [{ id: 'G', name: 'G', nodeIds: ['M1', 'M2'] }],
        }
        const w = mountFlow(opt)
        await tick(w, 3)
        w.vm.collapseGroup('G')
        await tick(w, 3)
        const g = w.vm.groupLayout
        const box = g.boxes[0]
        const toR = (r) => R(r.x, r.y, r.w, r.h)
        //前提: 預設路徑(X 右緣中點 (100,120) → Y 左緣中點 (700,130))穿過收合框或其頁籤
        const dflt = calculateStepPoints(100, 120, 'right', 700, 130, 'left', 24, [opt.nodes[0], opt.nodes[3]], null)
        expect(crossesOrtho(dflt, toR(box.rect)) || crossesOrtho(dflt, toR(box.tab))).toBe(true)
        //畫面: 路徑不穿過收合框與頁籤(獨立判定)
        const pts = ptsOfD(pathOf(w, 'cXY'))
        expect(crossesOrtho(pts, toR(box.rect))).toBe(false)
        expect(crossesOrtho(pts, toR(box.tab))).toBe(false)
        const rt = w.vm.sceneRouting.routes.get('cXY')
        expect(rt).toBeTruthy()
        expect(ewOf(w, 'cXY').vm.routePoints).toBe(rt.points)
        w.destroy()
    })
})

describe('W8 外審補案(2026-12-10)', () => {
    const zOf = (w, id) => w.find(`.vue-flow__edge[data-id="${id}"]`).element.closest('svg.vue-flow__edges').style.zIndex
    test('§17.6 openConnInfoPopup 找得到已上移之連線(F4)', async () => {
        const opt = hostFlow()
        opt.conns[1].name = 'XYb'
        const w = mountFlow(opt)
        await tick(w, 3)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        expect(w.vm.sceneRouting.lifted.get('cXYb')).toBe(1) //前提: 已上移
        expect(w.vm.openConnInfoPopup('cXYb')).toBe(true)
        await tick(w)
        expect(ewOf(w, 'cXYb').vm.infoPopupShow).toBe(true)
        //未上移者(第 0 層)與框內之連線照舊
        expect(w.vm.openConnInfoPopup('zz')).toBe(false)
        w.destroy()
    })
    test('§17.6 被收合之群組藏起之展開框不使連線上移(F7)', async () => {
        const opt = { ...hostFlow(), groups: [{ id: 'G', name: 'G', nodeIds: ['A'] }] }
        const w = mountFlow(opt)
        await tick(w, 3)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        expect(zOf(w, 'cXYb')).toBe('10002') //前提: 展開時上移
        w.vm.collapseGroup('G')
        await tick(w, 3)
        expect(w.vm.subflowScene.frames.has('A')).toBe(true) //前提: 子流程之場景仍保有展開之框
        expect(w.vm.sceneRouting.lifted.has('cXYb')).toBe(false)
        expect(zOf(w, 'cXYb')).toBe('')
        w.destroy()
    })
    test('§17.6 第 2 層之連線容器之 z-index 為 20002(F11)', async () => {
        const opt = hostFlow()
        opt.nodes.push(N('B1', 0, 0, 100, 40, { parent: 'A2' }), N('B2', 160, 0, 100, 40, { parent: 'A2' }))
        opt.conns.push({ id: 'cB', from: 'B1', to: 'B2', type: 'step', fromPosition: 'right', toPosition: 'left' })
        const w = mountFlow(opt)
        await tick(w, 3)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        w.vm.expandSubflow('A2')
        await tick(w, 3)
        expect(w.vm.subflowScene.frames.get('A2').layer).toBe(2) //前提
        expect(zOf(w, 'cA')).toBe('10002')
        expect(zOf(w, 'cB')).toBe('20002')
        w.destroy()
    })
    test('§17.6 第 0 層節點之 zIndex 不夾值: 逾 9996 與低於 −3 者照原值(C5)', async () => {
        const opt = hostFlow()
        opt.nodes.find(n => n.id === 'Y').zIndex = 50000
        opt.nodes.find(n => n.id === 'X').zIndex = -50
        const w = mountFlow(opt)
        await tick(w, 3)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        const z = (id) => w.find(`.vue-flow__node[data-id="${id}"]`).element.style.zIndex
        expect(z('Y')).toBe('50000')
        expect(z('X')).toBe('-50')
        expect(z('A1')).toBe('19999') //對照: 第 1 層之 50000 夾為 10003 + 9996
        w.destroy()
    })
    test('§17.1 代理連線(step)亦避障: 收合框之代理連線之預設路徑穿過同層節點者改道(C6)', async () => {
        const opt = {
            width: 900,
            height: 400,
            nodes: [N('X', 0, 100, 100, 40), N('O', 250, 90, 60, 60), N('M1', 600, 100, 100, 40)],
            conns: [C('cXM', 'X', 'M1')],
            groups: [{ id: 'G', name: 'G', nodeIds: ['M1'] }],
        }
        const w = mountFlow(opt)
        await tick(w, 3)
        w.vm.collapseGroup('G')
        await tick(w, 3)
        const proxy = w.vm.groupLayout.connsByLayer[0].find(c => c.groupProxy === true)
        expect(proxy).toBeTruthy() //前提: 收合後 cXM 改由代理連線畫出
        const boxNode = w.vm.edgeNodes.find(n => String(n.id) === String(proxy.to))
        const O = rectOf(opt.nodes[1])
        expect(crossesOrtho(basePoly(proxy, opt.nodes[0], boxNode), O)).toBe(true) //前提: 預設路徑穿過 O
        const rt = w.vm.sceneRouting.routes.get(proxy.id)
        expect(rt).toBeTruthy()
        const pts = ptsOfD(pathOf(w, proxy.id))
        expect(pts).toEqual(rt.points)
        expect(crossesOrtho(pts, O)).toBe(false)
        w.destroy()
    })
})

describe('W7 拖曳中不重算(§17.7)', () => {
    const press = (el, x, y) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: x, clientY: y }))
    const move = (x, y) => document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, buttons: 1, clientX: x, clientY: y }))
    const release = (x, y) => document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: x, clientY: y }))
    test('框頭拖曳: 場景隨 ghost 重建而繞線沿用拖曳前之結果(不呼叫避障、路徑不變); 放開後重算並繞開框之新位置', async () => {
        const w = mountFlow(hostFlow())
        await tick(w, 3)
        w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
        w.vm.expandSubflow('A')
        await tick(w, 3)
        const sr0 = w.vm.sceneRouting
        const d0 = pathOf(w, 'cXY')
        const calls0 = avoidRouteStats.calls
        press(w.find('.vue-flow__node[data-id="A"] .vue-flow__subflow-head').element, 100, 100)
        move(140, 70)
        await tick(w, 3)
        expect([w.vm.subflowScene.frames.get('A').x, w.vm.subflowScene.frames.get('A').y]).toEqual([340, 80]) //前提: 場景已隨框之 ghost 重建
        expect(w.vm.sceneRouting).toBe(sr0)
        expect(avoidRouteStats.calls).toBe(calls0)
        expect(pathOf(w, 'cXY')).toBe(d0)
        move(150, 80)
        await tick(w, 3)
        expect(w.vm.sceneRouting).toBe(sr0)
        expect(avoidRouteStats.calls).toBe(calls0)
        release(150, 80)
        await tick(w, 3)
        //放開後: 框之新位置 x 350、y 90(356 × 128; 不可通行區 338..718 不含 Y 之出入段端點 736)蓋住 y = 140, 重算後路徑繞開之
        const fr = R(350, 90, 356, 128)
        expect([w.vm.subflowScene.frames.get('A').x, w.vm.subflowScene.frames.get('A').y]).toEqual([fr.x, fr.y])
        expect(w.vm.sceneRouting).not.toBe(sr0)
        expect(avoidRouteStats.calls).toBeGreaterThan(calls0)
        expect(pathOf(w, 'cXY')).not.toBe(d0)
        expect(crossesOrtho(ptsOfD(pathOf(w, 'cXY')), fr)).toBe(false)
        w.destroy()
    })
})

describe('W6 有階層而無改道且無上移(§17.8)', () => {
    test('各層連線陣列為子流程之場景之陣列本身', async () => {
        const opt = {
            width: 800,
            height: 400,
            nodes: [N('a', 0, 0, 100, 40), N('b', 400, 0, 100, 40), N('a1', 0, 0, 100, 40, { parent: 'a' })],
            conns: [C('c1', 'a', 'b')],
        }
        const w = mountFlow(opt)
        await tick(w, 3)
        const s = w.vm.subflowScene
        expect(s).not.toBeNull()
        expect(w.vm.sceneRouting.routes.size).toBe(0)
        expect(w.vm.sceneRouting.connsByLayer).toBe(s.connsByLayer)
        expect(w.vm.edgeConns0).toBe(s.connsByLayer[0])
        w.destroy()
    })
})

describe('W9 opt.nodesSubflowFrameCoversConns(§17.12)', () => {
    const svgOf = (w, id) => w.find(`.vue-flow__edge[data-id="${id}"]`).element.closest('svg.vue-flow__edges')
    test('true: 展開 A 後 cXYb 不上移(留在第 0 層之容器)、無任何上移; cXY 之路徑與收合時逐字相同; 各層陣列為場景之陣列本身', async () => {
        const w = mountFlow({ ...hostFlow(), nodesSubflowFrameCoversConns: true })
        await tick(w, 3)
        const d0 = pathOf(w, 'cXY')
        const v0 = visibleOf(w, 'cXY')
        expect(w.vm.expandSubflow('A')).toBe(true)
        await tick(w, 3)
        //前提: 展開之框 x 300..656、y 110..238 蓋住 cXYb 之直線段(y 140)與 cXY 之收合時路徑
        const f = w.vm.subflowScene.frames.get('A')
        expect([f.x, f.y, f.width, f.height]).toEqual([300, 110, 356, 128])
        expect(svgOf(w, 'cXYb').style.zIndex).toBe('')
        expect(svgOf(w, 'cA').style.zIndex).toBe('10002') //框內之連線照舊在框之圖層
        expect(w.vm.sceneRouting.lifted.size).toBe(0)
        expect(pathOf(w, 'cXY')).toBe(d0)
        expect(visibleOf(w, 'cXY')).toBe(v0)
        const s = w.vm.subflowScene
        expect(w.vm.sceneRouting.connsByLayer).toBe(s.connsByLayer)
        expect(w.vm.edgeConns0).toBe(s.connsByLayer[0])
        w.destroy()
    })
    //§17.12 表 ①: 收合時之矩形之寬高 = 量測 > 宣告; 量測(200 × 100)與宣告(100 × 40)不同時以量測為障礙
    test('true: 收合時之量測尺寸與宣告不同時, 展開後之障礙為量測之矩形(cXY 繞開之, 路徑與收合時逐字相同)', async () => {
        const run = async (measure) => {
            const w = mountFlow({ ...hostFlow(), nodesSubflowFrameCoversConns: true })
            await tick(w, 3)
            if (measure) w.vm.onNodeDimensions({ nodeId: 'A', width: 200, height: 100 })
            await tick(w, 3)
            const d0 = pathOf(w, 'cXY')
            expect(w.vm.expandSubflow('A')).toBe(true)
            await tick(w, 3)
            const d1 = pathOf(w, 'cXY')
            w.destroy()
            return { d0, d1 }
        }
        const m = await run(true)
        const n = await run(false)
        expect(m.d1).toBe(m.d0)
        expect(crossesOrtho(ptsOfD(m.d1), R(300, 110, 200, 100))).toBe(false)
        //前提: 以宣告尺寸為障礙之路徑會穿過量測之矩形(兩者可分)
        expect(n.d1).toBe(n.d0)
        expect(crossesOrtho(ptsOfD(n.d1), R(300, 110, 200, 100))).toBe(true)
    })
    test('false 與未給: 同 W4(cXYb 上移至第 1 層、cXY 繞開框)', async () => {
        for (const extra of [{}, { nodesSubflowFrameCoversConns: false }]) {
            const w = mountFlow({ ...hostFlow(), ...extra })
            await tick(w, 3)
            const d0 = pathOf(w, 'cXY')
            w.vm.expandSubflow('A')
            await tick(w, 3)
            expect(svgOf(w, 'cXYb').style.zIndex).toBe('10002')
            expect(w.vm.sceneRouting.lifted.get('cXYb')).toBe(1)
            expect(pathOf(w, 'cXY')).not.toBe(d0)
            expect(crossesOrtho(ptsOfD(pathOf(w, 'cXY')), R(300, 110, 356, 128))).toBe(false)
            w.destroy()
        }
    })
    test('執行期改值即重算(不需重新掛載)', async () => {
        const opt = { ...hostFlow(), nodesSubflowFrameCoversConns: false }
        const w = mountFlow(opt)
        await tick(w, 3)
        w.vm.expandSubflow('A')
        await tick(w, 3)
        expect(w.vm.sceneRouting.lifted.get('cXYb')).toBe(1)
        opt.nodesSubflowFrameCoversConns = true
        await tick(w, 3)
        expect(w.vm.sceneRouting.lifted.size).toBe(0)
        expect(svgOf(w, 'cXYb').style.zIndex).toBe('')
        opt.nodesSubflowFrameCoversConns = false
        await tick(w, 3)
        expect(svgOf(w, 'cXYb').style.zIndex).toBe('10002')
        w.destroy()
    })
})
