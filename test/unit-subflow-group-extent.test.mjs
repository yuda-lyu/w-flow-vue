/**
 * 展開之子流程框容得下框內之群組(契約 spec/流程_互動契約.md §14.3「子內容」、§15.4; Gitea #388)。
 * 以 buildSubflowScene(注入 groupLevelExtent) 與 buildGroupLayout 之真實組合驗收, 不以替身代之。
 *
 * GE1 框之尺寸與內容位置(手算): 單層、兩層、三層巢狀、群組於下排/最左/最右、框頭兩行、多行名稱、長名稱、收合框寬於外框
 * GE2 頁籤位置四值(手算), 含置中頁籤之「部分收合時外框變窄、頁籤往外凸」(只看全展開與全收合會少算)
 * GE3 框內之框之內有群組; 群組成員為展開之子框(由內而外)
 * GE4 不佔空間: 成員全部宿主隱藏、無效之群組(跨層、節點屬兩群組)、只有最上層之群組、最上層之節點
 * GE5 固定種子之隨機圖: 窮舉全部收合組合, 框之矩形恰為「節點 ∪ 各組合實際畫出者」加內距(不變式)
 * GE6 元件層: 接線、點頁籤收合展開前後框與節點之位置不變且場景不重建、字級改變才重建、拖曳與縮放框內節點之寫回座標
 */
/* eslint-env jest */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import { buildSubflowTree, descendantIds } from '../src/js/subflowTree.mjs'
import { buildSubflowScene, SUBFLOW_LAYOUT } from '../src/js/subflowScene.mjs'
import { buildGroupModel, buildGroupLayout, groupLevelExtent, estimateTextWidth } from '../src/js/groupModel.mjs'

//節點: id, 父, x, y, 寬, 高
const N = (id, parent, x, y, w, h, extra = {}) => ({ id, name: 'n-' + id, position: { x, y }, width: w, height: h, ...(parent === null ? {} : { parent }), ...extra })
const G = (id, nodeIds, extra = {}) => ({ id, name: 'g', nodeIds, ...extra })

const ENV = { fontSize: 12.5, titlePosition: 'auto', boxWidth: 150, boxHeight: 46 }

//以真實組合建場景: 模型 → 場景(注入群組範圍)
function build(nodes, groups, expanded, env = {}, opt = {}) {
    const e = { ...ENV, ...env }
    const tree = buildSubflowTree(nodes)
    const model = buildGroupModel(groups, nodes, (id) => (tree.parentOf.has(id) ? tree.parentOf.get(id) : null))
    const scene = buildSubflowScene(tree, [], expanded, {
        levelExtentOf: (pid, rectOf) => groupLevelExtent(model, pid, { ...e, rectOf }),
        ...opt,
    })
    return { tree, model, scene, env: e, nodes }
}

//某收合組合之實際版面(env 與元件之 groupLayout 同)
function layoutOf({ tree, model, scene, env, nodes }, collapsed) {
    const byId = new Map(nodes.map(n => [String(n.id), n]))
    return buildGroupLayout(model, collapsed, {
        ...env,
        rectOf: (id) => {
            const n = byId.get(String(id))
            if (!n || n.hidden) return null
            return scene.visible.has(id) ? (scene.rects.get(id) || null) : null
        },
        levelLayer: (lv) => scene.layerOf.get(lv) || 0,
        descendantsOf: (id) => descendantIds(tree, [id]),
        nodeById: (id) => byId.get(String(id)),
        conns: [],
        connsByLayer: scene.connsByLayer,
    })
}

const union = (rs) => {
    const x0 = Math.min(...rs.map(r => r.x))
    const y0 = Math.min(...rs.map(r => r.y))
    const x1 = Math.max(...rs.map(r => r.x + r.w))
    const y1 = Math.max(...rs.map(r => r.y + r.h))
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}
const subsets = (ids) => Array.from({ length: 1 << ids.length }, (_, m) => ids.filter((_, i) => m & (1 << i)))

/**
 * 不變式(§14.3 子內容): 框 P 之子內容 = 該層可見節點之矩形 ∪ 各收合組合實際畫出之外框、頁籤、收合框;
 * 框之寬高與子內容之位置由此聯集與內距決定。以窮舉之實際版面為預期值, 不沿用範圍函數之算法。
 */
function checkFrame(b, frameId, lines = 1) {
    const { model, scene, nodes, env } = b
    const f = scene.frames.get(frameId)
    const rs = nodes.filter(n => String(n.parent) === String(frameId) && !n.hidden).map(n => scene.rects.get(n.id))
    for (const c of subsets(model.list)) {
        const L = layoutOf(b, c)
        for (const item of [...L.outlines, ...L.boxes]) {
            if (String(model.byId.get(item.id).level) !== String(frameId)) continue
            rs.push(item.rect, item.tab)
            //框頭下緣之下(§15.4 頁籤與框皆不蓋框頭)
            expect(item.tab.y).toBeGreaterThan(f.y + SUBFLOW_LAYOUT.frameBorder + f.headHeight)
            expect(item.rect.y).toBeGreaterThan(f.y + SUBFLOW_LAYOUT.frameBorder + f.headHeight)
        }
    }
    const padTop = 62 + 17 * (lines - 1)
    const host = nodes.find(n => String(n.id) === String(frameId))
    const U = union(rs.length ? rs : [{ x: f.x, y: f.y + padTop, w: 0, h: 0 }])
    const W = Math.max(host.width, U.w + 56, 300)
    const H = Math.max(host.height, padTop + U.h + 26)
    expect(f.width).toBeCloseTo(W, 7)
    expect(f.height).toBeCloseTo(H, 7)
    if (rs.length) {
        expect(U.x).toBeCloseTo(f.x + (W - U.w) / 2, 7)
        expect(U.y).toBeCloseTo(f.y + padTop, 7)
    }
    return { U, f, env }
}
const frameSize = (b, id = 'P') => {
    const f = b.scene.frames.get(id)
    return [f.width, f.height]
}
const pos = (b, id) => {
    const r = b.scene.rects.get(id)
    return [r.x, r.y]
}

const P0 = () => N('P', null, 0, 0, 160, 40)
//#388 之最小例: 三節點一列(150×40, x 0/200/400)
const three = () => [P0(), N('c0', 'P', 0, 0, 150, 40), N('c1', 'P', 200, 0, 150, 40), N('c2', 'P', 400, 0, 150, 40)]
const IDS = ['c0', 'c1', 'c2']

describe('GE1 框之尺寸與內容位置(手算)', () => {
    test('單層: 外框 -16..566 × -16..56, 頁籤高 22 → 子內容 582×94; 框 638×182; 子節點下移', () => {
        const b = build(three(), [G('G1', IDS, { name: '群組' })], ['P'])
        expect(frameSize(b)).toEqual([638, 182])
        //內容原點: x = (638 − 582)/2 + 16 = 44; y = 62 + 38 = 100
        expect(pos(b, 'c0')).toEqual([44, 100])
        const t = layoutOf(b, []).outlines[0].tab
        expect(t.y - b.scene.frames.get('P').y).toBe(62)
        checkFrame(b, 'P')
    })

    test('兩層(外層只含子群組): 外框再外擴 16 與一列頁籤 → 670×236', () => {
        const b = build(three(), [G('G0', [], { name: '外' }), G('G1', IDS, { name: '群組', parent: 'G0' })], ['P'])
        expect(frameSize(b)).toEqual([670, 236])
        //子內容上緣為外層頁籤 −76: y = 62 + 76
        expect(pos(b, 'c0')).toEqual([60, 138])
        checkFrame(b, 'P')
    })

    test('三層巢狀: 單一 60×30 節點 → 子內容 156×192 → 框 300×280(寬取最小寬)', () => {
        const b = build(
            [P0(), N('c0', 'P', 0, 0, 60, 30)],
            [G('G2', []), G('G1', [], { parent: 'G2' }), G('G0', ['c0'], { parent: 'G1' })],
            ['P']
        )
        //G0 外框 -16..76 × -16..46、頁籤上緣 -38; G1: -32..92 × -54..62、頁籤 -76; G2: -48..108 × -92..78、頁籤 -114
        expect(frameSize(b)).toEqual([300, 280])
        checkFrame(b, 'P')
    })

    test('群組在下排: 只有下緣加高(外框下緣 + 16), 上緣仍為節點', () => {
        const nodes = [...three(), N('d', 'P', 200, 100, 150, 40)]
        const b = build(nodes, [G('G1', ['d'])], ['P'])
        //d 外框 184..366 × 84..156, 頁籤 y 62(高於節點之下, 低於最上節點) → 子內容 0..550 × 0..156
        expect(frameSize(b)).toEqual([606, 62 + 156 + 26])
        expect(pos(b, 'c0')).toEqual([28, 62])
        checkFrame(b, 'P')
    })

    test('群組在最左: 左緣與上緣由外框與頁籤決定', () => {
        const b = build(three(), [G('G1', ['c0'])], ['P'])
        //子內容 -16..550 × -38..56
        expect(frameSize(b)).toEqual([622, 182])
        expect(pos(b, 'c0')).toEqual([44, 100])
        checkFrame(b, 'P')
    })

    test('群組在最右: 右緣由外框決定, 左緣仍為節點', () => {
        const b = build(three(), [G('G1', ['c2'])], ['P'])
        expect(frameSize(b)).toEqual([622, 182])
        expect(pos(b, 'c0')).toEqual([28, 100])
        checkFrame(b, 'P')
    })

    test('框頭兩行: 框頭高 49、上內距 79 → 框高 199; 頁籤在框頭下緣之下', () => {
        const nodes = three()
        nodes[0].name = '第一行\n第二行'
        const b = build(nodes, [G('G1', IDS, { name: '群組' })], ['P'])
        expect(frameSize(b)).toEqual([638, 199])
        expect(layoutOf(b, []).outlines[0].tab.y - b.scene.frames.get('P').y).toBe(79)
        checkFrame(b, 'P', 2)
    })

    test('群組名稱兩行: 頁籤高 22 + 17 → 框高 199', () => {
        const b = build(three(), [G('G1', IDS, { name: 'a\nbb' })], ['P'])
        expect(frameSize(b)).toEqual([638, 199])
        expect(layoutOf(b, []).outlines[0].tab.h).toBe(39)
        checkFrame(b, 'P')
    })

    test('收合框寬於外框(單一 60×30, groupsBoxWidth 400): 子內容左右為收合框 → 框 456×172', () => {
        const b = build([P0(), N('c0', 'P', 0, 0, 60, 30)], [G('G1', ['c0'])], ['P'], { boxWidth: 400 })
        //收合框 -170..230(置中於 c0); 外框 -16..76、頁籤上緣 -38
        expect(frameSize(b)).toEqual([456, 172])
        expect(pos(b, 'c0')).toEqual([198, 100])
        checkFrame(b, 'P')
    })

    test('群組名稱很長(頁籤寬於外框): 框含整個頁籤', () => {
        const name = '這是一個很長很長很長很長很長很長很長很長很長很長很長之群組名稱'
        const b = build([P0(), N('c0', 'P', 0, 0, 60, 30)], [G('G1', ['c0'], { name })], ['P'])
        //頁籤寬 = 24 + 31×12.5 + 10 = 421.5; 外框 -16..76, 頁籤 -4..417.5; 收合框 -45..105
        expect(estimateTextWidth(name, 12.5)).toBe(387.5)
        expect(frameSize(b)).toEqual([462.5 + 56, 172])
        checkFrame(b, 'P')
    })

    test('字級改變 → 頁籤高改變 → 框隨之(字級 20: 頁籤高 30)', () => {
        const b = build(three(), [G('G1', IDS, { name: '群組' })], ['P'], { fontSize: 20 })
        expect(frameSize(b)).toEqual([638, 190])
        checkFrame(b, 'P')
    })

    test('收合框高於外框(groupsBoxHeight 200): 下緣與上緣由收合框決定', () => {
        const b = build(three(), [G('G1', IDS)], ['P'], { boxHeight: 200 })
        //收合框置中於 0..550 × 0..40 → y -80..120, 頁籤上緣 -102
        expect(frameSize(b)).toEqual([638, 62 + 222 + 26])
        checkFrame(b, 'P')
    })
})

describe('GE2 頁籤位置四值(手算)', () => {
    const LONG = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' //26 字 ASCII → 寬 182; 頁籤寬 216
    test.each([
        //外框 -16..76(92), 收合框 -45..105; 子內容左右緣 = [外框之頁籤與收合框之頁籤]
        ['auto', -45, 212],
        ['left', -45, 212],
        ['center', -78, 138],
        ['right', -152, 105],
    ])('%s: 子內容左右緣 %d..%d', (titlePosition, x0, x1) => {
        const b = build([P0(), N('c0', 'P', 0, 0, 60, 30)], [G('G1', ['c0'], { name: LONG })], ['P'], { titlePosition })
        const W = Math.max(160, x1 - x0 + 56, 300)
        expect(frameSize(b)[0]).toBeCloseTo(W, 7)
        //c0 之畫面 x = 框左 + (W − 子內容寬)/2 − x0
        expect(pos(b, 'c0')[0]).toBeCloseTo((W - (x1 - x0)) / 2 - x0, 7)
        checkFrame(b, 'P')
    })

    test('置中: 子群組收合時外框變窄、長頁籤向左凸出——超過全展開與全收合兩者', () => {
        //H = [a(0,0), b(960,0)]、G = H + d(0,100); G 之名稱寬 700(頁籤 734); 收合框寬 40
        const nodes = [P0(), N('a', 'P', 0, 0, 40, 40), N('b', 'P', 960, 0, 40, 40), N('d', 'P', 0, 100, 40, 40)]
        const name = 'x'.repeat(100)
        const b = build(nodes, [G('G', ['d'], { name }), G('H', ['a', 'b'], { name: 'h', parent: 'G' })], ['P'], { titlePosition: 'center', boxWidth: 40 })
        //僅 H 收合: 外框 -16..536.5, 頁籤中心 260.25 → -106.75..627.25; 全展開: -32..1032
        const lo = -106.75
        const hi = 1032
        expect(frameSize(b)[0]).toBeCloseTo(hi - lo + 56, 7)
        expect(layoutOf(b, ['H']).outlines.find(o => o.id === 'G').tab.x - b.scene.frames.get('P').x).toBeCloseTo(28, 7)
        expect(layoutOf(b, []).outlines.find(o => o.id === 'G').tab.x - b.scene.frames.get('P').x).toBeGreaterThan(28 + 200)
        expect(frameSize(b)[1]).toBe(62 + 232 + 26)
        checkFrame(b, 'P')
    })
})

describe('GE3 由內而外', () => {
    const nested = () => [P0(), N('Q', 'P', 0, 0, 90, 40), N('r', 'Q', 0, 0, 100, 30)]
    test('框內之框之內有群組: 內框先容得下其群組, 外框以內框之尺寸為節點矩形', () => {
        const b = build(nested(), [G('gq', ['r'], { name: 'q' })], ['P', 'Q'])
        //Q: 子內容 -16..116 × -38..46 → W = 300(最小寬), H = 62 + 84 + 26 = 172; P: 子內容 = Q 框 300×172
        expect(frameSize(b, 'Q')).toEqual([300, 172])
        expect(frameSize(b, 'P')).toEqual([356, 260])
        checkFrame(b, 'Q')
        checkFrame(b, 'P')
    })
    test('群組成員為展開之子框: 外框包住該子框(§15.11 第 1 項), 外層之框再包住外框', () => {
        const b = build(nested(), [G('gp', ['Q'], { name: 'p' }), G('gq', ['r'], { name: 'q' })], ['P', 'Q'])
        //外框 = Q 框 300×172 外擴 16 → -16..316 × -16..188, 頁籤上緣 -38
        expect(frameSize(b, 'P')).toEqual([388, 62 + 226 + 26])
        const o = layoutOf(b, []).outlines.find(x => x.id === 'gp').rect
        const q = b.scene.frames.get('Q')
        expect([o.x, o.y, o.w, o.h]).toEqual([q.x - 16, q.y - 16, q.width + 32, q.height + 32])
        checkFrame(b, 'P')
    })
    test('子流程收合者: 只以節點大小計, 其內之群組不佔外層空間', () => {
        const b = build(nested(), [G('gq', ['r'], { name: 'q' })], ['P'])
        //Q 未展開: 子內容 = Q 節點 90×40
        expect(frameSize(b, 'P')).toEqual([300, 128])
    })
})

describe('GE4 不佔空間(§15.2、§15.4)', () => {
    const plain = () => build(three(), [], ['P'])
    const geom = (b) => ({ frames: [...b.scene.frames], rects: [...b.scene.rects], offsets: [...b.scene.offsets], nodes: b.scene.nodes })

    test('成員全部宿主隱藏之群組不佔空間; 部分隱藏者只以可見成員計', () => {
        const nodes = three()
        nodes[1].hidden = true
        const all = build(nodes, [G('G1', ['c0'], { name: 'x'.repeat(200) })], ['P'])
        const none = build(nodes, [], ['P'])
        expect(geom(all)).toEqual(geom(none))
        //G1 = [c0(隱藏), c1]: 外框只含 c1
        const part = build(nodes, [G('G1', ['c0', 'c1'])], ['P'])
        expect(layoutOf(part, []).outlines[0].rect.x).toBe(part.scene.rects.get('c1').x - 16)
        checkFrame(part, 'P')
    })

    test.each([
        ['直屬節點跨層', [G('G1', ['c0', 'P'])]],
        ['節點屬兩群組', [G('A', ['c0']), G('B', ['c0'])]],
        ['id 重複', [G('A', ['c0']), G('A', ['c1'])]],
        ['無節點', [G('A', [])]],
    ])('無效之群組不佔空間: %s', (_, groups) => {
        expect(geom(build(three(), groups, ['P']))).toEqual(geom(plain()))
    })

    test('只有最上層之群組: 子流程之場景與不注入範圍時逐值相同', () => {
        const nodes = [...three(), N('t', null, 900, 0, 120, 40)]
        const groups = [G('T', ['t', 'P'], { name: 'x'.repeat(200) })]
        const withGroups = build(nodes, groups, ['P'])
        const bare = build(nodes, groups, ['P'], {}, { levelExtentOf: undefined })
        expect(geom(withGroups)).toEqual(geom(bare))
        expect(frameSize(withGroups)).toEqual([606, 128])
    })

    test('範圍只向框內之層查詢, 且各層只得本層節點之矩形', () => {
        const calls = []
        const nodes = [P0(), N('Q', 'P', 0, 0, 90, 40), N('r', 'Q', 0, 0, 100, 30), N('h', 'P', 9, 9, 10, 10, { hidden: true })]
        const tree = buildSubflowTree(nodes)
        buildSubflowScene(tree, [], ['P', 'Q'], {
            levelExtentOf: (pid, rectOf) => {
                calls.push([pid, ['P', 'Q', 'r', 'h'].filter(id => rectOf(id) !== null)])
                return null
            },
        })
        //由內而外: 先 Q 層(只有 r), 後 P 層(只有 Q; 宿主隱藏之 h 無矩形); 最上層不查
        expect(calls).toEqual([['Q', ['r']], ['P', ['Q']]])
    })

    test('無模型 / 該層無群組 / 成員皆不可見: 回 null', () => {
        const model = buildGroupModel([G('G1', ['c0'])], three(), (id) => (id === 'P' ? null : 'P'))
        expect(groupLevelExtent(model, 'X', { ...ENV, rectOf: () => ({ x: 0, y: 0, w: 1, h: 1 }) })).toBeNull()
        expect(groupLevelExtent(model, 'P', { ...ENV, rectOf: () => null })).toBeNull()
    })
})

describe('GE5 固定種子之隨機圖: 窮舉全部收合組合', () => {
    //mulberry32(固定種子, 可重現)
    const rng = (seed) => {
        let a = seed >>> 0
        return () => {
            a = (a + 0x6D2B79F5) >>> 0
            let t = a
            t = Math.imul(t ^ (t >>> 15), t | 1)
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296
        }
    }
    const NAMES = ['g', '群組', 'a very long group title indeed', '很長很長很長很長很長很長之名稱', 'x\nyy\nzzz', '']
    const POS = ['auto', 'left', 'center', 'right']

    //一層之節點與群組樹(節點分給各群組, 群組可再併入上層群組, 至多三層)
    function level(r, pid, prefix, gPrefix) {
        const int = (a, b) => a + Math.floor(r() * (b - a + 1))
        const nodes = []
        const n = int(1, 5)
        for (let i = 0; i < n; i++) {
            nodes.push(N(prefix + i, pid, int(-100, 500), int(-60, 260), int(20, 200), int(15, 80), r() < 0.15 ? { hidden: true } : {}))
        }
        const groups = []
        const ng = int(0, 3)
        for (let k = 0; k < ng; k++) {
            groups.push({ id: gPrefix + k, name: NAMES[int(0, NAMES.length - 1)], nodeIds: [], ...(k > 0 && r() < 0.6 ? { parent: gPrefix + int(0, k - 1) } : {}) })
        }
        for (const node of nodes) if (groups.length && r() < 0.8) groups[int(0, groups.length - 1)].nodeIds.push(node.id)
        return { nodes, groups }
    }

    function graph(seed) {
        const r = rng(seed)
        const int = (a, b) => a + Math.floor(r() * (b - a + 1))
        const top = level(r, 'P', 'n', 'G')
        const nodes = [N('P', null, int(0, 50), int(0, 50), int(40, 200), int(30, 60)), ...top.nodes]
        let groups = top.groups
        if (r() < 0.5) {
            nodes.push(N('Q', 'P', int(0, 400), int(0, 200), 100, 40))
            if (groups.length && r() < 0.7) groups[int(0, groups.length - 1)].nodeIds.push('Q')
            const sub = level(r, 'Q', 'q', 'H')
            nodes.push(...sub.nodes)
            groups = groups.concat(sub.groups)
        }
        if (r() < 0.2) nodes[0].name = 'two\nlines'
        const env = { fontSize: [10, 12.5, 16, 22][int(0, 3)], titlePosition: POS[int(0, 3)], boxWidth: int(20, 500), boxHeight: int(24, 90) }
        return { nodes, groups, env }
    }

    const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1)
    test(`種子 1..${SEEDS.length}: 框之矩形恰為節點與各收合組合所畫者之聯集加內距; 外框與頁籤不蓋框頭`, () => {
        let framesChecked = 0
        let groupsChecked = 0
        for (const seed of SEEDS) {
            const { nodes, groups, env } = graph(seed)
            const hasQ = nodes.some(n => n.id === 'Q')
            const b = build(nodes, groups, ['P', 'Q'], env)
            const lines = nodes[0].name.includes('\n') ? 2 : 1
            for (const id of hasQ ? ['P', 'Q'] : ['P']) {
                if (!b.scene.frames.has(id)) continue
                try {
                    checkFrame(b, id, id === 'P' ? lines : 1)
                }
                catch (err) {
                    throw new Error(`種子 ${seed} 框 ${id}: ${err.message}`)
                }
                framesChecked++
            }
            groupsChecked += b.model.list.length
        }
        //前提: 隨機圖確實產生足量之框與群組(否則不變式空轉)
        expect(framesChecked).toBeGreaterThan(300)
        expect(groupsChecked).toBeGreaterThan(300)
    })
})

describe('GE6 元件層', () => {
    const tick = async (w, n = 3) => {
        for (let i = 0; i < n; i++) await w.vm.$nextTick()
    }
    const press = (el, x, y) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: x, clientY: y }))
    const move = (x, y) => document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, buttons: 1, clientX: x, clientY: y }))
    const release = (x, y) => document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: x, clientY: y }))
    const clickOn = async (w, el) => {
        press(el, 5, 5)
        el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0, clientX: 5, clientY: 5 }))
        release(5, 5)
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, clientX: 5, clientY: 5 }))
        await tick(w)
    }
    const tabEl = (id) => document.querySelector(`.vue-flow__groups--controls .vue-flow__group-tab[data-group-id="${id}"]`)
    const nodeEl = (w, id) => w.find(`.vue-flow__node[data-id="${id}"]`)
    const translateOf = (el) => {
        const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(el.style.transform)
        return m ? { x: Number(m[1]), y: Number(m[2]) } : null
    }
    const mountFlow = async (opt, expand = ['P']) => {
        const w = mount(WFlowVue, { propsData: { opt: { width: 800, height: 600, fitViewOnInit: false, conns: [], ...opt } }, attachTo: document.body })
        await tick(w)
        w.vm.setViewport({ x: 0, y: 0, zoom: 1 })
        for (const id of expand) w.vm.expandSubflow(id)
        await tick(w)
        return w
    }
    let warnSpy
    beforeEach(() => {
        document.elementFromPoint = () => null
        warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
    })
    afterEach(() => {
        warnSpy.mockRestore()
        document.body.innerHTML = ''
    })

    const sizeOf = (w, id = 'P') => {
        const f = w.vm.subflowScene.frames.get(id)
        return [f.width, f.height]
    }

    test('接線: 框尺寸與手算值一致(單層 638×182、兩層 670×236; 收合框寬 auto = 節點寬眾數 150)', async () => {
        const w = await mountFlow({ nodes: three(), groups: [G('G1', IDS, { name: '群組' })] })
        expect(sizeOf(w)).toEqual([638, 182])
        w.destroy()
        const w2 = await mountFlow({ nodes: three(), groups: [G('G0', [], { name: '外' }), G('G1', IDS, { name: '群組', parent: 'G0' })] })
        expect(sizeOf(w2)).toEqual([670, 236])
        w2.destroy()
    })

    test('收合框寬 auto 取節點寬眾數: 節點寬改變使收合框變寬 → 框隨之', async () => {
        //單一框內節點 60 寬; 宿主另有 400 寬之節點兩個 → 眾數 400 → 收合框 400 寬 → 框 456
        const nodes = [P0(), N('c0', 'P', 0, 0, 60, 30), N('w1', null, 900, 0, 400, 30), N('w2', null, 900, 100, 400, 30)]
        const w = await mountFlow({ nodes, groups: [G('G1', ['c0'])] })
        expect(sizeOf(w)).toEqual([456, 172])
        w.destroy()
    })

    test('點頁籤收合、展開(含巢狀): 框之矩形與框內節點之位置不變, 子流程之場景不重建', async () => {
        const nodes = [...three(), N('d', 'P', 620, 0, 100, 40)]
        const w = await mountFlow({ nodes, groups: [G('G0', [], { name: '外' }), G('G1', IDS, { name: '群組', parent: 'G0' })] })
        const scene = w.vm.subflowScene
        const where = () => ['P', 'd'].map(id => [id, translateOf(nodeEl(w, id).element)])
        const before = where()
        const frame0 = { ...scene.frames.get('P') }
        for (const [id, expected] of [['G1', ['G1']], ['G1', []], ['G0', ['G0']], ['G0', []]]) {
            await clickOn(w, tabEl(id))
            expect(w.vm.getCollapsedGroupIds()).toEqual(expected)
            expect(w.vm.subflowScene).toBe(scene)
            expect(w.vm.subflowScene.frames.get('P')).toEqual(frame0)
            expect(where()).toEqual(before)
            //§15.4: 該收合組合所畫之外框、頁籤、收合框皆在框內且在框頭下緣之下
            const f = w.vm.subflowScene.frames.get('P')
            const drawn = [...w.vm.groupLayout.outlines, ...w.vm.groupLayout.boxes].flatMap(e => [e.rect, e.tab])
            expect(drawn.length).toBeGreaterThan(0)
            for (const r of drawn) {
                expect(r.x).toBeGreaterThanOrEqual(f.x)
                expect(r.x + r.w).toBeLessThanOrEqual(f.x + f.width)
                expect(r.y).toBeGreaterThan(f.y + SUBFLOW_LAYOUT.frameBorder + f.headHeight)
                expect(r.y + r.h).toBeLessThanOrEqual(f.y + f.height)
            }
        }
        //未被收合之節點與框之畫面位置逐值相同; 外框確實畫出
        expect(document.querySelector('.vue-flow__group-outline[data-group-id="G0"]')).not.toBeNull()
        w.destroy()
    })

    test('字級改變使框內群組之場景重建(框變高); 色、線樣式改變不重建', async () => {
        const w = await mountFlow({ nodes: three(), groups: [G('G1', IDS, { name: '群組' })], groupsTitleFontSize: 12.5, groupsLineColor: '#111111', groupsLineStyle: 'dashed' })
        const scene = w.vm.subflowScene
        w.vm.opt.groupsLineColor = '#ff0000'
        w.vm.opt.groupsLineStyle = 'solid'
        await tick(w)
        expect(w.vm.subflowScene).toBe(scene)
        w.vm.opt.groupsTitleFontSize = 20
        await tick(w)
        expect(w.vm.subflowScene).not.toBe(scene)
        expect(sizeOf(w)).toEqual([638, 190])
        w.destroy()
    })

    test.each([
        ['groupsTitlePosition', 'center'],
        ['groupsBoxWidth', 900],
        ['groupsBoxHeight', 300],
    ])('%s 改變使框隨之重算', async (key, value) => {
        const nodes = [P0(), N('c0', 'P', 0, 0, 60, 30)]
        const opt = { nodes, groups: [G('G1', ['c0'], { name: 'x'.repeat(60) })], groupsTitlePosition: 'auto', groupsBoxWidth: 'auto', groupsBoxHeight: 46 }
        const w = await mountFlow(opt)
        const before = sizeOf(w)
        const pos0 = translateOf(nodeEl(w, 'c0').element)
        w.vm.opt[key] = value
        await tick(w)
        expect([sizeOf(w), translateOf(nodeEl(w, 'c0').element)]).not.toEqual([before, pos0])
        const fresh = await mountFlow({ ...opt, [key]: value, nodes: [P0(), N('c0', 'P', 0, 0, 60, 30)] })
        expect(sizeOf(w)).toEqual(sizeOf(fresh))
        w.destroy()
        fresh.destroy()
    })

    test('只有最上層之群組: 框尺寸同無群組, 字級改變不重建場景', async () => {
        const nodes = [...three(), N('t', null, 900, 0, 120, 40)]
        const w = await mountFlow({ nodes, groups: [G('T', ['t'], { name: 'x'.repeat(100) })], groupsTitleFontSize: 12.5 })
        expect(sizeOf(w)).toEqual([606, 128])
        const scene = w.vm.subflowScene
        w.vm.opt.groupsTitleFontSize = 20
        await tick(w)
        expect(w.vm.subflowScene).toBe(scene)
        w.destroy()
    })

    test('拖曳框內節點(框內有群組): 寫回資料座標 = 放下之畫面座標 − 內容原點', async () => {
        const nodes = three()
        const w = await mountFlow({ nodes, groups: [G('G1', IDS, { name: '群組' })] })
        //框左上 (0,0), 內容原點 (44,100): c1 之畫面位置 (244,100)
        expect(translateOf(nodeEl(w, 'c1').element)).toEqual({ x: 244, y: 100 })
        press(nodeEl(w, 'c1').find('.vue-flow__node-body').element, 100, 100)
        move(140, 130)
        await tick(w)
        release(140, 130)
        await tick(w)
        expect(nodes[2].position).toEqual({ x: 240, y: 30 })
        expect(nodes[1].position).toEqual({ x: 0, y: 0 })
        expect(nodes[3].position).toEqual({ x: 400, y: 0 })
        w.destroy()
    })

    test('縮放框內節點使群組外框改變框之內容原點: 寫回仍以縮放開始時之原點換算', async () => {
        const nodes = [N('R', null, 0, 0, 100, 40), N('R1', 'R', 0, 0, 100, 40), N('R2', 'R', 120, 0, 60, 40)]
        const w = await mountFlow({ nodes, groups: [G('G', ['R1', 'R2'])] }, ['R'])
        //子內容 -16..196 × -38..56(寬 212 < 244): 框 300×182, 原點 (60,100)
        expect(sizeOf(w, 'R')).toEqual([300, 182])
        expect(translateOf(nodeEl(w, 'R2').element)).toEqual({ x: 180, y: 100 })
        await nodeEl(w, 'R2').trigger('mouseenter')
        await tick(w)
        press(nodeEl(w, 'R2').find('.vue-flow__resize--bottom-right').element, 300, 300)
        move(340, 310)
        await tick(w)
        //縮放中: 外框 -16..236(252) → 框寬 308、原點 x = 44
        expect(sizeOf(w, 'R')).toEqual([308, 192])
        expect(w.vm.subflowScene.offsets.get('R2')).toEqual({ x: 44, y: 100 })
        release(340, 310)
        await tick(w)
        expect(nodes[2].position).toEqual({ x: 120, y: 0 })
        expect(nodes[2].width).toBe(100)
        expect(nodes[2].height).toBe(50)
        w.destroy()
    })
})
