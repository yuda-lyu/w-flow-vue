/**
 * 子流程之有效樹(subflowTree.mjs)之驗收(無框架純函式)。
 *
 * 規格(spec/流程_互動契約.md):
 * §14.1 parent 為 undefined/null/'' → 最上層; 指向自身或不存在之 id(懸空)→ 最上層; 成環 → 環上全部節點皆為最上層,
 *       結果與輸入順序無關; 通往環之鏈上(非環上)之節點保留其 parent; 同層 = 有效 parent 相同;
 *       至少一個節點之有效 parent 非 null 者為「有子流程」(hasHierarchy), 懸空或成環只告知不建場景。
 * §16.1 id 依比對鍵比對(1 與 '1' 同; 2026-12-10 改, 原載嚴格相等); 各表以比對鍵為鍵(IdMap), 表內之 id 為節點之原值。
 * §14.2 / §14.3 count = 子孫節點總數(框頭 {n} 之來源)。
 * §14.7 祖先(最近可見祖先之查找所需)。
 * §10   subflowTree 列: buildSubflowTree、descendantIds、hasSubflow。
 */
import { hasSubflow, buildSubflowTree, ancestorIds, descendantIds } from '../src/js/subflowTree.mjs'

//合成節點: id 與座標逐筆相異
let seq = 0
const mk = (id, parent, extra = {}) => {
    seq++
    const n = { id, name: 'N-' + String(id), position: { x: seq * 13 + 1, y: seq * 7 + 3 }, ...extra }
    if (parent !== 'OMIT') n.parent = parent
    return n
}

//全排列
const permutations = (arr) => {
    if (arr.length <= 1) return [arr.slice()]
    const out = []
    for (let i = 0; i < arr.length; i++) {
        const rest = arr.slice(0, i).concat(arr.slice(i + 1))
        for (const p of permutations(rest)) out.push([arr[i], ...p])
    }
    return out
}

//與輸入順序無關之樹摘要(有效 parent、最上層集合、深度、子孫數、告知)
const digest = (tree) => JSON.stringify({
    parent: [...tree.parentOf.entries()].map(([k, v]) => [String(k), v === null ? null : String(v)]).sort((a, b) => a[0] < b[0] ? -1 : 1),
    roots: tree.roots.map(n => String(n.id)).sort(),
    depth: [...tree.depth.entries()].map(([k, v]) => [String(k), v]).sort((a, b) => a[0] < b[0] ? -1 : 1),
    counts: [...tree.counts.entries()].map(([k, v]) => [String(k), v]).sort((a, b) => a[0] < b[0] ? -1 : 1),
    issues: tree.issues,
    hasHierarchy: tree.hasHierarchy,
})

describe('hasSubflow', () => {
    test('預設資料(無任一 parent)→ false(§14.8 預設路徑)', () => {
        expect(hasSubflow([mk('a', 'OMIT'), mk('b', 'OMIT')])).toBe(false)
    })
    test('parent 為 undefined/null/\'\' 皆不算給了 parent(§14.1 → 最上層)', () => {
        expect(hasSubflow([mk('a', undefined), mk('b', null), mk('c', '')])).toBe(false)
    })
    test('非陣列/空陣列/含 null 元素不拋錯且為 false', () => {
        expect(hasSubflow(undefined)).toBe(false)
        expect(hasSubflow(null)).toBe(false)
        expect(hasSubflow({})).toBe(false)
        expect(hasSubflow([])).toBe(false)
        expect(hasSubflow([null, undefined])).toBe(false)
    })
    test('任一節點給了 parent 值即 true(只讀 node.parent; 是否有效另由 buildSubflowTree 之 hasHierarchy 判定, §14.1)', () => {
        expect(hasSubflow([mk('a', 'OMIT'), mk('b', 'a')])).toBe(true)
        //懸空之 parent: hasSubflow 仍為 true(只看是否給值), 但有效樹 hasHierarchy 為 false → 不建場景(§14.1 最末條)
        const nodes = [mk('a', 'OMIT'), mk('b', 'zzz')]
        expect(hasSubflow(nodes)).toBe(true)
        expect(buildSubflowTree(nodes).hasHierarchy).toBe(false)
    })
})

describe('buildSubflowTree: 最上層與有效 parent', () => {
    test('parent 為 undefined/null/\'\'/未給 → 最上層, 無告知, hasHierarchy false(§14.1)', () => {
        const nodes = [mk('a', undefined), mk('b', null), mk('c', ''), mk('d', 'OMIT')]
        const t = buildSubflowTree(nodes)
        expect(t.roots.map(n => n.id)).toEqual(['a', 'b', 'c', 'd'])
        for (const id of ['a', 'b', 'c', 'd']) {
            expect(t.parentOf.get(id)).toBe(null)
            expect(t.depth.get(id)).toBe(0)
        }
        expect(t.issues).toEqual({ dangling: false, cycle: false })
        expect(t.hasHierarchy).toBe(false)
        expect([...t.counts]).toEqual([])
    })
    test('指向自身 → 最上層且標 dangling(§14.1)', () => {
        const t = buildSubflowTree([mk('a', 'a'), mk('b', 'OMIT')])
        expect(t.parentOf.get('a')).toBe(null)
        expect(t.roots.map(n => n.id)).toEqual(['a', 'b'])
        expect(t.issues.dangling).toBe(true)
        expect(t.issues.cycle).toBe(false)
        expect(t.hasHierarchy).toBe(false)
    })
    test('指向不存在之 id(懸空)→ 最上層且標 dangling; 其子節點仍掛在它之下(§14.1)', () => {
        const t = buildSubflowTree([mk('a', 'ghost'), mk('b', 'a')])
        expect(t.parentOf.get('a')).toBe(null)
        expect(t.parentOf.get('b')).toBe('a')
        expect(t.issues).toEqual({ dangling: true, cycle: false })
        expect(t.hasHierarchy).toBe(true) //b 之有效 parent 非 null
        expect(t.roots.map(n => n.id)).toEqual(['a'])
    })
    test('一般父子: 有效 parent、同層、深度、子孫數(§14.1, §14.3 框頭 {n})', () => {
        //R > (a, b); a > c; c > d; 另一棵獨立樹 S > e
        const nodes = [mk('R', 'OMIT'), mk('a', 'R'), mk('b', 'R'), mk('c', 'a'), mk('d', 'c'), mk('S', null), mk('e', 'S')]
        const t = buildSubflowTree(nodes)
        expect(t.hasHierarchy).toBe(true)
        expect(t.roots.map(n => n.id)).toEqual(['R', 'S'])
        expect(t.parentOf.get('d')).toBe('c')
        expect(t.depth.get('R')).toBe(0)
        expect(t.depth.get('a')).toBe(1)
        expect(t.depth.get('c')).toBe(2)
        expect(t.depth.get('d')).toBe(3)
        //子孫總數(不含自身): R = a,b,c,d = 4; a = c,d = 2; c = d = 1; S = e = 1; 無子者不列
        expect(new Map(t.counts)).toEqual(new Map([['R', 4], ['a', 2], ['c', 1], ['S', 1]]))
        //children 依輸入順序
        expect(t.children.get('R').map(n => n.id)).toEqual(['a', 'b'])
        expect(t.issues).toEqual({ dangling: false, cycle: false })
    })
    test('byId 為原物件(不複製)', () => {
        const a = mk('a', 'OMIT')
        const b = mk('b', 'a')
        const t = buildSubflowTree([a, b])
        expect(t.byId.get('a')).toBe(a)
        expect(t.byId.get('b')).toBe(b)
        expect(t.roots[0]).toBe(a)
    })
    test('非陣列輸入不拋錯, 回空樹', () => {
        const t = buildSubflowTree(undefined)
        expect(t.roots).toEqual([])
        expect(t.hasHierarchy).toBe(false)
    })
})

describe('buildSubflowTree: 成環(順序無關)', () => {
    test('自環不算成環而算 dangling; 2 節點環 → 環上全部最上層, 標 cycle(§14.1)', () => {
        const t = buildSubflowTree([mk('a', 'b'), mk('b', 'a')])
        expect(t.parentOf.get('a')).toBe(null)
        expect(t.parentOf.get('b')).toBe(null)
        expect(t.roots.map(n => n.id).sort()).toEqual(['a', 'b'])
        expect(t.issues).toEqual({ dangling: false, cycle: true })
        expect(t.hasHierarchy).toBe(false)
    })
    test('成環時 parentOf 之鍵恰為全部節點之原 id, 不多出他鍵(§16.1 表內之 id 為節點之原值; 2026-12-10 mutcheck 補案 M080)', () => {
        const t = buildSubflowTree([mk('a', 'b'), mk('b', 'c'), mk('c', 'a'), mk('t', 'a'), mk(5, null)])
        //§14.1 環上全部最上層; 通往環之鏈上之節點保留其 parent
        expect(t.parentOf.size).toBe(5)
        expect(new Set(t.parentOf.keys())).toEqual(new Set(['a', 'b', 'c', 't', 5])) //集合比較(不釘迭代次序)
        for (const id of ['a', 'b', 'c', 5]) expect(t.parentOf.get(id)).toBe(null)
        expect(t.parentOf.get('t')).toBe('a')
        expect(t.issues.cycle).toBe(true)
    })
    test('3 節點環 → 環上全部最上層(§14.1)', () => {
        const t = buildSubflowTree([mk('a', 'c'), mk('b', 'a'), mk('c', 'b')])
        for (const id of ['a', 'b', 'c']) expect(t.parentOf.get(id)).toBe(null)
        expect(t.issues.cycle).toBe(true)
        expect(t.roots.length).toBe(3)
    })
    test('通往環之鏈上之節點保留其 parent, 掛在環上節點之下(§14.1)', () => {
        //環 a↔b; t1 → a; t2 → t1
        const t = buildSubflowTree([mk('t2', 't1'), mk('t1', 'a'), mk('a', 'b'), mk('b', 'a')])
        expect(t.parentOf.get('a')).toBe(null)
        expect(t.parentOf.get('b')).toBe(null)
        expect(t.parentOf.get('t1')).toBe('a')
        expect(t.parentOf.get('t2')).toBe('t1')
        expect(t.depth.get('t2')).toBe(2)
        expect(new Map(t.counts)).toEqual(new Map([['a', 2], ['t1', 1]]))
        expect(t.hasHierarchy).toBe(true) //t1 之有效 parent 非 null
        expect(t.issues.cycle).toBe(true)
    })
    test('2 節點環 + 鏈: 輸入之全部排列(24 種), 有效 parent 與整棵樹摘要完全相同(§14.1 順序無關, 主控裁示原則 2)', () => {
        const base = [mk('a', 'b'), mk('b', 'a'), mk('t1', 'a'), mk('t2', 't1')]
        const ref = digest(buildSubflowTree(base))
        const perms = permutations(base)
        expect(perms.length).toBe(24)
        //前提: 排列確實改變了輸入順序(否則測不到順序無關)
        expect(new Set(perms.map(p => p.map(n => n.id).join(','))).size).toBe(24)
        for (const p of perms) {
            const t = buildSubflowTree(p)
            expect(digest(t)).toBe(ref)
            expect(t.parentOf.get('a')).toBe(null)
            expect(t.parentOf.get('b')).toBe(null)
            expect(t.parentOf.get('t1')).toBe('a')
        }
    })
    test('3 節點環 + 環外分支: 輸入之全部排列(120 種), 結果完全相同(§14.1 順序無關)', () => {
        //環 x→z→y→x(x.parent=z, z.parent=y, y.parent=x); w → y(鏈); v → w
        const base = [mk('x', 'z'), mk('y', 'x'), mk('z', 'y'), mk('w', 'y'), mk('v', 'w')]
        const ref = digest(buildSubflowTree(base))
        const perms = permutations(base)
        expect(perms.length).toBe(120)
        for (const p of perms) {
            const t = buildSubflowTree(p)
            expect(digest(t)).toBe(ref)
            for (const id of ['x', 'y', 'z']) expect(t.parentOf.get(id)).toBe(null)
            expect(t.parentOf.get('w')).toBe('y')
            expect(t.parentOf.get('v')).toBe('w')
            expect(t.issues.cycle).toBe(true)
        }
    })
    test('兩個獨立之環 + 懸空 + 正常父子混合: 全部排列(120 種)結果相同, 且 dangling 與 cycle 同時標記', () => {
        const base = [mk('p', 'q'), mk('q', 'p'), mk('r', 's'), mk('s', 'r'), mk('m', 'ghost')]
        const ref = digest(buildSubflowTree(base))
        for (const p of permutations(base)) {
            const t = buildSubflowTree(p)
            expect(digest(t)).toBe(ref)
            expect(t.roots.length).toBe(5)
            expect(t.issues).toEqual({ dangling: true, cycle: true })
        }
    })
})

describe('buildSubflowTree: id 之比對鍵(§16.1)與重複', () => {
    test('parent: 1 指 id \'1\' 之節點(§16.1 比對鍵; 原載嚴格相等而懸空, 2026-12-10 改)', () => {
        //只有字串 '1' 之節點; 子節點以數值 1 指向 → 有效 parent 為 '1'(節點之原值), 不懸空
        const t = buildSubflowTree([mk('1', 'OMIT'), mk(2, 1)])
        expect(t.parentOf.get(2)).toBe('1')
        expect(t.parentOf.get('2')).toBe('1') //以比對鍵查表
        expect(t.issues.dangling).toBe(false)
        expect(t.hasHierarchy).toBe(true)
        expect(t.children.get(1).map(n => n.id)).toEqual([2])
        expect([...t.counts]).toEqual([['1', 1]]) //表內之 id 為節點之原值
    })
    test('1 與 \'1\' 為同一 id: 並存即重複(元件只傳有效節點, 重複者全部略過, §16.2); 純函式收到時以先列者為準(防呆)', () => {
        const t = buildSubflowTree([mk('1', 'OMIT'), mk(1, 'OMIT'), mk(2, 1), mk(3, '1')])
        expect(t.byId.get(1).id).toBe('1')
        expect(t.roots.map(n => n.id)).toEqual(['1'])
        expect(t.parentOf.get(2)).toBe('1')
        expect(t.parentOf.get(3)).toBe('1')
        expect(t.children.get(1).map(n => n.id)).toEqual([2, 3])
    })
    test('同一 id 重複者以先列者為準(防呆; 元件只傳有效節點, §16.2)', () => {
        const first = mk('d', 'OMIT')
        const second = mk('d', 'x')
        const t = buildSubflowTree([first, second, mk('x', 'OMIT')])
        expect(t.byId.get('d')).toBe(first)
        expect(t.parentOf.get('d')).toBe(null)
        expect(t.roots.map(n => n.id)).toEqual(['d', 'x'])
    })
})

describe('ancestorIds', () => {
    const nodes = [mk('R', 'OMIT'), mk('a', 'R'), mk('c', 'a'), mk('d', 'c'), mk('o', 'OMIT')]
    const t = buildSubflowTree(nodes)
    test('由最上層至父(由遠到近), 不含自身(§14.7 最近可見祖先之查找)', () => {
        expect(ancestorIds(t, 'd')).toEqual(['R', 'a', 'c'])
        expect(ancestorIds(t, 'a')).toEqual(['R'])
    })
    test('最上層節點與不在樹中之 id 回空陣列', () => {
        expect(ancestorIds(t, 'R')).toEqual([])
        expect(ancestorIds(t, 'o')).toEqual([])
        expect(ancestorIds(t, 'nope')).toEqual([])
        expect(ancestorIds(null, 'R')).toEqual([])
    })
    test('成環時環上節點為最上層, 其祖先為空; 鏈上節點之祖先止於環上節點(§14.1)', () => {
        const tc = buildSubflowTree([mk('a', 'b'), mk('b', 'a'), mk('t', 'a')])
        expect(ancestorIds(tc, 'a')).toEqual([])
        expect(ancestorIds(tc, 'b')).toEqual([])
        expect(ancestorIds(tc, 't')).toEqual(['a'])
    })
})

describe('descendantIds', () => {
    //R > (a, b); a > (c); c > (d); S > e; 另有獨立 o
    const nodes = [mk('R', 'OMIT'), mk('b', 'R'), mk('a', 'R'), mk('c', 'a'), mk('d', 'c'), mk('S', 'OMIT'), mk('e', 'S'), mk('o', 'OMIT')]
    const t = buildSubflowTree(nodes)
    test('含孫輩以下全部子孫, 依輸入順序, 不含本身(§14.3 子孫總數之同一集合)', () => {
        expect(descendantIds(t, ['R'])).toEqual(['b', 'a', 'c', 'd'])
        expect(descendantIds(t, ['a'])).toEqual(['c', 'd'])
    })
    test('多個 id: 聯集, 已在 ids 內者不重列, 不重複', () => {
        expect(descendantIds(t, ['R', 'a'])).toEqual(['b', 'c', 'd'])
        expect(descendantIds(t, ['S', 'R'])).toEqual(['b', 'a', 'c', 'd', 'e'])
    })
    test('次序為輸入順序(非走訪順序), 與逐節點沿上層鏈判定之結果相同: 隨機之樹(含環、懸空、同 id 之數字與字串)', () => {
        let seed = 7
        const r = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
        let some = 0
        for (let round = 0; round < 60; round++) {
            const n = 1 + Math.floor(r() * 30)
            const list = Array.from({ length: n }, (_, i) => mk(i % 3 === 0 ? i : 'n' + i, r() < 0.3 ? 'OMIT' : (r() < 0.1 ? 'missing' : (i => (i % 3 === 0 ? (r() < 0.5 ? i : String(i)) : 'n' + i))(Math.floor(r() * n)))))
            const tr = buildSubflowTree(list)
            const ids = list.filter(() => r() < 0.3).map(x => x.id)
            //獨立判定: 沿 tr 之有效上層往上, 遇 ids 內者即為其子孫(ids 自身不列)
            const has = (id) => ids.some(x => String(x) === String(id))
            const up = (id) => tr.parentOf.get(id)
            const want = list.map(x => x.id).filter((id) => {
                if (has(id)) return false
                for (let p = up(id), k = 0; p !== undefined && p !== null && k <= n; p = up(p), k++) if (has(p)) return true
                return false
            })
            some += want.length
            expect(descendantIds(tr, ids).map(String)).toEqual(want.map(String))
        }
        expect(some).toBeGreaterThan(50) //前提: 確有子孫可比
    })
    test('逐節點查詢(收合群組之排版逐成員查): 查表與走訪之總筆數與節點數同階, 不隨節點數平方成長', () => {
        const N = 1500
        const list = [mk('root', 'OMIT')]
        for (let i = 0; i < N; i++) list.push(mk('c' + i, i < 750 ? 'root' : 'OMIT'))
        const tr = buildSubflowTree(list)
        const reads = { n: 0 }
        const counted = function*(it) {
            for (const e of it) {
                reads.n++
                yield e
            }
        }
        const spyMap = (m) => new Proxy(m, {
            get(o, k) {
                const v = o[k]
                if (typeof v !== 'function') return v
                return (...a) => {
                    if (k === 'forEach') reads.n += o.size
                    if (k === 'get' || k === 'has') reads.n++
                    const out = v.apply(o, a)
                    return k === 'keys' || k === 'values' || k === 'entries' || k === Symbol.iterator ? counted(out) : out
                }
            },
        })
        const watched = { ...tr }
        for (const k of Object.keys(tr)) if (tr[k] instanceof Map) watched[k] = spyMap(tr[k])
        let sum = 0
        for (const x of list) sum += descendantIds(watched, [x.id]).length
        expect(sum).toBe(750) //只有 root 有子孫
        expect(reads.n).toBeGreaterThan(N) //前提: 計數器確有作用
        expect(reads.n).toBeLessThan(N * 20) //逐次走訪全部節點者為 N² = 225 萬
    })
    test('無子者/不存在/空/未給 → 空陣列', () => {
        expect(descendantIds(t, ['o'])).toEqual([])
        expect(descendantIds(t, ['d'])).toEqual([])
        expect(descendantIds(t, ['nope'])).toEqual([])
        expect(descendantIds(t, [])).toEqual([])
        expect(descendantIds(t)).toEqual([])
        expect(descendantIds(null, ['R'])).toEqual([])
    })
    test('子孫數與 counts 一致(§14.3)', () => {
        expect(t.counts.size).toBeGreaterThan(0) //前提: 有可比對之項
        for (const [id, c] of t.counts) {
            expect(descendantIds(t, [id]).length).toBe(c)
        }
    })
    test('counts 以比對鍵為鍵: parent 寫 1 或 \'1\' 者皆計入 id 1 之節點, \'__proto__\' 照常計數(§16.1; 原載嚴格相等, 2026-12-10 改)', () => {
        const tk = buildSubflowTree([mk(1, null), mk('__proto__', null), mk('k1', 1), mk('k2', '1'), mk('k3', '1'), mk('k4', '__proto__'), mk('k5', 'k4')])
        expect(tk.counts.get(1)).toBe(3)
        expect(tk.counts.get('1')).toBe(3)
        expect([...tk.counts.keys()]).toContain(1) //表內之 id 為節點之原值(數值)
        expect(tk.counts.get('__proto__')).toBe(2)
        expect(tk.counts.get('k4')).toBe(1)
        expect(tk.counts.size).toBe(3)
    })
    test('成環時環上節點互不為對方子孫(皆為最上層), 環外鏈上節點為其子孫(§14.1)', () => {
        const tc = buildSubflowTree([mk('a', 'b'), mk('b', 'a'), mk('t', 'a')])
        expect(descendantIds(tc, ['a'])).toEqual(['t'])
        expect(descendantIds(tc, ['b'])).toEqual([])
    })
})
