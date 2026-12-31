/**
 * opt 規格之釘住表(輸入參數之檢測機制 K3、V4、V5; 每鍵之預設與值域為契約之一部分, 與 README 之設定表一致):
 * T1 逐鍵預設: 未給(空 opt)時每個非文字鍵之取值等於下表字面值(表為字面常數, 不由 OPT_SPEC 衍生, 故規格表之預設被改即失敗)。
 * T2 數值鍵之下界: 低於下界 → 預設; 恰為下界 → (不含者)預設 /(含者)下界; 高於下界 → 採用(數字或十進位字串, 轉為 Number)。
 * T3 enum 鍵之合格值全集(字面)。
 * T4 無效值之告知: opt.debug 之逐鍵警告與 collectOptIssues 同一句(種類描述與預設之描述), 合格值不警告。
 * T5 resolveOpt(全鍵一次解析)之鍵名對應(opt 鍵 width / height 對應 widthInp / heightInp)。
 * T6 未知 kind 之規格拋錯; 資料鍵(opt.nodes / opt.conns / opt.groups)與純量鍵同一讀取規則(一般物件、自有屬性)。
 * T7 本輪外審核出之同一鍵單一解讀: 預設箭頭之 '' 為合法值; 子流程內連線之轉折點座標收十進位字串;
 *    節點之疊序數值(hostNodeZ)與 NodeWrapper 寫入 CSS 之 z-index 同值。
 */
import { mount } from '@vue/test-utils'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import WFlowVue from '../src/components/WFlowVue.vue'
import NodeFace from '../src/components/nodes/NodeFace.vue'
import {
    OPT_SPEC, resolveOpt, resolveOptValue, resolveDefNode, resolveDefConn, collectOptIssues, readDataKey,
} from '../src/js/resolveOpt.mjs'
import { estimateTextWidth } from '../src/js/groupModel.mjs'
import { resolveLineStyle } from '../src/js/edgeMarker.mjs'
import { buildSubflowScene, toDataPoints, hostNodeZ } from '../src/js/subflowScene.mjs'
import { buildSubflowTree } from '../src/js/subflowTree.mjs'

//[名稱(opt 鍵或 def 鍵), 欄名(OPT 為 opt 鍵), kind, 預設, (num)下界, (num)是否不含下界, (enum)合格值]
const OPT_ROWS = [
    ['widthInp', 'width', 'num', 800, 0, true],
    ['heightInp', 'height', 'num', 600, 0, true],
    ['nodesDraggable', 'nodesDraggable', 'bool', true],
    ['nodesConnectable', 'nodesConnectable', 'bool', true],
    ['nodesResizable', 'nodesResizable', 'bool', true],
    ['elementsSelectable', 'elementsSelectable', 'bool', true],
    ['selectNodesOnDrag', 'selectNodesOnDrag', 'bool', true],
    ['multiSelectEnabled', 'multiSelectEnabled', 'bool', true],
    ['boxSelectionKeyCode', 'boxSelectionKeyCode', 'str', 'Shift'],
    ['multiSelectionKeyCode', 'multiSelectionKeyCode', 'str', 'Shift'],
    ['deleteKeyEnabled', 'deleteKeyEnabled', 'bool', false],
    ['deleteKeyCode', 'deleteKeyCode', 'str', 'Backspace'],
    ['snapToGrid', 'snapToGrid', 'bool', false],
    ['snapGridSize', 'snapGridSize', 'num', 20, 0, true],
    ['nodesSettingsEnabled', 'nodesSettingsEnabled', 'bool', true],
    ['connsSettingsEnabled', 'connsSettingsEnabled', 'bool', true],
    ['nodesSettingsTrigger', 'nodesSettingsTrigger', 'enum', 'dblclick', ['hover', 'click', 'dblclick']],
    ['connsSettingsTrigger', 'connsSettingsTrigger', 'enum', 'dblclick', ['hover', 'click', 'dblclick']],
    ['nodesSettingsExcludes', 'nodesSettingsExcludes', 'list', []],
    ['connsSettingsExcludes', 'connsSettingsExcludes', 'list', []],
    ['zoomOnScroll', 'zoomOnScroll', 'bool', true],
    ['zoomOnPinch', 'zoomOnPinch', 'bool', true],
    ['panOnDrag', 'panOnDrag', 'bool', true],
    ['zoomMin', 'zoomMin', 'num', 0.5, 0, false],
    ['zoomMax', 'zoomMax', 'num', 2, 0, true],
    ['zoom', 'zoom', 'num', 1, 0, true],
    ['center', 'center', 'point', [0, 0]],
    ['panLimits', 'panLimits', 'extent', null],
    ['fitViewOnInit', 'fitViewOnInit', 'notFalse', true],
    ['defConnCreatingType', 'defConnCreatingType', 'str', 'bezier'],
    ['defConnCreatingEdgeColor', 'defConnCreatingEdgeColor', 'color', '#b1b1b1'],
    ['defConnCreatingEdgeWidth', 'defConnCreatingEdgeWidth', 'num', 1, 0, false],
    ['defConnCreatingEdgeDasharray', 'defConnCreatingEdgeDasharray', 'strAny', '5 5'],
    ['platformBackgroundPatternType', 'platformBackgroundPatternType', 'str', 'dots'],
    ['platformBackgroundPatternGap', 'platformBackgroundPatternGap', 'num', 20, 0, false],
    ['platformBackgroundPatternSize', 'platformBackgroundPatternSize', 'num', 1, 0, false],
    ['platformBackgroundPatternColor', 'platformBackgroundPatternColor', 'color', '#81818a'],
    ['platformBackgroundColor', 'platformBackgroundColor', 'color', '#fff'],
    ['settingsPopupBackgroundColor', 'settingsPopupBackgroundColor', 'color', '#fff'],
    ['settingsPopupTextColor', 'settingsPopupTextColor', 'color', '#333'],
    ['settingsPopupTextFontSize', 'settingsPopupTextFontSize', 'str', '12px'],
    ['settingsPopupMaxHeight', 'settingsPopupMaxHeight', 'strAny', '400px'],
    ['inforPopupBackgroundColor', 'inforPopupBackgroundColor', 'color', '#fff'],
    ['inforPopupTitleTextColor', 'inforPopupTitleTextColor', 'color', '#333'],
    ['inforPopupTitleTextFontSize', 'inforPopupTitleTextFontSize', 'str', '12px'],
    ['inforPopupDescriptionTextColor', 'inforPopupDescriptionTextColor', 'color', '#888'],
    ['inforPopupDescriptionTextFontSize', 'inforPopupDescriptionTextFontSize', 'str', '10px'],
    ['nodesInfoPopupEnabled', 'nodesInfoPopupEnabled', 'notFalse', true],
    ['connsInfoPopupEnabled', 'connsInfoPopupEnabled', 'notFalse', true],
    ['funValidConnCreating', 'funValidConnCreating', 'fn', null],
    ['funConfirmDeleting', 'funConfirmDeleting', 'fn', null],
    ['nodesExpandEnabled', 'nodesExpandEnabled', 'notFalse', true],
    ['nodesExpandCorner', 'nodesExpandCorner', 'enum', 'top-left', ['top-left', 'top-right', 'bottom-right', 'bottom-left']],
    ['nodesSettingsCorner', 'nodesSettingsCorner', 'enum', 'auto', ['auto', 'top-left', 'top-right', 'bottom-right', 'bottom-left']],
    ['funGetSubflowTitle', 'funGetSubflowTitle', 'fn', null],
    ['nodesSubflowFrameCoversConns', 'nodesSubflowFrameCoversConns', 'bool', false],
    ['groupsLineWidth', 'groupsLineWidth', 'num', 1.3, 0, false],
    ['groupsLineStyle', 'groupsLineStyle', 'lineStyle', 'dashed'],
    ['groupsLineColor', 'groupsLineColor', 'color', '#8a94a0'],
    ['groupsBackgroundColor', 'groupsBackgroundColor', 'color', 'rgba(138,148,160,0.06)'],
    ['groupsTitleFontSize', 'groupsTitleFontSize', 'num', 12.5, 0, true],
    ['groupsTitleColor', 'groupsTitleColor', 'color', '#3d4753'],
    ['groupsTitleBorderColor', 'groupsTitleBorderColor', 'color', '#8a94a0'],
    ['groupsTitleBackgroundColor', 'groupsTitleBackgroundColor', 'color', '#e9edf1'],
    ['groupsTitlePosition', 'groupsTitlePosition', 'enum', 'auto', ['auto', 'left', 'center', 'right']],
    ['groupsBoxBackgroundColor', 'groupsBoxBackgroundColor', 'color', '#f6f7f9'],
    ['groupsBoxTextColor', 'groupsBoxTextColor', 'color', '#5a6470'],
    ['groupsBoxWidth', 'groupsBoxWidth', 'numOrAuto', 'auto'],
    ['groupsBoxHeight', 'groupsBoxHeight', 'num', 46, 24, false],
]
const DEF_NODE_ROWS = [
    ['defNodeShape', 'shape', 'str', 'rectangle'],
    ['defNodeWidth', 'width', 'num', 100, 0, true],
    ['defNodeHeight', 'height', 'num', 40, 0, true],
    ['defNodeFontSize', 'fontSize', 'num', 12, 0, true],
    ['defNodeFontSizeMin', 'fontSizeMin', 'num', 1, 0, true],
    ['defNodeFontSizeMax', 'fontSizeMax', 'num', 72, 0, true],
    ['defNodeFontColor', 'fontColor', 'color', '#333333'],
    ['defNodeFaceColor', 'faceColor', 'color', '#ffffff'],
    ['defNodeEdgeColor', 'edgeColor', 'color', '#bbbbbb'],
    ['defNodeEdgeWidth', 'edgeWidth', 'num', 1, 0, false],
    ['defNodeOuterCornerAnchor', 'outerCornerAnchor', 'enum', 'arc', ['box', 'arc']],
    ['defNodePopupDirection', 'popupDirection', 'str', 'right'],
    ['defHandleFaceColor', 'handleFaceColor', 'color', '#555555'],
    ['defHandleEdgeColor', 'handleEdgeColor', 'color', '#ffffff'],
    ['defHandleEdgeWidth', 'handleEdgeWidth', 'num', 1, 0, false],
    ['defHandleSize', 'handleSize', 'num', 10, 0, true],
]
const DEF_CONN_ROWS = [
    ['defConnType', 'type', 'str', 'bezier'],
    ['defConnFontSize', 'fontSize', 'num', 10, 0, true],
    ['defConnFontSizeMin', 'fontSizeMin', 'num', 1, 0, true],
    ['defConnFontSizeMax', 'fontSizeMax', 'num', 72, 0, true],
    ['defConnFontColor', 'fontColor', 'color', '#333333'],
    ['defConnEdgeColor', 'edgeColor', 'color', '#b1b1b1'],
    ['defConnEdgeWidth', 'edgeWidth', 'num', 1, 0, false],
    ['defConnEdgeDasharray', 'edgeDasharray', 'strAny', ''],
    ['defConnFromPosition', 'fromPosition', 'str', 'bottom'],
    ['defConnToPosition', 'toPosition', 'str', 'top'],
    ['defConnMarkerFrom', 'markerFrom', 'strAny', ''],
    ['defConnMarkerFromSize', 'markerFromSize', 'num', 10, 0, true],
    ['defConnMarkerFromFaceColor', 'markerFromFaceColor', 'strAny', ''],
    ['defConnMarkerFromEdgeColor', 'markerFromEdgeColor', 'strAny', ''],
    ['defConnMarkerTo', 'markerTo', 'strAny', ''],
    ['defConnMarkerToSize', 'markerToSize', 'num', 10, 0, true],
    ['defConnMarkerToFaceColor', 'markerToFaceColor', 'strAny', ''],
    ['defConnMarkerToEdgeColor', 'markerToEdgeColor', 'strAny', ''],
    ['defConnMarkerStraight', 'markerStraight', 'bool', true],
    ['defConnAnimated', 'animated', 'bool', false],
    ['defOffset', 'defOffset', 'num', 24, 0, false],
    ['defConnPopupDirection', 'popupDirection', 'str', 'right'],
]

//統一成 { group, optKey(opt 上之鍵), name, kind, def, min, gt, values, read(opt) }
const ROWS = []
const push = (group, rows, reader) => {
    for (const [name, field, kind, def, a, b] of rows) {
        const e = { group, name, optKey: group === 'opt' ? field : name, kind, def, read: (opt) => reader(opt, name, field) }
        if (kind === 'num') { e.min = a; e.gt = b }
        if (kind === 'enum') e.values = a
        ROWS.push(e)
    }
}
push('opt', OPT_ROWS, (opt, name) => resolveOptValue(opt, name))
push('defNode', DEF_NODE_ROWS, (opt, name, field) => resolveDefNode(opt)[field])
push('defConn', DEF_CONN_ROWS, (opt, name, field) => resolveDefConn(opt)[field])

describe('T1 逐鍵預設(字面表)', () => {
    test('表列鍵數 = 規格之非文字、非 padding、非 borderRadius 之鍵數', () => {
        const nonText = Object.keys(OPT_SPEC).filter(k => !['text', 'padding'].includes(OPT_SPEC[k].kind))
        expect(OPT_ROWS.map(r => r[0]).sort()).toEqual(nonText.sort())
        expect(DEF_NODE_ROWS).toHaveLength(16) //另有 defNodeBorderRadius(borderRadius kind, 見 P1)
        expect(DEF_CONN_ROWS).toHaveLength(22)
    })
    test.each(ROWS.map(e => [e.name, e]))('%s 未給取預設', (name, e) => {
        expect(e.read({})).toEqual(e.def)
    })
    test('padding 預設 50(四邊); borderRadius 預設 null', () => {
        expect(resolveOptValue({}, 'fitViewPadding')).toEqual({ top: 50, right: 50, bottom: 50, left: 50 })
        expect(resolveDefNode({}).borderRadius).toBeNull()
    })
    test('panLimits 預設 null、center 預設為新陣列(改動回傳值不汙染預設)', () => {
        const a = resolveOptValue({}, 'center')
        a[0] = 99
        expect(resolveOptValue({}, 'center')).toEqual([0, 0])
    })
})

describe('T2 數值鍵之下界(含 / 不含)', () => {
    const NUM = ROWS.filter(e => e.kind === 'num').map(e => [e.name, e])
    test('數值鍵數(OPT 12、defNode 8、defConn 7), 防整列漏表', () => {
        expect(NUM).toHaveLength(27)
    })
    test.each(NUM)('%s: 低於下界取預設; 恰為下界依含否; 高於下界採用', (name, e) => {
        const at = (v) => e.read({ [e.optKey]: v })
        expect(at(e.min - 1)).toBe(e.def)
        expect(at(String(e.min - 1))).toBe(e.def)
        expect(at(e.min)).toBe(e.gt ? e.def : e.min)
        expect(at(String(e.min))).toBe(e.gt ? e.def : e.min)
        expect(at(e.min + 1)).toBe(e.min + 1)
        expect(at(String(e.min + 1))).toBe(e.min + 1)
        expect(at(` ${e.min + 2} `)).toBe(e.min + 2)
    })
})

describe('T3 enum 鍵之合格值全集', () => {
    const ENUMS = ROWS.filter(e => e.kind === 'enum').map(e => [e.name, e])
    test.each(ENUMS)('%s: 每個字面值採用, 其餘取預設', (name, e) => {
        for (const v of e.values) expect(e.read({ [e.optKey]: v })).toBe(v)
        expect(e.read({ [e.optKey]: 'bogus' })).toBe(e.def)
        if (e.group === 'opt') expect(OPT_SPEC[name].values).toEqual(e.values) //規格之值表與字面一致(多、少、換序皆失敗)
    })
})

//各 kind 之一個無效值(非預設者)
const BAD = { bool: 'x', notFalse: 'x', enum: 'zzz', fn: 'x', str: 5, strAny: 5, list: 'x', point: 'x', extent: 'x', num: 'abc', numOrAuto: 'abc', color: 5, lineStyle: 'zig' }
//各 kind 之一個合格值(不應警告)
const GOOD = { bool: true, notFalse: true, enum: null, fn: () => 1, str: 'X', strAny: '', list: [], point: [1, 2], extent: [[0, 0], [1, 1]], num: 5, numOrAuto: 'auto', color: 'red', lineStyle: 'solid' }

describe('T4 無效值之告知(debug 警告與 collectOptIssues 同一句)', () => {
    beforeEach(() => getOptReader.resetWarned())
    const WARN = ROWS.map(e => [e.name, e])
    test.each(WARN)('%s: 無效值告知一則(種類描述與預設之描述), 合格值不告知', (name, e) => {
        const msgs = []
        const bad = BAD[e.kind]
        e.read({ debug: true, funLog: (m) => msgs.push(m), [e.optKey]: bad })
        const issues = collectOptIssues({ [e.optKey]: bad })
        expect(issues).toHaveLength(1)
        expect(msgs).toEqual(['[w-flow-vue opt] ' + issues[0]])
        expect(issues[0]).toMatch(new RegExp(`^invalid opt\\.${e.optKey}: must be .+, using default `))
        //合格值: 不警告、不告知
        //zoomMin 另須不大於 zoomMax(預設 2), 否則告知兩者之關係(契約 §18.3; unit-zoom-range)
        const good = e.kind === 'enum' ? e.values[0] : (e.kind === 'num' ? e.min + (e.optKey === 'zoomMin' ? 1 : 5) : GOOD[e.kind])
        const msgs2 = []
        getOptReader.resetWarned()
        e.read({ debug: true, funLog: (m) => msgs2.push(m), [e.optKey]: good })
        expect(msgs2).toEqual([])
        expect(collectOptIssues({ [e.optKey]: good })).toEqual([])
    })
    test('各 kind 之種類描述與預設之描述(詞彙固定)', () => {
        const m = collectOptIssues({
            settingsPopupMaxHeight: 5, nodesSettingsExcludes: 'x', groupsBoxWidth: 'abc', center: 'x', panLimits: 'x', funGetSubflowTitle: 'x',
            nodesInfoPopupEnabled: 'x', groupsBoxHeight: 'x', zoomMin: 'x', deleteKeyCode: 5, groupsLineColor: 5, nodesExpandCorner: 'zz',
        })
        expect(m).toContain(`invalid opt.settingsPopupMaxHeight: must be a string, using default '400px'`)
        expect(m).toContain('invalid opt.nodesSettingsExcludes: must be an array, using default []')
        expect(m).toContain(`invalid opt.groupsBoxWidth: must be 'auto' or a positive number, using default 'auto'`)
        expect(m).toContain('invalid opt.center: must be an array of two numbers [x, y], using default [0,0]')
        expect(m).toContain('invalid opt.panLimits: must be an array [[minX, minY], [maxX, maxY]] of numbers, using default null')
        expect(m).toContain('invalid opt.funGetSubflowTitle: must be a function, using default null')
        expect(m).toContain('invalid opt.nodesInfoPopupEnabled: must be a boolean, using default true')
        expect(m).toContain('invalid opt.groupsBoxHeight: must be a number of at least 24, using default 46')
        expect(m).toContain('invalid opt.zoomMin: must be a number of at least 0, using default 0.5')
        expect(m).toContain(`invalid opt.deleteKeyCode: must be a non-empty string, using default 'Backspace'`)
        expect(m).toContain('invalid opt.groupsLineColor: must be a color string, using default \'#8a94a0\'')
        expect(m).toContain(`invalid opt.nodesExpandCorner: must be one of 'top-left', 'top-right', 'bottom-right', 'bottom-left', using default 'top-left'`)
    })
})

describe('T5 resolveOpt(全鍵一次解析)', () => {
    test('opt 鍵 width / height 對應 widthInp / heightInp; 其餘同名; 未給者取預設', () => {
        const r = resolveOpt({ width: 300, height: '250', zoom: '3', nodesDraggable: false })
        expect(r.widthInp).toBe(300)
        expect(r.heightInp).toBe(250)
        expect(r.zoom).toBe(3)
        expect(r.nodesDraggable).toBe(false)
        expect(r.nodesResizable).toBe(true)
        expect(Object.keys(r).sort()).toEqual(Object.keys(OPT_SPEC).sort())
        //同名之 opt 鍵 widthInp / heightInp 不是 opt 鍵(opt 上之鍵為 width / height)
        expect(resolveOpt({ widthInp: 300 }).widthInp).toBe(800)
    })
})

describe('T6 規格之 kind 與資料鍵之讀取', () => {
    test('未知 kind 之規格拋錯(訊息含 kind 名)', () => {
        OPT_SPEC.zzTest = { kind: 'zzkind', def: 1 }
        try {
            expect(() => resolveOptValue({ zzTest: 1 }, 'zzTest')).toThrow(`unknown kind 'zzkind'`)
        } finally {
            delete OPT_SPEC.zzTest
        }
    })
    test('readDataKey: 一般物件之自有屬性原樣回傳(參照不變); 類別實例、繼承、陣列、非物件之 opt 讀為 undefined', () => {
        const nodes = [{ id: 'a' }]
        expect(readDataKey({ nodes }, 'nodes')).toBe(nodes)
        expect(readDataKey({}, 'nodes')).toBeUndefined()
        expect(readDataKey({ nodes: null }, 'nodes')).toBeNull() //原值原樣(呼叫端以 || [] 取空)
        class O { constructor() { this.nodes = nodes } }
        expect(readDataKey(new O(), 'nodes')).toBeUndefined()
        expect(readDataKey(Object.create({ nodes }), 'nodes')).toBeUndefined()
        expect(readDataKey([nodes], 'nodes')).toBeUndefined()
        expect(readDataKey('x', 'nodes')).toBeUndefined()
        expect(readDataKey(null, 'nodes')).toBeUndefined()
    })
    test('元件: opt 為類別實例或帶繼承之 nodes / conns / groups 時整份讀為空(與純量鍵同); 一般物件照常且參照不變', () => {
        const nodes = [{ id: 'a', name: 'A', position: { x: 0, y: 0 } }, { id: 'b', name: 'B', position: { x: 100, y: 0 } }]
        const conns = [{ id: 'e', from: 'a', to: 'b' }]
        const groups = [{ id: 'g', name: 'G', nodeIds: ['a'] }]
        const ok = mount(WFlowVue, { propsData: { opt: { nodes, conns, groups } } })
        expect(ok.vm.rawNodes).toBe(nodes)
        expect(ok.vm.rawConns).toBe(conns)
        expect(ok.vm.groupModel).not.toBeNull()
        class O { constructor() { this.nodes = nodes; this.conns = conns; this.groups = groups } }
        for (const opt of [new O(), Object.create({ nodes, conns, groups })]) {
            const w = mount(WFlowVue, { propsData: { opt } })
            expect(w.vm.rawNodes).toEqual([])
            expect(w.vm.rawConns).toEqual([])
            expect(w.vm.groupModel).toBeNull()
            expect(w.findAll('.vue-flow__node').length).toBe(0)
            w.destroy()
        }
        ok.destroy()
    })
})

describe('T7 同一鍵單一解讀(外審核出)', () => {
    test("預設箭頭之型別與色: '' 為合法值(不告知), 非字串才告知; 取值皆為字串", () => {
        const keys = ['defConnMarkerFrom', 'defConnMarkerTo', 'defConnMarkerFromFaceColor', 'defConnMarkerToFaceColor', 'defConnMarkerFromEdgeColor', 'defConnMarkerToEdgeColor']
        for (const k of keys) {
            expect(collectOptIssues({ [k]: '' })).toEqual([])
            expect(collectOptIssues({ [k]: 'arrow' })).toEqual([])
            expect(collectOptIssues({ [k]: 5 })).toEqual([`invalid opt.${k}: must be a string, using default ''`])
        }
        const d = resolveDefConn({ defConnMarkerTo: 'arrowclosed', defConnMarkerToFaceColor: 5, defConnMarkerFromEdgeColor: '#123456' })
        expect([d.markerTo, d.markerToFaceColor, d.markerFromEdgeColor, d.markerFrom]).toEqual(['arrowclosed', '', '#123456', ''])
    })

    const N = (id, parent, extra = {}) => ({ id, name: id, position: { x: 0, y: 0 }, width: 40, height: 20, ...(parent ? { parent } : {}), ...extra })
    test('子流程內連線之轉折點: 十進位數字字串與數字同(平移後為數值, toDataPoints 換回), 無效者整批改自動路由', () => {
        const nodes = [N('P', null), N('a', 'P'), N('b', 'P', { position: { x: 100, y: 50 } })]
        const build = (points) => buildSubflowScene(buildSubflowTree(nodes), [{ id: 'e', from: 'a', to: 'b', points }], ['P'])
        const num = build([[30, 40]])
        const str = build([['30', ' 40 ']])
        const gotNum = num.connsByLayer[1].find(c => c.id === 'e')
        const gotStr = str.connsByLayer[1].find(c => c.id === 'e')
        expect(gotNum.points).toBeDefined()
        expect(gotStr.points).toEqual(gotNum.points)
        expect(toDataPoints(gotStr.points, str.connOffsets.get('e'))).toEqual([[30, 40]])
        //物件形
        const obj = build([{ x: '30', y: '40', k: 1 }]).connsByLayer[1].find(c => c.id === 'e')
        expect(obj.points).toEqual([{ x: gotNum.points[0][0], y: gotNum.points[0][1], k: 1 }])
        //任一座標無效: 整批不畫(points 移除)
        for (const bad of [[['0x10', 1]], [[true, 1]], [[1, null]], [[1, '']], [[[7], 1]], [[NaN, 1]]]) {
            expect(build(bad).connsByLayer[1].find(c => c.id === 'e').points).toBeUndefined()
        }
    })

    test('hostNodeZ: style.zIndex / z-index 優先, 否則 zIndex; 有效數字(含十進位字串)轉為 Number, 其餘當 0', () => {
        expect(hostNodeZ({ zIndex: 5 })).toBe(5)
        expect(hostNodeZ({ zIndex: '7' })).toBe(7)
        expect(hostNodeZ({ zIndex: -3 })).toBe(-3)
        expect(hostNodeZ({ zIndex: 1, style: { zIndex: '9' } })).toBe(9)
        expect(hostNodeZ({ zIndex: 1, style: { 'z-index': 8 } })).toBe(8)
        expect(hostNodeZ({ zIndex: 1, style: { color: 'red' } })).toBe(1)
        for (const bad of [undefined, null, '', ' ', 'auto', '0x10', true, [10001], {}, NaN, Infinity]) {
            expect(hostNodeZ({ zIndex: bad })).toBe(0)
            expect(hostNodeZ({ style: { zIndex: bad } })).toBe(0)
        }
        expect(hostNodeZ(null)).toBe(0)
        expect(hostNodeZ(undefined)).toBe(0)
    })
    test('NodeWrapper 寫入 CSS 之 z-index 與場景同值(無效值寫 0, 不以原值直接交給 CSS)', () => {
        const mk = (id, x, extra) => ({ id, name: id, position: { x, y: 0 }, width: 40, height: 20, ...extra })
        const w = mount(WFlowVue, {
            propsData: {
                opt: {
                    nodes: [
                        mk('arr', 0, { zIndex: [10001] }),
                        mk('ok', 60, { zIndex: '7' }),
                        mk('st', 120, { style: { zIndex: [10001] } }),
                        mk('kebab', 180, { style: { 'z-index': '5' } }),
                        mk('hex', 240, { zIndex: '0x2711' }),
                        mk('none', 300, {}),
                    ],
                },
            },
        })
        const z = (id) => w.find(`.vue-flow__node[data-id="${id}"]`).element.style.zIndex
        expect([z('arr'), z('ok'), z('st'), z('kebab'), z('hex'), z('none')]).toEqual(['0', '7', '0', '5', '0', '0'])
        w.destroy()
    })
})

describe('T8 其餘數值之邊界(mutcheck 補案)', () => {
    test('estimateTextWidth: 字級 > 0 之小數採用(0.5), 0 與負數取 12', () => {
        expect(estimateTextWidth('a', 0.5)).toBeCloseTo(0.5 * 0.56, 9)
        expect(estimateTextWidth('a', '0.25')).toBeCloseTo(0.25 * 0.56, 9)
        expect(estimateTextWidth('a', 0)).toBeCloseTo(12 * 0.56, 9)
        expect(estimateTextWidth('a', -1)).toBeCloseTo(12 * 0.56, 9)
    })
    test('resolveLineStyle: defConn.edgeWidth 為 0 合法(conn 無效或未給時取 0, 不落到 1)', () => {
        expect(resolveLineStyle({}, { edgeWidth: 0 }).width).toBe(0)
        expect(resolveLineStyle({ edgeWidth: 'abc' }, { edgeWidth: 0 }).width).toBe(0)
        expect(resolveLineStyle({ edgeWidth: 0 }, { edgeWidth: 5 }).width).toBe(0)
        expect(resolveLineStyle({}, { edgeWidth: -1 }).width).toBe(1)
        expect(resolveLineStyle({}, {}).width).toBe(1)
    })
    test('NodeFace(直接掛載, defNode 不帶外框寬): node.edgeWidth 無效時 SVG 之 stroke-width 為 1, 有效(含數字字串與 0)採用', () => {
        //經 WFlowVue 掛載時 defNode 恆有外框寬預設, 無法走到「兩層皆無效」之回退; 直接掛載才走得到
        for (const shape of ['diamond', 'ellipse', 'triangle-up']) {
            const strokeOf = (edgeWidth) => {
                const w = mount(NodeFace, { propsData: { node: { id: 'a', edgeWidth }, shape } })
                const v = w.find('polygon, ellipse').attributes('stroke-width')
                w.destroy()
                return v
            }
            expect([shape, strokeOf('abc')]).toEqual([shape, '1'])
            expect([shape, strokeOf(undefined)]).toEqual([shape, '1'])
            expect([shape, strokeOf('3')]).toEqual([shape, '3'])
            expect([shape, strokeOf(0)]).toEqual([shape, '0'])
        }
    })
    test('刪除後之群組清理只讀 opt 自有之 groups: 繼承而來之 groups 不清理、結果不帶 groups; 自有者清理並帶 groups(對照)', async () => {
        const mk = () => [
            { id: 'a', name: 'a', position: { x: 0, y: 0 }, width: 40, height: 20 },
            { id: 'b', name: 'b', position: { x: 100, y: 0 }, width: 40, height: 20 },
        ]
        const own = mount(WFlowVue, { propsData: { opt: { nodes: mk(), conns: [], groups: [{ id: 'g', name: 'G', nodeIds: ['a', 'b'] }] } } })
        const r1 = await own.vm.deleteNodes(['a'])
        expect(r1.ok).toBe(true)
        expect(r1.groups).toEqual([{ id: 'g', nodeIds: ['a'] }]) //payload.groups: 各群組被移除之成員
        expect(own.vm.opt.groups).toEqual([{ id: 'g', name: 'G', nodeIds: ['b'] }]) //自有 groups 就地清理
        own.destroy()

        const plain = mount(WFlowVue, { propsData: { opt: { nodes: mk(), conns: [] } } })
        const inherited = [{ id: 'g', name: 'G', nodeIds: ['a', 'b'] }]
        //模擬原型汙染: opt 自身無 groups, 讀屬性會得到繼承值(不可列舉, 免擾動比對器與 Vue 之 for-in)
        Object.defineProperty(Object.prototype, 'groups', { value: inherited, configurable: true, enumerable: false, writable: true })
        try {
            const r2 = await plain.vm.deleteNodes(['a'])
            expect(r2.ok).toBe(true)
            expect(Object.prototype.hasOwnProperty.call(r2, 'groups')).toBe(false) //(r2.groups 會讀到汙染之繼承值, 故以自有屬性判)
            expect(inherited).toEqual([{ id: 'g', name: 'G', nodeIds: ['a', 'b'] }]) //未被就地清理
        } finally {
            delete Object.prototype.groups
        }
        plain.destroy()
    })
})
