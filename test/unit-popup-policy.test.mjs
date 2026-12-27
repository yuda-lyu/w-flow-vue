/**
 * popupPolicy.mjs(節點/連線 popup 開啟政策, 純函式)與 settingsForm 之欄位有效值政策:
 * Q1 gearVisible 只在 hover 模式且移入時為真。
 * Q2 canOpenPopup: 複選模式或宿主閘門拒絕即 false。canOpenSettings: interactive/locked/settingsEnabled/popupOpen 四者缺一即 false。
 * Q3 infoOpenPlan: 閘門拒 → reject; click+可開設定 → yield; dblclick+可開設定 → defer; 其餘 open。settingsOpensOn 僅同模式事件。
 * Q4 effectiveField(FIELD_POLICY): raw 不繼承且空字串有效; defined 之 0/false 明確; explicit-empty 之 '' 明確; truthy 之 '' 回退。
 * Q5 兩 wrapper 共用 mixin: NodeWrapper / EdgeWrapper 皆含 elementPopups 之方法(對稱性: 同名方法同一實作)。
 * Q6 settingsPopupLayout(節點設定 popup 之開啟方向, 契約 §6): right → 右上角 + right-start(原定位不變); top → 右上角 + top-end;
 *    left → 左上角 + left-start; bottom → 右下角 + bottom-end; 非四方位(含 undefined、原型屬性名)回退 right。
 * Q7 settingsPopupLayoutAt(opt.nodesSettingsCorner 指定角, 契約 §6〈節點齒輪之角〉): 角非四角(含 'auto')同 settingsPopupLayout;
 *    方向 left / right 開在角所在之左右側(角在上 -start、在下 -end); 方向 top / bottom 開在角所在之上下側(角在左 -start、在右 -end);
 *    方向非四方位時視為 right。
 */
import { gearVisible, canOpenPopup, canOpenSettings, infoOpenPlan, settingsOpensOn, settingsPopupLayout, settingsPopupLayoutAt, isNodeCorner, SETTINGS_POPUP_LAYOUTS } from '../src/js/popupPolicy.mjs'
import { effectiveField, FIELD_POLICY } from '../src/components/mixins/settingsForm.mjs'
import elementPopups from '../src/components/mixins/elementPopups.mjs'
import NodeWrapper from '../src/components/nodes/NodeWrapper.vue'
import EdgeWrapper from '../src/components/edges/EdgeWrapper.vue'

describe('Q1/Q2 齒輪與閘門', () => {
    test('gearVisible', () => {
        expect(gearVisible('hover', true)).toBe(true)
        expect(gearVisible('hover', false)).toBe(false)
        expect(gearVisible('click', true)).toBe(false)
        expect(gearVisible('dblclick', true)).toBe(false)
    })
    test('canOpenPopup / canOpenSettings', () => {
        expect(canOpenPopup({ multiSelectActive: false, hostCanOpen: true })).toBe(true)
        expect(canOpenPopup({ multiSelectActive: true, hostCanOpen: true })).toBe(false)
        expect(canOpenPopup({ multiSelectActive: false, hostCanOpen: false })).toBe(false)
        const ok = { interactive: true, locked: false, settingsEnabled: true, popupOpen: true }
        expect(canOpenSettings(ok)).toBe(true)
        for (const k of ['interactive', 'settingsEnabled', 'popupOpen']) expect(canOpenSettings({ ...ok, [k]: false })).toBe(false)
        expect(canOpenSettings({ ...ok, locked: true })).toBe(false)
    })
})

describe('Q3 資訊 popup 開啟計畫', () => {
    test('四種處置', () => {
        expect(infoOpenPlan({ trigger: 'click', settingsAllowed: true, popupOpen: false })).toBe('reject')
        expect(infoOpenPlan({ trigger: 'click', settingsAllowed: true, popupOpen: true })).toBe('yield')
        expect(infoOpenPlan({ trigger: 'dblclick', settingsAllowed: true, popupOpen: true })).toBe('defer')
        expect(infoOpenPlan({ trigger: 'dblclick', settingsAllowed: false, popupOpen: true })).toBe('open')
        expect(infoOpenPlan({ trigger: 'hover', settingsAllowed: true, popupOpen: true })).toBe('open')
        expect(settingsOpensOn('click', 'click')).toBe(true)
        expect(settingsOpensOn('dblclick', 'click')).toBe(false)
        expect(settingsOpensOn('hover', 'click')).toBe(false)
    })
})

describe('Q4 欄位有效值政策', () => {
    test('raw / defined / explicit-empty / truthy', () => {
        const d = { name: 'D', edgeWidth: 3, animated: true, markerTo: 'arrow', edgeColor: '#000', fontSize: 12 }
        expect(FIELD_POLICY.name).toBe('raw')
        expect(effectiveField('name', { name: '' }, d)).toBe('')
        expect(effectiveField('name', {}, d)).toBe('')
        expect(effectiveField('edgeWidth', { edgeWidth: 0 }, d)).toBe(0)
        expect(effectiveField('edgeWidth', {}, d)).toBe(3)
        expect(effectiveField('animated', { animated: false }, d)).toBe(false)
        expect(effectiveField('animated', {}, d)).toBe(true)
        expect(effectiveField('markerTo', { markerTo: '' }, d)).toBe('')
        expect(effectiveField('markerTo', {}, d)).toBe('arrow')
        expect(effectiveField('edgeColor', { edgeColor: '' }, d)).toBe('#000')
        expect(effectiveField('edgeColor', { edgeColor: '#fff' }, d)).toBe('#fff')
        expect(effectiveField('fontSize', {}, {})).toBe('')
    })
})

describe('Q5 兩 wrapper 共用同一 popup 狀態機', () => {
    test('mixin 方法於兩元件皆存在且為同一函式', () => {
        for (const m of ['canOpenPopup', 'canOpenSettings', 'onInfoPopupInput', 'requestInfoPopup', 'cancelPendingInfo', 'onSettingsPopupInput', 'openSettingsPopup', 'openInfoPopup', 'closePopups']) {
            expect(typeof elementPopups.methods[m]).toBe('function')
            expect(NodeWrapper.mixins.some(x => x === elementPopups)).toBe(true)
            expect(EdgeWrapper.mixins.some(x => x === elementPopups)).toBe(true)
            expect(NodeWrapper.methods[m]).toBeUndefined()
            expect(EdgeWrapper.methods[m]).toBeUndefined()
        }
        expect(typeof NodeWrapper.methods.emitActivate).toBe('function')
        expect(typeof EdgeWrapper.methods.emitActivate).toBe('function')
    })
})

describe('Q6 節點設定 popup 之開啟方向 → 錨點所在角 + placement', () => {
    test('四方位各自之角與 placement; right 即原本寫死之 right-start', () => {
        expect(settingsPopupLayout('right')).toEqual({ corner: 'top-right', placement: 'right-start' })
        expect(settingsPopupLayout('top')).toEqual({ corner: 'top-right', placement: 'top-end' })
        expect(settingsPopupLayout('left')).toEqual({ corner: 'top-left', placement: 'left-start' })
        expect(settingsPopupLayout('bottom')).toEqual({ corner: 'bottom-right', placement: 'bottom-end' })
        expect(Object.keys(SETTINGS_POPUP_LAYOUTS)).toEqual(['right', 'top', 'left', 'bottom'])
    })

    test('placement 之主方向 = 開啟方向(彈窗落在該側), 錨點角落在該側之邊上', () => {
        for (const dir of ['top', 'right', 'bottom', 'left']) {
            const { corner, placement } = settingsPopupLayout(dir)
            expect(placement.split('-')[0]).toBe(dir)
            expect(corner.split('-')).toContain(dir)
        }
    })

    test.each([
        ['undefined', undefined], ['null', null], ['空字串', ''], ['非方位字串', 'diagonal'], ['大寫', 'Left'], ['原型屬性名', 'constructor'], ['數值', 1],
    ])('非四方位(%s)→ right', (name, v) => {
        expect(settingsPopupLayout(v)).toBe(SETTINGS_POPUP_LAYOUTS.right)
    })

    //只收字串: 轉為字串後恰為方位名者與無法轉為字串者皆為非四方位, 不拋錯
    test.each([
        ['陣列 [left]', ['left']], ['toString 回 left 之物件', { toString: () => 'left' }], ['toString 為 null 之物件', { toString: null }], ['無原型之物件', Object.create(null)], ['Symbol', Symbol('left')],
    ])('非字串(%s)→ right, 指定角時亦同', (name, v) => {
        expect(settingsPopupLayout(v)).toBe(SETTINGS_POPUP_LAYOUTS.right)
        expect(settingsPopupLayoutAt(v, 'bottom-left')).toEqual({ corner: 'bottom-left', placement: 'left-end' })
        expect(settingsPopupLayoutAt(v, 'auto')).toBe(SETTINGS_POPUP_LAYOUTS.right)
    })
})

describe('Q7 齒輪之指定角(opt.nodesSettingsCorner)→ 錨點角 + placement(契約 §6〈節點齒輪之角〉)', () => {
    //逐格寫出契約之對照(不以公式推得), 4 方向 × 4 角
    test.each([
        //方向 left / right: 側 = 角之左右; 角在上 -start、在下 -end
        ['right', 'top-right', 'right-start'], //角與方向同側 = 原行為
        ['right', 'top-left', 'left-start'], //不同側 → 翻到角所在之側
        ['right', 'bottom-right', 'right-end'],
        ['right', 'bottom-left', 'left-end'],
        ['left', 'top-right', 'right-start'],
        ['left', 'top-left', 'left-start'],
        ['left', 'bottom-right', 'right-end'],
        ['left', 'bottom-left', 'left-end'],
        //方向 top / bottom: 側 = 角之上下; 角在左 -start、在右 -end
        ['top', 'top-right', 'top-end'],
        ['top', 'top-left', 'top-start'],
        ['top', 'bottom-right', 'bottom-end'],
        ['top', 'bottom-left', 'bottom-start'],
        ['bottom', 'top-right', 'top-end'],
        ['bottom', 'top-left', 'top-start'],
        ['bottom', 'bottom-right', 'bottom-end'],
        ['bottom', 'bottom-left', 'bottom-start'],
    ])('方向 %s + 角 %s → placement %s, 錨點在該角', (dir, corner, placement) => {
        expect(settingsPopupLayoutAt(dir, corner)).toEqual({ corner, placement })
    })

    test.each([['auto'], ['center'], [''], [undefined], [null], ['Top-left'], ['constructor']])('角非四角(%s)→ 同 settingsPopupLayout(方向)', (corner) => {
        for (const dir of ['right', 'top', 'left', 'bottom', 'diagonal']) {
            expect(settingsPopupLayoutAt(dir, corner)).toEqual(settingsPopupLayout(dir))
        }
    })

    test('方向非四方位時視為 right(角照用)', () => {
        for (const dir of [undefined, null, '', 'diagonal', 'constructor']) {
            expect(settingsPopupLayoutAt(dir, 'bottom-left')).toEqual({ corner: 'bottom-left', placement: 'left-end' })
            expect(settingsPopupLayoutAt(dir, 'top-right')).toEqual({ corner: 'top-right', placement: 'right-start' })
        }
    })

    test('isNodeCorner: 只有四角為真', () => {
        for (const c of ['top-left', 'top-right', 'bottom-right', 'bottom-left']) expect(isNodeCorner(c)).toBe(true)
        for (const c of ['auto', 'center', '', undefined, null, 'Top-left', 'top', 1]) expect(isNodeCorner(c)).toBe(false)
    })
})
