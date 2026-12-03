/**
 * 節點圓角(spec/流程_互動契約.md §13.1; WFlowVue JSDoc opt.defNodeBorderRadius、node.borderRadius):
 * R1 parseBorderRadius: 有效數字且 >= 0 之單值(四角同值, 0 合法)或恰 4 個此類值之陣列 [左上, 右上, 右下, 左下];
 *    數字字串依「檢測之值即使用之值」轉為數值; 其餘(含稀疏陣列、帶單位字串)回 null。
 * R2 nodeBorderRadius: node.borderRadius → defNode.borderRadius; 只對矩形生效; 兩者皆未給或無效 → null; 輸出 CSS 簡寫。
 * R3 resolveDefNode: opt.defNodeBorderRadius 有效則取其四值(含 0), 未給或無效 → null(不寫行內樣式, 由樣式表之 3px 決定)。
 * R4 NodeWrapper: 有值才寫節點根之行內樣式; 宿主於 node.style 給任一圓角(簡寫、分角、連字號寫法)時一律不寫; 非矩形不寫。
 * R5 WFlowVue 整合: 未給新選項之節點根沒有任何行內圓角(宿主既有之 CSS 與外觀不變); 執行期改 opt 即反映。
 *
 * jsdom 之 CSSStyleDeclaration 不把 border-radius 簡寫展開為四角 longhand, 故四角順序以 CSS 簡寫字串之位置驗
 * (CSS 規範: 簡寫四值依序為 top-left、top-right、bottom-right、bottom-left); 四角各給相異之值, 使順序顛倒或錯位必可分辨。
 * 實際計算後之樣式(3px 預設、分角)由 e2e 以真瀏覽器驗(E2E-054)。
 */
import { mount } from '@vue/test-utils'
import WFlowVue from '../src/components/WFlowVue.vue'
import NodeWrapper from '../src/components/nodes/NodeWrapper.vue'
import * as nodeStyle from '../src/js/nodeStyle.mjs'
import { resolveDefNode } from '../src/js/resolveOpt.mjs'

//以命名空間取用新增之具名匯出: 修前版無此匯出時於案內失敗(紅), 不致整檔載入失敗
const parseBorderRadius = (v) => nodeStyle.parseBorderRadius(v)
const nodeBorderRadius = (n, d) => nodeStyle.nodeBorderRadius(n, d)

const NON_RECT = ['diamond', 'ellipse', 'triangle-up', 'triangle-right', 'triangle-down', 'triangle-left']
const styleOf = (w) => w.attributes('style') || ''

describe('R1 parseBorderRadius', () => {
    test('單值: 四角同值; 0 為合法之直角', () => {
        expect(parseBorderRadius(6)).toEqual([6, 6, 6, 6]) //[圓角] 單值=四角同值
        expect(parseBorderRadius(2.5)).toEqual([2.5, 2.5, 2.5, 2.5]) //[圓角] 有限非負小數亦合法
        expect(parseBorderRadius(0)).toEqual([0, 0, 0, 0]) //[圓角] 0 合法
    })
    test('陣列: 4 個合法值依序保留(左上, 右上, 右下, 左下), 回傳新陣列', () => {
        const v = [1, 2, 3, 4]
        const r = parseBorderRadius(v)
        expect(r).toEqual([1, 2, 3, 4]) //[圓角] [左上, 右上, 右下, 左下] 原序
        expect(r).not.toBe(v) //[圓角] 不回傳呼叫端之陣列
        expect(parseBorderRadius([0, 7, 0, 9])).toEqual([0, 7, 0, 9]) //[圓角] 陣列內 0 合法
    })
    test('數字字串依有效數字規則收下並轉為數值(下游只用轉換值)', () => {
        expect(parseBorderRadius('4')).toEqual([4, 4, 4, 4]) //[圓角] 網頁表格會把數字轉字串
        expect(parseBorderRadius(' 2.5 ')).toEqual([2.5, 2.5, 2.5, 2.5]) //[圓角] 去頭尾空白
        expect(parseBorderRadius([1, '2', '3', 4])).toEqual([1, 2, 3, 4]) //[圓角] 陣列元素亦轉換
    })
    test.each([
        ['負數', -1],
        ['負數字串', '-1'],
        ['帶單位字串', '8px'],
        ['十六進位字串', '0x10'],
        ['空字串', ''],
        ['NaN', NaN],
        ['Infinity', Infinity],
        ['null', null],
        ['undefined', undefined],
        ['false', false],
        ['true', true],
        ['物件', { tl: 1 }],
        ['3 元素', [1, 2, 3]],
        ['5 元素', [1, 2, 3, 4, 5]],
        ['含負數', [1, -2, 3, 4]],
        ['含標記字串', [1, '-', 3, 4]],
        ['含 NaN', [1, 2, NaN, 4]],
        ['空陣列', []],
        //稀疏陣列: every/map 會略過空格, 若以之判定會得到少一值之 CSS 簡寫
        ['稀疏陣列', [1, , 3, 4]], // eslint-disable-line no-sparse-arrays
        ['長度 4 之空陣列', new Array(4)],
    ])('非法(%s)回 null', (label, v) => {
        expect(parseBorderRadius(v)).toBeNull() //[圓角] 無效 → null(呼叫端回退上一層)
    })
})

describe('R2 nodeBorderRadius', () => {
    const defArr = { shape: 'rectangle', borderRadius: [11, 12, 13, 14] }
    test('node.borderRadius 優先於 defNode; 輸出 CSS 簡寫(左上 右上 右下 左下)', () => {
        expect(nodeBorderRadius({ borderRadius: [2, 4, 6, 8] }, defArr)).toBe('2px 4px 6px 8px') //[圓角] node 陣列, 順序保留
        expect(nodeBorderRadius({ borderRadius: 5 }, defArr)).toBe('5px 5px 5px 5px') //[圓角] node 單值
        expect(nodeBorderRadius({ borderRadius: 0 }, defArr)).toBe('0px 0px 0px 0px') //[圓角] 0 合法, 不回退 defNode
        expect(nodeBorderRadius({ borderRadius: '7' }, defArr)).toBe('7px 7px 7px 7px') //[圓角] 數字字串
    })
    test('node 未給或非法 → defNode; 兩者皆未給或非法 → null', () => {
        expect(nodeBorderRadius({}, defArr)).toBe('11px 12px 13px 14px') //[圓角] 未給 → defNode
        expect(nodeBorderRadius({ borderRadius: -3 }, defArr)).toBe('11px 12px 13px 14px') //[圓角] 非法 → 回退
        expect(nodeBorderRadius({ borderRadius: [1, 2] }, defArr)).toBe('11px 12px 13px 14px') //[圓角] 非法陣列 → 回退
        expect(nodeBorderRadius({ borderRadius: 'x' }, { borderRadius: 'y' })).toBeNull() //[圓角] 皆非法 → null
        expect(nodeBorderRadius({}, {})).toBeNull() //[圓角] 皆未給 → null(樣式表之 3px)
    })
    test.each(NON_RECT)('形狀 %s(node.shape)不設圓角, 即使給了 borderRadius', (shape) => {
        expect(nodeBorderRadius({ shape, borderRadius: [1, 2, 3, 4] }, defArr)).toBeNull() //[圓角] 只對矩形生效
    })
    test('defNode.shape 非矩形且節點未給形狀 → null; 節點明示 rectangle → 生效', () => {
        expect(nodeBorderRadius({ borderRadius: 9 }, { shape: 'ellipse', borderRadius: 4 })).toBeNull() //[圓角] 有效形狀取 defNode 之橢圓
        expect(nodeBorderRadius({ shape: 'rectangle', borderRadius: 9 }, { shape: 'ellipse', borderRadius: 4 })).toBe('9px 9px 9px 9px') //[圓角] 節點矩形覆寫
    })
})

describe('R3 resolveDefNode.borderRadius', () => {
    test('未給 → null(不寫行內樣式)', () => {
        expect(resolveDefNode({}).borderRadius).toBeNull() //[圓角] 未給者由樣式表之 3px 決定
    })
    test('合法單值/陣列/0/數字字串 → 四值陣列', () => {
        expect(resolveDefNode({ defNodeBorderRadius: 7 }).borderRadius).toEqual([7, 7, 7, 7]) //[圓角] 單值
        expect(resolveDefNode({ defNodeBorderRadius: [1, 2, 3, 4] }).borderRadius).toEqual([1, 2, 3, 4]) //[圓角] 陣列
        expect(resolveDefNode({ defNodeBorderRadius: 0 }).borderRadius).toEqual([0, 0, 0, 0]) //[圓角] 0 合法(不得以真假值判斷而回退)
        expect(resolveDefNode({ defNodeBorderRadius: '12' }).borderRadius).toEqual([12, 12, 12, 12]) //[圓角] 數字字串
    })
    test.each([
        ['負數', -2],
        ['帶單位字串', '5px'],
        ['2 元素', [1, 2]],
        ['NaN', NaN],
        ['null', null],
        ['false', false],
    ])('非法(%s)→ null', (label, v) => {
        expect(resolveDefNode({ defNodeBorderRadius: v }).borderRadius).toBeNull() //[圓角] 無效視為未給
    })
})

describe('R4 NodeWrapper inline style', () => {
    const def = { shape: 'rectangle', borderRadius: [3, 3, 3, 3], edgeWidth: 1 }
    const mk = (node, dn = def) => mount(NodeWrapper, { propsData: { node: { id: 'n', name: 'N', position: { x: 0, y: 0 }, ...node }, defNode: dn } })
    test('node.borderRadius 陣列 → 根之 border-radius 依序', () => {
        const w = mk({ borderRadius: [1, 2, 3, 4] })
        expect(styleOf(w)).toContain('border-radius: 1px 2px 3px 4px') //[圓角] 四角各別, CSS 簡寫順序
        w.destroy()
    })
    test('未給 → defNode 之值', () => {
        const w = mk({})
        expect(styleOf(w)).toContain('border-radius: 3px 3px 3px 3px') //[圓角] 回退 defNode
        w.destroy()
    })
    test('defNode 未給(null)且節點未給 → 根無任何行內圓角', () => {
        const w = mk({}, { shape: 'rectangle', borderRadius: null, edgeWidth: 1 })
        expect(styleOf(w)).not.toContain('radius') //[圓角] 不寫行內樣式, 宿主 CSS 照常作用
        w.destroy()
    })
    test('node.style.borderRadius 仍優先', () => {
        const w = mk({ borderRadius: [1, 2, 3, 4], style: { borderRadius: '17px' } })
        expect(styleOf(w)).toContain('border-radius: 17px') //[圓角] node.style 優先
        expect(styleOf(w)).not.toContain('1px 2px 3px 4px') //[圓角] 本套件之值不寫
        w.destroy()
    })
    test.each([
        ['分角 camelCase', { borderTopLeftRadius: '20px' }],
        ['連字號簡寫', { 'border-radius': '22px' }],
        ['連字號分角', { 'border-bottom-right-radius': '23px' }],
    ])('node.style 給%s → 本套件之圓角整組不寫(宿主之寫法照舊生效)', (label, style) => {
        const w = mk({ borderRadius: [1, 2, 3, 4], style })
        expect(styleOf(w)).not.toContain('1px 2px 3px 4px') //[圓角] 宿主給了圓角 → 本套件不寫, 免得更新時簡寫蓋掉分角
        w.destroy()
    })
    test.each([
        ['null', { borderTopLeftRadius: null }],
        ['undefined', { borderRadius: undefined }],
        ['空字串', { 'border-radius': '' }],
    ])('node.style 之圓角鍵值為空(%s)不算宿主給了圓角, 且不寫出該鍵', (label, style) => {
        const w = mk({ borderRadius: [1, 2, 3, 4], style })
        expect(styleOf(w)).toContain('border-radius: 1px 2px 3px 4px') //[圓角] 空值未宣告 CSS → 用節點值
        expect(nodeStyle.omitEmptyRadius(style)).toEqual({}) //[圓角] 空值鍵不寫出(寫出會清掉簡寫中之該角, 真瀏覽器由 E2E-054 驗)
        w.destroy()
    })
    test('node.style 之無關鍵不影響本套件之圓角', () => {
        const w = mk({ borderRadius: [1, 2, 3, 4], style: { borderColor: 'red', boxShadow: 'none' } })
        expect(styleOf(w)).toContain('border-radius: 1px 2px 3px 4px') //[圓角] 只有圓角類鍵才讓位
        w.destroy()
    })
    test.each(NON_RECT)('形狀 %s 不寫 inline 圓角', (shape) => {
        const w = mk({ shape, borderRadius: [1, 2, 3, 4] })
        expect(styleOf(w)).not.toContain('border-radius') //[圓角] 非矩形不設
        w.destroy()
    })
})

describe('R5 WFlowVue 整合(opt.defNodeBorderRadius → 節點)', () => {
    const nodes = () => [
        { id: 'a', name: 'A', position: { x: 0, y: 0 }, width: 100, height: 40 },
        { id: 'b', name: 'B', position: { x: 200, y: 0 }, width: 100, height: 40, borderRadius: 0 },
        { id: 'c', name: 'C', position: { x: 400, y: 0 }, width: 100, height: 40, borderRadius: [5, 6, 7] },
        { id: 'd', name: 'D', position: { x: 600, y: 0 }, width: 100, height: 40, shape: 'ellipse', borderRadius: 8 },
        { id: 'e', name: 'E', position: { x: 800, y: 0 }, width: 100, height: 40, borderRadius: 9, style: { borderRadius: '50%' } },
        { id: 'f', name: 'F', position: { x: 1000, y: 0 }, width: 100, height: 40, borderRadius: [31, 32, 33, 34] },
    ]
    const mountFlow = (opt) => mount(WFlowVue, { propsData: { opt: { width: 800, height: 600, nodes: nodes(), conns: [], ...opt } }, attachTo: document.body })
    const nodeStyleOf = (w, id) => w.find(`.vue-flow__node[data-id="${id}"]`).attributes('style') || ''

    test('opt 陣列 → 未給者採用; 0 合法; 非法回退 opt; 橢圓不設; node.style 優先; 節點陣列優先', async () => {
        const w = mountFlow({ defNodeBorderRadius: [21, 22, 23, 24] })
        await w.vm.$nextTick()
        expect(nodeStyleOf(w, 'a')).toContain('border-radius: 21px 22px 23px 24px') //[圓角] opt 陣列
        expect(nodeStyleOf(w, 'b')).toContain('border-radius: 0px 0px 0px 0px') //[圓角] node 0 合法
        expect(nodeStyleOf(w, 'c')).toContain('border-radius: 21px 22px 23px 24px') //[圓角] node 非法 → 回退 opt
        expect(nodeStyleOf(w, 'd')).not.toContain('border-radius') //[圓角] 橢圓不設
        expect(nodeStyleOf(w, 'e')).toContain('border-radius: 50%') //[圓角] node.style.borderRadius 優先
        expect(nodeStyleOf(w, 'f')).toContain('border-radius: 31px 32px 33px 34px') //[圓角] node 陣列優先於 opt
        w.destroy()
    })
    test('未給新選項: 無 borderRadius 之節點沒有任何行內圓角(既有外觀不變)', async () => {
        const w = mountFlow({})
        await w.vm.$nextTick()
        expect(nodeStyleOf(w, 'a')).not.toContain('radius') //[圓角] 不變: 樣式表之 3px
        expect(nodeStyleOf(w, 'c')).not.toContain('radius') //[圓角] 節點值無效且 opt 未給 → 不寫
        expect(nodeStyleOf(w, 'f')).toContain('border-radius: 31px 32px 33px 34px') //[圓角] 節點層仍生效
        w.destroy()
    })
    test('opt 非法 → 不寫(回到樣式表之 3px)', async () => {
        const w = mountFlow({ defNodeBorderRadius: -1 })
        await w.vm.$nextTick()
        expect(nodeStyleOf(w, 'a')).not.toContain('radius') //[圓角] 無效視為未給
        w.destroy()
    })
    test('執行期改 opt.defNodeBorderRadius 即反映, 改為無效即撤掉行內值', async () => {
        const w = mountFlow({ defNodeBorderRadius: 12 })
        await w.vm.$nextTick()
        expect(nodeStyleOf(w, 'a')).toContain('border-radius: 12px 12px 12px 12px') //[圓角] 數值四角同值
        w.vm.opt.defNodeBorderRadius = [1, 2, 3, 4]
        await w.vm.$nextTick()
        expect(nodeStyleOf(w, 'a')).toContain('border-radius: 1px 2px 3px 4px') //[圓角] 反應式更新
        w.vm.opt.defNodeBorderRadius = 'x'
        await w.vm.$nextTick()
        expect(nodeStyleOf(w, 'a')).not.toContain('radius') //[圓角] 撤掉行內值
        w.destroy()
    })
})
