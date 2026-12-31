/**
 * 群組之模型、收斂、opt 鍵與刪除清理(spec/流程_互動契約.md §15.1、§15.2、§15.4 樣式鍵、§15.7; Gitea #323 B 輪)。
 *
 * 規格:
 * M1 (§15.1/§15.2)有效之群組樹: parent 指向上層群組; 深度最上層 1; 葉節點含子孫群組之節點; list 依 opt.groups 之順序;
 *    無節點之群組不為有效群組。群組 id、nodeIds、parent 依比對鍵比對(§16.1: 1 與 '1' 同, 並存即依 ① 全部略過;
 *    原載「數值 1 與字串 '1' 為不同之群組」, 2026-12-10 改), 結果之 id 為原值。
 * M2 (§15.2, 裁示 5)五類衝突之收斂與輸入順序無關(opt.groups 倒序、各 nodeIds 倒序、二者皆倒序, 結果逐欄相同), 每類一則告知:
 *    ① id 無效或重複 → 全部略過; ② 節點屬多個群組 → 不屬任何群組; ③ 直屬節點跨層 → 整個群組略過(子群組改最上層);
 *    ④ parent 懸空/自身 → 最上層, 成環 → 環上全部最上層; ⑤ 與上層群組不同層 → 改最上層。
 * M3 (§15.2)告知訊息原文。
 * M4 (§15.4, 裁示 6, V3)群組之數值鍵接受數字字串; 值域外取預設並告知; 色鍵非空字串; 線樣式 solid/dashed/dotted 或數列;
 *    groups 前綴入未知鍵檢查(opt.groups 本身除外); opt.groups 非陣列告知一次。
 * M5 (§15.4)線樣式之 dasharray: solid 無、dashed 依線寬、dotted 為圓點。
 * M6 (§15.7, 裁示 D3)刪除清理: 就地 splice(陣列物件不換)、重複之 id 一併移除、紀錄依 opt.groups 之順序與原 nodeIds 之順序;
 *    無變動之群組不列; 群組本身不移除。
 * M7 (§15.4)收合框寬之 'auto': 節點寬度之眾數, 同數取大。
 * M8 (§15.4)頁籤之文字與字級(函式層): 標題未給(undefined/null)視為空字串; 字級未給或非有效數字時取各函式自身之預設,
 *    不取 0(寬高退化為 0)。2026-12-09 mutcheck 補案(M049、M051、M053; 呼叫端雖一律給有效值, 函式層之契約仍須成立)。
 */
import { buildGroupModel, groupIssueMessages, GROUP_ISSUE_MESSAGES, hasGroups, isGroupId, modeWidth, estimateTextWidth, groupTitleLines, groupTabMetrics, groupTabRect } from '../src/js/groupModel.mjs'
import { groupLineDash } from '../src/js/groupStyle.mjs'
import { resolveOptValue, collectOptIssues, OPT_SPEC } from '../src/js/resolveOpt.mjs'
import { cleanGroupNodeIds } from '../src/js/graphMutation.mjs'

const nodesOf = (ids) => ids.map(id => ({ id, position: { x: 0, y: 0 } }))
const k = (id) => (typeof id) + ':' + String(id)
const sortK = (a) => a.map(k).sort()
//模型之摘要(與順序無關之比較用): 每個有效群組之 parent/depth/level/直屬/子群組/葉之集合、各節點之直屬群組、告知
const summary = (m) => {
    const g = {}
    for (const [id, e] of m.byId) {
        g[k(id)] = { parent: e.parent === null ? null : k(e.parent), depth: e.depth, level: e.level, direct: sortK(e.direct), kids: sortK(e.kids), leaves: sortK(e.leaves) }
    }
    const own = {}
    for (const [n, gid] of m.groupOfNode) own[k(n)] = k(gid)
    return { g, own, roots: sortK(m.roots), issues: { ...m.issues } }
}
const clone = (gs) => gs.map(x => (x && typeof x === 'object' ? { ...x, nodeIds: Array.isArray(x.nodeIds) ? x.nodeIds.slice() : x.nodeIds } : x))
//四種順序: 原序、opt.groups 倒序、nodeIds 倒序、二者皆倒序
const variants = (gs) => {
    const revIds = (a) => clone(a).map(x => (x && Array.isArray(x.nodeIds) ? { ...x, nodeIds: x.nodeIds.slice().reverse() } : x))
    return [clone(gs), clone(gs).reverse(), revIds(gs), revIds(gs).reverse()]
}
const expectOrderFree = (gs, nodes, levelOf) => {
    const vs = variants(gs).map(v => summary(buildGroupModel(v, nodes, levelOf)))
    for (let i = 1; i < vs.length; i++) expect(vs[i]).toEqual(vs[0])
    return vs[0]
}

describe('M1 有效之群組樹', () => {
    const nodes = nodesOf(['n1', 'n2', 'n3', 'n4', 'n5', '1'])
    test('parent、深度、葉、list 順序; 無節點之群組不為有效群組', () => {
        const gs = [
            { id: 'G3', name: 'g3', nodeIds: ['n4'], parent: 'G2' },
            { id: 'G1', name: 'g1', nodeIds: ['n1', 'n2'] },
            { id: 'G4', name: 'g4', nodeIds: ['nX'] },
            { id: 'G2', name: 'g2', nodeIds: ['n3'], parent: 'G1' },
        ]
        const m = buildGroupModel(gs, nodes)
        expect(m.list).toEqual(['G3', 'G1', 'G2'])
        expect(m.byId.has('G4')).toBe(false)
        expect(m.roots).toEqual(['G1'])
        expect(m.byId.get('G1').depth).toBe(1)
        expect(m.byId.get('G2').depth).toBe(2)
        expect(m.byId.get('G3').depth).toBe(3)
        expect(m.byId.get('G1').leaves.sort()).toEqual(['n1', 'n2', 'n3', 'n4'])
        expect(m.byId.get('G2').leaves.sort()).toEqual(['n3', 'n4'])
        expect(m.groupOfNode.get('n3')).toBe('G2')
        expect(m.byId.get('G1').level).toBeNull()
        expect(Object.values(m.issues).every(v => v === false)).toBe(true)
    })
    test('群組 id 1 與 \'1\' 為同一 id: 並存即依 ① 全部略過並告知, 與順序無關(§16.1, §15.2 ①)', () => {
        const gs = [{ id: 1, nodeIds: ['n1'] }, { id: '1', nodeIds: ['n2'] }, { id: 'K', nodeIds: ['n3'] }]
        const s = expectOrderFree(gs, nodes)
        expect(Object.keys(s.g)).toEqual([k('K')])
        expect(s.issues.invalidId).toBe(true)
    })
    test('nodeIds 之 1 指 id \'1\' 之節點; parent \'7\' 指 id 7 之群組; 結果之 id 為原值(§16.1②)', () => {
        const m = buildGroupModel([{ id: 7, nodeIds: ['n1'] }, { id: 'G', nodeIds: [1], parent: '7' }], nodes)
        expect(m.list).toEqual([7, 'G'])
        expect(m.byId.get('G').direct).toEqual(['1'])
        expect(m.byId.get('G').parent).toBe(7)
        expect(m.byId.get('G').depth).toBe(2)
        expect(m.byId.get('7').kids).toEqual(['G'])
        expect(m.groupOfNode.get(1)).toBe('G')
        expect(m.issues.invalidId).toBe(false)
        expect(m.issues.dangling).toBe(false)
    })
    test('節點清單內之非物件之項略過、不拋錯(§16.2 非物件之項含 null; 函式層之契約; 2026-12-10 mutcheck 補案 M065)', () => {
        const m = buildGroupModel([{ id: 'G', nodeIds: ['n1', 'n2'] }], [null, undefined, 0, { id: 'n1' }, { id: 'n2' }])
        //§15.1 群組之直屬節點為 nodeIds 中存在之節點; 非物件之項不影響其餘節點之歸屬
        expect(m.list).toEqual(['G'])
        expect(m.byId.get('G').direct).toEqual(['n1', 'n2'])
        expect(m.issues.dangling).toBe(false)
    })
    test('name 為數字者以其文字(0 為 \'0\'; 原載空字串, 2026-12-31 改), 其他非字串視為空字串; nodeIds 非陣列視為空; parent 為 undefined/null/\'\' 皆為最上層', () => {
        const m = buildGroupModel([
            { id: 'A', name: 5, nodeIds: ['n1'], parent: '' },
            { id: 'B', nodeIds: 'n2', parent: null },
            { id: 'C', nodeIds: ['n3'] },
        ], nodes)
        expect(m.byId.get('A').name).toBe('5')
        expect([0, 'x', '', true, {}, ['a'], null, undefined].map(name => buildGroupModel([{ id: 'A', name, nodeIds: ['n1'] }], nodes).byId.get('A').name))
            .toEqual(['0', 'x', '', '', '', '', '', ''])
        expect(m.byId.has('B')).toBe(false)
        expect(m.roots).toEqual(['A', 'C'])
        expect(m.issues.dangling).toBe(false)
    })
    test('opt.groups 內非物件之項(含帶 id 與 nodeIds 之陣列、函式)略過, 併入 ① 之告知(§15.1; 2026-12-09 mutcheck 補案 M012)', () => {
        const arr = Object.assign(['n1'], { id: 'A', nodeIds: ['n1'] })
        const fn = Object.assign(function () {}, { id: 'F', nodeIds: ['n2'] })
        const m = buildGroupModel([arr, fn, { id: 'C', nodeIds: ['n3'] }], nodes)
        expect(m.list).toEqual(['C'])
        expect(m.byId.has('A')).toBe(false)
        expect(m.byId.has('F')).toBe(false)
        expect(m.issues.invalidId).toBe(true)
        //對照: 同欄位之一般物件為有效群組(前提: 略過只因項之型別)
        const ok = buildGroupModel([{ id: 'A', nodeIds: ['n1'] }, { id: 'F', nodeIds: ['n2'] }], nodes)
        expect(ok.list).toEqual(['A', 'F'])
        expect(ok.issues.invalidId).toBe(false)
    })
    test('hasGroups / isGroupId', () => {
        expect(hasGroups(undefined)).toBe(false)
        expect(hasGroups([])).toBe(false)
        expect(hasGroups({})).toBe(false)
        expect(hasGroups([{}])).toBe(true)
        expect(isGroupId('a')).toBe(true)
        expect(isGroupId(2)).toBe(true)
        expect(isGroupId(NaN)).toBe(false)
        expect(isGroupId(Infinity)).toBe(false)
        expect(isGroupId(null)).toBe(false)
    })
})

describe('M2 五類衝突之收斂與輸入順序無關(裁示 5)', () => {
    const nodes = nodesOf(['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7'])
    test('① id 無效或重複: 全部略過(不取第一個)', () => {
        const gs = [{ id: 'D', nodeIds: ['n1'] }, { id: {}, nodeIds: ['n2'] }, 'x', { id: NaN, nodeIds: ['n3'] }, { id: 'D', nodeIds: ['n4'] }, { id: 'E', nodeIds: ['n5'] }]
        const s = expectOrderFree(gs, nodes)
        expect(Object.keys(s.g)).toEqual(['string:E'])
        expect(s.issues.invalidId).toBe(true)
    })
    test('② 節點屬多個群組: 該節點不屬任何群組; 同一群組重複列出不算', () => {
        const gs = [{ id: 'G1', nodeIds: ['n1', 'n2', 'n2'] }, { id: 'G2', nodeIds: ['n1', 'n3'] }]
        const s = expectOrderFree(gs, nodes)
        expect(s.g['string:G1'].direct).toEqual(['string:n2'])
        expect(s.g['string:G2'].direct).toEqual(['string:n3'])
        expect(s.own['string:n1']).toBeUndefined()
        expect(s.issues.multiGroup).toBe(true)
    })
    test('③ 直屬節點跨層: 整個群組略過, 其子群組改為最上層', () => {
        const lv = { n1: null, n2: 'P', n3: null }
        const levelOf = (id) => (id in lv ? lv[id] : null)
        const gs = [{ id: 'G1', nodeIds: ['n1', 'n2'] }, { id: 'G2', nodeIds: ['n3'], parent: 'G1' }]
        const s = expectOrderFree(gs, nodes, levelOf)
        expect(s.g['string:G1']).toBeUndefined()
        expect(s.g['string:G2'].parent).toBeNull()
        expect(s.issues.mixedLevel).toBe(true)
        //G2 指向被略過之群組: 依 ④ 懸空亦告知
        expect(s.issues.dangling).toBe(true)
    })
    test('④ parent 懸空或指向自身: 最上層', () => {
        const gs = [{ id: 'G1', nodeIds: ['n1'], parent: 'nope' }, { id: 'G2', nodeIds: ['n2'], parent: 'G2' }]
        const s = expectOrderFree(gs, nodes)
        expect(s.g['string:G1'].parent).toBeNull()
        expect(s.g['string:G2'].parent).toBeNull()
        expect(s.issues.dangling).toBe(true)
        expect(s.issues.cycle).toBe(false)
    })
    test('④ 成環: 環上全部群組皆為最上層; 掛在環上之群組仍為其子', () => {
        const gs = [
            { id: 'G1', nodeIds: ['n1'], parent: 'G3' },
            { id: 'G2', nodeIds: ['n2'], parent: 'G1' },
            { id: 'G3', nodeIds: ['n3'], parent: 'G2' },
            { id: 'G4', nodeIds: ['n4'], parent: 'G1' },
        ]
        const s = expectOrderFree(gs, nodes)
        for (const id of ['G1', 'G2', 'G3']) expect(s.g['string:' + id].parent).toBeNull()
        expect(s.g['string:G4'].parent).toBe('string:G1')
        expect(s.g['string:G4'].depth).toBe(2)
        expect(s.issues.cycle).toBe(true)
    })
    test('⑤ 與上層群組不同層: 改為最上層; 無直屬節點而子群組不同層者, 子群組皆改最上層且本身無節點', () => {
        const lv = { n1: null, n2: 'P', n3: null, n4: 'P' }
        const levelOf = (id) => (id in lv ? lv[id] : null)
        const gs = [
            { id: 'G1', nodeIds: ['n1'] },
            { id: 'G2', nodeIds: ['n2'], parent: 'G1' },
            { id: 'H', nodeIds: [] },
            { id: 'H1', nodeIds: ['n3'], parent: 'H' },
            { id: 'H2', nodeIds: ['n4'], parent: 'H' },
        ]
        const s = expectOrderFree(gs, nodes, levelOf)
        expect(s.g['string:G2'].parent).toBeNull()
        expect(s.g['string:G2'].level).toBe('P')
        expect(s.g['string:H']).toBeUndefined()
        expect(s.g['string:H1'].parent).toBeNull()
        expect(s.g['string:H2'].parent).toBeNull()
        expect(s.issues.levelMismatch).toBe(true)
    })
    test('無直屬節點而子群組同層者, 取子群組之層', () => {
        const lv = { n1: 'P', n2: 'P' }
        const levelOf = (id) => (id in lv ? lv[id] : null)
        const gs = [{ id: 'H', nodeIds: [] }, { id: 'H1', nodeIds: ['n1'], parent: 'H' }, { id: 'H2', nodeIds: ['n2'], parent: 'H' }]
        const s = expectOrderFree(gs, nodes, levelOf)
        expect(s.g['string:H'].level).toBe('P')
        expect(s.g['string:H'].kids).toEqual(['string:H1', 'string:H2'])
        expect(s.issues.levelMismatch).toBe(false)
    })
})

describe('M3 告知訊息原文', () => {
    test('依固定順序, 每類一則', () => {
        expect(GROUP_ISSUE_MESSAGES).toEqual({
            notArray: 'invalid opt.groups: must be an array, using no groups',
            invalidId: 'invalid opt.groups: group ids must be unique strings or numbers, ignoring those groups',
            multiGroup: 'invalid opt.groups: a node belongs to more than one group, using no group for it',
            mixedLevel: 'invalid opt.groups: nodes of a group must be on the same level, ignoring the group',
            dangling: 'invalid group.parent: must be the id of another group, using top level',
            cycle: 'invalid group.parent: parent chain forms a cycle, using top level',
            levelMismatch: 'invalid group.parent: parent group is on a different level, using top level',
        })
        const m = buildGroupModel([{ id: 'G', nodeIds: ['n1'], parent: 'x' }, { id: 'G', nodeIds: [] }, { id: 'A', nodeIds: ['n1'] }], nodesOf(['n1']))
        expect(groupIssueMessages(m)).toEqual([GROUP_ISSUE_MESSAGES.invalidId])
        expect(groupIssueMessages(null)).toEqual([])
    })
})

describe('M4 群組之 opt 鍵(裁示 6; V3: 數值鍵接受數字字串)', () => {
    const NUM_KEYS = ['groupsLineWidth', 'groupsTitleFontSize', 'groupsBoxHeight']
    test('全部純量鍵登記於 OPT_SPEC(16 鍵), 文字鍵 kind text', () => {
        const keys = Object.keys(OPT_SPEC).filter(x => x.indexOf('groups') === 0).sort()
        expect(keys).toEqual(['groupsBackgroundColor', 'groupsBoxBackgroundColor', 'groupsBoxHeight', 'groupsBoxTextColor', 'groupsBoxWidth', 'groupsCollapseBtnTooltip', 'groupsCountText', 'groupsExpandBtnTooltip', 'groupsLineColor', 'groupsLineStyle', 'groupsLineWidth', 'groupsTitleBackgroundColor', 'groupsTitleBorderColor', 'groupsTitleColor', 'groupsTitleFontSize', 'groupsTitlePosition'])
        for (const t of ['groupsExpandBtnTooltip', 'groupsCollapseBtnTooltip', 'groupsCountText']) expect(OPT_SPEC[t].kind).toBe('text')
    })
    test('預設值(§15.4)', () => {
        const r = (key) => resolveOptValue({}, key)
        expect(r('groupsLineWidth')).toBe(1.3)
        expect(r('groupsLineStyle')).toBe('dashed')
        expect(r('groupsLineColor')).toBe('#8a94a0')
        expect(r('groupsBackgroundColor')).toBe('rgba(138,148,160,0.06)')
        expect(r('groupsTitleFontSize')).toBe(12.5)
        expect(r('groupsTitleColor')).toBe('#3d4753')
        expect(r('groupsTitleBorderColor')).toBe('#8a94a0')
        expect(r('groupsTitleBackgroundColor')).toBe('#e9edf1')
        expect(r('groupsTitlePosition')).toBe('auto')
        expect(r('groupsBoxBackgroundColor')).toBe('#f6f7f9')
        expect(r('groupsBoxTextColor')).toBe('#5a6470')
        expect(r('groupsBoxWidth')).toBe('auto')
        expect(r('groupsBoxHeight')).toBe(46)
        expect(r('groupsExpandBtnTooltip')).toBe('Expand {name}')
        expect(r('groupsCollapseBtnTooltip')).toBe('Collapse {name}')
        expect(r('groupsCountText')).toBe('{n} nodes')
    })
    test('數值鍵: 數字字串即數值; 值域外取預設並告知(不含傳入之值)', () => {
        expect(resolveOptValue({ groupsLineWidth: '2' }, 'groupsLineWidth')).toBe(2)
        expect(resolveOptValue({ groupsLineWidth: ' 0 ' }, 'groupsLineWidth')).toBe(0)
        expect(resolveOptValue({ groupsTitleFontSize: '14.5' }, 'groupsTitleFontSize')).toBe(14.5)
        expect(resolveOptValue({ groupsBoxHeight: '60' }, 'groupsBoxHeight')).toBe(60)
        expect(resolveOptValue({ groupsBoxWidth: '120' }, 'groupsBoxWidth')).toBe(120)
        expect(resolveOptValue({ groupsBoxWidth: 'auto' }, 'groupsBoxWidth')).toBe('auto')
        //值域外
        expect(resolveOptValue({ groupsTitleFontSize: '0' }, 'groupsTitleFontSize')).toBe(12.5)
        expect(resolveOptValue({ groupsBoxHeight: 10 }, 'groupsBoxHeight')).toBe(46)
        expect(resolveOptValue({ groupsLineWidth: -1 }, 'groupsLineWidth')).toBe(1.3)
        expect(resolveOptValue({ groupsLineWidth: 'abc' }, 'groupsLineWidth')).toBe(1.3)
        expect(resolveOptValue({ groupsBoxWidth: -5 }, 'groupsBoxWidth')).toBe('auto')
        const msgs = collectOptIssues({ groupsTitleFontSize: '0', groupsBoxHeight: 10, groupsBoxWidth: 'wide', groupsLineWidth: '2' })
        expect(msgs).toEqual([
            'invalid opt.groupsTitleFontSize: must be a number greater than 0, using default 12.5',
            'invalid opt.groupsBoxHeight: must be a number of at least 24, using default 46',
            `invalid opt.groupsBoxWidth: must be 'auto' or a positive number, using default 'auto'`,
        ])
        for (const key of NUM_KEYS) expect(collectOptIssues({ [key]: String(resolveOptValue({}, key)) })).toEqual([])
    })
    test('色鍵與線樣式', () => {
        expect(resolveOptValue({ groupsLineColor: ' ' }, 'groupsLineColor')).toBe('#8a94a0')
        expect(resolveOptValue({ groupsLineColor: 'red' }, 'groupsLineColor')).toBe('red')
        expect(resolveOptValue({ groupsLineStyle: 'dotted' }, 'groupsLineStyle')).toBe('dotted')
        expect(resolveOptValue({ groupsLineStyle: '6 4' }, 'groupsLineStyle')).toBe('6 4')
        expect(resolveOptValue({ groupsLineStyle: 'wavy' }, 'groupsLineStyle')).toBe('dashed')
        expect(collectOptIssues({ groupsLineColor: '', groupsLineStyle: 'wavy' })).toEqual([
            `invalid opt.groupsLineColor: must be a color string, using default '#8a94a0'`,
            `invalid opt.groupsLineStyle: must be 'solid', 'dashed', 'dotted' or a dash array such as '6 4', using default 'dashed'`,
        ])
        expect(collectOptIssues({ groupsTitlePosition: 'top' })).toEqual([`invalid opt.groupsTitlePosition: must be one of 'auto', 'left', 'center', 'right', using default 'auto'`])
        //值域內之四值不告知、照用(2026-12-09 mutcheck 補案 M100)
        for (const v of ['auto', 'left', 'center', 'right']) {
            expect(collectOptIssues({ groupsTitlePosition: v })).toEqual([])
            expect(resolveOptValue({ groupsTitlePosition: v }, 'groupsTitlePosition')).toBe(v)
        }
    })
    test('groups 前綴入未知鍵檢查; opt.groups 本身除外; 非陣列告知一次; 文字鍵非字串', () => {
        expect(collectOptIssues({ groupsLineColour: 'red', groups: [] })).toEqual(['unknown opt keys ignored: groupsLineColour'])
        expect(collectOptIssues({ groups: {} })).toEqual([GROUP_ISSUE_MESSAGES.notArray])
        expect(collectOptIssues({ groups: null })).toEqual([])
        expect(collectOptIssues({ groupsCountText: 5 })).toEqual(['opt texts must be strings, defaults used for: groupsCountText'])
    })
})

describe('M5 線樣式之 dasharray(只影響繪製)', () => {
    test('solid / dashed / dotted / 數列', () => {
        expect(groupLineDash('solid', 2)).toEqual({ dasharray: null, cap: null })
        expect(groupLineDash('dashed', 1.3)).toEqual({ dasharray: '6 4', cap: null })
        expect(groupLineDash('dashed', 3)).toEqual({ dasharray: '12 9', cap: null })
        expect(groupLineDash('dotted', 1.3)).toEqual({ dasharray: '0 3.25', cap: 'round' })
        expect(groupLineDash('dotted', 1)).toEqual({ dasharray: '0 3', cap: 'round' })
        expect(groupLineDash('6, 4', 1)).toEqual({ dasharray: '6 4', cap: null })
        //數列含 0(resolveOpt 之數列樣式接受 0): 0 照留(2026-12-09 mutcheck 補案 M079)
        expect(resolveOptValue({ groupsLineStyle: '0 4' }, 'groupsLineStyle')).toBe('0 4')
        expect(groupLineDash('0 4', 1)).toEqual({ dasharray: '0 4', cap: null })
    })
})

describe('M6 刪除後之群組清理(D3)', () => {
    test('就地 splice、重複一併移除、紀錄之順序; 群組本身不移除', () => {
        const g1ids = ['P', 'Q', 'P', 'R']
        const groups = [{ id: 'G0', nodeIds: ['Z'] }, { id: 'G1', nodeIds: g1ids }, { id: 'G2', nodeIds: ['Q'] }, { id: 'G3', nodeIds: 'P' }, null]
        const rec = cleanGroupNodeIds(groups, ['Q', 'P'])
        expect(rec).toEqual([{ id: 'G1', nodeIds: ['P', 'Q', 'P'] }, { id: 'G2', nodeIds: ['Q'] }])
        expect(groups[1].nodeIds).toBe(g1ids)
        expect(g1ids).toEqual(['R'])
        expect(groups[2].nodeIds).toEqual([])
        expect(groups.length).toBe(5)
        expect(groups[0].nodeIds).toEqual(['Z'])
        expect(cleanGroupNodeIds(groups, [])).toEqual([])
        expect(cleanGroupNodeIds(undefined, ['P'])).toEqual([])
        //被刪之 id 含 undefined(無 id 之節點)時, 不誤配 nodeIds 之越界位置(2026-12-09 mutcheck 補案 M002)
        const g4 = ['a']
        expect(cleanGroupNodeIds([{ id: 'G4', nodeIds: g4 }], [undefined])).toEqual([])
        expect(g4).toEqual(['a'])
    })
})

describe('M7 收合框寬之 auto', () => {
    test('眾數, 同數取大; 無有效寬度取 fallback', () => {
        expect(modeWidth([100, 120, 120, 100, 150], 99)).toBe(120)
        expect(modeWidth([100, 100, 120], 99)).toBe(100)
        expect(modeWidth([], 150)).toBe(150)
        expect(modeWidth([0, NaN, -3], 150)).toBe(150)
    })
})

describe('M8 頁籤之文字與字級(函式層)', () => {
    //§15.4: 標題寬以字級估算(ASCII 字級 × 0.56, 其餘字級); 寬 = 24 + 標題寬 + 10; 高 = max(22, ⌈字級 + 9.5⌉) + ⌈字級 × 1.3⌉ × (行數 − 1)
    //字級未給或非有效數字(undefined、null、0、NaN、''、非數字字串、false): estimateTextWidth 取 12, groupTabMetrics 取 12.5(opt.groupsTitleFontSize 之預設)
    const BAD_FS = [undefined, null, 0, NaN, '', 'abc', false]

    test('estimateTextWidth: ASCII 取字級 0.56 倍、其餘取字級; 數字字串之字級照用', () => {
        expect(estimateTextWidth('AB', 10)).toBeCloseTo(11.2, 9)
        expect(estimateTextWidth('中', 10)).toBe(10)
        expect(estimateTextWidth('A中', 10)).toBeCloseTo(15.6, 9)
        expect(estimateTextWidth('中', '20')).toBe(20)
    })

    test('estimateTextWidth: 字級為假值或非有效數字時取 12, 不取 0(M049)', () => {
        for (const fs of BAD_FS) {
            expect(estimateTextWidth('中文', fs)).toBe(24)
            expect(estimateTextWidth('AB', fs)).toBeCloseTo(13.44, 9)
        }
    })

    test('estimateTextWidth: 標題為 undefined/null 視為空字串(寬 0), 其餘照字串化(M051 同形之 :248)', () => {
        expect(estimateTextWidth(undefined, 10)).toBe(0)
        expect(estimateTextWidth(null, 10)).toBe(0)
        expect(estimateTextWidth('', 10)).toBe(0)
        //數字 0 與 false 非 nullish, 照字串化('0'、'false')
        expect(estimateTextWidth(0, 10)).toBeCloseTo(5.6, 9)
        expect(estimateTextWidth(12345, 10)).toBeCloseTo(28, 9)
    })

    test('groupTitleLines: 原文換行即分行(\\n、\\r\\n、\\r); 標題為 undefined/null 視為空字串, 不得變成 "undefined"/"null"(M051)', () => {
        expect(groupTitleLines('a\nb\r\nc\rd')).toEqual(['a', 'b', 'c', 'd'])
        expect(groupTitleLines('one')).toEqual(['one'])
        expect(groupTitleLines('')).toEqual([''])
        expect(groupTitleLines(undefined)).toEqual([''])
        expect(groupTitleLines(null)).toEqual([''])
        //非 nullish 之非字串名稱照字串化
        expect(groupTitleLines(0)).toEqual(['0'])
        expect(groupTitleLines(12)).toEqual(['12'])
        expect(groupTitleLines(false)).toEqual(['false'])
    })

    test('groupTabMetrics: 行高 ⌈字級 × 1.3⌉、單行高 max(22, ⌈字級 + 9.5⌉); 字級為假值或非有效數字時取 12.5(M053)', () => {
        expect(groupTabMetrics(12.5)).toEqual({ lineHeight: 17, singleHeight: 22 })
        expect(groupTabMetrics(16)).toEqual({ lineHeight: 21, singleHeight: 26 })
        //字級很小時單行高取下限 22
        expect(groupTabMetrics(5)).toEqual({ lineHeight: 7, singleHeight: 22 })
        for (const fs of BAD_FS) expect(groupTabMetrics(fs)).toEqual({ lineHeight: 17, singleHeight: 22 })
    })

    test('groupTabRect: 標題與字級皆未給時, 空標題之頁籤寬 34(24 + 0 + 10)、高 22; 兩行時加一個預設行高(M051、M053 之組合)', () => {
        const anchor = { x: 100, y: 200, w: 300, h: 80 }
        expect(groupTabRect(anchor, undefined, undefined, 'left')).toEqual({ x: 112, y: 178, w: 34, h: 22 })
        expect(groupTabRect(anchor, null, NaN, 'right')).toEqual({ x: 100 + 300 - 12 - 34, y: 178, w: 34, h: 22 })
        //兩行: 高 = 22 + 17; 寬 = 24 + max(估算寬 'a'、'bb'; 字級 12) + 10
        const t = groupTabRect(anchor, 'a\nbb', undefined, 'left')
        expect(t.h).toBe(39)
        expect(t.y).toBe(200 - 39)
        expect(t.w).toBeCloseTo(24 + 2 * 12 * 0.56 + 10, 9)
    })
})
