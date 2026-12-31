/**
 * 極大座標之輸出(規則帳本 R14.8)。
 *
 * 規格:
 * L1 四種線型於任何有限座標(至 Number.MAX_VALUE)、任何方位、有無轉折點, 路徑字串與標籤位置皆不含 Infinity、NaN。
 * L2 路徑與裁切之計算以 ±1e30 為座標之上限; 在此之內者不受影響(路徑仍起訖於給定之座標)。
 * L3 框頭裁切: 洞、保留矩形、大矩形、範圍與曲線伸出量皆為有限值。
 * L4 不改寫傳入之轉折點。
 */
import { getPathFunction, getPathPolyline } from '../src/js/edgePath.mjs'
import { calculateStepPoints } from '../src/js/stepRouting.mjs'
import { frameControlHoles, holePath, frameClipLayers, frameClipExtent, frameClipCurvePad, clipBoundOf } from '../src/js/subflowScene.mjs'
import { limitCoord, COORD_LIMIT } from '../src/js/dataFields.mjs'

const TYPES = ['bezier', 'straight', 'step', 'smoothstep']
const SIDES = ['top', 'right', 'bottom', 'left']
const BIG = [1e29, 1e31, 1e154, 1e200, 1e308, Number.MAX_VALUE]
const BADTEXT = /Infinity|NaN|undefined/

describe('L1 路徑', () => {
    //端點之相對位置: 同號、異號、單軸
    const ENDS = [(b) => [0, 0, b, b], (b) => [-b, -b, b, b], (b) => [b, 0, -b, 0], (b) => [0, b, 0, -b], (b) => [b, b, b, b]]
    test.each(TYPES)('%s: 大小 × 端點 × 方位 × 轉折點', (type) => {
        const fn = getPathFunction(type)
        const bad = []
        let n = 0
        for (const b of BIG) {
            for (const mk of ENDS) {
                const [sourceX, sourceY, targetX, targetY] = mk(b)
                for (const sourcePosition of SIDES) {
                    for (const targetPosition of SIDES) {
                        for (const points of [undefined, [[b, -b], { x: -b, y: b }]]) {
                            const nodes = [{ id: 'a', position: { x: sourceX, y: sourceY }, width: b, height: 40 }, { id: 'b', position: { x: targetX, y: targetY }, width: 100, height: b }]
                            const p = { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, points, sourceStraight: 10, targetStraight: 10, allNodes: nodes, nodeInternals: new Map(), offset: 24 }
                            const r = fn(p)
                            n++
                            const poly = getPathPolyline(type, p)
                            const ok = !BADTEXT.test(r.path) && isFinite(r.labelX) && isFinite(r.labelY) && poly.every(q => isFinite(q.x) && isFinite(q.y))
                            if (!ok) bad.push([b, sourcePosition, targetPosition, !!points, r.path.slice(0, 80)])
                        }
                    }
                }
            }
        }
        expect(bad).toEqual([])
        expect(n).toBe(6 * 5 * 16 * 2)
    })
    test('bezier 之彎度極大者', () => {
        for (const curvature of [1e200, 1e308]) {
            const r = getPathFunction('bezier')({ sourceX: 0, sourceY: 0, targetX: 1e200, targetY: 5, sourcePosition: 'right', targetPosition: 'left', curvature })
            expect(BADTEXT.test(r.path)).toBe(false)
        }
    })
    test('折線之折點(calculateStepPoints)', () => {
        for (const b of BIG) {
            for (const [sp, tp] of [['right', 'left'], ['top', 'bottom'], ['left', 'left']]) {
                const pts = calculateStepPoints(-b, -b, sp, b, b, tp, b, [], new Map())
                expect(pts.length).toBeGreaterThan(1)
                expect(pts.every(p => isFinite(p.x) && isFinite(p.y))).toBe(true)
            }
        }
    })
    //兩端皆逾上限者夾成同一點, 而出線段(offset)於此大小已不可分辨, 折點只剩一點: 仍須有起迄兩點之路徑
    test.each(TYPES)('%s: 兩端夾成同一點', (type) => {
        const fn = getPathFunction(type)
        for (const [sx, sy, tx, ty] of [[1e308, 1e308, 1e308, 1e155], [-1e308, 1e155, -1e31, 1e308], [1e308, 1e308, 1e308, 1e308], [1e30, 1e30, 1e30, 1e30]]) {
            for (const sourcePosition of SIDES) {
                for (const targetPosition of SIDES) {
                    for (const points of [undefined, [[sx, sy]]]) {
                        const r = fn({ sourceX: sx, sourceY: sy, targetX: tx, targetY: ty, sourcePosition, targetPosition, points })
                        expect(BADTEXT.test(r.path)).toBe(false)
                        expect(r.path.match(/[MLCQ]/g).length).toBeGreaterThan(1)
                        expect([r.labelX, r.labelY]).toEqual([Math.sign(sx) * 1e30, 1e30])
                    }
                }
            }
        }
    })
    //寬或高趨近 0 之節點: 只有一軸之轉折點溢位, 另一軸仍為有限值
    test.each([
        ['寬趨近 0', 1e-320, 40, 'top', 'top', 3, 20],
        ['寬趨近 0 而迄端在右', 1e-320, 40, 'top', 'right', 3, 20],
        ['高趨近 0', 40, 1e-320, 'right', 'top', 20, 3],
        ['高趨近 0 而迄端在右', 40, 1e-320, 'right', 'right', 20, 3],
    ])('折線之折點: 起點之節點%s', (what, width, height, sp, tp, x, y) => {
        const nodes = [{ id: 'a', position: { x: 0, y: 0 }, width, height }, { id: 'b', position: { x: 300, y: 200 }, width: 100, height: 40 }]
        const pts = calculateStepPoints(x, y, sp, 300, 220, tp, 24, nodes, new Map())
        expect(pts.filter(p => !isFinite(p.x) || !isFinite(p.y))).toEqual([])
        expect([pts[0], pts[pts.length - 1]]).toEqual([{ x, y }, { x: 300, y: 220 }])
    })
})

describe('L2 上限', () => {
    test('limitCoord 之值表', () => {
        expect(COORD_LIMIT).toBe(1e30)
        expect([1e30, -1e30, 1.1e30, -1.1e30, Infinity, -Infinity, NaN, 0, 12.5].map(limitCoord)).toEqual([1e30, -1e30, 1e30, -1e30, 1e30, -1e30, 0, 0, 12.5])
    })
    test.each(TYPES)('%s: 1e29 以內之端點照給定者', (type) => {
        for (const b of [1, 1e6, 1e15, 1e29]) {
            const r = getPathFunction(type)({ sourceX: -b, sourceY: 0, targetX: b, targetY: b, sourcePosition: 'right', targetPosition: 'left', allNodes: [], nodeInternals: new Map(), offset: 24 })
            const nums = r.path.match(/-?\d+(\.\d+)?(e[+-]?\d+)?/g).map(Number)
            expect(nums.slice(0, 2)).toEqual([-b, 0])
            expect(nums.slice(-2)).toEqual([b, b])
        }
    })
    test('超過者以上限計: 直線之端點', () => {
        expect(getPathFunction('straight')({ sourceX: -1e200, sourceY: 0, targetX: 1e200, targetY: 7 }).path).toBe(getPathFunction('straight')({ sourceX: -1e30, sourceY: 0, targetX: 1e30, targetY: 7 }).path)
    })
})

describe('L3 裁切', () => {
    const ctl = { expand: 'top-left', shift: 0, gear: 'bottom-right' }
    test.each(BIG)('座標 %s', (b) => {
        const frames = new Map([
            ['A', { layer: 1, x: -b, y: -b, width: b, height: b, headHeight: 30 }],
            ['B', { layer: 2, x: b, y: b, width: b, height: b, headHeight: 30 }],
            ['C', { layer: 2, x: -b, y: -b, width: 100, height: 100, headHeight: 30 }],
        ])
        for (const [, f] of frames) {
            for (const h of frameControlHoles(f, ctl)) expect(BADTEXT.test(holePath(h))).toBe(false)
        }
        const extent = frameClipExtent(frames, [[], [{ id: 'e', points: [[b, b], { x: -b, y: b }] }]], [{ x: b, y: b, w: b, h: b }])
        expect(isFinite(extent)).toBe(true)
        const bound = clipBoundOf(extent)
        expect(isFinite(bound)).toBe(true)
        expect(bound).toBeGreaterThanOrEqual(1e6)
        for (const B of [bound, b, Infinity]) {
            const L = frameClipLayers(frames, () => ctl, 2, { bound: B })
            for (const gs of L) {
                for (const g of (gs || [])) {
                    expect(BADTEXT.test(g.d)).toBe(false)
                    expect(g.keep.every(r => [r.x, r.y, r.w, r.h].every(isFinite))).toBe(true)
                }
            }
        }
    })
    test('曲線之伸出量不為 Infinity', () => {
        const conns = [[], [{ id: 'e', from: 'a', to: 'b', type: 'bezier', curvature: 0.5 }]]
        for (const b of BIG) {
            const pad = frameClipCurvePad(conns, id => (id === 'a' ? { x: -b, y: 0, w: 100, h: 40 } : { x: b, y: 0, w: 100, h: 40 }))
            expect(isFinite(pad)).toBe(true)
        }
    })
    test('一般座標之大矩形: 範圍小者 ±10⁶, 逾 5 × 10⁵ 者為兩倍', () => {
        expect([0, 100, 5e5, 6e5, 1e9].map(clipBoundOf)).toEqual([1e6, 1e6, 1e6, 1.2e6, 2e9])
    })
    //給定之半寬: 大於 0 者照給定, 其餘取預設之 10⁶
    test.each([[1, 1], [0.5, 0.5], [3e6, 3e6], [0, 1e6], [-5, 1e6], [undefined, 1e6], ['x', 1e6]])('大矩形之半寬: 給 %s 得 %s', (bound, want) => {
        const frames = new Map([['A', { layer: 1, x: 0, y: 0, width: 300, height: 200, headHeight: 30 }]])
        const L = frameClipLayers(frames, () => ctl, 1, { bound })
        expect(L[1].length).toBeGreaterThan(0)
        for (const g of L[1]) expect(g.d.startsWith(`M ${-want},${-want} H ${want} V ${want} H ${-want} Z`)).toBe(true)
    })
})

describe('L4 不改寫傳入之轉折點', () => {
    test.each(TYPES)('%s', (type) => {
        const points = [[1e200, 5], { x: -1e300, y: 7 }]
        const was = JSON.stringify(points)
        getPathFunction(type)({ sourceX: 0, sourceY: 0, targetX: 100, targetY: 100, points })
        expect(JSON.stringify(points)).toBe(was)
    })
})
