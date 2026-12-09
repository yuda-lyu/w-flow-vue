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
