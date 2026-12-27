/**
 * 節點與連線之資料欄位之讀法(規則帳本 R6.2、R6.3; 契約 spec/流程_互動契約.md §4.1、§13、§17.5、§18.3、§18.4)之純函式驗收。
 * 規格: 有效數字 = 有限數, 或十進位寫法之數字字串(轉為數值後使用); 其餘無效, 取下一層或預設; 同一欄位於全庫只經同一個函式解讀。
 *
 * D1 寬高(pxSize): 只有正的有限數值是 px 尺寸, 其餘(含 '200')取量測值或下一層; resolveNodeSize 同一判定
 * D2 位置(nodePosition): 兩軸各自檢測, 缺漏或無效取 0, 不改寫輸入; 把手座標、全圖範圍、框選、折線障礙、裁切、子流程框、群組外框皆經此
 * D3 彎度(curvatureOf): 無效取 0.25; 繪製之路徑、折點化之路徑與裁切估計同一判定
 * D4 字級(fontSizeOf): 大於 0 之有效數字, 否則下一層, 再無則不寫
 * D5 出入段長(connOffsetOf): 不小於 0 之有效數字, 否則 24; 0 即於連接點直接轉折(預設路徑、避障路徑、經轉折點之路徑)
 * D6 倍率之下限(clampZoom / lerpZoom): 恆為正; 可低於該下限之入口(fitView、opt.zoom、setViewport)以 floorZoom 不低於 1e-100
 * D7 邊型只收邊型名之字串, 其餘為 bezier; 繪製、類別、場景避障、設定表單同一結果
 * D8 線寬與箭頭大小: 各層各自檢測; 設定表單之箭頭大小為實際繪出之值
 * D9 場景之障礙索引: 格號不是安全整數者不逐格走訪
 */
import { pxSize, nodePosition, invalidPositions, fontSizeOf, edgeWidthOf, markerSizeOf, curvatureOf, connOffsetOf } from '../src/js/dataFields.mjs'
import { getHandlePosition, resolveNodeSize, nodeRectOf, getOverlappingNodes } from '../src/js/geometry.mjs'
import { nodesBounds, clampZoom, lerpZoom, floorZoom, computeFitView, screenToFlow, zoomAroundPoint, ZOOM_FLOOR, ZOOM_HARD_FLOOR } from '../src/js/viewport.mjs'
import { getPathFunction, getPathPolyline, getBezierPath, getStepPath, getSmoothStepPath, getStraightPath, EDGE_TYPES } from '../src/js/edgePath.mjs'
import { calculateStepPoints, endAtTarget } from '../src/js/stepRouting.mjs'
import { avoidRoute } from '../src/js/avoidRouting.mjs'
import { routeScene } from '../src/js/sceneRouting.mjs'
import { frameClipCurvePad, buildSubflowScene } from '../src/js/subflowScene.mjs'
import { buildSubflowTree } from '../src/js/subflowTree.mjs'
import { computeLabelStyle, computeEdgeClasses, effectiveEdgeType } from '../src/js/edgeStyle.mjs'
import { resolveMarker, resolveLineStyle } from '../src/js/edgeMarker.mjs'
import { nodeEdgeWidth } from '../src/js/nodeStyle.mjs'
import { positionIssue } from '../src/js/resolveOpt.mjs'
import { effectiveField } from '../src/components/mixins/settingsForm.mjs'

//值域: [名稱, 輸入, 有效數字之值(無效為 null)]。有效與否依契約 §13 逐格寫定, 不取自實作
const VALUES = [
    ['未給', undefined, null],
    ['null', null, null],
    ['空字串', '', null],
    ['空白字串', ' ', null],
    ['abc', 'abc', null],
    ['14px', '14px', null],
    ['50%', '50%', null],
    ['0x10', '0x10', null],
    ['字串 100', '100', 100],
    ['字串 -7.5', '-7.5', -7.5],
    ['100', 100, 100],
    ['0', 0, 0],
    ['字串 0', '0', 0],
    ['-0', -0, -0],
    ['負數', -5, -5],
    ['小數', 1.5, 1.5],
    ['小於 1 之小數', 0.5, 0.5],
    ['大於 -1 之負數', -0.5, -0.5],
    ['NaN', NaN, null],
    ['Infinity', Infinity, null],
    ['-Infinity', -Infinity, null],
    ['true', true, null],
    ['false', false, null],
    ['空陣列', [], null],
    ['陣列 [100]', [100], null],
    ['物件', {}, null],
]
const INVALID = VALUES.filter(v => v[2] === null).map(v => [v[0], v[1]])

const N = (id, x, y, extra) => ({ id, position: { x, y }, width: 100, height: 40, ...(extra || {}) })
//路徑字串或點列不得含非有限值
const finitePts = (pts) => pts.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))
const dupPts = (pts) => pts.some((p, i) => i > 0 && p.x === pts[i - 1].x && p.y === pts[i - 1].y)

describe('D1 寬高之 px 值', () => {
    test.each(VALUES)('%s: 只有正的有限數值為 px 尺寸', (_, v) => {
        const px = (v === 100 || v === 1.5 || v === 0.5) ? v : null
        expect(pxSize(v)).toBe(px)
        //resolveNodeSize 同一判定: 無效取下一層(defNode); 兩軸各自判定
        expect(resolveNodeSize({ width: v, height: 31 }, null, { width: 77, height: 33 })).toStrictEqual({ width: px === null ? 77 : px, height: 31 })
        expect(resolveNodeSize({ width: 31, height: v }, null, { width: 77, height: 33 })).toStrictEqual({ width: 31, height: px === null ? 33 : px })
    })
    test('各層皆無: 取元件預設 100 × 40', () => {
        expect(resolveNodeSize({}, null, null)).toStrictEqual({ width: 100, height: 40 })
        expect(resolveNodeSize({ width: '64px', height: '50%' }, null, {})).toStrictEqual({ width: 100, height: 40 })
    })
    test('全圖範圍與框選取量測之寬高; 隱藏之節點不計', () => {
        const live = new Map([['a', { width: 300, height: 90 }]])
        const nodes = [{ id: 'a', width: '50%', height: '50%', position: { x: '10', y: 20 } }, N('h', 5000, 5000, { hidden: true })]
        expect(nodesBounds(nodes, live)).toStrictEqual({ minX: 10, minY: 20, maxX: 310, maxY: 110 })
        const hit = (x, y) => getOverlappingNodes({ x, y, width: 5, height: 5 }, nodes.slice(0, 1), live).map(n => n.id)
        expect([hit(300, 100), hit(320, 100), hit(300, 120)]).toStrictEqual([['a'], [], []])
    })
    test('子流程場景未給 sizeOf 者: 正的數值為寬高, 其餘以 150 × 40 計', () => {
        const frame = (size) => {
            //k 遠離 j: 框之大小由 k 之右下決定(不落在框之最小寬高)
            const f = buildSubflowScene(buildSubflowTree([N('p', 0, 0), N('j', 0, 0, { parent: 'p' }), { id: 'k', parent: 'p', position: { x: 600, y: 400 }, ...size }]), [], ['p']).frames.get('p')
            return [f.width, f.height]
        }
        const def = frame({ width: 150, height: 40 })
        expect(frame({})).toStrictEqual(def)
        expect(frame({ width: '500', height: '300px' })).toStrictEqual(def)
        //子節點加寬 350、加高 260: 框隨之同量加大
        expect(frame({ width: 500, height: 300 })).toStrictEqual([def[0] + 350, def[1] + 260])
    })
})

describe('D2 位置之單一讀法', () => {
    test.each(VALUES)('%s: 兩軸各自檢測, 無效取 0', (_, v, num) => {
        const r = num === null ? 0 : num
        expect(nodePosition({ position: { x: v, y: 7 } })).toStrictEqual({ x: r, y: 7 })
        expect(nodePosition({ position: { x: 7, y: v } })).toStrictEqual({ x: 7, y: r })
        //把手座標: 右側中點; 矩形; 全圖範圍; 框選——皆同一位置
        const n = N('a', v, v)
        expect(getHandlePosition(n, 'right')).toStrictEqual({ x: r + 100, y: r + 20 })
        expect(nodeRectOf(n)).toStrictEqual({ x: r, y: r, w: 100, h: 40 })
        expect(nodesBounds([n])).toStrictEqual({ minX: r, minY: r, maxX: r + 100, maxY: r + 40 })
        const hit = (x) => getOverlappingNodes({ x, y: r + 10, width: 5, height: 5 }, [n]).length
        expect([hit(r + 90), hit(r + 110)]).toStrictEqual([1, 0])
    })
    test.each([
        ['未給', undefined], ['null', null], ['字串', 'abc'], ['數值', 5], ['true', true], ['空陣列', []], ['空物件', {}],
    ])('position 為%s: 取 (0, 0), 不拋錯', (_, position) => {
        const n = { id: 'a', position, width: 100, height: 40 }
        expect(nodePosition(n)).toStrictEqual({ x: 0, y: 0 })
        expect(getHandlePosition(n, 'bottom')).toStrictEqual({ x: 50, y: 40 })
        expect(nodesBounds([n, N('b', 200, 100)])).toStrictEqual({ minX: 0, minY: 0, maxX: 300, maxY: 140 })
        expect(getOverlappingNodes({ x: 0, y: 0, width: 5, height: 5 }, [n]).length).toBe(1)
    })
    test('node 為 null 或無 position 鍵: 取 (0, 0)', () => {
        expect(nodePosition(null)).toStrictEqual({ x: 0, y: 0 })
        expect(nodePosition(undefined)).toStrictEqual({ x: 0, y: 0 })
        expect(nodePosition({})).toStrictEqual({ x: 0, y: 0 })
    })
    test('不改寫輸入(凍結之節點可讀), 每次回傳新物件', () => {
        const n = Object.freeze({ position: Object.freeze({ x: '12', y: 3 }) })
        const a = nodePosition(n)
        expect(a).toStrictEqual({ x: 12, y: 3 })
        expect(nodePosition(n) === a).toBe(false)
        expect(a === n.position).toBe(false)
        expect(n.position.x).toBe('12')
    })
    test('invalidPositions: 節點數與欄名(不重複計, 欄名依 x、y 之序)', () => {
        expect(invalidPositions([])).toStrictEqual({ count: 0, fields: [] })
        expect(invalidPositions([N('a', 1, 2), N('b', '3', '-4.5'), N('c', 0, -0)])).toStrictEqual({ count: 0, fields: [] })
        expect(invalidPositions([N('a', 1, 'abc')])).toStrictEqual({ count: 1, fields: ['position.y'] })
        expect(invalidPositions([N('a', 1, 'abc'), N('b', NaN, 0), N('c', 5, 5)])).toStrictEqual({ count: 2, fields: ['position.x', 'position.y'] })
        expect(invalidPositions([{ id: 'a' }, { id: 'b', position: null }])).toStrictEqual({ count: 2, fields: ['position.x', 'position.y'] })
    })
    test('positionIssue: 只在 debug 恰為 true 且有無效位置時有訊息, 其餘為空字串', () => {
        const bad = [{ id: 'secret-id' }]
        expect(positionIssue({}, bad)).toBe('')
        expect(positionIssue({ debug: 'true' }, bad)).toBe('')
        expect(positionIssue({ debug: true }, [N('a', '1', 2)])).toBe('')
        const msg = positionIssue({ debug: true }, bad)
        expect(msg.includes('node.position.x, node.position.y')).toBe(true)
        expect(msg.includes('nodes: 1')).toBe(true)
        expect(msg.includes('secret-id')).toBe(false)
    })

    //字串座標與同值數字座標: 各幾何函數之輸出逐值相同(非整數、負值、零皆含)
    const P = [['0', 0], ['300', 300], ['-120.5', -120.5], ['640.25', 640.25], ['200', 200]]
    const graph = (k) => P.map((p, i) => ({ id: 'n' + i, position: { x: p[k], y: P[(i * 2 + 1) % P.length][k] }, width: 90 + i, height: 36 + i }))
    test('字串座標與數字座標: 範圍、折線障礙、避障繞線、子流程框之輸出逐值相同', () => {
        const [S, D] = [graph(0), graph(1)]
        expect(typeof S[1].position.x).toBe('string') //前提
        expect(nodesBounds(S)).toStrictEqual(nodesBounds(D))
        let steps = 0
        for (let i = 0; i < P.length; i++) {
            for (let j = 0; j < P.length; j++) {
                if (i === j) continue
                for (const s1 of ['top', 'right', 'bottom', 'left']) {
                    const run = (g) => {
                        const p = getHandlePosition(g[i], s1)
                        const q = getHandlePosition(g[j], 'left')
                        return calculateStepPoints(p.x, p.y, s1, q.x, q.y, 'left', 24, g)
                    }
                    const r = run(D)
                    expect(run(S)).toStrictEqual(r)
                    expect(finitePts(r)).toBe(true)
                    steps++
                }
            }
        }
        expect(steps).toBe(80)
        //避障: 障礙 M 擋在 a → b 之間, 路徑改道
        const ob = (cast) => [N('a', cast(0), cast(0)), N('b', cast(500), cast(10)), N('m', cast(200), cast(-10), { width: 60, height: 70 })]
        const rt = (cast) => routeScene({ layers: [[{ id: 'c', from: 'a', to: 'b', type: 'step', fromPosition: 'right', toPosition: 'left' }]], nodes: ob(cast) }).routes.get('c')
        const rd = rt(Number)
        expect(Array.isArray(rd.points)).toBe(true) //前提: 確有改道
        expect(rt(String)).toStrictEqual(rd)
        //子流程: 展開之框之位置、大小與框內節點之畫面座標
        const sf = (cast) => {
            const nodes = [N('p', cast(300), cast(200)), N('k', cast(50), cast(60), { parent: 'p' }), N('m', cast(500), cast(400), { parent: 'p' })]
            const sc = buildSubflowScene(buildSubflowTree(nodes), [], ['p'])
            const f = sc.frames.get('p')
            return { frame: [f.x, f.y, f.width, f.height], k: sc.viewById.get('k').position, m: sc.viewById.get('m').position }
        }
        const fd = sf(Number)
        expect(fd.frame.slice(0, 2)).toStrictEqual([300, 200])
        expect(sf(String)).toStrictEqual(fd)
    })
    test('缺 position 之節點為 (0, 0) 之障礙, 並可為連線之端點', () => {
        //a 之右側出發往 b, 中間之 m 無 position(落在原點)
        const nodes = [N('a', -300, 0), N('b', 300, 0), { id: 'm', width: 100, height: 40 }]
        const r = routeScene({ layers: [[{ id: 'c', from: 'a', to: 'b', type: 'step', fromPosition: 'right', toPosition: 'left' }]], nodes })
        expect(r.routes.size).toBe(1)
        expect(finitePts(r.routes.get('c').points)).toBe(true)
        const e = routeScene({ layers: [[{ id: 'c', from: 'a', to: 'm', type: 'step', fromPosition: 'right', toPosition: 'left' }]], nodes: [nodes[0], nodes[2], N('w', -100, -10, { width: 40, height: 60 })] })
        expect(e.routes.get('c').targetX).toBe(0)
        expect(e.routes.get('c').targetY).toBe(20)
    })
})

describe('D3 彎度', () => {
    const ends = { sourceX: 0, sourceY: 0, sourcePosition: 'bottom', targetX: 300, targetY: 400, targetPosition: 'top' }
    //兩端距 500; 控制點伸出 max(500 × 彎度, 25)
    const path = (cv) => {
        const o = Math.max(500 * cv, 25)
        return `M 0,0 C 0,${o} 300,${400 - o} 300,400`
    }
    test.each(VALUES)('%s: 路徑以有效值或 0.25 計', (_, v, num) => {
        expect(curvatureOf(v, 0.25)).toBe(num === null ? 0.25 : num)
        expect(getBezierPath({ ...ends, curvature: v }).path).toBe(path(num === null ? 0.25 : num))
        //折點化之路徑(層級判定用)與繪製之路徑同一曲線: 與直接給有效值者相同
        const poly = getPathPolyline('bezier', { ...ends, curvature: v })
        expect(poly).toStrictEqual(getPathPolyline('bezier', { ...ends, curvature: num === null ? 0.25 : num }))
        expect(finitePts(poly)).toBe(true)
    })
    test.each(VALUES)('%s: 裁切估計只計有效之正值', (_, v, num) => {
        //兩端節點矩形之最遠角距 × 彎度; 未給、無效、不大於 0 者不計
        const rects = { a: { x: 0, y: 0, w: 100, h: 40 }, b: { x: 200, y: 360, w: 100, h: 40 } }
        //第 0 層之連線不裁切, 故置於第 1 層
        const pad = frameClipCurvePad([[], [{ id: 'c', from: 'a', to: 'b', curvature: v }]], (id) => rects[id])
        const ref = frameClipCurvePad([[], [{ id: 'c', from: 'a', to: 'b', curvature: 1 }]], (id) => rects[id])
        expect(ref).toBeGreaterThan(400) //前提: 有效之正值有計入
        expect(pad).toBe(num !== null && num > 0 ? ref * num : 0)
    })
})

describe('D4 字級', () => {
    test.each(VALUES)('%s: 大於 0 之有效數字才採用, 否則取下一層', (_, v, num) => {
        const ok = num !== null && num > 0
        expect(fontSizeOf(v, 12)).toBe(ok ? num : 12)
        expect(computeLabelStyle({ fontSize: v }, { fontSize: 10 })).toStrictEqual({ fontSize: (ok ? num : 10) + 'px' })
        //下一層同一判定; 兩層皆無效則不寫樣式
        expect(computeLabelStyle({}, { fontSize: v })).toStrictEqual(ok ? { fontSize: num + 'px' } : {})
        expect(computeLabelStyle({ fontSize: v }, { fontSize: 'abc' })).toStrictEqual(ok ? { fontSize: num + 'px' } : {})
    })
})

describe('D5 出入段長', () => {
    test.each(VALUES)('%s: 不小於 0 之有效數字, 否則 24', (_, v, num) => {
        const off = num !== null && num >= 0 ? num : 24
        expect(connOffsetOf(v)).toBe(off)
        //預設路徑: 右側出、右側入(須繞過迄點之右側), 轉折處 x = 300 + off
        const pts = calculateStepPoints(100, 20, 'right', 300, 220, 'right', v)
        expect(Math.max(...pts.map(p => p.x))).toBe(300 + off)
        expect(finitePts(pts)).toBe(true)
        expect(dupPts(pts)).toBe(false)
        //避障路徑同一讀法
        const box = { x: 160, y: -30, w: 60, h: 100 }
        const [a, b] = [v, off].map(stub => avoidRoute({ x: 100, y: 20 }, 'right', { x: 300, y: 220 }, 'right', [box], { stub }))
        expect(a).toStrictEqual(b)
        expect(finitePts(a)).toBe(true)
        //經轉折點之路徑同一讀法
        const wp = (offset) => getStepPath({ sourceX: 100, sourceY: 20, sourcePosition: 'right', targetX: 300, targetY: 220, targetPosition: 'right', points: [[200, 120]], offset }).path
        expect(wp(v)).toBe(wp(off))
    })

    const L = (pts) => pts.map(p => [p.x, p.y])
    test('預設路徑: 0 於連接點直接轉折, 24 先走出入段', () => {
        //兩端節點 a(0,0,100,40)、b(200,200,100,40): a 右側中點 → b 右側中點, 迄點須自右側進入
        const nodes = [N('a', 0, 0), N('b', 200, 200)]
        const run = (o, ns) => L(calculateStepPoints(100, 20, 'right', 300, 220, 'right', o, ns))
        expect(run(0, nodes)).toStrictEqual([[100, 20], [300, 20], [300, 220]])
        expect(run(24, nodes)).toStrictEqual([[100, 20], [324, 20], [324, 220], [300, 220]])
        //無節點(建線預覽)者走兩端出入段加中線之形: 0 時兩端之出入段消失, 其餘不變
        expect(run(0)).toStrictEqual([[100, 20], [100, 120], [300, 120], [300, 220]])
        expect(run(24)).toStrictEqual([[100, 20], [124, 20], [124, 120], [324, 120], [324, 220], [300, 220]])
    })
    test('避障路徑: 0 時障礙不外擴而於迄點直接轉折; 24 時障礙外擴 12、迄點前走 24', () => {
        const box = { x: 160, y: -30, w: 60, h: 100 } //擋在起點右側之 y 20
        const run = (stub) => L(avoidRoute({ x: 100, y: 20 }, 'right', { x: 300, y: 220 }, 'top', [box], { stub }))
        expect(run(0)).toStrictEqual([[100, 20], [160, 20], [160, 220], [300, 220]])
        expect(run(24)).toStrictEqual([[100, 20], [148, 20], [148, 196], [300, 196], [300, 220]])
    })
    test('場景繞線(routeScene): 0 與 24 之改道不同, 起訖精確、無重複點', () => {
        const nodes = [N('a', 0, 0), N('b', 500, 10), N('m', 200, -10, { width: 60, height: 70 })]
        const run = (defOffset) => routeScene({ layers: [[{ id: 'c', from: 'a', to: 'b', type: 'step', fromPosition: 'right', toPosition: 'left' }]], nodes, defConn: { defOffset } }).routes.get('c').points
        const r0 = run(0)
        const r24 = run(24)
        expect(r0).not.toEqual(r24)
        for (const r of [r0, r24]) {
            expect(r[0]).toStrictEqual({ x: 100, y: 20 })
            expect(r[r.length - 1]).toStrictEqual({ x: 500, y: 30 })
            expect(finitePts(r)).toBe(true)
            expect(dupPts(r)).toBe(false)
        }
        //0 時障礙不外擴(契約 §17.5 不可通行區 = 出入段長 / 2): 繞過 m 之上緣或下緣時貼其邊界
        const ys = r0.map(p => p.y)
        expect(ys.includes(-10) || ys.includes(60)).toBe(true)
        //無效值同未給
        expect(run('abc')).toStrictEqual(r24)
        expect(run(undefined)).toStrictEqual(r24)
        expect(run('0')).toStrictEqual(r0)
    })
    test('經轉折點之路徑: 0 於連接點直接轉向轉折點, 收於迄點', () => {
        const run = (offset, f) => f({ sourceX: 100, sourceY: 20, sourcePosition: 'right', targetX: 300, targetY: 220, targetPosition: 'right', points: [[200, 120]], offset }).path
        expect(run(0, getStepPath)).toBe('M 100,20 L 100,120 L 200,120 L 300,120 L 300,220')
        expect(run(24, getStepPath)).toBe('M 100,20 L 124,20 L 124,120 L 200,120 L 324,120 L 324,220 L 300,220')
        expect(/NaN|undefined/.test(run(0, getSmoothStepPath))).toBe(false)
    })
    test('經轉折點之路徑: 0 且最後一個轉折點距迄點在去重之容差(0.5px)內者, 仍收於迄點', () => {
        const run = (points, targetX, targetY) => getPathPolyline('step', { sourceX: 100, sourceY: 20, sourcePosition: 'right', targetX, targetY, targetPosition: 'right', points, offset: 0 }).map(p => Array.isArray(p) ? p : [p.x, p.y])
        expect(run([[300, 219.8]], 300, 220)).toStrictEqual([[100, 20], [100, 219.8], [300, 220]])
        //起訖與轉折點皆在容差內: 仍有起訖兩點
        expect(run([[100.2, 20.1]], 100.4, 20.3)).toStrictEqual([[100, 20], [100.4, 20.3]])
    })
    test('出入段長 0: 四方位 × 四方位 × 相對位置, 路徑起訖精確、無 NaN、無重複點', () => {
        const sides = ['top', 'right', 'bottom', 'left']
        const deltas = [-400, -100, -33.33, 0, 0.3, 40, 150]
        let n = 0
        const bad = []
        for (const s1 of sides) {
            for (const s2 of sides) {
                for (const dx of deltas) {
                    for (const dy of deltas) {
                        const nodes = [N('a', 10.37, 20.04), N('b', 10.37 + dx, 20.04 + dy)]
                        const p = getHandlePosition(nodes[0], s1)
                        const q = getHandlePosition(nodes[1], s2)
                        if (p.x === q.x && p.y === q.y) continue //兩端同一點者無路徑可言
                        for (const ns of [nodes, undefined]) {
                            n++
                            const pts = calculateStepPoints(p.x, p.y, s1, q.x, q.y, s2, 0, ns)
                            const l = pts[pts.length - 1]
                            const smooth = getSmoothStepPath({ sourceX: p.x, sourceY: p.y, sourcePosition: s1, targetX: q.x, targetY: q.y, targetPosition: s2, offset: 0, allNodes: ns })
                            const ptsOk = finitePts(pts) && !dupPts(pts) && pts[0].x === p.x && pts[0].y === p.y && l.x === q.x && l.y === q.y
                            const smoothOk = !/NaN|undefined|Infinity/.test(smooth.path) && Number.isFinite(smooth.labelX) && Number.isFinite(smooth.labelY)
                            if (!ptsOk || !smoothOk) bad.push([s1, s2, dx, dy, !!ns])
                        }
                    }
                }
            }
        }
        expect(n).toBeGreaterThan(1500)
        expect(bad).toStrictEqual([])
    })
    test('endAtTarget: 以迄點取代末點; 只有起點者補上迄點; 不改寫輸入', () => {
        const pts = Object.freeze([{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 9.9 }])
        expect(endAtTarget(pts, 5, 9.94)).toStrictEqual([{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 9.94 }])
        expect(endAtTarget([{ x: 0, y: 0 }], 0.3, 0)).toStrictEqual([{ x: 0, y: 0 }, { x: 0.3, y: 0 }])
        expect(pts.length).toBe(3)
    })
})

describe('D6 倍率之下限', () => {
    test('下限為正之極小常數', () => {
        expect(ZOOM_FLOOR).toBe(1e-6)
    })
    test.each([
        ['縮到 0', 0, 0, 2, 1, 1e-6],
        ['縮到負值', -3, 0, 2, 1, 1e-6],
        ['zoomMin 小於下限', 0, 1e-9, 2, 1, 1e-6],
        ['zoomMin 大於下限者照用', 0, 0.5, 2, 1, 0.5],
        ['zoomMin 0 之一般縮放不受影響', 0.01, 0, 2, 1, 0.01],
        ['當前值低於 zoomMin(fitView)者以當前值為下界', 0.1, 0.5, 2, 0.2, 0.2],
        ['當前值低於下限者以當前值為下界', 0, 0, 2, 1e-8, 1e-8],
        ['當前值低於下限者可放大', 5e-8, 0, 2, 1e-8, 5e-8],
        ['當前值為 0 者不以其為下界', 0, 0, 2, 0, 1e-6],
        ['zoomMax 小於下限者以 zoomMax 為準', 0, 0, 1e-8, 1, 1e-8],
        ['上界', 9, 0, 2, 1, 2],
    ])('clampZoom %s', (_, z, mn, mx, cur, exp) => {
        expect(clampZoom(z, mn, mx, cur)).toBe(exp)
    })
    test('lerpZoom: 兩端之值精確, 結果恆為正', () => {
        expect(lerpZoom(1, 3, 0)).toBe(1)
        expect(lerpZoom(1, 3, 0.25)).toBe(1.5)
        expect(lerpZoom(1, 3, 1)).toBe(3)
        expect(lerpZoom(0.25, 0.75, 0.5)).toBe(0.5)
        //1e20 → 1e-6: from + (to − from) × 1 之浮點結果為 0, 取兩端之較小者
        expect(1e20 + (1e-6 - 1e20)).toBe(0) //前提
        expect(lerpZoom(1e20, 1e-6, 1)).toBe(1e-6)
    })
    test('下限處縮放後可復原: 倍率與座標恆為有限數值', () => {
        let vp = { x: 13, y: -7, zoom: 1 }
        const step = (f) => {
            vp = zoomAroundPoint(vp, { x: 100, y: 60 }, clampZoom(vp.zoom * f, 0, 2, vp.zoom))
        }
        for (let i = 0; i < 50; i++) step(0)
        expect(vp.zoom).toBe(1e-6)
        for (let i = 0; i < 50; i++) step(3)
        expect(vp.zoom).toBe(2)
        expect(Number.isFinite(vp.x) && Number.isFinite(vp.y)).toBe(true)
    })
    //fitView、opt.zoom、setViewport 可低於 ZOOM_FLOOR, 但不低於 1e-100
    test.each([
        [5e-324, 1e-100], [1e-300, 1e-100], [9.9e-101, 1e-100], [0, 1e-100], [-1, 1e-100], [-Infinity, 1e-100],
        [1e-100, 1e-100], [1.1e-100, 1.1e-100], [1e-8, 1e-8], [0.5, 0.5], [2, 2], [Infinity, Infinity], [NaN, NaN],
    ])('floorZoom(%d) 為 %d', (z, exp) => {
        expect(ZOOM_HARD_FLOOR).toBe(1e-100)
        expect(floorZoom(z)).toBe(exp)
    })
    test('fitView 之倍率過小者以 1e-100 計: 放大恆能前進, 座標反算為有限值, 圖仍置中', () => {
        const box = { minX: -300, minY: 100, maxX: 500, maxY: 700 }
        let vp = computeFitView(box, { width: 800, height: 600 }, { maxZoom: Number.MIN_VALUE })
        expect(vp).toStrictEqual({ x: 400 - 100 * 1e-100, y: 300 - 400 * 1e-100, zoom: 1e-100 })
        const p = screenToFlow({ x: 401, y: 301 }, vp)
        expect([p.x, p.y].map(Number.isFinite)).toStrictEqual([true, true])
        for (let i = 0; i < 20; i++) {
            const z = clampZoom(vp.zoom * 1.2, 0, 2, vp.zoom)
            expect(z > vp.zoom).toBe(true)
            vp = zoomAroundPoint(vp, { x: 100, y: 60 }, z)
        }
        expect([vp.x, vp.y].map(Number.isFinite)).toStrictEqual([true, true])
    })
    test('fitView: 範圍極大者之位移以所用之倍率計', () => {
        const vp = computeFitView({ minX: 1e300, minY: 0, maxX: 1.2e300, maxY: 600 }, { width: 800, height: 600 }, {})
        expect(vp.zoom).toBe(1e-100)
        expect(vp.x).toBe(400 - 2.2e300 / 2 * 1e-100)
        expect(computeFitView({ minX: -1.7e308, minY: 0, maxX: 1.7e308, maxY: 1 }, { width: 800, height: 600 }, {})).toBe(null) //範圍之寬溢位: 不套用
    })
})

describe('D7 邊型對照只認自有鍵', () => {
    const P = { sourceX: 0, sourceY: 0, targetX: 10, targetY: 10 }
    test.each([
        ['constructor'], ['toString'], ['__proto__'], ['hasOwnProperty'], ['valueOf'], ['nope'], [''], [null], [undefined], [0], [{}],
    ])('type 為 %p: 視為未知邊型, 取 bezier', (t) => {
        expect(getPathFunction(t) === getBezierPath).toBe(true)
        expect(getPathFunction(t)(P).path).toBe('M 0,0 C 0,25 10,-15 10,10')
    })
    test('既有邊型各取其函數', () => {
        expect(EDGE_TYPES).toStrictEqual(['bezier', 'straight', 'step', 'smoothstep'])
        expect(EDGE_TYPES.map(t => getPathFunction(t).name)).toStrictEqual([getBezierPath, getStraightPath, getStepPath, getSmoothStepPath].map(f => f.name))
    })
    //邊型只收字串: 轉為字串後恰為邊型名者、無法轉為字串者皆為 bezier; 繪製、類別、場景避障、設定表單取同一結果
    const NOT_TYPES = [
        ['陣列 [step]', ['step']], ['巢狀陣列', [['smoothstep']]], ['toString 回 step 之物件', { toString: () => 'step' }], ['toString 為 null 之物件', { toString: null }],
        ['無原型之物件', Object.create(null)], ['空物件', {}], ['空陣列', []], ['Symbol', Symbol('step')], ['函數', () => 'step'], ['true', true], ['數值', 5],
        ['大寫', 'Step'], ['前後空白', ' step '], ['未知名稱', 'nope'], ['內建屬性名', 'constructor'],
    ]
    const blocked = (c, defConn) => routeScene({
        layers: [[{ id: 'c', from: 'a', to: 'b', fromPosition: 'right', toPosition: 'left', ...c }]],
        nodes: [N('a', 0, 0), N('b', 500, 10), N('m', 200, -10, { width: 60, height: 70 })],
        defConn,
    }).routes.has('c')
    test.each(NOT_TYPES)('%s: 繪製、類別、避障、表單皆以 bezier 計', (_, t) => {
        expect(getPathFunction(t) === getBezierPath).toBe(true)
        //連線之值(不落回 defConn 之 step)與 defConn 之值
        for (const [c, d] of [[{ type: t }, { type: 'step' }], [{}, { type: t }]]) {
            expect(effectiveEdgeType(c, d)).toBe('bezier')
            expect(computeEdgeClasses(c, d, {}).filter(x => typeof x === 'string')).toStrictEqual(['vue-flow__edge', 'vue-flow__edge-bezier'])
            expect(effectiveField('type', c, d)).toBe('bezier')
            expect(blocked(c, d)).toBe(false)
        }
    })
    test('未給(undefined、null、空字串、0、false)者取 defConn 之邊型, 再無則 bezier', () => {
        for (const t of [undefined, null, '', 0, false]) {
            expect(effectiveEdgeType({ type: t }, { type: 'step' })).toBe('step')
            expect(effectiveField('type', { type: t }, { type: 'step' })).toBe('step')
            expect(blocked({ type: t }, { type: 'step' })).toBe(true) //對照: 此場景之 step 確會避障
            expect(effectiveEdgeType({ type: t }, {})).toBe('bezier')
            expect(effectiveField('type', { type: t }, {})).toBe('bezier')
        }
    })
    test('有效邊型原樣', () => {
        for (const t of EDGE_TYPES) {
            expect([effectiveEdgeType({ type: t }, { type: 'bezier' }), effectiveEdgeType({}, { type: t }), effectiveField('type', { type: t }, {})]).toStrictEqual([t, t, t])
        }
    })
})

//格寬 256: 座標 2^62 之格號為 2^54, 加 1 仍為原值, 逐格走訪不會結束(契約 §17.2: 座標極大時查找量仍以障礙數為界)
describe('D9 場景之障礙索引: 格號不是安全整數者不逐格走訪', () => {
    const BIG = 2 ** 62
    const step = (id, from, to) => ({ id, from, to, type: 'step', fromPosition: 'right', toPosition: 'left' })
    const near = () => [N('a', 0, 0), N('b', 500, 10), N('m', 200, -10, { width: 60, height: 70 })]
    const pointsOf = (extra, conns) => {
        const r = routeScene({ layers: [[step('c', 'a', 'b'), ...(conns || [])]], nodes: [...near(), ...extra], defConn: { defOffset: 24 } })
        return r.routes.get('c').points
    }
    test.each([
        ['x 極大', { x: BIG, y: 0 }], ['x 極小', { x: -BIG, y: 0 }], ['y 極大', { x: 0, y: BIG }], ['y 極小', { x: 0, y: -BIG }],
        ['兩軸皆極大', { x: BIG, y: -BIG }], ['字串', { x: '4611686018427387904', y: '0' }], ['數值之上限', { x: Number.MAX_VALUE, y: 0 }],
    ])('建索引: 遠處節點之 %s, 近處連線之改道不變', (_, position) => {
        expect(pointsOf([{ id: 'far', position, width: 100, height: 40 }])).toStrictEqual(pointsOf([]))
    })
    test.each([[BIG, 0], [-BIG, 0], [0, BIG], [0, -BIG], [BIG, BIG]])('查詢: 兩端皆在 (%d, %d) 之連線可結束', (x, y) => {
        const far = [N('f1', x, y), N('f2', x, y), N('f3', x, y)]
        expect(pointsOf(far, [step('d', 'f1', 'f2')])).toStrictEqual(pointsOf([]))
    })
    test('格號之界: 最大之安全格號照常入格, 其上者改逐項', () => {
        const cell = 256
        for (const i of [Number.MAX_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1, -Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER - 1]) {
            expect(pointsOf([N('far', i * cell, 0)])).toStrictEqual(pointsOf([]))
        }
    })
    //逐格走訪每格查一次 Map: 以查詢次數觀察走訪量(不量時間)
    const walked = (nodes, conn) => {
        const spy = jest.spyOn(Map.prototype, 'get')
        try {
            routeScene({ layers: [[conn]], nodes, defConn: { defOffset: 24 } })
            return spy.mock.calls.length
        }
        finally {
            spy.mockRestore()
        }
    }
    const FAR = 256 * 20000
    const vertical = { ...step('v', 'a', 'b'), fromPosition: 'bottom', toPosition: 'top' }
    test.each([
        ['相距極遠之兩端(同一列)', [N('a', 100, 100), N('b', FAR, 100)], step('c', 'a', 'b')],
        ['相距極遠之兩端(同一欄)', [N('a', 100, 100), N('b', 100, FAR)], vertical],
        ['極寬之障礙', [N('a', 100, 100), N('b', 400, 100), N('w', -FAR, 2100, { width: FAR * 2 })], step('c', 'a', 'b')],
        ['極高之障礙', [N('a', 100, 100), N('b', 400, 100), N('w', 2100, -FAR, { height: FAR * 2 })], step('c', 'a', 'b')],
    ])('走訪量有上限(契約 §17.2): %s, 格號為安全整數', (_, nodes, conn) => {
        const n = walked(nodes, conn)
        expect(n).toBeGreaterThan(0) //前提: 觀察得到
        expect(n).toBeLessThan(100) //逐格走訪者 20000 以上
    })
    test('走訪量之界: 恰跨 64 格者入格, 跨 65 格者改逐項比對', () => {
        const near = () => [N('a', 100, 100), N('b', 400, 100)]
        const base = walked(near(), step('c', 'a', 'b'))
        const more = (width) => walked([...near(), N('w', 100, 5000, { width })], step('c', 'a', 'b')) - base
        expect(more(256 * 64 - 200)).toBeGreaterThanOrEqual(64)
        expect(more(256 * 64)).toBeLessThan(64)
    })
})

describe('D8 線寬與箭頭大小', () => {
    test.each(VALUES)('線寬 %s: 不小於 0 之有效數字, 否則取下一層', (_, v, num) => {
        const ok = num !== null && num >= 0
        expect(edgeWidthOf(v, 3)).toBe(ok ? num : 3)
        expect(nodeEdgeWidth({ edgeWidth: v }, { edgeWidth: 3 })).toBe(ok ? num : 3)
        expect(nodeEdgeWidth({}, { edgeWidth: v })).toBe(ok ? num : undefined)
        expect(resolveLineStyle({ edgeWidth: v }, { edgeWidth: 3 }).width).toBe(ok ? num : 3)
        expect(resolveLineStyle({}, { edgeWidth: v }).width).toBe(ok ? num : 1)
    })
    test.each(VALUES)('箭頭大小 %s: 無效取 defConn, 再無則 10; 有效者夾在 4~40', (_, v, num) => {
        const clamp = (x) => Math.min(40, Math.max(4, x))
        expect(markerSizeOf(v, 18)).toBe(num === null ? 18 : num)
        for (const end of ['from', 'to']) {
            const k = end === 'from' ? 'markerFrom' : 'markerTo'
            const size = (c, d) => resolveMarker({ [k]: 'arrow', ...c }, d, end).size
            expect(size({ [k + 'Size']: v }, { [k + 'Size']: 18 })).toBe(clamp(num === null ? 18 : num))
            expect(size({}, { [k + 'Size']: v })).toBe(clamp(num === null ? 10 : num))
        }
    })
    //設定表單顯示之值與繪製同一讀法(契約 §18.4: 表單、繪製與節點欄位同值)
    test.each(VALUES)('設定表單顯示有效值: %s', (_, v, num) => {
        const has = (min, gt) => num !== null && (gt ? num > min : num >= min)
        expect(effectiveField('fontSize', { fontSize: v }, { fontSize: 11 })).toBe(has(0, true) ? num : 11)
        expect(effectiveField('edgeWidth', { edgeWidth: v }, { edgeWidth: 3 })).toBe(has(0, false) ? num : 3)
        //箭頭大小為實際繪出之值: 含 4~40 之夾限, 兩層皆無效時為 10
        const clamp = (x) => Math.min(40, Math.max(4, x))
        for (const [k, end] of [['markerFrom', 'from'], ['markerTo', 'to']]) {
            const s = k + 'Size'
            for (const [c, d, exp] of [[{ [s]: v }, { [s]: 18 }, num === null ? 18 : num], [{}, { [s]: v }, num === null ? 10 : num], [{ [s]: v }, {}, num === null ? 10 : num]]) {
                expect(effectiveField(s, c, d)).toBe(clamp(exp))
                expect(resolveMarker({ [k]: 'arrow', ...c }, d, end).size).toBe(clamp(exp))
            }
        }
        //兩層皆無效: 輸入框為空
        expect(effectiveField('fontSize', { fontSize: v }, { fontSize: 'x' })).toBe(has(0, true) ? num : '')
        expect(effectiveField('edgeWidth', { edgeWidth: v }, {})).toBe(has(0, false) ? num : '')
    })
    test('無效值清單涵蓋全部型別(各表共用)', () => {
        expect(INVALID.length).toBe(16)
    })
})
