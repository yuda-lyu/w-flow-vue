/**
 * 矩形之純函式(單一實作): 子流程之框版面與日後之群組外框共用, 不得各自另寫一份.
 * 矩形一律為 { x, y, w, h }(左上角與寬高; 寬高 ≥ 0).
 */

/**
 * 包絡: 各矩形之最小外接矩形; 空陣列回 null.
 * @param {Array<{x:number,y:number,w:number,h:number}>} list
 */
export function bboxOf(list) {
    if (!Array.isArray(list) || list.length === 0) return null
    let x1 = Infinity
    let y1 = Infinity
    let x2 = -Infinity
    let y2 = -Infinity
    for (const r of list) {
        if (r.x < x1) x1 = r.x
        if (r.y < y1) y1 = r.y
        if (r.x + r.w > x2) x2 = r.x + r.w
        if (r.y + r.h > y2) y2 = r.y + r.h
    }
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

/**
 * 外擴: 四周各加 d(d 可為負, 寬高不小於 0).
 * @param {{x:number,y:number,w:number,h:number}} r
 * @param {number} d
 */
export function growRect(r, d) {
    return { x: r.x - d, y: r.y - d, w: Math.max(0, r.w + d * 2), h: Math.max(0, r.h + d * 2) }
}

/**
 * outer 是否完全包含 inner(邊界相等算包含).
 * @param {{x:number,y:number,w:number,h:number}} outer
 * @param {{x:number,y:number,w:number,h:number}} inner
 */
export function rectContains(outer, inner) {
    return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h
}

/**
 * 兩矩形之內部是否相交(只接觸邊界不算; 寬高須為正, 呼叫端已濾除寬高 ≤ 0 者).
 * @param {{x:number,y:number,w:number,h:number}} a
 * @param {{x:number,y:number,w:number,h:number}} b
 */
export function rectsIntersect(a, b) {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

/**
 * 點是否在矩形之內部(邊上不算).
 * @param {{x:number,y:number}} p
 * @param {{x:number,y:number,w:number,h:number}} r
 */
export function pointInRect(p, r) {
    return p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h
}

/**
 * 線段 p→q 是否穿過矩形 r 之內部(沿邊或只碰角不算; 任意方向之線段, Liang–Barsky 裁切之開區間版).
 * @param {{x:number,y:number}} p
 * @param {{x:number,y:number}} q
 * @param {{x:number,y:number,w:number,h:number}} r
 */
export function segmentCrossesRect(p, q, r) {
    const dx = q.x - p.x
    const dy = q.y - p.y
    let t0 = 0
    let t1 = 1
    //內部之條件 pp·t < qq(嚴格): pp 為 0 時與該邊平行, 須 qq > 0; 否則收窄 t 之開區間
    const clip = (pp, qq) => {
        if (pp === 0) return qq > 0
        const t = qq / pp
        if (pp < 0) {
            if (t > t0) t0 = t
        }
        else if (t < t1) t1 = t
        return true
    }
    if (!clip(-dx, p.x - r.x)) return false
    if (!clip(dx, r.x + r.w - p.x)) return false
    if (!clip(-dy, p.y - r.y)) return false
    if (!clip(dy, r.y + r.h - p.y)) return false
    return t0 < t1
}

/**
 * 折線(點列)是否有任一段穿過矩形之內部.
 * @param {Array<{x:number,y:number}>} pts
 * @param {{x:number,y:number,w:number,h:number}} r
 */
export function polylineCrossesRect(pts, r) {
    for (let i = 1; i < pts.length; i++) {
        if (segmentCrossesRect(pts[i - 1], pts[i], r)) return true
    }
    return false
}

/**
 * 點列之外接矩形({x,y} 之陣列); 空陣列回 null.
 * @param {Array<{x:number,y:number}>} pts
 */
export function bboxOfPoints(pts) {
    if (!Array.isArray(pts) || pts.length === 0) return null
    return bboxOf(pts.map(p => ({ x: p.x, y: p.y, w: 0, h: 0 })))
}
