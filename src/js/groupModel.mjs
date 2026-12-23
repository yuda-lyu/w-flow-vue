/**
 * 群組(opt.groups; 契約 spec/流程_互動契約.md §15)之單一來源:
 * - buildGroupModel: 有效之群組樹(收斂規則與輸入順序無關, §15.2); 只依 opt.groups、節點 id 與節點之層, 不讀樣式與位置;
 * - buildGroupLayout: 依模型、收合集合與畫面矩形算出外框、頁籤、收合框、被隱藏之節點與連線、代理連線(§15.4、§15.5);
 *   只讀幾何(字級、頁籤位置、收合框之寬高), 色與線樣式不經此處(改色不重算版面, 帳本 R12.2).
 * 矩形一律 { x, y, w, h }, 經 rect.mjs.
 * 群組 id、nodeIds、parent 與節點 id 一律以比對鍵(§16, elementId.mjs)比對; 結果中之 id 皆為元素之原值.
 */
import isenum from 'wsemi/src/isenum.mjs'
import isPlainObj from 'wsemi/src/isPlainObj.mjs'
import { bboxOf, growRect } from './rect.mjs'
import { IdMap, IdSet, isElementId, sameId, indexOfId } from './elementId.mjs'

/** 版面常數(契約 §15.4) */
export const GROUP_LAYOUT = Object.freeze({
    //外框: 可見成員(子群組以其外框與頁籤)之聯集四周外擴
    pad: 16,
    outlineRadius: 14,
    //頁籤: 距外框左右緣、圖示區寬、文字右側留白、單行最小高
    tabInset: 12,
    tabIconWidth: 24,
    tabTextPad: 10,
    tabMinHeight: 22,
    boxRadius: 8,
    boxMinHeight: 24,
    //收合框之縮影上限
    maxSwatches: 6,
})

//收合框之合成節點 id 與代理連線之合成 id: 以 \u0001 開頭, 不與宿主之 id 相撞
export const GROUP_BOX_PREFIX = '\u0001g:'
export const GROUP_PROXY_PREFIX = '\u0001gp:'

//代理連線之身分只認本模組建立之物件: 宿主之連線資料自帶 groupProxy 欄位者仍為一般連線(§15.5)
const PROXY_OBJECTS = new WeakSet()

/** 是否為群組收合之代理連線(本模組 buildGroupLayout 所建者) */
export function isGroupProxy(c) {
    return c !== null && typeof c === 'object' && PROXY_OBJECTS.has(c)
}

/** 群組 id 須為字串或有限數值(以比對鍵比對, §16: 1 與 '1' 為同一 id) */
export function isGroupId(id) {
    return isElementId(id)
}

/** 是否給了群組(未給、非陣列或空陣列皆否; 非陣列之告知由呼叫端) */
export function hasGroups(groups) {
    return Array.isArray(groups) && groups.length > 0
}

const noParent = (p) => p === undefined || p === null || p === ''

/**
 * 有效之群組樹(§15.2): 收斂一律取保守之解讀, 與 opt.groups 及各 nodeIds 之順序無關; 以 Map 預建, O(G + M).
 * @param {Array} groups opt.groups
 * @param {Array} nodes opt.nodes
 * @param {Function} [levelOf] 簽名 (id:any) => any: 節點 id → 其層(有效之 parent; 最上層為 null). 未給即皆為 null
 * @returns {{ byId: Map, list: Array, roots: Array, groupOfNode: Map, issues: Object }}
 *   byId: 有效群組 id → { id, group, name, parent, depth, level, direct, kids, leaves };
 *   list: 有效群組 id(依 opt.groups 之順序); groupOfNode: 節點 id → 直屬之有效群組 id
 */
export function buildGroupModel(groups, nodes, levelOf) {
    const lv = typeof levelOf === 'function' ? levelOf : () => null
    const issues = { invalidId: false, multiGroup: false, mixedLevel: false, dangling: false, cycle: false, levelMismatch: false }
    //節點 id(比對鍵) → 節點之原 id; nodeIds 所列之 id 一律換回節點之原 id
    const nodeSet = new IdMap()
    for (const n of (Array.isArray(nodes) ? nodes : [])) if (n && isElementId(n.id) && !nodeSet.has(n.id)) nodeSet.set(n.id, n.id)
    //層之比對: 層為子流程父節點之 id(最上層 null)
    const sameLevel = (a, b) => a === b || sameId(a, b)

    //① id 無效或重複(以比對鍵)者全部略過
    const seen = new IdMap()
    const order = []
    for (const g of (Array.isArray(groups) ? groups : [])) {
        if (!isPlainObj(g) || !isGroupId(g.id)) { //群組須為一般物件(wsemi isPlainObj; 陣列、函數、類別實例視為無效)
            issues.invalidId = true
            continue
        }
        seen.set(g.id, (seen.get(g.id) || 0) + 1)
        order.push(g)
    }
    const cand = new IdMap()
    for (const g of order) {
        if (seen.get(g.id) > 1) {
            issues.invalidId = true
            continue
        }
        cand.set(g.id, g)
    }

    //② 節點屬多個群組者不屬任何群組(同一群組重複列出不算多個)
    const owners = new IdMap()
    for (const [gid, g] of cand) {
        if (!Array.isArray(g.nodeIds)) continue
        for (const id of g.nodeIds) {
            if (!isElementId(id) || !nodeSet.has(id)) continue
            let s = owners.get(id)
            if (!s) owners.set(id, (s = new IdSet()))
            s.add(gid)
        }
    }
    const direct = new IdMap()
    for (const [gid, g] of cand) {
        const ds = []
        const once = new IdSet()
        if (Array.isArray(g.nodeIds)) {
            for (const id of g.nodeIds) {
                if (!isElementId(id) || once.has(id) || !owners.has(id)) continue
                once.add(id)
                if (owners.get(id).size > 1) {
                    issues.multiGroup = true
                    continue
                }
                ds.push(nodeSet.get(id))
            }
        }
        direct.set(gid, ds)
    }

    //③ 直屬節點跨層者整個群組略過
    for (const gid of [...cand.keys()]) {
        const ds = direct.get(gid)
        if (ds.length < 2) continue
        const l0 = lv(ds[0])
        if (ds.some(id => !sameLevel(lv(id), l0))) {
            issues.mixedLevel = true
            cand.delete(gid)
            direct.delete(gid)
        }
    }

    //④ parent 懸空/自身 → 最上層; 成環 → 環上全部最上層(結構性判定, 與順序無關)
    const parent = new IdMap()
    for (const [gid, g] of cand) {
        const p = g.parent
        if (noParent(p)) {
            parent.set(gid, null)
            continue
        }
        if (!isElementId(p) || sameId(p, gid) || !cand.has(p)) {
            issues.dangling = true
            parent.set(gid, null)
            continue
        }
        parent.set(gid, cand.get(p).id) //上層群組之原 id
    }
    const state = new IdMap() //1: 走訪中, 2: 已完成
    for (const start of cand.keys()) {
        if (state.get(start) === 2) continue
        const path = []
        let cur = start
        while (cur !== null && !state.has(cur)) {
            state.set(cur, 1)
            path.push(cur)
            cur = parent.get(cur)
        }
        if (cur !== null && state.get(cur) === 1) {
            //cur 起至 path 末為環
            issues.cycle = true
            const i = indexOfId(path, cur)
            for (let k = i; k < path.length; k++) parent.set(path[k], null)
        }
        for (const id of path) state.set(id, 2)
    }

    //子群組表(Map 預建)
    const kids = new IdMap()
    for (const gid of cand.keys()) kids.set(gid, [])
    for (const [gid, p] of parent) if (p !== null) kids.get(p).push(gid)

    //⑤ 層: 由子群組往上(後序); 與上層不同層者改為最上層
    const level = new IdMap() //gid → 層; 無節點者不設
    const resolved = new IdSet()
    const resolve = (gid) => {
        if (resolved.has(gid)) return level.has(gid)
        resolved.add(gid)
        const kl = []
        for (const c of kids.get(gid)) {
            if (resolve(c)) kl.push(c)
        }
        const ds = direct.get(gid)
        const detach = (c) => {
            issues.levelMismatch = true
            parent.set(c, null)
            const ks = kids.get(gid)
            ks.splice(indexOfId(ks, c), 1)
        }
        if (ds.length) {
            const own = lv(ds[0])
            for (const c of kl) if (!sameLevel(level.get(c), own)) detach(c)
            level.set(gid, own)
            return true
        }
        if (kl.length === 0) return false
        const l0 = level.get(kl[0])
        if (kl.every(c => sameLevel(level.get(c), l0))) {
            level.set(gid, l0)
            return true
        }
        for (const c of kl) detach(c)
        return false
    }
    for (const gid of [...cand.keys()]) if (parent.get(gid) === null) resolve(gid)

    //有效群組: 有層者(本身或子孫群組有節點)
    const byId = new IdMap()
    const roots = []
    const visit = (gid, depth) => {
        const ks = kids.get(gid).filter(c => level.has(c))
        const leaves = [...direct.get(gid)]
        const g = cand.get(gid)
        const e = { id: gid, group: g, name: typeof g.name === 'string' ? g.name : '', parent: parent.get(gid), depth, level: level.get(gid), direct: direct.get(gid), kids: ks, leaves }
        byId.set(gid, e)
        for (const c of ks) {
            const ce = visit(c, depth + 1)
            for (const id of ce.leaves) leaves.push(id)
        }
        return e
    }
    for (const gid of cand.keys()) {
        if (parent.get(gid) === null && level.has(gid)) {
            roots.push(gid)
            visit(gid, 1)
        }
    }
    const list = order.filter(g => byId.has(g.id) && byId.get(g.id).group === g).map(g => g.id)
    const groupOfNode = new IdMap()
    for (const gid of list) for (const id of byId.get(gid).direct) groupOfNode.set(id, gid)
    return { byId, list, roots, groupOfNode, issues }
}

/** 告知訊息(契約 §15.2; 每類一則, 不含 id 與值) */
export const GROUP_ISSUE_MESSAGES = Object.freeze({
    notArray: 'invalid opt.groups: must be an array, using no groups',
    invalidId: 'invalid opt.groups: group ids must be unique strings or numbers, ignoring those groups',
    multiGroup: 'invalid opt.groups: a node belongs to more than one group, using no group for it',
    mixedLevel: 'invalid opt.groups: nodes of a group must be on the same level, ignoring the group',
    dangling: 'invalid group.parent: must be the id of another group, using top level',
    cycle: 'invalid group.parent: parent chain forms a cycle, using top level',
    levelMismatch: 'invalid group.parent: parent group is on a different level, using top level',
})

/** 模型之告知訊息(依 GROUP_ISSUE_MESSAGES 之順序) */
export function groupIssueMessages(model) {
    if (!model) return []
    return Object.keys(GROUP_ISSUE_MESSAGES).filter(k => model.issues[k]).map(k => GROUP_ISSUE_MESSAGES[k])
}

//字級: 須為 > 0 之有效數字(wsemi isenum: 有限數或十進位數字字串, 轉為 Number); 未給 / 0 / 負數 / 非數值 / '0x10' 皆取預設 def
const fontSizeOf = (fontSize, def) => isenum(fontSize, { gt: 0 }) ? Number(fontSize) : def

/** 標題之估算寬(無 DOM 量測; ASCII 以字級 0.56 倍、其餘以字級計) */
export function estimateTextWidth(s, fontSize) {
    const fs = fontSizeOf(fontSize, 12)
    let w = 0
    for (const ch of String(s === undefined || s === null ? '' : s)) w += (ch.codePointAt(0) <= 0xff) ? fs * 0.56 : fs
    return w
}

/** 名稱照原文分行(原文換行即分行) */
export function groupTitleLines(name) {
    return String(name === undefined || name === null ? '' : name).split(/\r\n|\r|\n/)
}

/** 單行頁籤高與行高(字級決定) */
export function groupTabMetrics(fontSize) {
    const fs = fontSizeOf(fontSize, 12.5)
    return { lineHeight: Math.ceil(fs * 1.3), singleHeight: Math.max(GROUP_LAYOUT.tabMinHeight, Math.ceil(fs + 9.5)) }
}

/**
 * 頁籤之矩形: 貼於 anchor(外框或收合框)之上緣外側; position: 'auto' | 'left' | 'center' | 'right'
 */
export function groupTabRect(anchor, name, fontSize, position) {
    const L = GROUP_LAYOUT
    const lines = groupTitleLines(name)
    const m = groupTabMetrics(fontSize)
    let tw = 0
    for (const ln of lines) tw = Math.max(tw, estimateTextWidth(ln, fontSize))
    const w = L.tabIconWidth + tw + L.tabTextPad
    const h = m.singleHeight + m.lineHeight * (lines.length - 1)
    let x = anchor.x + L.tabInset
    if (position === 'center') x = anchor.x + (anchor.w - w) / 2
    else if (position === 'right') x = anchor.x + anchor.w - L.tabInset - w
    return { x, y: anchor.y - h, w, h }
}

/** 收合框寬之 'auto': 節點寬度之眾數(同數取大); 無節點時 fallback */
export function modeWidth(widths, fallback) {
    const cnt = new Map()
    let best = null
    let bestN = 0
    for (const w of widths) {
        if (typeof w !== 'number' || !isFinite(w) || w <= 0) continue
        const n = (cnt.get(w) || 0) + 1
        cnt.set(w, n)
        if (n > bestN || (n === bestN && w > best)) {
            best = w
            bestN = n
        }
    }
    return best === null ? fallback : best
}

const unionOf = (a, b) => bboxOf([a, b])

//外框、收合框與頁籤之幾何: buildGroupLayout(繪製)與 groupLevelExtent(子流程之框之範圍)共用(§15.4)
//外框: 各部分(子群組之繪製範圍、直屬節點)之聯集外擴; 無部分時 null
const outlineRectOf = (parts) => {
    const bb = bboxOf(parts)
    return bb ? growRect(bb, GROUP_LAYOUT.pad) : null
}
//收合框: 置中於全部成員之可見矩形之聯集
const boxRectOf = (leafBb, w, h) => ({ x: leafBb.x + leafBb.w / 2 - w / 2, y: leafBb.y + leafBb.h / 2 - h / 2, w, h })
//框(外框或收合框)與其頁籤: all 為兩者之聯集
const withTab = (rect, name, env) => {
    const tab = groupTabRect(rect, name, env.fontSize, env.titlePosition)
    return { rect, tab, all: unionOf(rect, tab) }
}

/**
 * 群組之版面(§15.4、§15.5).
 * @param {Object} model buildGroupModel 之結果
 * @param {Array} collapsedIds 收合之群組 id
 * @param {Object} env
 *   rectOf(id) → 畫面矩形或 null(不在畫面上者); levelLayer(level) → 該層(子流程之父節點 id)之內容之圖層; descendantsOf(id) → 子流程之子孫 id 陣列;
 *   nodeById(id) → 節點資料; idTaken(id) → 宿主是否已有此節點 id(含被略過者; 選填, 未給以 nodeById 判定);
 *   conns: 宿主之連線(代理連線之合成 id 避讓之); connsByLayer: [[連線(場景副本或原物件)]]; fontSize, titlePosition, boxWidth, boxHeight
 * @returns {{ outlines, boxes, boxNodes, hiddenNodes, hiddenConns, connsByLayer, proxies, repOfNode, decor }}
 */
export function buildGroupLayout(model, collapsedIds, env) {
    const collapsed = new IdSet(collapsedIds || [])
    const outlines = []
    const boxes = []
    const boxNodes = []
    const hiddenNodes = new IdSet()
    const repOfNode = new IdMap()
    const decor = []
    const drawRect = new IdMap() //gid → 外框或收合框與其頁籤之聯集(供上層群組之聯集)

    const descOf = (id) => (env.descendantsOf ? env.descendantsOf(id) : [])
    //被收合之群組蓋住者: 收合群組之成員之子流程子孫(§15.4); 其所屬之其他群組不再以它繪製外框或收合框, 也不改接其連線
    //(端點由蓋住它之最外層收合框代之, §15.5), 故結果與群組之處理順序無關
    const covered = new IdSet()
    for (const gid of collapsed) {
        const e = model.byId.get(gid)
        if (!e) continue
        for (const id of e.leaves) for (const d of descOf(id)) covered.add(d)
    }
    const rectOf = (id) => (covered.has(id) ? null : env.rectOf(id))
    //宿主隱藏(node.hidden)之節點不因群組收合而改接: 其連線本就不畫(§15.5)
    const hostHidden = (id) => {
        const n = env.nodeById ? env.nodeById(id) : null
        return !!(n && n.hidden)
    }

    //收合框之中心: 展開時全部成員(子孫群組之節點)之可見矩形之聯集
    const leafBox = (e) => bboxOf(e.leaves.map(rectOf).filter(Boolean))
    //群組之圖層 = 其層(直屬節點之有效 parent)之內容所在之圖層(最上層 0; 展開之框 P 內為 P 之圖層), §15.9;
    //不取成員自身之圖層: 成員為展開之框者, 框之圖層是其框身(框內之內容), 非框所在之層
    const layerOfGroup = (e) => (e.level === null || e.level === undefined) ? 0 : ((env.levelLayer && env.levelLayer(e.level)) || 0)

    //boxId 為 null(成員全部不在畫面上, 不畫收合框)者只隱藏、不改接連線(其連線本就不畫)
    //被蓋住之成員由蓋住它之收合群組處理(其子孫迴圈); 宿主隱藏者只隱藏、不改接
    const hideUnder = (e, boxId) => {
        for (const id of e.leaves) {
            if (covered.has(id)) continue
            hiddenNodes.add(id)
            if (boxId !== null && !hostHidden(id)) repOfNode.set(id, boxId)
            for (const d of descOf(id)) {
                hiddenNodes.add(d)
                if (boxId !== null && !hostHidden(d)) repOfNode.set(d, boxId)
            }
        }
    }

    //後序: 子群組先, 上層群組之外框包住子群組之外框與頁籤
    const place = (gid) => {
        const e = model.byId.get(gid)
        if (collapsed.has(gid)) {
            //合成 id 與宿主之節點 id 相同時再加 \u0001 直到不同(不與宿主之 id 相撞, §15.5);
            //env.idTaken 給定時以之判定(含被略過之宿主節點, §16.2: 否則指向該 id 之連線會被接到收合框)
            let boxId = GROUP_BOX_PREFIX + (typeof gid) + ':' + String(gid)
            const taken = env.idTaken || env.nodeById || (() => false)
            while (taken(boxId)) boxId += '\u0001'
            const lb = leafBox(e)
            hideUnder(e, lb ? boxId : null)
            if (!lb) return
            const w = env.boxWidth
            const h = env.boxHeight
            const { rect, tab, all } = withTab(boxRectOf(lb, w, h), e.name, env)
            const layer = layerOfGroup(e)
            const members = e.leaves.map(id => env.nodeById(id)).filter(Boolean)
            boxes.push({ id: gid, boxId, layer, rect, tab, name: e.name, count: e.leaves.length, members })
            boxNodes.push({ id: boxId, position: { x: rect.x, y: rect.y }, width: w, height: h, shape: 'rectangle', groupBox: true })
            drawRect.set(gid, all)
            decor.push({ id: gid, kind: 'box', boxId, rect: all, leaves: e.leaves })
            return
        }
        const parts = []
        for (const c of e.kids) {
            place(c)
            if (drawRect.has(c)) parts.push(drawRect.get(c))
        }
        for (const id of e.direct) {
            const r = rectOf(id)
            if (r) parts.push(r)
        }
        const outline = outlineRectOf(parts)
        if (!outline) return
        const { rect, tab, all } = withTab(outline, e.name, env)
        const layer = layerOfGroup(e)
        outlines.push({ id: gid, layer, rect, tab, name: e.name, depth: e.depth })
        drawRect.set(gid, all)
        decor.push({ id: gid, kind: 'outline', rect: all, leaves: e.leaves })
    }
    for (const gid of model.roots) place(gid)

    //連線: 端點改接到最外層之收合框; 同一對端點併為一條代理連線(connIds 列全部底層連線, D4)
    const hiddenConns = new IdSet()
    const proxies = new Map()
    const connsByLayer = []
    let seq = 0
    //代理連線之 id 不與宿主之連線 id 相撞(宿主之 id 恰為合成字串者跳過該號, §15.5)
    const takenConnIds = new Set()
    for (const c of (env.conns || [])) {
        if (c && typeof c.id === 'string' && c.id.indexOf(GROUP_PROXY_PREFIX) === 0) takenConnIds.add(c.id)
    }
    const nextProxyId = () => {
        let id = GROUP_PROXY_PREFIX + (seq++)
        while (takenConnIds.has(id)) id = GROUP_PROXY_PREFIX + (seq++)
        return id
    }
    const src = env.connsByLayer || [[]]
    for (let k = 0; k < src.length; k++) {
        const out = []
        const pairs = new IdMap()
        for (const c of src[k]) {
            const f = repOfNode.has(c.from) ? repOfNode.get(c.from) : null
            const t = repOfNode.has(c.to) ? repOfNode.get(c.to) : null
            if (f === null && t === null) {
                out.push(c)
                continue
            }
            hiddenConns.add(c.id)
            //宿主隱藏之底層連線不參與代理連線(不決定其呈現、不計入 connIds, §15.5)
            if (c.hidden) continue
            const from = f === null ? c.from : f
            const to = t === null ? c.to : t
            if (from === to || sameId(from, to)) continue
            let row = pairs.get(from)
            if (!row) pairs.set(from, (row = new IdMap()))
            let p = row.get(to)
            if (!p) {
                p = { ...c, id: nextProxyId(), from, to, groupProxy: true, connIds: [] }
                delete p.points
                delete p.name
                delete p.description
                PROXY_OBJECTS.add(p)
                row.set(to, p)
                out.push(p)
                proxies.set(p.id, p)
            }
            p.connIds.push(c.id)
        }
        connsByLayer.push(out)
    }
    return { outlines, boxes, boxNodes, hiddenNodes, hiddenConns, connsByLayer, proxies, repOfNode, decor }
}

//左右緣之前沿(Pareto): 只留不被他點支配者. dir 1 取左右緣皆小者, -1 取皆大者
const frontOf = (pts, dir) => {
    const s = pts.slice().sort((p, q) => dir * (p[0] - q[0]) || dir * (p[1] - q[1]))
    const out = []
    let best = Infinity
    for (const p of s) {
        const v = dir * p[1]
        if (v < best) {
            out.push(p)
            best = v
        }
    }
    return out
}
//兩部分併為一群時之左右緣(左取小、右取大), 並只留前沿
const joinFronts = (a, b, dir) => {
    const pts = []
    for (const p of a) for (const q of b) pts.push([Math.min(p[0], q[0]), Math.max(p[1], q[1])])
    return frontOf(pts, dir)
}
const intervalOf = (r) => [r.x, r.x + r.w]

/**
 * 某層之群組所佔之範圍(子流程之框之子內容, §14.3): 該層各有效群組「於任一收合或展開狀態下」之外框、頁籤、收合框之聯集.
 * 不讀收合狀態(框之大小與框內節點之位置不隨收合改變). 幾何與 buildGroupLayout 同一份; 版面之幾何隨座標平移,
 * 故 env.rectOf 之座標系即結果之座標系(子流程之場景以該層之資料座標呼叫).
 * 外框之左右緣可不同時取到極值(置中與靠右之頁籤寬於外框時, 左右緣隨外框之寬窄此消彼長): 故每群組之各狀態以
 * 左右緣之前沿表之(左緣最小、右緣最大者各一); 上下緣與左右緣無關, 各取極值即可.
 * @param {Object} model buildGroupModel 之結果
 * @param {*} level 層(子流程之父節點 id)
 * @param {Object} env rectOf(id) → 該層之節點矩形或 null(不存在或宿主隱藏); fontSize, titlePosition, boxWidth, boxHeight
 * @returns {Object|null} 矩形 { x, y, w, h }; 該層無群組或成員皆不在畫面上時 null
 */
export function groupLevelExtent(model, level, env) {
    //後序: 回該群組(含子群組)各狀態之 { lo, hi, top, bottom }; 成員皆不可見時 null(任一狀態皆不繪製)
    const solve = (gid) => {
        const e = model.byId.get(gid)
        const lb = bboxOf(e.leaves.map(env.rectOf).filter(Boolean))
        if (!lb) return null
        const parts = []
        for (const c of e.kids) {
            const s = solve(c)
            if (s) parts.push(s)
        }
        for (const id of e.direct) {
            const r = env.rectOf(id)
            if (r) parts.push({ lo: [intervalOf(r)], hi: [intervalOf(r)], top: r.y, bottom: r.y + r.h })
        }
        const lo = parts.map(p => p.lo).reduce((a, b) => joinFronts(a, b, 1))
        const hi = parts.map(p => p.hi).reduce((a, b) => joinFronts(a, b, -1))
        let top = Infinity
        let bottom = -Infinity
        for (const p of parts) {
            top = Math.min(top, p.top)
            bottom = Math.max(bottom, p.bottom)
        }
        //展開: 各部分於某狀態之聯集 [左緣, 右緣] → 外框與頁籤之聯集
        const drawn = ([a, b]) => withTab(outlineRectOf([{ x: a, y: top, w: b - a, h: bottom - top }]), e.name, env).all
        //收合: 收合框與其頁籤(與子群組之狀態無關)
        const shut = withTab(boxRectOf(lb, env.boxWidth, env.boxHeight), e.name, env).all
        const open = drawn(lo[0])
        return {
            lo: frontOf(lo.map(p => intervalOf(drawn(p))).concat([intervalOf(shut)]), 1),
            hi: frontOf(hi.map(p => intervalOf(drawn(p))).concat([intervalOf(shut)]), -1),
            top: Math.min(open.y, shut.y),
            bottom: Math.max(open.y + open.h, shut.y + shut.h),
        }
    }
    const rects = []
    for (const gid of model.roots) {
        if (!sameId(model.byId.get(gid).level, level)) continue
        const s = solve(gid)
        if (!s) continue
        const x = Math.min(...s.lo.map(p => p[0]))
        const right = Math.max(...s.hi.map(p => p[1]))
        rects.push({ x, y: s.top, w: right - x, h: s.bottom - s.top })
    }
    return bboxOf(rects)
}
