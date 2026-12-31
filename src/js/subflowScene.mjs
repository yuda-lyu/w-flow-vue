/**
 * 子流程之場景(畫面上之節點、框、連線與圖層; spec/流程_互動契約.md §14.3～§14.7)—— 純函式, 不依賴 Vue。
 *
 * - 只在有子流程時建立(有效之樹 hasHierarchy); 預設路徑不呼叫本模組(§14.8)。
 * - 展開之節點就地成為框: 框之左上角即節點之左上角, 其他節點不移動(不推擠); 子節點排入框內(框之內容原點 + 資料座標)。
 * - 最上層(第 0 層)之非框節點與最上層之連線回傳原物件; 框與框內之節點、連線為場景副本(不改動宿主資料)。
 * - 圖層: 展開之框依深度優先之次序各為一層(k ≥ 1), 後者蓋前者; 框內之節點與連線與其框同層。
 * - 建立為 O(N + E)(另加被覆蓋判定之 O(N × 展開之框數))。
 */
import isenum from 'wsemi/src/isenum.mjs'
import { bboxOf, rectContains } from './rect.mjs'
import { IdMap, IdSet, sameId, idKey } from './elementId.mjs'
import { NODE_CORNERS } from './defaults.mjs'
import { curvatureOf, nodePosition, pxSize, limitCoord, COORD_LIMIT, isGiven } from './dataFields.mjs'

/**
 * 框內留白(單行框頭高 32 另留 30 再排子節點; 標題每多一行, 框頭與上留白各加 headLineHeight)、框之最小寬、
 * 框頭左右之基本內距(headPadX)、框線寬(frameBorder)與框之圓角(frameRadius; NodeWrapper 之框樣式同此二數)
 */
export const SUBFLOW_LAYOUT = Object.freeze({ padX: 28, padTop: 62, padBottom: 26, minFrameWidth: 300, headHeight: 32, headLineHeight: 17, headPadX: 12, frameBorder: 1.5, frameRadius: 10 })

/**
 * 節點角上之圓鈕(齒輪、展開鈕、收合鈕)之幾何: 外徑 size(20 + 框線各 1), 自節點外緣向外凸出 outset;
 * 圓鈕之盒自節點之內距盒(框線內緣)之角向外偏 anchor(NodeWrapper 之 CSS 寫 −8px, 須同此數);
 * 齒輪與展開/收合鈕同角時, 齒輪留在角上, 展開/收合鈕沿水平邊向內讓出 size + gap(26px)
 */
export const CORNER_BUTTON = Object.freeze({ size: 22, outset: 7, gap: 4, anchor: 8 })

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

/** 宿主給之節點 zIndex(node.zIndex 或 node.style.zIndex)之數值: 有效數字(wsemi isenum: 有限數或十進位數字字串)轉為 Number, 其餘(未給 / null / '' / 'auto' / '0x10')當 0 */
const ownZNumber = (z) => isenum(z) ? Number(z) : 0

/**
 * 圖層中之節點之 z-index: 基準 + 節點自己之 zIndex(夾在 −node ～ step − node − 1, 不低於框身、不越入上一層)
 * @param {number} base 該層節點之基準(subflowLayerZ(k, 'node'))
 * @param {*} zIndex 節點自己之 zIndex(非數值當 0)
 * @returns {number}
 */
export function subflowNodeZ(base, zIndex) {
    const own = ownZNumber(zIndex)
    const lo = -SUBFLOW_LAYER_Z.node
    const hi = SUBFLOW_LAYER_Z.step - SUBFLOW_LAYER_Z.node - 1
    return base + Math.min(hi, Math.max(lo, own))
}

/**
 * 框頭與四角鈕在同層連線之上(spec/流程_互動契約.md §17.6 第 3 項; Gitea #325):
 * 框之節點根自成疊序環境(transform + z-index), 其內之框頭與圓鈕無法以 z-index 越過同層之連線容器;
 * 故第 k ≥ 1 層之連線容器以 clip-path 挖去圖層 ≤ k 之框之框頭與四角鈕(連線不畫、不可命中), 框身照舊在連線之下。
 * minBound: clip-path 之大矩形之最小半寬(10⁶; Chromium 實測 10⁷ 起裁切之繪製失常而命中仍對, 故不取更大之固定值)
 * holePad: 圓鈕之洞之半徑另加之寬(1): 瀏覽器把非整數之框線寬取整至裝置像素(1.5px 於 DPR 1 畫為 1px), 圓鈕自框線內緣定位,
 *       其圓心因而沿兩軸各可比宣告值近角至多框線寬之小數部分(0.5; 對角 0.71); 洞以宣告之圓心、半徑 size/2 + holePad 涵蓋兩者
 *       (取整數: 小數部分 × √2 之上取整; 框線寬為整數時 0)。框頭之洞之下緣同理可多含 0.5(偏向不畫)
 */
export const FRAME_CLIP = Object.freeze({ minBound: 1e6, holePad: Math.ceil((SUBFLOW_LAYOUT.frameBorder - Math.floor(SUBFLOW_LAYOUT.frameBorder)) * Math.SQRT2) })

/**
 * 框頭鈕回報表之鍵(WFlowVue 之 frameControlsById; §17.6, #325): 'f:' + 元素 id 之比對鍵(§16; 無效 id 為 null)。
 * 加前綴: 響應式之一般物件以 '_isVue'、'__ob__'、'__proto__' 等 id 直接作鍵會與 Vue 2 之內部欄位或原型相撞;
 * 'constructor'、'toString' 等 Object.prototype 之成員名之框未回報時, 查表會讀得繼承之成員而視為已回報
 * @param {*} id
 * @returns {string|null}
 */
export function frameCtlKey(id) {
    const k = idKey(id)
    return k === null ? null : 'f:' + k
}

/**
 * clip-path 之大矩形之半寬: 場景之範圍(座標之絕對值之最大者)之兩倍, 不小於 minBound; 範圍以 COORD_LIMIT 為限(恆為有限數)
 * @param {number} extent
 * @returns {number}
 */
export function clipBoundOf(extent) {
    return Math.max(FRAME_CLIP.minBound, 2 * limitCoord(Math.abs(Number(extent))))
}

//框之矩形(裁切用): 座標與寬高夾在可計算之範圍(dataFields.COORD_LIMIT), 使裁切之路徑不含 Infinity; 一般座標原樣
const frameRect = (f) => ({ x: limitCoord(f.x), y: limitCoord(f.y), w: limitCoord(f.width), h: limitCoord(f.height) })

/**
 * 框之框頭與四角鈕所占之範圍(洞; 畫面座標): 框頭為外框盒之上緣至框頭之下緣(含上框線)、頂角圓角 frameRadius;
 * 圓鈕為外徑 size 之圓(洞之半徑另加 FRAME_CLIP.holePad), 圓心距外框盒之角各軸 frameBorder − anchor + size/2(4.5), 展開/收合鈕沿水平邊內移 shift
 * @param {{x:number,y:number,width:number,height:number,headHeight:number}} f 場景之框(buildSubflowScene 之 frames 之值)
 * @param {{expand:(string|null), shift:number, gear:(string|null)}} controls 框之 NodeWrapper 回報之四角鈕(expand: 收合鈕之角, 不顯示為 null; gear: 可見之齒輪之角, 不顯示為 null)
 * @returns {Array<Object>} [{ kind: 'head', x, y, w, h, r }, { kind: 'expand'|'gear', cx, cy, r }…]
 */
export function frameControlHoles(f, controls) {
    const L = SUBFLOW_LAYOUT
    const B = CORNER_BUTTON
    const c = controls || {}
    const d = L.frameBorder - B.anchor + B.size / 2
    const r = B.size / 2 + FRAME_CLIP.holePad
    const { x, y, w, h } = frameRect(f)
    const holes = [{ kind: 'head', x, y, w, h: L.frameBorder + f.headHeight, r: L.frameRadius }]
    const circle = (kind, corner, shift) => {
        const left = corner.slice(-4) === 'left'
        const cx = left ? x + d + shift : x + w - d - shift
        const cy = corner.indexOf('top') === 0 ? y + d : y + h - d
        holes.push({ kind, cx, cy, r })
    }
    const sh = Number(c.shift)
    if (NODE_CORNERS.indexOf(c.expand) >= 0) circle('expand', c.expand, isFinite(sh) ? limitCoord(sh) : 0)
    if (NODE_CORNERS.indexOf(c.gear) >= 0) circle('gear', c.gear, 0)
    return holes
}

/**
 * 洞之 SVG 路徑(子路徑; 與大矩形同置一個 evenodd 之 path 中即為挖去)
 * @param {Object} h frameControlHoles 之一項
 * @returns {string}
 */
export function holePath(h) {
    if (h.kind === 'head') {
        const { x, y, w, r } = h
        return `M ${x},${y + r} A ${r},${r} 0 0 1 ${x + r},${y} H ${x + w - r} A ${r},${r} 0 0 1 ${x + w},${y + r} V ${y + h.h} H ${x} Z`
    }
    const { cx, cy, r } = h
    return `M ${cx - r},${cy} A ${r},${r} 0 1 0 ${cx + r},${cy} A ${r},${r} 0 1 0 ${cx - r},${cy} Z`
}

const holeBox = (h) => (h.kind === 'head' ? { x: h.x, y: h.y, w: h.w, h: h.h } : { x: h.cx - h.r, y: h.cy - h.r, w: 2 * h.r, h: 2 * h.r })
const boxesOverlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const overlapsAny = (boxes, b) => boxes.some(a => boxesOverlap(a, b))

/**
 * 各層連線容器之裁切(§17.6 第 3 項): 第 k 層(k ≥ 1)挖去圖層 ≤ k 且已渲染(有回報四角鈕)之框之洞;
 * 框 f 之洞於第 k 層保留圖層在 (f.layer, k] 且與該組之洞相交之框之圓角矩形(其框身蓋在 f 之框頭之上、在第 k 層之連線之下, 連線照畫;
 * r 為框之圓角, 圓角之外 f 之框頭未被蓋住, 照挖)。
 * 一組 = 一個 <clipPath>(其內之 evenodd path 為大矩形挖洞, 另加保留矩形; 子元素取聯集), 各組串接取交集;
 * 同一組之洞互不重疊(evenodd 之重疊處會互相抵消), 故每框之洞依序放入第一個不與之重疊之組。
 * 無保留矩形之組(於該層未被較高之框蓋住)再跨框併為一組: 交集等同把各組之洞畫在同一路徑, 洞互不重疊者才可併。
 * 每層之元素數因而隨「彼此重疊之程度」而不隨框數增加; 有保留矩形者(聯集只及於自己之洞)不可併, 各自一組。
 * @param {Map|IdMap} frames 場景之 frames(id → 框)
 * @param {Function} controlsOf (id) => 該框回報之四角鈕(未渲染為 null)
 * @param {number} layerCount 場景之圖層數
 * @param {Object} [opts]
 * @param {number} [opts.bound] 大矩形之半寬(clipBoundOf; 預設 minBound)
 * @returns {Array<Array<{holes:Array, keep:Array, d:string}>|null>} 長 layerCount + 1, 第 0 層與無洞之層為 null
 */
export function frameClipLayers(frames, controlsOf, layerCount, opts = {}) {
    const n = Math.max(0, Math.floor(Number(layerCount)) || 0)
    const out = []
    for (let k = 0; k <= n; k++) out.push(null)
    if (!frames || typeof controlsOf !== 'function') return out
    const B = Number(opts.bound) > 0 ? Math.min(Number(opts.bound), 2 * COORD_LIMIT) : FRAME_CLIP.minBound
    const big = `M ${-B},${-B} H ${B} V ${B} H ${-B} Z`
    //已渲染之框(依圖層遞增): 洞依序分組(同組互不重疊)
    const list = []
    for (const [id, f] of frames) {
        const ctl = f ? controlsOf(id) : null
        const layer = f ? Math.floor(Number(f.layer)) || 0 : 0
        if (!ctl || layer < 1) continue
        const groups = []
        for (const h0 of frameControlHoles(f, ctl)) {
            const h = { ...h0, frameId: id }
            const box = holeBox(h)
            let g = groups.find(o => !overlapsAny(o.boxes, box))
            if (!g) {
                g = { holes: [], boxes: [] }
                groups.push(g)
            }
            g.holes.push(h)
            g.boxes.push(box)
        }
        list.push({ layer, rect: { ...frameRect(f), r: SUBFLOW_LAYOUT.frameRadius }, groups })
    }
    list.sort((a, b) => a.layer - b.layer)
    //各組: 洞之路徑、蓋住其洞之較高之框(依圖層遞增; 不與洞相交者對該組之裁切無作用, 不取)、無保留矩形時所併入之槽(同槽之洞互不重疊)
    const all = []
    const slots = []
    for (const e of list) {
        const above = list.filter(o => o.layer > e.layer)
        for (const { holes, boxes } of e.groups) {
            let slot = slots.findIndex(s => !boxes.some(b => overlapsAny(s, b)))
            if (slot < 0) slot = slots.push([]) - 1
            for (const b of boxes) slots[slot].push(b)
            all.push({ layer: e.layer, holes, path: holes.map(holePath).join(' '), slot, above: above.filter(o => overlapsAny(boxes, o.rect)) })
        }
    }
    for (let k = 1; k <= n; k++) {
        const gs = []
        const merged = []
        for (const g of all) {
            if (g.layer > k) break
            if (!g.above.length || g.above[0].layer > k) {
                const m = merged[g.slot] || (merged[g.slot] = { holes: [], paths: [big] })
                for (const h of g.holes) m.holes.push(h)
                m.paths.push(g.path)
                continue
            }
            //保留矩形帶框之圓角(圓角外之框頭未被蓋住)
            gs.push({ holes: g.holes, keep: g.above.filter(o => o.layer <= k).map(o => ({ ...o.rect })), d: big + ' ' + g.path })
        }
        for (const m of merged) if (m) gs.push({ holes: m.holes, keep: [], d: m.paths.join(' ') })
        if (gs.length) out[k] = gs
    }
    return out
}

/**
 * 第 k ≥ 1 層之連線所及之範圍(供 clipBoundOf): 框之矩形(框內之節點皆在其框內)、第 k ≥ 1 層連線之轉折點與畫面上之節點矩形
 * (上移之連線之端點可在較低層之任何節點)之座標之絕對值之最大者
 * @param {Map|IdMap} frames
 * @param {Array<Array>} connsByLayer
 * @param {Array<{x:number,y:number,w:number,h:number}>} [rects] 畫面上之節點矩形
 * @returns {number}
 */
export function frameClipExtent(frames, connsByLayer, rects) {
    let m = 0
    const take = (v) => {
        const a = limitCoord(Math.abs(Number(v)))
        if (a > m) m = a
    }
    if (frames) {
        for (const [, f] of frames) {
            if (!f) continue
            take(f.x)
            take(f.y)
            take(f.x + f.width)
            take(f.y + f.height)
        }
    }
    for (const r of (Array.isArray(rects) ? rects : [])) {
        if (!r) continue
        take(r.x)
        take(r.y)
        take(r.x + r.w)
        take(r.y + r.h)
    }
    const layers = Array.isArray(connsByLayer) ? connsByLayer : []
    for (let k = 1; k < layers.length; k++) {
        for (const c of (layers[k] || [])) {
            if (!c || !Array.isArray(c.points)) continue
            for (const p of c.points) {
                take(Array.isArray(p) ? p[0] : (p && p.x))
                take(Array.isArray(p) ? p[1] : (p && p.y))
            }
        }
    }
    return m
}

/**
 * 第 k ≥ 1 層之曲線之控制點伸出兩端之外之最大距離(供 frameClipExtent 之範圍外加): edgePath 之曲線之控制點距其端點
 * max(兩端距 × curvature, 25), 曲線與其標籤皆在端點與控制點之凸包內; 兩端距以兩端節點矩形之最遠角距為上界。
 * curvature 未給或無效(同 edgePath 經 dataFields.curvatureOf 判定; 路徑取預設 0.25)時伸出不逾兩端距之四分之一, 已在 clipBoundOf 之兩倍餘裕內, 不計。
 * @param {Array<Array>} connsByLayer
 * @param {Function} rectOf (id) => 節點矩形 {x,y,w,h}(查無為 null)
 * @returns {number}
 */
export function frameClipCurvePad(connsByLayer, rectOf) {
    let m = 0
    const layers = Array.isArray(connsByLayer) ? connsByLayer : []
    if (typeof rectOf !== 'function') return m
    for (let k = 1; k < layers.length; k++) {
        for (const c of (layers[k] || [])) {
            const cv = c ? curvatureOf(c.curvature) : undefined
            if (!(cv > 0)) continue
            const a = rectOf(c.from)
            const b = rectOf(c.to)
            if (!a || !b) continue
            const dx = limitCoord(Math.max(Math.abs(a.x + a.w - b.x), Math.abs(b.x + b.w - a.x)))
            const dy = limitCoord(Math.max(Math.abs(a.y + a.h - b.y), Math.abs(b.y + b.h - a.y)))
            const off = Math.max(cv * Math.sqrt(dx * dx + dy * dy), 25)
            if (isFinite(off) && off > m) m = limitCoord(off)
        }
    }
    return m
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
        if (isGiven(s.zIndex)) return s.zIndex
        if (isGiven(s['z-index'])) return s['z-index']
    }
    return n.zIndex
}

/**
 * 節點之疊序數值(單一解讀): node.style.zIndex(或 z-index)優先, 否則 node.zIndex; 有效數字轉為 Number, 其餘當 0。
 * 場景之疊序(subflowNodeZ、被框蓋住之判定)與 NodeWrapper 寫入 CSS 之 z-index 同取此值
 */
export function hostNodeZ(n) {
    return ownZNumber(ownZ(n || {}))
}

function shiftPoints(points, dx, dy, sign) {
    if (!Array.isArray(points)) return undefined
    const r = []
    for (const p of points) {
        const isArr = Array.isArray(p)
        const px = isArr ? p[0] : (p && p.x)
        const py = isArr ? p[1] : (p && p.y)
        //座標為有效數字(wsemi isenum: 有限數或十進位數字字串; 與頂層連線之 parseWaypoints 同一判準), 轉為 Number 後平移
        if (!isenum(px) || !isenum(py)) return undefined
        const nx = Number(px) + sign * dx
        const ny = Number(py) + sign * dy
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
 * @param {Function} [opt.levelExtentOf] (parentId, rectOf) => { x, y, w, h } | null: 框內之層除節點外另須納入子內容之矩形(該層之資料座標;
 *   §14.3 之群組範圍), 併入子內容之包絡; rectOf(id) 回該層之節點矩形(宿主隱藏或非該層者 null; 展開之子框為其框之尺寸). 只對框內之層呼叫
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
    const sizeOf = typeof opt.sizeOf === 'function' ? opt.sizeOf : (n) => ({ width: pxSize(n.width) || 150, height: pxSize(n.height) || 40 })
    const titleOf = (n) => {
        const t = typeof opt.frameTitle === 'function' ? opt.frameTitle(n) : n.name
        return (t === undefined || t === null) ? '' : String(t)
    }
    const viewPosOf = typeof opt.viewPosOf === 'function' ? opt.viewPosOf : () => null
    const levelExtentOf = typeof opt.levelExtentOf === 'function' ? opt.levelExtentOf : null
    //宿主明示隱藏(node.hidden)之節點不展開(其子孫隨之不顯示)
    const expanded = new IdSet((Array.isArray(expandedIds) ? expandedIds : []).filter(id => {
        const n = byId.get(id)
        return n && !n.hidden && (children.get(id) || []).length > 0
    }))

    //各層之版面(資料座標): 框之寬高與子內容之偏移
    const layoutLevel = (list, pid) => {
        const ents = []
        const rs = []
        //框內之層有注入之範圍時, 另記各節點矩形供其查詢(最上層無框, 不呼叫)
        const rectById = levelExtentOf && pid !== null ? new IdMap() : null
        const occupy = (n, rect) => {
            if (n.hidden) return
            rs.push(rect)
            if (rectById) rectById.set(n.id, rect)
        }
        for (const n of list) {
            const sz = sizeOf(n, expanded.has(n.id))
            const { x: ox, y: oy } = nodePosition(n)
            if (expanded.has(n.id)) {
                const sub = layoutLevel(children.get(n.id), n.id)
                const bb = sub.bb || { x: 0, y: 0, w: 0, h: 0 }
                const title = titleOf(n)
                const lines = titleLines(title)
                const headH = subflowHeadHeight(lines.length)
                const padTop = L.padTop + headH - L.headHeight
                const W = Math.max(sz.width, bb.w + L.padX * 2, L.minFrameWidth)
                const H = Math.max(sz.height, padTop + bb.h + L.padBottom)
                ents.push({ n, frame: true, ox, oy, W, H, sub, kx: (W - bb.w) / 2 - bb.x, ky: padTop - bb.y, title, lines, headH })
                occupy(n, { x: ox, y: oy, w: W, h: H })
                continue
            }
            ents.push({ n, frame: false, ox, oy, W: sz.width, H: sz.height })
            occupy(n, { x: ox, y: oy, w: sz.width, h: sz.height })
        }
        if (rectById) {
            const extent = levelExtentOf(pid, (id) => rectById.get(id) || null)
            if (extent) rs.push(extent)
        }
        return { ents, bb: bboxOf(rs) }
    }
    const top = layoutLevel(roots, null)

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
        return ownZNumber(ownZ(v))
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
