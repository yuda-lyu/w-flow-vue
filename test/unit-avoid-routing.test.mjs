/**
 * 避障繞線之純函式(spec/流程_互動契約.md §17.2、§17.4、§17.5; Gitea #323 C 輪)。
 *
 * 規格(每案之斷言註解標明對應之節):
 * V1 §17.2/§17.6 「內部」之定義: 矩形相交與點在內只算內部(邊上不算); 線段穿過矩形以開區間判定(沿邊、碰角不算)。
 * V2 §17.5 避障路徑: 兩端沿法向出 stub、正交折線、不進入任一障礙之不可通行區(外擴 stub/2)、
 *    「曼哈頓長度 + 每次轉折 30」最小(含抵達方向與終點出入段不同軸之一次轉折)、去除共線之中間點。
 * V3 §17.5 縫隙: 不可通行區不相交之縫隙可通行; 相交(縫隙 < 2 × 外擴)者不可通行而改走外側。
 * V4 §17.2 不可通行區含出入段端點者不計; §17.5 起訖點於範圍外、非有限數、無路可通者回 null。
 * V5 §17.5 效能上限: 格數(x 線數 × y 線數)上限 40000(恰 40000 照算、超過回 null 並計數); 接近上限之耗時(數字記於報告)。
 * V6 §17.4 端點與節點矩形之單一來源: nodeRectOf(量測 > 宣告 > defNode)、resolveConnEndpoints(方位 conn → defConn → 內建)。
 * V7 §17.4/§17.5 路徑函式: getStepPath / getSmoothStepPath 收 route 時以之為點列, 未收時與先前相同(字面值); 有轉折點者轉折點優先;
 *    getPathPolyline 之端點與邊型(smoothstep 為圓角後之幾何)。
 * V8 外審補案(2026-12-10): §17.5 不折返(同軸反向之起訖不原地折返; simplifyOrthogonal 保留折返點)、抵達方向之轉折懲罰有鑑別之格局、
 *    轉折懲罰之值 30 有鑑別之格局(30 與 300 之最小成本路徑不同);
 *    §17.2 出入段穿過之障礙為無從避開(unavoidableObstacle); §17.6 roundedPolyline 與 buildRoundedPath 同一圓角。
 * V9 變異檢查補案(2026-12-10): §17.5 座標為 null、範圍外不計 capped、範圍邊界之容差、障礙覆蓋範圍之角落或上緣、
 *    外擴障礙之右下角格點、三障礙之最小代價、出入段端點重合於範圍角落、simplifyOrthogonal 之小數; §17.6 roundedPolyline 之短段、零長段與單點。
 */
import { avoidRoute, avoidRouteStats, simplifyOrthogonal, AVOID_ROUTE } from '../src/js/avoidRouting.mjs'
//外審後新增之匯出以命名空間取用: 修正前之複本上只有用到者之案失敗(先紅後綠之對照)
import * as AR from '../src/js/avoidRouting.mjs'
import * as EP from '../src/js/edgePath.mjs'
import { rectsIntersect, pointInRect, segmentCrossesRect, polylineCrossesRect, bboxOfPoints, growRect } from '../src/js/rect.mjs'
import { nodeRectOf, resolveConnEndpoints } from '../src/js/geometry.mjs'
import { getStepPath, getSmoothStepPath, getBezierPath, getPathPolyline } from '../src/js/edgePath.mjs'
import { calculateStepPoints } from '../src/js/stepRouting.mjs'

const R = (x, y, w, h) => ({ x, y, w, h })
const P = (x, y) => ({ x, y })
//正交: 相鄰兩點同 x 或同 y
const isOrthogonal = (pts) => pts.every((p, i) => i === 0 || p.x === pts[i - 1].x || p.y === pts[i - 1].y)
const manhattan = (pts) => pts.reduce((s, p, i) => (i === 0 ? 0 : s + Math.abs(p.x - pts[i - 1].x) + Math.abs(p.y - pts[i - 1].y)), 0)

describe('V1 「內部」之定義(§17.2、§17.6)', () => {
    test('rectsIntersect: 內部重疊為 true; 只接觸邊或角者為 false', () => {
        expect(rectsIntersect(R(0, 0, 10, 10), R(5, 5, 10, 10))).toBe(true)
        expect(rectsIntersect(R(0, 0, 10, 10), R(10, 0, 10, 10))).toBe(false) //共邊(右)
        expect(rectsIntersect(R(10, 0, 10, 10), R(0, 0, 10, 10))).toBe(false) //共邊(左)
        expect(rectsIntersect(R(0, 0, 10, 10), R(0, 10, 10, 10))).toBe(false) //共邊(下)
        expect(rectsIntersect(R(0, 10, 10, 10), R(0, 0, 10, 10))).toBe(false) //共邊(上)
        expect(rectsIntersect(R(0, 0, 10, 10), R(10, 10, 5, 5))).toBe(false) //共角
        expect(rectsIntersect(R(0, 0, 10, 10), R(2, 3, 4, 5))).toBe(true) //包含
        expect(rectsIntersect(R(0, 0, 10, 10), R(9, 9, 10, 10))).toBe(true) //重疊 1
    })
    test('pointInRect: 嚴格在內; 邊上不算', () => {
        expect(pointInRect(P(5, 5), R(0, 0, 10, 10))).toBe(true)
        expect(pointInRect(P(0, 5), R(0, 0, 10, 10))).toBe(false)
        expect(pointInRect(P(10, 5), R(0, 0, 10, 10))).toBe(false)
        expect(pointInRect(P(5, 10), R(0, 0, 10, 10))).toBe(false)
        expect(pointInRect(P(5, 0), R(0, 0, 10, 10))).toBe(false)
    })
    test('segmentCrossesRect: 穿過內部為 true; 沿邊、碰角、止於邊上、在外為 false; 任意方向', () => {
        const r = R(10, 10, 20, 20)
        expect(segmentCrossesRect(P(0, 20), P(40, 20), r)).toBe(true) //水平穿過
        expect(segmentCrossesRect(P(40, 20), P(0, 20), r)).toBe(true) //反向
        expect(segmentCrossesRect(P(20, 0), P(20, 40), r)).toBe(true) //垂直穿過
        expect(segmentCrossesRect(P(0, 0), P(40, 40), r)).toBe(true) //斜穿
        expect(segmentCrossesRect(P(0, 10), P(40, 10), r)).toBe(false) //沿上邊
        expect(segmentCrossesRect(P(30, 0), P(30, 40), r)).toBe(false) //沿右邊
        expect(segmentCrossesRect(P(0, 20), P(10, 20), r)).toBe(false) //止於左邊上
        expect(segmentCrossesRect(P(0, 40), P(40, 0), R(10, 10, 10, 10))).toBe(false) //碰角(20,20)? 斜線 y=40-x 經 (20,20) 為角
        expect(segmentCrossesRect(P(0, 0), P(5, 5), r)).toBe(false) //在外
        expect(segmentCrossesRect(P(15, 15), P(25, 25), r)).toBe(true) //整段在內
        expect(segmentCrossesRect(P(0, 20), P(11, 20), r)).toBe(true) //進入 1px
    })
    test('polylineCrossesRect 任一段穿過即 true; bboxOfPoints 空陣列為 null', () => {
        const r = R(10, 10, 20, 20)
        expect(polylineCrossesRect([P(0, 0), P(0, 20), P(5, 20)], r)).toBe(false)
        expect(polylineCrossesRect([P(0, 0), P(0, 20), P(15, 20)], r)).toBe(true)
        expect(polylineCrossesRect([P(15, 15)], r)).toBe(false) //單點無線段
        expect(bboxOfPoints([])).toBe(null)
        expect(bboxOfPoints([P(3, 9), P(-2, 4), P(7, 1)])).toEqual(R(-2, 1, 9, 8))
    })
})

describe('V2 避障路徑之形狀與最小成本(§17.5)', () => {
    //右 → 左, 中央一個障礙擋住水平直線
    const p1 = P(0, 50)
    const p2 = P(400, 50)
    const obs = R(150, 0, 100, 100)
    test('繞開障礙: 兩端正確、出入段沿法向 24、正交、不進入外擴 12 之不可通行區', () => {
        expect(polylineCrossesRect([p1, p2], obs)).toBe(true) //前提: 直線穿過
        const pts = avoidRoute(p1, 'right', p2, 'left', [obs])
        expect(pts).not.toBe(null)
        expect(pts[0]).toEqual(p1)
        expect(pts[pts.length - 1]).toEqual(p2)
        expect(isOrthogonal(pts)).toBe(true)
        //出入段: 起點沿右法向至少 24 才轉向; 迄點自左法向至少 24 進入
        expect(pts[1].y).toBe(p1.y)
        expect(pts[1].x).toBeGreaterThanOrEqual(p1.x + 24)
        expect(pts[pts.length - 2].y).toBe(p2.y)
        expect(pts[pts.length - 2].x).toBeLessThanOrEqual(p2.x - 24)
        //不可通行區 = 外擴 stub/2 = 12(§17.2)
        expect(polylineCrossesRect(pts, growRect(obs, 12))).toBe(false)
    })
    test('最小成本: 曼哈頓長度 400 + 2 × 62 = 524、轉折 4 次(無共線之中間點)', () => {
        const pts = avoidRoute(p1, 'right', p2, 'left', [obs])
        expect(manhattan(pts)).toBe(524)
        expect(pts.length).toBe(6) //兩端 + 4 個轉折
        //去除共線: 相鄰三點不共線
        for (let i = 2; i < pts.length; i++) {
            const a = pts[i - 2]; const b = pts[i - 1]; const c = pts[i]
            expect((a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y)).toBe(false)
        }
    })
    test('轉折懲罰: 起點出入段之軸與第一段不同軸計一次; 抵達方向與迄點出入段不同軸者另加一次', () => {
        //起點朝上、迄點朝上: 預期路徑 上 → 右 → 下(抵達方向垂直, 與迄點出入段同軸, 不另加)
        const pts = avoidRoute(P(0, 100), 'top', P(300, 100), 'top', [])
        expect(pts).toEqual([P(0, 100), P(0, 76), P(300, 76), P(300, 100)])
        //抵達方向與迄點出入段不同軸者另加一次轉折: 右 → 上(迄點朝下)
        const pts2 = avoidRoute(P(0, 0), 'right', P(300, -200), 'bottom', [])
        expect(pts2).toEqual([P(0, 0), P(300, 0), P(300, -200)])
    })
    test('stub 與 clearance 可給: stub 40 時出入段 ≥ 40; clearance 0 時可貼邊', () => {
        const pts = avoidRoute(p1, 'right', p2, 'left', [obs], { stub: 40 })
        expect(pts[1].x).toBeGreaterThanOrEqual(40)
        expect(pts[pts.length - 2].x).toBeLessThanOrEqual(360)
        const pts0 = avoidRoute(p1, 'right', p2, 'left', [obs], { clearance: 0 })
        expect(manhattan(pts0)).toBe(400 + 2 * 50) //貼上緣或下緣
        expect(polylineCrossesRect(pts0, obs)).toBe(false)
    })
    test('simplifyOrthogonal: 去重複點與共線之中間點', () => {
        expect(simplifyOrthogonal([P(0, 0), P(0, 0), P(5, 0), P(9, 0), P(9, 4), P(9, 8), P(3, 8)])).toEqual([P(0, 0), P(9, 0), P(9, 8), P(3, 8)])
        expect(simplifyOrthogonal([])).toEqual([])
    })
})

describe('V3 縫隙(§17.5)', () => {
    //上下兩障礙, 水平線 y=100 自其間通過
    test('不可通行區不相交之縫隙可通行: 直線通過(縫隙 40 > 24)', () => {
        const a = R(150, -200, 100, 280) //y -200..80
        const b = R(150, 120, 100, 280) //y 120..400
        const pts = avoidRoute(P(0, 100), 'right', P(400, 100), 'left', [a, b])
        expect(pts).toEqual([P(0, 100), P(400, 100)])
    })
    test('縫隙 20 < 2 × 12: 不可通行而改走外側, 不穿過任一障礙之不可通行區', () => {
        const a = R(150, -200, 100, 290) //y -200..90
        const b = R(150, 110, 100, 290) //y 110..400
        const pts = avoidRoute(P(0, 100), 'right', P(400, 100), 'left', [a, b])
        expect(pts).not.toBe(null)
        expect(manhattan(pts)).toBeGreaterThan(400)
        expect(polylineCrossesRect(pts, growRect(a, 12))).toBe(false)
        expect(polylineCrossesRect(pts, growRect(b, 12))).toBe(false)
    })
})

describe('V4 不計之障礙與回 null(§17.2、§17.5)', () => {
    test('不可通行區含出入段端點之障礙不計(無從避開): 照樣出路徑', () => {
        //障礙貼著起點之右側, 其外擴含 q1 = (24, 50)
        const near = R(20, 30, 60, 40)
        expect(pointInRect(P(24, 50), growRect(near, 12))).toBe(true) //前提
        const pts = avoidRoute(P(0, 50), 'right', P(400, 50), 'left', [near])
        expect(pts).toEqual([P(0, 50), P(400, 50)])
    })
    test('無路可通: 迄點之出入段端點被一圈障礙圍住 → null', () => {
        //q2 = (376, 100); 四條障礙圍成一圈(彼此之不可通行區相接), 不含 q2
        const ring = [R(320, 40, 120, 10), R(320, 150, 120, 10), R(320, 40, 10, 120), R(430, 40, 10, 120)]
        for (const r of ring) expect(pointInRect(P(376, 100), growRect(r, 12))).toBe(false) //前提
        const before = avoidRouteStats.calls
        expect(avoidRoute(P(0, 100), 'right', P(400, 100), 'left', ring)).toBe(null)
        expect(avoidRouteStats.calls).toBe(before + 1) //每次呼叫計數(§17.8 之結構守門以此判定)
    })
    test('非有限數之端點、起訖點於給定範圍外 → null', () => {
        expect(avoidRoute(P(NaN, 0), 'right', P(100, 0), 'left', [])).toBe(null)
        expect(avoidRoute(P(0, 0), 'right', P(100, Infinity), 'left', [])).toBe(null)
        expect(avoidRoute(null, 'right', P(100, 0), 'left', [])).toBe(null)
        expect(avoidRoute(P(0, 0), 'right', P(100, 0), 'left', [], { region: R(50, -50, 200, 100) })).toBe(null)
    })
    test('無效之障礙(非有限、寬高 ≤ 0、null)略過', () => {
        const pts = avoidRoute(P(0, 50), 'right', P(400, 50), 'left', [null, R(150, 0, 0, 100), R(150, NaN, 10, 10), R(150, 0, 100, -5)])
        expect(pts).toEqual([P(0, 50), P(400, 50)])
    })
})

describe('V5 效能上限(§17.5)', () => {
    //對角排列之小障礙(4×4, 間距 30): 每個貢獻 2 條 x 線與 2 條 y 線(外擴後互不重疊)
    const diag = (m) => Array.from({ length: m }, (_, i) => R(100 + 30 * i, 200 + 30 * i, 4, 4))
    const p1 = P(0, 0)
    const p2 = P(3300, 7) //q1.y = 0 與 q2.y = 7 相異, 使 y 線 = 2m + 4
    test('格數恰 40000(200 × 200)照算; 40804(202 × 202)回 null 並計 capped', () => {
        expect(AVOID_ROUTE.maxCells).toBe(40000)
        const c0 = avoidRouteStats.capped
        const t0 = process.hrtime.bigint()
        const ok = avoidRoute(p1, 'right', p2, 'left', diag(98))
        const ms = Number(process.hrtime.bigint() - t0) / 1e6
        expect(ok).not.toBe(null)
        expect(avoidRouteStats.capped).toBe(c0)
        expect(avoidRoute(p1, 'right', p2, 'left', diag(99))).toBe(null)
        expect(avoidRouteStats.capped).toBe(c0 + 1)
        //接近上限之單次耗時: 上界只防複雜度退化(如逐格掃描全部障礙之 O(R × C)); 實測數字記於修正報告
        expect(ms).toBeLessThan(2000)
    })
    test('maxCells 可給: 小上限使簡單之情形亦回 null', () => {
        const c0 = avoidRouteStats.capped
        expect(avoidRoute(P(0, 50), 'right', P(400, 50), 'left', [R(150, 0, 100, 100)], { maxCells: 10 })).toBe(null)
        expect(avoidRouteStats.capped).toBe(c0 + 1)
    })
})

describe('V6 端點與節點矩形之單一來源(§17.4)', () => {
    const node = { id: 'a', position: { x: 10, y: 20 }, width: 100, height: 40 }
    test('nodeRectOf: 量測 > 宣告 > defNode', () => {
        expect(nodeRectOf(node, null, {})).toEqual(R(10, 20, 100, 40))
        expect(nodeRectOf(node, { width: 150, height: 60 }, {})).toEqual(R(10, 20, 150, 60))
        expect(nodeRectOf({ id: 'b', position: { x: 1, y: 2 } }, null, { width: 77, height: 33 })).toEqual(R(1, 2, 77, 33))
    })
    test('resolveConnEndpoints: 方位 conn → defConn → 內建(bottom/top); 座標為矩形之邊中點(量測尺寸優先)', () => {
        const b = { id: 'b', position: { x: 300, y: 200 }, width: 80, height: 60 }
        //內建: 起點 bottom、迄點 top
        expect(resolveConnEndpoints({ from: 'a', to: 'b' }, node, b, null, {}, {})).toEqual({ sourceX: 60, sourceY: 60, sourcePosition: 'bottom', targetX: 340, targetY: 200, targetPosition: 'top' })
        //defConn
        expect(resolveConnEndpoints({ from: 'a', to: 'b' }, node, b, null, {}, { fromPosition: 'right', toPosition: 'left' })).toEqual({ sourceX: 110, sourceY: 40, sourcePosition: 'right', targetX: 300, targetY: 230, targetPosition: 'left' })
        //conn 優先於 defConn; 量測尺寸(IdMap 或一般物件)優先於宣告
        const live = { a: { width: 200, height: 100 } }
        expect(resolveConnEndpoints({ from: 'a', to: 'b', fromPosition: 'left', toPosition: 'bottom' }, node, b, live, {}, { fromPosition: 'right' })).toEqual({ sourceX: 10, sourceY: 70, sourcePosition: 'left', targetX: 340, targetY: 260, targetPosition: 'bottom' })
        //端點節點缺者該端為 (0,0)
        expect(resolveConnEndpoints({ from: 'a', to: 'x' }, node, null, null, {}, {})).toMatchObject({ targetX: 0, targetY: 0 })
    })
})

describe('V7 路徑函式之 route 與 getPathPolyline(§17.4、§17.5)', () => {
    const params = { sourceX: 0, sourceY: 50, sourcePosition: 'right', targetX: 400, targetY: 50, targetPosition: 'left' }
    const route = [P(0, 50), P(24, 50), P(24, -12), P(376, -12), P(376, 50), P(400, 50)]
    test('getStepPath 收 route: 以之為點列; 未收時與預設路徑相同', () => {
        expect(getStepPath({ ...params, route }).path).toBe('M 0,50 L 24,50 L 24,-12 L 376,-12 L 376,50 L 400,50')
        const base = calculateStepPoints(0, 50, 'right', 400, 50, 'left', 24, undefined, undefined)
        expect(getStepPath(params).path).toBe(base.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x},${p.y}`).join(' '))
        //route 少於 2 點不採用
        expect(getStepPath({ ...params, route: [P(0, 50)] }).path).toBe(getStepPath(params).path)
        //未收 route 時之逐字字面值(本輪改動前之 edgePath 所算, 外審補案 F16; §17.8)
        const p2 = { sourceX: 100, sourceY: 20, sourcePosition: 'right', targetX: 400, targetY: 30, targetPosition: 'left', allNodes: [{ id: 'a', position: { x: 0, y: 0 }, width: 100, height: 40 }, { id: 'b', position: { x: 400, y: 10 }, width: 100, height: 40 }] }
        expect(getStepPath(p2)).toEqual({ path: 'M 100,20 L 250,20 L 250,30 L 400,30', labelX: 250, labelY: 25 })
        expect(getSmoothStepPath(p2)).toEqual({ path: 'M 100,20 L 245,20 Q 250,20 250,25 L 250,25 Q 250,30 255,30 L 400,30', labelX: 250, labelY: 25 })
        expect(getStepPath(params).path).toBe('M 0,50 L 24,50 L 376,50 L 400,50')
    })
    test('getSmoothStepPath 收 route: 轉角為圓角(borderRadius 預設 5); 轉折點優先於 route', () => {
        const d = getSmoothStepPath({ ...params, route }).path
        expect(d.startsWith('M 0,50 L 19,50 Q 24,50 24,45')).toBe(true) //第一個轉角: 圓角半徑 5
        expect(d).toContain('Q 376,-12 376,-7') //經避障路徑
        expect(d.endsWith('L 400,50')).toBe(true)
        const wp = getSmoothStepPath({ ...params, route, points: [[200, 300]] }).path
        expect(wp).not.toContain('-12') //有轉折點者不經 route
        expect(getSmoothStepPath({ ...params, borderRadius: 2, route }).path.startsWith('M 0,50 L 22,50 Q 24,50 24,48')).toBe(true)
    })
    test('getPathPolyline: step 為正交點列、straight 為端點與轉折點、bezier 取樣含兩端', () => {
        expect(getPathPolyline('step', { ...params, route })).toEqual(route)
        //smoothstep 為圓角後之幾何(外審補案 F3): 第一個轉角(24,50)不在點列上, 圓角之起訖(19,50)、(24,45)在
        const sm = getPathPolyline('smoothstep', { ...params, route })
        expect(sm).not.toContainEqual(P(24, 50))
        expect(sm).toContainEqual(P(19, 50))
        expect(sm).toContainEqual(P(24, 45))
        expect(sm[0]).toEqual(P(0, 50))
        expect(sm[sm.length - 1]).toEqual(P(400, 50))
        expect(getPathPolyline('straight', { ...params, points: [[200, 100]] })).toEqual([P(0, 50), P(200, 100), P(400, 50)])
        const bz = getPathPolyline('bezier', params, 8)
        expect(bz[0]).toEqual(P(0, 50))
        expect(bz[bz.length - 1]).toEqual(P(400, 50))
        expect(bz.length).toBe(9) //1 段三次曲線 × 8 等分 + 起點
        //bezier 之字串與取樣同一幾何: 箭頭段取直時含直線段
        const s = getBezierPath({ ...params, sourceStraight: 10, targetStraight: 10 }).path
        expect(s.startsWith('M 0,50 L 10,50 C')).toBe(true)
        expect(s.endsWith('L 400,50')).toBe(true)
        const bs = getPathPolyline('bezier', { ...params, sourceStraight: 10, targetStraight: 10 }, 4)
        expect(bs.slice(0, 2)).toEqual([P(0, 50), P(10, 50)])
        expect(bs[bs.length - 1]).toEqual(P(400, 50))
    })
})

describe('V8 外審補案(2026-12-10)', () => {
    //各段之行進方向(單位向量); 相鄰兩段反向即折返
    const dirs = (pts) => pts.slice(1).map((p, i) => ({ x: Math.sign(p.x - pts[i].x), y: Math.sign(p.y - pts[i].y) }))
    const hasReversal = (pts) => dirs(pts).some((d, i, a) => i > 0 && d.x === -a[i - 1].x && d.y === -a[i - 1].y)
    test('§17.5 不折返: 右出而迄點在左方且朝左者, 首段朝右、末段朝右進入迄點, 無相鄰反向之段(F9)', () => {
        const pts = avoidRoute(P(0, 0), 'right', P(-100, 0), 'left', [])
        expect(pts).not.toBe(null)
        expect(pts[0]).toEqual(P(0, 0))
        expect(pts[pts.length - 1]).toEqual(P(-100, 0))
        const ds = dirs(pts)
        expect(ds[0]).toEqual({ x: 1, y: 0 }) //沿起點之法向(右)離開
        expect(ds[ds.length - 1]).toEqual({ x: 1, y: 0 }) //朝向迄點之節點(迄點為左緣: 向右進入)
        expect(pts[1].x).toBeGreaterThanOrEqual(24) //出入段 24
        expect(pts[pts.length - 2].x).toBeLessThanOrEqual(-124)
        expect(hasReversal(pts)).toBe(false)
        expect(isOrthogonal(pts)).toBe(true)
        //同軸反向之上下: 下出而迄點在上方且朝上
        const v = avoidRoute(P(0, 0), 'bottom', P(0, -100), 'top', [])
        expect(dirs(v)[0]).toEqual({ x: 0, y: 1 })
        expect(dirs(v)[dirs(v).length - 1]).toEqual({ x: 0, y: 1 })
        expect(hasReversal(v)).toBe(false)
    })
    test('§17.5 simplifyOrthogonal 保留折返點, 只去共線且同向之中間點(F9)', () => {
        expect(simplifyOrthogonal([P(0, 0), P(24, 0), P(-124, 0), P(-100, 0)])).toEqual([P(0, 0), P(24, 0), P(-124, 0), P(-100, 0)])
        expect(simplifyOrthogonal([P(0, 0), P(0, 10), P(0, -5)])).toEqual([P(0, 0), P(0, 10), P(0, -5)])
        expect(simplifyOrthogonal([P(0, 0), P(0, 10), P(0, 30)])).toEqual([P(0, 0), P(0, 30)])
    })
    test('§17.5 抵達方向之轉折懲罰: 去掉懲罰即改走抵達時不同軸之路徑之格局(F13)', () => {
        //迄點為右緣(朝左進入); 障礙擋住較短之一側(隨機搜尋所得之格局, 去掉懲罰時結果為 6 段且末段前轉折)
        const pts = avoidRoute(P(0, 0), 'right', P(120, 100), 'right', [R(120, 20, 40, 40)])
        expect(pts).toEqual([P(0, 0), P(172, 0), P(172, 100), P(120, 100)])
    })
    test('§17.5 每次轉折 30: 長 288 轉折 4(288 + 120)勝於長 464 轉折 2(464 + 60); 懲罰 300 時反之(C4)', () => {
        //成本 = 全長 + 30 × 轉折數(轉折 = 去除共線點後之中間點, 含抵達時與迄點出入段不同軸之一次)
        const obs = [R(20, 60, 40, 120)]
        const cost = (pts) => ({ len: manhattan(pts), bends: pts.length - 2 })
        const a = avoidRoute(P(0, 0), 'bottom', P(160, 80), 'bottom', obs)
        expect(cost(a)).toEqual({ len: 288, bends: 4 })
        expect(polylineCrossesRect(a, growRect(obs[0], 12))).toBe(false)
        //對照(前提: 兩者之長度差 176 介於 2 × 30 與 2 × 300 之間): 懲罰 300 → 少兩次轉折、長 464
        const b = avoidRoute(P(0, 0), 'bottom', P(160, 80), 'bottom', obs, { bend: 300 })
        expect(cost(b)).toEqual({ len: 464, bends: 2 })
        expect(polylineCrossesRect(b, growRect(obs[0], 12))).toBe(false)
        expect(AVOID_ROUTE.bend).toBe(30)
    })
    test('§17.2 出入段穿過之障礙無從避開: unavoidableObstacle(F1)', () => {
        const ends = { p1: P(0, 0), q1: P(24, 0), q2: P(376, 0), p2: P(400, 0) }
        //出入段 p1→q1 穿過之窄障礙(外擴 12 不含 q1)
        const thin = R(3, -5, 5, 10)
        expect(pointInRect(ends.q1, growRect(thin, 12))).toBe(false) //前提
        expect(AR.unavoidableObstacle(thin, ends, 12)).toBe(true)
        //迄點之出入段 q2→p2 穿過者亦然
        expect(AR.unavoidableObstacle(R(390, -5, 5, 10), ends, 12)).toBe(true)
        //不可通行區含出入段端點者(原規則)
        expect(AR.unavoidableObstacle(R(30, -5, 5, 10), ends, 12)).toBe(true)
        //出入段之外者可避開; 只碰出入段(沿邊)不算穿過
        expect(AR.unavoidableObstacle(R(100, -5, 5, 10), ends, 12)).toBe(false)
        expect(AR.unavoidableObstacle(R(3, 0, 5, 10), ends, 12)).toBe(false)
        //繞線: 該障礙不計, 照直線(原實作亦直線, 差別在場景之改道判定, 見 unit-scene-routing S7)
        expect(avoidRoute(ends.p1, 'right', ends.p2, 'left', [thin])).toEqual([P(0, 0), P(400, 0)])
    })
    test('§17.6 roundedPolyline 與 smoothstep 之路徑字串同一圓角(F3)', () => {
        const pts = [P(0, 0), P(24, 0), P(24, 20), P(100, 20)]
        const rp = EP.roundedPolyline(pts)
        //圓角起訖同 buildRoundedPath(半徑 5): L 19,0 Q 24,0 24,5
        const d = getSmoothStepPath({ sourceX: 0, sourceY: 0, sourcePosition: 'right', targetX: 100, targetY: 20, targetPosition: 'left', route: pts }).path
        expect(d.startsWith('M 0,0 L 19,0 Q 24,0 24,5')).toBe(true)
        expect(rp[0]).toEqual(P(0, 0))
        expect(rp).toContainEqual(P(19, 0))
        expect(rp).toContainEqual(P(24, 5))
        expect(rp[rp.length - 1]).toEqual(P(100, 20))
        //二次曲線之中點 (22.75, 1.25)(t = 0.5)
        expect(rp).toContainEqual(P(22.75, 1.25))
        //半徑 0: 即原點列; 少於 3 點: 原樣
        expect(EP.roundedPolyline(pts, 0)).toEqual(pts)
        expect(EP.roundedPolyline([P(0, 0), P(5, 0)])).toEqual([P(0, 0), P(5, 0)])
        expect(EP.roundedPolyline([])).toEqual([])
    })
})

describe('V9 變異檢查補案(2026-12-10): 存活變異之函式層可觀察差異', () => {
    const cost = (pts) => ({ len: manhattan(pts), bends: pts.length - 2 })
    test('§17.5 座標為 null(非有限數)之起點或迄點 → null(不以 0 代入)', () => {
        //Number(null) 為 0: 以「轉數字後判有限」者會把 null 當 0 而算出路徑
        expect(avoidRoute(P(null, 0), 'bottom', P(100, 50), 'top', [])).toBe(null)
        expect(avoidRoute(P(0, 0), 'right', P(null, 50), 'top', [])).toBe(null)
    })
    test('§17.5 起訖點於搜尋範圍外 → null 且不計入格數上限之次數(capped)', () => {
        //上限極小(1): 若先判格數再判範圍, 會計入 capped
        const c0 = avoidRouteStats.capped
        expect(avoidRoute(P(0, 0), 'right', P(100, 0), 'left', [], { region: R(50, -50, 200, 100), maxCells: 1 })).toBe(null)
        expect(avoidRouteStats.capped).toBe(c0)
    })
    test('§17.5 出入段端點在搜尋範圍外者, 即使距範圍邊界不足 0.5 → null(不落在格線上)', () => {
        //範圍上緣 y = 0.3; 迄點之出入段端點 (76,0) 在範圍外 0.3: 範圍之預判有 0.5 之容差而放行, 須由格點之判定回 null
        expect(avoidRoute(P(0, 10), 'right', P(100, 0), 'left', [], { region: R(-50, 0.3, 200, 100) })).toBe(null)
    })
    test('§17.2/§17.5 障礙覆蓋搜尋範圍之角落或上緣者仍為障礙(不可通行區自範圍之第 0 條格線起)', () => {
        //a 之不可通行區 (68,-32)~(202,112) 覆蓋範圍 (160,70)~(320,270) 之左上角
        const a = R(80, -20, 110, 120)
        const pa = avoidRoute(P(200, 230), 'top', P(280, 110), 'left', [a], { region: R(160, 70, 160, 200) })
        expect(pa).not.toBe(null)
        expect(polylineCrossesRect(pa, growRect(a, 12))).toBe(false)
        //b 之不可通行區覆蓋範圍 (70,10)~(450,260) 之上緣
        const b = R(120, 10, 160, 80)
        const pb = avoidRoute(P(140, 190), 'left', P(380, 80), 'left', [b], { region: R(70, 10, 380, 250) })
        expect(pb).not.toBe(null)
        expect(polylineCrossesRect(pb, growRect(b, 12))).toBe(false)
    })
    test('§17.5 外擴障礙之右下角格點可通行(邊上不算內部, §17.2): 繞右下者之最小代價為長 186、轉折 4', () => {
        const o = R(200, -30, 130, 80)
        const pts = avoidRoute(P(360, 120), 'left', P(350, 20), 'right', [o])
        expect(cost(pts)).toEqual({ len: 186, bends: 4 })
        expect(polylineCrossesRect(pts, growRect(o, 12))).toBe(false)
    })
    test('§17.5 最小代價(三障礙之格局): 長 322、轉折 4, 且不進入任一不可通行區', () => {
        //搜尋之次序有誤(未取最小者)時, 先抵達之路徑代價較大
        const obs = [R(-20, -40, 100, 40), R(110, 270, 50, 100), R(190, -10, 100, 60)]
        const pts = avoidRoute(P(60, 250), 'bottom', P(310, 290), 'top', obs)
        expect(cost(pts)).toEqual({ len: 322, bends: 4 })
        for (const o of obs) expect(polylineCrossesRect(pts, growRect(o, 12))).toBe(false)
    })
    test('§17.5 兩端之出入段端點重合於搜尋範圍之角落: 照兩端直連', () => {
        //q1 = q2 = (0,0) = 範圍左上角(格網索引 0)
        expect(avoidRoute(P(-24, 0), 'right', P(24, 0), 'left', [], { region: R(0, 0, 100, 100) })).toEqual([P(-24, 0), P(24, 0)])
    })
    test('§17.5 simplifyOrthogonal: 小數座標之折返點保留(方向以正負判定, 不以取整)', () => {
        expect(simplifyOrthogonal([P(0, 0), P(0, 0.5), P(0, 0.25)])).toEqual([P(0, 0), P(0, 0.5), P(0, 0.25)])
        expect(simplifyOrthogonal([P(0, 0), P(0.5, 0), P(0.25, 0)])).toEqual([P(0, 0), P(0.5, 0), P(0.25, 0)])
    })
    test('§17.6 roundedPolyline: 長 1 之段以半段長為半徑、零長段不產生非有限數、單點原樣', () => {
        //段長 1 < 2 × 5: 半徑取 min(5, 段長 / 2) = 0.5, 與 smoothstep 之路徑字串同一圓角
        const pts = [P(0, 0), P(24, 0), P(24, 1), P(100, 1)]
        const d = getSmoothStepPath({ sourceX: 0, sourceY: 0, sourcePosition: 'right', targetX: 100, targetY: 1, targetPosition: 'left', route: pts }).path
        expect(d).toContain('L 23.5,0 Q 24,0 24,0.5')
        const rp = EP.roundedPolyline(pts)
        for (const q of [P(23.5, 0), P(24, 0.5), P(24.5, 1)]) expect(rp).toContainEqual(q)
        //重複點(零長段): 轉角不圓, 照原點, 全部為有限數
        const rd = EP.roundedPolyline([P(0, 0), P(24, 0), P(24, 0), P(24, 20), P(100, 20)])
        expect(rd.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true)
        expect(rd[1]).toEqual(P(24, 0))
        //單點: 原樣(不論是否有限)
        expect(EP.roundedPolyline([P(NaN, 0)]).length).toBe(1)
        expect(EP.roundedPolyline([P(3, 4)])).toEqual([P(3, 4)])
    })
})
