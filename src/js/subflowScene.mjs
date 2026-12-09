/**
 * 子流程之場景(畫面上之節點、框、連線與圖層; spec/流程_互動契約.md §14.3～§14.7)—— 純函式, 不依賴 Vue。
 *
 * - 只在有子流程時建立(有效之樹 hasHierarchy); 預設路徑不呼叫本模組(§14.8)。
 * - 展開之節點就地成為框: 框之左上角即節點之左上角, 其他節點不移動(不推擠); 子節點排入框內(框之內容原點 + 資料座標)。
 * - 最上層(第 0 層)之非框節點與最上層之連線回傳原物件; 框與框內之節點、連線為場景副本(不改動宿主資料)。
 * - 圖層: 展開之框依深度優先之次序各為一層(k ≥ 1), 後者蓋前者; 框內之節點與連線與其框同層。
 * - 建立為 O(N + E)(另加被覆蓋判定之 O(N × 展開之框數))。
 */
import { bboxOf, rectContains } from './rect.mjs'
import { IdMap, IdSet, sameId } from './elementId.mjs'

/**
 * 框內留白(單行框頭高 32 另留 30 再排子節點; 標題每多一行, 框頭與上留白各加 headLineHeight)、框之最小寬、
 * 框頭左右之基本內距(headPadX)與框線寬(frameBorder; NodeWrapper 之框 CSS 同此數)
 */
export const SUBFLOW_LAYOUT = Object.freeze({ padX: 28, padTop: 62, padBottom: 26, minFrameWidth: 300, headHeight: 32, headLineHeight: 17, headPadX: 12, frameBorder: 1.5 })

/**
 * 節點角上之圓鈕(齒輪、展開鈕、收合鈕)之幾何: 外徑 size(20 + 框線各 1), 自節點外緣向外凸出 outset;
 * 齒輪與展開/收合鈕同角時, 齒輪留在角上, 展開/收合鈕沿水平邊向內讓出 size + gap(26px)
 */
export const CORNER_BUTTON = Object.freeze({ size: 22, outset: 7, gap: 4 })

/** 圖層之 z-index: 第 k 層之框 k×step + body, 框內群組之外框與收合框 + group(§15.9), 框內連線 + edge, 框內節點 + node(再加節點之 zIndex, 見 subflowNodeZ) */
export const SUBFLOW_LAYER_Z = Object.freeze({ step: 10000, body: 0, group: 1, edge: 2, node: 3 })

/**
 * 齒輪是否占用其角: hover 模式、設定入口開啟、該節點可編修(能力旗標, 不含上鎖——上鎖與解鎖間展開鈕不跳動)
 * @param {string} settingsTrigger
 * @param {boolean} settingsEnabled
 * @param {boolean} draggable
 * @returns {boolean}
 */
export function gearTakesCorner(settingsTrigger, settingsEnabled, draggable) {
    return settingsTrigger === 'hover' && !!settingsEnabled && !!draggable
}

/**
 * 展開/收合鈕沿水平邊向內之讓位(px): 齒輪占用同一角時為 size + gap, 否則 0
 * @param {string} expandCorner
 * @param {string|null} gearCorner 占用其角之齒輪所在角(不占用為 null)
 * @returns {number}
 */
export function expandButtonShift(expandCorner, gearCorner) {
    return gearCorner && gearCorner === expandCorner ? CORNER_BUTTON.size + CORNER_BUTTON.gap : 0
}

/**
 * 框頭左右之內距: 框之上緣兩角有圓鈕之側讓出圓鈕伸入框內之寬 + 間隙(標題不被蓋住), 無圓鈕之側為 headPadX
 * @param {string} expandCorner
 * @param {string|null} gearCorner
 * @returns {{ left: number, right: number }} 框線內緣起算之 px
 */
export function subflowHeadInsets(expandCorner, gearCorner) {
    const L = SUBFLOW_LAYOUT
    const B = CORNER_BUTTON
    const pad = (side) => {
        const k = (expandCorner === 'top-' + side ? 1 : 0) + (gearCorner === 'top-' + side ? 1 : 0)
        if (!k) return L.headPadX
        return Math.max(L.headPadX, k * (B.size + B.gap) - B.outset - L.frameBorder)
    }
    return { left: pad('left'), right: pad('right') }
}

/**
 * 圖層之 z-index; 第 0 層回 null(不設, 與無子流程時同一疊序); part 為 'top' 時回全部圖層之上
 * @param {number} layer
 * @param {'body'|'edge'|'node'|'top'} part
 * @returns {number|null}
 */
export function subflowLayerZ(layer, part) {
    const k = Math.floor(Number(layer)) || 0
    if (k <= 0) return null
    if (part === 'top') return (k + 1) * SUBFLOW_LAYER_Z.step
    const off = SUBFLOW_LAYER_Z[part]
    return k * SUBFLOW_LAYER_Z.step + (typeof off === 'number' && part !== 'step' ? off : 0)
}

/**
 * 圖層中之節點之 z-index: 基準 + 節點自己之 zIndex(夾在 −node ～ step − node − 1, 不低於框身、不越入上一層)
 * @param {number} base 該層節點之基準(subflowLayerZ(k, 'node'))
 * @param {*} zIndex 節點自己之 zIndex(非數值當 0)
 * @returns {number}
 */
export function subflowNodeZ(base, zIndex) {
    const z0 = Number(zIndex)
    const own = isFinite(z0) ? z0 : 0
    const lo = -SUBFLOW_LAYER_Z.node
    const hi = SUBFLOW_LAYER_Z.step - SUBFLOW_LAYER_Z.node - 1
    return base + Math.min(hi, Math.max(lo, own))
}

const TRANSPARENT_COLOR = /^(transparent|none|rgba\([^)]*,\s*0\))$/i
const WHITE_COLOR = /^(#fff|#ffffff|white)$/i

/**
 * 框之色: 框線取外框色(透明者 #9e9e9e)、框頭底取底色(白或透明者 #ececec)、字色取字色(未給 #333333)
 * @param {Object} node
 * @param {Object} [defNode]
 * @returns {{ line: string, head: string, ink: string }}
 */
export function subflowPalette(node, defNode) {
    const n = node || {}
    const d = defNode || {}
    const edge0 = String(n.edgeColor || d.edgeColor || '#bbbbbb').trim()
    const face0 = String(n.faceColor || d.faceColor || '#ffffff').trim()
    const line = TRANSPARENT_COLOR.test(edge0) ? '#9e9e9e' : edge0
    const head = (TRANSPARENT_COLOR.test(face0) || WHITE_COLOR.test(face0)) ? '#ececec' : face0
    const ink = n.fontColor || d.fontColor || '#333333'
    return { line, head, ink }
}

/** 標題之各行: 依原文之換行(\r\n、\r、\n)分行, 文字不改寫 */
export function titleLines(text) {
    if (text === undefined || text === null) return ['']
    return String(text).split(/\r\n|\r|\n/)
}

/** 框頭之高: 單行為 headHeight, 每多一行加 headLineHeight */
export function subflowHeadHeight(lineCount) {
    const L = SUBFLOW_LAYOUT
    const n = Math.max(1, Math.floor(lineCount) || 1)
    return L.headHeight + (n - 1) * L.headLineHeight
}

const num = (v) => (typeof v === 'number' && isFinite(v)) ? v : 0

//場景副本之 style 去掉 zIndex(圖層之 z-index 由 zIndex 欄位決定, 宿主 style 之 zIndex 只在同層內比較)
function styleWithoutZ(style) {
    if (!style || typeof style !== 'object' || !('zIndex' in style || 'z-index' in style)) return style
    const r = { ...style }
    delete r.zIndex
    delete r['z-index']
    return r
}

function ownZ(n) {
    const s = n.style
    if (s && typeof s === 'object') {
        if (s.zIndex !== undefined) return s.zIndex
        if (s['z-index'] !== undefined) return s['z-index']
    }
    return n.zIndex
}

function shiftPoints(points, dx, dy, sign) {
    if (!Array.isArray(points)) return undefined
    const r = []
    for (const p of points) {
        const isArr = Array.isArray(p)
        const px = isArr ? p[0] : (p && p.x)
        const py = isArr ? p[1] : (p && p.y)
        if (typeof px !== 'number' || typeof py !== 'number' || !isFinite(px) || !isFinite(py)) return undefined
        const nx = px + sign * dx
        const ny = py + sign * dy
        r.push(isArr ? [nx, ny] : { ...p, x: nx, y: ny })
    }
    return r
}

/**
 * 轉折點由畫面座標換回資料座標(框內連線之編修寫回): 減去其層之內容原點; 無法解析者回原值
 * @param {Array} points
 * @param {{x:number,y:number}|null} offset
 */
export function toDataPoints(points, offset) {
    if (!offset) return points
    const r = shiftPoints(points, offset.x, offset.y, -1)
    return r === undefined ? points : r
}

/**
 * @param {Object} tree subflowTree.buildSubflowTree 之結果(hasHierarchy 為 true)
 * @param {Array} conns opt.conns
 * @param {Array} expandedIds 已展開之節點 id(無子節點或不存在者略過)
 * @param {Object} [opt]
 * @param {Function} [opt.sizeOf] (node, asFrame) => { width, height }(佈局尺寸; asFrame 為 true 表該節點畫成框——框不量測 DOM, 呼叫端宜以宣告尺寸優先)
 * @param {Function} [opt.frameTitle] (node) => 框頭標題(字串)
 * @param {Function} [opt.viewPosOf] (id) => { x, y } | null: 框之畫面位置之暫時覆寫(拖曳中之 ghost; 其子孫隨之)
 * @returns {Object} 場景
 *   nodes: 畫面上之節點(依層之走訪順序); viewById: id → 畫面節點; hostById: id → 宿主原物件(只列場景副本)
 *   offsets: id → 其所在層之內容原點(只列框內者); frames: id → { layer, x, y, width, height, headHeight, lines, title, count }
 *   layerOf: id → 圖層; layerCount: 展開之框數; visible: 畫面上之節點 id 集合; rects: id → { x, y, w, h }
 *   covered: 整個落在較高圖層之框內且疊序低於該框者(最上層節點之 zIndex 高於框者不算); connsByLayer: [第 0 層之連線, 第 1 層, …]; connHostById: 連線 id → 宿主原物件(只列副本)
 *   connOffsets: 連線 id → 其層之內容原點(只列框內者); crossLevel: 有跨層之連線(不畫); counts: 子孫數; expanded: 實際展開者
 *   upVisible(id): 最近之可見者(自身或祖先), 無則 null
 */
export function buildSubflowScene(tree, conns, expandedIds, opt = {}) {
    const L = SUBFLOW_LAYOUT
    const { byId, parentOf, children, roots, counts } = tree
    const sizeOf = typeof opt.sizeOf === 'function' ? opt.sizeOf : (n) => ({ width: num(n.width) || 150, height: num(n.height) || 40 })
    const titleOf = (n) => {
        const t = typeof opt.frameTitle === 'function' ? opt.frameTitle(n) : n.name
        return (t === undefined || t === null) ? '' : String(t)
    }
    const viewPosOf = typeof opt.viewPosOf === 'function' ? opt.viewPosOf : () => null
    //宿主明示隱藏(node.hidden)之節點不展開(其子孫隨之不顯示)
    const expanded = new IdSet((Array.isArray(expandedIds) ? expandedIds : []).filter(id => {
        const n = byId.get(id)
        return n && !n.hidden && (children.get(id) || []).length > 0
    }))

    //各層之版面(資料座標): 框之寬高與子內容之偏移
    const layoutLevel = (list) => {
        const ents = []
        const rs = []
        for (const n of list) {
            const sz = sizeOf(n, expanded.has(n.id))
            const ox = num(n.position && n.position.x)
            const oy = num(n.position && n.position.y)
            if (expanded.has(n.id)) {
                const sub = layoutLevel(children.get(n.id))
                const bb = sub.bb || { x: 0, y: 0, w: 0, h: 0 }
                const title = titleOf(n)
                const lines = titleLines(title)
                const headH = subflowHeadHeight(lines.length)
                const padTop = L.padTop + headH - L.headHeight
                const W = Math.max(sz.width, bb.w + L.padX * 2, L.minFrameWidth)
                const H = Math.max(sz.height, padTop + bb.h + L.padBottom)
                ents.push({ n, frame: true, ox, oy, W, H, sub, kx: (W - bb.w) / 2 - bb.x, ky: padTop - bb.y, title, lines, headH })
                if (!n.hidden) rs.push({ x: ox, y: oy, w: W, h: H })
                continue
            }
            ents.push({ n, frame: false, ox, oy, W: sz.width, H: sz.height })
            if (!n.hidden) rs.push({ x: ox, y: oy, w: sz.width, h: sz.height })
        }
        return { ents, bb: bboxOf(rs) }
    }
    const top = layoutLevel(roots)

    const nodes = []
    //以 id 為鍵之表一律以比對鍵為鍵(§16; 1 與 '1' 同), 鍵之原值為節點之 id
    const viewById = new IdMap()
    const hostById = new IdMap()
    const offsets = new IdMap()
    const frames = new IdMap()
    const layerOf = new IdMap()
    const visible = new IdSet()
    const rects = new IdMap()
    const levelInfo = new IdMap() //層(父節點 id, 最上層 null)→ { x, y, layer }
    let layerCount = 0
    const walk = (lv, ox, oy, layer) => {
        levelInfo.set(lv.id, { x: ox, y: oy, layer })
        for (const e of lv.ents) {
            const n = e.n
            visible.add(n.id)
            if (lv.id !== null) offsets.set(n.id, { x: ox, y: oy })
            if (e.frame) {
                const fl = ++layerCount
                const g = viewPosOf(n.id)
                const x = g ? g.x : ox + e.ox
                const y = g ? g.y : oy + e.oy
                //框一律為矩形(節點之形狀不套用: 連線端點以框之矩形計算, §14.3)
                const v = { ...n, position: { x, y }, width: e.W, height: e.H, shape: 'rectangle', zIndex: subflowLayerZ(fl, 'body'), style: styleWithoutZ(n.style), resizable: false, connectable: false }
                nodes.push(v)
                viewById.set(n.id, v)
                hostById.set(n.id, n)
                layerOf.set(n.id, fl)
                rects.set(n.id, { x, y, w: e.W, h: e.H })
                frames.set(n.id, { layer: fl, x, y, width: e.W, height: e.H, headHeight: e.headH, lines: e.lines, title: e.title, count: counts.get(n.id) || 0 })
                walk({ id: n.id, ents: e.sub.ents }, x + e.kx, y + e.ky, fl)
                continue
            }
            const x = ox + e.ox
            const y = oy + e.oy
            layerOf.set(n.id, layer)
            rects.set(n.id, { x, y, w: e.W, h: e.H })
            if (lv.id === null) {
                //最上層之節點不移動: 回傳原物件(宿主編修之寫回路徑、預設疊序皆不變)
                nodes.push(n)
                viewById.set(n.id, n)
                continue
            }
            const v = { ...n, position: { x, y }, zIndex: subflowNodeZ(subflowLayerZ(layer, 'node'), ownZ(n)), style: styleWithoutZ(n.style) }
            nodes.push(v)
            viewById.set(n.id, v)
            hostById.set(n.id, n)
        }
    }
    walk({ id: null, ents: top.ents }, 0, 0, 0)

    //被較高圖層之框整個蓋住者(畫面上看不到; 不入框選、不作落點):
    //框與框內節點之疊序依圖層遞增(subflowNodeZ 夾住), 只有最上層節點之 zIndex 由宿主決定, 高於框者畫在框上而不算被蓋住;
    //疊序相等時依 DOM 次序(= nodes 之次序), 在框之後者畫在框上
    const orderOf = new IdMap(nodes.map((v, i) => [v.id, i]))
    const zOf = (id) => {
        const f = frames.get(id)
        if (f) return subflowLayerZ(f.layer, 'body')
        const v = viewById.get(id)
        if (layerOf.get(id) > 0) return v.zIndex
        const z = Number(ownZ(v))
        return isFinite(z) ? z : 0
    }
    const covered = new IdSet()
    const frameList = [...frames.entries()]
    if (frameList.length) {
        for (const [id, r] of rects) {
            const ly = layerOf.get(id)
            const z = zOf(id)
            for (const [fid, f] of frameList) {
                if (sameId(fid, id) || f.layer <= ly) continue
                const fz = subflowLayerZ(f.layer, 'body')
                if (fz < z || (fz === z && orderOf.get(fid) < orderOf.get(id))) continue
                if (rectContains({ x: f.x, y: f.y, w: f.width, h: f.height }, r)) {
                    covered.add(id)
                    break
                }
            }
        }
    }

    //連線: 兩端須同層且其層可見; 最上層者原物件, 框內者為副本(轉折點平移至畫面座標)
    const connsByLayer = [[]]
    for (let k = 1; k <= layerCount; k++) connsByLayer.push([])
    const connHostById = new IdMap()
    const connOffsets = new IdMap()
    let crossLevel = false
    for (const c of (Array.isArray(conns) ? conns : [])) {
        if (!c) continue
        if (!byId.has(c.from) || !byId.has(c.to)) {
            //端點不存在: 同預設路徑交由 EdgeRenderer 濾掉
            connsByLayer[0].push(c)
            continue
        }
        const lvA = parentOf.get(c.from)
        const lvB = parentOf.get(c.to)
        if (lvA !== lvB) {
            crossLevel = true
            continue
        }
        const info = levelInfo.get(lvA)
        if (!info) continue //所在層因祖先收合而不可見
        if (lvA === null) {
            connsByLayer[0].push(c)
            continue
        }
        const p = { ...c }
        if (c.points !== undefined) {
            const sp = shiftPoints(c.points, info.x, info.y, 1)
            if (sp) p.points = sp
            else delete p.points
        }
        connsByLayer[info.layer].push(p)
        connHostById.set(c.id, c)
        connOffsets.set(c.id, { x: info.x, y: info.y })
    }

    //最近之可見祖先(§14.7): 目標自身所在層可見者為自身(含宿主隱藏者, 同預設路徑);
    //祖先須畫面上有繪出: 宿主隱藏(node.hidden)者略過再往上, 祖先皆隱藏者以最近之隱藏祖先代之
    const upVisible = (id) => {
        if (!parentOf.has(id)) return null
        //交回節點之 id 原值(呼叫端以 1 指 '1' 者回 '1', §16.1)
        if (visible.has(id)) return byId.get(id).id
        let hiddenUp = null
        let cur = parentOf.get(id)
        while (cur !== null && cur !== undefined) {
            if (visible.has(cur)) {
                if (!byId.get(cur).hidden) return cur
                if (hiddenUp === null) hiddenUp = cur
            }
            cur = parentOf.get(cur)
        }
        return hiddenUp
    }

    return {
        nodes,
        viewById,
        hostById,
        offsets,
        frames,
        layerOf,
        layerCount,
        visible,
        rects,
        covered,
        connsByLayer,
        connHostById,
        connOffsets,
        crossLevel,
        counts,
        expanded: [...expanded].filter(id => frames.has(id)),
        upVisible,
    }
}
