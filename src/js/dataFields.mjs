/**
 * 節點與連線之資料欄位之讀法 —— 單一來源(規則帳本 R6.2): 同一欄位於全庫只經本模組之同一個函式解讀,
 * 繪製、連線端點、路徑、裁切估計、設定表單因而同值. 皆為純函式, 不改寫傳入之物件.
 *
 * 有效數字以 wsemi isenum 判定(有限數, 或十進位寫法之數字字串, 轉為 Number 後使用; null / '' / ' ' / true / [] / '14px' / '0x10'
 * 皆無效); 無效取下一層或預設(參數 def). 例外為 pxSize: 節點之寬高為字串時是 CSS 長度, 不當作 px 數值(R6.3).
 */
import isEqual from 'lodash-es/isEqual.js'
import isenum from 'wsemi/src/isenum.mjs'
import { CONN_DEFAULTS } from './defaults.mjs'

/**
 * 資料欄位是否有給: undefined 與 null 同為未給(取 opt 之預設)
 * @param {*} v
 * @returns {boolean}
 */
export function isGiven(v) {
    return v !== undefined && v !== null
}

/**
 * 開關欄位(node.draggable、node.resizable、conn.animated 等): 有給者取其真假, 未給(undefined / null)取 def.
 * 繪製、拖曳之成員判定、設定入口、設定表單共用同一判定
 * @param {*} v
 * @param {*} def 下一層之值
 * @returns {boolean}
 */
export function flagOf(v, def) {
    return isGiven(v) ? !!v : !!def
}

/**
 * 顯示文字欄位(node.name、conn.name、description、group.name): 數字一律以其文字顯示(0 為 '0'), 其餘之空值(未給、''、false)為 '', 有值者原樣.
 * 節點本體、框頭、連線標籤、資訊 popup、群組頁籤共用同一判定
 * @param {*} v
 * @returns {*}
 */
export function textOf(v) {
    return typeof v === 'number' ? String(v) : (v || '')
}

//不影響節點元素尺寸之欄位(needsRemeasure 不比較): 位置、開關、所屬、疊序、popup 之內容與方向
const SIZE_FREE_KEYS = ['position', 'draggable', 'resizable', 'connectable', 'hidden', 'parent', 'zIndex', 'description', 'popupDirection']

/**
 * 同一 id 換入另一節點物件時, 前一物件之量測尺寸是否不再適用: 除不影響尺寸之欄位外, 有任一欄位之內容不同.
 * 只換物件而內容相同者(宿主以不可變方式更新整份清單)不算
 * @param {Object} prev
 * @param {Object} next
 * @returns {boolean}
 */
export function needsRemeasure(prev, next) {
    const keys = new Set([...Object.keys(prev), ...Object.keys(next)])
    for (const k of keys) {
        if (SIZE_FREE_KEYS.indexOf(k) < 0 && !isEqual(prev[k], next[k])) return true
    }
    return false
}

/**
 * 路徑與裁切範圍之計算所用座標之上限(絕對值): 瀏覽器以單精度浮點數(上限約 3.4e38)存路徑之座標, 座標之和與距離亦須在此之內.
 * 超過者以此計, 使輸出不含 Infinity 與 NaN; 一般座標不受影響
 */
export const COORD_LIMIT = 1e30

/**
 * 座標(或長度)夾在 ±COORD_LIMIT 之內; NaN(兩個無限大相減等)為 0, 其餘原樣
 * @param {number} v
 * @returns {number}
 */
export function limitCoord(v) {
    if (v > COORD_LIMIT) return COORD_LIMIT
    if (v < -COORD_LIMIT) return -COORD_LIMIT
    return Number.isNaN(v) ? 0 : v
}

/**
 * 寬高之 px 值: 只有正的有限數值才是 px 尺寸, 其餘(含 '200'、'64px'、'50%')回 null, 由呼叫端取量測值或下一層
 * (geometry.resolveNodeSize、縮放之起始尺寸、展開之框之宣告尺寸共用)
 * @param {*} v
 * @returns {number|null}
 */
export function pxSize(v) {
    return (typeof v === 'number' && isFinite(v) && v > 0) ? v : null
}

const COORD_FIELDS = Object.freeze(['x', 'y'])

//position 之讀取對象: 非物件(未給 / null / 字串 / 數值)者視為兩軸皆未給
const positionOf = (node) => {
    const p = node ? node.position : null
    return (p !== null && typeof p === 'object') ? p : {}
}

const coordOf = (v) => (isenum(v) ? Number(v) : 0)

/**
 * 節點之位置: 兩軸各自檢測, 數字字串轉為數值, 缺漏或無效之軸取 0. 每次回傳新物件, 不改寫 node.position
 * @param {Object} node
 * @returns {{ x: number, y: number }}
 */
export function nodePosition(node) {
    const p = positionOf(node)
    return { x: coordOf(p.x), y: coordOf(p.y) }
}

/**
 * 位置缺漏或無效(nodePosition 以 0 代之)之節點數與欄名, 供 opt.debug 之告知(不含節點之 id 與值)
 * @param {Array<Object>} nodes
 * @returns {{ count: number, fields: Array<string> }}
 */
export function invalidPositions(nodes) {
    const bad = new Set()
    let count = 0
    for (const n of nodes) {
        const p = positionOf(n)
        const ks = COORD_FIELDS.filter(k => !isenum(p[k]))
        if (ks.length) count++
        for (const k of ks) bad.add(k)
    }
    return { count, fields: COORD_FIELDS.filter(k => bad.has(k)).map(k => 'position.' + k) }
}

/**
 * 字級(px): 大於 0 之有效數字, 否則 def(節點、連線標籤、群組標題、設定表單共用)
 * @param {*} v
 * @param {number} [def] 下一層之值; 未給即 undefined(呼叫端不寫樣式)
 */
export function fontSizeOf(v, def) {
    return isenum(v, { gt: 0 }) ? Number(v) : def
}

/**
 * 外框寬與線寬(px): 不小於 0 之有效數字, 否則 def
 * @param {*} v
 * @param {number} [def]
 */
export function edgeWidthOf(v, def) {
    return isenum(v, { min: 0 }) ? Number(v) : def
}

/**
 * 箭頭大小(px): 有效數字, 否則 def. 值域之夾限(edgeMarker 之 MARKER_SIZE_MIN..MAX)於繪製時為之
 * @param {*} v
 * @param {number} [def]
 */
export function markerSizeOf(v, def) {
    return isenum(v) ? Number(v) : def
}

/**
 * bezier 之彎度(conn.curvature): 有效數字, 否則 def(路徑給預設彎度; 裁切估計不給, 未給者不計)
 * @param {*} v
 * @param {number} [def]
 */
export function curvatureOf(v, def) {
    return isenum(v) ? Number(v) : def
}

/**
 * 折線兩端之出入段長(opt.defOffset, px): 不小於 0 之有效數字(0 即於連接點直接轉折), 未給或無效為 CONN_DEFAULTS.defOffset
 * @param {*} v
 * @returns {number}
 */
export function connOffsetOf(v) {
    return isenum(v, { min: 0 }) ? Number(v) : CONN_DEFAULTS.defOffset
}
