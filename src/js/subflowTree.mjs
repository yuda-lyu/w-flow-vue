/**
 * 子流程之有效樹(單一來源; spec/流程_互動契約.md §14.1)—— 純函式, 不依賴 Vue。
 *
 * - opt.nodes 為扁平陣列, 子節點以 node.parent(所屬節點之 id, 依 elementId 之比對鍵: 1 與 '1' 同, §16)標示。
 * - parent 為 undefined / null / '' → 最上層; 指向自身或不存在之 id(懸空)→ 最上層(issues.dangling)。
 * - 成環 → 環上全部節點皆為最上層(issues.cycle); 結果與節點之輸入順序無關。通往環之鏈上(非環上)之節點保留其 parent。
 * - 呼叫端給有效之節點(elementId.effectiveElements: 無效與重複 id 已全部略過, §16.2); 此處對重複者取先列者僅為防呆。
 * - 各表以比對鍵為鍵(IdMap), 表內之 id 皆為節點之原值(parentOf 之值為父節點之 id 原值, 非 node.parent 之寫法)。
 */
import { IdMap, IdSet, isElementId, sameId, indexOfId } from './elementId.mjs'

const isId = (v) => v !== undefined && v !== null && v !== ''

/**
 * 是否有任一節點給了 parent(只讀 node.parent, O(N)); 為 false 時即預設路徑, 不建樹
 * @param {Array} nodes
 * @returns {boolean}
 */
export function hasSubflow(nodes) {
    if (!Array.isArray(nodes)) return false
    for (const n of nodes) {
        if (n && isId(n.parent)) return true
    }
    return false
}

/**
 * @param {Array} nodes opt.nodes
 * @returns {{ byId: Map, parentOf: Map, children: Map, roots: Array, counts: Map, depth: Map, hasHierarchy: boolean, issues: { dangling: boolean, cycle: boolean } }}
 *   parentOf: id → 有效之父節點 id(最上層為 null); children: id → 子節點陣列(依輸入順序, 只列有子節點者);
 *   counts: id → 子孫總數(只列有子節點者; IdMap 以比對鍵為鍵, '__proto__' 等不與內建屬性相撞); depth: id → 深度(最上層為 0);
 *   hasHierarchy: 至少一個節點之有效 parent 非 null
 */
export function buildSubflowTree(nodes) {
    const byId = new IdMap()
    for (const n of (Array.isArray(nodes) ? nodes : [])) {
        if (n && isElementId(n.id) && !byId.has(n.id)) byId.set(n.id, n)
    }
    const issues = { dangling: false, cycle: false }
    const parentOf = new IdMap()
    for (const n of byId.values()) {
        const p = n.parent
        if (!isId(p)) {
            parentOf.set(n.id, null)
            continue
        }
        if (sameId(p, n.id) || !byId.has(p)) {
            issues.dangling = true
            parentOf.set(n.id, null)
            continue
        }
        //記父節點之 id 原值(1 指 '1' 之節點者記 '1'), 使各表之 id 一律為節點之原值
        parentOf.set(n.id, byId.get(p).id)
    }
    //成環: 每個節點至多一個父(函數圖), 沿父鏈走訪; 走回本次路徑上之節點即為環, 環上之節點(路徑自該點起之一段)全數斷開。
    //環之成員只由圖之結構決定, 與起走之順序無關
    const state = new IdMap() //1 = 本次路徑上, 2 = 已處理
    const onCycle = []
    for (const id of byId.keys()) {
        if (state.has(id)) continue
        const path = []
        let cur = id
        while (cur !== null && !state.has(cur)) {
            state.set(cur, 1)
            path.push(cur)
            cur = parentOf.get(cur)
        }
        if (cur !== null && state.get(cur) === 1) {
            for (let i = indexOfId(path, cur); i < path.length; i++) onCycle.push(path[i])
        }
        for (const k of path) state.set(k, 2)
    }
    if (onCycle.length) {
        issues.cycle = true
        for (const k of onCycle) parentOf.set(k, null)
    }
    const children = new IdMap()
    const roots = []
    for (const n of byId.values()) {
        const p = parentOf.get(n.id)
        if (p === null) {
            roots.push(n)
            continue
        }
        if (!children.has(p)) children.set(p, [])
        children.get(p).push(n)
    }
    //深度與子孫數: 自最上層廣度優先(斷環後必為森林, 全部節點皆可達), 再逆序累加
    const depth = new IdMap()
    const order = []
    for (const n of roots) {
        depth.set(n.id, 0)
        order.push(n.id)
    }
    for (let i = 0; i < order.length; i++) {
        const id = order[i]
        for (const k of (children.get(id) || [])) {
            depth.set(k.id, depth.get(id) + 1)
            order.push(k.id)
        }
    }
    const sum = new IdMap()
    for (let i = order.length - 1; i >= 0; i--) {
        const id = order[i]
        const p = parentOf.get(id)
        if (p !== null) sum.set(p, (sum.get(p) || 0) + 1 + (sum.get(id) || 0))
    }
    return { byId, parentOf, children, roots, counts: sum, depth, hasHierarchy: children.size > 0, issues }
}

/**
 * 祖先(由最上層至父), 不含自身; id 不在樹中回空陣列
 * @param {Object} tree buildSubflowTree 之結果
 * @param {*} id
 * @returns {Array}
 */
export function ancestorIds(tree, id) {
    const r = []
    if (!tree || !tree.parentOf.has(id)) return r
    let p = tree.parentOf.get(id)
    while (p !== null && p !== undefined) {
        r.unshift(p)
        p = tree.parentOf.get(p)
    }
    return r
}

/**
 * 各節點之子孫(不含 ids 本身; 依輸入順序; 已在 ids 內者不重列)
 * @param {Object} tree buildSubflowTree 之結果
 * @param {Array} ids
 * @returns {Array} 子孫之 id
 */
export function descendantIds(tree, ids) {
    if (!tree) return []
    const own = new IdSet(ids || [])
    const hit = new IdSet()
    const queue = [...own]
    for (let i = 0; i < queue.length; i++) {
        for (const k of (tree.children.get(queue[i]) || [])) {
            if (hit.has(k.id) || own.has(k.id)) continue
            hit.add(k.id)
            queue.push(k.id)
        }
    }
    //依輸入順序排列: 只排子孫本身, 不走訪全部節點(逐節點查詢者之總量才不隨節點數平方成長)
    const at = inputOrderOf(tree)
    return [...hit].sort((a, b) => at.get(a) - at.get(b))
}

//樹 → (id → 節點之輸入順序): 每棵樹只建一次, 隨樹回收
const inputOrders = new WeakMap()
function inputOrderOf(tree) {
    let m = inputOrders.get(tree)
    if (!m) {
        m = new IdMap()
        let i = 0
        for (const id of tree.byId.keys()) m.set(id, i++)
        inputOrders.set(tree, m)
    }
    return m
}
