/**
 * 群組之版面(契約 spec/流程_互動契約.md §15.4 外框、頁籤與收合框; §15.5 代理連線; §15.9 圖層)。
 * 2026-12-09 B 輪新增。斷言之預期值一律由契約之算式另行計算(外擴 16、頁籤左緣距 12、寬 = 24 + 標題寬 + 10、
 * 高 = max(22, ⌈字級 + 9.5⌉) + ⌈字級 × 1.3⌉ × (行數 − 1)、收合框中心 = 成員聯集之中心), 不沿用實作之中間值。
 *
 * GS1 外框與頁籤(單層; 頁籤位置四值; 多行)
 * GS2 巢狀: 外層外框包住內層之外框與頁籤
 * GS3 收合框: 中心、寬高、隱藏成員(含子流程之子孫)、上層收合者下層之收合框不畫
 * GS4 代理連線: 同一對端點併線, connIds 依 opt.conns 之順序列全部底層連線; 反向另一條; 兩框之間; 內部連線不畫; 未改接之連線為原物件
 * GS5 圖層: 群組之圖層 = 其層之內容之圖層(levelLayer), 最上層 0
 * GS6 成員全部不可見: 不畫外框、不畫收合框, 連線不改接
 * GS7 2026-12-09 外審補案: 收合群組蓋住之子流程子孫不再以其他群組繪製或改接(與順序無關); 宿主隱藏之連線不參與代理連線;
 *     宿主隱藏之節點不改接; 合成 id 不與宿主之 id 相撞; 代理連線之身分只認版面所建之物件
 */
import * as GM from '../src/js/groupModel.mjs'
import { buildGroupModel, buildGroupLayout, estimateTextWidth, groupTabRect, GROUP_BOX_PREFIX, GROUP_PROXY_PREFIX } from '../src/js/groupModel.mjs'

const FS = 12.5
//契約 §15.4 之頁籤算式(另行計算)
const tabH = (fs, lines) => Math.max(22, Math.ceil(fs + 9.5)) + Math.ceil(fs * 1.3) * (lines - 1)
const tabW = (name, fs) => 24 + Math.max(...String(name).split('\n').map(s => estimateTextWidth(s, fs))) + 10
const grow = (r, d) => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d })
const union = (rs) => {
    const x0 = Math.min(...rs.map(r => r.x))
    const y0 = Math.min(...rs.map(r => r.y))
    const x1 = Math.max(...rs.map(r => r.x + r.w))
    const y1 = Math.max(...rs.map(r => r.y + r.h))
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

//節點: 位置與尺寸逐筆相異(§6.2)
const RECTS = {
    P: { x: -300, y: 10, w: 90, h: 41 },
    Q: { x: 100, y: 20, w: 110, h: 43 },
    R: { x: 260, y: 130, w: 70, h: 37 },
    S: { x: 600, y: 50, w: 130, h: 47 },
    T: { x: 640, y: 220, w: 95, h: 39 },
    U: { x: 900, y: 400, w: 60, h: 33 },
}
const NODES = Object.keys(RECTS).map(id => ({ id, position: { x: RECTS[id].x, y: RECTS[id].y }, width: RECTS[id].w, height: RECTS[id].h }))
const env0 = (over) => ({
    rectOf: (id) => RECTS[id] || null,
    levelLayer: () => 0,
    descendantsOf: () => [],
    nodeById: (id) => NODES.find(n => n.id === id) || null,
    connsByLayer: [[]],
    fontSize: FS,
    titlePosition: 'auto',
    boxWidth: 120,
    boxHeight: 46,
    ...(over || {}),
})
const layout = (groups, collapsed, over) => buildGroupLayout(buildGroupModel(groups, NODES), collapsed, env0(over))

describe('GS1 外框與頁籤', () => {
    test('外框 = 直屬節點聯集四周外擴 16; 頁籤貼於上緣外側, 左緣距外框左緣 12, 寬高依 §15.4 算式', () => {
        const L = layout([{ id: 'G', name: 'Group 1', nodeIds: ['Q', 'R'] }], [])
        expect(L.outlines.length).toBe(1)
        const o = L.outlines[0]
        const want = grow(union([RECTS.Q, RECTS.R]), 16)
        expect(o.rect).toEqual(want)
        const h = tabH(FS, 1)
        const w = tabW('Group 1', FS)
        expect(h).toBe(22)
        //'Group 1' 7 個 ASCII 字(估算寬 = 字級 × 0.56 × 7 = 49): 24 + 49 + 10 = 83
        expect(w).toBeCloseTo(83, 9)
        expect(o.tab).toEqual({ x: want.x + 12, y: want.y - h, w, h })
        expect(o.name).toBe('Group 1')
        expect(o.depth).toBe(1)
        expect(L.boxes).toEqual([])
        expect(L.hiddenNodes.size).toBe(0)
    })
    test.each([['auto', 'L'], ['left', 'L'], ['center', 'C'], ['right', 'R']])('頁籤位置 %s', (pos, kind) => {
        const L = layout([{ id: 'G', name: 'Gx', nodeIds: ['Q', 'R'] }], [], { titlePosition: pos })
        const o = L.outlines[0]
        const w = tabW('Gx', FS)
        const x = kind === 'L' ? o.rect.x + 12 : kind === 'C' ? o.rect.x + (o.rect.w - w) / 2 : o.rect.x + o.rect.w - 12 - w
        expect(o.tab.x).toBeCloseTo(x, 9)
        expect(o.tab.w).toBeCloseTo(w, 9)
    })
    test('多行名稱: 高 = 單行高 + 行高 × (行數 − 1); 寬取最寬之行; 中日韓字以字級估算', () => {
        const name = 'ab\n群組名稱'
        const L = layout([{ id: 'G', name, nodeIds: ['Q'] }], [])
        const t = L.outlines[0].tab
        expect(t.h).toBe(tabH(FS, 2))
        expect(t.h).toBe(22 + 17)
        expect(t.w).toBeCloseTo(24 + 4 * FS + 10, 9)
        //字級改變: 單行高 max(22, ⌈fs + 9.5⌉)
        const L2 = layout([{ id: 'G', name: 'x', nodeIds: ['Q'] }], [], { fontSize: 20 })
        expect(L2.outlines[0].tab.h).toBe(30)
    })
})

describe('GS2 巢狀外框', () => {
    test('外層外框包住內層之外框與頁籤及外層之直屬節點, 再外擴 16', () => {
        const groups = [
            { id: 'OUT', name: 'Outer', nodeIds: ['P'] },
            { id: 'IN', name: 'Inner group', nodeIds: ['Q', 'R'], parent: 'OUT' },
        ]
        const L = layout(groups, [])
        const inner = L.outlines.find(o => o.id === 'IN')
        const outer = L.outlines.find(o => o.id === 'OUT')
        expect(inner.rect).toEqual(grow(union([RECTS.Q, RECTS.R]), 16))
        expect(outer.rect).toEqual(grow(union([inner.rect, inner.tab, RECTS.P]), 16))
        expect(inner.depth).toBe(2)
        expect(outer.depth).toBe(1)
        //後序: 內層先於外層
        expect(L.outlines.map(o => o.id)).toEqual(['IN', 'OUT'])
    })
})

describe('GS3 收合框', () => {
    test('中心 = 成員聯集之中心, 寬高取設定; 成員與其子流程之子孫隱藏且改接至收合框', () => {
        const desc = { R: ['R1', 'R2'] }
        const L = layout([{ id: 'G', name: 'G', nodeIds: ['Q', 'R'] }], ['G'], { descendantsOf: (id) => desc[id] || [], boxWidth: 150, boxHeight: 50 })
        expect(L.outlines).toEqual([])
        expect(L.boxes.length).toBe(1)
        const b = L.boxes[0]
        const u = union([RECTS.Q, RECTS.R])
        expect(b.rect.x + b.rect.w / 2).toBeCloseTo(u.x + u.w / 2, 9)
        expect(b.rect.y + b.rect.h / 2).toBeCloseTo(u.y + u.h / 2, 9)
        expect([b.rect.w, b.rect.h]).toEqual([150, 50])
        expect(b.count).toBe(2)
        expect(b.members.map(n => n.id)).toEqual(['Q', 'R'])
        expect(b.tab).toEqual(groupTabRect(b.rect, 'G', FS, 'auto'))
        expect(b.boxId).toBe(GROUP_BOX_PREFIX + 'string:G')
        expect([...L.hiddenNodes].sort()).toEqual(['Q', 'R', 'R1', 'R2'])
        for (const id of ['Q', 'R', 'R1', 'R2']) expect(L.repOfNode.get(id)).toBe(b.boxId)
        expect(L.boxNodes).toEqual([{ id: b.boxId, position: { x: b.rect.x, y: b.rect.y }, width: 150, height: 50, shape: 'rectangle', groupBox: true }])
    })
    test('收合清單以 "1" 指定 id 1 之群組亦收合; 收合框 id 由群組之原值產生(§16.1; 原載 1 與 "1" 為兩群組, 2026-12-10 改)', () => {
        const groups = [{ id: 1, name: 'n', nodeIds: ['Q'] }, { id: 'S1', name: 's', nodeIds: ['S'] }]
        const L = layout(groups, ['1'])
        expect(L.boxes.map(b => b.boxId)).toEqual([GROUP_BOX_PREFIX + 'number:1'])
        expect(L.repOfNode.get('Q')).toBe(GROUP_BOX_PREFIX + 'number:1')
        expect(L.repOfNode.has('S')).toBe(false)
        expect(L.outlines.map(o => o.id)).toEqual(['S1'])
    })
    test('群組 id 1 與 "1" 並存為重複: 全部略過, 不畫外框與收合框(§16.1, §15.2 ①)', () => {
        const groups = [{ id: 1, name: 'n', nodeIds: ['Q'] }, { id: '1', name: 's', nodeIds: ['S'] }]
        const L = layout(groups, [1])
        expect(L.boxes).toEqual([])
        expect(L.outlines).toEqual([])
        expect(L.hiddenNodes.size).toBe(0)
    })
    test('上層收合者下層之收合框不畫; 下層成員改接至最外層之收合框', () => {
        const groups = [
            { id: 'OUT', name: 'Outer', nodeIds: ['P'] },
            { id: 'IN', name: 'Inner', nodeIds: ['Q', 'R'], parent: 'OUT' },
        ]
        const L = layout(groups, ['OUT', 'IN'])
        expect(L.boxes.map(b => b.id)).toEqual(['OUT'])
        const outBox = L.boxes[0].boxId
        for (const id of ['P', 'Q', 'R']) expect(L.repOfNode.get(id)).toBe(outBox)
        expect(L.boxes[0].count).toBe(3)
        const u = union([RECTS.P, RECTS.Q, RECTS.R])
        expect(L.boxes[0].rect.x + L.boxes[0].rect.w / 2).toBeCloseTo(u.x + u.w / 2, 9)
    })
    test('下層收合、上層展開: 上層外框包住下層之收合框與頁籤', () => {
        const groups = [
            { id: 'OUT', name: 'Outer', nodeIds: ['P'] },
            { id: 'IN', name: 'Inner', nodeIds: ['Q', 'R'], parent: 'OUT' },
        ]
        const L = layout(groups, ['IN'])
        const box = L.boxes.find(b => b.id === 'IN')
        const outer = L.outlines.find(o => o.id === 'OUT')
        expect(outer.rect).toEqual(grow(union([box.rect, box.tab, RECTS.P]), 16))
    })
})

describe('GS4 代理連線', () => {
    const conns = [
        { id: 'cPR', from: 'P', to: 'R', type: 'step', name: 'pr', description: 'd', points: [[1, 2]] },
        { id: 'cQR', from: 'Q', to: 'R', type: 'bezier' },
        { id: 'cPQ', from: 'P', to: 'Q', type: 'bezier' },
        { id: 'cRP', from: 'R', to: 'P', type: 'straight' },
        { id: 'cPU', from: 'P', to: 'U' },
        { id: 'cQS', from: 'Q', to: 'S' },
        { id: 'cTR', from: 'T', to: 'R' },
    ]
    test('同一對端點併為一條, connIds 依 opt.conns 之順序; 反向另一條; 內部連線不畫; 未改接者為原物件', () => {
        const L = layout([{ id: 'G', name: 'G', nodeIds: ['Q', 'R'] }], ['G'], { connsByLayer: [conns] })
        const box = L.boxes[0].boxId
        const out = L.connsByLayer[0]
        const proxies = out.filter(c => c.groupProxy)
        const pIn = proxies.find(c => c.from === 'P' && c.to === box)
        const pOut = proxies.find(c => c.from === box && c.to === 'P')
        expect(pIn.connIds).toEqual(['cPR', 'cPQ'])
        expect(pOut.connIds).toEqual(['cRP'])
        //沿用第一條底層連線之種類; 不帶轉折點與標籤文字
        expect(pIn.type).toBe('step')
        expect('points' in pIn || 'name' in pIn || 'description' in pIn).toBe(false)
        expect(pIn.id.startsWith(GROUP_PROXY_PREFIX)).toBe(true)
        expect(pIn.groupProxy).toBe(true)
        //Q→S 與 T→R 各為一條(端點對不同)
        expect(proxies.find(c => c.from === box && c.to === 'S').connIds).toEqual(['cQS'])
        expect(proxies.find(c => c.from === 'T' && c.to === box).connIds).toEqual(['cTR'])
        expect(proxies.length).toBe(4)
        //內部連線 cQR 不畫
        expect(out.some(c => c.id === 'cQR' || (c.connIds && c.connIds.includes('cQR')))).toBe(false)
        //未改接之連線為原物件(同一參照)
        expect(out.find(c => c.id === 'cPU')).toBe(conns[4])
        expect([...L.hiddenConns].sort()).toEqual(['cPQ', 'cPR', 'cQR', 'cQS', 'cRP', 'cTR'])
        expect(L.proxies.size).toBe(4)
        //宿主之連線物件不被改寫
        expect(conns[0]).toEqual({ id: 'cPR', from: 'P', to: 'R', type: 'step', name: 'pr', description: 'd', points: [[1, 2]] })
    })
    test('呈現沿用第一條底層連線之種類與線樣式(色、寬、箭頭、動畫、出入邊), 不取其後者(§15.5; 2026-12-09 外審 C-F7)', () => {
        const STYLE = ['type', 'edgeColor', 'edgeWidth', 'markerFrom', 'markerFromSize', 'markerTo', 'markerToSize', 'markerToFaceColor', 'animated', 'fromPosition', 'toPosition', 'markerStraight']
        const first = { id: 'c1', from: 'P', to: 'Q', type: 'straight', edgeColor: '#c0392b', edgeWidth: 3, markerFrom: 'arrow', markerFromSize: 7, markerTo: 'arrowclosed', markerToSize: 13, markerToFaceColor: '#00aa00', animated: true, fromPosition: 'left', toPosition: 'right', markerStraight: false }
        const second = { id: 'c2', from: 'P', to: 'R', type: 'smoothstep', edgeColor: '#2980b9', edgeWidth: 5, markerFrom: 'arrowclosed', markerFromSize: 9, markerTo: 'arrow', markerToSize: 11, markerToFaceColor: '#0000aa', animated: false, fromPosition: 'top', toPosition: 'bottom', markerStraight: true }
        //前提: 兩條之樣式逐鍵相異(取錯一條或取預設即測得)
        for (const key of STYLE) expect(second[key]).not.toEqual(first[key])
        const pick = (conns) => {
            const L = layout([{ id: 'G', name: 'G', nodeIds: ['Q', 'R'] }], ['G'], { connsByLayer: [conns] })
            const ps = L.connsByLayer[0].filter(c => c.groupProxy)
            expect(ps.length).toBe(1)
            return ps[0]
        }
        const p1 = pick([first, second])
        expect(p1.connIds).toEqual(['c1', 'c2'])
        for (const key of STYLE) expect(p1[key]).toEqual(first[key])
        //順序對調: 改取新的第一條
        const p2 = pick([second, first])
        expect(p2.connIds).toEqual(['c2', 'c1'])
        for (const key of STYLE) expect(p2[key]).toEqual(second[key])
    })
    test('兩端皆不可見而在不同之收合框者接於兩框之間', () => {
        const groups = [{ id: 'G1', name: 'a', nodeIds: ['Q', 'R'] }, { id: 'G2', name: 'b', nodeIds: ['S', 'T'] }]
        const L = layout(groups, ['G1', 'G2'], { connsByLayer: [conns] })
        const b1 = L.boxes.find(b => b.id === 'G1').boxId
        const b2 = L.boxes.find(b => b.id === 'G2').boxId
        const p = L.connsByLayer[0].filter(c => c.groupProxy && c.from === b1 && c.to === b2)
        expect(p.length).toBe(1)
        expect(p[0].connIds).toEqual(['cQS'])
        expect(L.connsByLayer[0].find(c => c.groupProxy && c.from === b2 && c.to === b1).connIds).toEqual(['cTR'])
    })
    test('全部展開時連線陣列之元素皆為原物件, 無代理連線', () => {
        const L = layout([{ id: 'G', name: 'G', nodeIds: ['Q', 'R'] }], [], { connsByLayer: [conns] })
        expect(L.connsByLayer[0].length).toBe(conns.length)
        L.connsByLayer[0].forEach((c, i) => expect(c).toBe(conns[i]))
        expect(L.hiddenConns.size).toBe(0)
    })
})

describe('GS5 圖層', () => {
    test('群組之圖層 = 其層之內容之圖層(levelLayer); 最上層 0', () => {
        const levelOf = (id) => (id === 'Q' || id === 'R' ? 'X' : null)
        const model = buildGroupModel([{ id: 'GX', name: 'x', nodeIds: ['Q', 'R'] }, { id: 'G0', name: 'y', nodeIds: ['S'] }], NODES, levelOf)
        const L = buildGroupLayout(model, [], env0({ levelLayer: (lv) => (lv === 'X' ? 3 : 0) }))
        expect(L.outlines.find(o => o.id === 'GX').layer).toBe(3)
        expect(L.outlines.find(o => o.id === 'G0').layer).toBe(0)
        const L2 = buildGroupLayout(model, ['GX'], env0({ levelLayer: (lv) => (lv === 'X' ? 3 : 0) }))
        expect(L2.boxes.find(b => b.id === 'GX').layer).toBe(3)
    })

    //2026-12-09 mutcheck 補案(M064): 群組在非最上層, 而 levelLayer 缺或對該層回假值(查不到該層之圖層)時, 取最上層 0, 不取第 1 層
    test('其層之圖層查不到(levelLayer 缺、或回 0/undefined/null/NaN)時取最上層 0, 不取第 1 層(外框與收合框皆然)', () => {
        const levelOf = (id) => (id === 'Q' || id === 'R' ? 'X' : null)
        const model = buildGroupModel([{ id: 'GX', name: 'x', nodeIds: ['Q', 'R'] }], NODES, levelOf)
        //前提: 群組確在非最上層(layerOfGroup 走 levelLayer 之分支)
        expect(model.byId.get('GX').level).toBe('X')
        const cases = [undefined, () => 0, () => undefined, () => null, () => NaN]
        for (const levelLayer of cases) {
            const L = buildGroupLayout(model, [], env0({ levelLayer }))
            expect(L.outlines.find(o => o.id === 'GX').layer).toBe(0)
            const L2 = buildGroupLayout(model, ['GX'], env0({ levelLayer }))
            expect(L2.boxes.find(b => b.id === 'GX').layer).toBe(0)
        }
        //對照: 有該層之圖層(>= 1)時照取(不被 || 0 吃掉)
        const L3 = buildGroupLayout(model, [], env0({ levelLayer: () => 1 }))
        expect(L3.outlines.find(o => o.id === 'GX').layer).toBe(1)
    })
})

describe('GS6 成員全部不可見', () => {
    test('不畫外框; 收合時不畫收合框且連線不改接(只隱藏)', () => {
        const conns = [{ id: 'c1', from: 'P', to: 'Q' }]
        const hide = (id) => (id === 'Q' || id === 'R' ? null : RECTS[id] || null)
        const L = layout([{ id: 'G', name: 'G', nodeIds: ['Q', 'R'] }], [], { rectOf: hide, connsByLayer: [conns] })
        expect(L.outlines).toEqual([])
        const L2 = layout([{ id: 'G', name: 'G', nodeIds: ['Q', 'R'] }], ['G'], { rectOf: hide, connsByLayer: [conns] })
        expect(L2.boxes).toEqual([])
        expect(L2.repOfNode.size).toBe(0)
        expect(L2.connsByLayer[0][0]).toBe(conns[0])
    })
})

describe('GS7 外審補案(2026-12-09)', () => {
    //子流程: Q、R 之 parent 為 P(P 展開, Q、R 可見); G = {P} 在最上層, H = {Q} 在 P 之層(兩者無上下關係)
    const levelOf = (id) => (id === 'Q' || id === 'R' ? 'P' : null)
    const desc = (id) => (id === 'P' ? ['Q', 'R'] : [])
    const subConns = [{ id: 'cQR', from: 'Q', to: 'R' }, { id: 'cSQ', from: 'S', to: 'Q' }]
    test('§15.4/§15.5 收合群組蓋住之子流程子孫: 其他群組不畫收合框或外框, 端點改接至最外層之收合框; 與群組及收合之順序無關', () => {
        const gA = [{ id: 'G', name: 'g', nodeIds: ['P'] }, { id: 'H', name: 'h', nodeIds: ['Q'] }]
        const variants = [[gA, ['G', 'H']], [gA, ['H', 'G']], [[gA[1], gA[0]], ['G', 'H']], [[gA[1], gA[0]], ['H', 'G']]]
        for (const [groups, collapsed] of variants) {
            const model = buildGroupModel(groups, NODES, levelOf)
            expect(model.list.slice().sort()).toEqual(['G', 'H']) //前提: 兩群組皆有效
            const L = buildGroupLayout(model, collapsed, env0({ descendantsOf: desc, connsByLayer: [subConns] }))
            //§15.4 上層(子流程之祖先)收合者, 其內之收合框不畫
            expect(L.boxes.map(b => b.id)).toEqual(['G'])
            const boxG = L.boxes[0].boxId
            //§15.5 改接至最外層之收合框
            expect(L.repOfNode.get('Q')).toBe(boxG)
            expect(L.repOfNode.get('R')).toBe(boxG)
            //Q→R 兩端落在同一個收合框: 不畫; S→Q 改接至 G 之收合框
            const out = L.connsByLayer[0]
            expect(out.length).toBe(1)
            expect([out[0].from, out[0].to, out[0].connIds]).toEqual(['S', boxG, ['cSQ']])
        }
        //H 展開而 G 收合: H 之外框亦不畫(成員不可見, §15.4)
        const L2 = buildGroupLayout(buildGroupModel(gA, NODES, levelOf), ['G'], env0({ descendantsOf: desc }))
        expect(L2.outlines).toEqual([])
        //對照: G 展開而 H 收合: H 之收合框照畫, Q 改接至 H 之收合框
        const L3 = buildGroupLayout(buildGroupModel(gA, NODES, levelOf), ['H'], env0({ descendantsOf: desc }))
        expect(L3.boxes.map(b => b.id)).toEqual(['H'])
        expect(L3.repOfNode.get('Q')).toBe(L3.boxes[0].boxId)
    })
    test('§15.5 宿主隱藏之底層連線不參與代理連線(不決定呈現、不計入 connIds); 順序對調結果相同', () => {
        const h = { id: 'h', from: 'P', to: 'Q', hidden: true, type: 'step' }
        const v = { id: 'v', from: 'P', to: 'R', type: 'bezier' }
        for (const conns of [[h, v], [v, h]]) {
            const L = layout([{ id: 'G', name: 'G', nodeIds: ['Q', 'R'] }], ['G'], { connsByLayer: [conns] })
            const px = L.connsByLayer[0].filter(c => c.groupProxy)
            expect(px.length).toBe(1)
            expect(px[0].hidden).toBeFalsy()
            expect(px[0].type).toBe('bezier')
            expect(px[0].connIds).toEqual(['v'])
        }
    })
    test('§15.5 宿主隱藏之節點不因收合而改接(其連線本就不畫); 其餘成員照常改接', () => {
        const nodeById = (id) => (id === 'Q' ? { ...NODES.find(n => n.id === 'Q'), hidden: true } : NODES.find(n => n.id === id) || null)
        const rectOf = (id) => (id === 'Q' ? null : RECTS[id] || null)
        const conns = [{ id: 'cPQ', from: 'P', to: 'Q' }, { id: 'cPR', from: 'P', to: 'R' }]
        const L = layout([{ id: 'G', name: 'G', nodeIds: ['Q', 'R'] }], ['G'], { nodeById, rectOf, connsByLayer: [conns] })
        expect(L.boxes.length).toBe(1)
        expect(L.repOfNode.has('Q')).toBe(false)
        expect(L.repOfNode.get('R')).toBe(L.boxes[0].boxId)
        const out = L.connsByLayer[0]
        //未改接之連線為原物件(端點 Q 為宿主隱藏, 繪製層不畫)
        expect(out.find(c => c.id === 'cPQ')).toBe(conns[0])
        expect(out.filter(c => c.groupProxy).map(c => c.connIds)).toEqual([['cPR']])
    })
    test('§15.5 合成 id 不與宿主之 id 相撞: 宿主之連線 id 恰為代理 id、節點 id 恰為收合框 id 者跳過', () => {
        const taken = GROUP_PROXY_PREFIX + '0'
        const hostConns = [{ id: 'cPQ', from: 'P', to: 'Q' }, { id: taken, from: 'P', to: 'S' }]
        const boxId0 = GROUP_BOX_PREFIX + 'string:G'
        const nodeById = (id) => (id === boxId0 ? { id: boxId0 } : NODES.find(n => n.id === id) || null)
        const L = layout([{ id: 'G', name: 'G', nodeIds: ['Q', 'R'] }], ['G'], { nodeById, conns: hostConns, connsByLayer: [hostConns] })
        const px = L.connsByLayer[0].filter(c => c.groupProxy)
        expect(px.length).toBe(1)
        expect(px[0].id).not.toBe(taken)
        expect(px[0].id.startsWith(GROUP_PROXY_PREFIX)).toBe(true)
        expect(L.boxes[0].boxId).not.toBe(boxId0)
        expect(L.boxes[0].boxId.startsWith(boxId0)).toBe(true)
        expect(px[0].to).toBe(L.boxes[0].boxId)
    })
    test('§15.5 代理連線之身分只認版面所建之物件(isGroupProxy); 宿主資料自帶 groupProxy 者不算', () => {
        expect(typeof GM.isGroupProxy).toBe('function')
        const conns = [{ id: 'cPQ', from: 'P', to: 'Q' }]
        const L = layout([{ id: 'G', name: 'G', nodeIds: ['Q', 'R'] }], ['G'], { connsByLayer: [conns] })
        const px = L.connsByLayer[0].find(c => c.groupProxy)
        expect(GM.isGroupProxy(px)).toBe(true)
        expect(GM.isGroupProxy({ ...px })).toBe(false)
        expect(GM.isGroupProxy({ id: 'e', from: 'P', to: 'Q', groupProxy: true })).toBe(false)
        expect(GM.isGroupProxy(null)).toBe(false)
    })
})
