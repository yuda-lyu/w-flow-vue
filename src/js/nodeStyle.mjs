/**
 * 節點樣式之共用解析(NodeWrapper 與 NodeBody/把手共用同一基準)
 */
import isenum from 'wsemi/src/isenum.mjs'
import { sideAnchorFraction } from './shapeAnchor.mjs'
import { resolveNodeSize } from './geometry.mjs'
import { NODE_DEFAULTS, NODE_OUTER_CORNER_ANCHORS } from './defaults.mjs'

export const SHAPES = ['rectangle', 'diamond', 'ellipse', 'triangle-up', 'triangle-right', 'triangle-down', 'triangle-left']

/**
 * 圓角值解析: 單值(四角同值)或恰 4 個值之陣列 [左上, 右上, 右下, 左下](CSS border-radius 之順序);
 * 各值須為有效數字且 >= 0, 數字字串轉為數值後使用(isenum: 不收 NaN/Infinity/布林/'8px' 之類)。
 * 合法回傳新的四值陣列, 否則回傳 null(視為未給, 呼叫端回退)
 */
export function parseBorderRadius(v) {
    const toNum = (x) => (isenum(x) && Number(x) >= 0) ? Number(x) : null
    if (Array.isArray(v)) {
        if (v.length !== 4) return null
        //逐格取值: every/map 會略過稀疏陣列之空格, [1, , 3, 4] 會通過而組出缺一值之 CSS 簡寫
        const r = []
        for (let i = 0; i < 4; i++) {
            const n = toNum(v[i])
            if (n === null) return null
            r.push(n)
        }
        return r
    }
    const n = toNum(v)
    return n === null ? null : [n, n, n, n]
}

/**
 * 節點之圓角四值(px, [左上, 右上, 右下, 左下]): node.borderRadius → defNode.borderRadius(opt.defNodeBorderRadius); 僅矩形適用。
 * 回傳 null: 非矩形(菱形/橢圓/三角之外框由 SVG 繪製, 容器圓角固定為 0), 或兩層皆未給/無效
 */
export function nodeBorderRadii(node, defNode) {
    if (nodeShape(node, defNode) !== 'rectangle') return null
    return parseBorderRadius(node && node.borderRadius) || parseBorderRadius(defNode && defNode.borderRadius)
}

/**
 * 節點之圓角(CSS 簡寫字串, 由 nodeBorderRadii 組成)。
 * 回傳 null 表示不寫行內樣式(此時由 NodeWrapper 樣式表之預設 3px 決定, 宿主自身之 CSS 亦照常作用)
 */
export function nodeBorderRadius(node, defNode) {
    const r = nodeBorderRadii(node, defNode)
    return r ? r.map(x => x + 'px').join(' ') : null
}

/** 外圍四角區之錨點值是否有效('box' | 'arc'; 只認值域內之字串) */
export function isOuterCornerAnchor(v) {
    return typeof v === 'string' && NODE_OUTER_CORNER_ANCHORS.indexOf(v) >= 0
}

/**
 * 外圍四角區之錨點: node.outerCornerAnchor → defNode.outerCornerAnchor(opt.defNodeOuterCornerAnchor)→ NODE_DEFAULTS;
 * 無效值視為未給(回退上一層)。'arc' = 外框線(中心線)之圓弧上 45° 之點(見 outerCornerInsets); 'box' = 外框線(中心線)之直角角點
 */
export function nodeOuterCornerAnchor(node, defNode) {
    const v = node && node.outerCornerAnchor
    if (isOuterCornerAnchor(v)) return v
    const d = defNode && defNode.outerCornerAnchor
    if (isOuterCornerAnchor(d)) return d
    return NODE_DEFAULTS.outerCornerAnchor
}

/**
 * CSS 實際採用之圓角(px, [左上, 右上, 右下, 左下]): 相鄰兩角之半徑和超過所在邊長時, 四角同乘一個比例
 * f = min(1, W/(左上+右上), H/(右上+右下), W/(右下+左下), H/(左上+左下))(CSS Backgrounds 3〈Overlapping Curves〉);
 * W / H 為外框盒(border-box)寬高, 非有限正數之邊不參與(視為不限制)
 */
export function effectiveBorderRadii(radii, w, h) {
    const len = (v) => (typeof v === 'number' && isFinite(v) && v > 0) ? v : null
    const W = len(w)
    const H = len(h)
    let f = 1
    const side = (l, a, b) => {
        if (l !== null && a + b > 0) f = Math.min(f, l / (a + b))
    }
    side(W, radii[0], radii[1])
    side(H, radii[1], radii[2])
    side(W, radii[2], radii[3])
    side(H, radii[0], radii[3])
    return radii.map(x => x * f)
}

/**
 * 外圍四角區之內縮量(px, [左上, 右上, 右下, 左下]): 外框線(中心線, 距外緣 bw/2)之圓弧上 45° 之點, 距中心線之直角角點(兩軸)之距離
 * = rc × (1 − 1/√2), rc = max(0, r − bw/2) 為中心線之半徑, r 為 CSS 實際採用之外緣半徑, bw 為外框寬
 * (角區之 CSS 另減 bw/2, 由外框盒之外緣移至中心線; r < bw/2 時中心線之角為直角, 內縮 0)。
 * bw 未給、非數值或非有限正數時以 0 計(即外緣之圓弧; NodeWrapper 傳 nodeBorderWidth, 與 --vf-node-bw 同值)。
 * 回傳 null 表示依中心線之直角角點('box'): 錨點為 'box'、非矩形(SVG 形狀以外接矩形為準)、node.style 自給圓角(實際值未知),
 * 或兩層皆未給圓角(由樣式表或宿主 CSS 決定, 實際值未知)
 */
export function outerCornerInsets(node, defNode, w, h, bw) {
    if (nodeOuterCornerAnchor(node, defNode) !== 'arc') return null
    if (hasStyleRadius(node && node.style)) return null
    const r = nodeBorderRadii(node, defNode)
    if (!r) return null
    const k = 1 - Math.SQRT1_2
    const half = (typeof bw === 'number' && isFinite(bw) && bw > 0) ? bw / 2 : 0
    return effectiveBorderRadii(r, w, h).map(x => Math.max(0, x - half) * k)
}

//外圍四角區 → [CSS 變數名, 內縮量陣列之索引]
const OUTER_CORNER_VARS = {
    'top-left': ['--vf-node-oc-tl', 0],
    'top-right': ['--vf-node-oc-tr', 1],
    'bottom-right': ['--vf-node-oc-br', 2],
    'bottom-left': ['--vf-node-oc-bl', 3],
}

/**
 * 外圍四角區之定位變數(供 NodeWrapper 行內注入): 只為 regions 中有渲染之角區、且 outerCornerInsets 不為 null 時寫出,
 * 否則回傳空物件(不寫任何行內樣式, 角區照樣式表依外框線〔中心線〕之直角角點定位); bw 為外框寬(見 outerCornerInsets)
 */
export function outerCornerVars(node, defNode, regions, w, h, bw) {
    const corners = (regions || []).filter(r => Object.prototype.hasOwnProperty.call(OUTER_CORNER_VARS, r))
    if (corners.length === 0) return {}
    const ins = outerCornerInsets(node, defNode, w, h, bw)
    if (!ins) return {}
    const out = {}
    for (const r of corners) {
        const [name, i] = OUTER_CORNER_VARS[r]
        out[name] = `${ins[i].toFixed(4).replace(/\.?0+$/, '')}px`
    }
    return out
}

/**
 * 外框盒之一邊(px): 實測值(offsetWidth / offsetHeight)為準——宿主之 min/max-width 等 CSS 可使實際外框盒異於宣告值
 * (與 geometry.resolveNodeSize 之「實測 → 宣告」同一優先序); 兩者相差不足 1px(整數化之誤差)時取宣告值保留小數;
 * 未量到(0 / null)時取宣告值。回傳 null 表示未知
 */
export function boxSide(declared, measured) {
    const d = sizePx(declared)
    if (typeof measured !== 'number' || !(measured > 0)) return d
    return (d !== null && Math.abs(measured - d) < 1) ? d : measured
}

/**
 * 佈局尺寸值 → px 數值: 數值, 或帶 'px' 單位之字串; 其餘回傳 null(百分比、auto, 以及無單位之數字字串——
 * 後者於 CSS 為無效值, 瀏覽器不採用, 須改取實測值)
 */
export function sizePx(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null
    if (typeof v !== 'string') return null
    const m = /^\s*(\d+(?:\.\d+)?|\.\d+)px\s*$/i.exec(v)
    return m ? Number(m[1]) : null
}

//圓角類之 style 鍵(簡寫或任一分角, camelCase 或連字號寫法)
const isRadiusKey = (k) => /^border[a-z-]*radius$/i.test(k)
//空值(未宣告 CSS): Vue 之 style 綁定寫入空值即移除該鍵
const isEmptyStyleValue = (v) => v === undefined || v === null || v === ''

/**
 * 宿主之 node.style 是否自行給了圓角(有值之圓角類鍵)。
 * 給了即本套件之圓角整組不寫: Vue 之 style 增量更新只改寫值有變之鍵, 事後改 opt 時本套件之簡寫會蓋掉宿主未變之分角
 */
export function hasStyleRadius(style) {
    if (!style) return false
    return Object.keys(style).some(k => isRadiusKey(k) && !isEmptyStyleValue(style[k]))
}

/**
 * 去掉 node.style 中值為空之圓角類鍵(本套件寫圓角時用): 例如 { borderTopLeftRadius: cond ? '20px' : null } 於 cond 為假時,
 * 空值之分角若隨後寫入, 會把本套件簡寫中之該角清掉
 */
export function omitEmptyRadius(style) {
    const out = {}
    for (const k of Object.keys(style || {})) {
        if (!isRadiusKey(k) || !isEmptyStyleValue(style[k])) out[k] = style[k]
    }
    return out
}

/**
 * 節點有效形狀(單一來源): node.shape → defNode.shape → 'rectangle'; 非法值視為未給。
 * 節點面(NodeFace)、外框判定、把手佈局(NodePorts)、邊端點(geometry)皆須經此解析, 否則 defNodeShape 設定時各層分家。
 */
export function nodeShape(node, defNode) {
    const n = (node && node.shape) || ''
    if (SHAPES.indexOf(n) >= 0) return n
    const d = (defNode && defNode.shape) || ''
    if (SHAPES.indexOf(d) >= 0) return d
    return 'rectangle'
}

export function isTriangleShape(shape) {
    return shape === 'triangle-up' || shape === 'triangle-right' || shape === 'triangle-down' || shape === 'triangle-left'
}

export function isSvgShape(node, defNode) {
    const s = nodeShape(node, defNode)
    return s !== 'rectangle'
}

/**
 * 節點外框(CSS border)寬度(px): 矩形=節點/預設之 edgeWidth; SVG 形狀(菱形/橢圓/三角)之外框由 SVG stroke 繪製,
 * 容器本身 border 為 0——使 padding box 與外框盒重合, 形狀 stroke、把手圓心、連線端點三者同以外框盒為基準
 */
export function nodeBorderWidth(node, defNode) {
    if (isSvgShape(node, defNode)) return 0
    const w = nodeEdgeWidth(node, defNode)
    return w === undefined ? 1 : w
}

/**
 * 節點外框寬之有效值(單一來源): node.edgeWidth → defNode.edgeWidth, 各層以 isenum 檢測(有限且 >= 0 之數字或十進位數字字串, 轉為 Number;
 * null / '' / true / 'abc' / '0x10' / 負數皆視為未給, 落回下一層); 兩層皆未給回 undefined(呼叫端自訂, nodeBorderWidth 回 1, 容器 CSS 不寫 borderWidth)。
 * NodeWrapper 之 CSS borderWidth 與把手外推(nodeBorderWidth)同取此值, 兩者不會因無效值分家。
 */
export function nodeEdgeWidth(node, defNode) {
    const n = node || {}
    const d = defNode || {}
    if (isenum(n.edgeWidth, { min: 0 })) return Number(n.edgeWidth)
    if (isenum(d.edgeWidth, { min: 0 })) return Number(d.edgeWidth)
    return undefined
}

/**
 * 把手樣式(CSS 變數): 由 defNode 之 handle* 解析, 供 Handle 以 inline style 注入
 * --vf-hs 尺寸 / --vf-hface 面色 / --vf-hedge 框線色 / --vf-hew 框線寬
 */
export function handleStyleVars(defNode) {
    const d = defNode || {}
    return {
        '--vf-hs': (d.handleSize !== undefined && d.handleSize !== null ? d.handleSize : 10) + 'px',
        '--vf-hface': d.handleFaceColor || '#555555',
        '--vf-hedge': d.handleEdgeColor || '#ffffff',
        '--vf-hew': (d.handleEdgeWidth !== undefined && d.handleEdgeWidth !== null ? d.handleEdgeWidth : 1) + 'px',
    }
}

/**
 * 把手定位(inline style): 圓心 = 節點外框盒上 sideAnchorFraction 所指之點(與 geometry.getHandlePosition 同一 fraction)。
 * 把手為節點 padding box 內之絕對定位元素, 以百分比取 fraction, 落在外框盒邊上者再外推節點外框寬(nodeBorder);
 * translate(-50%,-50%) 置中, 故 hover 放大時圓心不動。
 */
export function handlePlacementStyle(shape, side, nodeBorder) {
    const f = sideAnchorFraction(shape, side)
    const b = isenum(nodeBorder, { min: 0 }) ? Number(nodeBorder) : 0 //外框寬: 無效(未給 / 非數值 / 負數)以 0 計
    const px = (v) => `${(v * 100).toFixed(4).replace(/\.?0+$/, '')}%`
    const shift = (v) => (v === 0 ? -b : (v === 1 ? b : 0))
    const left = shift(f.fx) ? `calc(${px(f.fx)} + ${shift(f.fx)}px)` : px(f.fx)
    const top = shift(f.fy) ? `calc(${px(f.fy)} + ${shift(f.fy)}px)` : px(f.fy)
    return { left, top, transform: 'translate(-50%, -50%)' }
}

/**
 * 三角形節點之文字位移(往形狀重心方向): 使 label 落在三角形內部而非外接矩形中心
 */
export function labelOffsetStyle(node, defNode) {
    const s = nodeShape(node, defNode)
    if (!isTriangleShape(s)) return null
    const { width: w, height: h } = resolveNodeSize(node, null, defNode)
    let x = 0
    let y = 0
    if (s === 'triangle-right') x = Math.round(-w / 6)
    else if (s === 'triangle-down') y = Math.round(-h / 6)
    else if (s === 'triangle-left') x = Math.round(w / 6)
    else y = Math.round(h / 6)
    return { transform: `translate(${x}px, ${y}px)` }
}
