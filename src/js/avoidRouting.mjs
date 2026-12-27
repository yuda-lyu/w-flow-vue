/**
 * 避障繞線(契約 §17.5)—— 純函式, 不依賴 Vue; 只在有階層之場景由 sceneRouting 呼叫(預設路徑不呼叫, §17.8).
 *
 * 兩端各沿法向走出 stub 為起訖點; 格網之線 = 起訖點與搜尋範圍內各障礙之不可通行區(外擴 clearance)之邊界座標;
 * 於格網上以 Dijkstra 求「曼哈頓長度 + 每次轉折 bend」最小之路徑(狀態含行進之四向, 不折返).
 * 不可通行之格點與格邊以二維差分陣列標記: 每次呼叫 O(R + C log C)(R 障礙數, C ≤ 4 × maxCells 狀態數), 與場景大小無關.
 * 格數超過 maxCells、起訖點受阻或無路可通者回 null(呼叫端照預設路徑).
 * 矩形一律為 { x, y, w, h }(rect.mjs).
 */
import { sideNormal } from './anchorPolicy.mjs'
import { bboxOf, growRect, rectsIntersect, pointInRect, segmentCrossesRect } from './rect.mjs'
import { connOffsetOf } from './dataFields.mjs'

/** 預設參數: 格數上限、轉折懲罰、搜尋範圍之外擴(契約 §17.5) */
export const AVOID_ROUTE = Object.freeze({ maxCells: 40000, bend: 30, regionPad: 160 })

/** 呼叫計數(結構守門用: 預設路徑不得呼叫, §17.8); capped 為因格數上限而退回者 */
export const avoidRouteStats = { calls: 0, capped: 0 }

//行進之四向: 0 右(+x)、1 左(−x)、2 下(+y)、3 上(−y); 反向 = d ^ 1, 軸 = d >> 1(0 水平、1 垂直)
const DIR_DX = [1, -1, 0, 0]
const DIR_DY = [0, 0, 1, -1]
const dirOfNormal = (n) => (n.x > 0 ? 0 : n.x < 0 ? 1 : n.y > 0 ? 2 : 3)

/**
 * 去除重複點與共線且同向之中間點(正交折線); 折返點(前後兩段反向)保留.
 * @param {Array<{x:number,y:number}>} pts
 * @returns {Array<{x:number,y:number}>}
 */
export function simplifyOrthogonal(pts) {
    const out = []
    for (const p of pts) {
        const last = out[out.length - 1]
        if (last && last.x === p.x && last.y === p.y) continue
        if (out.length >= 2) {
            const a = out[out.length - 2]
            const sameV = a.x === last.x && last.x === p.x && (last.y - a.y) * (p.y - last.y) > 0
            const sameH = a.y === last.y && last.y === p.y && (last.x - a.x) * (p.x - last.x) > 0
            if (sameV || sameH) out.pop()
        }
        out.push({ x: p.x, y: p.y })
    }
    return out
}

/**
 * 無從避開之障礙(契約 §17.2): 不可通行區(四周外擴 clear)含任一端之出入段端點(q1、q2),
 * 或矩形之內部被任一端之出入段(p1→q1、q2→p2; 固定, 不經搜尋)穿過. 繞線(avoidRoute)與場景之改道判定(sceneRouting)共用.
 * @param {{x:number,y:number,w:number,h:number}} r 障礙矩形
 * @param {{p1:Object,q1:Object,q2:Object,p2:Object}} ends 兩端之連接點與出入段端點
 * @param {number} clear 外擴
 * @returns {boolean}
 */
export function unavoidableObstacle(r, ends, clear) {
    const g = growRect(r, clear)
    if (pointInRect(ends.q1, g) || pointInRect(ends.q2, g)) return true
    return segmentCrossesRect(ends.p1, ends.q1, r) || segmentCrossesRect(ends.q2, ends.p2, r)
}

//已排序之相異值; 只留 [lo, hi] 內者
function sortedUnique(vals, lo, hi) {
    const a = vals.filter(v => v >= lo && v <= hi).sort((m, n) => m - n)
    const r = []
    for (const v of a) {
        if (!r.length || r[r.length - 1] !== v) r.push(v)
    }
    return r
}

//第一個 ≥ v 之索引(a 已排序)
function lowerBound(a, v) {
    let lo = 0
    let hi = a.length
    while (lo < hi) {
        const m = (lo + hi) >> 1
        if (a[m] < v) lo = m + 1
        else hi = m
    }
    return lo
}

//第一個 > v 之索引
function upperBound(a, v) {
    let lo = 0
    let hi = a.length
    while (lo < hi) {
        const m = (lo + hi) >> 1
        if (a[m] <= v) lo = m + 1
        else hi = m
    }
    return lo
}

/**
 * 避障路徑.
 * @param {{x:number,y:number}} p1 起點(連接點)
 * @param {string} s1 起點方位 'top'|'right'|'bottom'|'left'
 * @param {{x:number,y:number}} p2 迄點
 * @param {string} s2 迄點方位
 * @param {Array<{x:number,y:number,w:number,h:number}>} obstacles 障礙矩形(含兩端節點)
 * @param {Object} [opt]
 * @param {number} [opt.stub=24] 兩端沿法向之出入段長(同預設路徑之 defOffset; 可為 0, 起訖點即連接點, 障礙不外擴)
 * @param {number} [opt.clearance] 障礙之外擴(預設 stub / 2)
 * @param {number} [opt.bend] 每次轉折之懲罰(預設 AVOID_ROUTE.bend)
 * @param {number} [opt.maxCells] 格數上限(預設 AVOID_ROUTE.maxCells)
 * @param {{x:number,y:number,w:number,h:number}} [opt.region] 搜尋範圍(預設兩端與全部障礙之外接矩形外擴 regionPad)
 * @returns {Array<{x:number,y:number}>|null} 點列(含兩端); 無解或超過上限回 null
 */
export function avoidRoute(p1, s1, p2, s2, obstacles, opt = {}) {
    avoidRouteStats.calls++
    const stub = connOffsetOf(opt.stub)
    const clear = opt.clearance >= 0 ? opt.clearance : stub / 2
    const bend = opt.bend >= 0 ? opt.bend : AVOID_ROUTE.bend
    const maxCells = opt.maxCells > 0 ? opt.maxCells : AVOID_ROUTE.maxCells
    const fin = (v) => typeof v === 'number' && isFinite(v)
    if (!p1 || !p2 || !fin(p1.x) || !fin(p1.y) || !fin(p2.x) || !fin(p2.y)) return null
    const n1 = sideNormal(s1)
    const n2 = sideNormal(s2)
    const q1 = { x: p1.x + n1.x * stub, y: p1.y + n1.y * stub }
    const q2 = { x: p2.x + n2.x * stub, y: p2.y + n2.y * stub }
    const list = (Array.isArray(obstacles) ? obstacles : []).filter(r => r && fin(r.x) && fin(r.y) && fin(r.w) && fin(r.h) && r.w > 0 && r.h > 0)
    const pt = (p) => ({ x: p.x, y: p.y, w: 0, h: 0 })
    const region = opt.region || growRect(bboxOf([pt(p1), pt(p2), pt(q1), pt(q2), ...list]), AVOID_ROUTE.regionPad)
    if (!pointInRect(q1, growRect(region, 0.5)) || !pointInRect(q2, growRect(region, 0.5))) return null
    //不可通行區: 外擴後與範圍相交者; 無從避開者(含起訖點、被出入段穿過)不計(§17.2)
    const ends = { p1, q1, q2, p2 }
    const R = []
    for (const o of list) {
        const g = growRect(o, clear)
        if (!rectsIntersect(g, region)) continue
        if (unavoidableObstacle(o, ends, clear)) continue
        R.push(g)
    }
    const x0 = region.x
    const x1 = region.x + region.w
    const y0 = region.y
    const y1 = region.y + region.h
    const xv = [q1.x, q2.x, x0, x1]
    const yv = [q1.y, q2.y, y0, y1]
    for (const r of R) {
        xv.push(r.x, r.x + r.w)
        yv.push(r.y, r.y + r.h)
    }
    const xs = sortedUnique(xv, x0, x1)
    const ys = sortedUnique(yv, y0, y1)
    const nx = xs.length
    const ny = ys.length
    if (nx * ny > maxCells) {
        avoidRouteStats.capped++
        return null
    }
    //二維差分: 格點(嚴格在內)、水平邊(i→i+1 於 y=j)、垂直邊(j→j+1 於 x=i)之封鎖計數
    const W = nx + 1
    const dNode = new Int32Array(W * (ny + 1))
    const dH = new Int32Array(W * (ny + 1))
    const dV = new Int32Array(W * (ny + 1))
    const add = (d, i1, i2, j1, j2) => {
        if (i1 > i2 || j1 > j2) return
        d[j1 * W + i1] += 1
        d[j1 * W + i2 + 1] -= 1
        d[(j2 + 1) * W + i1] -= 1
        d[(j2 + 1) * W + i2 + 1] += 1
    }
    for (const r of R) {
        const rx1 = Math.max(r.x, x0)
        const rx2 = Math.min(r.x + r.w, x1)
        const ry1 = Math.max(r.y, y0)
        const ry2 = Math.min(r.y + r.h, y1)
        //邊界線之索引(閉區間)與嚴格內部之索引
        const ixa = lowerBound(xs, rx1)
        const ixb = upperBound(xs, rx2) - 1
        const ixs1 = upperBound(xs, r.x)
        const ixs2 = lowerBound(xs, r.x + r.w) - 1
        const jya = lowerBound(ys, ry1)
        const jyb = upperBound(ys, ry2) - 1
        const jys1 = upperBound(ys, r.y)
        const jys2 = lowerBound(ys, r.y + r.h) - 1
        add(dNode, ixs1, ixs2, jys1, jys2)
        //水平邊: y 嚴格在內, 兩端 x 皆在 [r.x, r.x+r.w] 內(相鄰格線之間之開線段即在內部)
        add(dH, ixa, ixb - 1, jys1, jys2)
        //垂直邊: x 嚴格在內, 兩端 y 皆在 [r.y, r.y+r.h] 內
        add(dV, ixs1, ixs2, jya, jyb - 1)
    }
    const prefix = (d) => {
        for (let j = 0; j <= ny; j++) {
            for (let i = 0; i <= nx; i++) {
                const k = j * W + i
                if (i > 0) d[k] += d[k - 1]
                if (j > 0) d[k] += d[k - W]
                if (i > 0 && j > 0) d[k] -= d[k - W - 1]
            }
        }
    }
    prefix(dNode)
    prefix(dH)
    prefix(dV)
    const si = lowerBound(xs, q1.x)
    const sj = lowerBound(ys, q1.y)
    const ti = lowerBound(xs, q2.x)
    const tj = lowerBound(ys, q2.y)
    if (xs[si] !== q1.x || ys[sj] !== q1.y || xs[ti] !== q2.x || ys[tj] !== q2.y) return null
    //起訖點不在不可通行區: 含起訖點之障礙已不計(unavoidableObstacle, §17.2)

    //Dijkstra: 狀態 = (格點, 行進之四向); 不折返
    const S = nx * ny * 4
    const dist = new Float64Array(S).fill(Infinity)
    const prev = new Int32Array(S).fill(-1)
    const hk = []
    const hv = []
    const push = (key, val) => {
        hk.push(key)
        hv.push(val)
        let i = hk.length - 1
        while (i > 0) {
            const p = (i - 1) >> 1
            if (hk[p] <= hk[i]) break
            const tk = hk[p]; hk[p] = hk[i]; hk[i] = tk
            const tv = hv[p]; hv[p] = hv[i]; hv[i] = tv
            i = p
        }
    }
    const pop = () => {
        const top = hv[0]
        const lk = hk.pop()
        const lv = hv.pop()
        if (hk.length) {
            hk[0] = lk
            hv[0] = lv
            let i = 0
            for (;;) {
                const l = i * 2 + 1
                const r = l + 1
                let m = i
                if (l < hk.length && hk[l] < hk[m]) m = l
                if (r < hk.length && hk[r] < hk[m]) m = r
                if (m === i) break
                const tk = hk[m]; hk[m] = hk[i]; hk[i] = tk
                const tv = hv[m]; hv[m] = hv[i]; hv[i] = tv
                i = m
            }
        }
        return top
    }
    const sid = (i, j, d) => (j * nx + i) * 4 + d
    //起點之方向 = 起點出入段之方向; 抵達終點之方向須朝向終點之節點(= −n2, 同終點出入段 q2→p2 之方向)
    const startDir = dirOfNormal(n1)
    const arriveDir = dirOfNormal(n2) ^ 1
    const s0 = sid(si, sj, startDir)
    dist[s0] = 0
    push(0, s0)
    let best = Infinity
    let bestState = -1
    while (hk.length) {
        const kTop = hk[0]
        const s = pop()
        if (kTop > dist[s]) continue
        if (kTop >= best) break
        const d = s & 3
        const cell = s >> 2
        const i = cell % nx
        const j = (cell - i) / nx
        //抵達終點: 同向不加, 不同軸加一次轉折, 反向不可(仍續展開, 可繞回)
        if (i === ti && j === tj && d !== (arriveDir ^ 1)) {
            const total = kTop + ((d >> 1) !== (arriveDir >> 1) ? bend : 0)
            if (total < best) {
                best = total
                bestState = s
            }
            continue
        }
        for (let nd = 0; nd < 4; nd++) {
            if (nd === (d ^ 1)) continue
            const i2 = i + DIR_DX[nd]
            const j2 = j + DIR_DY[nd]
            if (i2 < 0 || i2 >= nx || j2 < 0 || j2 >= ny) continue
            if (dNode[j2 * W + i2] > 0) continue
            if (nd < 2 && dH[j * W + Math.min(i, i2)] > 0) continue
            if (nd >= 2 && dV[Math.min(j, j2) * W + i] > 0) continue
            const c = kTop + Math.abs(xs[i2] - xs[i]) + Math.abs(ys[j2] - ys[j]) + ((nd >> 1) !== (d >> 1) ? bend : 0)
            const s2 = sid(i2, j2, nd)
            if (c < dist[s2]) {
                dist[s2] = c
                prev[s2] = s
                push(c, s2)
            }
        }
    }
    if (bestState < 0) return null
    const path = []
    for (let s = bestState; s >= 0; s = prev[s]) {
        const cell = s >> 2
        const i = cell % nx
        const j = (cell - i) / nx
        path.push({ x: xs[i], y: ys[j] })
    }
    path.reverse()
    return simplifyOrthogonal([{ x: p1.x, y: p1.y }, ...path, { x: p2.x, y: p2.y }])
}
