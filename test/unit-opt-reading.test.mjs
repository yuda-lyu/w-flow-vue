/**
 * opt 之讀取契約(輸入參數之檢測機制 K3、V4、V5、K9; resolveOpt 經 wsemi getOptReader 讀取):
 * P1 每個 OPT_SPEC / DEF_NODE_SPEC / DEF_CONN_SPEC 鍵: 無效值(型別不符、值域外)一律落回預設, 不拋錯。
 * P2 每個鍵: 合格值採用(數值鍵之數字字串轉為 Number; 下界為含或不含依鍵)。
 * P3 opt 須為一般物件(類別實例、原型非 Object.prototype 者、陣列皆視為整份未給); 只讀自有屬性; 存取器每鍵只呼叫一次。
 * P4 數字字串只收十進位('0x10'、'Infinity'、'1e400' 無效)。
 * P5 center / panLimits 之形狀檢測(回傳取值之新陣列)。
 * P6 defNode* / defConn*: 逐欄同上, 空字串之 dasharray 為合法(實線)。
 * P7 opt.debug 為 true 時逐鍵警告一次(經 opt.funLog; 訊息不含傳入之值); collectOptIssues 對各 kind 之無效值皆告知。
 * P8 pickMenuOpt 只讀自有屬性。
 * 每條斷言對應 resolveOpt.mjs 檔頭契約之一句(K3 無效值取預設、V4 一般物件、V5 自有屬性、K9 通過檢測之值即所用之值)。
 */
import getOptReader from 'wsemi/src/getOptReader.mjs'
import {
    OPT_SPEC, DEF_NODE_SPEC, DEF_CONN_SPEC, resolveOptValue, resolveDefNode, resolveDefConn, collectOptIssues, pickMenuOpt, MENU_OPT_KEYS,
} from '../src/js/resolveOpt.mjs'
import { NODE_DEFAULTS, CONN_DEFAULTS, GROUP_LINE_STYLES } from '../src/js/defaults.mjs'

//各 spec 之鍵名(opt 上之鍵): OPT_SPEC 取 spec.key || 名稱
const optKey = (name) => OPT_SPEC[name].key || name
//規格之預設(notFalse 未給為 true; fn 為 null)
const defOf = (spec) => (spec.kind === 'notFalse' ? true : (spec.kind === 'fn' ? null : spec.def))
const toEqualDef = (actual, spec) => expect(actual).toEqual(defOf(spec))

//各 kind 之無效值(不論鍵, 一律須落回預設)
const GARBAGE = {
    num: [null, '', ' ', 'abc', '0x10', '1e400', 'Infinity', NaN, Infinity, -Infinity, true, false, [], {}, [1], () => 1, Symbol('x')],
    bool: [null, 'true', 'false', 1, 0, '', [], {}, () => true, 'x'],
    notFalse: ['false', 0, null, '', [], {}, 'x', () => false],
    str: [null, '', 1, 0, true, false, [], {}, () => 'x'],
    strAny: [null, 1, 0, true, false, [], {}, () => 'x'],
    text: [null, '', 1, 0, true, [], {}, () => 'x'],
    color: [null, '', '   ', 1, true, [], {}, () => 'x'],
    enum: ['bogus', '', 1, null, true, [], {}],
    list: ['a', 1, null, {}, true, () => []],
    fn: ['x', 1, {}, true, [], null],
    lineStyle: ['bogus', '', 1, null, true, [], {}, '6,a'],
    numOrAuto: ['bogus', '', 0, -1, '0', null, true, [], {}, '0x10'],
    point: ['ab', [1], [NaN, 1], ['0x10', 1], [1, null], [1, ''], null, 1, true, {}],
    extent: ['ab', [[0, 0]], [[0, 0], [1]], [[0, 0], [1, 'a']], [[0, 0], 'x'], null, 1, true, {}],
    padding: [null, true, 'abc', -1, [], () => 1],
    borderRadius: ['8px', -1, [1, 2], [1, 2, 3, 'a'], {}, true],
}
//num 鍵之越界值: gt 為 > min, 否則為 >= min
const outOfRange = (spec) => (spec.gt ? [spec.min, spec.min - 1, String(spec.min)] : [spec.min - 1, String(spec.min - 1)])

//各 kind 之合格值: [輸入, 預期取值]
const validPairs = (spec) => {
    switch (spec.kind) {
    case 'num': {
        const lo = spec.gt ? spec.min + 1 : spec.min
        const ps = [[lo, lo], [String(lo + 6), lo + 6], [` ${lo + 3} `, lo + 3]]
        if (!spec.gt) ps.push([String(spec.min), spec.min])
        return ps
    }
    case 'bool': return [[!spec.def, !spec.def], [spec.def, spec.def]]
    case 'notFalse': return [[false, false], [true, true]]
    case 'str': return [['X', 'X']]
    case 'strAny': return [['', ''], ['x y', 'x y']]
    case 'text': return [['T', 'T'], [' ', ' ']]
    case 'color': return [['#123456', '#123456'], ['rgb(1,2,3)', 'rgb(1,2,3)']]
    case 'enum': return spec.values.map(v => [v, v])
    case 'list': return [[[1, 2], [1, 2]]]
    case 'lineStyle': return [...GROUP_LINE_STYLES.map(v => [v, v]), ['6 4', '6 4']]
    case 'numOrAuto': return [['auto', 'auto'], [5, 5], ['5', 5]]
    default: return []
    }
}

//全部規格(名稱 → { key, spec }); OPT_SPEC 與兩個 def 表
const ALL = []
for (const name of Object.keys(OPT_SPEC)) ALL.push({ group: 'opt', name, key: optKey(name), spec: OPT_SPEC[name] })
for (const key of Object.keys(DEF_NODE_SPEC)) ALL.push({ group: 'defNode', name: key, key, spec: DEF_NODE_SPEC[key], field: DEF_NODE_SPEC[key].field })
for (const key of Object.keys(DEF_CONN_SPEC)) ALL.push({ group: 'defConn', name: key, key, spec: DEF_CONN_SPEC[key], field: DEF_CONN_SPEC[key].field })

const read = (e, opt) => {
    if (e.group === 'opt') return resolveOptValue(opt, e.name)
    return (e.group === 'defNode' ? resolveDefNode(opt) : resolveDefConn(opt))[e.field]
}

describe('P1 每個鍵: 無效值一律落回預設(不拋錯)', () => {
    test('規格之鍵全集已涵蓋(OPT_SPEC 全部鍵, defNode 17 鍵, defConn 22 鍵)', () => {
        expect(ALL.filter(e => e.group === 'opt')).toHaveLength(Object.keys(OPT_SPEC).length)
        expect(ALL.filter(e => e.group === 'defNode')).toHaveLength(17)
        expect(ALL.filter(e => e.group === 'defConn')).toHaveLength(22)
        //每個 kind 皆有無效值表(新增 kind 而未補表時即失敗, 不靜默略過)
        for (const e of ALL) expect(Object.keys(GARBAGE)).toContain(e.spec.kind)
    })
    test('各 kind 之無效值', () => {
        let n = 0
        for (const e of ALL) {
            const bad = [...GARBAGE[e.spec.kind]]
            if (e.spec.kind === 'num') bad.push(...outOfRange(e.spec))
            for (const v of bad) {
                const opt = { [e.key]: v }
                let got
                expect(() => { got = read(e, opt) }).not.toThrow()
                if (e.spec.kind === 'padding') expect(got).toEqual({ top: 50, right: 50, bottom: 50, left: 50 })
                else if (e.spec.kind === 'borderRadius') expect(got).toEqual(e.spec.def)
                else toEqualDef(got, e.spec)
                n++
            }
        }
        expect(n).toBeGreaterThan(1500) //全集之無效值案數(防表被清空而空轉)
    })
    test('未給(undefined / null)與整份 opt 非物件: 全取預設', () => {
        for (const e of ALL) {
            if (e.spec.kind === 'padding' || e.spec.kind === 'borderRadius') continue
            for (const opt of [{}, { [e.key]: undefined }, { [e.key]: null }, undefined, null, 'abc', 1, []]) toEqualDef(read(e, opt), e.spec)
        }
    })
})

describe('P2 每個鍵: 合格值採用', () => {
    test('各 kind 之合格值(數字字串轉為 Number; 下界含或不含依鍵)', () => {
        let n = 0
        for (const e of ALL) {
            for (const [input, want] of validPairs(e.spec)) {
                const got = read(e, { [e.key]: input })
                expect(got).toEqual(want)
                if (e.spec.kind === 'num') expect(typeof got).toBe('number')
                n++
            }
        }
        expect(n).toBeGreaterThan(300)
    })
    test('下界: zoomMin 0 合法、zoomMax / zoom 須 > 0、groupsBoxHeight 下界 24 含', () => {
        expect(resolveOptValue({ zoomMin: 0 }, 'zoomMin')).toBe(0)
        expect(resolveOptValue({ zoomMin: -0.1 }, 'zoomMin')).toBe(0.5)
        expect(resolveOptValue({ zoomMax: 0 }, 'zoomMax')).toBe(2)
        expect(resolveOptValue({ zoomMax: 0.01 }, 'zoomMax')).toBe(0.01)
        expect(resolveOptValue({ zoom: 0 }, 'zoom')).toBe(1)
        expect(resolveOptValue({ groupsBoxHeight: 24 }, 'groupsBoxHeight')).toBe(24)
        expect(resolveOptValue({ groupsBoxHeight: 23.9 }, 'groupsBoxHeight')).toBe(46)
        expect(resolveOptValue({ platformBackgroundPatternGap: 0 }, 'platformBackgroundPatternGap')).toBe(0)
        expect(resolveOptValue({ defConnCreatingEdgeWidth: 0 }, 'defConnCreatingEdgeWidth')).toBe(0)
    })
    test('width / height 為 opt 鍵 width / height(spec 名稱 widthInp / heightInp)', () => {
        expect(optKey('widthInp')).toBe('width')
        expect(resolveOptValue({ width: '300', height: '200' }, 'widthInp')).toBe(300)
        expect(resolveOptValue({ width: '300', height: '200' }, 'heightInp')).toBe(200)
        expect(resolveOptValue({ widthInp: 300 }, 'widthInp')).toBe(800) //spec 名稱不是 opt 鍵
    })
})

describe('P3 opt 須為一般物件, 只讀自有屬性, 每鍵只讀一次', () => {
    class Opt {
        constructor() { this.zoomMax = 5; this.nodesDraggable = false; this.defNodeWidth = 99 }
    }
    test('類別實例: 整份視為未給(取預設)', () => {
        const o = new Opt()
        expect(resolveOptValue(o, 'zoomMax')).toBe(2)
        expect(resolveOptValue(o, 'nodesDraggable')).toBe(true)
        expect(resolveDefNode(o).width).toBe(NODE_DEFAULTS.width)
    })
    test('原型非 Object.prototype 者(繼承之鍵): 不讀', () => {
        const o = Object.create({ zoomMax: 5 })
        expect(resolveOptValue(o, 'zoomMax')).toBe(2)
    })
    test('陣列、函數 opt: 整份視為未給', () => {
        const a = [1]
        a.zoomMax = 5
        const f = () => 1
        f.zoomMax = 5
        expect(resolveOptValue(a, 'zoomMax')).toBe(2)
        expect(resolveOptValue(f, 'zoomMax')).toBe(2)
    })
    test('Object.create(null) 為一般物件, 自有鍵照讀', () => {
        const o = Object.assign(Object.create(null), { zoomMax: 5 })
        expect(resolveOptValue(o, 'zoomMax')).toBe(5)
    })
    test('存取器: 每次解析只呼叫一次, this 為 opt 本身', () => {
        let calls = 0
        let self = null
        const opt = {}
        Object.defineProperty(opt, 'zoomMax', { enumerable: true, get() { calls++; self = this; return 3 } })
        expect(resolveOptValue(opt, 'zoomMax')).toBe(3)
        expect(calls).toBe(1)
        expect(self).toBe(opt)
    })
    test('存取器之值被檢測後即所用之值(檢測與取用不各讀一次, 前後不一致者不可能)', () => {
        const seq = ['5', 'abc']
        let i = 0
        const opt = {}
        Object.defineProperty(opt, 'zoomMax', { enumerable: true, get() { return seq[i++] } })
        expect(resolveOptValue(opt, 'zoomMax')).toBe(5) //只讀一次得 '5', 不會第二次讀到 'abc'
        expect(i).toBe(1)
    })
})

describe('P4 數字字串只收十進位', () => {
    test('數值鍵: 0x10 / 0b11 / 0o7 / Infinity / 1e400 / 1,000 皆無效, 取預設', () => {
        for (const bad of ['0x10', '0b11', '0o7', 'Infinity', '-Infinity', '1e400', '1,000', '1_000', '１２']) {
            expect(resolveOptValue({ zoomMax: bad }, 'zoomMax')).toBe(2)
            expect(resolveOptValue({ width: bad }, 'widthInp')).toBe(800)
            expect(resolveOptValue({ groupsLineWidth: bad }, 'groupsLineWidth')).toBe(1.3)
            expect(resolveDefNode({ defNodeWidth: bad }).width).toBe(NODE_DEFAULTS.width)
            expect(resolveDefConn({ defOffset: bad }).defOffset).toBe(CONN_DEFAULTS.defOffset)
        }
    })
    test('十進位寫法皆收(去頭尾空白、正負號、小數、科學記號), 取值為 Number', () => {
        expect(resolveOptValue({ zoomMax: ' 3 ' }, 'zoomMax')).toBe(3)
        expect(resolveOptValue({ zoomMax: '+3' }, 'zoomMax')).toBe(3)
        expect(resolveOptValue({ zoomMax: '.5' }, 'zoomMax')).toBe(0.5)
        expect(resolveOptValue({ zoomMax: '1.5e1' }, 'zoomMax')).toBe(15)
        expect(resolveOptValue({ groupsBoxWidth: '120' }, 'groupsBoxWidth')).toBe(120)
        expect(resolveOptValue({ groupsBoxWidth: '0x10' }, 'groupsBoxWidth')).toBe('auto')
    })
})

describe('P5 center / panLimits', () => {
    test('center: 兩個有效數字(可為數字字串), 取值為新陣列; 其餘取 [0, 0]', () => {
        const input = [10, 20]
        const got = resolveOptValue({ center: input }, 'center')
        expect(got).toEqual([10, 20])
        expect(got).not.toBe(input)
        expect(resolveOptValue({ center: ['1', ' 2 '] }, 'center')).toEqual([1, 2])
        expect(resolveOptValue({ center: [10, 20, 30] }, 'center')).toEqual([10, 20])
        for (const bad of [[10], [], '10,20', [NaN, 1], ['0x10', 1], [1, null], [1, ''], [true, 1], {}, null]) {
            expect(resolveOptValue({ center: bad }, 'center')).toEqual([0, 0])
        }
    })
    test('center 之預設為每次一個新陣列(呼叫端改動不汙染預設)', () => {
        const a = resolveOptValue({}, 'center')
        a[0] = 99
        expect(resolveOptValue({}, 'center')).toEqual([0, 0])
    })
    test('panLimits: [[minX, minY], [maxX, maxY]] 四個有效數字, 其餘取 null(形狀錯誤者不再流到 clampPosition)', () => {
        expect(resolveOptValue({ panLimits: [[0, 0], [100, 200]] }, 'panLimits')).toEqual([[0, 0], [100, 200]])
        expect(resolveOptValue({ panLimits: [['0', '0'], ['100', '200']] }, 'panLimits')).toEqual([[0, 0], [100, 200]])
        for (const bad of [[[0, 0]], [[0, 0], [1]], [[0, 0], [1, 'a']], [[0, 0], 'x'], 'abc', [], {}, null, 1]) {
            expect(resolveOptValue({ panLimits: bad }, 'panLimits')).toBeNull()
        }
    })
})

describe('P6 defNode* / defConn* 逐欄', () => {
    test('無效值取 NODE_DEFAULTS / CONN_DEFAULTS 之欄值', () => {
        const dn = resolveDefNode({ defNodeFontSize: 'abc', defNodeWidth: -5, defNodeHeight: '0x10', defHandleSize: 'abc', defNodeEdgeWidth: null, defHandleEdgeWidth: -1, defNodeShape: 1, defNodeFaceColor: '  ' })
        expect(dn.fontSize).toBe(NODE_DEFAULTS.fontSize)
        expect(dn.width).toBe(NODE_DEFAULTS.width)
        expect(dn.height).toBe(NODE_DEFAULTS.height)
        expect(dn.handleSize).toBe(NODE_DEFAULTS.handleSize)
        expect(dn.edgeWidth).toBe(NODE_DEFAULTS.edgeWidth)
        expect(dn.handleEdgeWidth).toBe(NODE_DEFAULTS.handleEdgeWidth)
        expect(dn.shape).toBe(NODE_DEFAULTS.shape)
        expect(dn.faceColor).toBe(NODE_DEFAULTS.faceColor)
        const dc = resolveDefConn({ defConnAnimated: null, defConnMarkerStraight: 'true', defOffset: NaN, defConnEdgeWidth: -1, defConnFontSize: 0, defConnType: '', defConnMarkerTo: 1 })
        expect(dc.animated).toBe(CONN_DEFAULTS.animated)
        expect(dc.markerStraight).toBe(CONN_DEFAULTS.markerStraight)
        expect(dc.defOffset).toBe(CONN_DEFAULTS.defOffset)
        expect(dc.edgeWidth).toBe(CONN_DEFAULTS.edgeWidth)
        expect(dc.fontSize).toBe(CONN_DEFAULTS.fontSize)
        expect(dc.type).toBe(CONN_DEFAULTS.type)
        expect(dc.markerTo).toBe(CONN_DEFAULTS.markerTo)
        expect(resolveDefConn({ defOffset: Infinity }).defOffset).toBe(CONN_DEFAULTS.defOffset)
    })
    test('合格值採用: 數字字串轉 Number, 框線寬 0 合法, 布林只認布林', () => {
        const dn = resolveDefNode({ defNodeWidth: '120', defNodeEdgeWidth: '0', defHandleEdgeWidth: 0, defNodeFontSize: 20 })
        expect(dn.width).toBe(120)
        expect(dn.edgeWidth).toBe(0)
        expect(dn.handleEdgeWidth).toBe(0)
        expect(dn.fontSize).toBe(20)
        const dc = resolveDefConn({ defConnAnimated: true, defOffset: '0', defConnEdgeWidth: 0, defConnMarkerStraight: false })
        expect(dc.animated).toBe(true)
        expect(dc.defOffset).toBe(0)
        expect(dc.edgeWidth).toBe(0)
        expect(dc.markerStraight).toBe(false)
    })
    test('defConnEdgeDasharray / defConnCreatingEdgeDasharray: 空字串為合法值(實線), 非字串取預設', () => {
        expect(resolveDefConn({ defConnEdgeDasharray: '' }).edgeDasharray).toBe('')
        expect(resolveDefConn({ defConnEdgeDasharray: '4 2' }).edgeDasharray).toBe('4 2')
        expect(resolveDefConn({ defConnEdgeDasharray: 5 }).edgeDasharray).toBe('')
        expect(resolveOptValue({ defConnCreatingEdgeDasharray: '' }, 'defConnCreatingEdgeDasharray')).toBe('')
        expect(resolveOptValue({ defConnCreatingEdgeDasharray: '2 2' }, 'defConnCreatingEdgeDasharray')).toBe('2 2')
        expect(resolveOptValue({ defConnCreatingEdgeDasharray: null }, 'defConnCreatingEdgeDasharray')).toBe('5 5')
        expect(resolveOptValue({ settingsPopupMaxHeight: '' }, 'settingsPopupMaxHeight')).toBe('')
    })
    test('opt 為類別實例: defNode / defConn 皆取預設', () => {
        class O { constructor() { this.defNodeWidth = 99; this.defConnAnimated = true } }
        expect(resolveDefNode(new O()).width).toBe(NODE_DEFAULTS.width)
        expect(resolveDefConn(new O()).animated).toBe(CONN_DEFAULTS.animated)
    })
})

describe('P7 debug 警告與 collectOptIssues', () => {
    beforeEach(() => getOptReader.resetWarned())
    test('opt.debug 為 true: 無效之鍵經 opt.funLog 警告一次, 訊息不含傳入之值', () => {
        const msgs = []
        const opt = { debug: true, funLog: (m) => msgs.push(m), zoomMax: 'abc-secret-value', nodesDraggable: 'yes-secret' }
        resolveOptValue(opt, 'zoomMax')
        resolveOptValue(opt, 'zoomMax') //同一鍵每行程只警告一次
        resolveOptValue(opt, 'nodesDraggable')
        expect(msgs).toEqual([
            '[w-flow-vue opt] invalid opt.zoomMax: must be a number greater than 0, using default 2',
            '[w-flow-vue opt] invalid opt.nodesDraggable: must be a boolean, using default true',
        ])
        expect(msgs.join('\n')).not.toMatch(/secret/)
    })
    test('opt.debug 未給或非 true: 不警告', () => {
        const msgs = []
        const spy = jest.spyOn(console, 'warn').mockImplementation(() => {})
        resolveOptValue({ funLog: (m) => msgs.push(m), zoomMax: 'abc' }, 'zoomMax')
        resolveOptValue({ debug: 'true', funLog: (m) => msgs.push(m), zoomMax: 'abc' }, 'zoomMax')
        expect(msgs).toEqual([])
        expect(spy).not.toHaveBeenCalled()
        spy.mockRestore()
    })
    test('collectOptIssues: 各 kind 之無效值皆告知(訊息固定詞彙, 不含傳入之值)', () => {
        const m = collectOptIssues({
            zoomMax: 'abc-secret', nodesDraggable: 'x-secret', width: 0, nodesSettingsTrigger: 'q', center: [1], boxSelectionKeyCode: '',
            defNodeWidth: -5, defConnAnimated: 'no', groupsLineStyle: 'zig', fitViewOnInit: 'false', panLimits: 'x', funConfirmDeleting: 'x',
        })
        expect(m).toContain('invalid opt.zoomMax: must be a number greater than 0, using default 2')
        expect(m).toContain('invalid opt.nodesDraggable: must be a boolean, using default true')
        expect(m).toContain('invalid opt.width: must be a number greater than 0, using default 800')
        expect(m.some(s => s.startsWith('invalid opt.nodesSettingsTrigger: must be one of'))).toBe(true)
        expect(m).toContain('invalid opt.center: must be an array of two numbers [x, y], using default [0,0]')
        expect(m).toContain('invalid opt.boxSelectionKeyCode: must be a non-empty string, using default \'Shift\'')
        expect(m).toContain('invalid opt.defNodeWidth: must be a number greater than 0, using default ' + NODE_DEFAULTS.width)
        expect(m).toContain('invalid opt.defConnAnimated: must be a boolean, using default ' + CONN_DEFAULTS.animated)
        expect(m.some(s => s.startsWith('invalid opt.groupsLineStyle: must be'))).toBe(true)
        expect(m).toContain('invalid opt.fitViewOnInit: must be a boolean, using default true')
        expect(m.some(s => s.startsWith('invalid opt.panLimits: must be an array'))).toBe(true)
        expect(m).toContain('invalid opt.funConfirmDeleting: must be a function, using default null')
        expect(m.join('\n')).not.toMatch(/secret/)
    })
    test('collectOptIssues: 合格值與未給不告知; null 視為未給', () => {
        expect(collectOptIssues({ zoomMax: 3, nodesDraggable: false, width: '300', center: ['1', '2'], defConnEdgeDasharray: '', defNodeEdgeWidth: 0 })).toEqual([])
        expect(collectOptIssues({ zoomMax: null, nodesDraggable: undefined })).toEqual([])
    })
    test('collectOptIssues: opt 為類別實例或陣列(整份視為未給)無可告知', () => {
        class O { constructor() { this.zoomMax = 'abc'; this.nodesSettingsFoo = 1 } }
        expect(collectOptIssues(new O())).toEqual([])
        expect(collectOptIssues([1, 2])).toEqual([])
        expect(collectOptIssues(null)).toEqual([])
        expect(collectOptIssues('abc')).toEqual([])
    })
})

describe('P8 pickMenuOpt 只讀自有屬性', () => {
    test('類別實例、繼承之鍵: 全為 undefined', () => {
        class O { constructor() { this.useMenu = false; this.menuIconSize = 30 } }
        const a = pickMenuOpt(new O())
        const b = pickMenuOpt(Object.create({ useMenu: false }))
        for (const k of MENU_OPT_KEYS) {
            expect(a[k]).toBeUndefined()
            expect(b[k]).toBeUndefined()
        }
        const c = pickMenuOpt({ useMenu: false, menuIconSize: 30 })
        expect(c.useMenu).toBe(false)
        expect(c.menuIconSize).toBe(30)
    })
})
