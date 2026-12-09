/**
 * 箭頭段取直(conn.markerStraight / opt.defConnMarkerStraight, 僅 bezier; spec/流程_互動契約.md §4.5)。
 * S1 取直且該端有箭頭時, 曲線只畫到距端點「箭頭長度」處(沿該端外向法線), 其後以直線接到端點; 線由箭頭底邊中點、沿箭頭中軸進入三角形。
 * S2 箭頭長度 = markerLength(spec) = size × 10 / 12, 與 markerDef 之三角形(viewBox 12、底邊 x=1、尖端 refX 11)同一幾何。
 * S3 曲線在取直點之切線沿法線(控制點與取直點在同一法線上), 曲線與直線段相切相接(無折角); 曲線段之控制點與標籤 = 以兩曲線端點為端點之既有 bezier。
 * S4 不取直(明確關閉、該端無箭頭、取直長度為 0/負/非數值、方位無法向量)時, 路徑與取直功能加入前逐字相同。
 * S5 只影響 bezier(含強制轉折點之 bezier); straight/step/smoothstep 之路徑不變。
 * S6 繼承: conn.markerStraight → opt.defConnMarkerStraight → true(預設取直); 只認布林 true/false。
 * S7 誤用(非布林, 含 'true'、1、0、物件): 視為未給(回退上一層), 以 console.warn 每實例每則一次告知(§12 第 7 項), 訊息不含傳入之值。
 * connStraightLens(2026-12-10 變異檢查補案): EdgeWrapper 與繞線之上移判定(§17.6)共用之取直長度, 關閉時兩端皆 0。
 *
 * jsdom 無版面: 本檔驗路徑字串與資料流; 箭頭底邊處之實際夾角與離軸距離由真瀏覽器量(E2E-059)。
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import EdgeWrapper from '../src/components/edges/EdgeWrapper.vue'
import { getBezierPath, getStraightPath, getSmoothStepPath, getStepPath } from '../src/js/edgePath.mjs'
import { markerLength, markerDef, resolveMarker } from '../src/js/edgeMarker.mjs'
import { resolveDefConn, collectOptIssues } from '../src/js/resolveOpt.mjs'
import { effectiveMarkerStraight, connStraightLens } from '../src/js/edgeStyle.mjs'
import { CONN_DEFAULTS } from '../src/js/defaults.mjs'

//解析 'M x,y [L x,y] C a,b c,d e,f [L x,y]' 為指令陣列
const cmds = (d) => {
    const out = []
    const re = /([MLC])\s*([^MLC]*)/g
    let m
    while ((m = re.exec(d))) {
        const nums = m[2].trim().split(/[\s,]+/).filter(Boolean).map(Number)
        const pts = []
        for (let i = 0; i < nums.length; i += 2) pts.push({ x: nums[i], y: nums[i + 1] })
        out.push({ c: m[1], pts })
    }
    return out
}
const lastC = (d) => cmds(d).filter((x) => x.c === 'C').pop()
const firstC = (d) => cmds(d).find((x) => x.c === 'C')
const shape = (d) => cmds(d).map((x) => x.c).join('')

//獨立 oracle: 以「兩曲線端點」套既有之 bezier 公式(控制點距離 max(直線距離 × curvature, 25), 沿外向法線)
const DIR = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] }
const refBezier = (a, sp, b, tp, k = 0.25) => {
    const dist = Math.max(Math.hypot(b.x - a.x, b.y - a.y) * k, 25)
    return {
        c1: { x: a.x + DIR[sp][0] * dist, y: a.y + DIR[sp][1] * dist },
        c2: { x: b.x + DIR[tp][0] * dist, y: b.y + DIR[tp][1] * dist },
    }
}
const expectPt = (got, want, digits = 9) => {
    expect(got.x).toBeCloseTo(want.x, digits)
    expect(got.y).toBeCloseTo(want.y, digits)
}

//本案之相鄰列連線: 起點右側、終點左側, dx 72、dy 118; 箭頭 14px → 長 11.667
const ends = { sourceX: 0, sourceY: 0, sourcePosition: 'right', targetX: 72, targetY: 118, targetPosition: 'left' }
const L = 14 * 10 / 12

describe('S1/S3 getBezierPath 之箭頭段取直', () => {
    test('終點: 曲線止於 (tx - L, ty), 其後 L 至端點; 第二控制點與取直點同在中軸上(S1, S3)', () => {
        const d = getBezierPath({ ...ends, targetStraight: L }).path
        expect(shape(d)).toBe('MCL') //[S1] 曲線後接直線段
        const cs = cmds(d)
        expect(cs[0].pts[0]).toEqual({ x: 0, y: 0 }) //起點不動
        expect(cs[2].pts[0]).toEqual({ x: 72, y: 118 }) //直線段止於端點
        const c = lastC(d)
        expectPt(c.pts[2], { x: 72 - L, y: 118 }) //曲線止於距端點 L 處
        expect(c.pts[1].y).toBe(118) //[S3] 控制點 2 在取直點之外向法線上(同 y)
        expect(c.pts[1].x).toBeLessThan(c.pts[2].x) //且在端點之外側 → 切線沿中軸朝向端點
        const o = refBezier({ x: 0, y: 0 }, 'right', { x: 72 - L, y: 118 }, 'left')
        expectPt(c.pts[0], o.c1)
        expectPt(c.pts[1], o.c2)
    })

    test('未取直(取直功能加入前之行為): 曲線直達端點, 在箭頭底邊處已偏離中軸(問題重現)', () => {
        const d = getBezierPath(ends).path
        const c = lastC(d)
        expect(c.pts[2]).toEqual({ x: 72, y: 118 })
        //在 x = tx - L 處求曲線之 y(二分 t), 偏離中軸 > 半高之 80%(5.83 × 0.8)
        const p = [{ x: 0, y: 0 }, c.pts[0], c.pts[1], c.pts[2]]
        const B = (t, k) => {
            const u = 1 - t
            return u * u * u * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t * t * t * p[3][k]
        }
        let lo = 0.5
        let hi = 1
        for (let i = 0; i < 60; i++) {
            const mid = (lo + hi) / 2
            if (B(mid, 'x') < 72 - L) lo = mid
            else hi = mid
        }
        expect(Math.abs(B(lo, 'y') - 118)).toBeGreaterThan(14 * 5 / 12 * 0.8)
    })

    test('四個方位之終點取直點皆沿各自外向法線(top/right/bottom/left)', () => {
        const T = { targetX: 200, targetY: 200 }
        const exp = { top: { x: 200, y: 190 }, bottom: { x: 200, y: 210 }, left: { x: 190, y: 200 }, right: { x: 210, y: 200 } }
        for (const pos of Object.keys(exp)) {
            const d = getBezierPath({ sourceX: 0, sourceY: 0, sourcePosition: 'right', ...T, targetPosition: pos, targetStraight: 10 }).path
            expect(lastC(d).pts[2]).toEqual(exp[pos])
            expect(cmds(d).pop()).toEqual({ c: 'L', pts: [{ x: 200, y: 200 }] })
        }
    })

    test('四個方位之起點取直點皆沿各自外向法線; M 後先 L 至取直點, 曲線自取直點起', () => {
        const exp = { top: { x: 200, y: 190 }, bottom: { x: 200, y: 210 }, left: { x: 190, y: 200 }, right: { x: 210, y: 200 } }
        for (const pos of Object.keys(exp)) {
            const d = getBezierPath({ sourceX: 200, sourceY: 200, sourcePosition: pos, targetX: 0, targetY: 0, targetPosition: 'left', sourceStraight: 10 }).path
            expect(shape(d)).toBe('MLC') //[S1] 直線段在前
            expect(cmds(d)[0].pts[0]).toEqual({ x: 200, y: 200 })
            expect(cmds(d)[1].pts[0]).toEqual(exp[pos])
            const o = refBezier(exp[pos], pos, { x: 0, y: 0 }, 'left')
            expectPt(firstC(d).pts[0], o.c1) //曲線之第一控制點自取直點起, 沿該端法線
        }
    })

    test('兩端皆取直: M L C L, 控制點距離以兩取直點計(max(距離 × curvature, 25))', () => {
        const d = getBezierPath({ sourceX: 0, sourceY: 0, sourcePosition: 'right', targetX: 400, targetY: 0, targetPosition: 'left', sourceStraight: 20, targetStraight: 20 }).path
        expect(shape(d)).toBe('MLCL')
        const c = firstC(d)
        //曲線端點距離 360 → 控制點距離 90(以原端點 400 計會是 100)
        expect(c.pts[0].x).toBeCloseTo(20 + 90, 9)
        expect(c.pts[1].x).toBeCloseTo(380 - 90, 9)
    })

    test('非預設 curvature 照樣作用於取直後之曲線端點(無轉折點); 轉折點路徑不讀 curvature(既有行為)', () => {
        const d = getBezierPath({ ...ends, curvature: 0.5, targetStraight: L }).path
        const o = refBezier({ x: 0, y: 0 }, 'right', { x: 72 - L, y: 118 }, 'left', 0.5)
        expectPt(lastC(d).pts[0], o.c1)
        expectPt(lastC(d).pts[1], o.c2)
        const wp = { ...ends, points: [[40, 60]], targetStraight: L }
        expect(getBezierPath({ ...wp, curvature: 0.5 }).path).toBe(getBezierPath(wp).path)
    })

    test('S3 取直後之曲線段(控制點與標籤)等於以兩曲線端點為端點之既有 bezier', () => {
        const so = 20
        const d = getBezierPath({ ...ends, sourceStraight: so, targetStraight: L })
        const ref = getBezierPath({ ...ends, sourceX: so, targetX: 72 - L })
        expect(firstC(d.path)).toEqual(firstC(ref.path))
        expect(d.labelX).toBeCloseTo(ref.labelX, 9)
        expect(d.labelY).toBeCloseTo(ref.labelY, 9)
        //前提: 以原端點(而非曲線端點)代入同一標籤式之結果確實不同, 否則本案分不出兩者
        const c = firstC(d.path)
        const alt = (ends.sourceX + c.pts[0].x + c.pts[1].x + ends.targetX) / 4
        expect(Math.abs(alt - ref.labelX)).toBeGreaterThan(1)
    })

    test('強制轉折點: 仍精確通過轉折點, 終點末段取直', () => {
        const d = getBezierPath({ ...ends, points: [[40, 60]], targetStraight: L }).path
        expect(shape(d)).toBe('MCCL')
        const cs = cmds(d).filter((x) => x.c === 'C')
        expect(cs[0].pts[2]).toEqual({ x: 40, y: 60 })
        expectPt(cs[1].pts[2], { x: 72 - L, y: 118 })
        expect(cs[1].pts[1].y).toBe(118)
        expect(cmds(d).pop()).toEqual({ c: 'L', pts: [{ x: 72, y: 118 }] })
    })

    test('強制轉折點: 起點末段取直, 首段曲線自取直點沿法線出發; 標籤取折線 [取直點, 轉折點, 取直點] 之中點', () => {
        const r = getBezierPath({ ...ends, points: [[40, 60]], sourceStraight: 10, targetStraight: L })
        expect(shape(r.path)).toBe('MLCCL')
        expect(cmds(r.path)[1].pts[0]).toEqual({ x: 10, y: 0 })
        const c = firstC(r.path)
        expect(c.pts[0].y).toBe(0) //c1 自取直點沿 'right' 法線
        expect(c.pts[0].x).toBeGreaterThan(10)
        //標籤 = 折線 [取直點(10,0), (40,60), 取直點(72-L,118)] 之半長點(轉折點路徑之既有標籤式以曼哈頓長度計)
        const poly = [{ x: 10, y: 0 }, { x: 40, y: 60 }, { x: 72 - L, y: 118 }]
        const l1 = Math.abs(30) + Math.abs(60)
        const l2 = Math.abs(poly[2].x - 40) + Math.abs(58)
        const half = (l1 + l2) / 2
        const want = half <= l1
            ? { x: 10 + 30 * half / l1, y: 60 * half / l1 }
            : { x: 40 + (poly[2].x - 40) * (half - l1) / l2, y: 60 + 58 * (half - l1) / l2 }
        expect(r.labelX).toBeCloseTo(want.x, 9)
        expect(r.labelY).toBeCloseTo(want.y, 9)
    })

    test('端點相距小於箭頭長度: 各數值皆有限, 末段仍沿終點法線進入', () => {
        const d = getBezierPath({ sourceX: 0, sourceY: 0, sourcePosition: 'bottom', targetX: 3, targetY: 5, targetPosition: 'top', sourceStraight: 12, targetStraight: 12 }).path
        expect(shape(d)).toBe('MLCL')
        for (const seg of cmds(d)) for (const p of seg.pts) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true)
        const cs = cmds(d)
        expect(cs[cs.length - 2].pts[2]).toEqual({ x: 3, y: -7 }) //終點上方 12
        expect(cs[cs.length - 1].pts[0]).toEqual({ x: 3, y: 5 })
    })

    test('S4 不取直: 取直長度 0/負/NaN/undefined/null 或方位無法向量時, 路徑與加入前逐字相同', () => {
        //獨立 oracle(不經 getBezierPath): 加入取直前之公式
        const o = refBezier({ x: 0, y: 0 }, 'right', { x: 72, y: 118 }, 'left')
        const literal = `M 0,0 C ${o.c1.x},${o.c1.y} ${o.c2.x},${o.c2.y} 72,118`
        const ref = getBezierPath(ends).path
        expect(ref).toBe(literal)
        for (const v of [0, -5, NaN, undefined, null]) {
            expect(getBezierPath({ ...ends, targetStraight: v, sourceStraight: v }).path).toBe(ref)
        }
        const odd = { sourceX: 0, sourceY: 0, sourcePosition: 'center', targetX: 72, targetY: 118, targetPosition: 'center' }
        expect(getBezierPath({ ...odd, targetStraight: 12, sourceStraight: 12 }).path).toBe(getBezierPath(odd).path)
        const wp = { ...ends, points: [[40, 60]] }
        expect(getBezierPath({ ...wp, targetStraight: 0, sourceStraight: 0 }).path).toBe(getBezierPath(wp).path)
    })

    test('S5 其他邊型不讀取直參數', () => {
        const e = { ...ends, allNodes: [], nodeInternals: {} }
        for (const fn of [getStraightPath, getStepPath, getSmoothStepPath]) {
            expect(fn({ ...e, targetStraight: L, sourceStraight: L }).path).toBe(fn(e).path)
        }
    })
})

describe('S2 markerLength 與 markerDef 同一幾何', () => {
    test('長度 = size × 10 / 12; 無箭頭 0', () => {
        for (const size of [4, 10, 14, 40]) {
            const s = resolveMarker({ markerTo: 'arrowclosed', markerToSize: size }, {}, 'to')
            expect(markerLength(s)).toBeCloseTo(size * 10 / 12, 12)
        }
        expect(markerLength(null)).toBe(0)
        expect(markerLength(undefined)).toBe(0)
    })
    test('等於 markerDef 三角形之尖端至底邊距離(viewBox 單位換算為 px; 兩種箭頭)', () => {
        for (const type of ['arrow', 'arrowclosed']) {
            const s = resolveMarker({ markerTo: type, markerToSize: 14 }, {}, 'to')
            const m = markerDef(s)
            const xs = m.path.match(/-?\d+(\.\d+)?/g).map(Number).filter((_, i) => i % 2 === 0)
            const vb = Number(m.viewBox.split(' ')[2])
            expect(markerLength(s)).toBeCloseTo((m.refX - Math.min(...xs)) * s.size / vb, 12)
        }
    })
})

//非布林之值(undefined / null 為未給, 另列)
const BAD = ['true', 'false', 'y', '', 1, 0, {}, [], [true], NaN, new Boolean(false)] // eslint-disable-line no-new-wrappers

describe('S6 繼承與只認布林', () => {
    test('預設 true(預設取直)', () => {
        expect(CONN_DEFAULTS.markerStraight).toBe(true)
        expect(resolveDefConn({}).markerStraight).toBe(true)
        expect(resolveDefConn().markerStraight).toBe(true)
    })
    test('resolveDefConn: 布林照用; null / 非布林視為未給 → 預設 true', () => {
        expect(resolveDefConn({ defConnMarkerStraight: false }).markerStraight).toBe(false)
        expect(resolveDefConn({ defConnMarkerStraight: true }).markerStraight).toBe(true)
        for (const v of [null, undefined, ...BAD]) expect(resolveDefConn({ defConnMarkerStraight: v }).markerStraight).toBe(true)
    })
    test('effectiveMarkerStraight: conn 布林覆寫; undefined / null / 非布林回退 defConn', () => {
        for (const dv of [true, false]) {
            const d = { markerStraight: dv }
            expect(effectiveMarkerStraight({ markerStraight: false }, d)).toBe(false)
            expect(effectiveMarkerStraight({ markerStraight: true }, d)).toBe(true)
            expect(effectiveMarkerStraight({}, d)).toBe(dv)
            for (const v of [null, undefined, ...BAD]) expect(effectiveMarkerStraight({ markerStraight: v }, d)).toBe(dv)
        }
    })
    test('effectiveMarkerStraight: 兩層皆無 → 預設 true(defConn 未帶此鍵者, 如單獨掛載)', () => {
        expect(effectiveMarkerStraight({}, {})).toBe(true)
        expect(effectiveMarkerStraight(null, null)).toBe(true)
        expect(effectiveMarkerStraight({ markerStraight: 'false' }, { markerStraight: 'false' })).toBe(true)
        expect(effectiveMarkerStraight({ markerStraight: false }, {})).toBe(false)
    })
})

//a 右側 (100,20) → b 左側 (300,220)
const base = (extra = {}, conn = {}) => ({
    nodes: [
        { id: 'a', name: 'A', position: { x: 0, y: 0 }, width: 100, height: 40 },
        { id: 'b', name: 'B', position: { x: 300, y: 200 }, width: 100, height: 40 },
    ],
    conns: [{ id: 'e1', from: 'a', to: 'b', fromPosition: 'right', toPosition: 'left', markerTo: 'arrowclosed', markerToSize: 14, ...conn }],
    ...extra,
})
const mountFlow = (opt) => mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
const tick = async (w, n = 2) => {
    for (let i = 0; i < n; i++) await w.vm.$nextTick()
}
const visD = (w, id = 'e1') => w.find(`.vue-flow__edge[data-id="${id}"] path:not(.vue-flow__edge-interaction)`).attributes('d')
const labelXY = (w, id = 'e1') => {
    const f = w.find(`.vue-flow__edge[data-id="${id}"] foreignObject`)
    return { x: Number(f.attributes('x')) + 100, y: Number(f.attributes('y')) + 18 }
}
const P = { sourceX: 100, sourceY: 20, sourcePosition: 'right', targetX: 300, targetY: 220, targetPosition: 'left' }
const plain = getBezierPath(P).path
const straight14 = getBezierPath({ ...P, targetStraight: 14 * 10 / 12 }).path
//獨立於被測函式之判定(僅用路徑字串結構): 終點端取直長度 = size × 10 / 12 —— 以 getBezierPath 當期望值時, 忽略取直參數之版本兩邊皆不取直而比不出
const expectTailStraight = (d, size) => {
    expect(shape(d)).toBe('MCL')
    expect(cmds(d)[2].pts[0]).toEqual({ x: 300, y: 220 })
    expect(lastC(d).pts[2].x).toBeCloseTo(300 - size * 10 / 12, 9)
    expect(lastC(d).pts[2].y).toBe(220)
}

beforeEach(() => {
    document.elementFromPoint = () => null
})

describe('S1/S6 EdgeWrapper 接線(實際掛載 WFlowVue, 不用替身)', () => {
    test('未給任何設定: 預設取直, 長度 = 箭頭長度', async () => {
        const w = mountFlow(base())
        await tick(w)
        const d = visD(w)
        expect(d).not.toBe(plain)
        expect(d).toBe(straight14)
        expect(cmds(d).pop()).toEqual({ c: 'L', pts: [{ x: 300, y: 220 }] })
        expect(lastC(d).pts[2].x).toBeCloseTo(300 - 14 * 10 / 12, 9)
        //命中層與可見層同一路徑
        expect(w.find('.vue-flow__edge[data-id="e1"] path.vue-flow__edge-interaction').attributes('d')).toBe(d)
        w.destroy()
    })
    test('opt.defConnMarkerStraight=false 或 conn.markerStraight=false: 與加入前逐字相同', async () => {
        const w1 = mountFlow(base({ defConnMarkerStraight: false }))
        await tick(w1)
        expect(visD(w1)).toBe(plain)
        w1.destroy()
        const w2 = mountFlow(base({}, { markerStraight: false }))
        await tick(w2)
        expect(visD(w2)).toBe(plain)
        w2.destroy()
        const w3 = mountFlow(base({ defConnMarkerStraight: true }, { markerStraight: false }))
        await tick(w3)
        expect(visD(w3)).toBe(plain)
        w3.destroy()
    })
    test('conn.markerStraight=true 覆寫 opt false; 兩端皆有箭頭時兩端皆取直, 長度各依自己之尺寸', async () => {
        const w = mountFlow(base({ defConnMarkerStraight: false }, { markerStraight: true, markerFrom: 'arrow', markerFromSize: 24 }))
        await tick(w)
        const cs = cmds(visD(w))
        expect(cs[1]).toEqual({ c: 'L', pts: [{ x: 100 + 24 * 10 / 12, y: 20 }] }) //起點段 = 起點箭頭長度
        expect(cs[cs.length - 2].pts[2].x).toBeCloseTo(300 - 14 * 10 / 12, 9) //終點段 = 終點箭頭長度
        expect(cs[cs.length - 1]).toEqual({ c: 'L', pts: [{ x: 300, y: 220 }] })
        w.destroy()
    })
    test('預設之箭頭尺寸: 未給 markerToSize(10px)即取直 10×10/12; opt.defConnMarkerTo 給箭頭亦然', async () => {
        const w = mountFlow(base({ defConnMarkerTo: 'arrowclosed' }, { markerTo: undefined, markerToSize: undefined }))
        await tick(w)
        expectTailStraight(visD(w), 10)
        expect(visD(w)).toBe(getBezierPath({ ...P, targetStraight: 10 * 10 / 12 }).path)
        w.destroy()
    })
    test('S4 該端無箭頭不取直', async () => {
        const w = mountFlow(base({}, { markerTo: '' }))
        await tick(w)
        expect(visD(w)).toBe(plain)
        w.destroy()
    })
    test('S5 smoothstep / step / straight 之連線不受影響', async () => {
        for (const type of ['smoothstep', 'step', 'straight']) {
            const wOff = mountFlow(base({ defConnMarkerStraight: false }, { type }))
            const wOn = mountFlow(base({ defConnMarkerStraight: true }, { type }))
            await tick(wOn)
            await tick(wOff)
            expect(visD(wOn)).toBe(visD(wOff))
            wOff.destroy()
            wOn.destroy()
        }
    })
    test('標籤位置隨取直後之曲線段移動(與路徑函式一致)', async () => {
        const w = mountFlow(base({}, { name: 'lbl' }))
        await tick(w)
        const o = getBezierPath({ ...P, targetStraight: 14 * 10 / 12 })
        const got = labelXY(w)
        expect(got.x).toBeCloseTo(o.labelX, 6)
        expect(got.y).toBeCloseTo(o.labelY, 6)
        expect(Math.abs(o.labelX - getBezierPath(P).labelX)).toBeGreaterThan(1) //前提: 與未取直之位置確實不同
        w.destroy()
    })
    test('執行期改箭頭尺寸 / 拿掉箭頭 / 改開關: 路徑即時更新', async () => {
        const w = mountFlow(base())
        await tick(w)
        w.vm.conns[0].markerToSize = 24
        await tick(w)
        expectTailStraight(visD(w), 24)
        expect(visD(w)).toBe(getBezierPath({ ...P, targetStraight: 24 * 10 / 12 }).path)
        w.vm.conns[0].markerTo = ''
        await tick(w)
        expect(visD(w)).toBe(plain)
        w.vm.conns[0].markerTo = 'arrowclosed'
        w.vm.$set(w.vm.opt, 'defConnMarkerStraight', false)
        await tick(w)
        expect(visD(w)).toBe(plain)
        w.vm.$set(w.vm.conns[0], 'markerStraight', true)
        await tick(w)
        expectTailStraight(visD(w), 24)
        expect(visD(w)).toBe(getBezierPath({ ...P, targetStraight: 24 * 10 / 12 }).path)
        w.destroy()
    })
    test('CONN_SETTING_KEYS 不含 markerStraight: 設定更新入口拒收(表單未提供此欄)', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
        const w = mountFlow(base())
        await tick(w)
        w.vm.onConnSettingsUpdate({ conn: { id: 'e1' }, key: 'markerStraight', value: false })
        await tick(w)
        expect(w.vm.conns[0].markerStraight).toBeUndefined()
        expect(warn.mock.calls.some((c) => String(c[0]).indexOf('unknown field "markerStraight" rejected') >= 0)).toBe(true)
        w.destroy()
        warn.mockRestore()
    })
})

describe('S7 誤用之可觀察性(不靜默回退; 訊息不含傳入之值)', () => {
    const OPT_MSG = 'invalid opt.defConnMarkerStraight: must be a boolean, using default true'
    const CONN_MSG = 'invalid conn.markerStraight: must be a boolean, using opt.defConnMarkerStraight'
    const mine = (warn) => warn.mock.calls.map((c) => String(c[0])).filter((m) => m.indexOf('arkerStraight') >= 0)

    test('collectOptIssues: 非布林一則; 布林、undefined、null 無訊息; 訊息不含傳入之值', () => {
        for (const v of BAD) expect(collectOptIssues({ defConnMarkerStraight: v })).toEqual([OPT_MSG])
        for (const v of [true, false, undefined, null]) expect(collectOptIssues({ defConnMarkerStraight: v })).toEqual([])
        expect(collectOptIssues({ defConnMarkerStraight: 'zz-secret-zz' })[0].indexOf('zz-secret-zz')).toBe(-1)
    })
    test('掛載: opt 層無效 → console.warn 一次(帶前綴), 照預設取直', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
        const w = mountFlow(base({ defConnMarkerStraight: 'false' }))
        await tick(w)
        expect(mine(warn)).toEqual(['[w-flow-vue] ' + OPT_MSG])
        expect(visD(w)).toBe(straight14)
        w.destroy()
        warn.mockRestore()
    })
    test('掛載: conn 層無效 → 每實例一次(多條皆無效亦然), 該連線回退 opt 層', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
        const o = base({ defConnMarkerStraight: false }, { markerStraight: 'true' })
        o.conns.push({ id: 'e2', from: 'a', to: 'b', fromPosition: 'right', toPosition: 'left', markerTo: 'arrowclosed', markerToSize: 14, markerStraight: 1 })
        o.conns.push({ id: 'e3', from: 'a', to: 'b', fromPosition: 'right', toPosition: 'left', markerTo: 'arrowclosed', markerToSize: 14, markerStraight: null })
        const w = mountFlow(o)
        await tick(w)
        expect(mine(warn)).toEqual(['[w-flow-vue] ' + CONN_MSG])
        expect(visD(w, 'e1')).toBe(plain) //無效值回退 opt 層之 false(不當 true)
        expect(visD(w, 'e2')).toBe(plain)
        w.destroy()
        warn.mockRestore()
    })
    test('執行期改為無效值: 判定成立(正向證據)而同一則不再警告', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
        const o = base({}, { markerStraight: 'x' })
        o.conns.push({ id: 'e2', from: 'a', to: 'b', fromPosition: 'right', toPosition: 'left', markerStraight: true })
        const w = mountFlow(o)
        await tick(w)
        expect(mine(warn)).toHaveLength(1)
        const wrap = w.findAllComponents(EdgeWrapper).wrappers.find((c) => c.vm.conn.id === 'e2')
        expect(wrap.vm.markerStraightInvalid).toBe(false) //前提: 改前有效
        w.vm.conns[1].markerStraight = 'nope'
        await tick(w)
        expect(wrap.vm.markerStraightInvalid).toBe(true) //正向證據: 警告路徑之判定已成立
        expect(mine(warn)).toHaveLength(1) //每實例每則一次
        w.destroy()
        warn.mockRestore()
    })
    test('掛載: 全部有效之實例, 執行期首次改為無效值 → 當下告知一次, 再一筆無效亦不重複', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
        const o = base()
        o.conns.push({ id: 'e2', from: 'a', to: 'b', fromPosition: 'right', toPosition: 'left' })
        const w = mountFlow(o)
        await tick(w)
        expect(mine(warn)).toEqual([]) //前提: 掛載當下無誤用
        w.vm.$set(w.vm.conns[0], 'markerStraight', 'no')
        await tick(w)
        expect(mine(warn)).toEqual(['[w-flow-vue] ' + CONN_MSG]) //執行期改錯亦告知(非只掛載時)
        expect(visD(w)).toBe(straight14) //無效值回退 opt 層(預設取直)
        w.vm.$set(w.vm.conns[1], 'markerStraight', 0)
        await tick(w)
        expect(mine(warn)).toHaveLength(1) //每實例一次
        w.destroy()
        warn.mockRestore()
    })
    test('掛載: 有效值(布林 / null / 未給)不警告', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
        const o = base({ defConnMarkerStraight: false }, { markerStraight: true })
        o.conns.push({ id: 'e2', from: 'a', to: 'b', markerStraight: false })
        o.conns.push({ id: 'e3', from: 'b', to: 'a', markerStraight: null })
        const w = mountFlow(o)
        await tick(w)
        expect(mine(warn)).toEqual([])
        w.destroy()
        warn.mockRestore()
    })
    test('EdgeWrapper 單獨掛載(無 WFlowVue 提供之警告通道): 無效值不拋錯、照預設取直', async () => {
        const w = mount(EdgeWrapper, {
            propsData: {
                conn: { id: 'e', from: 'a', to: 'b', fromPosition: 'right', toPosition: 'left', markerTo: 'arrowclosed', markerToSize: 14, markerStraight: 'bad' },
                sourceNode: { id: 'a', position: { x: 0, y: 0 }, width: 100, height: 40 },
                targetNode: { id: 'b', position: { x: 300, y: 200 }, width: 100, height: 40 },
            },
        })
        expect(w.vm.markerStraightInvalid).toBe(true)
        expect(w.vm.pathData.path).toBe(straight14)
        w.destroy()
    })
})

describe('connStraightLens(EdgeWrapper 與繞線之上移判定共用; S1、S4、S6; 2026-12-10 變異檢查補案)', () => {
    test('開啟時各端 = 該端箭頭長度(size × 10 / 12), 無箭頭之端 0; 關閉時(conn 或 opt 層)兩端皆 0', () => {
        const arrows = { markerFrom: 'arrow', markerFromSize: 24, markerTo: 'arrowclosed', markerToSize: 12 }
        expect(connStraightLens(arrows, {})).toEqual({ from: 20, to: 10 })
        expect(connStraightLens({ ...arrows, markerStraight: false }, {})).toEqual({ from: 0, to: 0 })
        expect(connStraightLens({ markerFrom: 'arrow', markerFromSize: 24 }, { markerStraight: false })).toEqual({ from: 0, to: 0 })
        expect(connStraightLens({ markerTo: '' }, {})).toEqual({ from: 0, to: 0 })
    })
})
