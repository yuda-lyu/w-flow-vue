/**
 * 場景繞線與連線之上移(契約 §17)—— 純函式, 不依賴 Vue.
 *
 * 只在有階層之場景(子流程之場景或群組之版面)由 WFlowVue 呼叫; 無階層時不呼叫(§17.8).
 * - 避障(§17.1、§17.2): step / smoothstep 且無轉折點之連線, 其預設路徑(calculateStepPoints, 與 EdgeWrapper 同一計算)
 *   穿過同層之障礙(節點(展開之框以框之矩形, 含兩端)、收合框連頁籤(兩端之框只計框)、與兩端皆不相交之外框連頁籤)者,
 *   改走 avoidRouting.avoidRoute; 結果帶兩端之座標(EdgeWrapper 只在相等時採用, §17.4).
 * - 上移(§17.6): 連線之最終幾何穿過較其層為高之展開框之內部(兩端之框除外)者, 改由所穿過之最高層之容器繪製.
 * 端點與節點矩形只經 geometry.resolveConnEndpoints / nodeRectOf(§17.4).
 */
import { resolveConnEndpoints, nodeRectOf, internalsOf } from './geometry.mjs'
import { effectiveEdgeType, connStraightLens } from './edgeStyle.mjs'
import { parseWaypoints, getPathPolyline, roundedPolyline } from './edgePath.mjs'
import { calculateStepPoints } from './stepRouting.mjs'
import { sideNormal } from './anchorPolicy.mjs'
import { avoidRoute, AVOID_ROUTE, unavoidableObstacle } from './avoidRouting.mjs'
import { bboxOf, bboxOfPoints, growRect, rectsIntersect, polylineCrossesRect } from './rect.mjs'
import { IdMap, sameId } from './elementId.mjs'
import { CONN_DEFAULTS } from './defaults.mjs'

/** 會避障之邊型(§17.1) */
export const ROUTED_EDGE_TYPES = Object.freeze(['step', 'smoothstep'])

/** 空間索引之格寬與每項/每次查詢走訪之格數上限(契約 §17.2): 逾上限之障礙不入格(每次查詢皆列為候選)、逾上限之查詢改逐項 */
export const SCENE_INDEX = Object.freeze({ cell: 256, maxSpan: 64 })

//均勻格之空間索引: 以外接矩形查候選(不判定相交, 由呼叫端精判); 走訪之格數有上限, 座標極大或相距極遠時不逐格走訪
function rectIndex(items, cell, maxSpan) {
    const buckets = new Map()
    const big = [] //跨格逾上限之項(不入格)
    const keyOf = (cx, cy) => cx + ',' + cy
    const span = (r) => [Math.floor(r.x / cell), Math.floor((r.x + r.w) / cell), Math.floor(r.y / cell), Math.floor((r.y + r.h) / cell)]
    //格數; 非有限(含 NaN)者視為無限大
    const count = (s) => {
        const n = (s[1] - s[0] + 1) * (s[3] - s[2] + 1)
        return n === n ? n : Infinity
    }
    items.forEach((it, idx) => {
        const s = span(it.full)
        if (count(s) > maxSpan) {
            big.push(idx)
            return
        }
        const [a, b, c, d] = s
        for (let cx = a; cx <= b; cx++) {
            for (let cy = c; cy <= d; cy++) {
                const k = keyOf(cx, cy)
                let arr = buckets.get(k)
                if (!arr) buckets.set(k, (arr = []))
                arr.push(idx)
            }
        }
    })
    const bigSet = new Set(big)
    return (r) => {
        const s = span(r)
        const out = big.map(idx => items[idx])
        if (count(s) > Math.max(maxSpan, items.length)) {
            //查詢跨格逾上限: 逐項以外接矩形(含邊界)篩選
            items.forEach((it, idx) => {
                if (bigSet.has(idx)) return
                const f = it.full
                if (f.x <= r.x + r.w && r.x <= f.x + f.w && f.y <= r.y + r.h && r.y <= f.y + f.h) out.push(it)
            })
            return out
        }
        const [a, b, c, d] = s
        const seen = new Set()
        for (let cx = a; cx <= b; cx++) {
            for (let cy = c; cy <= d; cy++) {
                const arr = buckets.get(keyOf(cx, cy))
                if (!arr) continue
                for (const idx of arr) {
                    if (seen.has(idx)) continue
                    seen.add(idx)
                    out.push(items[idx])
                }
            }
        }
        return out
    }
}

const unionRect = (a, b) => (b ? bboxOf([a, b]) : a)

/**
 * @param {Object} input
 * @param {Array<Array>} input.layers 各層之連線(第 k 項為第 k 層; 子流程之場景或群組之版面之 connsByLayer)
 * @param {Array} input.nodes 連線端點之查找用節點(畫面上之節點 + 收合框之合成節點)
 * @param {Map|Object} [input.internals] 量測尺寸(展開之框即框之尺寸)
 * @param {Object} [input.defNode]
 * @param {Object} [input.defConn]
 * @param {Function} [input.layerOfNode] (node) => 該節點所在之層(其層之內容所在之圖層; 預設 0)
 * @param {Array} [input.boxes] 群組之收合框 [{ boxId, layer, rect, tab }]
 * @param {Array} [input.outlines] 群組之外框 [{ layer, rect, tab }]
 * @param {Map} [input.frames] 展開之框 id → { layer, x, y, width, height }(layer 為框身之圖層)
 * @param {Map|IdMap} [input.obstacleRects] 節點 id → { x, y, w, h }: 只覆寫該節點作為障礙之矩形(端點與兩端之矩形照舊以節點本身計算);
 *   opt.nodesSubflowFrameCoversConns 為 true 時以收合時之節點矩形代展開之框(§17.12 表 ①)
 * @param {boolean} [input.lift] false 時不上移(lifted 恆空, connsByLayer 為 layers 本身; §17.12 表 ②); 未給同 true
 * @returns {{ routes: IdMap, connsByLayer: Array<Array>, lifted: IdMap, stats: { routed: number, tried: number, lifted: number } }}
 *   routes: 連線 id → { sourceX, sourceY, targetX, targetY, points }(只列改走避障路徑者);
 *   connsByLayer: 上移後之各層連線(無上移之層為輸入之陣列本身); lifted: 連線 id → 上移後之層
 */
export function routeScene(input) {
    const inp = input || {}
    const layers = Array.isArray(inp.layers) ? inp.layers : []
    const internals = inp.internals || null
    const defNode = inp.defNode || {}
    const dc = inp.defConn || {}
    const layerOfNode = typeof inp.layerOfNode === 'function' ? inp.layerOfNode : () => 0
    //與 EdgeWrapper 同一 offset(未給時路徑函式之預設)
    const offset = dc.defOffset === undefined ? CONN_DEFAULTS.defOffset : dc.defOffset
    const stub = offset > 0 ? offset : CONN_DEFAULTS.defOffset

    const nodeById = new IdMap()
    for (const n of (Array.isArray(inp.nodes) ? inp.nodes : [])) {
        if (n && n.position) nodeById.set(n.id, n)
    }
    const rectOfNode = (n) => nodeRectOf(n, internalsOf(internals, n.id), defNode)

    //各層之障礙: { kind, id, rect(本體), tab(頁籤; 無者 null), full(兩者之外接矩形, 只供索引) }; 框身與頁籤各為一個矩形(§17.2)
    const obsByLayer = new Map()
    const addObs = (layer, o) => {
        if (!obsByLayer.has(layer)) obsByLayer.set(layer, [])
        obsByLayer.get(layer).push(o)
    }
    const ovr = inp.obstacleRects && typeof inp.obstacleRects.get === 'function' ? inp.obstacleRects : null
    for (const n of nodeById.values()) {
        if (n.hidden || n.groupBox) continue
        const r = (ovr && ovr.get(n.id)) || rectOfNode(n)
        addObs(layerOfNode(n) || 0, { kind: 'node', id: n.id, rect: r, tab: null, full: r })
    }
    for (const b of (Array.isArray(inp.boxes) ? inp.boxes : [])) {
        if (!b || !b.rect) continue
        addObs(b.layer || 0, { kind: 'box', id: b.boxId, rect: b.rect, tab: b.tab || null, full: unionRect(b.rect, b.tab) })
    }
    for (const o of (Array.isArray(inp.outlines) ? inp.outlines : [])) {
        if (!o || !o.rect) continue
        addObs(o.layer || 0, { kind: 'outline', id: null, rect: o.rect, tab: o.tab || null, full: unionRect(o.rect, o.tab) })
    }
    const indexByLayer = new Map()
    const candidatesOf = (layer, r) => {
        if (!obsByLayer.has(layer)) return []
        if (!indexByLayer.has(layer)) indexByLayer.set(layer, rectIndex(obsByLayer.get(layer), SCENE_INDEX.cell, SCENE_INDEX.maxSpan))
        return indexByLayer.get(layer)(r)
    }

    //上移之對象: 畫在畫面上之展開框(其節點在端點查找用之節點內; 被收合之群組藏起者不計, §17.6)
    const frameList = []
    if (inp.frames && inp.lift !== false) {
        for (const [id, f] of inp.frames) {
            if (!nodeById.has(id)) continue
            frameList.push({ id, layer: f.layer, rect: { x: f.x, y: f.y, w: f.width, h: f.height } })
        }
    }

    const routes = new IdMap()
    const lifted = new IdMap()
    const stats = { routed: 0, tried: 0, lifted: 0 }
    const moves = [] //[from 層, to 層, 連線]

    layers.forEach((list, k) => {
        for (const c of (Array.isArray(list) ? list : [])) {
            if (!c || c.hidden) continue
            const src = nodeById.get(c.from)
            const tgt = nodeById.get(c.to)
            if (!src || !tgt || src.hidden || tgt.hidden) continue
            const ep = resolveConnEndpoints(c, src, tgt, internals, defNode, dc)
            const type = effectiveEdgeType(c, dc)
            const wps = parseWaypoints(c.points)
            let poly
            if (!wps && ROUTED_EDGE_TYPES.indexOf(type) >= 0) {
                //預設路徑: 與 EdgeWrapper 之 routingNodes(兩端節點)同一計算
                const base = calculateStepPoints(ep.sourceX, ep.sourceY, ep.sourcePosition, ep.targetX, ep.targetY, ep.targetPosition, offset, [src, tgt], internals)
                poly = base
                const srcRect = rectOfNode(src)
                const tgtRect = rectOfNode(tgt)
                const isEnd = (id) => id !== null && (sameId(id, c.from) || sameId(id, c.to))
                //框身或頁籤與 r 之內部相交(分別判定, 不以外接矩形, §17.2)
                const touches = (o, r) => rectsIntersect(o.rect, r) || (!!o.tab && rectsIntersect(o.tab, r))
                //此連線之障礙矩形(框身與頁籤各一): 兩端之收合框只計框; 與兩端相交之外框不計(§17.2)
                const obsRects = (o) => {
                    if (o.kind === 'outline' && (touches(o, srcRect) || touches(o, tgtRect))) return []
                    if (o.kind === 'node' || (o.kind === 'box' && isEnd(o.id)) || !o.tab) return [o.rect]
                    return [o.rect, o.tab]
                }
                const n1 = sideNormal(ep.sourcePosition)
                const n2 = sideNormal(ep.targetPosition)
                const p1 = { x: ep.sourceX, y: ep.sourceY }
                const p2 = { x: ep.targetX, y: ep.targetY }
                const q1 = { x: ep.sourceX + n1.x * stub, y: ep.sourceY + n1.y * stub }
                const q2 = { x: ep.targetX + n2.x * stub, y: ep.targetY + n2.y * stub }
                const ends = { p1, q1, q2, p2 }
                const clear = stub / 2
                //可避開之穿越(無從避開者不計, 與 avoidRoute 同一判定, §17.2)
                const hits = []
                for (const o of candidatesOf(k, bboxOfPoints(base))) {
                    for (const r of obsRects(o)) {
                        if (!polylineCrossesRect(base, r)) continue
                        if (unavoidableObstacle(r, ends, clear)) continue
                        hits.push(r)
                    }
                }
                if (hits.length) {
                    stats.tried++
                    const pt = (p) => ({ x: p.x, y: p.y, w: 0, h: 0 })
                    const region = growRect(bboxOf([pt(p1), pt(p2), pt(q1), pt(q2), ...hits]), AVOID_ROUTE.regionPad)
                    const near = []
                    for (const o of candidatesOf(k, region)) {
                        for (const r of obsRects(o)) near.push(r)
                    }
                    const pts = avoidRoute({ x: ep.sourceX, y: ep.sourceY }, ep.sourcePosition, { x: ep.targetX, y: ep.targetY }, ep.targetPosition, near, { stub, region })
                    if (pts) {
                        routes.set(c.id, { sourceX: ep.sourceX, sourceY: ep.sourceY, targetX: ep.targetX, targetY: ep.targetY, points: pts })
                        stats.routed++
                        poly = pts
                    }
                }
            }
            if (!frameList.length) continue
            if (!poly) {
                const lens = connStraightLens(c, dc)
                poly = getPathPolyline(type, { ...ep, curvature: c.curvature, points: c.points, sourceStraight: lens.from, targetStraight: lens.to, allNodes: [src, tgt], nodeInternals: internals, offset })
            }
            else if (type === 'smoothstep') {
                //smoothstep 以圓角後之幾何判定上移(圓角可切入框之角, §17.6); 半徑同 EdgeWrapper(路徑函式之預設)
                poly = roundedPolyline(poly)
            }
            //上移: 穿過較其層為高之展開框之內部(兩端之框除外)者, 移至所穿過之最高層
            let top = k
            for (const f of frameList) {
                if (f.layer <= top) continue
                if (sameId(f.id, c.from) || sameId(f.id, c.to)) continue
                if (polylineCrossesRect(poly, f.rect)) top = f.layer
            }
            if (top > k) {
                moves.push([k, top, c])
                lifted.set(c.id, top)
                stats.lifted++
            }
        }
    })

    let connsByLayer = layers
    if (moves.length) {
        connsByLayer = layers.slice()
        const touched = new Set()
        const own = (k) => {
            if (!touched.has(k)) {
                touched.add(k)
                connsByLayer[k] = (connsByLayer[k] || []).slice()
            }
            return connsByLayer[k]
        }
        for (const [from, to, c] of moves) {
            const a = own(from)
            const i = a.indexOf(c)
            if (i >= 0) a.splice(i, 1)
            own(to).push(c)
        }
    }
    return { routes, connsByLayer, lifted, stats }
}
