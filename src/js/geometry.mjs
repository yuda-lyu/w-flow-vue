import { nodeShape } from './nodeStyle.mjs'
import { sideAnchorFraction } from './shapeAnchor.mjs'
import { NODE_DEFAULTS } from './defaults.mjs'
import { IdMap, idKey } from './elementId.mjs'
import { connSourceSide, connTargetSide } from './anchorPolicy.mjs'

/**
 * 節點某邊連接點之畫布絕對座標(邊端點與把手圓心同一基準)。
 * @param {Object} node
 * @param {string} side 'top'|'right'|'bottom'|'left'
 * @param {Object} [nodeInternals] 量測尺寸 { width, height }(優先於 node.width/height)
 * @param {Object} [defNode] 節點預設(形狀之 defNode 層, 經 nodeStyle.nodeShape 單一解析)
 */
export function getHandlePosition(node, side, nodeInternals, defNode) {
    const { width: w, height: h } = resolveNodeSize(node, nodeInternals, defNode)
    const f = sideAnchorFraction(nodeShape(node, defNode), side)
    return { x: node.position.x + w * f.fx, y: node.position.y + h * f.fy }
}

/**
 * 節點有效尺寸 —— 單一事實來源(幾何/路由/fit/形狀面/佈局共用同一優先序)。
 * 優先序: 實測尺寸(live: 量測或進行中 ghost, 須為正數)→ 節點明確數值 → defNode(opt.defNodeWidth/Height)→ NODE_DEFAULTS。
 * 佈局(CSS width/height)不得把實測值回寫為尺寸來源, 故呼叫端傳 live=null 即取「宣告尺寸」。
 * @param {Object} node
 * @param {Object|null} [live] { width, height } 實測或 ghost
 * @param {Object} [defNode]
 * @returns {{ width: number, height: number }}
 */
export function resolveNodeSize(node, live, defNode) {
    const n = node || {}
    const l = live || {}
    const d = defNode || {}
    const pos = (v) => (typeof v === 'number' && isFinite(v) && v > 0) ? v : null
    const width = pos(l.width) || pos(n.width) || pos(d.width) || NODE_DEFAULTS.width
    const height = pos(l.height) || pos(n.height) || pos(d.height) || NODE_DEFAULTS.height
    return { width, height }
}

/**
 * 節點之矩形 —— 單一事實來源(繞線之障礙、群組之成員矩形共用; 契約 §17.4): position + resolveNodeSize.
 * @param {Object} node
 * @param {Object|null} [live] 量測尺寸 { width, height }(展開之框即框之尺寸, 見 WFlowVue.viewInternals)
 * @param {Object} [defNode]
 * @returns {{ x: number, y: number, w: number, h: number }}
 */
export function nodeRectOf(node, live, defNode) {
    const { width, height } = resolveNodeSize(node, live, defNode)
    return { x: node.position.x, y: node.position.y, w: width, h: height }
}

/**
 * 連線兩端之座標與方位 —— 單一事實來源(EdgeWrapper 與繞線共用; 契約 §17.4):
 * 方位 connSourceSide / connTargetSide(conn → defConn → 內建), 座標 getHandlePosition(量測尺寸取自 nodeInternals).
 * 端點節點缺者該端為 (0,0)(同 EdgeWrapper 之既有行為; 畫面上不繪製此類連線).
 * @param {Object} conn
 * @param {Object|null} sourceNode
 * @param {Object|null} targetNode
 * @param {Map|Object|null} nodeInternals
 * @param {Object} [defNode]
 * @param {Object} [defConn]
 * @returns {{ sourceX:number, sourceY:number, sourcePosition:string, targetX:number, targetY:number, targetPosition:string }}
 */
export function resolveConnEndpoints(conn, sourceNode, targetNode, nodeInternals, defNode, defConn) {
    const sourcePosition = connSourceSide(conn, defConn)
    const targetPosition = connTargetSide(conn, defConn)
    const at = (n, side) => (n ? getHandlePosition(n, side, internalsOf(nodeInternals, n.id) || {}, defNode) : { x: 0, y: 0 })
    const s = at(sourceNode, sourcePosition)
    const t = at(targetNode, targetPosition)
    return { sourceX: s.x, sourceY: s.y, sourcePosition, targetX: t.x, targetY: t.y, targetPosition }
}

/**
 * 量測尺寸表之查找: 元件內為 IdMap(以 id 之比對鍵為鍵, 1 與 '1' 共用一格, 契約 §16.1; 裁示 8 之 Map 不變);
 * 純函式之外部呼叫亦可傳一般物件(以屬性名查找, 屬性名即 String(id), 與比對鍵同)。未給回 undefined。
 * @param {Map|Object|null} nodeInternals
 * @param {*} id
 */
export function internalsOf(nodeInternals, id) {
    if (!nodeInternals) return undefined
    const k = idKey(id)
    if (k === null) return undefined
    if (nodeInternals instanceof IdMap) return nodeInternals.get(id)
    if (nodeInternals instanceof Map) {
        //一般之 Map(外部呼叫): 鍵亦以比對鍵比對(1 與 '1' 同, §16.1)
        if (nodeInternals.has(id)) return nodeInternals.get(id)
        for (const [key, v] of nodeInternals) {
            if (idKey(key) === k) return v
        }
        return undefined
    }
    //一般物件: 只取自身之屬性('constructor' 等不取到原型上之內建屬性)
    return Object.prototype.hasOwnProperty.call(nodeInternals, k) ? nodeInternals[k] : undefined
}

/**
 * Get all nodes that overlap with a given rectangle.
 */
export function getOverlappingNodes(rect, nodes, nodeInternals, defNode) {
    return nodes.filter(node => {
        const { width: w, height: h } = resolveNodeSize(node, internalsOf(nodeInternals, node.id), defNode)
        const nodeRect = {
            x: node.position.x,
            y: node.position.y,
            width: w,
            height: h,
        }
        return rectsOverlap(rect, nodeRect)
    })
}

/**
 * Check if two rectangles overlap.
 */
function rectsOverlap(a, b) {
    return (
        a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
    )
}

/**
 * Clamp a position within a coordinate extent.
 */
export function clampPosition(position, extent) {
    if (!extent) return position
    return {
        x: Math.max(extent[0][0], Math.min(extent[1][0], position.x)),
        y: Math.max(extent[0][1], Math.min(extent[1][1], position.y)),
    }
}

/**
 * Snap a position to the nearest grid point.
 * @param {{ x: number, y: number }} position
 * @param {number|null} gridSize - Grid cell size (single number for both axes)
 */
export function snapPosition(position, gridSize) {
    if (!gridSize) return position
    return {
        x: Math.round(position.x / gridSize) * gridSize,
        y: Math.round(position.y / gridSize) * gridSize,
    }
}

/**
 * 四角縮放代數(NodeWrapper 縮放手勢之純計算): 右/下角改寬高, 左/上角以對邊固定(位置隨之移動)。
 * @param {'top-left'|'top-right'|'bottom-left'|'bottom-right'} edge
 * @param {{x:number,y:number,width:number,height:number}} start 起始幾何
 * @param {{dx:number,dy:number}} delta 畫布座標位移
 * @param {Object} [opt]
 * @param {number} [opt.snap] snap>0 時尺寸吸附格線(最小一格), 否則最小 minSize
 * @param {number} [opt.minSize] 未吸附時之最小尺寸
 * @returns {{width:number,height:number,x:number,y:number}}
 */
export function computeResize(edge, start, delta, opt) {
    const o = opt || {}
    const snap = o.snap || 0
    const minSize = o.minSize || 10
    const snapVal = (v) => snap ? Math.max(snap, Math.round(v / snap) * snap) : Math.max(minSize, Math.round(v))
    const dx = delta.dx || 0
    const dy = delta.dy || 0
    let width = start.width
    let height = start.height
    let x = start.x
    let y = start.y
    const left = edge === 'top-left' || edge === 'bottom-left'
    const top = edge === 'top-left' || edge === 'top-right'
    if (left) {
        width = snapVal(start.width - dx)
        x = start.x + (start.width - width)
    }
    else width = snapVal(start.width + dx)
    if (top) {
        height = snapVal(start.height - dy)
        y = start.y + (start.height - height)
    }
    else height = snapVal(start.height + dy)
    return { width, height, x, y }
}
