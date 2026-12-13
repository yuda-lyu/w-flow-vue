/**
 * 元素 id 之比對(單一來源; 契約 spec/流程_互動契約.md §16)—— 純函式, 不依賴 Vue。
 *
 * - 比對鍵: 字串為其本身, 有限數值為 String(id)(故 1 與 '1' 為同一 id); 其他值無比對鍵, 不與任何 id 相同。
 * - 以 id 為鍵之表一律用 IdMap / IdSet(以比對鍵為鍵, 迭代時交出首次寫入之原值); id 之比較一律用 sameId。
 * - effectiveElements: opt.nodes / opt.conns 之有效元素(非一般物件〔wsemi isPlainObj; 陣列、函數、類別實例等〕、無比對鍵、比對鍵重複者全部略過; 與順序無關)。
 */

import isPlainObj from 'wsemi/src/isPlainObj.mjs'

/**
 * 比對鍵: 字串回其本身, 有限數值回 String(id), 其他回 null(無比對鍵)
 * @param {*} id
 * @returns {string|null}
 */
export function idKey(id) {
    if (typeof id === 'string') return id
    if (typeof id === 'number' && isFinite(id)) return String(id)
    return null
}

/**
 * 是否為有效之元素 id(字串或有限數值)
 * @param {*} id
 * @returns {boolean}
 */
export function isElementId(id) {
    return idKey(id) !== null
}

/**
 * 兩個 id 是否相同(皆有比對鍵且比對鍵相同)
 * @param {*} a
 * @param {*} b
 * @returns {boolean}
 */
export function sameId(a, b) {
    const k = idKey(a)
    return k !== null && k === idKey(b)
}

//表之鍵: 有限數值換成字串(與同字面之字串同鍵), 其餘照原值(字串本身; null、物件等以原值比較, 不與任何字串相撞)
const mapKey = (id) => (typeof id === 'number' && isFinite(id) ? String(id) : id)

/**
 * 以比對鍵為鍵之 Map: get/has/set/delete 之鍵先換成比對鍵; 迭代(keys/entries/forEach/展開)交出首次寫入之原值。
 * 繼承 Map(instanceof Map 成立, 可作為收 Map 之 prop)。
 */
export class IdMap extends Map {
    constructor(entries) {
        super()
        if (entries) {
            for (const [k, v] of entries) this.set(k, v)
        }
    }
    get(id) {
        const e = super.get(mapKey(id))
        return e === undefined ? undefined : e[1]
    }
    has(id) {
        return super.has(mapKey(id))
    }
    set(id, v) {
        const k = mapKey(id)
        const e = super.get(k)
        if (e) e[1] = v
        else super.set(k, [id, v])
        return this
    }
    delete(id) {
        return super.delete(mapKey(id))
    }
    *entries() {
        for (const e of super.values()) yield [e[0], e[1]]
    }
    *keys() {
        for (const e of super.values()) yield e[0]
    }
    *values() {
        for (const e of super.values()) yield e[1]
    }
    [Symbol.iterator]() {
        return this.entries()
    }
    forEach(fn, thisArg) {
        for (const e of super.values()) fn.call(thisArg, e[1], e[0], this)
    }
}

/**
 * 以比對鍵為鍵之 Set: add/has/delete 之值先換成比對鍵; 迭代交出首次加入之原值。繼承 Set。
 */
export class IdSet extends Set {
    constructor(values) {
        super()
        this._orig = new Map()
        if (values) {
            for (const v of values) this.add(v)
        }
    }
    add(id) {
        const k = mapKey(id)
        if (!super.has(k)) {
            super.add(k)
            this._orig.set(k, id)
        }
        return this
    }
    has(id) {
        return super.has(mapKey(id))
    }
    delete(id) {
        const k = mapKey(id)
        this._orig.delete(k)
        return super.delete(k)
    }
    clear() {
        this._orig.clear()
        super.clear()
    }
    *values() {
        for (const k of super.values()) yield this._orig.get(k)
    }
    keys() {
        return this.values()
    }
    *entries() {
        for (const v of this.values()) yield [v, v]
    }
    [Symbol.iterator]() {
        return this.values()
    }
    forEach(fn, thisArg) {
        for (const v of this.values()) fn.call(thisArg, v, v, this)
    }
}

/**
 * id 陣列中第一個與 id 相同者之索引(以比對鍵); 無則 -1
 * @param {Array} arr
 * @param {*} id
 * @returns {number}
 */
export function indexOfId(arr, id) {
    if (!Array.isArray(arr)) return -1
    const k = idKey(id)
    if (k === null) return -1
    for (let i = 0; i < arr.length; i++) {
        if (idKey(arr[i]) === k) return i
    }
    return -1
}

/**
 * id 陣列是否含 id(以比對鍵)
 * @param {Array} arr
 * @param {*} id
 * @returns {boolean}
 */
export function includesId(arr, id) {
    return indexOfId(arr, id) !== -1
}

/**
 * id 陣列以比對鍵去重(保留先出現者之原值與順序); undefined 與 null 略過, 其他無比對鍵之值照原值保留一次
 * @param {Array} arr
 * @returns {Array}
 */
export function uniqIds(arr) {
    const out = []
    const seen = new IdSet()
    for (const v of (Array.isArray(arr) ? arr : [])) {
        if (v === undefined || v === null) continue
        if (seen.has(v)) continue
        seen.add(v)
        out.push(v)
    }
    return out
}

/**
 * 是否為 id 與之相同之元素(一般物件(wsemi isPlainObj: 排除陣列、函數、類別實例、Date 等)且 id 以比對鍵相同; 與 effectiveElements 同一判準)
 * @param {*} el
 * @param {*} id
 * @returns {boolean}
 */
export function hasId(el, id) {
    return isPlainObj(el) && sameId(el.id, id)
}

/**
 * 有效元素(契約 §16.2): 非物件之項、id 無比對鍵者、比對鍵重複者(全部, 不取第一個)略過; 結果與輸入之順序無關。
 * 無被略過之項時回傳輸入之陣列本身(預設路徑之參照不變, §14.8)。
 * @param {Array} list opt.nodes 或 opt.conns
 * @returns {{ list: Array, skipped: boolean }} list: 有效元素(依輸入順序); skipped: 是否有被略過之項
 */
export function effectiveElements(list) {
    if (!Array.isArray(list)) return { list: [], skipped: false }
    const count = new Map()
    let skipped = false
    for (const it of list) {
        const k = isPlainObj(it) ? idKey(it.id) : null
        if (k === null) {
            skipped = true
            continue
        }
        count.set(k, (count.get(k) || 0) + 1)
    }
    for (const c of count.values()) {
        if (c > 1) {
            skipped = true
            break
        }
    }
    if (!skipped) return { list, skipped: false }
    return {
        list: list.filter(it => isPlainObj(it) && count.get(idKey(it.id)) === 1),
        skipped: true,
    }
}

/**
 * 依比對鍵索引元素(有效元素之 id 唯一, 故一鍵一物件)
 * @param {Array} list 有效元素
 * @returns {IdMap} id → 元素
 */
export function indexById(list) {
    const m = new IdMap()
    for (const it of (Array.isArray(list) ? list : [])) {
        if (isPlainObj(it) && isElementId(it.id) && !m.has(it.id)) m.set(it.id, it)
    }
    return m
}

/**
 * 無原型之物件表(屬性名即比對鍵; 'constructor'、'__proto__' 等 id 不與內建屬性相撞)
 * @returns {Object}
 */
export function idTable() {
    return Object.create(null)
}
