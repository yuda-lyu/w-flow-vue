/**
 * 框頭與四角鈕在同層連線之上(spec/流程_互動契約.md §17.6 第 3 項、§17.8 結構守門; Gitea #325)。
 *
 * 規格(每案之斷言註解標明對應之節):
 * F1 §17.6 洞之幾何: 框頭為外框盒之上緣至框頭之下緣(含框線 1.5)、頂角圓角 10; 四角鈕之洞為圓, 圓心距外框盒之角各 4.5
 *    (框線 1.5 + 錨點外凸 −8 + 鈕半徑 11), 半徑 12(鈕半徑 11 + 框線取整之餘裕 1), 同角讓位時沿水平邊內移 26; 齒輪只在可見時。
 *    預期值以數字另行算出, 不沿用實作之算式; 並驗與 NodeWrapper 之樣式常數同源(CSS 之 −8px、圓角 10px、框線 1.5px)。
 * F2 §17.6 各層之裁切: 第 k 層只含圖層 ≤ k 之框之洞; 同一組之洞互不重疊(evenodd 之重疊會互相抵消); 較高之框
 *    (f.layer < g.layer ≤ k)蓋住之範圍保留(連線畫在 g 之框身之上), 只取與該組之洞相交者, 為圓角矩形(圓角之外照挖);
 *    未回報(未渲染)之框無洞; 大矩形 ±10⁶, 場景逾 ±5 × 10⁵ 時放大, 另加曲線之控制點之伸出。
 * F3 §17.6 元件: 展開之框之 NodeWrapper 回報四角鈕; 第 k ≥ 1 層之連線容器之 clip-path 指向同一 svg 內之 <clipPath>, 串接至末個;
 *    齒輪隨 hover 出現與消失; 收合後無 <clipPath>; 回報表之鍵為 'f:' + id(id 為 '_isVue' 等 Vue 之內部欄位名亦可;
 *    未回報之框之 id 為 'constructor' 等 Object.prototype 之成員名時無洞)。
 * F4 §17.8 結構守門(#325): 無階層時圖台內無 <clipPath>、連線容器只有一個且無 style 屬性, 節點根之 style 不含 clip-path、
 *    不回報四角鈕。
 * F5 §17.6 z 值之相對次序: 第 k 層之框身 < 外框 < 連線 < 節點 < 第 k + 1 層之框身; 第 0 層不設 z。
 */
import fs from 'fs'
import path from 'path'
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import NodeWrapper from '../src/components/nodes/NodeWrapper.vue'
import EdgeRenderer from '../src/components/edges/EdgeRenderer.vue'
//本輪新增之具名匯出以命名空間取得: 修正前之版本上缺匯出之案以斷言失敗(不在載入時崩潰)
import * as SS from '../src/js/subflowScene.mjs'

//框 A(E2E-074~079 同一場景): x 300、y 110, 356 × 128, 框頭 32
const FA = { layer: 1, x: 300, y: 110, width: 356, height: 128, headHeight: 32 }
const fn = (name) => {
    const f = SS[name]
    if (typeof f !== 'function') throw new Error(`subflowScene 無 ${name}(修正前)`)
    return f
}
const holesOf = (f, controls) => fn('frameControlHoles')(f, controls)
const circles = (hs) => hs.filter(h => h.kind !== 'head').map(h => [h.kind, h.cx, h.cy, h.r])

describe('F1 洞之幾何(§17.6)', () => {
    test('框頭: x 300..656、y 110..143.5(框線 1.5 + 框頭 32)、頂角圓角 10; 其路徑字串', () => {
        const hs = holesOf(FA, { expand: null, shift: 0, gear: null })
        expect(hs.length).toBe(1)
        expect(hs[0]).toEqual({ kind: 'head', x: 300, y: 110, w: 356, h: 33.5, r: 10 })
        expect(fn('holePath')(hs[0])).toBe('M 300,120 A 10,10 0 0 1 310,110 H 646 A 10,10 0 0 1 656,120 V 143.5 H 300 Z')
    })
    test('展開/收合鈕之四角: 圓心距外框盒之角各 4.5, 洞之半徑 12(鈕 11 + 1)', () => {
        //預期值: 角 ± (1.5 − 8 + 11)
        const want = {
            'top-left': [304.5, 114.5],
            'top-right': [651.5, 114.5],
            'bottom-left': [304.5, 233.5],
            'bottom-right': [651.5, 233.5],
        }
        for (const [corner, [cx, cy]] of Object.entries(want)) {
            expect(circles(holesOf(FA, { expand: corner, shift: 0, gear: null }))).toEqual([['expand', cx, cy, 12]])
        }
    })
    //§17.6: 框線 1.5 於 DPR 1 畫為 1px, 鈕自框線內緣定位, 圓心各軸近角 0.5(角 ± (1 − 8 + 11) = 4); 洞須涵蓋取整前後之整顆鈕
    test('框線取整之餘裕: holePad 為 1; 取整後之鈕(圓心距角各 4、半徑 11)整顆在洞內; 只加 0.5 不足(前提)', () => {
        expect(SS.FRAME_CLIP.holePad).toBe(1)
        const snapped = {
            'top-left': [304, 114],
            'top-right': [652, 114],
            'bottom-left': [304, 234],
            'bottom-right': [652, 234],
        }
        for (const [corner, [sx, sy]] of Object.entries(snapped)) {
            for (const gearToo of [false, true]) {
                const hs = holesOf(FA, { expand: gearToo ? null : corner, shift: 0, gear: gearToo ? corner : null })
                const h = hs.find(x => x.kind !== 'head')
                let far = 0
                for (let i = 0; i < 360; i++) {
                    const a = (i * Math.PI) / 180
                    const p = { x: sx + 11 * Math.cos(a), y: sy + 11 * Math.sin(a) }
                    expect(inHole(h, p)).toBe(true)
                    far = Math.max(far, Math.hypot(p.x - h.cx, p.y - h.cy))
                }
                //前提: 取整後之鈕之最遠點距宣告之圓心逾 11.5(半徑只加框線之小數部分 0.5 時漏出)
                expect(far).toBeGreaterThan(11.5)
            }
        }
    })
    test('同角讓位: 沿水平邊內移 26(左角往右、右角往左)', () => {
        const want = {
            'top-left': [330.5, 114.5],
            'top-right': [625.5, 114.5],
            'bottom-left': [330.5, 233.5],
            'bottom-right': [625.5, 233.5],
        }
        for (const [corner, [cx, cy]] of Object.entries(want)) {
            expect(circles(holesOf(FA, { expand: corner, shift: 26, gear: corner }))).toEqual([['expand', cx, cy, 12], ['gear', corner.indexOf('left') > 0 ? 304.5 : 651.5, cy, 12]])
        }
    })
    test('齒輪只在回報可見時有洞; 圓之路徑字串', () => {
        expect(circles(holesOf(FA, { expand: 'top-left', shift: 0, gear: null }))).toEqual([['expand', 304.5, 114.5, 12]])
        const hs = holesOf(FA, { expand: null, shift: 0, gear: 'top-right' })
        expect(circles(hs)).toEqual([['gear', 651.5, 114.5, 12]])
        expect(fn('holePath')(hs.find(h => h.kind === 'gear'))).toBe('M 639.5,114.5 A 12,12 0 1 0 663.5,114.5 A 12,12 0 1 0 639.5,114.5 Z')
    })
    //§17.6: 讓位量由 NodeWrapper 回報(0 或 26); 非有限數者以 0 計
    test('讓位量非有限數者(未給、NaN、±Infinity、非數字字串)以 0 計', () => {
        for (const shift of [undefined, NaN, Infinity, -Infinity, 'x']) {
            expect([shift, circles(holesOf(FA, { expand: 'top-left', shift, gear: null }))]).toEqual([shift, [['expand', 304.5, 114.5, 12]]])
            expect([shift, circles(holesOf(FA, { expand: 'bottom-right', shift, gear: null }))]).toEqual([shift, [['expand', 651.5, 233.5, 12]]])
        }
    })
    test('與 NodeWrapper 之樣式常數同源: 框線 1.5、外徑 22、錨點 −8、圓角 10', () => {
        expect(SS.SUBFLOW_LAYOUT.frameBorder).toBe(1.5)
        expect(SS.SUBFLOW_LAYOUT.frameRadius).toBe(10)
        expect(SS.CORNER_BUTTON.size).toBe(22)
        expect(SS.CORNER_BUTTON.anchor).toBe(8)
        //NodeWrapper 之 CSS 只能寫字面值: 齒輪錨點之四角皆 −8px(= −anchor)
        const src = fs.readFileSync(path.join(__dirname, '../src/components/nodes/NodeWrapper.vue'), 'utf8').replace(/\r\n/g, '\n')
        for (const [c, v, h] of [['top-right', 'top', 'right'], ['top-left', 'top', 'left'], ['bottom-right', 'bottom', 'right'], ['bottom-left', 'bottom', 'left']]) {
            const m = new RegExp(`\\.vue-flow__node-settings-anchor--${c} \\{([^}]*)\\}`).exec(src)
            expect(m).toBeTruthy()
            expect(m[1]).toContain(`${v}: -${SS.CORNER_BUTTON.anchor}px;`)
            expect(m[1]).toContain(`${h}: -${SS.CORNER_BUTTON.anchor}px;`)
        }
        //齒輪本體 20 + 框線各 1 = 外徑 22
        const g = /\.vue-flow__node-settings \{([^}]*)\}/.exec(src)
        expect(g[1]).toContain('width: 20px;')
        expect(g[1]).toContain('border: 1px solid')
    })
})

//以結構化之洞判定某點是否被裁掉(獨立之判定: 圓以距離、框頭以矩形扣除頂角外之區)
const inHole = (h, p) => {
    if (h.kind === 'head') {
        if (p.x < h.x || p.x > h.x + h.w || p.y < h.y || p.y > h.y + h.h) return false
        for (const cx of [h.x + h.r, h.x + h.w - h.r]) {
            const outCorner = (cx === h.x + h.r ? p.x < cx : p.x > cx) && p.y < h.y + h.r
            if (outCorner && Math.hypot(p.x - cx, p.y - (h.y + h.r)) > h.r) return false
        }
        return true
    }
    return Math.hypot(p.x - h.cx, p.y - h.cy) <= h.r
}
//圓角矩形(r 未給為直角): 矩形內, 且在四角之圓角區者距該角之圓心 ≤ r
const inRect = (r, p) => {
    if (p.x < r.x || p.x > r.x + r.w || p.y < r.y || p.y > r.y + r.h) return false
    const rr = Number(r.r) || 0
    const cx = p.x < r.x + rr ? r.x + rr : (p.x > r.x + r.w - rr ? r.x + r.w - rr : null)
    const cy = p.y < r.y + rr ? r.y + rr : (p.y > r.y + r.h - rr ? r.y + r.h - rr : null)
    return cx === null || cy === null || Math.hypot(p.x - cx, p.y - cy) <= rr
}
//可見 = 每一組皆(不在其洞內 或 在其保留矩形內)
const visibleAt = (groups, p) => (groups || []).every(g => !g.holes.some(h => inHole(h, p)) || g.keep.some(r => inRect(r, p)))
const bboxOfHole = (h) => (h.kind === 'head' ? { x: h.x, y: h.y, w: h.w, h: h.h } : { x: h.cx - h.r, y: h.cy - h.r, w: 2 * h.r, h: 2 * h.r })
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

describe('F2 各層之裁切(§17.6)', () => {
    const clips = (frames, controls, layerCount, opts) => fn('frameClipLayers')(frames, (id) => controls[id] || null, layerCount, opts)
    const F1 = { layer: 1, x: 0, y: 0, width: 400, height: 200, headHeight: 32 }
    //F2 為 F1 內之框(圖層 2), 被拖到 F1 之框頭之上: 框頭 y −40..−6.5, 框身 −6.5..110
    const F2 = { layer: 2, x: 50, y: -40, width: 300, height: 150, headHeight: 32 }
    const ctl = { F1: { expand: 'top-left', shift: 0, gear: 'top-right' }, F2: { expand: 'top-left', shift: 0, gear: null } }
    const frames = () => new Map([['F1', F1], ['F2', F2]])
    test('第 0 層無裁切; 第 1 層只含 F1 之洞; 第 2 層含 F1 與 F2 之洞', () => {
        const L = clips(frames(), ctl, 2)
        expect(L.length).toBe(3)
        expect(L[0]).toBeNull()
        const ids = (gs) => [...new Set(gs.flatMap(g => g.holes.map(h => h.frameId)))].sort()
        expect(ids(L[1])).toEqual(['F1'])
        expect(ids(L[2])).toEqual(['F1', 'F2'])
    })
    test('同一組之洞互不重疊(框頭與其同角之鈕分組)', () => {
        const L = clips(frames(), ctl, 2)
        for (const gs of [L[1], L[2]]) {
            for (const g of gs) {
                for (let i = 0; i < g.holes.length; i++) {
                    for (let j = i + 1; j < g.holes.length; j++) expect(overlap(bboxOfHole(g.holes[i]), bboxOfHole(g.holes[j]))).toBe(false)
                }
            }
        }
        //前提: F1 之框頭與左上之鈕確實重疊(否則本案無鑑別力)
        const hs = holesOf(F1, ctl.F1)
        expect(overlap(bboxOfHole(hs.find(h => h.kind === 'head')), bboxOfHole(hs.find(h => h.kind === 'expand')))).toBe(true)
    })
    test('可見性: 框頭與鈕內裁掉、框身上照畫; 第 2 層於 F2 之框身蓋住 F1 框頭之處保留, F2 之框頭仍裁掉', () => {
        const L = clips(frames(), ctl, 2)
        //第 1 層: F1 框頭內(右段, 不在 F2 之下)裁掉, F1 框身照畫, 鈕內裁掉, 框外照畫
        expect(visibleAt(L[1], { x: 380, y: 20 })).toBe(false)
        expect(visibleAt(L[1], { x: 380, y: 150 })).toBe(true)
        expect(visibleAt(L[1], { x: 4.5, y: 4.5 })).toBe(false)
        expect(visibleAt(L[1], { x: 395.5, y: 4.5 })).toBe(false) //齒輪(右上)
        expect(visibleAt(L[1], { x: 500, y: 20 })).toBe(true)
        //頂角圓角之外(框外框盒之左上角)不裁: (0.5, 0.5) 在圓角外但在左上鈕之圓內 → 以鈕為準裁掉; 改取右上角之圓角外且不在齒輪圓內者
        expect(visibleAt(L[1], { x: 380, y: 0.3 })).toBe(false) //框頭上緣(圓角之內側)
        //第 2 層: (200, 20) 在 F1 框頭內且在 F2 框身上 → 保留(連線畫在 F2 框身之上)
        expect(visibleAt(L[2], { x: 200, y: 20 })).toBe(true)
        //(380, 20) 在 F1 框頭內而不在 F2 上 → 裁掉
        expect(visibleAt(L[2], { x: 380, y: 20 })).toBe(false)
        //(200, −20) 在 F2 之框頭內 → 裁掉
        expect(visibleAt(L[2], { x: 200, y: -20 })).toBe(false)
        //第 1 層之 F1 洞不保留 F2(F2 之圖層 2 > 1, 本在第 1 層之容器之上)
        expect(L[1].every(g => g.keep.length === 0)).toBe(true)
    })
    test('頂角圓角之外不裁(框外框盒之角落而非框頭)', () => {
        //只有框頭(無鈕)之框: 右上角 (399.5, 0.5) 在圓角之外
        const L = clips(new Map([['F1', F1]]), { F1: { expand: null, shift: 0, gear: null } }, 1)
        expect(visibleAt(L[1], { x: 399.5, y: 0.5 })).toBe(true)
        expect(visibleAt(L[1], { x: 393, y: 7 })).toBe(false)
    })
    test('未回報四角鈕(未渲染)之框無洞; 無洞之層為 null', () => {
        const L = clips(frames(), { F2: ctl.F2 }, 2)
        expect(L[1]).toBeNull()
        expect(L[2].flatMap(g => g.holes.map(h => h.frameId))).not.toContain('F1')
    })
    test('路徑字串: 大矩形 ±10⁶ 接各洞之路徑; 保留矩形', () => {
        const L = clips(frames(), ctl, 2)
        for (const gs of [L[1], L[2]]) {
            for (const g of gs) {
                expect(g.d).toBe(['M -1000000,-1000000 H 1000000 V 1000000 H -1000000 Z', ...g.holes.map(h => fn('holePath')(h))].join(' '))
            }
        }
        //F1 之兩組: 框頭之組與 F2 相交 → 保留 F2 之圓角矩形(r 10); 圓鈕之組(左上 x −7.5..16.5、右上 383.5..407.5)不與 F2(x 50..350)相交 → 不保留
        const k2 = L[2].filter(g => g.holes.some(h => h.frameId === 'F1'))
        expect(k2.length).toBe(2)
        //(不需保留者可與他框同組, 2026-12-31 起; 故以 F1 自己之洞判定)
        for (const g of k2) expect(g.keep).toEqual(g.holes.some(h => h.frameId === 'F1' && h.kind === 'head') ? [{ x: 50, y: -40, w: 300, h: 150, r: 10 }] : [])
    })
    test('保留之框只取與該組之洞相交者(不隨框數之乘積增長); 保留為圓角矩形, 其圓角之外照挖', () => {
        //F3(圖層 2)之左上角在 F1 之框頭內; G0..G4(圖層 2)在 F1 之框身(y 120..180), 不與 F1 之任何洞相交
        const F3 = { layer: 2, x: 100, y: 10, width: 100, height: 100, headHeight: 5 }
        const none = { expand: null, shift: 0, gear: null }
        const fr = new Map([['F1', F1], ['F3', F3]])
        const c = { F1: ctl.F1, F3: none }
        for (let i = 0; i < 5; i++) {
            fr.set('G' + i, { layer: 2, x: 30 + i * 70, y: 120, width: 60, height: 60, headHeight: 5 })
            c['G' + i] = none
        }
        const L = clips(fr, c, 2)
        const ofF1 = L[2].filter(g => g.holes.some(h => h.frameId === 'F1'))
        expect(ofF1.length).toBe(2)
        for (const g of ofF1) expect(g.keep).toEqual(g.holes.some(h => h.frameId === 'F1' && h.kind === 'head') ? [{ x: 100, y: 10, w: 100, h: 100, r: 10 }] : [])
        //各組之保留皆只來自與其洞相交之框
        for (const g of L[2]) {
            for (const r of g.keep) expect(g.holes.some(h => overlap(bboxOfHole(h), r))).toBe(true)
        }
        //圓角: (100.6, 10.6) 在 F3 之矩形內而在其左上圓角之外、在 F1 之框頭內 → 照挖(F1 之框頭露出於 F3 之圓角外)
        const p = { x: 100.6, y: 10.6 }
        expect(inRect({ x: 100, y: 10, w: 100, h: 100 }, p)).toBe(true) //前提: 直角矩形會保留之
        expect(inHole(holesOf(F1, ctl.F1).find(h => h.kind === 'head'), p)).toBe(true)
        expect(visibleAt(L[2], p)).toBe(false)
        //(150, 25): F1 之框頭內、F3 之框身上 → 照畫
        expect(visibleAt(L[2], { x: 150, y: 25 })).toBe(true)
    })
    //§17.6: 相交 = 洞之外接盒(框頭為其矩形、圓鈕為 2r × 2r)與 g 之矩形之內部重疊; 只相切者(重疊面積為零)對裁切無作用, 不保留
    test('保留之判定: 與洞之外接盒只相切(四邊)者不保留, 重疊 0.5 者保留; 圓鈕之外接盒為 2r × 2r', () => {
        //FA 之洞: 框頭盒 x 300..656、y 110..143.5; 收合鈕(左上)圓心 (304.5, 114.5)、r 12 → 外接盒 x 292.5..316.5、y 102.5..126.5
        const keepOf = (g) => {
            const fr = new Map([['A', FA], ['G', { layer: 2, headHeight: 5, ...g }]])
            const c = { A: { expand: 'top-left', shift: 0, gear: null }, G: { expand: null, shift: 0, gear: null } }
            const gs = clips(fr, c, 2)[2].filter(e => e.holes[0].frameId === 'A')
            const n = (kind) => gs.find(e => e.holes.some(h => h.kind === kind)).keep.length
            return [n('head'), n('expand')]
        }
        //[相切於何處, 相切之 G, 重疊 0.5 之 G, 重疊時之(框頭之組, 圓鈕之組)保留數]
        const cases = [
            ['框頭盒之左緣', { x: 200, y: 130, width: 100, height: 70 }, { x: 200, y: 130, width: 100.5, height: 70 }, [1, 0]],
            ['框頭盒之右緣', { x: 656, y: 130, width: 100, height: 70 }, { x: 655.5, y: 130, width: 100, height: 70 }, [1, 0]],
            ['框頭盒之上緣', { x: 400, y: 40, width: 100, height: 70 }, { x: 400, y: 40, width: 100, height: 70.5 }, [1, 0]],
            ['框頭盒之下緣', { x: 400, y: 143.5, width: 100, height: 60 }, { x: 400, y: 143, width: 100, height: 60 }, [1, 0]],
            ['圓鈕外接盒之右緣', { x: 316.5, y: 60, width: 30, height: 50 }, { x: 316, y: 60, width: 30, height: 50 }, [0, 1]],
            ['圓鈕外接盒之下緣', { x: 280, y: 126.5, width: 19, height: 50 }, { x: 280, y: 126, width: 19, height: 50 }, [0, 1]],
        ]
        for (const [where, touch, lap, want] of cases) {
            expect([where, keepOf(touch)]).toEqual([where, [0, 0]])
            expect([where, keepOf(lap)]).toEqual([where, want])
        }
    })
    //§17.6(frameClipLayers): 長為圖層數 + 1(圖層數非有限或 < 0 以 0 計); 無 frames 或 controlsOf 非函數時各層皆 null;
    //大矩形之半邊長只取正數(否則 10⁶); 圖層不 ≥ 1 之框不開洞; 框之列舉順序不影響結果
    test('輸入之邊界: 長度、無效之 frames/controlsOf/bound/圖層、框之列舉順序', () => {
        const FL = fn('frameClipLayers')
        const co = (id) => ctl[id] || null
        expect(FL(new Map(), co, 2)).toEqual([null, null, null]) //無框: 各層皆佔位
        for (const n of [0, -3, NaN, undefined, 'x']) expect([n, FL(frames(), co, n)]).toEqual([n, [null]])
        expect(FL(null, co, 2)).toEqual([null, null, null])
        expect(FL(frames(), null, 2)).toEqual([null, null, null])
        const big = 'M -1000000,-1000000 H 1000000 V 1000000 H -1000000 Z'
        for (const bound of [0, -5, 'x', null]) expect([bound, FL(frames(), co, 1, { bound })[1][0].d.indexOf(big)]).toEqual([bound, 0])
        for (const layer of [undefined, 0, NaN, 0.5, -1]) expect([layer, FL(new Map([['F1', { ...F1, layer }]]), co, 2)]).toEqual([layer, [null, null, null]])
        //圖層高者先列舉: 結果與依圖層遞增列舉者相同(第 1 層仍含 F1 之洞)
        const desc = clips(new Map([['F2', F2], ['F1', F1]]), ctl, 2)
        expect(desc[1]).not.toBeNull()
        expect(desc).toEqual(clips(frames(), ctl, 2))
    })
    //§17.6: 曲線之控制點距端點 max(兩端距 × curvature, 25)(edgePath), 曲線與標籤皆在凸包內; 兩端距以兩端矩形之最遠角距為上界
    test('曲線之伸出: 第 k ≥ 1 層 curvature > 0 者取 max(curvature × 最遠角距, 25)之最大者; 第 0 層、未給、非正、非有限、查無矩形者不計', () => {
        const pad = fn('frameClipCurvePad')
        const R = { a: { x: 0, y: 0, w: 100, h: 40 }, b: { x: 400, y: 100, w: 100, h: 40 }, c: { x: -50, y: 0, w: 10, h: 10 } }
        const rectOf = (id) => R[id] || null
        //a↔b 之最遠角距: dx = max(|100 − 400|, |500 − 0|) = 500, dy = max(|40 − 100|, |140 − 0|) = 140
        const ab = Math.hypot(500, 140)
        //c↔b: dx = max(|−40 − 400|, |500 + 50|) = 550, dy = max(|10 − 100|, |140 − 0|) = 140
        const cb = Math.hypot(550, 140)
        expect(pad([[], [{ from: 'a', to: 'b', curvature: 2 }]], rectOf)).toBeCloseTo(2 * ab, 9)
        expect(pad([[], [{ from: 'a', to: 'b', curvature: '2' }]], rectOf)).toBeCloseTo(2 * ab, 9) //edgePath 以乘法用之, 數字字串同值
        expect(pad([[], [{ from: 'b', to: 'a', curvature: 2 }]], rectOf)).toBeCloseTo(2 * ab, 9) //方向無關
        expect(pad([[{ from: 'a', to: 'b', curvature: 50 }]], rectOf)).toBe(0) //第 0 層
        expect(pad([[], [{ from: 'a', to: 'b', curvature: 0.01 }]], rectOf)).toBe(25) //下限 25
        for (const cv of [undefined, null, 0, -3, NaN, Infinity, 'x']) expect(pad([[], [{ from: 'a', to: 'b', curvature: cv }]], rectOf)).toBe(0)
        expect(pad([[], [{ from: 'a', to: 'zz', curvature: 2 }]], rectOf)).toBe(0)
        expect(pad([[], [{ from: 'a', to: 'b', curvature: 2 }], [{ from: 'c', to: 'b', curvature: 3 }, null]], rectOf)).toBeCloseTo(3 * cb, 9)
        //curvature 有限而伸出量溢位為 Infinity 者不計(同非有限)
        expect(pad([[], [{ from: 'a', to: 'b', curvature: 1e308 }]], rectOf)).toBe(0)
        expect(pad([[], [{ from: 'a', to: 'b', curvature: 1e308 }, { from: 'a', to: 'b', curvature: 2 }]], rectOf)).toBeCloseTo(2 * ab, 9)
        expect(pad([[], [{ from: 'a', to: 'b', curvature: 2 }]], null)).toBe(0)
        expect(pad(null, rectOf)).toBe(0)
    })
    test('大矩形隨場景之範圍放大: 範圍 ≤ 5 × 10⁵ 為 10⁶, 逾之為其兩倍', () => {
        expect(fn('clipBoundOf')(0)).toBe(1e6)
        expect(fn('clipBoundOf')(5e5)).toBe(1e6)
        expect(fn('clipBoundOf')(6e5)).toBe(1.2e6)
        const L = clips(frames(), ctl, 1, { bound: 3e6 })
        expect(L[1][0].d.indexOf('M -3000000,-3000000 H 3000000 V 3000000 H -3000000 Z')).toBe(0)
    })
    test('場景之範圍: 框之矩形、第 k ≥ 1 層連線之轉折點(兩種寫法)與節點矩形(上移之連線之端點)之絕對值之最大者; 第 0 層之轉折點不計', () => {
        const ext = fn('frameClipExtent')
        const F = new Map([['F', { layer: 1, x: -40, y: 10, width: 100, height: 50 }]])
        expect(ext(F, [])).toBe(60) //框: x −40..60、y 10..60
        expect(ext(F, [[{ id: 'c0', points: [[-9e5, 0]] }]])).toBe(60) //第 0 層不計
        expect(ext(F, [[], [{ id: 'c1', points: [[70, -80]] }]])).toBe(80)
        expect(ext(F, [[], [{ id: 'c1', points: [{ x: 5, y: -90 }] }]])).toBe(90)
        expect(ext(F, [], [{ x: -700, y: 0, w: 100, h: 40 }])).toBe(700)
        expect(ext(F, [], [{ x: 600, y: 0, w: 150, h: 40 }])).toBe(750) //右緣
        expect(ext(F, [], [{ x: 0, y: 500, w: 10, h: 40 }])).toBe(540) //下緣
        //各座標各自為唯一之最大者: 框之四邊、節點矩形之上緣、轉折點(兩種寫法)之 x
        const one = (f) => new Map([['F', f]])
        expect(ext(one({ x: -900, y: 0, width: 100, height: 40 }), [])).toBe(900) //框之左緣
        expect(ext(one({ x: 0, y: -800, width: 100, height: 40 }), [])).toBe(800) //框之上緣
        expect(ext(one({ x: 0, y: 0, width: 600, height: 40 }), [])).toBe(600) //框之右緣
        expect(ext(one({ x: 0, y: 0, width: 100, height: 700 }), [])).toBe(700) //框之下緣
        expect(ext(null, [], [{ x: 0, y: -650, w: 10, h: 40 }])).toBe(650) //節點矩形之上緣
        expect(ext(null, [[], [{ id: 'c1', points: [[-950, 5]] }]])).toBe(950)
        expect(ext(null, [[], [{ id: 'c1', points: [{ x: 960, y: 5 }] }]])).toBe(960)
        //無任何座標為 0; 座標之絕對值皆小於 1 者為其最大者
        expect(ext(null, [], [])).toBe(0)
        expect(ext(one({ x: 0.25, y: -0.5, width: 0.125, height: 0.25 }), [])).toBe(0.5)
    })
})

// ---- 元件 ----
const tick = async (w, n = 3) => {
    for (let i = 0; i < n; i++) await w.vm.$nextTick()
}
const N = (id, x, y, extra) => ({ id, name: 'N-' + id, position: { x, y }, width: 100, height: 40, ...(extra || {}) })
const hostFlow = (extra) => ({
    width: 1000,
    height: 500,
    nodes: [N('X', 80, 120), N('A', 300, 110), N('A1', 0, 0, { parent: 'A' }), N('A2', 200, 0, { parent: 'A' }), N('Y', 760, 120)],
    conns: [
        { id: 'cXY', from: 'X', to: 'Y', type: 'straight', fromPosition: 'right', toPosition: 'left', points: [[280, 113], [680, 113]] },
        { id: 'cA', from: 'A1', to: 'A2', type: 'step', fromPosition: 'right', toPosition: 'left' },
    ],
    ...(extra || {}),
})
const mountFlow = (opt) => mount(WFlowVue, { propsData: { opt }, attachTo: document.body })
const nw = (w, id) => w.findAllComponents(NodeWrapper).wrappers.find(c => c.vm.node.id === id)
const svgOfLayer = (w, k) => w.findAllComponents(EdgeRenderer).wrappers.find(c => c.props('layer') === k).element
//svg 之 clip-path 指向之 <clipPath> 之鏈(各個皆須在同一 svg 內)
const chainOf = (svg) => {
    const m = /^url\("?#([^")]+)"?\)$/.exec(svg.style.clipPath || '')
    if (!m) return null
    const out = []
    let id = m[1]
    while (id) {
        const cp = svg.querySelector(`clipPath[id="${id}"]`)
        if (!cp) throw new Error(`clipPath ${id} 不在同一 svg 內`)
        out.push(cp)
        const n = /^url\(#([^)]+)\)$/.exec(cp.getAttribute('clip-path') || '')
        id = n ? n[1] : null
    }
    return out
}

beforeEach(() => {
    document.elementFromPoint = () => null
})
afterEach(() => {
    document.body.innerHTML = ''
})

describe('F3 元件(§17.6)', () => {
    test('展開 A: 第 1 層容器之 clip-path 串接之 <clipPath> 含框頭與收合鈕之洞; 齒輪隨 hover 出現與消失; 收合後無 <clipPath>', async () => {
        const w = mountFlow(hostFlow({ nodesSettingsTrigger: 'hover' }))
        await tick(w)
        expect(w.vm.expandSubflow('A')).toBe(true)
        await tick(w)
        const f = w.vm.subflowScene.frames.get('A')
        expect([f.x, f.y, f.width, f.height, f.headHeight]).toEqual([300, 110, 356, 128, 32])
        //NodeWrapper 回報: 收合鈕在左上、無讓位、齒輪未顯示
        expect(nw(w, 'A').vm.frameControls).toEqual({ expand: 'top-left', shift: 0, gear: null })
        const svg1 = svgOfLayer(w, 1)
        expect(svg1.style.zIndex).toBe('10002')
        const chain = chainOf(svg1)
        expect(chain).toBeTruthy()
        const ds = chain.map(cp => cp.querySelector('path').getAttribute('d'))
        const headD = 'M 300,120 A 10,10 0 0 1 310,110 H 646 A 10,10 0 0 1 656,120 V 143.5 H 300 Z'
        const expandD = 'M 292.5,114.5 A 12,12 0 1 0 316.5,114.5 A 12,12 0 1 0 292.5,114.5 Z'
        const gearD = 'M 639.5,114.5 A 12,12 0 1 0 663.5,114.5 A 12,12 0 1 0 639.5,114.5 Z'
        expect(ds.some(d => d.indexOf(headD) > 0)).toBe(true)
        expect(ds.some(d => d.indexOf(expandD) > 0)).toBe(true)
        expect(ds.some(d => d.indexOf(gearD) >= 0)).toBe(false)
        for (const cp of chain) {
            expect(cp.getAttribute('clipPathUnits')).toBe('userSpaceOnUse')
            expect(cp.querySelector('path').getAttribute('clip-rule')).toBe('evenodd')
        }
        //第 0 層之容器不加任何屬性
        expect(svgOfLayer(w, 0).hasAttribute('style')).toBe(false)
        expect(svgOfLayer(w, 0).querySelectorAll('clipPath').length).toBe(0)
        //hover 框 → 齒輪(右上)出現 → 其洞加入; 離開 → 移除
        await nw(w, 'A').trigger('mouseenter')
        await tick(w)
        expect(nw(w, 'A').find('.vue-flow__node-settings').exists()).toBe(true) //前提: 齒輪已渲染
        expect(nw(w, 'A').vm.frameControls).toEqual({ expand: 'top-left', shift: 0, gear: 'top-right' })
        const ds2 = chainOf(svgOfLayer(w, 1)).map(cp => cp.querySelector('path').getAttribute('d'))
        expect(ds2.some(d => d.indexOf(gearD) > 0)).toBe(true)
        await nw(w, 'A').trigger('mouseleave')
        await tick(w)
        const ds3 = chainOf(svgOfLayer(w, 1)).map(cp => cp.querySelector('path').getAttribute('d'))
        expect(ds3.some(d => d.indexOf(gearD) >= 0)).toBe(false)
        //收合: 無第 1 層, 圖台內無 <clipPath>, 回報移除
        expect(w.vm.collapseSubflow('A')).toBe(true)
        await tick(w)
        expect(w.element.querySelectorAll('clipPath').length).toBe(0)
        expect(Object.keys(w.vm.frameControlsById)).toEqual([])
        w.destroy()
    })
    test('保留之框之圓角矩形: EdgeRenderer 之 <rect> 帶 rx = ry = 10', async () => {
        //F2 之框(圖層 2)被拖到 F1(圖層 1)之框頭之上(同 F2 之場景): 第 2 層之 F1 框頭之組保留 F2
        const F1 = { layer: 1, x: 0, y: 0, width: 400, height: 200, headHeight: 32 }
        const F2 = { layer: 2, x: 50, y: -40, width: 300, height: 150, headHeight: 32 }
        const ctl = { F1: { expand: 'top-left', shift: 0, gear: null }, F2: { expand: null, shift: 0, gear: null } }
        const gs = fn('frameClipLayers')(new Map([['F1', F1], ['F2', F2]]), (id) => ctl[id] || null, 2)[2]
        const w = mount(EdgeRenderer, { propsData: { layer: 2, clipGroups: gs }, attachTo: document.body })
        await tick(w)
        const rects = [...w.element.querySelectorAll('clipPath > rect')]
        expect(rects.length).toBe(1)
        expect(['x', 'y', 'width', 'height', 'rx', 'ry'].map(a => rects[0].getAttribute(a))).toEqual(['50', '-40', '300', '150', '10', '10'])
        w.destroy()
    })
    test('齒輪與收合鈕同角(nodesExpandCorner: top-right): 收合鈕之洞內移 26', async () => {
        const w = mountFlow(hostFlow({ nodesSettingsTrigger: 'hover', nodesExpandCorner: 'top-right' }))
        await tick(w)
        w.vm.expandSubflow('A')
        await tick(w)
        expect(nw(w, 'A').vm.frameControls).toEqual({ expand: 'top-right', shift: 26, gear: null })
        const ds = chainOf(svgOfLayer(w, 1)).map(cp => cp.querySelector('path').getAttribute('d'))
        expect(ds.some(d => d.indexOf('M 613.5,114.5 A 12,12 0 1 0 637.5,114.5 A 12,12 0 1 0 613.5,114.5 Z') > 0)).toBe(true)
        w.destroy()
    })
    test('click 模式之齒輪(silent)不開洞; 上鎖時無齒輪', async () => {
        const w = mountFlow(hostFlow({ nodesSettingsTrigger: 'click' }))
        await tick(w)
        w.vm.expandSubflow('A')
        await tick(w)
        await nw(w, 'A').trigger('mouseenter')
        await tick(w)
        expect(nw(w, 'A').vm.frameControls.gear).toBeNull()
        w.destroy()
        const w2 = mountFlow(hostFlow({ nodesSettingsTrigger: 'hover', locked: true }))
        await tick(w2)
        w2.vm.expandSubflow('A')
        await tick(w2)
        await nw(w2, 'A').trigger('mouseenter')
        await tick(w2)
        expect(nw(w2, 'A').find('.vue-flow__node-settings').exists()).toBe(false)
        expect(nw(w2, 'A').vm.frameControls.gear).toBeNull()
        w2.destroy()
    })
    test('上移之連線之端點在遠處(x −8 × 10⁵): 大矩形放大為 ±1.6 × 10⁶', async () => {
        const opt = hostFlow()
        opt.nodes[0] = N('X', -8e5, 120)
        const w = mountFlow(opt)
        await tick(w)
        w.vm.expandSubflow('A')
        await tick(w)
        expect(w.vm.sceneRouting.lifted.get('cXY')).toBe(1) //前提: cXY 經轉折點穿過框而上移
        const ds = chainOf(svgOfLayer(w, 1)).map(cp => cp.querySelector('path').getAttribute('d'))
        for (const d of ds) expect(d.indexOf('M -1600000,-1600000 H 1600000 V 1600000 H -1600000 Z')).toBe(0)
        w.destroy()
    })
    test('框以外之節點不回報(frameControls 為 null)', async () => {
        const w = mountFlow(hostFlow())
        await tick(w)
        w.vm.expandSubflow('A')
        await tick(w)
        for (const id of ['X', 'Y', 'A1', 'A2']) expect(nw(w, id).vm.frameControls).toBeNull()
        expect(Object.keys(w.vm.frameControlsById)).toEqual(['f:A'])
        w.destroy()
    })
    //§17.6 回報表之鍵 'f:' + id: 以 id 直接作鍵時, '_isVue' 使 Vue.set 把回報表當成元件實例而拒寫其後之框, '__proto__' 改寫原型
    test('框之 id 為 _isVue、__ob__、__proto__ 時, 其與其後之框皆回報且皆有洞', async () => {
        for (const bad of ['A0', '_isVue', '__ob__', '__proto__']) { //A0: 對照
            const opt = {
                width: 1000,
                height: 700,
                nodes: [N(bad, 300, 110), N('K1', 0, 0, { parent: bad }), N('K2', 200, 0, { parent: bad }), N('B', 300, 400), N('B1', 0, 0, { parent: 'B' }), N('B2', 200, 0, { parent: 'B' })],
                conns: [{ id: 'cK', from: 'K1', to: 'K2' }, { id: 'cB', from: 'B1', to: 'B2' }],
            }
            const w = mountFlow(opt)
            await tick(w)
            expect(w.vm.expandSubflow(bad)).toBe(true)
            await tick(w)
            expect(w.vm.expandSubflow('B')).toBe(true)
            await tick(w, 6)
            //鍵以 frameCtlKey 求(鍵之字面格式 'f:' + id 由「框以外之節點不回報」一案釘住; 本案只驗相撞, 使去掉前綴之變異只在相撞之 id 轉紅)
            const ck = fn('frameCtlKey')
            expect(Object.keys(w.vm.frameControlsById).sort()).toEqual([ck(bad), ck('B')].sort())
            const fb = w.vm.subflowScene.frames.get(bad)
            const fB = w.vm.subflowScene.frames.get('B')
            //圖層依展開之序(§14.7): 先展開者 1、B 為 2; 各框之框頭之洞在其圖層之連線容器之裁切內
            expect([fb.layer, fB.layer]).toEqual([1, 2])
            for (const f of [fb, fB]) {
                const ds = chainOf(svgOfLayer(w, f.layer)).map(cp => cp.querySelector('path').getAttribute('d'))
                const head = `M ${f.x},${f.y + 10} A 10,10 0 0 1 ${f.x + 10},${f.y} H ${f.x + f.width - 10}`
                expect([bad, ds.join('\n')]).toEqual([bad, expect.stringContaining(head)])
            }
            //回報表本身仍為一般物件(原型未被改寫)
            expect(Object.getPrototypeOf(w.vm.frameControlsById)).toBe(Object.prototype)
            w.destroy()
        }
    })
    //§17.6 回報表之鍵 'f:' + id: 未回報之框(未渲染, 如在收合之群組內)之 id 為 Object.prototype 之成員名時, 查表不得讀得繼承之成員而於該框之位置開洞
    test('未回報之框之 id 為 constructor、toString、hasOwnProperty、valueOf 時無洞', async () => {
        for (const bad of ['A0', 'constructor', 'toString', 'hasOwnProperty', 'valueOf']) { //A0: 對照
            const opt = {
                width: 1000,
                height: 700,
                nodes: [N(bad, 300, 110), N('K1', 0, 0, { parent: bad }), N('K2', 200, 0, { parent: bad })],
                conns: [{ id: 'cK', from: 'K1', to: 'K2' }],
            }
            const w = mountFlow(opt)
            await tick(w)
            expect(w.vm.expandSubflow(bad)).toBe(true)
            await tick(w)
            //前提: 回報後第 1 層有洞(鍵以 frameCtlKey 求, 理由同上一案)
            const ck = fn('frameCtlKey')
            expect([bad, Object.keys(w.vm.frameControlsById)]).toEqual([bad, [ck(bad)]])
            expect([bad, !!chainOf(svgOfLayer(w, 1))]).toEqual([bad, true])
            //撤下回報(同未渲染之框): 第 1 層無裁切
            w.vm.$delete(w.vm.frameControlsById, ck(bad))
            await tick(w)
            expect([bad, Object.keys(w.vm.frameControlsById), chainOf(svgOfLayer(w, 1))]).toEqual([bad, [], null])
            w.destroy()
        }
    })
    //§17.12 選項為 true: 外圍之連線不上移, 第 1 層之連線容器只畫框內之連線, 仍挖去框頭與鈕(框內之連線亦不蓋框頭)
    //§17.6: 展開之框被移除(不再渲染)即撤回其回報(其洞隨之移除); 刪除之路徑經 NodeWrapper 之卸載, 與收合不同
    test('刪除展開之框: 其 NodeWrapper 卸載, 回報撤回, 圖台內無 <clipPath>', async () => {
        const w = mountFlow(hostFlow())
        await tick(w)
        expect(w.vm.expandSubflow('A')).toBe(true)
        await tick(w)
        expect(Object.keys(w.vm.frameControlsById)).toEqual([fn('frameCtlKey')('A')]) //前提: 已回報
        const r = await w.vm.deleteNodes(['A'], { confirm: false })
        expect(r.ok).toBe(true)
        await tick(w)
        expect(nw(w, 'A')).toBeUndefined() //前提: 框之 NodeWrapper 已卸載
        expect(Object.keys(w.vm.frameControlsById)).toEqual([])
        expect(w.element.querySelectorAll('clipPath').length).toBe(0)
        w.destroy()
    })
    test('nodesSubflowFrameCoversConns 為 true: cXY 不上移; 第 1 層(框內之 cA)仍有裁切', async () => {
        const w = mountFlow(hostFlow({ nodesSubflowFrameCoversConns: true }))
        await tick(w)
        w.vm.expandSubflow('A')
        await tick(w)
        expect(w.vm.sceneRouting.lifted.get('cXY') || 0).toBe(0)
        const chain = chainOf(svgOfLayer(w, 1))
        expect(chain).toBeTruthy()
        const ds = chain.map(cp => cp.querySelector('path').getAttribute('d'))
        expect(ds.some(d => d.indexOf('M 300,120 A 10,10 0 0 1 310,110 H 646 A 10,10 0 0 1 656,120 V 143.5 H 300 Z') > 0)).toBe(true)
        expect(svgOfLayer(w, 1).querySelector('[data-id="cA"], .vue-flow__edge')).toBeTruthy()
        w.destroy()
    })
    //§17.6: 大矩形須涵蓋曲線之控制點(曲線在凸包內); curvature 極大時控制點逾 ±10⁶
    test('curvature 極大之上移曲線: 大矩形涵蓋其路徑之全部座標', async () => {
        const opt = hostFlow()
        opt.conns[0] = { id: 'cXY', from: 'X', to: 'Y', type: 'bezier', fromPosition: 'right', toPosition: 'left', curvature: 6000 }
        const w = mountFlow(opt)
        await tick(w)
        w.vm.expandSubflow('A')
        await tick(w)
        expect(w.vm.sceneRouting.lifted.get('cXY')).toBe(1) //前提: 曲線穿過框而上移
        const pathEl = [...svgOfLayer(w, 1).querySelectorAll('path')].find(p => p.closest('clipPath') === null && /\bC\b/.test(p.getAttribute('d') || ''))
        expect(pathEl).toBeTruthy()
        const reach = Math.max(...(pathEl.getAttribute('d').match(/-?\d+(\.\d+)?(e[+-]?\d+)?/gi) || []).map(v => Math.abs(Number(v))))
        expect(reach).toBeGreaterThan(1e6) //前提: 控制點逾最小之大矩形
        const d0 = chainOf(svgOfLayer(w, 1))[0].querySelector('path').getAttribute('d')
        const B = Number(/^M -([\d.e+]+),/.exec(d0)[1])
        expect(B).toBeGreaterThanOrEqual(reach)
        w.destroy()
    })
})

describe('F4 無階層之結構守門(§17.8 #325)', () => {
    for (const extra of [{}, { groups: [] }]) {
        test(`無階層${extra.groups ? '(groups 為空陣列)' : ''}: 無 <clipPath>、一個連線容器且無 style、節點根之 style 無 clip-path、不回報`, async () => {
            const opt = {
                width: 800,
                height: 400,
                nodesSettingsTrigger: 'hover',
                nodes: [N('a', 0, 0), N('b', 400, 10)],
                conns: [{ id: 'c1', from: 'a', to: 'b' }],
                ...extra,
            }
            const w = mountFlow(opt)
            await tick(w)
            await nw(w, 'a').trigger('mouseenter')
            await tick(w)
            expect(w.element.querySelectorAll('clipPath').length).toBe(0)
            const svgs = w.element.querySelectorAll('svg.vue-flow__edges')
            expect(svgs.length).toBe(1)
            expect(svgs[0].hasAttribute('style')).toBe(false)
            //節點根之 style 之組成: 不含 clip-path(與 1.1.77 同組成之鍵)
            for (const el of w.element.querySelectorAll('.vue-flow__node')) {
                expect(el.style.clipPath).toBe('')
                expect(el.getAttribute('style')).not.toMatch(/clip-path/)
            }
            expect(nw(w, 'a').vm.frameControls).toBeNull()
            expect(Object.keys(w.vm.frameControlsById)).toEqual([])
            //連線容器之子元素: 標記之 defs 與連線(無 clipPath)
            expect([...svgs[0].children].map(c => c.tagName.toLowerCase())).toEqual(['defs', 'g'])
            w.destroy()
        })
    }
})

describe('F5 z 值之相對次序(§17.6)', () => {
    test('第 k 層之框身 < 外框 < 連線 < 節點 < 第 k + 1 層之框身; 第 0 層不設 z', () => {
        const z = SS.subflowLayerZ
        expect(z(0, 'body')).toBeNull()
        expect(z(0, 'edge')).toBeNull()
        for (const k of [1, 2, 3]) {
            expect([z(k, 'body'), z(k, 'group'), z(k, 'edge'), z(k, 'node')]).toEqual([k * 10000, k * 10000 + 1, k * 10000 + 2, k * 10000 + 3])
            expect(z(k, 'node') + 9996).toBeLessThan(z(k + 1, 'body'))
            //框頭在框之節點根內(z = 框身): 低於同層之連線 → 須以裁切使框頭在連線之上(#325 之成因)
            expect(z(k, 'body')).toBeLessThan(z(k, 'edge'))
        }
    })
})
