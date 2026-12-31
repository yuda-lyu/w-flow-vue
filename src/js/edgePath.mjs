/**
 * Edge path generators for different edge types.
 */

import isenum from 'wsemi/src/isenum.mjs'
import { calculateStepPoints, endAtTarget } from './stepRouting.mjs'
import { sideNormal } from './anchorPolicy.mjs'
import { connOffsetOf, curvatureOf, limitCoord } from './dataFields.mjs'

//路徑所用之點: 座標夾在可計算之範圍(dataFields.COORD_LIMIT), 使路徑字串不含 Infinity 與 NaN; 一般座標原樣.
//只用於計算: 不在 parseWaypoints 內夾, 宿主之轉折點不因繪製而改變
const limitPoint = (p) => ({ x: limitCoord(p.x), y: limitCoord(p.y) })
const pathWaypoints = (points) => {
    const wps = parseWaypoints(points)
    return wps ? wps.map(limitPoint) : null
}

/**
 * 轉折點嚴格解析(runtime domain parser, 全專案唯一實作): [[x,y],...] 或 [{x,y},...] → [{x,y},...];
 * 每個座標以 wsemi isenum 檢測(有限數或十進位數字字串, 轉為 Number; null / '' / true / [] / '0x10' 皆無效),
 * 任一點之任一座標無效即整批無效回 null(呼叫端回退自動路由)。
 * 表單之草稿容錯解析另在 ConnSettingsForm.draftWaypoints(語義不同, 不共用)。
 */
export function parseWaypoints(points) {
    if (!Array.isArray(points) || points.length === 0) return null
    const pts = []
    for (const p of points) {
        let x = null
        let y = null
        if (Array.isArray(p) && p.length >= 2) {
            x = p[0]; y = p[1]
        }
        else if (p && typeof p === 'object') {
            x = p.x; y = p.y
        }
        if (!isenum(x) || !isenum(y)) return null
        pts.push({ x: Number(x), y: Number(y) })
    }
    return pts
}

/**
 * Build an orthogonal point list passing through forced waypoints.
 * - Leaves the source along its anchor axis (perpendicular to the node edge).
 * - Turns AT each waypoint (leaves it along the other axis than it arrived on).
 * - Arrives at the target along its anchor axis.
 * Inserts at most one corner between consecutive points; skips zero-length segments.
 */
function orthogonalizeThroughPoints(
    sourceX, sourceY, sourcePosition,
    targetX, targetY, targetPosition,
    waypoints, offset
) {
    const stub = limitCoord(connOffsetOf(offset))
    const pts = [{ x: sourceX, y: sourceY }]
    const push = (p) => {
        const last = pts[pts.length - 1]
        if (Math.abs(p.x - last.x) > 0.5 || Math.abs(p.y - last.y) > 0.5) pts.push({ x: p.x, y: p.y })
    }
    //兩端先沿外向法線走一段 stub(方向契約: 邊於連接點沿該邊法線射出/射入, 轉折點位置不得反向), 再於 stub 端點轉向
    const sn = sideNormal(sourcePosition)
    const tn = sideNormal(targetPosition)
    push({ x: sourceX + sn.x * stub, y: sourceY + sn.y * stub })
    const targetStub = { x: targetX + tn.x * stub, y: targetY + tn.y * stub }
    // Axis of the first sub-segment when leaving the stub point: perpendicular to the stub
    let leaveHoriz = !(sourcePosition === 'left' || sourcePosition === 'right')

    for (let i = 0; i < waypoints.length; i++) {
        const w = waypoints[i]
        const prev = pts[pts.length - 1]
        const dx = Math.abs(w.x - prev.x)
        const dy = Math.abs(w.y - prev.y)
        let arriveHoriz
        if (dx > 0.5 && dy > 0.5) {
            push(leaveHoriz ? { x: w.x, y: prev.y } : { x: prev.x, y: w.y })
            arriveHoriz = !leaveHoriz
        }
        else {
            arriveHoriz = dx > 0.5
        }
        push(w)
        leaveHoriz = !arriveHoriz //bend point: turn at the waypoint
    }

    // Final hop: reach the target stub point (perpendicular to the target normal), then enter along the normal
    const prev = pts[pts.length - 1]
    const targetHoriz = targetPosition === 'left' || targetPosition === 'right'
    if (Math.abs(targetStub.x - prev.x) > 0.5 && Math.abs(targetStub.y - prev.y) > 0.5) {
        push(targetHoriz ? { x: targetStub.x, y: prev.y } : { x: prev.x, y: targetStub.y })
    }
    push(targetStub)
    push({ x: targetX, y: targetY })
    return stub === 0 ? endAtTarget(pts, targetX, targetY) : pts
}

/**
 * Build a rounded (smoothstep-style) svg path from an orthogonal point list.
 * @returns {{ path: string, labelX: number, labelY: number }}
 */
function buildRoundedPath(points, borderRadius) {
    if (points.length <= 2) {
        const path = `M ${points[0].x},${points[0].y} L ${points[1].x},${points[1].y}`
        const labelX = (points[0].x + points[1].x) / 2
        const labelY = (points[0].y + points[1].y) / 2
        return { path, labelX, labelY }
    }

    let path = `M ${points[0].x},${points[0].y}`

    for (let i = 1; i < points.length - 1; i++) {
        const prev = points[i - 1]
        const curr = points[i]
        const next = points[i + 1]

        const dx1 = curr.x - prev.x
        const dy1 = curr.y - prev.y
        const dx2 = next.x - curr.x
        const dy2 = next.y - curr.y

        const len1 = Math.sqrt(dx1 * dx1 + dy1 * dy1)
        const len2 = Math.sqrt(dx2 * dx2 + dy2 * dy2)

        if (len1 === 0 || len2 === 0) {
            // Zero-length segment — skip rounding, just draw straight line
            path += ` L ${curr.x},${curr.y}`
            continue
        }

        const r = Math.min(borderRadius, len1 / 2, len2 / 2)

        const beforeX = curr.x - (dx1 / len1) * r
        const beforeY = curr.y - (dy1 / len1) * r
        const afterX = curr.x + (dx2 / len2) * r
        const afterY = curr.y + (dy2 / len2) * r

        path += ` L ${beforeX},${beforeY} Q ${curr.x},${curr.y} ${afterX},${afterY}`
    }

    path += ` L ${points[points.length - 1].x},${points[points.length - 1].y}`

    const label = labelAtHalfLength(points)
    return { path, labelX: label.x, labelY: label.y }
}

/** smoothstep 轉角之預設圓角半徑(getSmoothStepPath 未給 borderRadius 時; EdgeWrapper 不給) */
export const SMOOTHSTEP_RADIUS = 5

/**
 * smoothstep 實繪之幾何(圓角後)之折線: 與 buildRoundedPath 同一圓角(直線段 + 以轉角為控制點之二次曲線),
 * 每個圓角取 samples 等分之點. 供上移判定(契約 §17.6), 不影響路徑字串.
 * @param {Array<{x:number,y:number}>} points 正交點列
 * @param {number} [borderRadius=SMOOTHSTEP_RADIUS]
 * @param {number} [samples=4]
 * @returns {Array<{x:number,y:number}>}
 */
export function roundedPolyline(points, borderRadius = SMOOTHSTEP_RADIUS, samples = 4) {
    const out = []
    const add = (x, y) => {
        const last = out[out.length - 1]
        if (!last || last.x !== x || last.y !== y) out.push({ x, y })
    }
    if (!Array.isArray(points) || points.length === 0) return out
    add(points[0].x, points[0].y)
    for (let i = 1; i < points.length - 1; i++) {
        const prev = points[i - 1]
        const curr = points[i]
        const next = points[i + 1]
        const dx1 = curr.x - prev.x
        const dy1 = curr.y - prev.y
        const dx2 = next.x - curr.x
        const dy2 = next.y - curr.y
        const len1 = Math.sqrt(dx1 * dx1 + dy1 * dy1)
        const len2 = Math.sqrt(dx2 * dx2 + dy2 * dy2)
        if (len1 === 0 || len2 === 0) {
            add(curr.x, curr.y)
            continue
        }
        const r = Math.min(borderRadius, len1 / 2, len2 / 2)
        const bx = curr.x - (dx1 / len1) * r
        const by = curr.y - (dy1 / len1) * r
        const ax = curr.x + (dx2 / len2) * r
        const ay = curr.y + (dy2 / len2) * r
        add(bx, by)
        for (let k = 1; k <= samples; k++) {
            const t = k / samples
            const u = 1 - t
            add(u * u * bx + 2 * u * t * curr.x + t * t * ax, u * u * by + 2 * u * t * curr.y + t * t * ay)
        }
    }
    if (points.length > 1) add(points[points.length - 1].x, points[points.length - 1].y)
    return out
}

/**
 * Calculate the control point offset for bezier curves based on handle position.
 */
function getControlOffset(distance, position) {
    switch (position) {
    case 'top': return { x: 0, y: -distance }
    case 'bottom': return { x: 0, y: distance }
    case 'left': return { x: -distance, y: 0 }
    case 'right': return { x: distance, y: 0 }
    default: return { x: 0, y: 0 }
    }
}

/**
 * 箭頭段取直之位移: 該端沿外向法線退出 len(px); len 須為 > 0 之有效數字(wsemi isenum: 有限數或十進位數字字串, 轉為 Number);
 * 0、負值、非數值(true / '' / [] / '0x10')或方位無法向量者回 null(不取直)
 */
function straightOffset(len, position) {
    if (!isenum(len, { gt: 0 })) return null
    const o = getControlOffset(limitCoord(Number(len)), position)
    return (o.x === 0 && o.y === 0) ? null : o
}

/**
 * Get bezier curve path.
 * sourceStraight / targetStraight(px, 預設 0): 該端之箭頭段取直長度。曲線只畫到距端點該長度處(沿該端外向法線),
 * 其後以直線接到端點, 使線由箭頭底邊中點、沿箭頭中軸進入三角形; 未給或 0 即曲線直達端點。
 * 控制點距離 max(兩曲線端點距離 × curvature, 25) 與標籤皆以取直後之曲線端點計算。
 * @returns {{ path: string, labelX: number, labelY: number }}
 */
export function getBezierPath(params) {
    const g = bezierGeometry(params)
    let path = `M ${g.start.x},${g.start.y}`
    for (const s of g.segs) {
        path += s.c ? ` C ${s.c[0]},${s.c[1]} ${s.c[2]},${s.c[3]} ${s.x},${s.y}` : ` L ${s.x},${s.y}`
    }
    return { path, labelX: g.labelX, labelY: g.labelY }
}

/** bezier 之預設彎度(conn.curvature 未給或無效時) */
export const BEZIER_CURVATURE = 0.25

/**
 * bezier 之幾何(getBezierPath 與 getPathPolyline 共用, 路徑字串與既有逐字相同):
 * start 為起點, segs 依序為直線段 { x, y } 或三次曲線段 { c: [c1x, c1y, c2x, c2y], x, y }.
 * curvature 於此解讀(dataFields.curvatureOf; 無效即預設), 呼叫端原樣傳入 conn.curvature.
 */
function bezierGeometry({
    sourceX, sourceY, sourcePosition = 'bottom',
    targetX, targetY, targetPosition = 'top',
    curvature,
    points,
    sourceStraight = 0,
    targetStraight = 0,
}) {
    sourceX = limitCoord(sourceX)
    sourceY = limitCoord(sourceY)
    targetX = limitCoord(targetX)
    targetY = limitCoord(targetY)
    //箭頭段取直: 曲線端點(cs / ct)內縮至箭頭底邊, head / tail 為兩端之直線段(不取直時 cs / ct 即原端點, 兩段為空)
    const so = straightOffset(sourceStraight, sourcePosition)
    const to = straightOffset(targetStraight, targetPosition)
    const cs = { x: sourceX + (so ? so.x : 0), y: sourceY + (so ? so.y : 0) }
    const ct = { x: targetX + (to ? to.x : 0), y: targetY + (to ? to.y : 0) }
    const segs = []
    if (so) segs.push({ x: cs.x, y: cs.y })
    const finish = (labelX, labelY) => {
        if (to) segs.push({ x: targetX, y: targetY })
        return { start: { x: sourceX, y: sourceY }, segs, labelX, labelY }
    }

    // Forced waypoints: smooth curve passing exactly through each point (Catmull-Rom → cubic)
    const wps = pathWaypoints(points)
    if (wps) {
        const pts = [cs, ...wps, ct]
        //兩端切線沿外向法線(方向契約), 中間點沿 Catmull-Rom
        const sn = sideNormal(sourcePosition)
        const tn = sideNormal(targetPosition)
        const segLen = (a, b) => Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2)
        for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[i - 1] || pts[i]
            const p1 = pts[i]
            const p2 = pts[i + 1]
            const p3 = pts[i + 2] || p2
            let c1x = p1.x + (p2.x - p0.x) / 6
            let c1y = p1.y + (p2.y - p0.y) / 6
            let c2x = p2.x - (p3.x - p1.x) / 6
            let c2y = p2.y - (p3.y - p1.y) / 6
            if (i === 0) {
                const k = Math.max(segLen(p1, p2) / 3, 25)
                c1x = p1.x + sn.x * k
                c1y = p1.y + sn.y * k
            }
            if (i === pts.length - 2) {
                const k = Math.max(segLen(p1, p2) / 3, 25)
                c2x = p2.x + tn.x * k
                c2y = p2.y + tn.y * k
            }
            segs.push({ c: [c1x, c1y, c2x, c2y], x: p2.x, y: p2.y })
        }
        const label = labelAtHalfLength(pts)
        return finish(label.x, label.y)
    }

    const dist = Math.sqrt(Math.pow(ct.x - cs.x, 2) + Math.pow(ct.y - cs.y, 2))
    const offset = Math.max(limitCoord(dist * curvatureOf(curvature, BEZIER_CURVATURE)), 25)

    const s = getControlOffset(offset, sourcePosition)
    const t = getControlOffset(offset, targetPosition)

    const controlX1 = cs.x + s.x
    const controlY1 = cs.y + s.y
    const controlX2 = ct.x + t.x
    const controlY2 = ct.y + t.y

    segs.push({ c: [controlX1, controlY1, controlX2, controlY2], x: ct.x, y: ct.y })

    const labelX = (cs.x + controlX1 + controlX2 + ct.x) / 4
    const labelY = (cs.y + controlY1 + controlY2 + ct.y) / 4

    return finish(labelX, labelY)
}

/**
 * Get straight line path.
 * @returns {{ path: string, labelX: number, labelY: number }}
 */
export function getStraightPath({ sourceX, sourceY, targetX, targetY, points }) {
    const pts = straightPoints({ sourceX, sourceY, targetX, targetY, points })
    // Forced waypoints: polyline through each point
    if (pts.length > 2) {
        const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x},${p.y}`).join(' ')
        const label = labelAtHalfLength(pts)
        return { path, labelX: label.x, labelY: label.y }
    }

    const [s, t] = pts
    const path = `M ${s.x},${s.y} L ${t.x},${t.y}`
    const labelX = (s.x + t.x) / 2
    const labelY = (s.y + t.y) / 2
    return { path, labelX, labelY }
}

//straight 之點列: 兩端與轉折點(getStraightPath 與 getPathPolyline 共用)
function straightPoints({ sourceX, sourceY, targetX, targetY, points }) {
    return [limitPoint({ x: sourceX, y: sourceY }), ...(pathWaypoints(points) || []), limitPoint({ x: targetX, y: targetY })]
}

/**
 * Get step (right-angle) path.
 * @returns {{ path: string, labelX: number, labelY: number }}
 */
export function getStepPath(params) {
    const pts = orthogonalPoints(params)
    const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x},${p.y}`).join(' ')
    const label = labelAtHalfLength(pts)
    return { path, labelX: label.x, labelY: label.y }
}

/**
 * step / smoothstep 之正交點列(兩者共用): 有轉折點 → 經轉折點正交化; 否則 route(避障路徑, 含兩端; 契約 §17.4,
 * 由呼叫端確認其兩端與本端點相同才給)→ 否則預設路徑(calculateStepPoints). route 未給時與既有逐字相同.
 * 恆至少兩點: 兩端皆逾座標上限而夾成同一點, 且出線段於此大小不可分辨者, 折點只剩一點, 補上迄點.
 */
function orthogonalPoints(params) {
    const pts = orthogonalRoute(params)
    return pts.length < 2 ? [pts[0], { ...pts[0] }] : pts
}
function orthogonalRoute({
    sourceX, sourceY, sourcePosition = 'bottom',
    targetX, targetY, targetPosition = 'top',
    offset,
    allNodes, nodeInternals,
    points,
    route,
}) {
    // Forced waypoints bypass automatic routing (anchors still honored at both ends)
    const wps = pathWaypoints(points)
    if (wps) return orthogonalizeThroughPoints(limitCoord(sourceX), limitCoord(sourceY), sourcePosition, limitCoord(targetX), limitCoord(targetY), targetPosition, wps, offset)
    if (Array.isArray(route) && route.length >= 2) return route.map(limitPoint)
    return calculateStepPoints(
        sourceX, sourceY, sourcePosition,
        targetX, targetY, targetPosition,
        offset, allNodes, nodeInternals
    )
}

/**
 * 連線之幾何折線(契約 §17.6 之上移判定用): step 為其正交點列, smoothstep 為圓角後之幾何(roundedPolyline),
 * straight 為端點與轉折點, bezier 以每段三次曲線取 samples 等分之點(含箭頭段之直線). 參數同路徑函式.
 * @param {string} type 有效邊型
 * @param {Object} params
 * @param {number} [samples=16]
 * @returns {Array<{x:number,y:number}>}
 */
export function getPathPolyline(type, params, samples = 16) {
    if (type === 'step') return orthogonalPoints(params)
    if (type === 'smoothstep') return roundedPolyline(orthogonalPoints(params), params.borderRadius === undefined ? SMOOTHSTEP_RADIUS : params.borderRadius)
    if (type === 'straight') return straightPoints(params)
    const g = bezierGeometry(params)
    const out = [{ x: g.start.x, y: g.start.y }]
    let cur = g.start
    for (const s of g.segs) {
        if (!s.c) {
            out.push({ x: s.x, y: s.y })
        }
        else {
            const [c1x, c1y, c2x, c2y] = s.c
            for (let k = 1; k <= samples; k++) {
                const t = k / samples
                const u = 1 - t
                out.push({
                    x: u * u * u * cur.x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * s.x,
                    y: u * u * u * cur.y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * s.y,
                })
            }
        }
        cur = { x: s.x, y: s.y }
    }
    return out
}

/**
 * Get smooth step (rounded right-angle) path.
 * @returns {{ path: string, labelX: number, labelY: number }}
 */
export function getSmoothStepPath(params) {
    const borderRadius = params.borderRadius === undefined ? SMOOTHSTEP_RADIUS : params.borderRadius
    return buildRoundedPath(orthogonalPoints(params), borderRadius)
}

/**
 * Find the point at exactly half the total Manhattan path length.
 */
function labelAtHalfLength(pts) {
    if (pts.length < 2) return { x: pts[0].x, y: pts[0].y }
    let totalLen = 0
    for (let i = 0; i < pts.length - 1; i++) {
        totalLen += Math.abs(pts[i + 1].x - pts[i].x) + Math.abs(pts[i + 1].y - pts[i].y)
    }
    let half = totalLen / 2
    let acc = 0
    for (let i = 0; i < pts.length - 1; i++) {
        let segLen = Math.abs(pts[i + 1].x - pts[i].x) + Math.abs(pts[i + 1].y - pts[i].y)
        if (acc + segLen >= half) {
            let ratio = segLen > 0 ? (half - acc) / segLen : 0
            return {
                x: pts[i].x + (pts[i + 1].x - pts[i].x) * ratio,
                y: pts[i].y + (pts[i + 1].y - pts[i].y) * ratio,
            }
        }
        acc += segLen
    }
    return { x: pts[pts.length - 1].x, y: pts[pts.length - 1].y }
}

const PATH_FUNCTIONS = {
    bezier: getBezierPath,
    straight: getStraightPath,
    step: getStepPath,
    smoothstep: getSmoothStepPath,
}

/**
 * 支援之邊型值域(設定表單之 Type 下拉即由此衍生, 不另抄一份; 新增路徑函式時選項自動跟上)。
 * 每個值之顯示文字為一個 opt 鍵 connsSettingsTypeTextFor{值}(由 settingsTexts 依本值域產生, 預設由值轉寫), 新值不必另行登記。
 */
export const EDGE_TYPES = Object.keys(PATH_FUNCTIONS)

/** 邊型之正規化(單一來源): 恰為 EDGE_TYPES 之字串者原樣, 其餘(未知名稱、陣列、物件等; 不轉為字串再比對)為 bezier */
export function edgeTypeOf(type) {
    return EDGE_TYPES.indexOf(type) >= 0 ? type : 'bezier'
}

/** 邊型 → 路徑函式(以 edgeTypeOf 正規化); EdgeWrapper 與 ConnectionLine 共用同一對照表 */
export function getPathFunction(type) {
    return PATH_FUNCTIONS[edgeTypeOf(type)]
}
