/**
 * 縮放上下界矛盾(spec/流程_互動契約.md §18.3; 規則帳本 R10.6; README〈Reading opt and checking inputs〉)。
 *
 * 規格:
 * Z1 zoomMin 大於 zoomMax 時下界以 zoomMax 計: 滾輪、捏合、縮放鈕之結果恆不大於 zoomMax。只給其一而與另一者之預設矛盾者亦同。
 * Z2 上下界不矛盾者結果與先前相同; 視口原在下界之下者(fitView)仍以當下值為下界。
 * Z3 矛盾時以 console.warn 告知一次, 固定詞彙、不含傳入之值; 相等或不矛盾者不告知。
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import { clampZoom } from '../src/js/viewport.mjs'
import { collectOptIssues } from '../src/js/resolveOpt.mjs'

const MSG = 'invalid opt.zoomMin: must be not greater than opt.zoomMax, using opt.zoomMax'
const mkOpt = (extra = {}) => ({
    nodes: [{ id: '1', name: 'N1', position: { x: 0, y: 0 }, width: 100, height: 40 }],
    conns: [],
    fitViewOnInit: false,
    ...extra,
})
const mountFlow = (extra) => mount(WFlowVue, { propsData: { opt: mkOpt(extra) }, attachTo: document.body })
const wheel = (w, deltaY) => w.vm.onCanvasWheel({ deltaY, clientX: 100, clientY: 100 })

describe('Z1、Z2 clampZoom', () => {
    //[欲得之倍率, zoomMin, zoomMax, 當下, 結果]
    test.each([
        [0.3, 0.5, 0.4, 0.4, 0.4],
        [0.5, 0.5, 0.4, 0.4, 0.4],
        [0.45, 0.5, 0.4, 1, 0.4], //當下在上界之上(初始倍率 1 而只給 zoomMax 0.4): 不停在下界 0.5
        [0.6, 0.5, 0.4, 0.5, 0.4],
        [9, 3, 2, 2, 2],
        [1, 3, 2, 2, 2],
        [1, 3, 2, 5, 2],
        [2.7, 3, 2, 2.5, 2], //當下介於上界與下界之間: 不成為只能放大之下界
        [1.5, 3, 2, 1.2, 1.5], //當下已低於下界(fitView): 以當下為下界
        [1, 3, 2, 1.2, 1.2],
        [0.3, 0.5, 2, 1, 0.5],
        [3, 0.5, 2, 1, 2],
        [1.7, 0.5, 2, 1, 1.7],
        [0.1, 0.5, 2, 0.2, 0.2],
        [0.7, 1, 1, 1, 1],
        [0, 0, 2, 1, 1e-6],
        [0, 0, 1e-9, 1e-9, 1e-9], //zoomMax 低於內建之下限: 仍不大於 zoomMax
    ])('倍率 %s、下界 %s、上界 %s、當下 %s → %s', (zoom, min, max, cur, want) => {
        expect(clampZoom(zoom, min, max, cur)).toBe(want)
    })
})

describe('Z1 各入口', () => {
    const CASES = [['只給 zoomMax 0.4(下界預設 0.5)', { zoomMax: 0.4, zoom: 0.4 }, 0.4], ['zoomMin 3、zoomMax 2', { zoomMin: 3, zoomMax: 2, zoom: 2 }, 2], ['只給 zoomMin 3(上界預設 2)', { zoomMin: 3, zoom: 2 }, 2]]
    test.each(CASES)('%s: 滾輪、縮放鈕、捏合皆不超過上界', async (name, extra, max) => {
        const spy = jest.spyOn(console, 'warn').mockImplementation(() => {})
        const w = mountFlow(extra)
        await w.vm.$nextTick()
        const ops = {
            滾輪放大: () => wheel(w, -500),
            滾輪縮小: () => wheel(w, 500),
            放大鈕: () => w.vm.zoomIn(),
            縮小鈕: () => w.vm.zoomOut(),
            捏合放大: () => {
                w.vm.onCanvasPinchStart()
                w.vm.onCanvasPinch({ scale: 3, clientX: 10, clientY: 10 })
            },
            捏合縮小: () => {
                w.vm.onCanvasPinchStart()
                w.vm.onCanvasPinch({ scale: 0.3, clientX: 10, clientY: 10 })
            },
        }
        //起點: 恰在上界、略高於上界、遠高於上界(初始倍率或宿主以 setViewport 所給者可在上界之上)
        for (const from of [max, max * 1.2, max * 5]) {
            for (const k of Object.keys(ops)) {
                w.vm.setViewport({ x: 0, y: 0, zoom: from })
                ops[k]()
                expect([k, from, w.vm.viewport.zoom]).toEqual([k, from, max])
            }
        }
        w.destroy()
        spy.mockRestore()
    })
})

describe('Z3 告知', () => {
    test('矛盾者恰一則; 相等、不矛盾、值無效而取預設者沒有', () => {
        const has = (o) => collectOptIssues(o).filter(m => m === MSG).length
        expect([{ zoomMin: 3, zoomMax: 2 }, { zoomMax: 0.4 }, { zoomMin: 2.5 }, { zoomMin: '3', zoomMax: '2' }].map(has)).toEqual([1, 1, 1, 1])
        expect([{}, { zoomMin: 1, zoomMax: 1 }, { zoomMin: 0.1, zoomMax: 5 }, { zoomMin: 2 }, { zoomMin: 'abc', zoomMax: 0.6 }, null].map(has)).toEqual([0, 0, 0, 0, 0, 0])
        //與值無效之告知各自成立
        expect(collectOptIssues({ zoomMin: -1, zoomMax: 0.4 }).filter(m => m.indexOf('invalid opt.zoomMin') === 0).length).toBe(2)
    })
    test('每個實例告知一次; 之後改 opt 之其他鍵不重複告知', async () => {
        const spy = jest.spyOn(console, 'warn').mockImplementation(() => {})
        const w = mountFlow({ zoomMin: 3, zoomMax: 2 })
        await w.vm.$nextTick()
        const n = () => spy.mock.calls.filter(c => String(c.join(' ')).indexOf(MSG) >= 0).length
        expect(n()).toBe(1)
        await w.setProps({ opt: mkOpt({ zoomMin: 3, zoomMax: 2, width: 500 }) })
        expect(n()).toBe(1)
        w.destroy()
        spy.mockRestore()
    })
})
