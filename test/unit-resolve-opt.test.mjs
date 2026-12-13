/**
 * resolveOpt.mjs(opt 解析單一來源)契約:
 * O1 每個 OPT_SPEC 鍵三態: 未給 → 預設; 明確合法值 → 採用; 非法/空值 → 依 kind 回退預設(讀取一律經 wsemi getOptReader,
 *    無效值落回預設、不拋錯, 輸入參數之檢測機制 K3): bool 只認布林; num 為有效數字(isenum: 有限數或十進位數字字串, '0x10' 無效)
 *    且依鍵之下界(> 0 或 >= 0); enum 回退非枚舉; notFalse 只有 false 關閉; fn 非函式為 null; text 非字串或空字串回退。
 *    (設定彈窗之 74 個文字鍵另見 unit-settings-texts)
 * O2 群組: resolveDefNode / resolveDefConn 逐欄回退 NODE_DEFAULTS / CONN_DEFAULTS(edgeWidth 0 合法)。
 * O3 pickMenuOpt 原樣透傳(不套預設, 預設在 Controls.menuDef)。
 * O4 WFlowVue 之 computed 名稱 = OPT_SPEC 鍵名(optComputeds 展開), 值與 resolveOptValue 一致。
 * (讀取規則之逐鍵契約見 unit-opt-reading: 自有屬性、一般物件、數字字串、非十進位、各 kind 之無效值)
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import { OPT_SPEC, resolveOptValue, resolveOpt, optComputeds, resolveDefNode, resolveDefConn, pickMenuOpt, MENU_OPT_KEYS } from '../src/js/resolveOpt.mjs'
import { NODE_DEFAULTS, CONN_DEFAULTS } from '../src/js/defaults.mjs'

describe('O1 每鍵三態', () => {
    test('未給 → 預設', () => {
        const r = resolveOpt({})
        expect(r.widthInp).toBe(800); expect(r.heightInp).toBe(600)
        expect(r.nodesDraggable).toBe(true); expect(r.deleteKeyEnabled).toBe(false)
        expect(r.nodesSettingsTrigger).toBe('dblclick'); expect(r.zoomMin).toBe(0.5); expect(r.zoomMax).toBe(2)
        expect(r.center).toEqual([0, 0]); expect(r.panLimits).toBeNull(); expect(r.fitViewOnInit).toBe(true)
        //padding 一律正規化為四邊(螢幕像素)
        expect(r.fitViewPadding).toEqual({ top: 50, right: 50, bottom: 50, left: 50 })
        expect(r.defConnCreatingEdgeColor).toBe(CONN_DEFAULTS.edgeColor); expect(r.platformBackgroundColor).toBe('#fff')
        expect(r.funConfirmDeleting).toBeNull(); expect(r.funValidConnCreating).toBeNull()
    })
    test('明確值採用; 依 kind 回退', () => {
        expect(resolveOptValue({ nodesDraggable: false }, 'nodesDraggable')).toBe(false)
        expect(resolveOptValue({ nodesDraggable: null }, 'nodesDraggable')).toBe(true) //bool: null 視為未給, 取預設(原 defined 會回傳 null)
        expect(resolveOptValue({ width: 0 }, 'widthInp')).toBe(800) //num(> 0): 0 回退
        expect(resolveOptValue({ width: 300 }, 'widthInp')).toBe(300)
        expect(resolveOptValue({ nodesSettingsTrigger: 'hover' }, 'nodesSettingsTrigger')).toBe('hover')
        expect(resolveOptValue({ nodesSettingsTrigger: 'bogus' }, 'nodesSettingsTrigger')).toBe('dblclick')
        const sides = (v) => ({ top: v, right: v, bottom: v, left: v })
        expect(resolveOptValue({ fitViewPadding: 0 }, 'fitViewPadding')).toEqual(sides(0))
        expect(resolveOptValue({ fitViewPadding: -1 }, 'fitViewPadding')).toEqual(sides(50))
        expect(resolveOptValue({ fitViewPadding: '10' }, 'fitViewPadding')).toEqual(sides(50))
        //padding kind: 物件形式逐邊採用, 缺漏之邊回退 def
        expect(resolveOptValue({ fitViewPadding: { left: 120, top: 0 } }, 'fitViewPadding')).toEqual({ top: 0, right: 50, bottom: 50, left: 120 })
        expect(resolveOptValue({ fitViewOnInit: false }, 'fitViewOnInit')).toBe(false)
        expect(resolveOptValue({ fitViewOnInit: 0 }, 'fitViewOnInit')).toBe(true)
        expect(resolveOptValue({ funConfirmDeleting: 'x' }, 'funConfirmDeleting')).toBeNull()
        const f = () => true
        expect(resolveOptValue({ funConfirmDeleting: f }, 'funConfirmDeleting')).toBe(f)
        expect(resolveOptValue({ zoomMin: 0 }, 'zoomMin')).toBe(0)
        expect(() => resolveOptValue({}, 'nope')).toThrow()
    })
    test('text kind: 非空字串採用(純空白照收); 非字串或空字串回退 def', () => {
        expect(resolveOptValue({ nodesSettingsDeleteText: '刪除' }, 'nodesSettingsDeleteText')).toBe('刪除')
        expect(resolveOptValue({ nodesSettingsDeleteText: ' ' }, 'nodesSettingsDeleteText')).toBe(' ')
        for (const v of [undefined, null, '', 0, 1, true, [], {}, () => 'x']) {
            expect(resolveOptValue({ nodesSettingsDeleteText: v }, 'nodesSettingsDeleteText')).toBe('Delete')
        }
    })
    test('bool kind(nodesSubflowFrameCoversConns, §17.12): 只認布林; 其餘(含 \'true\'、1、null)回退 def false', () => {
        expect(OPT_SPEC.nodesSubflowFrameCoversConns).toEqual({ kind: 'bool', def: false })
        expect(resolveOptValue({ nodesSubflowFrameCoversConns: true }, 'nodesSubflowFrameCoversConns')).toBe(true)
        expect(resolveOptValue({ nodesSubflowFrameCoversConns: false }, 'nodesSubflowFrameCoversConns')).toBe(false)
        for (const v of [undefined, null, 'true', 'false', 1, 0, '', [], {}]) {
            expect(resolveOptValue({ nodesSubflowFrameCoversConns: v }, 'nodesSubflowFrameCoversConns')).toBe(false)
        }
    })
    test('每個 spec 鍵皆可解析且 kind 合法', () => {
        for (const name of Object.keys(OPT_SPEC)) {
            expect(() => resolveOptValue({}, name)).not.toThrow()
        }
    })
})

describe('O2 群組解析', () => {
    test('defNode / defConn 逐欄回退, 0 合法', () => {
        const dn = resolveDefNode({ defNodeEdgeWidth: 0, defHandleEdgeWidth: 0 })
        expect(dn.edgeWidth).toBe(0); expect(dn.handleEdgeWidth).toBe(0)
        expect(dn.width).toBe(NODE_DEFAULTS.width); expect(dn.shape).toBe(NODE_DEFAULTS.shape)
        const dc = resolveDefConn({ defConnEdgeWidth: 0, defConnAnimated: true, defOffset: 0 })
        expect(dc.edgeWidth).toBe(0); expect(dc.animated).toBe(true); expect(dc.defOffset).toBe(0)
        expect(dc.fromPosition).toBe(CONN_DEFAULTS.fromPosition); expect(dc.markerTo).toBe(CONN_DEFAULTS.markerTo)
        expect(resolveDefConn({}).defOffset).toBe(CONN_DEFAULTS.defOffset)
    })
    test('設定 popup 之開啟方向: defNodePopupDirection / defConnPopupDirection 各自生效, 未給回退 right', () => {
        expect(resolveDefNode({}).popupDirection).toBe(NODE_DEFAULTS.popupDirection)
        expect(resolveDefConn({}).popupDirection).toBe(CONN_DEFAULTS.popupDirection)
        const both = { defNodePopupDirection: 'left', defConnPopupDirection: 'bottom' }
        expect(resolveDefNode(both).popupDirection).toBe('left')
        expect(resolveDefConn(both).popupDirection).toBe('bottom')
    })
})

describe('O3 menu 透傳', () => {
    test('不套預設', () => {
        const m = pickMenuOpt({ useMenu: false, menuIconSize: 30 })
        expect(m.useMenu).toBe(false); expect(m.menuIconSize).toBe(30); expect(m.menuPosition).toBeUndefined()
        expect(Object.keys(m)).toEqual(MENU_OPT_KEYS)
    })
})

describe('O4 WFlowVue computed 與 spec 一致', () => {
    test('optComputeds 鍵集合 = OPT_SPEC; 元件 computed 值 = resolveOptValue', async () => {
        expect(Object.keys(optComputeds())).toEqual(Object.keys(OPT_SPEC))
        const opt = { nodes: [], conns: [], width: 500, nodesDraggable: false, nodesSettingsTrigger: 'click', zoomMax: 3, fitViewPadding: 0 }
        const w = mount(WFlowVue, { propsData: { opt } })
        await w.vm.$nextTick()
        for (const name of Object.keys(OPT_SPEC)) {
            expect(w.vm[name]).toEqual(resolveOptValue(opt, name))
        }
        expect(w.vm.defNode).toEqual(resolveDefNode(opt))
        expect(w.vm.defConn).toEqual(resolveDefConn(opt))
        w.destroy()
    })
})
