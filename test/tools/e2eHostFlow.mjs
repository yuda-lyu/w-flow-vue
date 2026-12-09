/**
 * e2e 之宿主掛載輔助(E2E-054~059): demo 頁沒有提供 scoped slot 之用法(新增示範分頁會改動全頁標準圖),
 * 故於 demo 頁內另掛一個以 render 函式提供 slot 之 WFlowVue 實例——元件建構子與樣式皆取自 dev server 之同一份編譯產物,
 * demo 根元素隱藏。此為前置(非 act); 之後之操作一律走真實滑鼠鍵盤。
 *
 * cfg = {
 *   opt,                      // 傳給 WFlowVue 之 opt(放入宿主 data, 供執行期改值)
 *   content: null|'fill'|'toggle',   // node-content: 填滿之色塊 / 依 selected 切換 class 與文字
 *   outer: [區名...], outerSize: [寬, 高],
 *   popup: true|false,        // node-popup 帶可定位之 .h-popup
 *   css: '...',               // 宿主自身之 CSS(附加於 head 末端)
 *   events: [事件名...],       // 另記錄之事件(E2E-060~067): 各引數摘要為可序列化值(見下方 sum), 記為 [事件名, 摘要1, 摘要2, ...]
 *   confirmDeleting: true     // 宿主提供 opt.funConfirmDeleting: 記錄 ['confirm-deleting', 摘要] 後回 true(函式不能經 cfg 序列化, 故於頁內建立)
 * }
 */
export async function mountHostFlow(page, cfg) {
    await page.evaluate((cfg) => {
        const findFlow = () => {
            for (const el of document.querySelectorAll('*')) {
                const v = el.__vue__
                if (v && v.setViewport && v.fitView && !el.closest('#host-box')) return v
            }
            return null
        }
        const demo = window.__demoFlow || findFlow()
        window.__demoFlow = demo
        const Ctor = demo.constructor
        const Vue = demo.$root.constructor
        demo.$root.$el.style.display = 'none'
        if (window.__host) {
            window.__host.$destroy()
            window.__host = null
        }
        const old = document.getElementById('host-box')
        if (old) old.remove()
        if (cfg.css) {
            const st = document.createElement('style')
            st.textContent = cfg.css
            document.head.appendChild(st)
        }
        const box = document.createElement('div')
        box.id = 'host-box'
        box.style.cssText = 'position:absolute;left:0;top:0;'
        document.body.appendChild(box)
        const mountEl = document.createElement('div')
        box.appendChild(mountEl)
        const ev = []
        window.__hostEv = ev
        //事件引數之摘要(可序列化): DOM 事件記為 '[event]'; 帶 id 之物件(節點/連線)陣列記為 id 陣列;
        //物件之欄位若為節點(帶 id 與 position)記其 id, 另記 <鍵>IsOrig = 是否為宿主 opt.nodes 內之原物件(契約 §14.4)
        const isNode = (x) => !!x && typeof x === 'object' && !Array.isArray(x) && 'id' in x && 'position' in x
        const sum = (v) => {
            if (v instanceof Event) return '[event]'
            if (Array.isArray(v)) return v.map(x => (x && typeof x === 'object' && 'id' in x) ? x.id : sum(x))
            if (v && typeof v === 'object') {
                const o = {}
                for (const k of Object.keys(v)) {
                    const x = v[k]
                    if (x instanceof Event) continue
                    if (isNode(x)) {
                        o[k] = x.id
                        o[k + 'IsOrig'] = !!window.__host && window.__host.opt.nodes.includes(x)
                        continue
                    }
                    o[k] = sum(x)
                }
                return o
            }
            return v
        }
        if (cfg.confirmDeleting) {
            cfg.opt.funConfirmDeleting = async (p) => {
                ev.push(['confirm-deleting', sum(p)])
                return true
            }
        }
        const extraOn = {}
        for (const name of (cfg.events || [])) {
            extraOn[name] = (...args) => ev.push([name, ...args.map(sum)])
        }
        const full = { width: '100%', height: '100%', display: 'block', background: '#cde' }
        const size = cfg.outerSize || [14, 10]
        window.__host = new Vue({
            data: () => ({ opt: cfg.opt }),
            render(h) {
                const scoped = {}
                if (cfg.content === 'fill') {
                    scoped['node-content'] = (p) => h('div', { class: 'h-content', style: full }, p.node.id)
                }
                else if (cfg.content === 'toggle') {
                    //依 selected 切換 class 與文字(元素不換; 按下當下即更新選取, 整塊換元素者瀏覽器不發 click, 見 spec §13.2)
                    scoped['node-content'] = (p) => h('div', { class: ['h-content', p.selected ? 'is-selected' : ''], style: full }, p.selected ? 'S' : 'U')
                }
                for (const r of (cfg.outer || [])) {
                    scoped['node-' + r] = () => h('div', { class: 'h-outer h-outer-' + r, style: { width: size[0] + 'px', height: size[1] + 'px', background: '#f80' } })
                }
                if (cfg.popup) scoped['node-popup'] = (p) => h('div', { class: 'h-popup', style: { padding: '4px' } }, 'popup-' + p.node.id)
                return h('div', [h(Ctor, {
                    ref: 'flow',
                    props: { opt: this.opt },
                    scopedSlots: scoped,
                    on: {
                        'node-click': (p) => ev.push(['node-click', p.node.id]),
                        'update:nodes': () => ev.push(['update:nodes']),
                        'update:conns': () => ev.push(['update:conns']),
                        'viewport-change': (vp) => ev.push(['viewport-change', vp]),
                        'init': () => ev.push(['init']),
                        ...extraOn,
                    },
                })])
            },
        })
        window.__host.$mount(mountEl)
    }, cfg)
    await page.waitForFunction(() => window.__hostEv.some(e => e[0] === 'init'), null, { timeout: 10000 })
}

/** 宿主實例內執行一段程式(flow = WFlowVue 實例, host = 宿主; body 為字串, 回傳可序列化值) */
export function evalHost(page, body, arg = null) {
    return page.evaluate(({ body, arg }) => {
        const host = window.__host
        // eslint-disable-next-line no-new-func
        return new Function('host', 'flow', 'arg', body)(host, host.$refs.flow, arg)
    }, { body, arg })
}

export const hostEvents = (page) => page.evaluate(() => window.__hostEv.map(e => e.slice()))

/** 宿主 flow 內某節點根之 client 矩形(border box) */
export const hostRect = (page, selector) => page.evaluate((sel) => {
    const el = document.querySelector('#host-box ' + sel)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }
}, selector)

export const nodeSel = (id) => `.vue-flow__node[data-id="${id}"]`

/** 資訊 popup(node-popup slot 內容)目前是否可見 */
export const popupVisible = (page, id) => page.evaluate((text) => {
    return [...document.querySelectorAll('.h-popup')].some((el) => {
        if (el.textContent !== text) return false
        const r = el.getBoundingClientRect()
        return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
    })
}, 'popup-' + id)
