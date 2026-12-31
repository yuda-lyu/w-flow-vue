/**
 * E2E 圖台互動測試(Playwright)—— 單檔雙模式,對應 spec/流程_圖台互動.md 之 E2E-001 ~ E2E-081(待審圖之機制見 PENDING_REVIEW; 目前無待審圖)。
 *
 * 前置: 無需手動起 dev server(排程第 309 項起)——本檔自行起停前端 dev server(vue-cli-service serve),
 *   基準埠 8650(test/tools/e2ePorts.mjs); 基準埠被占用(別的套件正在跑, 或開發者手動起的 dev server)時整組換到空閒埠(8750…),
 *   絕不殺占用者, 實際埠印於 [e2e-port]／[e2e-setup] 行。要沿用開發者已起之 dev server: 起於 8650 並設 E2E_PORT_OFFSET=0。
 *
 * 比對模式(預設):   node test/e2e-flow.test.mjs
 * 產製標準圖:        node test/e2e-flow.test.mjs --baseline
 * 手術式重產:        node test/e2e-flow.test.mjs --baseline --names E2E-014,E2E-018
 * 產製到隔離目錄:    E2E_BASELINE_OUT_DIR=<目錄> node test/e2e-flow.test.mjs --baseline [--names …](不動 test/pics; 供等價驗證)
 *
 * 設計要點:
 * - 每個 case 各自 new 一次 browser(per-case fresh),彼此不帶狀態。
 * - 產製端與比對端共用同一個 case 函式與 captureStable, 兩邊不會漂移。
 * - 語意斷言為主(對應 spec 之可觀察陳述), pixel baseline 為補強層。
 * - setup 階段得直接設定 opt 資料(如塞入轉折點); act 階段一律走真實滑鼠/鍵盤。
 * - 初始視口: 元件預設 fitViewOnInit(首幀量測後 fit), E2E-038 專測此行為(rawInit, 不重設);
 *   其餘 case 之前置於 openPage 將視口重設為原點 {0,0,1}(setup, 非 act), 語意斷言與 baseline 皆以原點視口為基準。
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import launchE2eBrowser, { ensureE2eBrowser } from './tools/e2eLaunch.mjs'
import { cdn, ensureE2eCdn } from './tools/e2eCdn.mjs'
import { baseUrl, captureStable, assertBaselineMatch, startServers, cleanup } from './e2e-setup.mjs'
import { nodesBounds, computeFitView } from '../src/js/viewport.mjs'
import { mountHostFlow, evalHost, hostEvents, hostRect, nodeSel, popupVisible } from './tools/e2eHostFlow.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const baselineDir = path.join(__dirname, 'pics')
//--baseline 之寫檔目錄: 預設即標準圖目錄; E2E_BASELINE_OUT_DIR 導到隔離目錄(比對模式永遠讀 baselineDir)
const baselineWriteDir = process.env.E2E_BASELINE_OUT_DIR ? path.resolve(process.env.E2E_BASELINE_OUT_DIR) : baselineDir

const VW = 1280
const VH = 900
const PAD = 60

const isBaseline = process.argv.includes('--baseline')
const onlyNames = (() => {
    const i = process.argv.indexOf('--names')
    if (i < 0) return null
    return String(process.argv[i + 1] || '').split(',').map(s => s.trim()).filter(Boolean)
})()

let passed = 0
let failed = 0
let errors = []

function record(ok, name, msg) {
    if (ok) {
        passed++
        console.log(`    ✓ ${name}`)
    }
    else {
        failed++
        errors.push(`${name}: ${msg}`)
        console.log(`    ✗ ${name} — ${msg}`)
    }
}

/** 語意斷言(主驗證) */
function expectOk(name, ok, msg) {
    record(!!ok, name, msg)
}

/**
 * 待審圖(spec/流程_圖台互動.md〈標準圖對照〉中標為待審之案): 業主審圖認可前不入 test/pics、不比對。
 * --baseline 時只准寫入 E2E_BASELINE_OUT_DIR(未設即拋錯, 免誤寫標準圖目錄); 比對模式照常截圖(同一管線)但不比對, 只印待審。
 * 認可後把圖移入 test/pics 並自本正規式移除該案, 即轉為一般標準圖。新增待審案時把 null 換成其檔名之正規式。
 * (E2E-060~067 之子流程圖於 2026-12-09、E2E-068~073 之群組圖經業主審圖認可、2026-12-10 入 test/pics, 照常比對;
 *  E2E-074~077 之繞線與圖層圖〔4 張, 076 與 075 共用〕於 2026-12-10 經主控審圖認可入 test/pics, 照常比對。)
 * 2026-12-10 fv1052(Gitea #325、#326): E2E-078、E2E-079 之新圖與 E2E-074 展開後、E2E-075(076 共用)之更新圖(上移之 cXYb
 *  經過框頭〔y 140, 框頭下緣 143.5〕之段不再繪製, §17.6)經主控審圖認可, 以現行 src 重產〔pixelmatch 0〕後入 test/pics, 照常比對。
 * 2026-12-22 fv1462(Gitea #388): E2E-080(展開之框含群組, 2 張)、E2E-081(含巢狀群組, 1 張)為新案, E2E-072(展開之框含群組
 *  GA)因框加大而版面改變(舊圖之 GA 頁籤蓋住框頭); 三者之新圖同日經主控審圖認可入 test/pics, 照常比對。
 */
const PENDING_REVIEW = null

/** pixel baseline(補強層): --baseline 寫檔, 否則比對 */
async function shot(page, name, opts = {}) {
    const buf = await captureStable(page, opts)
    const bp = path.join(baselineDir, name + '.png')
    if (PENDING_REVIEW && PENDING_REVIEW.test(name)) {
        if (!isBaseline) {
            console.log(`    ~ 待審(未比對) ${name}`)
            return
        }
        if (!process.env.E2E_BASELINE_OUT_DIR || path.resolve(baselineWriteDir) === path.resolve(baselineDir)) {
            throw new Error(`待審圖 ${name} 只能寫入 E2E_BASELINE_OUT_DIR(業主認可前不入 test/pics)`)
        }
    }
    if (isBaseline) {
        fs.writeFileSync(path.join(baselineWriteDir, name + '.png'), buf)
        console.log(`    + ${name}`)
        return
    }
    try {
        assertBaselineMatch(buf, bp, name)
        record(true, `pixel:${name}`)
    }
    catch (err) {
        record(false, `pixel:${name}`, err.message)
    }
}

// ─────────────────────────── page helpers ───────────────────────────

/** 於頁面內以 WFlowVue 實例執行一段程式碼(body 為字串, 回傳可序列化值) */
function evalVm(page, body, arg = null) {
    return page.evaluate(({ body, arg }) => {
        let vm = null
        for (const el of document.querySelectorAll('*')) {
            if (el.__vue__ && el.__vue__.setViewport) {
                vm = el.__vue__
                break
            }
        }
        // eslint-disable-next-line no-new-func
        return new Function('vm', 'arg', body)(vm, arg)
    }, { body, arg })
}

async function openPage(browser, opts = {}) {
    //opts.touch: 觸控裝置情境(hasTouch)——手勢以 CDP Input.dispatchTouchEvent 送入真實輸入管線;
    //同時使 @media (pointer: coarse) 生效, 故命中區放大之 CSS 亦在此情境被覆蓋
    const page = await browser.newPage({ viewport: { width: VW, height: VH }, hasTouch: !!opts.touch })
    if (opts.rawInit) {
        //初始化觀察器(E2E-038): 於任何頁面腳本前掛 rAF 記錄, 逐幀記錄 pending class / viewport transform / 可見性
        await page.addInitScript(() => {
            window.__initFrames = []
            const tick = () => {
                const root = document.querySelector('[data-flow-id]')
                const vp = document.querySelector('.vue-flow__viewport')
                if (root && vp) {
                    window.__initFrames.push({
                        pending: root.classList.contains('vue-flow--pending'),
                        transform: vp.style.transform,
                        visibility: getComputedStyle(vp).visibility,
                    })
                }
                if (window.__initFrames.length < 300) requestAnimationFrame(tick)
            }
            requestAnimationFrame(tick)
        })
    }
    await page.goto(baseUrl)
    await page.waitForSelector('.vue-flow__edge', { timeout: 20000 })
    await page.waitForTimeout(800)
    if (!opts.rawInit) {
        //前置(非 act): 既有 case 以原點視口為基準(元件預設初始化 fit 由 E2E-038 專測)
        await evalVm(page, 'vm.setViewport({ x: 0, y: 0, zoom: 1 }); return true')
        await page.waitForTimeout(100)
    }
    //掛事件記錄器(assert 用, 非 act)
    await evalVm(page, `
        window.__ev = []
        for (const e of ['update:nodes','update:conns','node-resize-end','conn-settings-update']) {
            vm.$on(e, () => window.__ev.push(e))
        }
        return true
    `)
    return page
}

const emitted = (page) => page.evaluate(() => window.__ev.slice())
const getViewport = (page) => evalVm(page, 'return { ...vm.viewport }')
const getLocked = (page) => evalVm(page, 'return vm.locked')
const getSelectedNodes = (page) => evalVm(page, 'return vm.selectedNodes.slice()')
const getNode = (page, id) => evalVm(page, 'return JSON.parse(JSON.stringify(vm.nodes.find(n => n.id === arg)))', id)
const getConnsLen = (page) => evalVm(page, 'return vm.conns.length')

const getAffordances = (page) => page.evaluate(() => ({
    nodeGear: !!document.querySelector('.vue-flow__node-settings'),
    resizeHandles: document.querySelectorAll('.vue-flow__resize').length,
    connHandles: document.querySelectorAll('.vue-flow__handle').length,
    edgeGear: !!document.querySelector('.vue-flow__edge-settings'),
}))

const getForms = (page) => page.evaluate(() => {
    const fs2 = [...document.querySelectorAll('.vue-flow__settings-form')]
    return { count: fs2.length, hasNodeForm: fs2.some(f => /Shape/.test(f.textContent || '')) }
})

/** EdgeWrapper 之資訊 popup 狀態(語意斷言用) */
const getConnPopupState = (page, connId) => evalVm(page, `
    const ws = (vm.$refs.edgeRenderer && vm.$refs.edgeRenderer.$refs.wrappers) || []
    const w = ws.find(c => c.conn && c.conn.id === arg)
    if (!w) return null
    return { hasInfoPopup: w.hasInfoPopup, infoPopupShow: w.infoPopupShow }
`, connId)

/** 連線之路徑 d(用以驗證拖曳中與放開後一致) */
const getConnPathD = (page, connId) => page.evaluate((id) => {
    const p = document.querySelector(`[data-id="${id}"] path`)
    return p ? p.getAttribute('d') : null
}, connId)

const getCanvasClip = (page) => page.evaluate(() => {
    const el = document.querySelector('.vue-flow__viewport')
    const c = el.closest('[style*="height"]')
    const r = c.getBoundingClientRect()
    return { x: Math.floor(r.x), y: Math.floor(r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) }
})

const getContainerRect = (page) => page.evaluate(() => {
    const el = document.querySelector('.vue-flow')
    const r = el.getBoundingClientRect()
    return { left: r.left, top: r.top, width: r.width, height: r.height }
})
function clipAround(box, pad) {
    const x = Math.max(0, Math.floor(box.x - pad))
    const y = Math.max(0, Math.floor(box.y - pad))
    const w = Math.min(Math.ceil(box.width + pad * 2), VW - x)
    const h = Math.min(Math.ceil(box.height + pad * 2), VH - y)
    if (w < 1 || h < 1) return null
    return { x, y, width: w, height: h }
}

/** 以 vm.setViewport 取景(僅供外觀 case 的框取, 非受測互動) */
const centerOnNode = (page, id) => evalVm(page, `
    const n = vm.nodes.find(x => x.id === arg)
    if (!n) return false
    const w = n.width || 100
    const h = n.height || 40
    vm.setViewport({ x: vm.widthInp / 2 - (n.position.x + w / 2), y: vm.heightInp / 2 - (n.position.y + h / 2), zoom: 1 })
    return true
`, id)

/**
 * 以 vm.setViewport 平移視口, 使某連線之 label 落在圖台水平中央、垂直 fy 處(0 頂 ~ 1 底; 預設正中)。
 * 僅供外觀 case 的框取(非受測互動; zoom 不變) —— 讓開在 label 上/下方之 popup 整個落在圖台內, 截圖不帶到圖台外之 demo 頁面
 */
async function centerOnConnLabel(page, connId, fy = 0.5) {
    const d = await page.evaluate(({ id, fy }) => {
        const lb = document.querySelector(`.vue-flow__edge[data-id="${id}"] .vue-flow__edge-label`)
        const c = document.querySelector('.vue-flow')
        if (!lb || !c) return null
        const a = lb.getBoundingClientRect()
        const b = c.getBoundingClientRect()
        return { dx: (b.left + b.width / 2) - (a.left + a.width / 2), dy: (b.top + b.height * fy) - (a.top + a.height / 2) }
    }, { id: connId, fy })
    if (!d) throw new Error(`centerOnConnLabel: 找不到連線 ${connId} 之 label`)
    await evalVm(page, 'const v = vm.viewport; vm.setViewport({ x: v.x + arg.dx, y: v.y + arg.dy, zoom: v.zoom }); return true', d)
}

const MENU = { setting: 0, zoomIn: 1, zoomOut: 2, fitView: 3, interactive: 4 }

const menuButtons = (page) => page.$$('.vue-flow__panel [role="button"]')

async function clickMenu(page, which) {
    const btns = await menuButtons(page)
    const idx = MENU[which]
    if (btns.length <= idx) throw new Error(`選單按鈕不足: 需要 index ${idx}, 實有 ${btns.length}`)
    //真實使用者先把滑鼠移到目標鈕再點: 上一顆鈕之 tooltip 開在其正下方、恰蓋住下一顆鈕(pointer-events:auto),
    //滑鼠移開即收起。ElementHandle.click 於命中檢查前不移動滑鼠, 該 tooltip 便一直判為遮擋而重試至逾時
    //(2026-10-06 實測: w-component-vue 升至 2.5.26 後 E2E-022 於此 3/3 失敗, 2.5.21 時之全跑為通過; 上游 2.5.26 改了
    // WButtonCircle 之命中層(圖示層 pointer-events:none), 推測與此有關, 未逐版驗證)
    const b = await btns[idx].boundingBox()
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 })
    await page.waitForTimeout(150)
    await btns[idx].click()
    await page.waitForTimeout(500)
}

/** 點鎖頭鈕並確認真的上鎖(抓不到或未上鎖一律拋錯, 不靜默跳過) */
async function lockCanvas(page) {
    await clickMenu(page, 'interactive')
    const locked = await getLocked(page)
    if (locked !== true) throw new Error(`點鎖頭鈕後 locked 仍為 ${locked}`)
}

const nodeEl = (page, id) => page.$(`.vue-flow__node[data-id="${id}"]`)
const nodeBox = async (page, id) => (await nodeEl(page, id)).boundingBox()

async function hoverNode(page, id) {
    const b = await nodeBox(page, id)
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await page.waitForTimeout(500)
    return b
}

async function hoverEdge(page) {
    const e = (await page.$$('.vue-flow__edge-interaction'))[0]
    const b = await e.boundingBox()
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await page.waitForTimeout(500)
    return b
}

/** 預設 nodesSettingsTrigger/connsSettingsTrigger 為 dblclick: 雙擊本體直接開設定 popup(不顯示齒輪) */
async function openNodeSettings(page, id) {
    const b = await hoverNode(page, id)
    await page.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 2)
    await page.waitForTimeout(400)
    return b
}
async function openEdgeSettings(page, connId) {
    const label = page.locator(`.vue-flow__edge[data-id="${connId}"] .vue-flow__edge-label`).first()
    await label.hover()
    await page.waitForTimeout(300)
    await label.dblclick()
    await page.waitForTimeout(400)
}
/**
 * 設定表單之屬性群標題列(契約 §11): 群預設收合, 欄位在收合群內不可見, 故操作欄位前須先展開該群
 * ——這正是真實使用者之操作路徑(不是繞道), 展開一律以真實點擊標題列完成。
 */
const settingsGroupHead = (page, title) =>
    page.locator(`.vue-flow__settings-group-head:has(.vue-flow__settings-group-title:text-is("${title}"))`).first()

/**
 * 以真實滑鼠改下拉之值: 點控制項開下拉 → 點選項。
 *
 * 下拉已改用 SettingsSelect(w-component-vue 之 WTextSelect), 其清單是 **DOM 元素**而非 OS 層視窗,
 * 故選項可被真實點擊 —— 原生 <select> 時期這條路徑 CDP 點不開(headless 與 headed 皆實測不到),
 * 只能退而用鍵盤;換掉之後才得以覆蓋使用者真正走的路徑。
 */
async function selectByClick(page, labelText, optionText) {
    const ctrl = page.locator(`.vue-flow__settings-form label:has-text("${labelText}") .vue-flow__settings-select`).first()
    await ctrl.waitFor({ state: 'visible', timeout: 5000 })
    const box = await ctrl.boundingBox()
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await page.waitForTimeout(500)
    //下拉清單 Teleport 至 body; 取文字完全相符且為葉節點者
    const opt = page.locator('body *').filter({ hasText: new RegExp(`^${optionText}$`) }).last()
    await opt.waitFor({ state: 'visible', timeout: 5000 })
    const ob = await opt.boundingBox()
    await page.mouse.click(ob.x + ob.width / 2, ob.y + ob.height / 2)
    await page.waitForTimeout(400)
}

/**
 * 色票面板(WColorSelect)之定位。
 *
 * 該元件之面板 Teleport 至 body, 且**無 class、無 aria-label**(第三方元件, 不便侵入加 data-*),
 * 故以「面板內的文字」語意定位: 唯一同時含 RGBA 與確認鈕文字(預設 Confirm; 宿主可經 labels.colorConfirm 改)的 body 直屬節點。
 * 面板內 R/G/B/A 為前四個可見 text input(其後尚有寬度 0 的 HSVA 隱藏欄), 此處為結構定位 —— 已於
 * tmp 探查確認順序, 並由「填值後 conn 未變、按 Confirm 後才變」之斷言反向保護: 若面板結構改版,
 * 這些斷言會直接紅燈而非靜默失效。
 */
const colorPanel = (page, confirmText = 'Confirm') => page.locator('body > div').filter({ hasText: 'RGBA' }).filter({ hasText: confirmText }).last()

/** 點某欄位之色塊開啟色票面板(色塊位於該 label 之右端) */
async function openColorPanel(page, labelText, confirmText = 'Confirm') {
    const lbl = page.locator(`.vue-flow__settings-form label:has-text("${labelText}")`).first()
    await lbl.waitFor({ state: 'visible', timeout: 5000 })
    const box = await lbl.boundingBox()
    await page.mouse.click(box.x + box.width - 10, box.y + box.height / 2)
    await page.waitForTimeout(700)
    if (await colorPanel(page, confirmText).count() !== 1) throw new Error(`openColorPanel: 「${labelText}」之色票面板未開啟`)
}

/** 於已開啟之面板填入 R/G/B(Vue v-model → 以 insertText 一次注入, 避免逐字 re-render 漏字) */
async function fillPanelRgb(page, [r, g, b]) {
    const panel = colorPanel(page)
    const vals = [String(r), String(g), String(b)]
    for (let i = 0; i < 3; i++) {
        const inp = panel.locator('input[type="text"]').nth(i)
        await inp.click()
        await page.waitForTimeout(120)
        const cur = await inp.inputValue()
        await page.keyboard.press('End')
        for (let k = 0; k < cur.length + 2; k++) await page.keyboard.press('Backspace')
        await page.keyboard.insertText(vals[i])
        await page.waitForTimeout(150)
    }
}

/** 按面板之確認鈕(WColorSelect 僅於此時才 emit input, 開面板與填值皆不寫回) */
async function confirmColorPanel(page) {
    await colorPanel(page).getByText('Confirm', { exact: true }).last().click()
    await page.waitForTimeout(600)
}

/** 完整的真實改色路徑: 點色塊 → 填 R/G/B → 按確認 */
async function pickColor(page, labelText, rgb) {
    await openColorPanel(page, labelText)
    await fillPanelRgb(page, rgb)
    await confirmColorPanel(page)
}

/** 展開指定屬性群(已展開則不重複點) */
async function openSettingsGroup(page, title) {
    const head = settingsGroupHead(page, title)
    await head.waitFor({ state: 'visible', timeout: 5000 })
    if ((await head.getAttribute('aria-expanded')) === 'false') {
        await head.click()
        await page.waitForTimeout(300)
    }
}

/** 讀目前設定表單之群狀態: 標題順序、展開者、以及各群首個欄位是否可見 */
function settingsGroupState(page) {
    return page.evaluate(() => {
        const form = document.querySelector('.vue-flow__settings-form')
        if (!form) return null
        //收合以 visibility:hidden + height:0 實作(非 display:none, 見契約 §11), 故 offsetParent 仍非 null;
        //「使用者看得到嗎」須以 computed visibility 與實際佔位高度判定
        const seen = (el) => !!el && getComputedStyle(el).visibility !== 'hidden' && el.getBoundingClientRect().height > 0
        const gs = [...form.querySelectorAll('.vue-flow__settings-group')].map((g) => {
            const head = g.querySelector('.vue-flow__settings-group-head')
            const panel = g.querySelector('.vue-flow__settings-group-panel')
            const firstField = panel.querySelector('label')
            const caret = g.querySelector('.vue-flow__settings-group-caret')
            const heading = head.closest('[role="heading"]')
            return {
                title: g.querySelector('.vue-flow__settings-group-title').textContent.trim(),
                expanded: head.getAttribute('aria-expanded') === 'true',
                caretOpen: caret.classList.contains('vue-flow__settings-group-caret--open'),
                //真正的朝向: 取 computed transform(class 只是實作細節, 旋轉沒生效時 class 仍在)
                caretTransform: getComputedStyle(caret).transform,
                caretColor: getComputedStyle(caret).color,
                panelClosed: panel.classList.contains('vue-flow__settings-group-panel--closed'),
                fieldVisible: seen(firstField),
                //APG accordion 結構: 標題按鈕須包在 role="heading" 且帶 aria-level
                headingLevel: heading ? heading.getAttribute('aria-level') : null,
            }
        })
        const del = form.querySelector('.vue-flow__delete-area')
        const fcs = getComputedStyle(form)
        const head0 = form.querySelector('.vue-flow__settings-group-head')
        const label0 = form.querySelector('.vue-flow__settings-group-panel:not(.vue-flow__settings-group-panel--closed) label')
        //popup 外框(form 往上第一個有背景色者): 用來驗群標題列是否 full-bleed 貼齊 popup 左右邊緣
        let pop = form.parentElement
        while (pop && pop !== document.body && getComputedStyle(pop).backgroundColor === 'rgba(0, 0, 0, 0)') pop = pop.parentElement
        const P = pop ? pop.getBoundingClientRect() : null
        const H = head0 ? head0.getBoundingClientRect() : null
        const titleEl = form.querySelector('.vue-flow__settings-group-title')
        return {
            groups: gs,
            formWidth: form.getBoundingClientRect().width,
            formHeight: form.getBoundingClientRect().height,
            maxHeight: fcs.maxHeight,
            overflowY: fcs.overflowY,
            scrollable: form.scrollHeight > form.clientHeight + 1,
            //群標題列須明顯高於欄位列, 且有底色 —— 只靠字重/字級分不出分區
            headHeight: H ? H.height : null,
            headBg: head0 ? getComputedStyle(head0).backgroundColor : null,
            labelHeight: label0 ? label0.getBoundingClientRect().height : null,
            //full-bleed: 每一個標題底色都須貼齊 popup 左右邊緣(只量第一個會漏掉其餘群)
            headInsets: P
                ? [...form.querySelectorAll('.vue-flow__settings-group-head')].map((h) => {
                    const r = h.getBoundingClientRect()
                    return [+(r.left - P.left).toFixed(1), +(P.right - r.right).toFixed(1)]
                })
                : [],
            headRadius: head0 ? getComputedStyle(head0).borderTopLeftRadius : null,
            headMinHeight: head0 ? getComputedStyle(head0).minHeight : null,
            //標題文字與欄位標籤須落在同一條垂直線
            titleLeft: titleEl ? +titleEl.getBoundingClientRect().left.toFixed(1) : null,
            labelLeft: label0 ? +label0.getBoundingClientRect().left.toFixed(1) : null,
            //字級單一來源: label 與控制項須繼承表單 root, 不得各自硬寫
            rootFontSize: fcs.fontSize,
            labelFontSize: label0 ? getComputedStyle(label0).fontSize : null,
            controlFontSize: (() => {
                const c = form.querySelector('.vue-flow__settings-group-panel:not(.vue-flow__settings-group-panel--closed) input, .vue-flow__settings-group-panel:not(.vue-flow__settings-group-panel--closed) select')
                return c ? getComputedStyle(c).fontSize : null
            })(),
            //捲動容器不得產生水平捲動; 內容區寬與右對齊控制項之右緣亦不得因捲動條而位移
            overflowX: fcs.overflowX,
            hScroll: form.scrollWidth > form.clientWidth,
            clientWidth: form.clientWidth,
            controlRightInset: (() => {
                const cs = form.querySelectorAll('.vue-flow__settings-group-panel:not(.vue-flow__settings-group-panel--closed) .vue-flow__settings-text, .vue-flow__settings-group-panel:not(.vue-flow__settings-group-panel--closed) .vue-flow__settings-select, .vue-flow__settings-group-panel:not(.vue-flow__settings-group-panel--closed) input[type="number"]')
                if (!cs.length || !P) return null
                return +(P.right - cs[cs.length - 1].getBoundingClientRect().right).toFixed(1)
            })(),
            deleteInGroup: !!(del && del.closest('.vue-flow__settings-group')),
            deleteIsLast: !!del && form.lastElementChild === del,
            //同一表單內的分隔語彙須一致: 刪除區之分隔線亦須 full-bleed(與群標題底色同一條邊界)
            deleteInset: (P && del)
                ? (() => {
                    const r = del.getBoundingClientRect()
                    return [+(r.left - P.left).toFixed(1), +(P.right - r.right).toFixed(1)]
                })()
                : null,
            //刪除鈕右緣須與輸入控制項右緣落在同一條線(full-bleed 後以同值 padding 推回基準線之目的)
            deleteBtnRightInset: (() => {
                const btn = form.querySelector('.vue-flow__delete-btn')
                return (P && btn) ? +(P.right - btn.getBoundingClientRect().right).toFixed(1) : null
            })(),
            //縱向邊界間距: 群↔群、末群↔刪除線 一律 0(間距只屬於展開內容自身之下緣, 收合即歸零)。
            //任一邊界不為 0 即表示「群之間貼齊、某處卻浮開一段」的兩套規則。
            boundaryGaps: (() => {
                const gs2 = [...form.querySelectorAll('.vue-flow__settings-group')]
                const out = []
                for (let i = 0; i < gs2.length; i++) {
                    const next = gs2[i + 1] || del
                    if (!next) break
                    out.push(+(next.getBoundingClientRect().top - gs2[i].getBoundingClientRect().bottom).toFixed(1))
                }
                return out
            })(),
        }
    })
}

/**
 * 讀目前設定表單之文字站點(契約 §12): 群標題、欄位標籤(依 data-field-key; label 之第一個文字節點, 轉折點為其標題列 span)、
 * 刪除鈕、轉折點 ＋/× 之 title 與 aria-label、座標框 title、空狀態、下拉目前顯示之文字。
 * 以 data-field-key 定位而非以文字定位 —— 本 helper 正是要驗「文字被換掉了」, 不能拿文字當錨點。
 */
const settingsFormTexts = (page) => page.evaluate(() => {
    const form = document.querySelector('.vue-flow__settings-form')
    if (!form) return null
    const fields = {}
    for (const el of form.querySelectorAll('[data-field-key]')) {
        const head = el.querySelector('.vue-flow__waypoints-head > span')
        fields[el.getAttribute('data-field-key')] = el.tagName === 'LABEL' ? el.childNodes[0].textContent.trim() : (head ? head.textContent.trim() : null)
    }
    const attr = (sel, a) => {
        const e = form.querySelector(sel)
        return e ? e.getAttribute(a) : null
    }
    const text = (sel) => {
        const e = form.querySelector(sel)
        return e ? e.textContent.trim() : null
    }
    return {
        groups: [...form.querySelectorAll('.vue-flow__settings-group-title')].map(e => e.textContent.trim()),
        fields,
        del: text('.vue-flow__delete-btn'),
        addTitle: attr('.vue-flow__waypoints-add', 'title'),
        addAria: attr('.vue-flow__waypoints-add', 'aria-label'),
        removeTitle: attr('.vue-flow__waypoints-del', 'title'),
        removeAria: attr('.vue-flow__waypoints-del', 'aria-label'),
        xyTitles: [...form.querySelectorAll('.vue-flow__waypoints-row input')].map(i => i.getAttribute('title')),
        empty: text('.vue-flow__waypoints-empty'),
        selectShown: Object.fromEntries([...form.querySelectorAll('[data-field-key] .vue-flow__settings-select')]
            .map(s => [s.closest('[data-field-key]').getAttribute('data-field-key'), s.textContent.trim()])),
    }
})

/** 設定 popup 之截圖範圍: 表單外框(含 popup 邊緣)外擴少許 —— 不拍全頁, 免得綁上 demo 右側隨 opt 變動之 JSON 樹 */
const settingsPopupClip = async (page) => {
    const box = await page.evaluate(() => {
        const f = document.querySelector('.vue-flow__settings-form')
        const r = f.getBoundingClientRect()
        return { x: r.x, y: r.y, width: r.width, height: r.height }
    })
    return clipAround(box, 12)
}

/** 以宿主 opt 切換齒輪顯示方式(setup 階段允許程式化設定 opt; hover 專屬之 case 用) */
async function setSettingsTrigger(page, mode) {
    await evalVm(page, `vm.$set(vm.opt, 'nodesSettingsTrigger', arg); vm.$set(vm.opt, 'connsSettingsTrigger', arg)`, mode)
    await page.waitForTimeout(200)
}

/** 找一塊沒有節點/連線/選單的空白畫布座標 */
async function blankPoint(page) {
    const rect = await getContainerRect(page)
    const pt = { x: Math.round(rect.left + rect.width - 30), y: Math.round(rect.top + 30) }
    const tag = await page.evaluate((p) => {
        const el = document.elementFromPoint(p.x, p.y)
        return el ? el.className.toString() : ''
    }, pt)
    if (/node|edge|panel/.test(tag)) throw new Error(`空白點取樣落在 ${tag}`)
    return pt
}

// ─────────────────────────── 觸控手勢(act) ───────────────────────────
// Playwright 無觸控拖曳 API(touchscreen 只有 tap), 故以 CDP Input.dispatchTouchEvent 送出 ——
// 它走瀏覽器真實輸入管線(與實機手指同一條路: 產生 touch/pointer 事件、受 touch-action 與手勢辨識影響),
// 不是 JS 合成事件(dispatchEvent), 故仍屬 user-facing input。
const touchPoint = (x, y, id = 1) => ({ x: Math.round(x), y: Math.round(y), id, radiusX: 1, radiusY: 1, force: 1 })

/** 單指拖曳: 自 from 位移 (dx, dy), 分 steps 段 */
async function touchDrag(cdp, page, from, dx, dy, steps = 14) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touchPoint(from.x, from.y)] })
    for (let i = 1; i <= steps; i++) {
        await page.waitForTimeout(16)
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [touchPoint(from.x + dx * i / steps, from.y + dy * i / steps)] })
    }
    await page.waitForTimeout(16)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(300)
}

/** 雙指捏合: 以 center 為中心, 兩指相距 2*r0 張開(或收合)至 2*r1 */
async function touchPinch(cdp, page, center, r0, r1, steps = 12) {
    const pair = (a, b = a) => [touchPoint(center.x - a, center.y, 1), touchPoint(center.x + b, center.y, 2)]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pair(r0)[0]] })
    await page.waitForTimeout(20)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pair(r0) })
    //逐指送出, 頁面收到一指之移動後才送下一指: 一次送兩指時, 頁面收到之先後平常為第二指在前, 機器忙時偶有一步對調,
    //逐指送出使每次執行之事件序列相同(每步各指皆須移動 1px 以上, 否則不發 pointermove); 捏合自開始時之兩指算起, 終值不受先後影響
    await page.evaluate(() => {
        window.__pinchMoves = 0
        if (window.__pinchMovesOn) return
        window.__pinchMovesOn = true
        window.addEventListener('pointermove', () => {
            window.__pinchMoves += 1
        }, { capture: true, passive: true })
    })
    const radius = (i) => r0 + (r1 - r0) * i / steps
    const moveTo = async (points, nth) => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points })
        await page.waitForFunction((n) => window.__pinchMoves >= n, nth, { timeout: 5000 })
    }
    for (let i = 1; i <= steps; i++) {
        await page.waitForTimeout(16)
        await moveTo(pair(radius(i - 1), radius(i)), i * 2 - 1)
        await moveTo(pair(radius(i)), i * 2)
    }
    await page.waitForTimeout(16)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(300)
}

/** 手勢期間之滑鼠事件計數器(驗證「拖曳期間瀏覽器不補送相容滑鼠事件」) */
const startMouseEventCounter = (page) => page.evaluate(() => {
    window.__mouseEv = { mousedown: 0, mousemove: 0, mouseup: 0 }
    for (const t of ['mousedown', 'mousemove', 'mouseup']) {
        window.addEventListener(t, () => {
            window.__mouseEv[t] += 1
        }, { capture: true, passive: true })
    }
})
const readMouseEventCounter = (page) => page.evaluate(() => ({ ...window.__mouseEv }))

const handleBox = async (page, nodeId, position) => {
    const el = await page.$(`.vue-flow__node[data-id="${nodeId}"] .vue-flow__handle--${position}`)
    const b = await el.boundingBox()
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}
const centerOf = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 })

/** 找一個「其下無節點/邊/工具列」之畫布點(且右下留有拖曳空間), 回傳 client 與對應之 flow 座標 */
async function freeCanvasSpot(page) {
    const spot = await page.evaluate(() => {
        const root = document.querySelector('.vue-flow')
        const r = root.getBoundingClientRect()
        const sel = '.vue-flow__panel, .vue-flow__node, .vue-flow__edge, .vue-flow__handle, .vue-flow__resize, .vue-flow__edge-waypoint'
        for (let y = r.top + 40; y < r.bottom - 90; y += 15) {
            for (let x = r.left + 40; x < r.right - 110; x += 15) {
                const el = document.elementFromPoint(x, y)
                if (!el || !root.contains(el) || el.closest(sel)) continue
                return { x, y }
            }
        }
        return null
    })
    if (!spot) throw new Error('找不到可放置轉折點之空白畫布點')
    const vp = await getViewport(page)
    const rect = await getContainerRect(page)
    return { client: spot, flow: [Math.round((spot.x - rect.left - vp.x) / vp.zoom), Math.round((spot.y - rect.top - vp.y) / vp.zoom)] }
}

/** setup: 直接設定 opt 資料(非 act) */
const setConnField = (page, connId, key, value) => evalVm(page, `
    const c = vm.conns.find(x => x.id === arg.id)
    vm.$set(c, arg.key, arg.value)
    return true
`, { id: connId, key, value })

// ─────────────────────────── 子流程(E2E-060~067) ───────────────────────────

/**
 * 子流程之宿主資料(setup, 非 act): 最上層 A(子節點 A1、A2 與 A1→A2)、B、C 與 A→B、B→C; 尺寸皆明給, 使框之版面可預期(契約 §14.3):
 * A 展開之框 = 左上 (80,100)、寬 max(120, 300 + 2×28, 300) = 356、高 max(50, 62 + 40 + 26) = 128。
 * extra.cPos: 把 C(改為 70×30)放到指定座標(E2E-064 置於框身之空白處); 其餘鍵併入 opt。
 */
function subflowOpt(extra = {}) {
    const { cPos, ...rest } = extra
    return {
        width: 900,
        height: 560,
        fitViewOnInit: false,
        nodes: [
            { id: 'A', name: 'A', position: { x: 80, y: 100 }, width: 120, height: 50 },
            { id: 'A1', name: 'A1', parent: 'A', position: { x: 0, y: 0 }, width: 100, height: 40 },
            { id: 'A2', name: 'A2', parent: 'A', position: { x: 200, y: 0 }, width: 100, height: 40 },
            { id: 'B', name: 'B', position: { x: 600, y: 100 }, width: 120, height: 50 },
            { id: 'C', name: 'C', position: cPos || { x: 600, y: 360 }, width: cPos ? 70 : 120, height: cPos ? 30 : 50 },
        ],
        conns: [
            { id: 'cAB', from: 'A', to: 'B' },
            { id: 'cBC', from: 'B', to: 'C' },
            { id: 'c12', from: 'A1', to: 'A2' },
        ],
        ...rest,
    }
}
const SUBFLOW_EVENTS = ['subflow-expand-change', 'node-drag-stop', 'connect-end', 'pane-click', 'selection-change']
const mountSubflowHost = (page, extra = {}, cfg = {}) => mountHostFlow(page, { opt: subflowOpt(extra), events: SUBFLOW_EVENTS, ...cfg })
const hostEventsOf = async (page, name) => (await hostEvents(page)).filter(e => e[0] === name)
/** A 之展開鈕(收合時)/ 收合鈕(展開時, 框頭之同角): 同一元素 */
const expandBtnRect = (page) => hostRect(page, `${nodeSel('A')} .vue-flow__node-expand`)
/** 等展開狀態到位(展開: A 之框頭出現; 收合: 框頭消失) */
const waitSubflow = (page, expanded) => page.waitForFunction((on) => !!document.querySelector('#host-box .vue-flow__node[data-id="A"] .vue-flow__subflow-head') === on, expanded, { timeout: 5000 })
/** act: 真實點擊 A 之展開鈕並等框出現 */
async function clickExpandA(page) {
    const ex = await expandBtnRect(page)
    if (!ex) throw new Error('找不到 A 之展開鈕')
    await page.mouse.click(ex.cx, ex.cy)
    await waitSubflow(page, true)
    await page.waitForTimeout(300)
}
/** 宿主 flow 之畫布範圍(截圖之 clip) */
async function hostClip(page) {
    const r = await hostRect(page, '.vue-flow')
    return { x: Math.floor(r.left), y: Math.floor(r.top), width: Math.ceil(r.width), height: Math.ceil(r.height) }
}
/** 連線之 d 與路徑起點(from 端)之 client 座標 */
const hostConnPath = (page, id) => page.evaluate((id) => {
    const p = document.querySelector(`#host-box .vue-flow__edge[data-id="${id}"] path`)
    if (!p) return null
    const pt = p.getPointAtLength(0)
    const m = p.getScreenCTM()
    return { d: p.getAttribute('d'), start: { x: m.a * pt.x + m.c * pt.y + m.e, y: m.b * pt.x + m.d * pt.y + m.f } }
}, id)
/** 某 client 點之命中: 所在節點 id、是否為框身 */
const hitAt = (page, pt) => page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y)
    const n = el && el.closest('.vue-flow__node')
    return { nodeId: n ? n.getAttribute('data-id') : null, isBody: !!(el && el.closest('.vue-flow__subflow-body')) }
}, pt)
/** 節點於畫面上可見(存在且有面積) */
const visibleNodeIds = (page, ids) => page.evaluate((ids) => ids.filter((id) => {
    const el = document.querySelector(`#host-box .vue-flow__node[data-id="${id}"]`)
    if (!el) return false
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
}), ids)
const sameRect = (a, b, tol = 0.5) => !!a && !!b && ['left', 'top', 'width', 'height'].every(k => Math.abs(a[k] - b[k]) <= tol)
const rectInside = (a, b) => !!a && !!b && a.left >= b.left - 0.5 && a.top >= b.top - 0.5 && a.right <= b.right + 0.5 && a.bottom <= b.bottom + 0.5
/** 點在矩形之邊上(距最近之邊 ≤ tol 且不在矩形外 tol 以上) */
const onRectEdge = (p, r, tol) => !!p && !!r &&
    p.x >= r.left - tol && p.x <= r.right + tol && p.y >= r.top - tol && p.y <= r.bottom + tol &&
    Math.min(Math.abs(p.x - r.left), Math.abs(p.x - r.right), Math.abs(p.y - r.top), Math.abs(p.y - r.bottom)) <= tol
/** 點落在矩形哪一邊之中點(§4.1 矩形之連接點為四邊中點; 各軸距 ≤ tol), 回 'top'|'right'|'bottom'|'left', 皆非則 null */
const edgeMidSide = (p, r, tol) => {
    if (!p || !r) return null
    const cx = (r.left + r.right) / 2
    const cy = (r.top + r.bottom) / 2
    const mids = { top: [cx, r.top], right: [r.right, cy], bottom: [cx, r.bottom], left: [r.left, cy] }
    for (const [side, [x, y]] of Object.entries(mids)) {
        if (Math.abs(p.x - x) <= tol && Math.abs(p.y - y) <= tol) return side
    }
    return null
}
/** act: 真實滑鼠自 a 拖到 b */
async function mouseDrag(page, a, b, steps = 10) {
    await page.mouse.move(a.x, a.y)
    await page.mouse.down()
    await page.mouse.move(b.x, b.y, { steps })
    await page.mouse.up()
    await page.waitForTimeout(300)
}
const hostNodePos = (page, ids) => evalHost(page, 'return arg.map(id => ({ ...host.opt.nodes.find(n => n.id === id).position }))', ids)

// ─────────────────────────── 群組(E2E-068~073) ───────────────────────────

/**
 * 群組之宿主資料(setup, 非 act; spec/流程_圖台互動.md E2E-068~073): 最上層 P、Q、R; 群組 G1 = [P, Q](name 'Group 1');
 * 連線依序為 cPQ(群組內部)、cQR、cPR——代理連線之 connIds 依 opt.conns 之順序(§15.5)。
 * cQR、cPR 帶 description: 一般連線有資訊 popup 之內容, 代理連線則不得開(E2E-069 據此判定)。
 */
function groupOpt(extra = {}) {
    return {
        width: 900,
        height: 560,
        fitViewOnInit: false,
        nodes: [
            { id: 'P', name: 'P', position: { x: 80, y: 120 }, width: 120, height: 50 },
            { id: 'Q', name: 'Q', position: { x: 300, y: 120 }, width: 120, height: 50 },
            { id: 'R', name: 'R', position: { x: 620, y: 320 }, width: 120, height: 50 },
        ],
        conns: [
            { id: 'cPQ', from: 'P', to: 'Q' },
            { id: 'cQR', from: 'Q', to: 'R', description: 'desc-QR' },
            { id: 'cPR', from: 'P', to: 'R', description: 'desc-PR' },
        ],
        groups: [{ id: 'G1', name: 'Group 1', nodeIds: ['P', 'Q'] }],
        ...extra,
    }
}
const GROUP_EVENTS = ['group-expand-change', 'conn-click', 'selection-change', 'elements-deleted', 'pane-click']
/**
 * 掛載群組宿主(setup)。hostEvents 之摘要把帶 id 之物件陣列收為 id 陣列(會丟掉 changed[].expanded 與 groups[].nodeIds),
 * 故另以 $on 記錄可序列化之全文於 window.__grpEv(不改共用之 e2eHostFlow)。
 */
async function mountGroupHost(page, opt) {
    await mountHostFlow(page, { opt, events: GROUP_EVENTS })
    await evalHost(page, `
        const ev = window.__grpEv = []
        flow.$on('group-expand-change', (p) => ev.push(['group-expand-change', JSON.parse(JSON.stringify(p))]))
        flow.$on('conn-click', (p) => ev.push(['conn-click', { conn: p.conn ? p.conn.id : null, proxy: p.proxy, connIds: Array.isArray(p.connIds) ? p.connIds.slice() : null }]))
        flow.$on('elements-deleted', (p) => ev.push(['elements-deleted', { deleted: JSON.parse(JSON.stringify(p.deleted)), groups: p.groups === undefined ? '(absent)' : JSON.parse(JSON.stringify(p.groups)) }]))
        return true
    `)
}
const grpEvents = (page, name) => page.evaluate((name) => window.__grpEv.filter(e => e[0] === name).map(e => e[1]), name)
/** 群組之頁籤(展開時在外框上緣, 收合時在收合框上緣)之 client 矩形 */
const groupTabRect = (page, id) => hostRect(page, `.vue-flow__group-tab[data-group-id="${id}"]`)
const groupOutlineRect = (page, id) => hostRect(page, `.vue-flow__group-outline[data-group-id="${id}"]`)
const groupBoxRect = (page, id) => hostRect(page, `.vue-flow__group-box[data-group-id="${id}"]`)
/** 等收合框之數量到位 */
const waitGroupBoxes = (page, n) => page.waitForFunction((n) => document.querySelectorAll('#host-box .vue-flow__group-box').length === n, n, { timeout: 5000 })
/** act: 真實點擊群組之頁籤(先移到頁籤上再按下放開), 並等收合框數量到位 */
async function clickGroupTab(page, id, boxesAfter) {
    const t = await groupTabRect(page, id)
    if (!t) throw new Error(`找不到群組 ${id} 之頁籤`)
    await page.mouse.move(t.cx, t.cy)
    await page.waitForTimeout(150)
    await page.mouse.click(t.cx, t.cy)
    await waitGroupBoxes(page, boxesAfter)
    await page.waitForTimeout(300)
}
/** 宿主 flow 內節點或連線之元素是否存在 */
const hostHas = (page, sel) => page.evaluate((sel) => !!document.querySelector('#host-box ' + sel), sel)

// ─────────────────────────── 子流程框內之群組(E2E-080~081, 契約 §14.3、§15.4; Gitea #388) ───────────────────────────

/**
 * 框內群組之宿主資料(setup, 非 act; spec/流程_圖台互動.md E2E-080~081): 最上層 A(子節點 A1、A2 各 100×40, x 0 / 200)、B;
 * 群組 G1 = [A1, A2](name 'Group 1'), nested 時另有外層 G0(name 'Outer', 只含子群組)。
 */
function frameGroupOpt(nested) {
    return {
        width: 900,
        height: 560,
        fitViewOnInit: false,
        nodes: [
            { id: 'A', name: 'A', position: { x: 80, y: 100 }, width: 120, height: 50 },
            { id: 'A1', name: 'A1', parent: 'A', position: { x: 0, y: 0 }, width: 100, height: 40 },
            { id: 'A2', name: 'A2', parent: 'A', position: { x: 200, y: 0 }, width: 100, height: 40 },
            { id: 'B', name: 'B', position: { x: 620, y: 100 }, width: 120, height: 50 },
        ],
        conns: [],
        groups: nested
            ? [{ id: 'G0', name: 'Outer' }, { id: 'G1', name: 'Group 1', nodeIds: ['A1', 'A2'], parent: 'G0' }]
            : [{ id: 'G1', name: 'Group 1', nodeIds: ['A1', 'A2'] }],
    }
}
/**
 * 框頭之取樣點(標題文字中列, 與框頭下緣上 3px 之一列, 各沿寬度 5%~95% 共 19 點)之 elementsFromPoint:
 * 最上層在框頭內、整疊無任何群組頁籤(頁籤不得蓋住框頭與其標題)
 * @returns {Array<{ x: number, y: number, head: boolean, tab: boolean }>} 只回不符者
 */
const badHeaderHits = (page) => page.evaluate(() => {
    const node = '#host-box .vue-flow__node[data-id="A"] '
    const h = document.querySelector(node + '.vue-flow__subflow-head').getBoundingClientRect()
    const t = document.querySelector(node + '.vue-flow__subflow-title-line').getBoundingClientRect()
    const bad = []
    for (const y of [t.top + t.height / 2, h.bottom - 3]) {
        for (let i = 1; i <= 19; i++) {
            const x = h.left + h.width * i / 20
            const els = document.elementsFromPoint(x, y)
            const head = !!(els[0] && els[0].closest('.vue-flow__subflow-head'))
            const tab = els.some(e => !!e.closest('.vue-flow__group-tab'))
            if (!head || tab) bad.push({ x: Math.round(x), y: Math.round(y), head, tab })
        }
    }
    return bad
})
/** 頁籤中心之 elementFromPoint 是否為該群組之頁籤 */
const tabHit = (page, id, t) => page.evaluate(({ id, x, y }) => {
    const el = document.elementFromPoint(x, y)
    const tab = el && el.closest('.vue-flow__group-tab')
    return !!tab && tab.getAttribute('data-group-id') === id
}, { id, x: t.cx, y: t.cy })
/** 某群組之外框(或收合框)與頁籤皆在框 F 內且在框頭之下緣 headBottom 之下 */
const insideFrame = (r, F, headBottom) => !!r && r.top >= headBottom - 0.5 && r.left >= F.left - 0.5 && r.right <= F.right + 0.5 && r.bottom <= F.bottom + 0.5

// ─────────────────────────── 繞線與圖層(E2E-074~077) ───────────────────────────

/**
 * 繞線之宿主資料(setup, 非 act; spec/流程_圖台互動.md E2E-074~076, 契約 §17): 最上層 X、A(子節點 A1、A2 與 A1→A2)、Y, 各 100×40;
 * cXY(step)與 cXYb(bezier)皆 X 右 → Y 左, 兩端連接點同高(y 140), 故以兩端節點為障礙之預設路徑為穿過 A 之水平直線。
 * A 展開之框 = 左上 (300,110)、寬 300 + 2×28 = 356、高 62 + 40 + 26 = 128(§14.3), Y(x 760)在框右緣 656 之右, 不被框蓋住。
 * A1 之 zIndex 50000、Y 之 zIndex 5 供 E2E-076 驗疊序(第 1 層夾值、第 0 層不夾值)。
 */
function routeOpt() {
    return {
        width: 1000,
        height: 500,
        fitViewOnInit: false,
        nodes: [
            { id: 'X', name: 'X', position: { x: 80, y: 120 }, width: 100, height: 40 },
            { id: 'A', name: 'A', position: { x: 300, y: 110 }, width: 100, height: 40 },
            { id: 'A1', name: 'A1', parent: 'A', position: { x: 0, y: 0 }, width: 100, height: 40, zIndex: 50000 },
            { id: 'A2', name: 'A2', parent: 'A', position: { x: 200, y: 0 }, width: 100, height: 40 },
            { id: 'Y', name: 'Y', position: { x: 760, y: 120 }, width: 100, height: 40, zIndex: 5 },
        ],
        conns: [
            { id: 'cXY', from: 'X', to: 'Y', type: 'step', fromPosition: 'right', toPosition: 'left' },
            { id: 'cXYb', from: 'X', to: 'Y', type: 'bezier', fromPosition: 'right', toPosition: 'left' },
            { id: 'cA', from: 'A1', to: 'A2', type: 'step', fromPosition: 'right', toPosition: 'left' },
        ],
    }
}
const mountRouteHost = (page) => mountHostFlow(page, { opt: routeOpt(), events: SUBFLOW_EVENTS })
/** act: 真實點擊 A 之框頭收合鈕(與展開鈕同一元素)並等框消失 */
async function clickCollapseA(page) {
    const cb = await expandBtnRect(page)
    if (!cb) throw new Error('找不到 A 之收合鈕')
    await page.mouse.click(cb.cx, cb.cy)
    await waitSubflow(page, false)
    await page.waitForTimeout(300)
}
/** 連線之路徑(interaction path 之 d)解析為 client 座標之點列; cmds 為 d 內出現之指令(step 應只有 M、L) */
const hostConnPoly = (page, id) => page.evaluate((id) => {
    const p = document.querySelector(`#host-box .vue-flow__edge[data-id="${id}"] .vue-flow__edge-interaction`)
    if (!p) return null
    const m = p.getScreenCTM()
    const d = p.getAttribute('d')
    const pts = d.split(/[ML]/).map(s => s.trim()).filter(Boolean).map((s) => {
        const [x, y] = s.split(/[\s,]+/).map(Number)
        return { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f }
    })
    return { d, cmds: [...new Set(d.match(/[A-Za-z]/g) || [])].sort().join(''), pts }
}, id)
/**
 * 正交折線之某段是否進入矩形(各邊內縮 inset)之內部; 沿邊或只碰邊不算(獨立判定, 不沿用實作之 rect.mjs)。
 * 斜段回 'oblique'(step 路徑不應有斜段, 由呼叫端斷言)
 */
const polyCrossesRect = (pts, r, inset = 0.5) => {
    const L = r.left + inset
    const T = r.top + inset
    const RR = r.right - inset
    const B = r.bottom - inset
    let hit = false
    for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1]
        const p = pts[i]
        if (Math.abs(a.y - p.y) < 0.01) {
            if (a.y > T && a.y < B && Math.min(a.x, p.x) < RR && Math.max(a.x, p.x) > L) hit = true
        }
        else if (Math.abs(a.x - p.x) < 0.01) {
            if (a.x > L && a.x < RR && Math.min(a.y, p.y) < B && Math.max(a.y, p.y) > T) hit = true
        }
        else {
            return 'oblique'
        }
    }
    return hit
}
const ptDist = (a, b) => (!!a && !!b) ? Math.hypot(a.x - b.x, a.y - b.y) : Infinity
/** 某連線之 <g> 所在之連線容器(<svg class="vue-flow__edges">)之 inline z-index('' 為第 0 層) */
const edgeLayerZ = (page, id) => page.evaluate((id) => {
    const g = document.querySelector(`#host-box .vue-flow__edge[data-id="${id}"]`)
    const svg = g && g.closest('svg.vue-flow__edges')
    return svg ? svg.style.zIndex : null
}, id)
/** 節點元素之 computed z-index */
const nodeZ = (page, id) => page.evaluate((id) => {
    const el = document.querySelector(`#host-box .vue-flow__node[data-id="${id}"]`)
    return el ? getComputedStyle(el).zIndex : null
}, id)
/**
 * 連線路徑上落在框(各邊內縮 4px)內、且不在任何子節點矩形(外擴 2px)內之一點(取符合者之中間一點), 與該點之命中:
 * inEdge = elementFromPoint 在該連線之 <g> 內; under = elementsFromPoint 之疊層中, 該 <g> 之下是否有框(節點 A)之元素
 * (證明此點確在框上: 連線若不上移, 命中者即框)
 */
const edgeHitInFrame = (page, id, F, kids) => page.evaluate(({ id, F, kids }) => {
    const g = document.querySelector(`#host-box .vue-flow__edge[data-id="${id}"]`)
    const p = g && g.querySelector('.vue-flow__edge-interaction')
    if (!p) return null
    const m = p.getScreenCTM()
    const len = p.getTotalLength()
    const inR = (q, r, d) => q.x > r.left + d && q.x < r.right - d && q.y > r.top + d && q.y < r.bottom - d
    const cand = []
    for (let i = 0; i <= 400; i++) {
        const s = p.getPointAtLength(len * i / 400)
        const q = { x: m.a * s.x + m.c * s.y + m.e, y: m.b * s.x + m.d * s.y + m.f }
        if (inR(q, F, 4) && !kids.some(k => inR(q, k, -2))) cand.push(q)
    }
    if (cand.length === 0) return { pt: null }
    const pt = cand[Math.floor(cand.length / 2)]
    const hit = document.elementFromPoint(pt.x, pt.y)
    const stack = document.elementsFromPoint(pt.x, pt.y)
    const gi = stack.findIndex(el => g.contains(el))
    const fi = stack.findIndex(el => !!el.closest && !!el.closest('#host-box .vue-flow__node[data-id="A"]'))
    //框頭(§17.6, #325: 框頭在同層連線之上): ptInHead = 該點在框頭元素之矩形內(內縮 1px), inHead = 命中者在框頭內
    const head = document.querySelector('#host-box .vue-flow__node[data-id="A"] .vue-flow__subflow-head')
    const hr = head ? head.getBoundingClientRect() : null
    const ptInHead = !!hr && pt.x > hr.left + 1 && pt.x < hr.right - 1 && pt.y > hr.top + 1 && pt.y < hr.bottom - 1
    return { pt, n: cand.length, inEdge: !!hit && g.contains(hit), inHead: !!hit && !!head && head.contains(hit), ptInHead, under: gi >= 0 && fi > gi, hitCls: hit ? String(hit.getAttribute('class')) : null }
}, { id, F, kids })
/** 點至折線(client 座標之點列)之最短距離 */
const distToPoly = (pts, p) => {
    let best = Infinity
    for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1]
        const b = pts[i]
        const dx = b.x - a.x
        const dy = b.y - a.y
        const L2 = dx * dx + dy * dy
        const t = L2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0
        best = Math.min(best, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)))
    }
    return best
}
/**
 * 某 client 點之命中(E2E-078/079): 命中者是否在 A 之收合鈕、框頭、框身、齒輪內, 及命中之連線 id(不在連線內為 null)
 */
const hitInfo = (page, pt) => page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y)
    const inA = (sel) => !!el && !!el.closest(`#host-box .vue-flow__node[data-id="A"] ${sel}`)
    const g = el && el.closest('#host-box .vue-flow__edge')
    return {
        expand: inA('.vue-flow__node-expand'),
        head: inA('.vue-flow__subflow-head'),
        body: inA('.vue-flow__subflow-body'),
        gear: inA('.vue-flow__node-settings'),
        edge: g ? g.getAttribute('data-id') : null,
        cls: el ? String(el.getAttribute('class')) : null,
    }
}, pt)

/**
 * E2E-078/079 之宿主資料(setup, 非 act; spec/流程_圖台互動.md, 契約 §17.6、§17.12): 節點同 routeOpt(A 展開之框左上 (300,110)、356×128),
 * 三條 straight 連線(X 右 → Y 左)以轉折點定路徑: cTop 沿框之上緣(y 113, 經收合鈕與齒輪)、cHead 經框頭中央(y 127)、cBody 經框身(y 225, 兩子節點之間);
 * 轉折點皆在框外(x 280、680), 其標記不落在框頭上。齒輪以 hover 呈現(右上角)。extra 併入 opt(E2E-079 加 cXY 與選項)
 */
function frameHeadOpt(extra = {}) {
    const base = routeOpt()
    const st = (id, y) => ({ id, from: 'X', to: 'Y', type: 'straight', fromPosition: 'right', toPosition: 'left', points: [[280, y], [680, y]] })
    const { conns: extraConns = [], ...rest } = extra
    return {
        ...base,
        nodesSettingsTrigger: 'hover',
        //cHead 帶名稱: 其標籤(foreignObject)在路徑之半長處, 落在框頭內(§17.6: 裁切含標籤)
        conns: [st('cTop', 113), { ...st('cHead', 127), name: 'H' }, st('cBody', 225), ...extraConns],
        ...rest,
    }
}
/** 等框頭出現或消失(有上限), 回是否到位(修前之點擊可能落在連線上而不收合, 不以逾時拋錯) */
const waitSubflowOk = (page, expanded) => waitSubflow(page, expanded).then(() => true, () => false)

/**
 * E2E-077 之宿主資料(無階層; setup): 兩節點一連線(帶名稱, 移入其標籤), 齒輪以 hover 呈現, 元素不可選取(裁示 B: 齒輪只依上鎖)
 */
function gearOpt() {
    return {
        width: 900,
        height: 520,
        fitViewOnInit: false,
        elementsSelectable: false,
        connsSettingsTrigger: 'hover',
        nodes: [
            { id: 'P', name: 'P', position: { x: 120, y: 120 }, width: 100, height: 40 },
            { id: 'Q', name: 'Q', position: { x: 520, y: 120 }, width: 100, height: 40 },
        ],
        conns: [{ id: 'cPQ', from: 'P', to: 'Q', name: 'Link' }],
    }
}
const GEAR_SEL = '.vue-flow__edge[data-id="cPQ"] .vue-flow__edge-settings'
/** 齒輪是否可見(存在、有面積、visibility visible) */
const gearShown = (page) => page.evaluate((sel) => {
    const el = document.querySelector('#host-box ' + sel)
    if (!el) return false
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility === 'visible'
}, GEAR_SEL)
/** 設定表單(.vue-flow__settings-form)之可見數 */
const visibleSettingsForms = (page) => page.evaluate(() => [...document.querySelectorAll('.vue-flow__settings-form')].filter((el) => {
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
}).length)

// ─────────────────────────── cases ───────────────────────────

/** 建構 case(避免物件字面量在單行展開, 亦統一結構) */
function mkCase(id, kebab, run, opts) {
    return { id, kebab, run, opts: opts || {} }
}

const CASES = [

    mkCase('E2E-001', 'overview', async (page) => {
        await clickMenu(page, 'fitView')
        await shot(page, 'flow-E2E-001-overview', { clip: await getCanvasClip(page) })
    }),

    mkCase('E2E-002', 'node-shape', async (page) => {
        const ids = await page.$$eval('.vue-flow__node', els => els.map(e => e.getAttribute('data-id')).filter(Boolean))
        for (const id of ids) {
            await centerOnNode(page, id)
            await page.waitForTimeout(300)
            const b = await nodeBox(page, id)
            if (!b) continue
            await shot(page, `flow-E2E-002-node-shape-${id}`, { clip: clipAround(b, PAD) })
        }
    }),

    mkCase('E2E-003', 'node-hovered', async (page) => {
        await centerOnNode(page, '1')
        await page.waitForTimeout(300)
        await hoverNode(page, '1')
        const af = await getAffordances(page)
        //spec: 預設 dblclick 模式, hover 不出齒輪(E2E-037 驗各模式)
        expectOk('E2E-003 齒輪不因 hover 出現', af.nodeGear === false, `nodeGear=${af.nodeGear}`)
        expectOk('E2E-003 resize把手 > 0', af.resizeHandles > 0, `resizeHandles=${af.resizeHandles}`)
        expectOk('E2E-003 連接點 > 0', af.connHandles > 0, `connHandles=${af.connHandles}`)
        const b = await nodeBox(page, '1')
        await shot(page, 'flow-E2E-003-node-hovered', { clip: clipAround(b, PAD), parkMouse: false })
    }),

    mkCase('E2E-004', 'node-selected', async (page) => {
        await centerOnNode(page, '1')
        await page.waitForTimeout(300)
        const el = await nodeEl(page, '1')
        await el.click()
        await page.waitForTimeout(300)
        const sel = await getSelectedNodes(page)
        expectOk('E2E-004 該節點被選取', sel.includes('1'), `selectedNodes=${JSON.stringify(sel)}`)
        expectOk('E2E-004 其餘節點未被選取', sel.length === 1, `selectedNodes=${JSON.stringify(sel)}`)
        const b = await nodeBox(page, '1')
        await shot(page, 'flow-E2E-004-node-selected', { clip: clipAround(b, PAD) })
    }),

    mkCase('E2E-005', 'node-dragged', async (page) => {
        await centerOnNode(page, '1')
        await page.waitForTimeout(300)
        const before = await getNode(page, '1')
        const b = await nodeBox(page, '1')
        const dx = 60
        const dy = 40
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
        await page.mouse.down()
        await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 8 })
        await page.mouse.up()
        await page.waitForTimeout(400)
        const after = await getNode(page, '1')
        expectOk('E2E-005 節點座標依位移量改變',
            Math.abs((after.position.x - before.position.x) - dx) <= 1 && Math.abs((after.position.y - before.position.y) - dy) <= 1,
            `delta=(${after.position.x - before.position.x},${after.position.y - before.position.y}) 預期 (${dx},${dy})`)
        const ev = await emitted(page)
        expectOk('E2E-005 發出 update:nodes', ev.includes('update:nodes'), `events=${JSON.stringify(ev)}`)
        const b2 = await nodeBox(page, '1')
        await shot(page, 'flow-E2E-005-node-dragged', { clip: clipAround(b2, PAD) })
    }),

    mkCase('E2E-006', 'node-resized', async (page) => {
        await centerOnNode(page, '1')
        await page.waitForTimeout(300)
        const before = await getNode(page, '1')
        await hoverNode(page, '1')
        const h = await page.$('.vue-flow__resize--bottom-right')
        const hb = await h.boundingBox()
        await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2)
        await page.mouse.down()
        await page.mouse.move(hb.x + hb.width / 2 + 40, hb.y + hb.height / 2 + 30, { steps: 8 })
        await page.mouse.up()
        await page.waitForTimeout(400)
        const after = await getNode(page, '1')
        expectOk('E2E-006 節點尺寸變大', after.width > before.width && after.height > before.height,
            `before=${before.width}x${before.height} after=${after.width}x${after.height}`)
        //對宿主發出的是 update:nodes(node-resize-end 僅為 NodeRenderer→WFlowVue 之內部事件, 見 WFlowVue.onNodeResizeEnd)
        const ev = await emitted(page)
        expectOk('E2E-006 發出 update:nodes', ev.includes('update:nodes'), `events=${JSON.stringify(ev)}`)
        //spec: 縮放為元素專屬操作, 該節點成為唯一選取(active)
        const sel6 = await getSelectedNodes(page)
        expectOk('E2E-006 縮放後該節點為唯一選取', sel6.length === 1 && sel6[0] === '1', `selectedNodes=${JSON.stringify(sel6)}`)
        const b2 = await nodeBox(page, '1')
        await shot(page, 'flow-E2E-006-node-resized', { clip: clipAround(b2, PAD) })
    }),

    mkCase('E2E-007', 'edge-hovered', async (page) => {
        const b = await hoverEdge(page)
        const af = await getAffordances(page)
        expectOk('E2E-007 連線齒輪不因 hover 出現', af.edgeGear === false, `edgeGear=${af.edgeGear}`)
        const hoveredCls = await page.evaluate(() => !!document.querySelector('.vue-flow__edge--hovered'))
        expectOk('E2E-007 連線呈 hover 態', hoveredCls === true, `hovered=${hoveredCls}`)
        await shot(page, 'flow-E2E-007-edge-hovered', { clip: clipAround(b, 40), parkMouse: false })
    }),

    mkCase('E2E-008', 'idle-after-interaction', async (page) => {
        //先做一輪 hover 與點擊互動
        await hoverNode(page, '1')
        const el = await nodeEl(page, '1')
        await el.click()
        await page.waitForTimeout(300)
        await hoverEdge(page)
        //再解除:點空白處取消選取, 滑鼠移離, fitView 回靜止態
        const blank = await blankPoint(page)
        await page.mouse.click(blank.x, blank.y)
        await page.mouse.move(0, 0)
        await page.waitForTimeout(500)
        await clickMenu(page, 'fitView')
        await page.mouse.move(0, 0)
        await page.waitForTimeout(500)
        const af = await getAffordances(page)
        const sel = await getSelectedNodes(page)
        expectOk('E2E-008 無 hover 殘留(齒輪)', af.nodeGear === false && af.edgeGear === false, `nodeGear=${af.nodeGear} edgeGear=${af.edgeGear}`)
        expectOk('E2E-008 無 resize 把手殘留', af.resizeHandles === 0, `resizeHandles=${af.resizeHandles}`)
        expectOk('E2E-008 選取已清空', sel.length === 0, `selectedNodes=${JSON.stringify(sel)}`)
        await shot(page, 'flow-E2E-008-idle-after-interaction', { clip: await getCanvasClip(page) })
    }),

    mkCase('E2E-009', 'conn-info-popup', async (page) => {
        await page.locator('[data-id="e1-2"] path').first().click({ force: true })
        await page.waitForTimeout(600)
        const st = await getConnPopupState(page, 'e1-2')
        expectOk('E2E-009 資訊 popup 開啟', st && st.infoPopupShow === true, `state=${JSON.stringify(st)}`)
        const txt = await page.evaluate(() => document.body.innerText)
        expectOk('E2E-009 popup 顯示 name', txt.includes('原始資料'), 'popup 內未見 name')
        expectOk('E2E-009 popup 顯示 description', txt.includes('未經處理的 API 回應'), 'popup 內未見 description')
        await shot(page, 'flow-E2E-009-conn-info-popup', { parkMouse: false })
    }),

    mkCase('E2E-010', 'conn-no-info-popup', async (page) => {
        //setup: 令 e1-3 不帶 name / description(宿主亦未提供 conn-popup slot)
        await setConnField(page, 'e1-3', 'name', '')
        await setConnField(page, 'e1-3', 'description', '')
        await page.waitForTimeout(400)
        const st0 = await getConnPopupState(page, 'e1-3')
        expectOk('E2E-010 hasInfoPopup 為 false', st0 && st0.hasInfoPopup === false, `state=${JSON.stringify(st0)}`)
        await page.locator('[data-id="e1-3"] path').first().click({ force: true })
        await page.waitForTimeout(600)
        const st = await getConnPopupState(page, 'e1-3')
        expectOk('E2E-010 資訊 popup 未開啟', st && st.infoPopupShow === false, `state=${JSON.stringify(st)}`)
        await shot(page, 'flow-E2E-010-conn-no-info-popup', { clip: await getCanvasClip(page) })
    }),

    mkCase('E2E-011', 'node-settings-form', async (page) => {
        await centerOnNode(page, '1')
        await page.waitForTimeout(300)
        const before = await getNode(page, '1')
        await openNodeSettings(page, '1')
        await page.waitForTimeout(400)
        const f = await getForms(page)
        expectOk('E2E-011 節點設定表單開啟', f.count === 1 && f.hasNodeForm === true, `forms=${JSON.stringify(f)}`)
        const after = await getNode(page, '1')
        expectOk('E2E-011 節點座標不變',
            after.position.x === before.position.x && after.position.y === before.position.y,
            `before=${JSON.stringify(before.position)} after=${JSON.stringify(after.position)}`)
        //spec: 點齒輪=元素專屬操作, 該節點成為唯一選取(active)
        const sel11 = await getSelectedNodes(page)
        expectOk('E2E-011 點齒輪後該節點為唯一選取', sel11.length === 1 && sel11[0] === '1', `selectedNodes=${JSON.stringify(sel11)}`)
        await shot(page, 'flow-E2E-011-node-settings-form', { parkMouse: false })
    }),

    mkCase('E2E-012', 'popup-exclusive', async (page) => {
        await openNodeSettings(page, '1')
        await page.waitForTimeout(400)
        const f0 = await getForms(page)
        expectOk('E2E-012 前置: 節點表單已開', f0.count === 1 && f0.hasNodeForm, `forms=${JSON.stringify(f0)}`)
        await openEdgeSettings(page, 'e1-2')
        await page.waitForTimeout(500)
        const f1 = await getForms(page)
        expectOk('E2E-012 畫面僅存一個設定表單', f1.count === 1, `forms=${JSON.stringify(f1)}`)
        expectOk('E2E-012 節點表單已關閉', f1.hasNodeForm === false, `forms=${JSON.stringify(f1)}`)
        await shot(page, 'flow-E2E-012-popup-exclusive', { parkMouse: false })
    }),

    mkCase('E2E-013', 'waypoint-mousedown-closes-popup', async (page) => {
        //setup: 給 e1-2 兩個轉折點(拖第一個, 避開恆貼在路徑中點之 label)
        await setConnField(page, 'e1-2', 'points', [[200, 60], [280, 100]])
        await page.waitForTimeout(400)
        await page.locator('[data-id="e1-2"] path').first().click({ force: true })
        await page.waitForTimeout(600)
        const st0 = await getConnPopupState(page, 'e1-2')
        expectOk('E2E-013 前置: 資訊 popup 已開', st0 && st0.infoPopupShow === true, `state=${JSON.stringify(st0)}`)
        const vp0 = await getViewport(page)
        const wp = await page.$('.vue-flow__edge-waypoint')
        const wb = await wp.boundingBox()
        await page.mouse.move(wb.x + wb.width / 2, wb.y + wb.height / 2)
        await page.mouse.down()
        await page.waitForTimeout(500)
        await page.mouse.up()
        await page.waitForTimeout(500)
        const st1 = await getConnPopupState(page, 'e1-2')
        expectOk('E2E-013 資訊 popup 已關閉', st1 && st1.infoPopupShow === false, `state=${JSON.stringify(st1)}`)
        const vp1 = await getViewport(page)
        expectOk('E2E-013 圖台未平移', vp1.x === vp0.x && vp1.y === vp0.y, `vp0=${JSON.stringify(vp0)} vp1=${JSON.stringify(vp1)}`)
        await shot(page, 'flow-E2E-013-waypoint-mousedown-closes-popup', { clip: await getCanvasClip(page) })
    }),

    mkCase('E2E-014', 'waypoint-dragged', async (page) => {
        await setConnField(page, 'e1-2', 'points', [[200, 60], [280, 100]])
        await page.waitForTimeout(400)
        const wp = await page.$('.vue-flow__edge-waypoint')
        const wb = await wp.boundingBox()
        await page.mouse.move(wb.x + wb.width / 2, wb.y + wb.height / 2)
        await page.mouse.down()
        await page.mouse.move(wb.x + wb.width / 2 + 60, wb.y + wb.height / 2 + 30, { steps: 10 })
        await page.waitForTimeout(300)
        const dDuring = await getConnPathD(page, 'e1-2')
        await page.mouse.up()
        await page.waitForTimeout(400)
        const dAfter = await getConnPathD(page, 'e1-2')
        expectOk('E2E-014 放開瞬間路徑不跳動', dDuring === dAfter, `during=${dDuring}\n      after =${dAfter}`)
        const pts = await evalVm(page, 'return JSON.parse(JSON.stringify(vm.conns.find(c => c.id === "e1-2").points))')
        expectOk('E2E-014 轉折點座標已更新', pts[0][0] === 260 && pts[0][1] === 90, `points=${JSON.stringify(pts)}`)
        const ev = await emitted(page)
        expectOk('E2E-014 發出 conn-settings-update', ev.includes('conn-settings-update'), `events=${JSON.stringify(ev)}`)
        await page.mouse.move(0, 0)
        await shot(page, 'flow-E2E-014-waypoint-dragged', { clip: await getCanvasClip(page) })
    }),

    mkCase('E2E-015', 'node-dragged-routing', async (page) => {
        //e2-8 為 smoothstep 且未帶 points; 拖曳其來源節點 '2'
        const b = await nodeBox(page, '2')
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
        await page.mouse.down()
        await page.mouse.move(b.x + b.width / 2 + 50, b.y + b.height / 2 + 30, { steps: 10 })
        await page.waitForTimeout(300)
        const dDuring = await getConnPathD(page, 'e2-8')
        await page.mouse.up()
        await page.waitForTimeout(400)
        const dAfter = await getConnPathD(page, 'e2-8')
        expectOk('E2E-015 自動路由放開瞬間不跳動', dDuring === dAfter, `during=${dDuring}\n      after =${dAfter}`)
        await page.mouse.move(0, 0)
        await shot(page, 'flow-E2E-015-node-dragged-routing', { clip: await getCanvasClip(page) })
    }),

    mkCase('E2E-016', 'panned', async (page) => {
        const vp0 = await getViewport(page)
        const p = await blankPoint(page)
        const dx = -80
        const dy = 50
        await page.mouse.move(p.x, p.y)
        await page.mouse.down()
        await page.mouse.move(p.x + dx, p.y + dy, { steps: 10 })
        await page.mouse.up()
        await page.waitForTimeout(400)
        const vp1 = await getViewport(page)
        expectOk('E2E-016 viewport 位移量等於滑鼠位移量',
            Math.abs((vp1.x - vp0.x) - dx) <= 1 && Math.abs((vp1.y - vp0.y) - dy) <= 1,
            `delta=(${vp1.x - vp0.x},${vp1.y - vp0.y}) 預期 (${dx},${dy})`)
        await shot(page, 'flow-E2E-016-panned', { clip: await getCanvasClip(page) })
    }),

    mkCase('E2E-017', 'menu-drag-no-pan', async (page) => {
        const vp0 = await getViewport(page)
        const btns = await menuButtons(page)
        const bb = await btns[MENU.setting].boundingBox()
        const p = await blankPoint(page)
        await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2)
        await page.mouse.down()
        await page.mouse.move(p.x, p.y, { steps: 10 })
        await page.mouse.up()
        await page.waitForTimeout(400)
        const vp1 = await getViewport(page)
        expectOk('E2E-017 圖台未平移', vp1.x === vp0.x && vp1.y === vp0.y,
            `vp0=${JSON.stringify(vp0)} vp1=${JSON.stringify(vp1)}`)
        await page.mouse.move(0, 0)
        await shot(page, 'flow-E2E-017-menu-drag-no-pan', { clip: await getCanvasClip(page) })
    }),

    mkCase('E2E-018', 'zoom-in-center', async (page) => {
        const rect = await getContainerRect(page)
        const vp0 = await getViewport(page)
        const cx = rect.width / 2
        const cy = rect.height / 2
        const before = { x: (cx - vp0.x) / vp0.zoom, y: (cy - vp0.y) / vp0.zoom }
        await clickMenu(page, 'zoomIn')
        const vp1 = await getViewport(page)
        const after = { x: (cx - vp1.x) / vp1.zoom, y: (cy - vp1.y) / vp1.zoom }
        expectOk('E2E-018 zoom 變為 ×1.2', Math.abs(vp1.zoom - vp0.zoom * 1.2) < 1e-6, `zoom ${vp0.zoom} → ${vp1.zoom}`)
        expectOk('E2E-018 展示窗中心之內容座標不變',
            Math.abs(after.x - before.x) < 0.5 && Math.abs(after.y - before.y) < 0.5,
            `before=${JSON.stringify(before)} after=${JSON.stringify(after)}`)
        await shot(page, 'flow-E2E-018-zoom-in-center', { clip: await getCanvasClip(page) })
    }),

    mkCase('E2E-019', 'zoom-out-center', async (page) => {
        const rect = await getContainerRect(page)
        const vp0 = await getViewport(page)
        const cx = rect.width / 2
        const cy = rect.height / 2
        const before = { x: (cx - vp0.x) / vp0.zoom, y: (cy - vp0.y) / vp0.zoom }
        await clickMenu(page, 'zoomOut')
        const vp1 = await getViewport(page)
        const after = { x: (cx - vp1.x) / vp1.zoom, y: (cy - vp1.y) / vp1.zoom }
        expectOk('E2E-019 zoom 變為 ÷1.2', Math.abs(vp1.zoom - vp0.zoom / 1.2) < 1e-6, `zoom ${vp0.zoom} → ${vp1.zoom}`)
        expectOk('E2E-019 展示窗中心之內容座標不變',
            Math.abs(after.x - before.x) < 0.5 && Math.abs(after.y - before.y) < 0.5,
            `before=${JSON.stringify(before)} after=${JSON.stringify(after)}`)
        await shot(page, 'flow-E2E-019-zoom-out-center', { clip: await getCanvasClip(page) })
    }),

    mkCase('E2E-020', 'wheel-zoom-cursor', async (page) => {
        const rect = await getContainerRect(page)
        const vp0 = await getViewport(page)
        const px = rect.left + rect.width * 0.3
        const py = rect.top + rect.height * 0.7
        const mx = px - rect.left
        const my = py - rect.top
        const before = { x: (mx - vp0.x) / vp0.zoom, y: (my - vp0.y) / vp0.zoom }
        await page.mouse.move(px, py)
        await page.mouse.wheel(0, -120)
        await page.waitForTimeout(500)
        const vp1 = await getViewport(page)
        const after = { x: (mx - vp1.x) / vp1.zoom, y: (my - vp1.y) / vp1.zoom }
        expectOk('E2E-020 zoom 已改變', vp1.zoom !== vp0.zoom, `zoom ${vp0.zoom} → ${vp1.zoom}`)
        expectOk('E2E-020 游標處之內容座標不變',
            Math.abs(after.x - before.x) < 0.5 && Math.abs(after.y - before.y) < 0.5,
            `before=${JSON.stringify(before)} after=${JSON.stringify(after)}`)
        await shot(page, 'flow-E2E-020-wheel-zoom-cursor', { clip: await getCanvasClip(page) })
    }),

    mkCase('E2E-021', 'menu-collapsed', async (page) => {
        const n0 = (await menuButtons(page)).length
        expectOk('E2E-021 前置: 展開為 5 鈕', n0 === 5, `count=${n0}`)
        await clickMenu(page, 'setting')
        const n1 = (await menuButtons(page)).length
        expectOk('E2E-021 收合後僅 1 鈕', n1 === 1, `count=${n1}`)
        await shot(page, 'flow-E2E-021-menu-collapsed', { clip: await getCanvasClip(page) })
        await clickMenu(page, 'setting')
        const n2 = (await menuButtons(page)).length
        expectOk('E2E-021 再點展開回 5 鈕', n2 === 5, `count=${n2}`)
    }),

    mkCase('E2E-022', 'locked-overview', async (page) => {
        await clickMenu(page, 'fitView')
        await lockCanvas(page)
        expectOk('E2E-022 locked === true', (await getLocked(page)) === true, 'locked 未成立')
        await shot(page, 'flow-E2E-022-locked-overview', { clip: await getCanvasClip(page) })
    }),

    mkCase('E2E-023', 'locked-node-hovered', async (page) => {
        await lockCanvas(page)
        await centerOnNode(page, '1')
        await page.waitForTimeout(300)
        await hoverNode(page, '1')
        const af = await getAffordances(page)
        expectOk('E2E-023 無齒輪', af.nodeGear === false, `nodeGear=${af.nodeGear}`)
        expectOk('E2E-023 無 resize 把手', af.resizeHandles === 0, `resizeHandles=${af.resizeHandles}`)
        expectOk('E2E-023 無連接點', af.connHandles === 0, `connHandles=${af.connHandles}`)
        const b = await nodeBox(page, '1')
        await shot(page, 'flow-E2E-023-locked-node-hovered', { clip: clipAround(b, PAD), parkMouse: false })
    }),

    mkCase('E2E-024', 'locked-edge-hovered', async (page) => {
        await lockCanvas(page)
        const b = await hoverEdge(page)
        const af = await getAffordances(page)
        expectOk('E2E-024 無連線齒輪', af.edgeGear === false, `edgeGear=${af.edgeGear}`)
        await shot(page, 'flow-E2E-024-locked-edge-hovered', { clip: clipAround(b, 40), parkMouse: false })
    }),

    mkCase('E2E-025', 'locked-node-drag-no-move', async (page) => {
        await lockCanvas(page)
        await centerOnNode(page, '1')
        await page.waitForTimeout(300)
        const before = await getNode(page, '1')
        const b = await nodeBox(page, '1')
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
        await page.mouse.down()
        await page.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2 + 40, { steps: 8 })
        await page.mouse.up()
        await page.waitForTimeout(400)
        const after = await getNode(page, '1')
        expectOk('E2E-025 節點座標不變',
            after.position.x === before.position.x && after.position.y === before.position.y,
            `before=${JSON.stringify(before.position)} after=${JSON.stringify(after.position)}`)
        await page.mouse.move(0, 0)
        const b2 = await nodeBox(page, '1')
        await shot(page, 'flow-E2E-025-locked-node-drag-no-move', { clip: clipAround(b2, PAD) })
    }),

    mkCase('E2E-026', 'locked-node-selected', async (page) => {
        await lockCanvas(page)
        await centerOnNode(page, '1')
        await page.waitForTimeout(300)
        const el = await nodeEl(page, '1')
        await el.click()
        await page.waitForTimeout(300)
        const sel = await getSelectedNodes(page)
        expectOk('E2E-026 上鎖仍可選取', sel.includes('1'), `selectedNodes=${JSON.stringify(sel)}`)
        const b = await nodeBox(page, '1')
        await shot(page, 'flow-E2E-026-locked-node-selected', { clip: clipAround(b, PAD) })
    }),

    mkCase('E2E-027', 'conn-created', async (page) => {
        const n0 = await getConnsLen(page)
        const src = await page.$('.vue-flow__node[data-id="2"] .vue-flow__handle[data-handle-position="bottom"]')
        const tgt = await page.$('.vue-flow__node[data-id="9"] .vue-flow__handle[data-handle-position="top"]')
        expectOk('E2E-027 前置: 找到出發與落點連接點', !!src && !!tgt, `src=${!!src} tgt=${!!tgt}`)
        const sb = await src.boundingBox()
        const tb = await tgt.boundingBox()
        await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2)
        await page.mouse.down()
        await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2, { steps: 12 })
        await page.mouse.up()
        await page.waitForTimeout(500)
        const n1 = await getConnsLen(page)
        expectOk('E2E-027 新增一筆連線', n1 === n0 + 1, `conns ${n0} → ${n1}`)
        //spec: 新 conn = { id, from: 出發節點, to: 落點節點, fromPosition: 出發邊, toPosition: 落點邊 }(邊持有自己兩端之方位)
        const added = await evalVm(page, 'return JSON.parse(JSON.stringify(vm.conns[vm.conns.length - 1]))')
        expectOk('E2E-027 新連線之 from/to 正確', added.from === '2' && added.to === '9', `added=${JSON.stringify(added)}`)
        expectOk('E2E-027 新連線持有兩端方位(出發 bottom / 落點 top)', added.fromPosition === 'bottom' && added.toPosition === 'top', `added=${JSON.stringify(added)}`)
        expectOk('E2E-027 新連線 to 端自動實心箭頭', added.markerTo === 'arrowclosed', `added=${JSON.stringify(added)}`)
        const mk = await page.evaluate((id) => {
            const p = document.querySelector(`.vue-flow__edge[data-id="${id}"] path[marker-end]`)
            return p ? p.getAttribute('marker-end') : null
        }, added.id)
        expectOk('E2E-027 路徑帶 marker-end', !!mk && mk.startsWith('url(#'), `marker-end=${mk}`)
        const ev = await emitted(page)
        expectOk('E2E-027 發出 update:conns', ev.includes('update:conns'), `events=${JSON.stringify(ev)}`)
        await page.mouse.move(0, 0)
        await shot(page, 'flow-E2E-027-conn-created', { clip: await getCanvasClip(page) })
    }),

    mkCase('E2E-028', 'box-selection', async (page) => {
        await clickMenu(page, 'fitView')
        //框住節點 5 / 6 / 7; 連線不參與框選複選(WFlowVue.vue:1259-1261), 故其間之 e5-6 / e5-7 不應被選取
        const bs = []
        for (const id of ['5', '6', '7']) bs.push(await nodeBox(page, id))
        const x0 = Math.min(...bs.map(b => b.x)) - 25
        const y0 = Math.min(...bs.map(b => b.y)) - 25
        const x1 = Math.max(...bs.map(b => b.x + b.width)) + 25
        const y1 = Math.max(...bs.map(b => b.y + b.height)) + 25
        await page.keyboard.down('Shift')
        await page.mouse.move(x0, y0)
        await page.mouse.down()
        await page.mouse.move(x1, y1, { steps: 12 })
        await page.waitForTimeout(400)
        //選取框仍顯示中(滑鼠未放開), 保留此態拍標準圖
        await shot(page, 'flow-E2E-028-box-selection', { clip: await getCanvasClip(page), parkMouse: false })
        await page.mouse.up()
        await page.keyboard.up('Shift')
        await page.waitForTimeout(400)
        const sel = await getSelectedNodes(page)
        expectOk('E2E-028 框內節點被選取', sel.includes('5') && sel.includes('6') && sel.includes('7'), `selectedNodes=${JSON.stringify(sel)}`)
        expectOk('E2E-028 框外節點未被選取', !sel.includes('1'), `selectedNodes=${JSON.stringify(sel)}`)
        //spec: 連線為節點錨點/轉折點推得之衍生物, 不視為可被複選之項目, 故框選一律不選取連線
        const selConns = await evalVm(page, 'return vm.selectedConns.slice()')
        expectOk('E2E-028 框選不選取任何連線', selConns.length === 0, `selectedConns=${JSON.stringify(selConns)}`)
    }),

    //E2E-029/030 共用前置(setup 階段, 未走 UI): 注入宿主環境 CSS(user-select:text)與 dragstart/選取偵測器。
    //why: 症狀來自宿主端把節點文字設為可選; 本 demo 無此 CSS, 以 addStyleTag 重現宿主環境屬環境準備非 act。
    mkCase('E2E-029', 'textdrag-preselected', async (page) => {
        await page.addStyleTag({ content: '.vue-flow__node, .vue-flow__node * { user-select: text !important; -webkit-user-select: text !important; }' })
        await page.evaluate(() => {
            window.__dragstart = 0
            document.addEventListener('dragstart', () => {
                window.__dragstart++
            }, true)
        })
        //setup(未走 UI): 以 Range 預先選取節點 1 之 label 文字, 模擬「先前互動殘留之選取」——
        //修正後拖曳不再形成選取(E2E-030), 故此前置無法以真 UI 產生, 只能程式化建立最壞情境
        await page.evaluate(() => {
            const el = document.querySelector('.vue-flow__node[data-id="1"] .vue-flow__node-label')
            const r = document.createRange()
            r.selectNodeContents(el)
            const sel = window.getSelection()
            sel.removeAllRanges()
            sel.addRange(r)
        })
        const before = await getNode(page, '1')
        const lb = await (await page.$('.vue-flow__node[data-id="1"] .vue-flow__node-label')).boundingBox()
        //act(真滑鼠): 自選取文字中心按下並拖曳
        await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2)
        await page.mouse.down()
        await page.mouse.move(lb.x + lb.width / 2 + 80, lb.y + lb.height / 2 + 60, { steps: 10 })
        await page.mouse.up()
        await page.waitForTimeout(400)
        const after = await getNode(page, '1')
        //spec: 節點照常移動至目標位置(修正前僅移 8px 即凍結)
        expectOk('E2E-029 節點照常移動(位移=拖曳量)',
            after.position.x === before.position.x + 80 && after.position.y === before.position.y + 60,
            `before=${JSON.stringify(before.position)} after=${JSON.stringify(after.position)}`)
        //spec: 原生文字層 drag 不得接管
        const ds = await page.evaluate(() => window.__dragstart)
        expectOk('E2E-029 原生 dragstart 未觸發', ds === 0, `dragstart=${ds}`)
        await page.mouse.move(0, 0)
        const b2 = await nodeBox(page, '1')
        await shot(page, 'flow-E2E-029-textdrag-preselected', { clip: clipAround(b2, PAD) })
    }),

    mkCase('E2E-030', 'textdrag-no-selection-forms', async (page) => {
        await page.addStyleTag({ content: '.vue-flow__node, .vue-flow__node * { user-select: text !important; -webkit-user-select: text !important; }' })
        const before = await getNode(page, '1')
        const lb = await (await page.$('.vue-flow__node[data-id="1"] .vue-flow__node-label')).boundingBox()
        //act(真滑鼠): 無既有選取, 自文字中心按下並拖曳
        await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2)
        await page.mouse.down()
        await page.mouse.move(lb.x + lb.width / 2 + 80, lb.y + lb.height / 2 + 60, { steps: 10 })
        await page.mouse.up()
        await page.waitForTimeout(400)
        const after = await getNode(page, '1')
        //spec: 節點照常移動
        expectOk('E2E-030 節點照常移動(位移=拖曳量)',
            after.position.x === before.position.x + 80 && after.position.y === before.position.y + 60,
            `before=${JSON.stringify(before.position)} after=${JSON.stringify(after.position)}`)
        //spec: 拖曳過程不形成文字選取(殘留選取=下一次拖曳觸發 E2E-029 病徵之來源)
        const selText = await page.evaluate(() => String(window.getSelection()))
        expectOk('E2E-030 拖曳不形成文字選取', selText === '', `selection="${selText.slice(0, 30)}"`)
        await page.mouse.move(0, 0)
        const b2 = await nodeBox(page, '1')
        await shot(page, 'flow-E2E-030-textdrag-no-selection-forms', { clip: clipAround(b2, PAD) })
    }),

    mkCase('E2E-031', 'from-anchor-right', async (page) => {
        //前置確認: demo 連線 e1-2 未設方位(取 defConn 之 bottom)
        const pre = await evalVm(page, `const c = vm.conns.find(c => c.id === 'e1-2'); return { has: !!c, fromPosition: c && c.fromPosition }`)
        expectOk('E2E-031 前置: e1-2 存在且未設 fromPosition', pre.has && pre.fromPosition === undefined, `pre=${JSON.stringify(pre)}`)
        const dBefore = await getConnPathD(page, 'e1-2')
        const handleStyleBefore = await page.evaluate(() => document.querySelector('.vue-flow__node[data-id="1"] .vue-flow__handle[data-handle-position="bottom"]').getAttribute('style'))

        //act(真 UI): 雙擊連線 e1-2 之 label 直接開設定 popup → 展開 Path 群 → 於 From Anchor 下拉選 Right
        await openEdgeSettings(page, 'e1-2')
        await page.waitForTimeout(400)
        await openSettingsGroup(page, 'Path')
        await selectByClick(page, 'From Anchor', 'Right')
        await page.waitForTimeout(300)
        //改完值 popup 須仍開著(表單內控制項不得觸發 popup 關閉)
        expectOk('E2E-031 改下拉值後設定 popup 仍開著', (await getForms(page)).count === 1, `forms=${JSON.stringify(await getForms(page))}`)

        //spec: conn.fromPosition === 'right'
        const post = await evalVm(page, `const c = vm.conns.find(c => c.id === 'e1-2'); return c.fromPosition`)
        expectOk('E2E-031 conn.fromPosition 為 right', post === 'right', `fromPosition=${post}`)
        //spec: 該邊路徑 d 改變(出發端改自右側射出)
        const dAfter = await getConnPathD(page, 'e1-2')
        expectOk('E2E-031 該邊路徑改道', !!dBefore && !!dAfter && dBefore !== dAfter, `d 未改變`)
        //spec: 節點把手不動——四把手恆在, bottom 把手 inline style 不變
        const handles = await page.evaluate(() => [...document.querySelectorAll('.vue-flow__node[data-id="1"] .vue-flow__handle')].map(h => h.dataset.handlePosition).sort())
        expectOk('E2E-031 from 節點仍為四把手', JSON.stringify(handles) === JSON.stringify(['bottom', 'left', 'right', 'top']), `handles=${JSON.stringify(handles)}`)
        const handleStyleAfter = await page.evaluate(() => document.querySelector('.vue-flow__node[data-id="1"] .vue-flow__handle[data-handle-position="bottom"]').getAttribute('style'))
        expectOk('E2E-031 bottom 把手不搬移', handleStyleBefore === handleStyleAfter, `before=${handleStyleBefore} after=${handleStyleAfter}`)
        expectOk('E2E-031 發出 conn-settings-update', (await emitted(page)).includes('conn-settings-update'), 'no conn-settings-update')

        //關閉popup後拍節點與其出邊之區域
        await page.mouse.move(5, 5)
        await page.mouse.down()
        await page.mouse.up()
        await page.waitForTimeout(400)
        await page.mouse.move(0, 0)
        const b = await nodeBox(page, '1')
        await shot(page, 'flow-E2E-031-from-anchor-right', { clip: clipAround(b, PAD * 2) })
    }),

    mkCase('E2E-032', 'connect-feedback', async (page) => {
        //單一 case 之承接式 journey(拖線中各 hover 階段承接同一次按住不放之真實手勢, 無法乾淨 seed 中間點):
        //起手(節點2 bottom)→ hover 已有同向邊之節點8(duplicate)→ hover 自己節點(self)→ hover 合法節點9 → 於不可連處放開
        const n0 = await getConnsLen(page)
        const pre = await evalVm(page, `return vm.conns.some(c => c.from === '2' && c.to === '8')`)
        expectOk('E2E-032 前置: 已存在 2→8', pre === true, `pre=${pre}`)
        const q = (sel) => page.evaluate((s) => {
            const el = document.querySelector(s)
            if (!el) return null
            const cs = getComputedStyle(el)
            return {
                status: el.getAttribute('data-connect-status'),
                role: el.getAttribute('data-connect-role'),
                cursor: cs.cursor,
                opacity: cs.opacity,
            }
        }, sel)
        const lineClass = () => page.evaluate(() => {
            const p = document.querySelector('.vue-flow__connection-path')
            return p ? p.getAttribute('class') : null
        })
        const H = (id, side) => `.vue-flow__node[data-id="${id}"] .vue-flow__handle[data-handle-position="${side}"]`
        const box = async (sel) => (await page.$(sel)).boundingBox()

        //act(真滑鼠): 自節點2之 bottom 把手按住拉出
        const sb = await box(H('2', 'bottom'))
        await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2)
        await page.mouse.down()
        await page.mouse.move(sb.x + sb.width / 2 + 30, sb.y + sb.height / 2 + 30, { steps: 4 })
        await page.waitForTimeout(200)

        //spec: 出發把手標記 origin; 出發節點之其他三把手(自我連線)一律淡化 not-allowed, 不需 hover 判定
        const o = await q(H('2', 'bottom'))
        expectOk('E2E-032 出發把手標記 origin', !!o && o.role === 'origin', `o=${JSON.stringify(o)}`)
        for (const side of ['top', 'left', 'right']) {
            const dim = await q(H('2', side))
            expectOk(`E2E-032 出發節點 ${side} 把手淡化且 not-allowed`, !!dim && Number(dim.opacity) < 0.5 && dim.cursor === 'not-allowed', `dim=${JSON.stringify(dim)}`)
        }
        //spec: 他節點把手未 hover 時不淡化(四把手皆可為落點)
        const other = await q(H('9', 'top'))
        expectOk('E2E-032 他節點把手未 hover 不淡化', !!other && Number(other.opacity) === 1, `other=${JSON.stringify(other)}`)

        //spec: hover 已有同向邊之節點8把手 → invalid(duplicate; 紅 ring + not-allowed), 預覽線轉 danger
        const t8 = await box(H('8', 'top'))
        await page.mouse.move(t8.x + t8.width / 2, t8.y + t8.height / 2, { steps: 8 })
        await page.waitForTimeout(200)
        const inv = await q(H('8', 'top'))
        expectOk('E2E-032 hover 已有同向邊之節點 → invalid(duplicate)', !!inv && inv.status === 'invalid', `inv=${JSON.stringify(inv)}`)
        expectOk('E2E-032 invalid 落點游標 not-allowed', !!inv && inv.cursor === 'not-allowed', `cursor=${inv && inv.cursor}`)
        expectOk('E2E-032 預覽線標 invalid', String(await lineClass()).includes('vue-flow__connection-path--invalid'), `class=${await lineClass()}`)
        const b8 = await nodeBox(page, '8')
        await shot(page, 'flow-E2E-032-connect-feedback-invalid', { clip: clipAround(b8, PAD), parkMouse: false })

        //spec: 自己節點之把手亦為不可連(self), hover → invalid
        const t2 = await box(H('2', 'top'))
        await page.mouse.move(t2.x + t2.width / 2, t2.y + t2.height / 2, { steps: 8 })
        await page.waitForTimeout(200)
        const self = await q(H('2', 'top'))
        expectOk('E2E-032 hover 自己節點把手 → invalid(self)', !!self && self.status === 'invalid', `self=${JSON.stringify(self)}`)

        //spec: hover 合法他節點把手 → valid(主題藍 ring + crosshair), 預覽線轉 valid
        const t9 = await box(H('9', 'top'))
        await page.mouse.move(t9.x + t9.width / 2, t9.y + t9.height / 2, { steps: 8 })
        await page.waitForTimeout(200)
        const val = await q(H('9', 'top'))
        expectOk('E2E-032 hover 合法落點 → valid', !!val && val.status === 'valid', `val=${JSON.stringify(val)}`)
        expectOk('E2E-032 valid 落點游標 crosshair', !!val && val.cursor === 'crosshair', `cursor=${val && val.cursor}`)
        expectOk('E2E-032 預覽線標 valid', String(await lineClass()).includes('vue-flow__connection-path--valid'), `class=${await lineClass()}`)
        const b9 = await nodeBox(page, '9')
        await shot(page, 'flow-E2E-032-connect-feedback-valid', { clip: clipAround(b9, PAD), parkMouse: false })

        //spec: 於不可連落點(自己節點)放開 → 不建線; 手勢暫態(標記/根class)全清
        await page.mouse.move(t2.x + t2.width / 2, t2.y + t2.height / 2, { steps: 6 })
        await page.mouse.up()
        await page.waitForTimeout(400)
        const n1 = await getConnsLen(page)
        expectOk('E2E-032 於不可連落點放開不建線', n1 === n0, `conns ${n0} → ${n1}`)
        const marks = await page.evaluate(() => document.querySelectorAll('[data-connect-role], [data-connect-status], [data-connect-origin-node]').length)
        expectOk('E2E-032 放開後暫態標記全清', marks === 0, `marks=${marks}`)
        const rootCls = await page.evaluate(() => document.querySelector('[data-flow-id]').classList.contains('vue-flow--connecting'))
        expectOk('E2E-032 放開後根 connecting class 移除', rootCls === false, `has=${rootCls}`)
    }),

    mkCase('E2E-033', 'multiselect-mode', async (page) => {
        //宿主回報場景: 點a開popup → 按住Shift點b各部位反應不一致 → 裁定為統一複選模式
        await setSettingsTrigger(page, 'hover') //本 case 驗 hover 出現之齒輪於複選模式被隱藏
        await clickMenu(page, 'fitView') //節點5/6須同時在視窗內(節點6原始座標在視窗外, elementFromPoint會回null)
        await page.waitForTimeout(400)
        const getNodePopupState = (id) => evalVm(page, `
            const ws = (vm.$refs.nodeRenderer && vm.$refs.nodeRenderer.$refs.wrappers) || []
            const w = ws.find(c => c.node && c.node.id === arg)
            if (!w) return null
            return { infoPopupShow: w.infoPopupShow, settingsPopupShow: w.settingsPopupShow }
        `, id)
        const vis = (sel) => page.evaluate((s) => {
            const el = document.querySelector(s)
            if (!el) return null
            const cs = getComputedStyle(el)
            return { visibility: cs.visibility, opacity: cs.opacity, pointerEvents: cs.pointerEvents }
        }, sel)

        //act 1: 點節點5本體 → 單選 + 資訊popup開啟
        const b5 = await nodeBox(page, '5')
        await page.mouse.click(b5.x + b5.width / 2, b5.y + b5.height / 2)
        await page.waitForTimeout(500)
        const st0 = await getNodePopupState('5')
        expectOk('E2E-033 前置: 點節點5開啟資訊popup', !!st0 && st0.infoPopupShow === true, `st=${JSON.stringify(st0)}`)
        const sel0 = await getSelectedNodes(page)
        expectOk('E2E-033 前置: 節點5為單選', sel0.length === 1 && sel0[0] === '5', `sel=${JSON.stringify(sel0)}`)

        //act 2: 按住Shift → 進入複選模式
        await page.keyboard.down('Shift')
        await page.waitForTimeout(300)
        //spec: 已開之popup於進入模式時關閉
        const st1 = await getNodePopupState('5')
        expectOk('E2E-033 按住Shift: 已開popup關閉', !!st1 && st1.infoPopupShow === false, `st=${JSON.stringify(st1)}`)
        //spec: 全部節點統一隱藏——齒輪/四角縮放/連出入把手(滑鼠仍hover節點5, 該三者DOM存在但computed hidden)
        const vGear = await vis('.vue-flow__node[data-id="5"] .vue-flow__node-settings-anchor')
        expectOk('E2E-033 設定齒輪隱藏', !!vGear && vGear.visibility === 'hidden' && vGear.pointerEvents === 'none', `v=${JSON.stringify(vGear)}`)
        const vResize = await vis('.vue-flow__node[data-id="5"] .vue-flow__resize')
        expectOk('E2E-033 四角縮放把手隱藏', !!vResize && vResize.visibility === 'hidden', `v=${JSON.stringify(vResize)}`)
        const vHandle = await vis('.vue-flow__node[data-id="6"] .vue-flow__handle')
        expectOk('E2E-033 連出入把手隱藏(全部節點)', !!vHandle && vHandle.visibility === 'hidden' && vHandle.pointerEvents === 'none', `v=${JSON.stringify(vHandle)}`)
        //spec: 原把手位置之真實hit-test落到節點, 不落在把手(pointer-events:none)
        const hb = await (await page.$('.vue-flow__node[data-id="5"] .vue-flow__handle')).boundingBox()
        const hit = await page.evaluate(({ x, y }) => {
            const el = document.elementFromPoint(x, y)
            return { onHandle: !!(el && el.closest('.vue-flow__handle')), onNode: !!(el && el.closest('.vue-flow__node')) }
        }, { x: hb.x + hb.width / 2, y: hb.y + hb.height / 2 })
        expectOk('E2E-033 把手原位置hit-test不落在把手', hit.onHandle === false, `hit=${JSON.stringify(hit)}`)

        //act 3: Shift+點節點6本體 → toggle加入, 節點5之選取保留(宿主目標場景), 且不開popup
        const b6 = await nodeBox(page, '6')
        await page.mouse.click(b6.x + b6.width / 2, b6.y + b6.height / 2)
        await page.waitForTimeout(400)
        const sel1 = await getSelectedNodes(page)
        expectOk('E2E-033 Shift+點6: 5保留且6加入', sel1.includes('5') && sel1.includes('6'), `sel=${JSON.stringify(sel1)}`)
        const st6 = await getNodePopupState('6')
        expectOk('E2E-033 模式中點擊不開popup', !!st6 && st6.infoPopupShow === false && st6.settingsPopupShow === false, `st=${JSON.stringify(st6)}`)
        await shot(page, 'flow-E2E-033-multiselect-mode', { clip: await getCanvasClip(page), parkMouse: false })

        //act 4: 放開Shift → affordance恢復(hover節點5, 齒輪與把手重現)
        await page.keyboard.up('Shift')
        await page.mouse.move(b5.x + b5.width / 2, b5.y + b5.height / 2)
        await page.waitForTimeout(500)
        const vGear2 = await vis('.vue-flow__node[data-id="5"] .vue-flow__node-settings-anchor')
        expectOk('E2E-033 放開後齒輪恢復', !!vGear2 && vGear2.visibility === 'visible', `v=${JSON.stringify(vGear2)}`)
        const vHandle2 = await vis('.vue-flow__node[data-id="5"] .vue-flow__handle')
        expectOk('E2E-033 放開後把手恢復', !!vHandle2 && vHandle2.visibility === 'visible', `v=${JSON.stringify(vHandle2)}`)
    }),

    mkCase('E2E-034', 'any-side-origin', async (page) => {
        //承接式 journey: 自節點9之 left 把手按住 → hover 自己 top(self) → hover 節點2之 right(合法) → 放開建線 9→2
        //真實 user path: ①移入左側連接點看到 crosshair ②按住拖出 ③沿途看游標三態 ④於他節點右側連接點放開 ⑤看到新連線
        const n0 = await getConnsLen(page)
        const q = (sel) => page.evaluate((s) => {
            const el = document.querySelector(s)
            if (!el) return null
            const cs = getComputedStyle(el)
            return { status: el.getAttribute('data-connect-status'), role: el.getAttribute('data-connect-role'), cursor: cs.cursor, opacity: cs.opacity }
        }, sel)
        const H = (id, side) => `.vue-flow__node[data-id="${id}"] .vue-flow__handle[data-handle-position="${side}"]`
        const box = async (sel) => (await page.$(sel)).boundingBox()

        //spec: 靜止時任一邊把手游標 crosshair(四把手皆可出發)
        const lb = await box(H('9', 'left'))
        await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2)
        await page.waitForTimeout(150)
        const idle = await q(H('9', 'left'))
        expectOk('E2E-034 左側把手靜止游標 crosshair', !!idle && idle.cursor === 'crosshair', `cursor=${idle && idle.cursor}`)

        //act: 自左側把手按住拉出
        await page.mouse.down()
        await page.mouse.move(lb.x + lb.width / 2 - 30, lb.y + lb.height / 2 - 30, { steps: 4 })
        await page.waitForTimeout(200)
        const originNode = await page.evaluate(() => {
            const n = document.querySelector('.vue-flow__node[data-connect-origin-node]')
            return n ? n.getAttribute('data-id') : null
        })
        expectOk('E2E-034 出發節點標記 origin-node', originNode === '9', `originNode=${originNode}`)
        const o = await q(H('9', 'left'))
        expectOk('E2E-034 出發把手標記 origin', !!o && o.role === 'origin', `o=${JSON.stringify(o)}`)
        for (const side of ['top', 'right', 'bottom']) {
            const dim = await q(H('9', side))
            expectOk(`E2E-034 自己節點 ${side} 把手淡化且 not-allowed`, !!dim && Number(dim.opacity) < 0.5 && dim.cursor === 'not-allowed', `dim=${JSON.stringify(dim)}`)
        }

        //spec: hover 自己節點 top → invalid(self)
        const t9 = await box(H('9', 'top'))
        await page.mouse.move(t9.x + t9.width / 2, t9.y + t9.height / 2, { steps: 8 })
        await page.waitForTimeout(200)
        const self = await q(H('9', 'top'))
        expectOk('E2E-034 hover 自己 top → invalid', !!self && self.status === 'invalid' && self.cursor === 'not-allowed', `self=${JSON.stringify(self)}`)
        const b9 = await nodeBox(page, '9')
        await shot(page, 'flow-E2E-034-any-side-origin-invalid', { clip: clipAround(b9, PAD), parkMouse: false })

        //spec: hover 他節點 right → valid + crosshair
        const r2 = await box(H('2', 'right'))
        await page.mouse.move(r2.x + r2.width / 2, r2.y + r2.height / 2, { steps: 8 })
        await page.waitForTimeout(200)
        const val = await q(H('2', 'right'))
        expectOk('E2E-034 hover 他節點 right → valid + crosshair', !!val && val.status === 'valid' && val.cursor === 'crosshair', `val=${JSON.stringify(val)}`)
        const b2 = await nodeBox(page, '2')
        await shot(page, 'flow-E2E-034-any-side-origin-valid', { clip: clipAround(b2, PAD), parkMouse: false })

        //spec: 放開 → 建立 9→2, fromPosition=left / toPosition=right, 發 update:conns
        await page.mouse.up()
        await page.waitForTimeout(400)
        const n1 = await getConnsLen(page)
        expectOk('E2E-034 放開建立連線', n1 === n0 + 1, `conns ${n0} → ${n1}`)
        const last = await evalVm(page, 'return JSON.parse(JSON.stringify(vm.conns[vm.conns.length - 1]))')
        expectOk('E2E-034 新連線 from=出發節點 to=落點節點', !!last && last.from === '9' && last.to === '2', `last=${JSON.stringify(last)}`)
        expectOk('E2E-034 新連線方位為兩把手所在邊', !!last && last.fromPosition === 'left' && last.toPosition === 'right', `last=${JSON.stringify(last)}`)
        expectOk('E2E-034 發出 update:conns', (await emitted(page)).includes('update:conns'), 'no update:conns')
        const after = await page.evaluate(() => ({
            originNode: !!document.querySelector('[data-connect-origin-node]'),
            marks: document.querySelectorAll('[data-connect-role], [data-connect-status]').length,
        }))
        expectOk('E2E-034 放開後暫態標記全清', after.originNode === false && after.marks === 0, `after=${JSON.stringify(after)}`)
    }),

    mkCase('E2E-035', 'gesture-popup', async (page) => {
        //真實 user path: ①點節點1看到資訊 popup ②自節點2連出點按住拉線 → popup 該關 ③放開 ④再點節點1開 popup ⑤按住節點2四角縮放 → popup 該關
        //⑥放開 ⑦拖節點1經過節點2 → 節點2不得亮起齒輪/四角/陰影 ⑧放開後 hover 節點2恢復
        await setSettingsTrigger(page, 'hover') //本 case 驗手勢中非擁有者之 hover 齒輪抑制
        const popupOpen = (id) => evalVm(page, `
            const ws = vm.$refs.nodeRenderer.$refs.wrappers
            const w = ws.find(c => c.node.id === arg)
            return w ? w.infoPopupShow : null
        `, id)
        const b1 = await nodeBox(page, '1')
        await page.mouse.click(b1.x + b1.width / 2, b1.y + b1.height / 2)
        await page.waitForTimeout(400)
        expectOk('E2E-035 前置: 節點1 資訊 popup 已開', (await popupOpen('1')) === true, `open=${await popupOpen('1')}`)

        const src2 = await (await page.$('.vue-flow__node[data-id="2"] .vue-flow__handle[data-handle-position="bottom"]')).boundingBox()
        await page.mouse.move(src2.x + src2.width / 2, src2.y + src2.height / 2)
        await page.mouse.down()
        await page.mouse.move(src2.x + 40, src2.y + 40, { steps: 4 })
        await page.waitForTimeout(200)
        expectOk('E2E-035 自 B 把手拉線 → A popup 關閉', (await popupOpen('1')) === false, `open=${await popupOpen('1')}`)
        await page.mouse.up()
        await page.waitForTimeout(300)

        await page.mouse.click(b1.x + b1.width / 2, b1.y + b1.height / 2)
        await page.waitForTimeout(400)
        expectOk('E2E-035 前置: 節點1 popup 再開', (await popupOpen('1')) === true, `open=${await popupOpen('1')}`)
        const b2 = await nodeBox(page, '2')
        await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2)
        await page.waitForTimeout(300)
        const rb = await (await page.$('.vue-flow__node[data-id="2"] .vue-flow__resize--bottom-right')).boundingBox()
        await page.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2)
        await page.mouse.down()
        await page.mouse.move(rb.x + 20, rb.y + 20, { steps: 4 })
        await page.waitForTimeout(200)
        expectOk('E2E-035 按 B 四角縮放 → A popup 關閉', (await popupOpen('1')) === false, `open=${await popupOpen('1')}`)
        await page.mouse.up()
        await page.waitForTimeout(300)

        //拖曳 A 經過 B: B 之 hover affordance 抑制
        await page.mouse.move(0, 0)
        await page.waitForTimeout(300)
        const b1b = await nodeBox(page, '1')
        const b2b = await nodeBox(page, '2')
        await page.mouse.move(b1b.x + b1b.width / 2, b1b.y + b1b.height / 2)
        await page.mouse.down()
        //落點取 B 中心偏右下(仍在 B 內): 兩節點同尺寸且 B 於 DOM 較後(繪於上層), 正中疊放會把被拖之 A 完全遮住, 截圖看不出拖曳
        await page.mouse.move(b2b.x + b2b.width / 2 + 30, b2b.y + b2b.height / 2 + 12, { steps: 12 })
        await page.waitForTimeout(300)
        const during = await page.evaluate(() => {
            const n = document.querySelector('.vue-flow__node[data-id="2"]')
            const gear = n.querySelector('.vue-flow__node-settings-anchor')
            const rs = n.querySelector('.vue-flow__resize-group')
            return {
                gearOpacity: gear ? getComputedStyle(gear).opacity : 'none',
                resizeOpacity: rs ? getComputedStyle(rs).opacity : 'none',
                shadow: getComputedStyle(n).boxShadow,
                gesturing: document.querySelector('[data-flow-id]').classList.contains('vue-flow--gesturing'),
            }
        })
        expectOk('E2E-035 拖曳中根 class gesturing', during.gesturing === true, `d=${JSON.stringify(during)}`)
        expectOk('E2E-035 拖曳經過 B: 齒輪不現', during.gearOpacity === 'none' || Number(during.gearOpacity) === 0, `d=${JSON.stringify(during)}`)
        expectOk('E2E-035 拖曳經過 B: 四角不現', during.resizeOpacity === 'none' || Number(during.resizeOpacity) === 0, `d=${JSON.stringify(during)}`)
        expectOk('E2E-035 拖曳經過 B: 無 hover 陰影', during.shadow === 'none', `d=${JSON.stringify(during)}`)
        //spec(契約 §5): 非建線手勢中把手游標 default(不承諾可出發)
        const hCursor = await page.evaluate(() => {
            const h = document.querySelector('.vue-flow__node[data-id="2"] .vue-flow__handle')
            return h ? getComputedStyle(h).cursor : 'none'
        })
        expectOk('E2E-035 拖曳中把手游標 default', hCursor === 'default', `cursor=${hCursor}`)
        await shot(page, 'flow-E2E-035-drag-no-hover-pollution', { clip: clipAround(b2b, PAD * 2), parkMouse: false })
        await page.mouse.up()
        await page.waitForTimeout(400)
        //放開後 hover B 恢復
        await page.mouse.move(0, 0)
        await page.waitForTimeout(300)
        const b2c = await nodeBox(page, '2')
        await page.mouse.move(b2c.x + b2c.width / 2, b2c.y + 6)
        await page.waitForTimeout(500)
        const afterHover = await page.evaluate(() => {
            const gear = document.querySelector('.vue-flow__node[data-id="2"] .vue-flow__node-settings-anchor')
            return gear ? getComputedStyle(gear).opacity : 'none'
        })
        expectOk('E2E-035 放開後 hover B 齒輪恢復', Number(afterHover) === 1, `opacity=${afterHover}`)
    }),

    mkCase('E2E-036', 'bidirectional-arrows', async (page) => {
        //真實 user path: ①看到 e3-5 兩端箭頭(線式 start / 實心橘 end) ②開該連線齒輪 ③展開 Arrows 群 ④改 From Marker=Arrow Closed、To Marker Size=20 ⑤看到箭頭更新
        await clickMenu(page, 'fitView')
        await page.waitForTimeout(400)
        const markerState = () => page.evaluate(() => {
            const path = document.querySelector('.vue-flow__edge[data-id="e3-5"] path[marker-end]')
            if (!path) return null
            const ref = (attr) => {
                const v = path.getAttribute(attr)
                const m = v && v.match(/^url\(#(.+)\)$/)
                const el = m ? document.getElementById(m[1]) : null
                if (!el) return { url: v, found: false }
                const p = el.querySelector('path')
                return { url: v, found: true, width: el.getAttribute('markerWidth'), units: el.getAttribute('markerUnits'), fill: p.getAttribute('fill'), d: p.getAttribute('d') }
            }
            return { start: ref('marker-start'), end: ref('marker-end') }
        })
        const s0 = await markerState()
        expectOk('E2E-036 兩端皆引用存在之 marker', !!s0 && s0.start.found && s0.end.found, `s0=${JSON.stringify(s0)}`)
        expectOk('E2E-036 start 為線式(fill none)', !!s0 && s0.start.fill === 'none' && !/z$/i.test(s0.start.d), `start=${JSON.stringify(s0 && s0.start)}`)
        expectOk('E2E-036 end 為實心 #ffa500、size 14、userSpaceOnUse', !!s0 && s0.end.fill === '#ffa500' && s0.end.width === '14' && s0.end.units === 'userSpaceOnUse' && /z$/i.test(s0.end.d), `end=${JSON.stringify(s0 && s0.end)}`)
        const pb = await (await page.$('.vue-flow__edge[data-id="e3-5"] path[marker-end]')).boundingBox()
        await page.mouse.move(0, 0)
        await shot(page, 'flow-E2E-036-bidirectional-arrows-initial', { clip: clipAround(pb, PAD) })

        //act(真 UI): 雙擊 label 直接開設定 popup → 展開 Arrows 群 → 改 From Marker / To Marker Size
        await openEdgeSettings(page, 'e3-5')
        await page.waitForTimeout(400)
        await openSettingsGroup(page, 'Arrows')
        await selectByClick(page, 'From Marker', 'Arrow Closed')
        //改 marker 後 popup 須仍開著 —— 「切換 From/To Marker 導致 popup 消失」是實際回報過的缺陷,
        //故此處明確斷言而非只靠「後續還能操作」隱含驗證
        expectOk('E2E-036 改 From Marker 後設定 popup 仍開著', (await getForms(page)).count === 1, `forms=${JSON.stringify(await getForms(page))}`)
        const sizeInput = page.locator('.vue-flow__settings-form label:has-text("To Marker Size") input')
        await sizeInput.click()
        await page.waitForFunction(() => document.activeElement && document.activeElement.tagName === 'INPUT')
        await page.keyboard.press('End')
        await page.keyboard.press('Backspace')
        await page.keyboard.press('Backspace')
        await page.keyboard.insertText('20')
        await page.waitForTimeout(400)

        const data = await evalVm(page, `const c = vm.conns.find(c => c.id === 'e3-5'); return { markerFrom: c.markerFrom, markerToSize: c.markerToSize }`)
        expectOk('E2E-036 conn 資料更新', data.markerFrom === 'arrowclosed' && data.markerToSize === 20, `data=${JSON.stringify(data)}`)
        const s1 = await markerState()
        expectOk('E2E-036 start 改為實心', !!s1 && s1.start.found && /z$/i.test(s1.start.d) && s1.start.fill !== 'none', `start=${JSON.stringify(s1 && s1.start)}`)
        expectOk('E2E-036 end size 改為 20', !!s1 && s1.end.found && s1.end.width === '20', `end=${JSON.stringify(s1 && s1.end)}`)
        expectOk('E2E-036 發出 conn-settings-update', (await emitted(page)).includes('conn-settings-update'), 'no conn-settings-update')

        //關閉 popup 後拍該邊區域
        await page.mouse.move(5, 5)
        await page.mouse.down()
        await page.mouse.up()
        await page.waitForTimeout(400)
        await page.mouse.move(0, 0)
        const pb2 = await (await page.$('.vue-flow__edge[data-id="e3-5"] path[marker-end]')).boundingBox()
        await shot(page, 'flow-E2E-036-bidirectional-arrows-edited', { clip: clipAround(pb2, PAD) })
    }),

    mkCase('E2E-037', 'settings-trigger', async (page) => {
        //真實 user path: ①移入節點看不到齒輪 ②雙擊節點 → 設定 popup 直接開啟(無齒輪 icon) ③點空白 → 關閉 ④雙擊連線 label → 連線設定 popup
        //⑤click 模式: 單擊即開 ⑥hover 模式: 移入出齒輪(既有行為)
        await centerOnNode(page, '2')
        await page.waitForTimeout(300)
        const gearVisible = (sel) => page.evaluate((s) => {
            const el = document.querySelector(s)
            if (!el) return null
            const cs = getComputedStyle(el)
            return { visibility: cs.visibility, pointerEvents: cs.pointerEvents }
        }, sel)
        const NG = '.vue-flow__node[data-id="2"] .vue-flow__node-settings'
        //spec: 預設 dblclick, hover 不出齒輪
        const b = await hoverNode(page, '2')
        expectOk('E2E-037 預設 hover 無齒輪', (await gearVisible(NG)) === null, 'gear present on hover')
        //spec: 雙擊 → 設定 popup 直接開啟, 齒輪 icon 不可見
        await page.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 2)
        await page.waitForTimeout(500)
        const f1 = await getForms(page)
        expectOk('E2E-037 雙擊後節點設定表單開啟', f1.count === 1 && f1.hasNodeForm === true, `forms=${JSON.stringify(f1)}`)
        const g1 = await gearVisible(NG)
        expectOk('E2E-037 齒輪 icon 不可見', !g1 || g1.visibility === 'hidden', `gear=${JSON.stringify(g1)}`)
        const selN = await getSelectedNodes(page)
        expectOk('E2E-037 該節點為唯一選取', selN.length === 1 && selN[0] === '2', `sel=${JSON.stringify(selN)}`)
        await shot(page, 'flow-E2E-037-settings-trigger-node', { parkMouse: false })
        //點空白 → 關閉
        const bp = await blankPoint(page)
        await page.mouse.click(bp.x, bp.y)
        await page.waitForTimeout(400)
        expectOk('E2E-037 點空白後表單關閉', (await getForms(page)).count === 0, 'form still open')
        //連線: 雙擊 label → 連線設定 popup
        await openEdgeSettings(page, 'e1-2')
        await page.waitForTimeout(400)
        const f2 = await getForms(page)
        expectOk('E2E-037 雙擊連線 label 後連線設定表單開啟', f2.count === 1 && f2.hasNodeForm === false, `forms=${JSON.stringify(f2)}`)
        const eg = await gearVisible('.vue-flow__edge[data-id="e1-2"] .vue-flow__edge-settings')
        expectOk('E2E-037 連線齒輪 icon 不可見', !eg || eg.visibility === 'hidden', `gear=${JSON.stringify(eg)}`)
        await shot(page, 'flow-E2E-037-settings-trigger-edge', { parkMouse: false })
        await page.mouse.click(bp.x, bp.y)
        await page.waitForTimeout(300)
        //click 模式: 單擊即開設定(資訊 popup 讓位)
        await setSettingsTrigger(page, 'click')
        await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
        await page.waitForTimeout(500)
        const f3 = await getForms(page)
        expectOk('E2E-037 click 模式單擊開設定表單', f3.count === 1 && f3.hasNodeForm === true, `forms=${JSON.stringify(f3)}`)
        await page.mouse.click(bp.x, bp.y)
        await page.waitForTimeout(300)
        //hover 模式: 移入出齒輪、移出收
        await setSettingsTrigger(page, 'hover')
        await hoverNode(page, '2')
        const hg = await gearVisible(NG)
        expectOk('E2E-037 hover 模式移入出齒輪', !!hg && hg.visibility === 'visible', `gear=${JSON.stringify(hg)}`)
        await page.mouse.move(0, 0)
        await page.waitForTimeout(400)
        expectOk('E2E-037 hover 模式移出收齒輪', (await gearVisible(NG)) === null, 'gear persisted in hover mode')
        //spec: 連線 label 兩側空白不可點(無透明 hover 區): 點 label 右側 25px 不選取該連線
        await page.mouse.click(bp.x, bp.y)
        await page.waitForTimeout(300)
        const lb = await (await page.$('.vue-flow__edge[data-id="e1-2"] .vue-flow__edge-label')).boundingBox()
        await page.mouse.click(lb.x + lb.width + 25, lb.y + lb.height / 2)
        await page.waitForTimeout(300)
        const selC = await evalVm(page, 'return vm.selectedConns.slice()')
        expectOk('E2E-037 label 兩側空白不可點', selC.length === 0, `selectedConns=${JSON.stringify(selC)}`)
    }),

    mkCase('E2E-038', 'init-fit', async (page) => {
        //spec: 預設 fitViewOnInit —— 首幀隱藏量測 → fit → 顯示 → init; 使用者不會看到 fit 前之一幀
        const frames = await page.evaluate(() => window.__initFrames)
        const visible = frames.filter(f => f.visibility === 'visible')
        const transforms = [...new Set(visible.map(f => f.transform))]
        expectOk('E2E-038 可見期間 viewport transform 唯一(無 pre-fit 幀)', visible.length > 0 && transforms.length === 1, `transforms=${JSON.stringify(transforms)} frames=${frames.length}`)
        expectOk('E2E-038 可見之第一幀已非原點視口', !!visible[0] && !/scale\(1\)$/.test(visible[0].transform) && !visible[0].pending, `first=${JSON.stringify(visible[0])}`)
        expectOk('E2E-038 pending 期間不可見', frames.every(f => !f.pending || f.visibility === 'hidden'), 'pending frame was visible')
        //viewport = computeFitView(可見節點包絡, 容器, padding=50, maxZoom=zoomMax)
        const st = await evalVm(page, `
            const rect = vm.$refs.canvas.getContainerRect()
            return { viewport: { ...vm.viewport }, nodes: JSON.parse(JSON.stringify(vm.nodes)), internals: JSON.parse(JSON.stringify(Object.fromEntries(vm.nodeInternals))),
                defNode: JSON.parse(JSON.stringify(vm.defNode)), container: { width: rect.width, height: rect.height }, zoomMax: vm.zoomMax,
                pending: vm.viewPending, hasPendingClass: vm.$el.classList.contains('vue-flow--pending') }
        `)
        //padding = 預設 50(CSS 像素, 不為選單讓位)
        const exp = computeFitView(nodesBounds(st.nodes, st.internals, st.defNode), st.container, { padding: 50, maxZoom: st.zoomMax })
        const near = (a, b) => Math.abs(a - b) < 1e-6
        expectOk('E2E-038 viewport 等於 fit 計算結果', !!exp && near(st.viewport.zoom, exp.zoom) && near(st.viewport.x, exp.x) && near(st.viewport.y, exp.y), `vp=${JSON.stringify(st.viewport)} exp=${JSON.stringify(exp)}`)
        expectOk('E2E-038 初始化完成後無 pending', st.pending === false && st.hasPendingClass === false, `pending=${st.pending} class=${st.hasPendingClass}`)
        //全部節點落在畫布內
        const inside = await page.evaluate(() => {
            const c = document.querySelector('.vue-flow').getBoundingClientRect()
            return [...document.querySelectorAll('.vue-flow__node')].every(n => {
                const r = n.getBoundingClientRect()
                return r.left >= c.left && r.top >= c.top && r.right <= c.right && r.bottom <= c.bottom
            })
        })
        expectOk('E2E-038 全部節點落在畫布內', inside === true, 'some node outside canvas')
        await shot(page, 'flow-E2E-038-init-fit', { clip: await getCanvasClip(page) })
    }, { rawInit: true }),

    mkCase('E2E-039', 'canvas-resize', async (page) => {
        //spec: opt.width/height 變更 → 舊圖台中心之內容於新圖台仍居中(zoom 不變), 發 resize 事件(payload 含新舊尺寸與 viewport)
        //setup: 節點 1 置中(其中心即圖台中心之內容)
        await centerOnNode(page, '1')
        await evalVm(page, 'window.__rs = []; vm.$on("resize", (p) => window.__rs.push(p)); return true')
        const nodeCenter = async () => {
            const b = await (await page.$('.vue-flow__node[data-id="1"]')).boundingBox()
            return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
        }
        const canvasCenter = async () => {
            const r = await getContainerRect(page)
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
        }
        const vp0 = await getViewport(page)
        //act: 真實點擊 demo 之「set width to 300」
        await page.locator('button', { hasText: 'set width to 300' }).click()
        await page.waitForTimeout(300)
        let nc = await nodeCenter()
        let cc = await canvasCenter()
        expectOk('E2E-039 變寬後節點 1 中心仍在圖台中心', Math.abs(nc.x - cc.x) < 1.5 && Math.abs(nc.y - cc.y) < 1.5, `node=${JSON.stringify(nc)} canvas=${JSON.stringify(cc)}`)
        const vp1 = await getViewport(page)
        expectOk('E2E-039 zoom 不變', vp1.zoom === vp0.zoom, `zoom ${vp0.zoom} → ${vp1.zoom}`)
        //act: 真實點擊「set height to 300」
        await page.locator('button', { hasText: 'set height to 300' }).click()
        await page.waitForTimeout(300)
        nc = await nodeCenter()
        cc = await canvasCenter()
        expectOk('E2E-039 變高後節點 1 中心仍在圖台中心', Math.abs(nc.x - cc.x) < 1.5 && Math.abs(nc.y - cc.y) < 1.5, `node=${JSON.stringify(nc)} canvas=${JSON.stringify(cc)}`)
        const rs = await page.evaluate(() => window.__rs)
        expectOk('E2E-039 resize 事件兩次且 payload 完整', rs.length === 2 && rs[0].width === 300 && rs[0].oldWidth === 800 && rs[1].height === 300 && rs[1].oldHeight === 600 && typeof rs[1].viewport.x === 'number', `rs=${JSON.stringify(rs)}`)
        const rect = await getContainerRect(page)
        expectOk('E2E-039 容器尺寸已為 300×300', Math.round(rect.width) === 300 && Math.round(rect.height) === 300, `rect=${rect.width}x${rect.height}`)
        await shot(page, 'flow-E2E-039-canvas-resize', { clip: await getCanvasClip(page) })
    }),

    mkCase('E2E-040', 'fit-padding', async (page) => {
        //spec: fit 留白由 fitViewPadding 全權決定(CSS 像素): 預設 50 使預設工具區(右緣 40px)不遮節點且有間隙;
        //      0 = 貼邊, 節點可進入工具區底下(明確選擇, 不自動讓位——同 Leaflet/OpenLayers/React Flow)
        //setup(非 act): 塞入寬受限網格(2920×1544 vs 容器 800×600), 受限軸(左右)之邊距恰為 padding
        await evalVm(page, `
            const ns = []
            for (let r = 0; r < 6; r++) for (let c = 0; c < 8; c++) {
                ns.push({ id: 'g' + (r * 8 + c), name: 'N', position: { x: c * 400, y: r * 300 }, width: 120, height: 44 })
            }
            vm.opt.nodes = ns
            vm.opt.conns = []
            return true
        `)
        await page.waitForTimeout(400)
        const measure = () => page.evaluate(() => {
            const c = document.querySelector('.vue-flow').getBoundingClientRect()
            const p = document.querySelector('.vue-flow__panel').getBoundingClientRect()
            let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity
            let hit = 0
            for (const n of document.querySelectorAll('.vue-flow__node')) {
                const b = n.getBoundingClientRect()
                minX = Math.min(minX, b.left); minY = Math.min(minY, b.top)
                maxX = Math.max(maxX, b.right); maxY = Math.max(maxY, b.bottom)
                if (b.left < p.right && b.right > p.left && b.top < p.bottom && b.bottom > p.top) hit++
            }
            return {
                hit,
                panelRight: p.right - c.left,
                margins: { left: minX - c.left, top: minY - c.top, right: c.right - maxX, bottom: c.bottom - maxY },
            }
        })
        //act: 真實點擊工具區之 fitView 鈕(自上而下第 4 個, 各鈕等高) → 預設 padding 50
        await clickMenu(page, 'fitView')
        await page.waitForTimeout(500)
        let geo = await measure()
        expectOk('E2E-040 預設 50: 無任何節點被工具區遮蔽', geo.hit === 0, `overlapped=${geo.hit} margins=${JSON.stringify(geo.margins)}`)
        expectOk('E2E-040 預設 50: 受限軸兩側邊距皆為 50', Math.abs(geo.margins.left - 50) < 1 && Math.abs(geo.margins.right - 50) < 1, `margins=${JSON.stringify(geo.margins)}`)
        expectOk('E2E-040 預設 50: 節點與工具區有間隙', geo.margins.left - geo.panelRight > 5, `gap=${geo.margins.left - geo.panelRight}`)
        //CSS 像素語義: 邊距不隨 zoom 縮水(舊畫布座標語義於此 zoom≈0.24 會縮成 ~12px)
        expectOk('E2E-040 邊距不隨 zoom 縮水', geo.margins.right > 40, `right=${geo.margins.right}`)
        await shot(page, 'flow-E2E-040-fit-padding', { clip: await getCanvasClip(page) })
        //setup(非 act): 改 fitViewPadding=0 → act: 再真實點擊 fitView 鈕 → 貼邊
        await evalVm(page, `vm.$set(vm.opt, 'fitViewPadding', 0); return true`)
        await page.waitForTimeout(200)
        await clickMenu(page, 'fitView')
        await page.waitForTimeout(500)
        geo = await measure()
        expectOk('E2E-040 padding 0: 受限軸貼邊(邊距 0)', Math.abs(geo.margins.left) < 1 && Math.abs(geo.margins.right) < 1, `margins=${JSON.stringify(geo.margins)}`)
        expectOk('E2E-040 padding 0: 節點可進入工具區下(明確選擇, 不自動讓位)', geo.hit >= 1, `overlapped=${geo.hit}`)
    }),

    mkCase('E2E-041', 'settings-groups', async (page) => {
        //spec 契約 §11: 屬性分為可顯隱之群; 三角形朝右=收合 / 朝下=展開; 各群獨立顯隱; 展開/收合不改 popup 寬度
        //真實 user path: ①雙擊節點開設定 popup ②只看到 Basic 展開 ③點 Appearance 標題文字展開 ④Basic 仍開著 ⑤再點一次收合
        await centerOnNode(page, '1')
        await page.waitForTimeout(300)
        await openNodeSettings(page, '1')
        await page.waitForTimeout(400)

        const s0 = await settingsGroupState(page)
        expectOk('E2E-041 節點表單群標題與順序',
            !!s0 && JSON.stringify(s0.groups.map(g => g.title)) === JSON.stringify(['Basic', 'Appearance', 'Text', 'Advanced']),
            `titles=${JSON.stringify(s0 && s0.groups.map(g => g.title))}`)
        expectOk('E2E-041 預設僅 Basic 展開',
            !!s0 && s0.groups.filter(g => g.expanded).length === 1 && s0.groups[0].expanded === true,
            `expanded=${JSON.stringify(s0 && s0.groups.map(g => g.expanded))}`)
        //三角形朝向即狀態: 展開者帶 --open(CSS 轉 90 度朝下), 收合者不帶(朝右)
        expectOk('E2E-041 三角形朝向與展開態一致',
            !!s0 && s0.groups.every(g => g.caretOpen === g.expanded),
            `caret=${JSON.stringify(s0 && s0.groups.map(g => [g.title, g.caretOpen, g.expanded]))}`)
        //以 computed transform 驗真正的朝向(不只驗 class): 收合為未旋轉, 展開為 rotate(90deg) 之矩陣
        const upright = (t) => t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)'
        const rot90 = (t) => /^matrix\(-?0(\.\d+)?, 1, -1, -?0(\.\d+)?, 0, 0\)$/.test(t)
        expectOk('E2E-041 三角形實際旋轉: 收合未旋轉、展開轉 90 度',
            !!s0 && s0.groups.every(g => (g.expanded ? rot90(g.caretTransform) : upright(g.caretTransform))),
            `transforms=${JSON.stringify(s0 && s0.groups.map(g => [g.title, g.expanded, g.caretTransform]))}`)
        //APG accordion 之結構要求(標題按鈕包在 role="heading" 且帶 aria-level)
        expectOk('E2E-041 每群標題皆為帶 aria-level 之 heading',
            !!s0 && s0.groups.every(g => g.headingLevel === '3'),
            `levels=${JSON.stringify(s0 && s0.groups.map(g => [g.title, g.headingLevel]))}`)
        //三角形為狀態指示圖示: WCAG 2.2 §1.4.11 要求對「相鄰色」≥3:1。三角形坐在標題底色上而非白底,
        //#666 對淺色主題之標題底色為 5.04:1; 先前的 #888 僅 3.11:1(當時記載的 3.55:1 是誤以白底計算)。
        //此契約 pixel baseline 抓不到(一階色差落在 pixelmatch threshold 內), 故必須有語意斷言。
        expectOk('E2E-041 三角形色階以相鄰色計算且餘裕充足(#666)',
            !!s0 && s0.groups.every(g => g.caretColor === 'rgb(102, 102, 102)'),
            `colors=${JSON.stringify(s0 && s0.groups.map(g => [g.title, g.caretColor]))}`)
        //群標題與欄位之視覺分區: 標題列有底色、高度為契約(min-height 而非內容偶然撐出)
        expectOk('E2E-041 群標題列底色為可隨主題走之疊加色', s0 && s0.headBg === 'rgba(0, 0, 0, 0.06)', `headBg=${s0 && s0.headBg}`)
        expectOk('E2E-041 群標題列高度為契約 min-height:27px', s0 && s0.headMinHeight === '27px', `minHeight=${s0 && s0.headMinHeight}`)
        expectOk('E2E-041 群標題列明顯高於欄位列',
            !!s0 && s0.headHeight >= s0.labelHeight + 5,
            `head=${s0 && s0.headHeight} label=${s0 && s0.labelHeight}`)
        //full-bleed: 「每一個」標題底色都貼齊 popup 左右邊緣, 且不留圓角(圓角是浮起元素的語彙, 與 full-bleed 相斥)
        expectOk('E2E-041 每個群標題列皆 full-bleed 貼齊 popup 左右邊緣',
            !!s0 && s0.headInsets.length === s0.groups.length && s0.headInsets.every(([l, r]) => Math.abs(l) < 0.6 && Math.abs(r) < 0.6),
            `insets=${JSON.stringify(s0 && s0.headInsets)}`)
        expectOk('E2E-041 貼齊邊緣者不留圓角', s0 && s0.headRadius === '0px', `radius=${s0 && s0.headRadius}`)
        //標題文字與欄位標籤同一條垂直線(標題列以負 margin full-bleed 後再補回同值 padding 之目的)
        expectOk('E2E-041 標題文字與欄位標籤左緣對齊',
            !!s0 && Math.abs(s0.titleLeft - s0.labelLeft) < 0.6,
            `title=${s0 && s0.titleLeft} label=${s0 && s0.labelLeft}`)
        //字級單一來源: label 與控制項繼承表單 root, opt.settingsPopupTextFontSize 才會真正生效
        expectOk('E2E-041 label 與控制項字級繼承表單 root',
            !!s0 && s0.labelFontSize === s0.rootFontSize && s0.controlFontSize === s0.rootFontSize,
            `root=${s0 && s0.rootFontSize} label=${s0 && s0.labelFontSize} control=${s0 && s0.controlFontSize}`)
        //表單高度上限(opt.settingsPopupMaxHeight, 預設 400px)與水平溢位
        expectOk('E2E-041 表單套用高度上限 400px 且可捲動',
            !!s0 && s0.maxHeight === '400px' && s0.overflowY === 'auto',
            `maxHeight=${s0 && s0.maxHeight} overflowY=${s0 && s0.overflowY}`)
        expectOk('E2E-041 表單不產生水平捲動',
            !!s0 && s0.overflowX === 'hidden' && s0.hScroll === false,
            `overflowX=${s0 && s0.overflowX} hScroll=${s0 && s0.hScroll}`)
        //收合群之欄位真的看不到(visibility:hidden → offsetParent 為 null)
        expectOk('E2E-041 收合群之欄位不可見, 展開群之欄位可見',
            !!s0 && s0.groups.every(g => g.fieldVisible === g.expanded) && s0.groups.every(g => g.panelClosed === !g.expanded),
            `fields=${JSON.stringify(s0 && s0.groups.map(g => [g.title, g.fieldVisible]))}`)
        //刪除鈕不歸入任何群, 且恆為表單最後一列
        expectOk('E2E-041 刪除區在群組之外且位於表單底部',
            !!s0 && s0.deleteInGroup === false && s0.deleteIsLast === true,
            `deleteInGroup=${s0 && s0.deleteInGroup} deleteIsLast=${s0 && s0.deleteIsLast}`)
        //分隔語彙一致: 刪除區之分隔線與群標題底色同樣 full-bleed(一內縮一貼齊即為兩套規則)
        expectOk('E2E-041 刪除區分隔線亦 full-bleed(與群標題同一邊界)',
            !!s0 && s0.deleteInset && Math.abs(s0.deleteInset[0]) < 0.6 && Math.abs(s0.deleteInset[1]) < 0.6,
            `deleteInset=${JSON.stringify(s0 && s0.deleteInset)}`)
        expectOk('E2E-041 刪除鈕右緣與輸入控制項右緣同一條線',
            !!s0 && s0.controlRightInset !== null && Math.abs(s0.deleteBtnRightInset - s0.controlRightInset) < 0.6,
            `btn=${s0 && s0.deleteBtnRightInset} control=${s0 && s0.controlRightInset}`)
        //縱向邊界一律緊貼: 群↔群與 末群↔刪除線 同一規則(間距只屬於展開內容之下緣)
        expectOk('E2E-041 縱向邊界間距一律 0(含末群與刪除線之間)',
            !!s0 && s0.boundaryGaps.length === s0.groups.length && s0.boundaryGaps.every(g => Math.abs(g) < 0.6),
            `gaps=${JSON.stringify(s0 && s0.boundaryGaps)}`)
        await shot(page, 'flow-E2E-041-settings-groups-node-default', { parkMouse: false })

        //act: 點 Appearance 之「標題文字」(非三角形)——整條標題列皆可點
        await page.locator('.vue-flow__settings-group-title:text-is("Appearance")').first().click()
        await page.waitForTimeout(400)
        const s1 = await settingsGroupState(page)
        expectOk('E2E-041 Appearance 已展開', !!s1 && s1.groups[1].expanded === true, `expanded=${JSON.stringify(s1 && s1.groups.map(g => g.expanded))}`)
        expectOk('E2E-041 各群獨立顯隱: Basic 仍展開', !!s1 && s1.groups[0].expanded === true, `expanded=${JSON.stringify(s1 && s1.groups.map(g => g.expanded))}`)
        expectOk('E2E-041 展開數為 2(非手風琴式互斥)', !!s1 && s1.groups.filter(g => g.expanded).length === 2, `count=${s1 && s1.groups.filter(g => g.expanded).length}`)
        //收合內容仍參與寬度計算 → popup 寬度不因展開/收合而跳動
        expectOk('E2E-041 展開前後表單寬度不變', !!s1 && Math.abs(s1.formWidth - s0.formWidth) < 0.5, `before=${s0 && s0.formWidth} after=${s1 && s1.formWidth}`)
        await shot(page, 'flow-E2E-041-settings-groups-node-appearance', { parkMouse: false })

        //act: 再點一次 → 收合, 且 Basic 不受影響
        await page.locator('.vue-flow__settings-group-title:text-is("Appearance")').first().click()
        await page.waitForTimeout(400)
        const s2 = await settingsGroupState(page)
        expectOk('E2E-041 再點即收合', !!s2 && s2.groups[1].expanded === false && s2.groups[1].caretOpen === false, `expanded=${JSON.stringify(s2 && s2.groups.map(g => g.expanded))}`)
        expectOk('E2E-041 收合他群後 Basic 仍展開', !!s2 && s2.groups[0].expanded === true, `expanded=${JSON.stringify(s2 && s2.groups.map(g => g.expanded))}`)
        expectOk('E2E-041 收合後表單寬度仍不變', !!s2 && Math.abs(s2.formWidth - s0.formWidth) < 0.5, `before=${s0 && s0.formWidth} after=${s2 && s2.formWidth}`)

        //act: 整條標題列皆可點 —— 分別點「三角形本身」與「標題列右側空白處」
        await settingsGroupHead(page, 'Text').locator('.vue-flow__settings-group-caret').click()
        await page.waitForTimeout(400)
        const s3 = await settingsGroupState(page)
        expectOk('E2E-041 點三角形本身即展開', !!s3 && s3.groups[2].expanded === true, `expanded=${JSON.stringify(s3 && s3.groups.map(g => g.expanded))}`)
        const headBox = await settingsGroupHead(page, 'Advanced').boundingBox()
        await page.mouse.click(headBox.x + headBox.width - 6, headBox.y + headBox.height / 2)
        await page.waitForTimeout(400)
        const s4 = await settingsGroupState(page)
        expectOk('E2E-041 點標題列右側空白處即展開', !!s4 && s4.groups[3].expanded === true, `expanded=${JSON.stringify(s4 && s4.groups.map(g => g.expanded))}`)

        //act: 鍵盤操作 —— 標題為 <button>, 須可 Tab 聚焦並以 Enter / Space 切換(APG 必要鍵盤行為)
        await settingsGroupHead(page, 'Text').focus()
        const focused = await page.evaluate(() => document.activeElement && document.activeElement.textContent.trim())
        expectOk('E2E-041 群標題可被鍵盤聚焦', focused === 'Text', `activeElement=${focused}`)
        await page.keyboard.press('Enter')
        await page.waitForTimeout(400)
        const s5 = await settingsGroupState(page)
        expectOk('E2E-041 Enter 可收合已展開之群', !!s5 && s5.groups[2].expanded === false, `expanded=${JSON.stringify(s5 && s5.groups.map(g => g.expanded))}`)
        await page.keyboard.press(' ')
        await page.waitForTimeout(400)
        const s6 = await settingsGroupState(page)
        expectOk('E2E-041 Space 可重新展開', !!s6 && s6.groups[2].expanded === true, `expanded=${JSON.stringify(s6 && s6.groups.map(g => g.expanded))}`)
        //收合群內之控制項一律不得留在 Tab 序列中(visibility:hidden 之語義後果)
        const focusables = await page.evaluate(() => {
            const form = document.querySelector('.vue-flow__settings-form')
            const closed = [...form.querySelectorAll('.vue-flow__settings-group-panel--closed')]
            const ctrls = closed.flatMap(p => [...p.querySelectorAll('input,select,button,[tabindex]')])
            return { total: ctrls.length, reachable: ctrls.filter(c => getComputedStyle(c).visibility !== 'hidden').length }
        })
        expectOk('E2E-041 收合群內控制項不可聚焦', focusables.reachable === 0, `reachable=${focusables.reachable}/${focusables.total}`)

        //節點表單全展開: 四群皆開, 內容超過上限後於表單內捲動(連線表單另於後段驗, 此處補節點側之對稱覆蓋)
        await openSettingsGroup(page, 'Appearance')
        await openSettingsGroup(page, 'Text')
        await openSettingsGroup(page, 'Advanced')
        await page.mouse.move(0, 0)
        await page.waitForTimeout(400)
        const s7 = await settingsGroupState(page)
        expectOk('E2E-041 節點表單四群皆可同時展開',
            !!s7 && s7.groups.every(g => g.expanded) && s7.groups.length === 4,
            `expanded=${JSON.stringify(s7 && s7.groups.map(g => g.expanded))}`)
        expectOk('E2E-041 節點表單全展開後亦封頂於 400px 並捲動',
            !!s7 && Math.abs(s7.formHeight - 400) < 1 && s7.scrollable === true,
            `h=${s7 && s7.formHeight} scrollable=${s7 && s7.scrollable}`)
        expectOk('E2E-041 節點表單全展開後寬度與邊界不變',
            !!s7 && Math.abs(s7.formWidth - s0.formWidth) < 0.5 && s7.boundaryGaps.every(g => Math.abs(g) < 0.6),
            `w=${s0 && s0.formWidth}→${s7 && s7.formWidth} gaps=${JSON.stringify(s7 && s7.boundaryGaps)}`)
        await shot(page, 'flow-E2E-041-settings-groups-node-expanded', { parkMouse: false })

        //連線設定表單: 群數 6, 同一機制; Path 群展開後含 Waypoints 子區塊
        await openEdgeSettings(page, 'e1-2')
        await page.waitForTimeout(500)
        const c0 = await settingsGroupState(page)
        expectOk('E2E-041 連線表單群標題與順序',
            !!c0 && JSON.stringify(c0.groups.map(g => g.title)) === JSON.stringify(['Basic', 'Path', 'Appearance', 'Arrows', 'Text', 'Advanced']),
            `titles=${JSON.stringify(c0 && c0.groups.map(g => g.title))}`)
        expectOk('E2E-041 連線表單預設僅 Basic 展開',
            !!c0 && c0.groups.filter(g => g.expanded).length === 1 && c0.groups[0].expanded === true,
            `expanded=${JSON.stringify(c0 && c0.groups.map(g => g.expanded))}`)
        expectOk('E2E-041 連線表單刪除區亦在群組之外且位於底部',
            !!c0 && c0.deleteInGroup === false && c0.deleteIsLast === true,
            `deleteInGroup=${c0 && c0.deleteInGroup} deleteIsLast=${c0 && c0.deleteIsLast}`)
        await shot(page, 'flow-E2E-041-settings-groups-conn-default', { parkMouse: false })

        await openSettingsGroup(page, 'Path')
        const c1 = await settingsGroupState(page)
        expectOk('E2E-041 連線 Path 群已展開且 Basic 仍展開',
            !!c1 && c1.groups[1].expanded === true && c1.groups[0].expanded === true,
            `expanded=${JSON.stringify(c1 && c1.groups.map(g => g.expanded))}`)
        const wp = await page.evaluate(() => {
            const el = document.querySelector('.vue-flow__settings-form .vue-flow__waypoints')
            const seen = (e) => !!e && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().height > 0
            return { exists: !!el, visible: seen(el), inPath: !!el && el.closest('.vue-flow__settings-group-panel') !== null }
        })
        expectOk('E2E-041 Waypoints 子區塊在 Path 群內且展開後可見', wp.exists && wp.visible && wp.inPath, `wp=${JSON.stringify(wp)}`)
        //無轉折點時之提示為英文預設(契約 §12; 原為寫死之中文, 2026-10-06 改)
        const wpEmpty = await page.evaluate(() => {
            const el = document.querySelector('.vue-flow__settings-form .vue-flow__waypoints-empty')
            return el ? el.textContent.trim() : null
        })
        expectOk('E2E-041 轉折點空狀態提示為預設文字', wpEmpty === 'None (auto-routed)', `empty=${wpEmpty}`)
        expectOk('E2E-041 連線表單展開前後寬度不變', !!c1 && Math.abs(c1.formWidth - c0.formWidth) < 0.5, `before=${c0 && c0.formWidth} after=${c1 && c1.formWidth}`)
        await shot(page, 'flow-E2E-041-settings-groups-conn-path', { parkMouse: false })

        //高度上限之實際效果: 連線表單全展開(內容遠超 400px)須封頂並於表單內捲動, 且寬度不因捲動條而變
        await openSettingsGroup(page, 'Appearance')
        await openSettingsGroup(page, 'Arrows')
        await openSettingsGroup(page, 'Text')
        await openSettingsGroup(page, 'Advanced')
        const c2 = await settingsGroupState(page)
        expectOk('E2E-041 連線表單六群皆可同時展開',
            !!c2 && c2.groups.every(g => g.expanded) && c2.groups.length === 6,
            `expanded=${JSON.stringify(c2 && c2.groups.map(g => g.expanded))}`)
        expectOk('E2E-041 全展開後高度封頂於 400px',
            !!c2 && Math.abs(c2.formHeight - 400) < 1,
            `formHeight=${c2 && c2.formHeight}`)
        expectOk('E2E-041 全展開後於表單內捲動(非讓 popup 無限長高)', !!c2 && c2.scrollable === true, `scrollable=${c2 && c2.scrollable}`)
        //「寬度不變」須量到內容層: 只比外框寬會漏掉「外框同寬但內容被捲動條擠窄」的情形
        expectOk('E2E-041 出現捲動條後外框寬 / clientWidth / 控制項右緣皆不變',
            !!c2 && Math.abs(c2.formWidth - c0.formWidth) < 0.5 &&
                Math.abs(c2.clientWidth - c0.clientWidth) < 0.5 &&
                Math.abs(c2.controlRightInset - c0.controlRightInset) < 0.5,
            `outer=${c0 && c0.formWidth}→${c2 && c2.formWidth} client=${c0 && c0.clientWidth}→${c2 && c2.clientWidth} ctrlRight=${c0 && c0.controlRightInset}→${c2 && c2.controlRightInset}`)
        expectOk('E2E-041 捲動狀態下仍無水平捲動且標題列仍 full-bleed',
            !!c2 && c2.hScroll === false && c2.headInsets.every(([l, r]) => Math.abs(l) < 0.6 && Math.abs(r) < 0.6),
            `hScroll=${c2 && c2.hScroll} insets=${JSON.stringify(c2 && c2.headInsets)}`)
    }),

    mkCase('E2E-042', 'settings-groups-dark', async (page) => {
        //spec 契約 §11「主題適應」: 群標題之底色/hover/分隔線/三角形一律走 CSS 變數且不硬寫 hex,
        //表單依 opt.settingsPopupBackgroundColor 之相對亮度自動切換 —— 淺色疊黑加深、深色改疊白加亮並改用淺色三角形。
        //setup(非 act): 由宿主 opt 指定深色 popup(此為宿主組態, 不是使用者操作)
        await evalVm(page, `
            vm.$set(vm.opt, 'settingsPopupBackgroundColor', '#2b2b30')
            vm.$set(vm.opt, 'settingsPopupTextColor', '#eaeaea')
            return true
        `)
        await page.waitForTimeout(300)

        //act(真 UI): 雙擊節點開設定 popup, 再真實點擊展開 Appearance(驗 hover/展開態在深色下亦正確)
        await centerOnNode(page, '1')
        await page.waitForTimeout(300)
        await openNodeSettings(page, '1')
        await page.waitForTimeout(400)
        await page.locator('.vue-flow__settings-group-title:text-is("Appearance")').first().click()
        await page.mouse.move(0, 0)
        await page.waitForTimeout(400)

        const d = await settingsGroupState(page)
        //標題帶改為疊白加亮(淺色主題為 rgba(0,0,0,0.06)); 深色底上若仍疊黑, 標題帶會比背景更暗
        expectOk('E2E-042 深色底之群標題改為疊白加亮',
            d && d.headBg === 'rgba(255, 255, 255, 0.1)', `headBg=${d && d.headBg}`)
        //三角形改用淺色, 否則在深色底上看不見
        expectOk('E2E-042 深色底之三角形改為淺色',
            !!d && d.groups.every(g => g.caretColor === 'rgba(255, 255, 255, 0.72)'),
            `colors=${JSON.stringify(d && d.groups.map(g => [g.title, g.caretColor]))}`)
        //標題文字繼承 opt.settingsPopupTextColor(硬寫 #333 會在深色下不可讀)
        const titleColor = await page.evaluate(() => getComputedStyle(document.querySelector('.vue-flow__settings-group-title')).color)
        expectOk('E2E-042 標題文字繼承 popup 之 textColor', titleColor === 'rgb(234, 234, 234)', `titleColor=${titleColor}`)
        //幾何契約在深色下不變(full-bleed、邊界緊貼、標題列高度)
        expectOk('E2E-042 深色下 full-bleed 與縱向邊界不變',
            !!d && d.headInsets.every(([l, r]) => Math.abs(l) < 0.6 && Math.abs(r) < 0.6) && d.boundaryGaps.every(g => Math.abs(g) < 0.6),
            `insets=${JSON.stringify(d && d.headInsets)} gaps=${JSON.stringify(d && d.boundaryGaps)}`)
        expectOk('E2E-042 深色下標題列高度契約不變', d && d.headMinHeight === '27px', `minHeight=${d && d.headMinHeight}`)
        await shot(page, 'flow-E2E-042-settings-groups-dark', { parkMouse: false })
    }),

    mkCase('E2E-043', 'marker-face-edge-color', async (page) => {
        //spec 契約 §4.3: 箭頭之填色(FaceColor)與框色(EdgeColor)分列; 框色未給時跟隨線色, 給了才脫鉤。
        //真實 user path: ①開連線設定 popup ②展開 Arrows ③點色塊開色票 ④填 RGB ⑤按 Confirm ⑥看箭頭變色
        //demo 之 e3-5: markerFrom='arrow'(線式) / markerTo='arrowclosed'(實心, faceColor #ffa500)
        const markerOf = (endAttr) => page.evaluate((attr) => {
            const path = document.querySelector('.vue-flow__edge[data-id="e3-5"] path[marker-end]')
            const v = path && path.getAttribute(attr)
            const m = v && v.match(/^url\(#(.+)\)$/)
            const el = m ? document.getElementById(m[1]) : null
            if (!el) return null
            const p = el.querySelector('path')
            return { id: m[1], fill: p.getAttribute('fill'), stroke: p.getAttribute('stroke') }
        }, endAttr)
        const connOf = () => evalVm(page, `
            const c = vm.conns.find(c => c.id === 'e3-5')
            return { face: c.markerToFaceColor, edge: c.markerToEdgeColor, fromEdge: c.markerFromEdgeColor, lineColor: c.edgeColor }
        `)

        await clickMenu(page, 'fitView')
        await page.waitForTimeout(400)
        const before = await markerOf('marker-end')
        const lineColor = await evalVm(page, `const c = vm.conns.find(c => c.id === 'e3-5'); return c.edgeColor || vm.defConn.edgeColor`)
        expectOk('E2E-043 前置: to 端為實心箭頭且框色初始跟隨線色',
            !!before && before.fill === '#ffa500' && before.stroke === lineColor,
            `before=${JSON.stringify(before)} lineColor=${lineColor}`)

        await openEdgeSettings(page, 'e3-5')
        await page.waitForTimeout(400)
        await openSettingsGroup(page, 'Arrows')

        //線式箭頭之 Face Color 不可改(fill 恆 none), 但 Edge Color 可改 —— 契約 §4.3 之可改矩陣
        const editable = await page.evaluate(() => {
            const st = {}
            for (const lb of document.querySelectorAll('.vue-flow__settings-form label')) {
                const t = lb.textContent.trim().split('\n')[0].trim()
                const f = lb.querySelector('.vue-flow__field')
                if (f) st[t] = !f.classList.contains('vue-flow__field--disabled')
            }
            return st
        })
        expectOk('E2E-043 線式箭頭: Face 不可改而 Edge 可改',
            editable['From Marker Face Color'] === false && editable['From Marker Edge Color'] === true,
            `editable=${JSON.stringify(editable)}`)
        expectOk('E2E-043 實心箭頭: Face 與 Edge 皆可改',
            editable['To Marker Face Color'] === true && editable['To Marker Edge Color'] === true,
            `editable=${JSON.stringify(editable)}`)

        //開色票但不確認即關閉 → 不得寫回(WColorSelect 曾有「開啟即觸發變更」之缺陷, 於此鎖定)
        await openColorPanel(page, 'To Marker Face Color')
        await fillPanelRgb(page, [10, 20, 30])
        const midConn = await connOf()
        expectOk('E2E-043 填色但未按確認: 資料未寫回', midConn.face === '#ffa500', `face=${midConn.face}`)
        await page.mouse.click(5, 5) //點面板外關閉
        await page.waitForTimeout(500)
        const dismissed = await connOf()
        expectOk('E2E-043 未確認即關閉色票: 資料仍未變', dismissed.face === '#ffa500', `face=${dismissed.face}`)

        //真正改 Face Color
        await openEdgeSettings(page, 'e3-5')
        await page.waitForTimeout(400)
        await openSettingsGroup(page, 'Arrows')
        await pickColor(page, 'To Marker Face Color', [12, 34, 56])
        const afterFace = await connOf()
        const mkFace = await markerOf('marker-end')
        expectOk('E2E-043 Face Color 已寫回 conn', afterFace.face === 'rgba(12, 34, 56, 1)', `face=${afterFace.face}`)
        expectOk('E2E-043 marker 之 fill 隨之改變', !!mkFace && mkFace.fill === 'rgba(12, 34, 56, 1)', `marker=${JSON.stringify(mkFace)}`)
        expectOk('E2E-043 改 Face 不動框色(仍跟隨線色)', !!mkFace && mkFace.stroke === lineColor, `stroke=${mkFace && mkFace.stroke}`)
        expectOk('E2E-043 規格不同即換新 marker id', !!mkFace && mkFace.id !== before.id, `${before.id} → ${mkFace && mkFace.id}`)

        //再改 Edge Color —— 本次新增之能力: 框色脫離線色
        await pickColor(page, 'To Marker Edge Color', [200, 30, 90])
        const afterEdge = await connOf()
        const mkEdge = await markerOf('marker-end')
        expectOk('E2E-043 Edge Color 已寫回 conn', afterEdge.edge === 'rgba(200, 30, 90, 1)', `edge=${afterEdge.edge}`)
        expectOk('E2E-043 marker 之 stroke 改為該色', !!mkEdge && mkEdge.stroke === 'rgba(200, 30, 90, 1)', `marker=${JSON.stringify(mkEdge)}`)
        expectOk('E2E-043 框色已脫離線色(這正是本欄之目的)', !!mkEdge && mkEdge.stroke !== lineColor, `stroke=${mkEdge && mkEdge.stroke} lineColor=${lineColor}`)
        expectOk('E2E-043 Face 與 Edge 各自獨立保留', !!mkEdge && mkEdge.fill === 'rgba(12, 34, 56, 1)', `fill=${mkEdge && mkEdge.fill}`)
        expectOk('E2E-043 發出 conn-settings-update', (await emitted(page)).includes('conn-settings-update'), 'no conn-settings-update')

        //線式箭頭之框色亦可改(它只有描邊, 框色對它才是唯一有效的顏色)
        await pickColor(page, 'From Marker Edge Color', [0, 128, 64])
        const fromEdge = await connOf()
        const mkFrom = await markerOf('marker-start')
        expectOk('E2E-043 線式箭頭之 Edge Color 亦生效',
            fromEdge.fromEdge === 'rgba(0, 128, 64, 1)' && !!mkFrom && mkFrom.stroke === 'rgba(0, 128, 64, 1)' && mkFrom.fill === 'none',
            `conn=${fromEdge.fromEdge} marker=${JSON.stringify(mkFrom)}`)

        //關閉 popup 後拍該邊區域(看得到兩端箭頭之實際顏色)
        await page.mouse.click(5, 5)
        await page.waitForTimeout(400)
        await page.mouse.move(0, 0)
        const pb = await (await page.$('.vue-flow__edge[data-id="e3-5"] path[marker-end]')).boundingBox()
        await shot(page, 'flow-E2E-043-marker-face-edge-color', { clip: clipAround(pb, PAD) })
    }),

    // ── 觸控(pointer 通道): 皆以 opts.touch 開 hasTouch 情境, 手勢走 CDP 真實輸入管線 ──

    mkCase('E2E-044', 'touch-panned', async (page) => {
        const cdp = await page.context().newCDPSession(page)
        const ta = await page.evaluate(() => getComputedStyle(document.querySelector('.vue-flow')).touchAction)
        expectOk('E2E-044 .vue-flow 宣告 touch-action: none', ta === 'none', `touchAction=${ta}`)

        const p = await blankPoint(page)
        const before = await getViewport(page)
        await startMouseEventCounter(page)
        await touchDrag(cdp, page, p, -140, -110)
        const after = await getViewport(page)
        const mouseEv = await readMouseEventCounter(page)

        expectOk('E2E-044 viewport 位移量等於手指位移量',
            Math.abs((after.x - before.x) - (-140)) < 1 && Math.abs((after.y - before.y) - (-110)) < 1,
            `d=${after.x - before.x},${after.y - before.y}`)
        expectOk('E2E-044 平移不改變 zoom', Math.abs(after.zoom - before.zoom) < 1e-6, `zoom=${after.zoom}`)
        //拖曳期間瀏覽器不補送相容滑鼠事件 → 此路徑只能由 pointer 通道承擔(契約 §2)
        expectOk('E2E-044 整段拖曳期間滑鼠事件 0 次',
            mouseEv.mousedown === 0 && mouseEv.mousemove === 0 && mouseEv.mouseup === 0,
            `mouseEv=${JSON.stringify(mouseEv)}`)
        await shot(page, 'flow-E2E-044-touch-panned', { clip: await getCanvasClip(page) })
    }, { touch: true }),

    mkCase('E2E-045', 'touch-node-dragged', async (page) => {
        const cdp = await page.context().newCDPSession(page)
        const box = await nodeBox(page, '2')
        const before = await getNode(page, '2')
        const other = await getNode(page, '3')
        const zoom = (await getViewport(page)).zoom
        await touchDrag(cdp, page, centerOf(box), 90, 70)
        const after = await getNode(page, '2')
        const otherAfter = await getNode(page, '3')

        expectOk('E2E-045 節點位移量 = 手指位移 ÷ zoom',
            Math.abs((after.position.x - before.position.x) - 90 / zoom) < 1 && Math.abs((after.position.y - before.position.y) - 70 / zoom) < 1,
            `d=${after.position.x - before.position.x},${after.position.y - before.position.y} zoom=${zoom}`)
        expectOk('E2E-045 其餘節點不動',
            otherAfter.position.x === other.position.x && otherAfter.position.y === other.position.y,
            `other=${JSON.stringify(otherAfter.position)}`)
        expectOk('E2E-045 發出 update:nodes', (await emitted(page)).includes('update:nodes'), 'no update:nodes')
        await shot(page, 'flow-E2E-045-touch-node-dragged', { clip: await getCanvasClip(page) })
    }, { touch: true }),

    mkCase('E2E-046', 'touch-node-resized', async (page) => {
        const cdp = await page.context().newCDPSession(page)
        //觸控無 hover: 先 tap 選取, 四角才出現(選取亦為四角之顯示條件之一)
        const box = await nodeBox(page, '2')
        await page.touchscreen.tap(centerOf(box).x, centerOf(box).y)
        await page.waitForTimeout(400)
        const corners = await page.$$eval('.vue-flow__node[data-id="2"] .vue-flow__resize', els => els.length)
        expectOk('E2E-046 tap 後四角可達(觸控下 affordance 取得得到)', corners === 4, `corners=${corners}`)

        const cb = await (await page.$('.vue-flow__node[data-id="2"] .vue-flow__resize--bottom-right')).boundingBox()
        const before = await getNode(page, '2')
        const zoom = (await getViewport(page)).zoom
        await touchDrag(cdp, page, centerOf(cb), 60, 40)
        const after = await getNode(page, '2')

        expectOk('E2E-046 寬高各增手指位移 ÷ zoom',
            Math.abs((after.width - before.width) - 60 / zoom) < 1 && Math.abs((after.height - before.height) - 40 / zoom) < 1,
            `w=${before.width}→${after.width} h=${before.height}→${after.height}`)
        expectOk('E2E-046 右下角縮放不動座標',
            after.position.x === before.position.x && after.position.y === before.position.y,
            `pos=${JSON.stringify(after.position)}`)
        expectOk('E2E-046 發出 update:nodes', (await emitted(page)).includes('update:nodes'), 'no update:nodes')
        await shot(page, 'flow-E2E-046-touch-node-resized', { clip: await getCanvasClip(page) })
    }, { touch: true }),

    mkCase('E2E-047', 'touch-conn-created', async (page) => {
        const cdp = await page.context().newCDPSession(page)
        const before = await getConnsLen(page)
        const from = await handleBox(page, '2', 'right')
        const to = await handleBox(page, '3', 'left')
        await touchDrag(cdp, page, from, to.x - from.x, to.y - from.y, 18)
        const after = await getConnsLen(page)
        const created = await evalVm(page, 'return JSON.parse(JSON.stringify(vm.conns[vm.conns.length - 1]))')

        expectOk('E2E-047 觸控拖曳把手建立連線', after === before + 1, `conns=${before}→${after}`)
        expectOk('E2E-047 新邊之 from/to 為該兩節點', created.from === '2' && created.to === '3', `conn=${JSON.stringify({ from: created.from, to: created.to })}`)
        expectOk('E2E-047 發出 update:conns', (await emitted(page)).includes('update:conns'), 'no update:conns')
        await shot(page, 'flow-E2E-047-touch-conn-created', { clip: await getCanvasClip(page) })
    }, { touch: true }),

    mkCase('E2E-048', 'touch-waypoint-dragged', async (page) => {
        const cdp = await page.context().newCDPSession(page)
        //setup(非 act): 於畫布空白處放一個轉折點——點位須實地掃描, 寫死座標會落在節點上而拖到節點
        const vp = await getViewport(page)
        const spot = await freeCanvasSpot(page)
        await setConnField(page, 'e1-2', 'points', [spot.flow])
        await page.waitForTimeout(400)

        const wp = await (await page.$('.vue-flow__edge-waypoint:not(.vue-flow__edge-waypoint-hit)')).boundingBox()
        const before = await evalVm(page, `return JSON.parse(JSON.stringify(vm.conns.find(c => c.id === 'e1-2').points))`)
        await touchDrag(cdp, page, centerOf(wp), 60, 45)
        const after = await evalVm(page, `return JSON.parse(JSON.stringify(vm.conns.find(c => c.id === 'e1-2').points))`)

        expectOk('E2E-048 轉折點位移量 = 手指位移 ÷ zoom',
            Math.abs((after[0][0] - before[0][0]) - 60 / vp.zoom) < 1 && Math.abs((after[0][1] - before[0][1]) - 45 / vp.zoom) < 1,
            `${JSON.stringify(before)}→${JSON.stringify(after)}`)
        expectOk('E2E-048 發出 conn-settings-update', (await emitted(page)).includes('conn-settings-update'), 'no conn-settings-update')
        await shot(page, 'flow-E2E-048-touch-waypoint-dragged', { clip: await getCanvasClip(page) })
    }, { touch: true }),

    mkCase('E2E-049', 'touch-pinch-zoom', async (page) => {
        const cdp = await page.context().newCDPSession(page)
        const rect = await getContainerRect(page)
        const center = { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) }
        //錨點語義: 開始時之兩指中點處之內容座標於縮放前後不變(與滾輪縮放同一 zoomAroundPoint); 容差只容浮點誤差(以當下中點為錨者偏 0.8px)
        const flowAt = (pt) => evalVm(page, `
            const r = vm.$refs.canvas.getContainerRect()
            return { x: (arg.x - r.left - vm.viewport.x) / vm.viewport.zoom, y: (arg.y - r.top - vm.viewport.y) / vm.viewport.zoom }
        `, pt)

        const before = await getViewport(page)
        const anchorBefore = await flowAt(center)
        await touchPinch(cdp, page, center, 60, 108)
        const after = await getViewport(page)
        const anchorAfter = await flowAt(center)

        expectOk('E2E-049 zoom 依兩指距離比放大(×1.8)', Math.abs(after.zoom / before.zoom - 1.8) < 0.02, `zoom=${before.zoom}→${after.zoom}`)
        expectOk('E2E-049 兩指中點處之內容座標不變',
            Math.abs(anchorAfter.x - anchorBefore.x) < 0.01 && Math.abs(anchorAfter.y - anchorBefore.y) < 0.01,
            `anchor=${JSON.stringify(anchorBefore)}→${JSON.stringify(anchorAfter)}`)
        await shot(page, 'flow-E2E-049-touch-pinch-zoom', { clip: await getCanvasClip(page) })

        //opt.zoomOnPinch: false 時同一手勢不改變 zoom
        await evalVm(page, `vm.$set(vm.opt, 'zoomOnPinch', false)`)
        await page.waitForTimeout(200)
        const z0 = (await getViewport(page)).zoom
        await touchPinch(cdp, page, center, 60, 108)
        const z1 = (await getViewport(page)).zoom
        expectOk('E2E-049 zoomOnPinch=false 時捏合不縮放', Math.abs(z1 - z0) < 1e-6, `zoom=${z0}→${z1}`)
    }, { touch: true }),

    mkCase('E2E-050', 'touch-tap-no-gesture', async (page) => {
        //setup(非 act): 放一個位於空白處之轉折點供 tap(點位實地掃描, 見 freeCanvasSpot)
        const spot = await freeCanvasSpot(page)
        await setConnField(page, 'e1-2', 'points', [spot.flow])
        await page.waitForTimeout(400)

        //tap 節點: 點按語義(選取 + 資訊 popup)由相容滑鼠事件承擔, 與滑鼠一致
        const box = await nodeBox(page, '2')
        await page.touchscreen.tap(centerOf(box).x, centerOf(box).y)
        await page.waitForTimeout(500)
        const sel = await getSelectedNodes(page)
        const popup = await page.evaluate(() => [...document.querySelectorAll('body > div')]
            .some(d => d.textContent && d.textContent.includes('檢查資料格式與完整性') && d.getBoundingClientRect().height > 0))
        expectOk('E2E-050 tap 節點即選取', JSON.stringify(sel) === JSON.stringify(['2']), `selected=${JSON.stringify(sel)}`)
        expectOk('E2E-050 tap 節點開啟資訊 popup', popup === true, 'info popup not visible')
        await shot(page, 'flow-E2E-050-touch-tap-no-gesture', { clip: await getCanvasClip(page), parkMouse: false })

        //tap 把手 / 四角 / 轉折點: 接觸當下不啟動任何手勢
        const connsBefore = await getConnsLen(page)
        const nodeBefore = await getNode(page, '2')
        const ptsBefore = await evalVm(page, `return JSON.parse(JSON.stringify(vm.conns.find(c => c.id === 'e1-2').points))`)

        const h = await handleBox(page, '2', 'right')
        await page.touchscreen.tap(h.x, h.y)
        await page.waitForTimeout(350)
        const connecting = await evalVm(page, 'return vm.isConnecting')
        expectOk('E2E-050 tap 把手不啟動建線', connecting === false && (await getConnsLen(page)) === connsBefore, `isConnecting=${connecting}`)

        const cb = await (await page.$('.vue-flow__node[data-id="2"] .vue-flow__resize--bottom-right')).boundingBox()
        await page.touchscreen.tap(centerOf(cb).x, centerOf(cb).y)
        await page.waitForTimeout(350)
        const nodeAfter = await getNode(page, '2')
        expectOk('E2E-050 tap 四角不改變尺寸',
            nodeAfter.width === nodeBefore.width && nodeAfter.height === nodeBefore.height,
            `size=${nodeAfter.width}x${nodeAfter.height}`)

        const wp = await (await page.$('.vue-flow__edge-waypoint:not(.vue-flow__edge-waypoint-hit)')).boundingBox()
        await page.touchscreen.tap(centerOf(wp).x, centerOf(wp).y)
        await page.waitForTimeout(350)
        const ptsAfter = await evalVm(page, `return JSON.parse(JSON.stringify(vm.conns.find(c => c.id === 'e1-2').points))`)
        expectOk('E2E-050 tap 轉折點不移動路徑', JSON.stringify(ptsAfter) === JSON.stringify(ptsBefore), `${JSON.stringify(ptsBefore)}→${JSON.stringify(ptsAfter)}`)

        //tap 空白 → 清除選取(canvas-click 之合成仍由相容滑鼠事件承擔)
        const blank = await blankPoint(page)
        await page.touchscreen.tap(blank.x, blank.y)
        await page.waitForTimeout(400)
        const selAfter = await getSelectedNodes(page)
        expectOk('E2E-050 tap 空白清除選取', selAfter.length === 0, `selected=${JSON.stringify(selAfter)}`)
    }, { touch: true }),

    mkCase('E2E-051', 'settings-texts', async (page) => {
        //spec 契約 §12: 設定彈窗文字由宿主逐鍵覆寫(不內建語系包); 節點與連線各一包, 同鍵可不同文字; 未給之鍵維持英文預設。
        //真實 user path: ①雙擊節點開設定 popup ②點「外觀」群標題展開 ③點「形狀」下拉 → 看到中文選項 → 點「菱形」
        //               ④點「填色」色塊開色票 → 確認鈕為中文 ⑤雙擊連線 label 開設定 popup ⑥點「路徑」群標題展開 ⑦點 ＋ 新增轉折點
        //各鍵刻意留幾個不給(節點 advanced / fontSize、連線 text / edgeColor / 方位選項 / colorConfirm), 驗逐鍵回退。
        const SHAPE_TEXT = { 'rectangle': '矩形', 'diamond': '菱形', 'ellipse': '橢圓', 'triangle-up': '上三角形', 'triangle-right': '右三角形', 'triangle-down': '下三角形', 'triangle-left': '左三角形' }
        //每句文字一個 opt 鍵(契約 §12), 宿主逐鍵個別給
        const textKeys = {
            nodesSettingsBasicGroupTitle: '節點基本',
            nodesSettingsAppearanceGroupTitle: '外觀',
            nodesSettingsTextGroupTitle: '文字',
            nodesSettingsTextLabelName: '名稱',
            nodesSettingsTextLabelDescription: '說明',
            nodesSettingsTextLabelShape: '形狀',
            nodesSettingsTextLabelFaceColor: '填色',
            nodesSettingsTextLabelEdgeColor: '框線色',
            nodesSettingsTextLabelEdgeWidth: '框線寬',
            nodesSettingsShapeTextForRectangle: SHAPE_TEXT['rectangle'],
            nodesSettingsShapeTextForDiamond: SHAPE_TEXT['diamond'],
            nodesSettingsShapeTextForEllipse: SHAPE_TEXT['ellipse'],
            nodesSettingsShapeTextForTriangleUp: SHAPE_TEXT['triangle-up'],
            nodesSettingsShapeTextForTriangleRight: SHAPE_TEXT['triangle-right'],
            nodesSettingsShapeTextForTriangleDown: SHAPE_TEXT['triangle-down'],
            nodesSettingsShapeTextForTriangleLeft: SHAPE_TEXT['triangle-left'],
            nodesSettingsDeleteText: '刪除節點',
            nodesSettingsColorConfirmText: '確定',
            connsSettingsBasicGroupTitle: '連線基本',
            connsSettingsPathGroupTitle: '路徑',
            connsSettingsAppearanceGroupTitle: '外觀',
            connsSettingsArrowsGroupTitle: '箭頭',
            connsSettingsTextLabelName: '名稱',
            connsSettingsTextLabelDescription: '說明',
            connsSettingsTextLabelType: '線型',
            connsSettingsTextLabelFromPosition: '起點錨',
            connsSettingsTextLabelToPosition: '終點錨',
            connsSettingsTextLabelPoints: '轉折點',
            connsSettingsTypeTextForBezier: '貝茲曲線',
            connsSettingsTypeTextForStraight: '直線',
            connsSettingsTypeTextForStep: '階梯',
            connsSettingsTypeTextForSmoothstep: '圓角階梯',
            connsSettingsPointsAddBtnTooltip: '新增轉折點',
            connsSettingsPointsRemoveBtnTooltip: '移除轉折點',
            connsSettingsPointsTextEmpty: '無(自動路由)',
            connsSettingsPointsXTooltip: 'X 座標',
            connsSettingsPointsYTooltip: 'Y 座標',
            connsSettingsDeleteText: '刪除連線',
        }
        //setup(非 act): 文字屬宿主組態, 不是使用者操作
        await evalVm(page, `
            for (const k of Object.keys(arg)) vm.$set(vm.opt, k, arg[k])
            return true
        `, textKeys)
        await page.waitForTimeout(300)

        //① 節點設定 popup
        await centerOnNode(page, '1')
        await page.waitForTimeout(300)
        await openNodeSettings(page, '1')
        await page.waitForTimeout(400)
        const n0 = await settingsFormTexts(page)
        expectOk('E2E-051 節點群標題為宿主文字, 未給之 advanced 維持英文',
            !!n0 && JSON.stringify(n0.groups) === JSON.stringify(['節點基本', '外觀', '文字', 'Advanced']),
            `groups=${JSON.stringify(n0 && n0.groups)}`)
        expectOk('E2E-051 節點欄位標籤為宿主文字, 未給之 fontSize 維持英文',
            !!n0 && n0.fields.name === '名稱' && n0.fields.description === '說明' && n0.fields.shape === '形狀' &&
                n0.fields.faceColor === '填色' && n0.fields.fontSize === 'Font Size' && n0.fields.popupDirection === 'Popup Direction',
            `fields=${JSON.stringify(n0 && n0.fields)}`)
        expectOk('E2E-051 節點刪除鈕為宿主文字', !!n0 && n0.del === '刪除節點', `del=${n0 && n0.del}`)
        expectOk('E2E-051 形狀下拉顯示宿主文字(值仍為 rectangle)', !!n0 && n0.selectShown.shape === '矩形', `shown=${n0 && n0.selectShown.shape}`)

        //② 真實點擊群標題文字展開(以使用者看到的新文字定位)
        await page.locator('.vue-flow__settings-group-title:text-is("外觀")').first().click()
        await page.waitForTimeout(400)
        const g1 = await settingsGroupState(page)
        expectOk('E2E-051 點「外觀」即展開該群', !!g1 && g1.groups[1].expanded === true, `expanded=${JSON.stringify(g1 && g1.groups.map(g => g.expanded))}`)

        //③ 開形狀下拉: 7 個選項皆為宿主文字、英文選項不出現; 點「菱形」→ 資料值為 diamond
        const shapeCtrl = page.locator('.vue-flow__settings-form [data-field-key="shape"] .vue-flow__settings-select').first()
        const sb = await shapeCtrl.boundingBox()
        await page.mouse.click(sb.x + sb.width / 2, sb.y + sb.height / 2)
        await page.waitForTimeout(500)
        const visibleLeaf = (texts) => page.evaluate((ts) => ts.map(t => [...document.querySelectorAll('body *')]
            .some(el => el.children.length === 0 && el.textContent.trim() === t && el.getBoundingClientRect().height > 0 && getComputedStyle(el).visibility !== 'hidden')), texts)
        const zhShown = await visibleLeaf(Object.values(SHAPE_TEXT))
        const enShown = await visibleLeaf(['Rectangle', 'Diamond', 'Ellipse', 'Triangle Up', 'Triangle Right', 'Triangle Down', 'Triangle Left'])
        expectOk('E2E-051 形狀下拉之 7 個選項皆為宿主文字', zhShown.every(Boolean), `zh=${JSON.stringify(zhShown)}`)
        expectOk('E2E-051 形狀下拉不再出現英文選項', enShown.every(v => !v), `en=${JSON.stringify(enShown)}`)
        const diamond = page.locator('body *').filter({ hasText: /^菱形$/ }).last()
        const db = await diamond.boundingBox()
        await page.mouse.click(db.x + db.width / 2, db.y + db.height / 2)
        await page.waitForTimeout(400)
        const n1 = await getNode(page, '1')
        const n1t = await settingsFormTexts(page)
        expectOk('E2E-051 點選中文選項 → 資料值為 diamond', n1.shape === 'diamond', `shape=${n1.shape}`)
        expectOk('E2E-051 下拉改顯示所選之宿主文字', !!n1t && n1t.selectShown.shape === '菱形', `shown=${n1t && n1t.selectShown.shape}`)
        await page.mouse.move(0, 0)
        await page.waitForTimeout(400)
        await shot(page, 'flow-E2E-051-settings-texts-node', { clip: await settingsPopupClip(page), parkMouse: false })

        //④ 色票面板之確認鈕: 節點包給了 colorConfirm
        await openColorPanel(page, '填色', '確定')
        const confirmTexts = await colorPanel(page, '確定').evaluate((el) => [...el.querySelectorAll('*')]
            .filter(e => e.children.length === 0 && /^(確定|Confirm)$/.test(e.textContent.trim())).map(e => e.textContent.trim()))
        expectOk('E2E-051 色票確認鈕為宿主文字', confirmTexts.includes('確定') && !confirmTexts.includes('Confirm'), `texts=${JSON.stringify(confirmTexts)}`)
        await page.mouse.click(5, 5) //點面板外關閉(未按確認, 不寫回)
        await page.waitForTimeout(500)

        //⑤ 連線設定 popup: 同一群鍵 basic 於兩個 popup 顯示不同文字
        await openEdgeSettings(page, 'e1-2')
        await page.waitForTimeout(500)
        const c0 = await settingsFormTexts(page)
        expectOk('E2E-051 連線群標題為宿主文字, 與節點之 basic 不同, 未給之 text / advanced 維持英文',
            !!c0 && JSON.stringify(c0.groups) === JSON.stringify(['連線基本', '路徑', '外觀', '箭頭', 'Text', 'Advanced']),
            `groups=${JSON.stringify(c0 && c0.groups)}`)
        expectOk('E2E-051 連線欄位標籤與刪除鈕為宿主文字, 未給之 edgeColor / popupDirection 維持英文',
            !!c0 && c0.fields.name === '名稱' && c0.fields.type === '線型' && c0.fields.fromPosition === '起點錨' &&
                c0.fields.toPosition === '終點錨' && c0.fields.points === '轉折點' && c0.fields.edgeColor === 'Edge Color' &&
                c0.fields.popupDirection === 'Popup Direction' && c0.del === '刪除連線',
            `fields=${JSON.stringify(c0 && c0.fields)} del=${c0 && c0.del}`)

        //⑥ 展開「路徑」: 邊型下拉顯示宿主文字; 方位選項未給 → 英文; 轉折點區塊之 ＋ 名稱與空狀態
        await page.locator('.vue-flow__settings-group-title:text-is("路徑")').first().click()
        await page.waitForTimeout(400)
        const c1 = await settingsFormTexts(page)
        expectOk('E2E-051 邊型下拉顯示宿主文字; 未覆寫之方位選項維持英文',
            !!c1 && c1.selectShown.type === '貝茲曲線' && c1.selectShown.fromPosition === 'Bottom' && c1.selectShown.toPosition === 'Top',
            `shown=${JSON.stringify(c1 && c1.selectShown)}`)
        expectOk('E2E-051 ＋ 鈕之 title 與 aria-label 皆為宿主文字(圖示鈕之可及名稱)',
            !!c1 && c1.addTitle === '新增轉折點' && c1.addAria === '新增轉折點', `title=${c1 && c1.addTitle} aria=${c1 && c1.addAria}`)
        expectOk('E2E-051 無轉折點時之提示為宿主文字', !!c1 && c1.empty === '無(自動路由)', `empty=${c1 && c1.empty}`)

        //⑦ 真實點 ＋ 新增一點 → × 鈕與座標框之名稱亦為宿主文字
        await page.locator('.vue-flow__settings-form .vue-flow__waypoints-add').first().click()
        await page.waitForTimeout(400)
        const c2 = await settingsFormTexts(page)
        const pts = await evalVm(page, `return JSON.parse(JSON.stringify(vm.conns.find(c => c.id === 'e1-2').points || null))`)
        expectOk('E2E-051 點 ＋ 後新增一個轉折點', Array.isArray(pts) && pts.length === 1, `points=${JSON.stringify(pts)}`)
        expectOk('E2E-051 × 鈕之 title 與 aria-label 皆為宿主文字',
            !!c2 && c2.removeTitle === '移除轉折點' && c2.removeAria === '移除轉折點', `title=${c2 && c2.removeTitle} aria=${c2 && c2.removeAria}`)
        expectOk('E2E-051 座標框之 title 為宿主文字', !!c2 && JSON.stringify(c2.xyTitles) === JSON.stringify(['X 座標', 'Y 座標']), `xy=${JSON.stringify(c2 && c2.xyTitles)}`)
        expectOk('E2E-051 有轉折點後空狀態提示消失', !!c2 && c2.empty === null, `empty=${c2 && c2.empty}`)
        await page.mouse.move(0, 0)
        await page.waitForTimeout(400)
        await shot(page, 'flow-E2E-051-settings-texts-conn', { clip: await settingsPopupClip(page), parkMouse: false })
    }),

    mkCase('E2E-052', 'popup-direction', async (page) => {
        //spec 契約 §6: 節點設定 popup 開在 popupDirection 所指之節點外側, 錨點位於該側之角; 開啟期間凍結, 下次開啟生效。
        //真實 user path: ①雙擊節點開設定 popup(預設右側) ②點 Advanced 群標題展開 ③點 Popup Direction 下拉選方向
        //               ④點空白關閉 ⑤再雙擊開啟 → 看 popup 開在哪一側; 依序 Left → Bottom → Top
        const layout = () => page.evaluate(() => {
            const form = document.querySelector('.vue-flow__settings-form')
            const n = document.querySelector('.vue-flow__node[data-id="1"]')
            const a = n && n.querySelector('.vue-flow__node-settings-anchor')
            if (!form || !n) return null
            const p = form.getBoundingClientRect()
            const r = n.getBoundingClientRect()
            const box = (b) => ({ l: +b.left.toFixed(1), t: +b.top.toFixed(1), r: +b.right.toFixed(1), b: +b.bottom.toFixed(1) })
            return {
                popup: box(p),
                node: box(r),
                corner: a ? ([...a.classList].find(c => /--(top|bottom)-(left|right)$/.test(c)) || '').replace('vue-flow__node-settings-anchor--', '') : null,
            }
        })
        const disjoint = (s) => s.popup.r <= s.node.l || s.popup.l >= s.node.r || s.popup.b <= s.node.t || s.popup.t >= s.node.b
        const unionClip = (s) => {
            const x = Math.min(s.popup.l, s.node.l)
            const y = Math.min(s.popup.t, s.node.t)
            return clipAround({ x, y, width: Math.max(s.popup.r, s.node.r) - x, height: Math.max(s.popup.b, s.node.b) - y }, 12)
        }
        //選方向: 展開 Advanced → 開下拉 → 點選項(真實點擊); 回傳選取當下之版面(驗開啟中凍結)
        const chooseDirection = async (optionText) => {
            await openSettingsGroup(page, 'Advanced')
            await selectByClick(page, 'Popup Direction', optionText)
            await page.mouse.move(0, 0)
            await page.waitForTimeout(300)
            return layout()
        }
        const reopen = async () => {
            const blank = await blankPoint(page)
            await page.mouse.click(blank.x, blank.y)
            await page.waitForTimeout(400)
            await openNodeSettings(page, '1')
            await page.mouse.move(0, 0)
            await page.waitForTimeout(500)
            return layout()
        }
        const popupDirection = () => evalVm(page, `return vm.nodes.find(n => n.id === '1').popupDirection`)

        await centerOnNode(page, '1')
        await page.waitForTimeout(300)
        await openNodeSettings(page, '1')
        await page.mouse.move(0, 0)
        await page.waitForTimeout(500)

        //① 預設: 右側, 錨點右上角
        const s0 = await layout()
        expectOk('E2E-052 預設開在節點右側、自右上角起',
            !!s0 && s0.popup.l > s0.node.r && s0.popup.t < s0.node.t && s0.corner === 'top-right',
            `s0=${JSON.stringify(s0)}`)

        //② 選 Left: 資料寫回, 開啟中之 popup 不移位
        const s1 = await chooseDirection('Left')
        expectOk('E2E-052 選 Left 後 node.popupDirection 為 left', (await popupDirection()) === 'left', `popupDirection=${await popupDirection()}`)
        expectOk('E2E-052 開啟中改方向: popup 不移位(下次開啟生效)',
            !!s1 && Math.abs(s1.popup.l - s0.popup.l) < 1 && Math.abs(s1.popup.t - s0.popup.t) < 1 && s1.corner === 'top-right',
            `before=${JSON.stringify(s0 && s0.popup)} after=${JSON.stringify(s1 && s1.popup)} corner=${s1 && s1.corner}`)

        //③ 重開: 左側, 錨點左上角
        const sL = await reopen()
        expectOk('E2E-052 Left: 開在節點左側、錨點左上角、不與節點重疊',
            !!sL && sL.popup.r < sL.node.l && sL.corner === 'top-left' && disjoint(sL),
            `sL=${JSON.stringify(sL)}`)
        await shot(page, 'flow-E2E-052-popup-direction-left', { clip: unionClip(sL), parkMouse: false })

        //④ Bottom: 下方, 錨點右下角
        await chooseDirection('Bottom')
        expectOk('E2E-052 選 Bottom 後 node.popupDirection 為 bottom', (await popupDirection()) === 'bottom', `popupDirection=${await popupDirection()}`)
        const sB = await reopen()
        expectOk('E2E-052 Bottom: 開在節點下方、錨點右下角、不與節點重疊',
            !!sB && sB.popup.t > sB.node.b && sB.corner === 'bottom-right' && disjoint(sB),
            `sB=${JSON.stringify(sB)}`)
        await shot(page, 'flow-E2E-052-popup-direction-bottom', { clip: unionClip(sB), parkMouse: false })

        //⑤ Top: 上方, 錨點右上角
        await chooseDirection('Top')
        expectOk('E2E-052 選 Top 後 node.popupDirection 為 top', (await popupDirection()) === 'top', `popupDirection=${await popupDirection()}`)
        const sT = await reopen()
        expectOk('E2E-052 Top: 開在節點上方、錨點右上角、不與節點重疊',
            !!sT && sT.popup.b < sT.node.t && sT.corner === 'top-right' && disjoint(sT),
            `sT=${JSON.stringify(sT)}`)
        await shot(page, 'flow-E2E-052-popup-direction-top', { clip: unionClip(sT), parkMouse: false })
    }),

    mkCase('E2E-053', 'conn-popup-direction', async (page) => {
        //spec 契約 §6: 連線設定 popup 開在 popupDirection 所指之 label 外側(與節點同一規則), 錨點位於 label 該側之角;
        //開啟期間凍結, 下次開啟生效。
        //真實 user path: ①雙擊連線 label 開設定 popup(預設右側) ②點 Advanced 群標題展開 ③點 Popup Direction 下拉選方向
        //               ④點空白關閉 ⑤再雙擊 label 開啟 → 看 popup 開在哪一側; 依序 Left → Bottom → Top
        const CID = 'e1-3'
        const layout = () => page.evaluate((cid) => {
            const form = document.querySelector('.vue-flow__settings-form')
            const g = document.querySelector(`.vue-flow__edge[data-id="${cid}"]`)
            const lb = g && g.querySelector('.vue-flow__edge-label')
            const a = g && g.querySelector('.vue-flow__edge-settings-anchor')
            if (!form || !lb) return null
            const box = (b) => ({ l: +b.left.toFixed(1), t: +b.top.toFixed(1), r: +b.right.toFixed(1), b: +b.bottom.toFixed(1) })
            return {
                popup: box(form.getBoundingClientRect()),
                label: box(lb.getBoundingClientRect()),
                corner: a ? ([...a.classList].find(c => /--(top|bottom)-(left|right)$/.test(c)) || '').replace('vue-flow__edge-settings-anchor--', '') : null,
            }
        }, CID)
        const disjoint = (s) => s.popup.r <= s.label.l || s.popup.l >= s.label.r || s.popup.b <= s.label.t || s.popup.t >= s.label.b
        const unionClip = (s) => {
            const x = Math.min(s.popup.l, s.label.l)
            const y = Math.min(s.popup.t, s.label.t)
            return clipAround({ x, y, width: Math.max(s.popup.r, s.label.r) - x, height: Math.max(s.popup.b, s.label.b) - y }, 12)
        }
        //選方向: 展開 Advanced → 開下拉 → 點選項(真實點擊); 回傳選取當下之版面(驗開啟中凍結)
        const chooseDirection = async (optionText) => {
            await openSettingsGroup(page, 'Advanced')
            await selectByClick(page, 'Popup Direction', optionText)
            await page.mouse.move(0, 0)
            await page.waitForTimeout(300)
            return layout()
        }
        //連線表單(6 群)高於節點表單, label 置中時開在上/下方會超出圖台; 重開前依方向取景(setup, 非 act), 使 popup 整個落在圖台內
        const FRAME_Y = { left: 0.4, bottom: 0.2, top: 0.8 }
        const reopen = async (dir) => {
            const blank = await blankPoint(page)
            await page.mouse.click(blank.x, blank.y)
            await page.waitForTimeout(400)
            await centerOnConnLabel(page, CID, FRAME_Y[dir])
            await page.waitForTimeout(300)
            await openEdgeSettings(page, CID)
            await page.mouse.move(0, 0)
            await page.waitForTimeout(500)
            return layout()
        }
        //截圖範圍須在圖台內(取景之前置條件, 非受測行為): 超出即表示取景失效, 直接拋錯而不拍入 demo 頁面之其他元素
        const shotInCanvas = async (name, clip) => {
            const c = await getContainerRect(page)
            const ok = clip.x >= c.left && clip.y >= c.top && clip.x + clip.width <= c.left + c.width && clip.y + clip.height <= c.top + c.height
            if (!ok) throw new Error(`${name}: 截圖範圍超出圖台 clip=${JSON.stringify(clip)} canvas=${JSON.stringify(c)}`)
            await shot(page, name, { clip, parkMouse: false })
        }
        const popupDirection = () => evalVm(page, `return vm.conns.find(c => c.id === '${CID}').popupDirection`)

        await centerOnConnLabel(page, CID)
        await page.waitForTimeout(300)
        await openEdgeSettings(page, CID)
        await page.mouse.move(0, 0)
        await page.waitForTimeout(500)

        //① 預設: label 右側, 錨點右上角
        const s0 = await layout()
        expectOk('E2E-053 預設開在 label 右側、自右上角起',
            !!s0 && s0.popup.l > s0.label.r && s0.popup.t < s0.label.t && s0.corner === 'top-right',
            `s0=${JSON.stringify(s0)}`)

        //② 選 Left: 資料寫回, 開啟中之 popup 不移位
        const s1 = await chooseDirection('Left')
        expectOk('E2E-053 選 Left 後 conn.popupDirection 為 left', (await popupDirection()) === 'left', `popupDirection=${await popupDirection()}`)
        expectOk('E2E-053 開啟中改方向: popup 不移位(下次開啟生效)',
            !!s1 && Math.abs(s1.popup.l - s0.popup.l) < 1 && Math.abs(s1.popup.t - s0.popup.t) < 1 && s1.corner === 'top-right',
            `before=${JSON.stringify(s0 && s0.popup)} after=${JSON.stringify(s1 && s1.popup)} corner=${s1 && s1.corner}`)

        //③ 重開: label 左側, 錨點左上角
        const sL = await reopen('left')
        expectOk('E2E-053 Left: 開在 label 左側、錨點左上角、不與 label 重疊',
            !!sL && sL.popup.r < sL.label.l && sL.corner === 'top-left' && disjoint(sL),
            `sL=${JSON.stringify(sL)}`)
        await shotInCanvas('flow-E2E-053-conn-popup-direction-left', unionClip(sL))

        //④ Bottom: label 下方, 錨點右下角
        await chooseDirection('Bottom')
        expectOk('E2E-053 選 Bottom 後 conn.popupDirection 為 bottom', (await popupDirection()) === 'bottom', `popupDirection=${await popupDirection()}`)
        const sB = await reopen('bottom')
        expectOk('E2E-053 Bottom: 開在 label 下方、錨點右下角、不與 label 重疊',
            !!sB && sB.popup.t > sB.label.b && sB.corner === 'bottom-right' && disjoint(sB),
            `sB=${JSON.stringify(sB)}`)
        await shotInCanvas('flow-E2E-053-conn-popup-direction-bottom', unionClip(sB))

        //⑤ Top: label 上方, 錨點右上角
        await chooseDirection('Top')
        expectOk('E2E-053 選 Top 後 conn.popupDirection 為 top', (await popupDirection()) === 'top', `popupDirection=${await popupDirection()}`)
        const sT = await reopen('top')
        expectOk('E2E-053 Top: 開在 label 上方、錨點右上角、不與 label 重疊',
            !!sT && sT.popup.b < sT.label.t && sT.corner === 'top-right' && disjoint(sT),
            `sT=${JSON.stringify(sT)}`)
        await shotInCanvas('flow-E2E-053-conn-popup-direction-top', unionClip(sT))
    }),

    //─── E2E-054~059: 節點圓角、節點 slot、fitView 續行、四角區之錨點、箭頭段取直(語意斷言, 無標準圖; 宿主掛載見 test/tools/e2eHostFlow.mjs)───

    mkCase('E2E-054', 'node-border-radius', async (page) => {
        const nodes = [
            { id: 'a', name: 'A', position: { x: 40, y: 40 }, width: 100, height: 60 },
            { id: 'r', name: 'R', position: { x: 200, y: 40 }, width: 100, height: 60, class: 'host-r' },
            { id: 's', name: 'S', position: { x: 360, y: 40 }, width: 100, height: 60, style: { borderTopLeftRadius: '20px' } },
            { id: 'c', name: 'C', position: { x: 520, y: 40 }, width: 60, height: 60, shape: 'diamond' },
            { id: 'n', name: 'N', position: { x: 40, y: 160 }, width: 100, height: 60, borderRadius: '8' },
            { id: 'x', name: 'X', position: { x: 200, y: 160 }, width: 100, height: 60, borderRadius: -2 },
        ]
        await mountHostFlow(page, { opt: { width: 800, height: 400, nodes, conns: [], fitViewOnInit: false, defNodeBorderRadius: null }, css: '.vue-flow__node.host-r { border-radius: 10px; }' })
        const radii = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#host-box .vue-flow__node')].map((el) => {
            const s = getComputedStyle(el)
            return [el.getAttribute('data-id'), [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].join(' ')]
        })))
        const all = (v) => `${v} ${v} ${v} ${v}`
        const r0 = await radii()
        expectOk('E2E-054 未給新選項: 矩形四角為樣式表之 3px', r0.a === all('3px'), JSON.stringify(r0))
        expectOk('E2E-054 未給新選項: 宿主自身之 CSS 照常作用', r0.r === all('10px'), JSON.stringify(r0))
        expectOk('E2E-054 node.style 之分角照舊(其餘 3px)', r0.s === '20px 3px 3px 3px', JSON.stringify(r0))
        expectOk('E2E-054 菱形容器圓角 0', r0.c === all('0px'), JSON.stringify(r0))
        expectOk('E2E-054 node.borderRadius(數字字串)生效', r0.n === all('8px'), JSON.stringify(r0))
        expectOk('E2E-054 node.borderRadius 無效且 opt 未給 → 3px', r0.x === all('3px'), JSON.stringify(r0))

        await evalHost(page, 'host.opt.defNodeBorderRadius = [12, 4, 0, 4]')
        await page.waitForFunction(() => getComputedStyle(document.querySelector('#host-box .vue-flow__node[data-id="a"]')).borderTopLeftRadius === '12px', null, { timeout: 5000 })
        const r1 = await radii()
        expectOk('E2E-054 opt 陣列: 左上/右上/右下/左下各別', r1.a === '12px 4px 0px 4px', JSON.stringify(r1))
        expectOk('E2E-054 節點層仍覆寫; 節點無效值回退 opt', r1.n === all('8px') && r1.x === '12px 4px 0px 4px', JSON.stringify(r1))
        expectOk('E2E-054 node.style 給圓角者整組不套用', r1.s === '20px 3px 3px 3px', JSON.stringify(r1))
        expectOk('E2E-054 菱形不套用', r1.c === all('0px'), JSON.stringify(r1))

        //宿主把分角清為 null(未宣告)→ 改用 opt 之四角, 空值不得清掉簡寫中之該角
        await evalHost(page, 'host.opt.nodes.find(n => n.id === "s").style = { borderTopLeftRadius: null }')
        await page.waitForTimeout(200)
        const r2 = await radii()
        expectOk('E2E-054 node.style 分角清為 null → 套用 opt 之四角', r2.s === '12px 4px 0px 4px', JSON.stringify(r2))
    }),

    mkCase('E2E-055', 'node-slot-layout', async (page) => {
        const opt = () => ({
            width: 800,
            height: 600,
            fitViewOnInit: false,
            nodes: [
                { id: 'a', name: 'A', position: { x: 80, y: 100 }, width: 120, height: 60, edgeWidth: 3 },
                { id: 'b', name: 'B', position: { x: 360, y: 220 }, width: 120, height: 60 },
                { id: 'c', name: 'C', position: { x: 80, y: 300 }, width: 80, height: 80, shape: 'diamond' },
            ],
            conns: [{ id: 'e', from: 'a', to: 'b' }],
        })
        const measure = () => page.evaluate(() => {
            const rect = (el) => {
                const r = el.getBoundingClientRect()
                return [r.left, r.top, r.width, r.height].map(v => Math.round(v * 100) / 100).join(',')
            }
            const nodes = [...document.querySelectorAll('#host-box .vue-flow__node')]
            return {
                size: nodes.map(el => `${el.offsetWidth}x${el.offsetHeight}`).join(' '),
                rects: nodes.map(rect).join(' '),
                handles: [...document.querySelectorAll('#host-box .vue-flow__handle')].map(rect).join(' '),
                edge: document.querySelector('#host-box .vue-flow__edge[data-id="e"] path').getAttribute('d'),
            }
        })
        const fit = () => evalHost(page, 'flow.fitView(20); const v = flow.viewport; return [v.x, v.y, v.zoom].map(n => n.toFixed(6)).join(",")')
        await mountHostFlow(page, { opt: opt() })
        const plain = await measure()
        const fitPlain = await fit()
        const REGIONS = ['top', 'right', 'bottom', 'left', 'top-left', 'top-right', 'bottom-right', 'bottom-left']
        await mountHostFlow(page, { opt: opt(), content: 'fill', outer: REGIONS })
        const slotted = await measure()
        const fitSlotted = await fit()
        expectOk('E2E-055 給 slot 後節點實測尺寸不變', slotted.size === plain.size && slotted.rects === plain.rects, `${plain.rects} → ${slotted.rects}`)
        expectOk('E2E-055 連接點位置與連線端點不變', slotted.handles === plain.handles && slotted.edge === plain.edge, `${plain.edge} → ${slotted.edge}`)
        expectOk('E2E-055 fitView 範圍不受外圍內容影響', fitSlotted === fitPlain, `${fitPlain} → ${fitSlotted}`)

        await evalHost(page, 'flow.setViewport({ x: 0, y: 0, zoom: 1 }); return true')
        await page.waitForTimeout(100)
        const near = (p, q) => Math.abs(p - q) <= 0.5
        const A = await hostRect(page, nodeSel('a'))
        const R = {}
        for (const r of REGIONS) R[r] = await hostRect(page, `${nodeSel('a')} .vue-flow__node-outer--${r}`)
        expectOk('E2E-055 四邊區貼齊外框外側並於該邊置中',
            near(R.top.bottom, A.top) && near(R.top.cx, A.cx) && near(R.bottom.top, A.bottom) && near(R.bottom.cx, A.cx) &&
            near(R.left.right, A.left) && near(R.left.cy, A.cy) && near(R.right.left, A.right) && near(R.right.cy, A.cy),
            JSON.stringify({ A, top: R.top, bottom: R.bottom, left: R.left, right: R.right }))
        //spec §13.2: 四角以外框線(中心線)為準; A 未給圓角 → 預設 'arc' 退回直角, 中心在外框線之直角角點(外框寬 3 → 外框盒之角往內 1.5)
        const hb = 3 / 2
        expectOk('E2E-055 四角區中心對齊外框線之直角角點(外框盒之角往內 bw/2)',
            near(R['top-left'].cx, A.left + hb) && near(R['top-left'].cy, A.top + hb) && near(R['top-right'].cx, A.right - hb) && near(R['top-right'].cy, A.top + hb) &&
            near(R['bottom-right'].cx, A.right - hb) && near(R['bottom-right'].cy, A.bottom - hb) && near(R['bottom-left'].cx, A.left + hb) && near(R['bottom-left'].cy, A.bottom - hb),
            JSON.stringify({ A, tl: R['top-left'], br: R['bottom-right'] }))
        const C = await hostRect(page, nodeSel('c'))
        const CR = await hostRect(page, `${nodeSel('c')} .vue-flow__node-outer--right`)
        expectOk('E2E-055 菱形之外圍區以外接矩形定位(外框寬 0)', near(CR.left, C.right) && near(CR.cy, C.cy), JSON.stringify({ C, CR }))
        const content = await hostRect(page, `${nodeSel('a')} .h-content`)
        const css = await page.evaluate(() => {
            const area = document.querySelector('#host-box .vue-flow__node[data-id="a"] .vue-flow__node-content')
            const outer = document.querySelector('#host-box .vue-flow__node[data-id="a"] .vue-flow__node-outer')
            return { padding: getComputedStyle(area).padding, areaWs: getComputedStyle(area).whiteSpace, outerWs: getComputedStyle(outer).whiteSpace }
        })
        expectOk('E2E-055 內容區內距 0、鋪滿外框內側', css.padding === '0px' && near(content.left, A.left + 3) && near(content.top, A.top + 3) && near(content.width, A.width - 6) && near(content.height, A.height - 6), JSON.stringify({ css, content, A }))
        expectOk('E2E-055 內容區與外圍區之 white-space 還原為 normal', css.areaWs === 'normal' && css.outerWs === 'normal', JSON.stringify(css))

        //框選以節點盒為準: 框只蓋到下方外圍區 → 不選; 框碰到節點盒 → 選(Shift 拖曳, 起點在空白畫布)
        const B = await hostRect(page, nodeSel('b'))
        const boxSelect = async (x1, y1, x2, y2) => {
            await page.keyboard.down('Shift')
            await page.mouse.move(x1, y1)
            await page.mouse.down()
            await page.mouse.move(x2, y2, { steps: 8 })
            await page.mouse.up()
            await page.keyboard.up('Shift')
            await page.waitForTimeout(150)
            return evalHost(page, 'return flow.selectedNodes.slice()')
        }
        const sel1 = await boxSelect(B.left + 20, B.bottom + 60, B.right - 20, B.bottom + 3)
        expectOk('E2E-055 框只蓋到外圍區 → 不選取', !sel1.includes('b'), JSON.stringify(sel1))
        const sel2 = await boxSelect(B.left + 20, B.bottom + 60, B.right - 20, B.bottom - 5)
        expectOk('E2E-055 框碰到節點盒 → 選取(對照)', sel2.includes('b'), JSON.stringify(sel2))
    }),

    mkCase('E2E-056', 'node-slot-interaction', async (page) => {
        const REGIONS = ['top', 'right', 'bottom', 'left', 'top-left', 'top-right', 'bottom-right', 'bottom-left']
        const nodes = [
            { id: 'a', name: 'A', position: { x: 80, y: 120 }, width: 120, height: 60 },
            { id: 'b', name: 'B', position: { x: 360, y: 120 }, width: 120, height: 60 },
        ]
        //外圍內容刻意大於連接點與四角把手, 使重疊成立
        await mountHostFlow(page, { opt: { width: 800, height: 500, nodes, conns: [], fitViewOnInit: false }, content: 'toggle', outer: REGIONS, outerSize: [24, 18], popup: true })
        const clicks = async () => (await hostEvents(page)).filter(e => e[0] === 'node-click').map(e => e[1])
        const A = await hostRect(page, nodeSel('a'))
        const B = await hostRect(page, nodeSel('b'))

        //① 點角標之盒外部分: 視同點節點(node-click、選取), 但不開資訊 popup(250ms 之延後開啟期滿後觀察)
        await page.mouse.click(B.right + 9, B.top - 6)
        await page.waitForTimeout(700)
        expectOk('E2E-056 點外圍區發 node-click 並選取該節點', (await clicks()).join() === 'b' && (await evalHost(page, 'return flow.selectedNodes.join()')) === 'b', JSON.stringify(await clicks()))
        expectOk('E2E-056 點外圍區不開資訊 popup', (await popupVisible(page, 'b')) === false, 'popup b visible')

        //② 點節點盒(內容依 selected 切換 class 與文字): 照常開資訊 popup(對照① 之負向)
        await page.mouse.click(A.cx, A.cy)
        await page.waitForFunction(() => [...document.querySelectorAll('.h-popup')].some(el => el.textContent === 'popup-a' && el.getBoundingClientRect().width > 0), null, { timeout: 5000 }).catch(() => {})
        expectOk('E2E-056 點節點盒內容照常開資訊 popup', await popupVisible(page, 'a'), `clicks=${JSON.stringify(await clicks())}`)
        expectOk('E2E-056 scope.selected 傳到內容區', (await page.locator(`#host-box ${nodeSel('a')} .h-content`).textContent()) === 'S', 'not S')
        await page.mouse.click(600, 420)
        await page.waitForTimeout(200)

        //③ 自下方外圍區按下拖曳: 節點移動相同位移
        const bo = await hostRect(page, `${nodeSel('b')} .vue-flow__node-outer--bottom`)
        await page.mouse.move(bo.cx, bo.cy)
        await page.mouse.down()
        await page.mouse.move(bo.cx + 40, bo.cy + 30, { steps: 8 })
        await page.mouse.up()
        await page.waitForTimeout(200)
        const pb = await evalHost(page, 'return { ...flow.nodes.find(n => n.id === "b").position }')
        expectOk('E2E-056 自外圍區拖曳移動節點', Math.abs(pb.x - 400) < 1 && Math.abs(pb.y - 150) < 1 && (await hostEvents(page)).some(e => e[0] === 'update:nodes'), JSON.stringify(pb))

        //④ 四角縮放把手在角標之上: 命中者為把手, 拖曳改尺寸
        await page.mouse.move(A.cx, A.cy)
        await page.waitForTimeout(300)
        const corner = await hostRect(page, `${nodeSel('a')} .vue-flow__resize--top-left`)
        const hitCorner = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y).className, { x: corner.cx, y: corner.cy })
        expectOk('E2E-056 角上之命中者為縮放把手(不被角標蓋住)', String(hitCorner).includes('vue-flow__resize--top-left'), String(hitCorner))
        await page.mouse.move(corner.cx, corner.cy)
        await page.mouse.down()
        await page.mouse.move(corner.cx - 20, corner.cy - 10, { steps: 8 })
        await page.mouse.up()
        await page.waitForTimeout(200)
        const na = await evalHost(page, 'const n = flow.nodes.find(n => n.id === "a"); return { w: n.width, h: n.height }')
        expectOk('E2E-056 角標下仍可縮放', Math.abs(na.w - 140) < 1.5 && Math.abs(na.h - 70) < 1.5, JSON.stringify(na))

        //⑤ 連接點在邊區之上: 自 a 右側把手拉線至 b 左側把手(兩端皆有外圍內容重疊)
        const A2 = await hostRect(page, nodeSel('a'))
        await page.mouse.move(A2.cx, A2.cy)
        await page.waitForTimeout(200)
        const from = await hostRect(page, `${nodeSel('a')} .vue-flow__handle--right`)
        const to = await hostRect(page, `${nodeSel('b')} .vue-flow__handle--left`)
        const hit = await page.evaluate((pts) => pts.map(p => String(document.elementFromPoint(p.x, p.y).className)), [{ x: from.cx + 3, y: from.cy }, { x: to.cx - 3, y: to.cy }])
        expectOk('E2E-056 邊中點之命中者為連接點(含外圍內容重疊之外半)', hit.every(h => h.includes('vue-flow__handle')), JSON.stringify(hit))
        await page.mouse.move(from.cx + 3, from.cy)
        await page.mouse.down()
        await page.mouse.move(to.cx - 3, to.cy, { steps: 12 })
        await page.mouse.up()
        await page.waitForTimeout(200)
        const conns = await evalHost(page, 'return flow.conns.map(c => c.from + ">" + c.to).join()')
        expectOk('E2E-056 邊區下仍可建線', conns === 'a>b', conns)
    }),

    mkCase('E2E-057', 'fitview-resize-continue', async (page) => {
        const nodes = [
            { id: 'p', name: 'P', position: { x: 0, y: 0 }, width: 100, height: 40 },
            { id: 'q', name: 'Q', position: { x: 1500, y: 1100 }, width: 100, height: 40 },
            { id: 'z', name: 'Z', position: { x: 4000, y: 4000 }, width: 100, height: 40 },
        ]
        await mountHostFlow(page, { opt: { width: 800, height: 600, nodes, conns: [], fitViewOnInit: false } })
        const bounds = nodesBounds(nodes.filter(n => n.id !== 'z'), null, null)
        const t600 = computeFitView(bounds, { width: 800, height: 600 }, { padding: 20, maxZoom: 2 })
        const t300 = computeFitView(bounds, { width: 800, height: 300 }, { padding: 20, maxZoom: 2 })
        //[未走 UI] fitView 與改畫布尺寸皆為宿主程式呼叫(元件無對應之使用者操作)
        const ret = await evalHost(page, 'return flow.fitView(20, { nodeIds: ["p", "q"], duration: 2000 })')
        await page.waitForFunction(() => window.__host.$refs.flow.viewport.zoom < 0.97, null, { timeout: 8000 })
        const mid = await evalHost(page, 'const v = { ...flow.viewport }; host.opt.height = 300; return v')
        await page.waitForFunction(() => window.__hostEv.some(e => e[0] === 'viewport-change'), null, { timeout: 10000 })
        const end = await evalHost(page, 'return { ...flow.viewport }')
        const box = await hostRect(page, '.vue-flow')
        expectOk('E2E-057 前置: 改尺寸時動畫仍在途中', ret === true && Math.abs(mid.zoom - t600.zoom) > 0.01, JSON.stringify({ ret, mid, t600 }))
        expectOk('E2E-057 畫布實際高度已改為 300', Math.abs(box.height - 300) < 0.5, JSON.stringify(box))
        expectOk('E2E-057 動畫結束於以新尺寸計算之 fit',
            Math.abs(end.zoom - t300.zoom) < 1e-3 && Math.abs(end.x - t300.x) < 0.5 && Math.abs(end.y - t300.y) < 0.5,
            JSON.stringify({ end, t300, t600 }))
        expectOk('E2E-057 結束時只發一次 viewport-change', (await hostEvents(page)).filter(e => e[0] === 'viewport-change').length === 1, 'count!=1')
    }),

    mkCase('E2E-058', 'node-outer-corner-arc', async (page) => {
        //四角半徑、寬高、外框寬逐一相異; s 之相鄰半徑和超過邊長(瀏覽器等比縮小, f = 50/60); u 於節點層指定 'arc', o 指定 'box'; n 之外框寬 0
        const RECTS = {
            p: { r: [14, 14, 14, 14], w: 64, h: 64, bw: 2 },
            q: { r: [32, 12, 12, 32], w: 64, h: 64, bw: 2 },
            s: { r: [40, 32, 12, 20], w: 64, h: 50, bw: 1 },
            t: { r: [18, 6, 10, 14], w: 120, h: 50, bw: 3 },
            u: { r: [20, 16, 8, 4], w: 90, h: 56, bw: 2, anchor: 'arc' },
            n: { r: [14, 14, 14, 14], w: 64, h: 64, bw: 0 },
        }
        //w: 半徑與外框寬 4 之界線(左上 1 < 2、右下 2 = bw/2 → 外框線之角為直角; 右上 6、左下 14 → 在弧上)
        const SMALL = { r: [1, 6, 2, 14], w: 80, h: 60, bw: 4 }
        const nodes = [
            ...Object.entries(RECTS).map(([id, o], i) => ({ id, name: id.toUpperCase(), position: { x: 40 + i * 150, y: 80 }, width: o.w, height: o.h, edgeWidth: o.bw, borderRadius: o.r, ...(o.anchor ? { outerCornerAnchor: o.anchor } : {}) })),
            { id: 'd', name: 'D', position: { x: 40, y: 260 }, width: 80, height: 80, shape: 'diamond', borderRadius: 12 },
            { id: 'z', name: 'Z', position: { x: 200, y: 260 }, width: 100, height: 40 }, //未給圓角(樣式表 3px)
            { id: 'o', name: 'O', position: { x: 360, y: 260 }, width: 80, height: 60, edgeWidth: 2, borderRadius: 14, outerCornerAnchor: 'box' },
            //宿主以 node.style 之 max-width 使外框盒窄於宣告寬(100 → 60): 縮放須依實際外框盒(f = 60/100 → r = 30), 非宣告值(r = 40)
            { id: 'm', name: 'M', position: { x: 520, y: 260 }, width: 100, height: 80, borderRadius: 50, style: { maxWidth: '60px' } },
            { id: 'w', name: 'W', position: { x: 680, y: 260 }, width: SMALL.w, height: SMALL.h, edgeWidth: SMALL.bw, borderRadius: SMALL.r },
        ]
        const CORNERS = ['top-left', 'top-right', 'bottom-right', 'bottom-left']
        //各節點之外框寬(錨點以外框線〔中心線, 距外緣 bw/2〕為準): 未給 edgeWidth 者為預設 1, 菱形之容器無外框(0)
        const BW = { ...Object.fromEntries(Object.entries(RECTS).map(([id, o]) => [id, o.bw])), d: 0, z: 1, o: 2, m: 1, w: SMALL.bw }
        const opt = (anchor) => ({ width: 900, height: 500, nodes: JSON.parse(JSON.stringify(nodes)), conns: [], fitViewOnInit: false, ...(anchor ? { defNodeOuterCornerAnchor: anchor } : {}) })
        //各角區之中心與節點外框盒(client 座標; 視口 zoom 1)
        const centers = () => page.evaluate((corners) => {
            const out = {}
            for (const el of document.querySelectorAll('#host-box .vue-flow__node')) {
                const id = el.getAttribute('data-id')
                const b = el.getBoundingClientRect()
                out[id] = { box: [b.left, b.top, b.right, b.bottom], size: `${el.offsetWidth}x${el.offsetHeight}` }
                for (const c of corners) {
                    const r = el.querySelector('.vue-flow__node-outer--' + c).getBoundingClientRect()
                    out[id][c] = [r.left + r.width / 2, r.top + r.height / 2]
                }
            }
            return out
        }, CORNERS)
        const mountAt = async (anchor) => {
            await mountHostFlow(page, { opt: opt(anchor), outer: CORNERS, outerSize: [10, 10] })
            await evalHost(page, 'flow.setViewport({ x: 0, y: 0, zoom: 1 }); return true')
            await page.waitForTimeout(100)
            return centers()
        }
        const near = (p, q, tol = 0.5) => Math.abs(p - q) <= tol
        //外框線之錨點與外緣之錨點之差: 直角每軸 bw/2、圓角徑向 bw/2(每軸 bw/(2√2)); bw 1 時 0.5px／0.35px, 0.5px 之容差分不出, 以 0.2px 判定(實測誤差見下方之量測輸出)
        const TOL = 0.2
        //oracle(另算, 不取原始碼): CSS 實際之半徑 = 宣告值 × f, f = min(1, 各邊長 / 該邊兩角半徑和)
        const effR = (o) => {
            const [tl, tr, br, bl] = o.r
            const f = Math.min(1, o.w / (tl + tr), o.h / (tr + br), o.w / (br + bl), o.h / (tl + bl))
            return o.r.map(x => x * f)
        }
        //各角之弧心(client 座標)與「向外」之 45° 單位方向
        const arcGeom = (box, corner, r) => {
            const [L, T, R, B] = box
            if (corner === 'top-left') return { cx: L + r, cy: T + r, ux: -1, uy: -1 }
            if (corner === 'top-right') return { cx: R - r, cy: T + r, ux: 1, uy: -1 }
            if (corner === 'bottom-right') return { cx: R - r, cy: B - r, ux: 1, uy: 1 }
            return { cx: L + r, cy: B - r, ux: -1, uy: 1 }
        }
        const cornerOf = (b, c) => [c.includes('left') ? b[0] : b[2], c.includes('top') ? b[1] : b[3]]
        //某角之中心是否在「外框盒之角往內 h(兩軸)」之點; h = bw/2 即外框線之直角角點, h = 0 即外緣之直角角點
        const atInset = (m, id, c, h) => {
            const [x, y] = cornerOf(m[id].box, c)
            return near(m[id][c][0], x + (c.includes('left') ? h : -h), TOL) && near(m[id][c][1], y + (c.includes('top') ? h : -h), TOL)
        }
        //外框線之直角角點: 外框盒之角往內 bw/2(兩軸)
        const atSquare = (m, id, bw = BW[id]) => CORNERS.every(c => atInset(m, id, c, bw / 2))
        //外緣之直角角點(1.1.64 以前之 'box'): 供「已不在外緣」之負向判定
        const atOuterSquare = (m, id) => CORNERS.every(c => atInset(m, id, c, 0))

        //(1) 未給選項(預設)與明確 'arc': 兩者逐值相同
        const plain = await mountAt(null)
        const arc = await mountAt('arc')
        expectOk(`E2E-058 未給選項(預設)與 'arc' 之各區位置逐值相同`, JSON.stringify(arc) === JSON.stringify(plain), `${JSON.stringify(plain)} → ${JSON.stringify(arc)}`)

        //(2) 'arc': 中心在外框線(中心線)之圓弧上——距弧心 = 實際外緣半徑 − bw/2(各角之 r 皆 > bw/2), 方向為 45°
        //    弧心同外緣圓弧之心(外框盒之角往內 r); 外框線之半徑比外緣小 bw/2
        //arcErr: 某角之中心對該弧(半徑 rc、心在往內 r 處)之偏差
        const arcErr = (m, id, c, r, bw) => {
            const g = arcGeom(m[id].box, c, r)
            const [x, y] = m[id][c]
            const dx = (x - g.cx) * g.ux
            const dy = (y - g.cy) * g.uy
            const dist = Math.hypot(dx, dy)
            const rc = r - bw / 2
            return { dist, dx, dy, rc, ok: near(dist, rc, TOL) && near(dx, dy, TOL) && dx >= -TOL && dy >= -TOL }
        }
        const bad = []
        let maxDistErr = 0
        let maxAxisDiff = 0
        let minOuterGap = Infinity
        for (const [id, o] of Object.entries(RECTS)) {
            const r = effR(o)
            CORNERS.forEach((c, i) => {
                const a = arcErr(plain, id, c, r[i], o.bw)
                maxDistErr = Math.max(maxDistErr, Math.abs(a.dist - a.rc))
                maxAxisDiff = Math.max(maxAxisDiff, Math.abs(a.dx - a.dy))
                if (o.bw > 0) minOuterGap = Math.min(minOuterGap, r[i] - a.dist) //距外緣圓弧之距離(應 = bw/2 > 0)
                if (!a.ok) bad.push({ id, c, r: r[i], rc: a.rc, dist: a.dist, dx: a.dx, dy: a.dy })
            })
        }
        console.log(`      量測(預設 'arc', ${Object.keys(RECTS).length * 4} 角): |距弧心 − 外框線半徑| 最大 ${maxDistErr.toFixed(4)}px, |Δx − Δy| 最大 ${maxAxisDiff.toFixed(4)}px, 有外框者距外緣圓弧最小 ${minOuterGap.toFixed(4)}px`)
        expectOk(`E2E-058 預設: 四角區中心在外框線之圓弧上(距弧心 = 實際半徑 − bw/2 ±${TOL}px, 45° 方向; 含需縮放與節點層 'arc', bw 0/1/2/3)`, bad.length === 0, JSON.stringify(bad))
        expectOk(`E2E-058 預設: 菱形(外接矩形)、未給圓角、節點層 'box' 之節點在外框線之直角角點`, atSquare(plain, 'd') && atSquare(plain, 'z') && atSquare(plain, 'o'), JSON.stringify({ d: plain.d, z: plain.z, o: plain.o }))
        expectOk(`E2E-058 預設: 有外框之直角錨點已不在外緣之角(未給圓角 z 之 bw 1、節點層 'box' 之 o 之 bw 2)`, !atOuterSquare(plain, 'z') && !atOuterSquare(plain, 'o'), JSON.stringify({ z: plain.z, o: plain.o }))
        //w: r ≤ bw/2 之角(左上、右下)在外框線之直角角點(內縮 0), 其餘角(右上、左下)在外框線之弧上
        const smallBad = CORNERS.filter((c, i) => {
            const r = SMALL.r[i]
            return !(r <= SMALL.bw / 2 ? atInset(plain, 'w', c, SMALL.bw / 2) : arcErr(plain, 'w', c, r, SMALL.bw).ok)
        })
        expectOk(`E2E-058 預設: 外框寬 4 之節點, 半徑 ≤ bw/2 之角在外框線之直角角點、半徑大者在外框線之弧上`, smallBad.length === 0 && plain.w.size === `${SMALL.w}x${SMALL.h}`, JSON.stringify({ w: plain.w, smallBad }))
        //m: 外框盒以實測(60×80)為準, 半徑依實際寬高縮放(宣告 100×80、半徑 50 → f = min(60/100, 80/100) = 0.6)
        const mR = 50 * Math.min((plain.m.box[2] - plain.m.box[0]) / 100, (plain.m.box[3] - plain.m.box[1]) / 100, 1)
        const mBad = CORNERS.filter(c => !arcErr(plain, 'm', c, mR, BW.m).ok)
        expectOk(`E2E-058 預設: 宿主 max-width 使外框盒窄於宣告時, 角區依實際外框盒之圓弧(寬 ${plain.m.box[2] - plain.m.box[0]}, r=${mR})`, plain.m.box[2] - plain.m.box[0] === 60 && mBad.length === 0, JSON.stringify({ m: plain.m, mBad }))
        expectOk(`E2E-058 各矩形節點之實測尺寸等於宣告值`, Object.entries(RECTS).every(([id, o]) => plain[id].size === `${o.w}x${o.h}`), JSON.stringify(Object.keys(RECTS).map(id => [id, plain[id].size])))

        //(3) 'box': 全部在外框線之直角角點(含 bw 0/1/2/3/4 之節點; 節點層 'arc' 之 u 仍在弧上)
        const box = await mountAt('box')
        const squares = Object.keys(box).filter(id => id !== 'u')
        expectOk(`E2E-058 'box': 四角區中心在外框線之直角角點(外框盒之角往內 bw/2; 節點層 'arc' 者除外)`, squares.every(id => atSquare(box, id)), JSON.stringify(box))
        expectOk(`E2E-058 'box': 節點層 'arc' 之節點仍在弧上(覆寫 opt)`, JSON.stringify(box.u) === JSON.stringify(plain.u) && !atSquare(box, 'u'), JSON.stringify({ box: box.u, plain: plain.u }))
        expectOk(`E2E-058 兩種錨點下節點實測尺寸與外框矩形相同`, Object.keys(box).every(id => box[id].size === plain[id].size && JSON.stringify(box[id].box) === JSON.stringify(plain[id].box)), JSON.stringify({ plain, box }))

        //(4) 以瀏覽器自身之圓角命中判定作旁證(不經上列公式; 中心在外緣上之舊基準亦通過, 鑑別力在上列之量測斷言): 預設 'arc' 之中心沿 45° 往內 2px 命中節點、往外不命中
        //    先量各角區中心, 再暫把節點之子元素設 display: none, 只留節點本身(其行內 width/height 固定, 外框盒不變)受命中判定:
        //    節點之內容(資訊 popup 之觸發區所包之節點本體)於右、下兩側超出內距盒約一個外框寬, 子元素即使 pointer-events: none,
        //    右下角弧外 1.5 倍外框寬內仍命中節點本身(既有現象, 與本選項無關; 實測外框寬 2 → 3px、3 → 4.5px)。
        //    取 2px 而非 1px: Chromium 之 elementFromPoint 於圓角弧線附近有約 1px 之不對稱寬容(純 HTML 之 64×64、半徑 14 實測:
        //    往外 1px 時部分角仍命中, 2px 時四角皆不命中), 1px 會使正確之位置被判為在外。
        //    弧上點與直角角點相距 r(√2 − 1)(半徑 14 為 5.8px), 故 2px 仍分得出兩種錨點。
        //    半徑過小之角(u 之左下 4px: 弧上點距直角角點僅 1.66px)分不出兩種錨點, 只取半徑 ≥ 8 之角
        await mountAt(null)
        //    中心在外框線上(距外緣圓弧 bw/2): 往外取 2 + bw/2, 使該點仍在外緣之外 2px(與改前同一判定距離)
        const HIT_CORNERS = Object.entries(RECTS).flatMap(([id, o]) => CORNERS.filter((c, i) => effR(o)[i] >= 8).map(c => ({ id, c, bw: o.bw })))
        const hits = await page.evaluate((list) => {
            const pts = list.map(({ id, c, bw }) => {
                const el = document.querySelector(`#host-box .vue-flow__node[data-id="${id}"]`)
                const r = el.querySelector('.vue-flow__node-outer--' + c).getBoundingClientRect()
                return { id, el, c, bw, x: r.left + r.width / 2, y: r.top + r.height / 2 }
            })
            const st = document.createElement('style')
            st.textContent = '#host-box .vue-flow__node > * { display: none !important; }'
            document.head.appendChild(st)
            const out = []
            const k = Math.SQRT1_2 * 2
            for (const { id, el, c, bw, x, y } of pts) {
                const ux = c.includes('left') ? -1 : 1
                const uy = c.includes('top') ? -1 : 1
                const kOut = Math.SQRT1_2 * (2 + bw / 2)
                const inEl = document.elementFromPoint(x - ux * k, y - uy * k)
                const outEl = document.elementFromPoint(x + ux * kOut, y + uy * kOut)
                out.push({ id, c, inside: inEl === el, outside: outEl === el })
            }
            st.remove()
            return out
        }, HIT_CORNERS)
        expectOk(`E2E-058 預設: 中心內側 2px 屬節點、外緣外側 2px 不屬節點(瀏覽器之圓角命中, ${hits.length} 角)`, hits.length > 12 && hits.every(h => h.inside && !h.outside), JSON.stringify(hits.filter(h => !h.inside || h.outside)))

        //(5) 巢狀: 'arc' 節點之內另有節點(如 node-content 內放另一個圖台)時, 內層節點之角區不得繼承外層之內縮量
        //    (CSS 自訂屬性會繼承; 樣式表於 .vue-flow__node 重設四個變數)。以同一 scoped 屬性之元素模擬內層節點(只帶 --vf-node-bw)
        const nested = await page.evaluate(() => {
            const outer = document.querySelector('#host-box .vue-flow__node[data-id="p"]')
            const scope = outer.querySelector('.vue-flow__node-outer--top-left').getAttributeNames().filter(a => a.startsWith('data-v-'))
            const inner = document.createElement('div')
            inner.className = 'vue-flow__node'
            inner.setAttribute('style', 'left: 10px; top: 10px; width: 40px; height: 40px; border: 1px solid #999; box-sizing: border-box; --vf-node-bw: 1px;')
            const ir = document.createElement('div')
            ir.className = 'vue-flow__node-outer vue-flow__node-outer--top-left'
            ir.setAttribute('style', 'width: 6px; height: 6px;')
            for (const a of scope) {
                inner.setAttribute(a, '')
                ir.setAttribute(a, '')
            }
            inner.appendChild(ir)
            outer.appendChild(inner)
            const b = inner.getBoundingClientRect()
            const r = ir.getBoundingClientRect()
            const res = {
                scope: scope.length,
                outerVar: getComputedStyle(outer).getPropertyValue('--vf-node-oc-tl').trim(),
                dx: r.left + r.width / 2 - b.left,
                dy: r.top + r.height / 2 - b.top,
            }
            inner.remove()
            return res
        })
        expectOk(`E2E-058 'arc' 節點內之巢狀節點: 角區不繼承外層之內縮量(仍在自身外框線之直角角點, 外框寬 1 → 往內 0.5)`,
            nested.scope > 0 && parseFloat(nested.outerVar) > 1 && near(nested.dx, 0.5, TOL) && near(nested.dy, 0.5, TOL), JSON.stringify(nested))

        //(6) 執行期改為 'box' 再改回 'arc': [未走 UI] 改 opt 為宿主程式呼叫
        await evalHost(page, 'host.$set(host.opt, "defNodeOuterCornerAnchor", "box"); return true')
        await page.waitForTimeout(150)
        const toBox = await centers()
        await evalHost(page, 'host.$set(host.opt, "defNodeOuterCornerAnchor", "arc"); return true')
        await page.waitForTimeout(150)
        const toArc = await centers()
        expectOk(`E2E-058 執行期改 'box' 回直角角點, 改回 'arc' 回弧上`, JSON.stringify(toBox) === JSON.stringify(box) && atSquare(toBox, 'p') && JSON.stringify(toArc) === JSON.stringify(plain) && !atSquare(toArc, 'p'), JSON.stringify({ toBox, toArc }))

        //(7) 執行期改外框寬: 角區隨新外框寬移動('arc' 之 p 在新外框線之弧上、'box' 之 o 往內新的 bw/2); 改回即復原。[未走 UI] 宿主改節點資料
        const setEdgeWidth = async (v) => {
            await evalHost(page, 'for (const n of flow.nodes) if (n.id === "p" || n.id === "o") flow.$set(n, "edgeWidth", arg); return true', v)
            await page.waitForTimeout(150)
            return centers()
        }
        const wide = await setEdgeWidth(8)
        const wideBad = CORNERS.filter((c, i) => !arcErr(wide, 'p', c, effR(RECTS.p)[i], 8).ok)
        expectOk(`E2E-058 執行期把外框寬 2 改 8: 'arc' 之角區在新外框線之弧上、'box' 者往內 4; 節點尺寸不變`,
            wideBad.length === 0 && atSquare(wide, 'o', 8) && wide.p.size === plain.p.size && wide.o.size === plain.o.size, JSON.stringify({ p: wide.p, o: wide.o, wideBad }))
        const back = await setEdgeWidth(2)
        expectOk(`E2E-058 外框寬改回 2: 各區位置與先前逐值相同`, JSON.stringify(back) === JSON.stringify(toArc), JSON.stringify({ back, toArc }))
    }),

    mkCase('E2E-059', 'marker-straight', async (page) => {
        const N = (id, x, y) => ({ id, name: id.toUpperCase(), position: { x, y }, width: 100, height: 40 })
        const nodes = [
            N('a', 40, 40), N('b', 212, 158), //相鄰列: 起點右側(140,60) → 終點左側(212,178), dx 72 dy 118
            N('c', 360, 40), N('d', 380, 200), //起點下 → 終點上
            N('e', 560, 240), N('f', 640, 40), //起點上 → 終點下
            N('g', 360, 320), N('h', 200, 420), //起點左 → 終點右, 兩端箭頭 24px
            N('i', 560, 340), N('j', 760, 470), //含轉折點, 兩端箭頭
            N('k', 40, 380), N('l', 40, 520), //smoothstep 對照
        ]
        const C = (id, from, to, fromPosition, toPosition, extra = {}) => ({ id, from, to, fromPosition, toPosition, markerTo: 'arrowclosed', markerToSize: 14, ...extra })
        const WP = [700, 400]
        const conns = [
            C('e1', 'a', 'b', 'right', 'left'),
            C('e2', 'c', 'd', 'bottom', 'top'),
            C('e3', 'e', 'f', 'top', 'bottom'),
            C('e4', 'g', 'h', 'left', 'right', { markerFrom: 'arrow', markerFromSize: 24, markerToSize: 24 }),
            C('e5', 'i', 'j', 'right', 'left', { markerFrom: 'arrow', markerFromSize: 14, points: [WP] }),
            C('s1', 'k', 'l', 'bottom', 'top', { type: 'smoothstep' }),
        ]
        const NORMAL = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] }
        const sidePoint = (id, side) => {
            const n = nodes.find(x => x.id === id)
            if (side === 'top') return [n.position.x + n.width / 2, n.position.y]
            if (side === 'bottom') return [n.position.x + n.width / 2, n.position.y + n.height]
            if (side === 'left') return [n.position.x, n.position.y + n.height / 2]
            return [n.position.x + n.width, n.position.y + n.height / 2]
        }
        const ENDS = conns.filter(c => c.type !== 'smoothstep').flatMap(c => [
            ...(c.markerFrom ? [{ id: c.id, end: 'from', n: NORMAL[c.fromPosition], tip: sidePoint(c.from, c.fromPosition) }] : []),
            ...(c.markerTo ? [{ id: c.id, end: 'to', n: NORMAL[c.toPosition], tip: sidePoint(c.to, c.toPosition) }] : []),
        ])
        await mountHostFlow(page, { opt: { width: 900, height: 600, nodes, conns, fitViewOnInit: false } })
        await evalHost(page, 'flow.setViewport({ x: 0, y: 0, zoom: 1 }); return true')
        await page.waitForTimeout(150)

        //以瀏覽器自身之路徑幾何(getPointAtLength)量; 箭頭長度 L 取自頁面上該端引用之 <marker>(不經原始碼之函式)
        const measure = () => page.evaluate((ends) => {
            const root = document.querySelector('#host-box')
            return ends.map(({ id, end, n, tip }) => {
                const path = root.querySelector(`.vue-flow__edge[data-id="${id}"] path:not(.vue-flow__edge-interaction)`)
                const url = path.getAttribute(end === 'from' ? 'marker-start' : 'marker-end')
                const mid = url.slice(url.indexOf('#') + 1, -1)
                const mk = [...root.querySelectorAll('marker')].find(m => m.id === mid)
                const xs = (mk.querySelector('path').getAttribute('d').match(/-?\d+(\.\d+)?/g) || []).map(Number).filter((_, i) => i % 2 === 0)
                const L = mk.markerWidth.baseVal.value * (mk.refX.baseVal.value - Math.min(...xs)) / mk.viewBox.baseVal.width
                //箭頭朝向取自路徑切線且起點端反向(量的是路徑方向, 朝向正確須由此屬性保證)
                const orient = mk.getAttribute('orient')
                const total = path.getTotalLength()
                const at = (s) => path.getPointAtLength(s)
                const S = (s) => end === 'from' ? at(s) : at(total - s) //s = 自尖端沿路徑往曲線方向之弧長
                const T = S(0)
                const base = S(L) //距尖端 L 處 = 箭頭底邊
                const inner = S(L + 0.5)
                //底邊點應在中軸上: 尖端 + L × 外向法線
                const offAxis = Math.hypot(base.x - (T.x + L * n[0]), base.y - (T.y + L * n[1]))
                //底邊處切線(自曲線內側指向底邊點之反向 = 沿外向法線離開尖端)與法線之夾角
                const vx = inner.x - base.x
                const vy = inner.y - base.y
                const ang = Math.acos(Math.max(-1, Math.min(1, (vx * n[0] + vy * n[1]) / Math.hypot(vx, vy)))) * 180 / Math.PI
                return { id, end, L, orient, tipErr: Math.hypot(T.x - tip[0], T.y - tip[1]), offAxis, ang }
            })
        }, ENDS)
        const fmt = (m) => m.map(x => `${x.id}.${x.end}: L=${x.L.toFixed(2)} off=${x.offAxis.toFixed(3)} ang=${x.ang.toFixed(3)}`).join('; ')
        const dOf = (id) => page.evaluate((id) => document.querySelector(`#host-box .vue-flow__edge[data-id="${id}"] path:not(.vue-flow__edge-interaction)`).getAttribute('d'), id)
        const wpDist = () => page.evaluate((wp) => {
            const path = document.querySelector('#host-box .vue-flow__edge[data-id="e5"] path:not(.vue-flow__edge-interaction)')
            let best = Infinity
            for (let s = 0; s <= path.getTotalLength(); s += 0.25) {
                const p = path.getPointAtLength(s)
                best = Math.min(best, Math.hypot(p.x - wp[0], p.y - wp[1]))
            }
            return best
        }, WP)

        //(1) 預設(未給任何設定): 各有箭頭之端皆由底邊中點沿中軸進入
        const on = await measure()
        console.log(`      量測(預設取直, ${on.length} 端): ${fmt(on)}`)
        const sdOn = await dOf('s1')
        const wpOn = await wpDist()
        expectOk(`E2E-059 尖端在節點該邊中點(誤差 ≤ 0.5px)`, on.every(x => x.tipErr <= 0.5), JSON.stringify(on.map(x => [x.id, x.end, x.tipErr])))
        expectOk(`E2E-059 各端引用之箭頭朝向依路徑切線(orient=auto-start-reverse, 起點端反向)`, on.every(x => x.orient === 'auto-start-reverse'), JSON.stringify(on.map(x => [x.id, x.end, x.orient])))
        expectOk(`E2E-059 預設: 箭頭底邊點在中軸上(≤ 0.5px)`, on.every(x => x.offAxis <= 0.5), fmt(on))
        expectOk(`E2E-059 預設: 底邊處路徑切線與中軸夾角 ≤ 2°`, on.every(x => x.ang <= 2), fmt(on))
        expectOk(`E2E-059 強制轉折點仍通過轉折點(最近距離 ≤ 1px)`, wpOn <= 1, `dist=${wpOn}`)

        //(2) 關閉(取直功能加入前之行為): 相鄰列那條於底邊處夾角 > 15°(問題重現, 亦為本量法之鑑別力前提)
        //[未走 UI] 改 opt 為宿主程式呼叫
        await evalHost(page, 'host.$set(host.opt, "defConnMarkerStraight", false); return true')
        await page.waitForTimeout(150)
        const off = await measure()
        console.log(`      量測(關閉取直): ${fmt(off)}`)
        const e1off = off.find(x => x.id === 'e1')
        expectOk(`E2E-059 關閉後: 相鄰列連線底邊處夾角 > 15° 且離軸 > 2px`, e1off.ang > 15 && e1off.offAxis > 2, fmt(off))
        expectOk(`E2E-059 smoothstep 之路徑兩種設定逐字相同`, (await dOf('s1')) === sdOn, `${sdOn} → ${await dOf('s1')}`)

        //(3) 改回: 數值復原
        await evalHost(page, 'host.$set(host.opt, "defConnMarkerStraight", true); return true')
        await page.waitForTimeout(150)
        const back = await measure()
        expectOk(`E2E-059 改回取直: 量測值與預設相同且底邊點在中軸上`, JSON.stringify(back) === JSON.stringify(on) && back.every(x => x.offAxis <= 0.5 && x.ang <= 2), `${fmt(on)} → ${fmt(back)}`)
    }),

    // ─── E2E-060~067 子流程(契約 §14): 宿主掛載與資料為 setup(非 act), 其後一律真實滑鼠; 截圖已於 2026-12-09 經業主認可入 test/pics, 照常比對 ───

    mkCase('E2E-060', 'subflow-expand-in-place', async (page) => {
        //①起點: 宿主頁(A 收合)→ ②點 A 左上角之展開鈕(NodeWrapper .vue-flow__node-expand @click)→ ③框就地出現, A1、A2 在框內 → ⑥元件內展開狀態(不寫回宿主)
        await mountSubflowHost(page)
        const A0 = await hostRect(page, nodeSel('A'))
        const B0 = await hostRect(page, nodeSel('B'))
        const C0 = await hostRect(page, nodeSel('C'))
        const pAB0 = await hostConnPath(page, 'cAB')
        const pBC0 = await hostConnPath(page, 'cBC')
        const vp0 = await evalHost(page, 'return { ...flow.viewport }')
        const kids0 = await visibleNodeIds(page, ['A1', 'A2'])
        await clickExpandA(page)
        const F = await hostRect(page, nodeSel('A'))
        const B1 = await hostRect(page, nodeSel('B'))
        const C1 = await hostRect(page, nodeSel('C'))
        const pAB1 = await hostConnPath(page, 'cAB')
        const pBC1 = await hostConnPath(page, 'cBC')
        const vp1 = await evalHost(page, 'return { ...flow.viewport }')
        const title = await page.evaluate(() => (document.querySelector('#host-box .vue-flow__node[data-id="A"] .vue-flow__subflow-title') || {}).textContent)
        const K1 = await hostRect(page, nodeSel('A1'))
        const K2 = await hostRect(page, nodeSel('A2'))
        const evs = await hostEventsOf(page, 'subflow-expand-change')
        expectOk('E2E-060 前置: 收合時 A1、A2 不在畫面上', kids0.length === 0, JSON.stringify(kids0))
        expectOk('E2E-060 框之左上角 = A 原左上角(≤ 0.5px)', Math.abs(F.left - A0.left) <= 0.5 && Math.abs(F.top - A0.top) <= 0.5, JSON.stringify({ A0, F }))
        expectOk('E2E-060 框之尺寸依 §14.3(356×128)', Math.abs(F.width - 356) <= 0.5 && Math.abs(F.height - 128) <= 0.5, JSON.stringify(F))
        expectOk('E2E-060 B、C 不移動(不推擠)', sameRect(B0, B1) && sameRect(C0, C1), JSON.stringify({ B0, B1, C0, C1 }))
        expectOk('E2E-060 B→C 之 d 不變', !!pBC0 && pBC1.d === pBC0.d, `${pBC0 && pBC0.d} → ${pBC1 && pBC1.d}`)
        expectOk('E2E-060 A→B 之 A 端改接框之外框(起點在框之矩形邊上 ≤ 1px)', onRectEdge(pAB1.start, F, 1) && pAB1.d !== pAB0.d, JSON.stringify({ start: pAB1.start, F }))
        //§4.1 連接點為邊之中點 + §14.3 展開後依框之矩形: 起點為框某邊之中點, 且與收合時 A 之起點同一邊(本夾具 B 全在 A 與框之右方, 邊之選擇不因展開而變)
        const side0 = edgeMidSide(pAB0.start, A0, 1)
        const side1 = edgeMidSide(pAB1.start, F, 1)
        expectOk('E2E-060 A→B 之 A 端為框之邊中點且與收合時同邊(≤ 1px)', !!side0 && side1 === side0, JSON.stringify({ side0, side1, s0: pAB0.start, s1: pAB1.start, A0, F }))
        expectOk('E2E-060 視口不變', JSON.stringify(vp1) === JSON.stringify(vp0), `${JSON.stringify(vp0)} → ${JSON.stringify(vp1)}`)
        expectOk('E2E-060 框頭標題為 A 之名稱', String(title).trim() === 'A', String(title))
        expectOk('E2E-060 A1、A2 出現在框內', rectInside(K1, F) && rectInside(K2, F), JSON.stringify({ K1, K2, F }))
        expectOk('E2E-060 發 subflow-expand-change 一次(expandedIds = [A])', evs.length === 1 && JSON.stringify(evs[0][1].expandedIds) === '["A"]', JSON.stringify(evs))
        await shot(page, 'flow-E2E-060-subflow-expanded', { clip: await hostClip(page) })
    }),

    mkCase('E2E-061', 'subflow-head-drag', async (page) => {
        //①宿主頁 → ②點 A 之展開鈕 → ③框出現 → ④按住框頭拖曳 (+60,+40) → ⑤框與 A1、A2 一起移動 → ⑥A.position 寫回(update:nodes), A1/A2 之資料座標不變
        await mountSubflowHost(page)
        await clickExpandA(page)
        const H = await hostRect(page, `${nodeSel('A')} .vue-flow__subflow-head`)
        const K0 = await hostRect(page, nodeSel('A1'))
        await mouseDrag(page, { x: H.cx, y: H.cy }, { x: H.cx + 60, y: H.cy + 40 })
        const pos = await hostNodePos(page, ['A', 'A1', 'A2'])
        const K1 = await hostRect(page, nodeSel('A1'))
        const stop = await hostEventsOf(page, 'node-drag-stop')
        expectOk('E2E-061 A.position 增 (60,40)', Math.abs(pos[0].x - 140) < 0.5 && Math.abs(pos[0].y - 140) < 0.5, JSON.stringify(pos[0]))
        expectOk('E2E-061 A1/A2 之資料座標不變', pos[1].x === 0 && pos[1].y === 0 && pos[2].x === 200 && pos[2].y === 0, JSON.stringify(pos.slice(1)))
        expectOk('E2E-061 A1 之畫面隨框移動同量', Math.abs(K1.left - K0.left - 60) <= 0.5 && Math.abs(K1.top - K0.top - 40) <= 0.5, JSON.stringify({ K0, K1 }))
        expectOk('E2E-061 node-drag-stop 之節點為 A 之原物件', stop.length === 1 && stop[0][1].node === 'A' && stop[0][1].nodeIsOrig === true, JSON.stringify(stop))
        expectOk('E2E-061 已發 update:nodes', (await hostEvents(page)).some(e => e[0] === 'update:nodes'), 'no update:nodes')
        await shot(page, 'flow-E2E-061-subflow-head-dragged', { clip: await hostClip(page) })
    }),

    mkCase('E2E-062', 'subflow-child-drag', async (page) => {
        //①宿主頁 → ②點 A 之展開鈕 → ③框出現 → ④按住框內 A1 拖曳 (+30,+20) → ⑤A1 移動 → ⑥A1.position 寫回資料座標(扣除框之內容原點)
        await mountSubflowHost(page)
        await clickExpandA(page)
        const K = await hostRect(page, nodeSel('A1'))
        await mouseDrag(page, { x: K.cx, y: K.cy }, { x: K.cx + 30, y: K.cy + 20 })
        const pos = await hostNodePos(page, ['A', 'A1', 'A2'])
        const stop = await hostEventsOf(page, 'node-drag-stop')
        expectOk('E2E-062 A1.position = 原資料座標 + (30,20)(不含框之原點)', Math.abs(pos[1].x - 30) < 0.5 && Math.abs(pos[1].y - 20) < 0.5, JSON.stringify(pos[1]))
        expectOk('E2E-062 A 與 A2 之座標不變', pos[0].x === 80 && pos[0].y === 100 && pos[2].x === 200 && pos[2].y === 0, JSON.stringify(pos))
        expectOk('E2E-062 node-drag-stop 之節點為 A1 之原物件(=== opt.nodes 內之物件)', stop.length === 1 && stop[0][1].node === 'A1' && stop[0][1].nodeIsOrig === true, JSON.stringify(stop))
        await shot(page, 'flow-E2E-062-subflow-child-dragged', { clip: await hostClip(page) })
    }),

    mkCase('E2E-063', 'subflow-expand-yield', async (page) => {
        //①宿主頁(hover 設定入口、展開鈕與齒輪皆指定右上角)→ ②滑鼠移入 A → ③齒輪出現於右上角, 展開鈕往左讓位 → ④點選單之鎖頭鈕 → ⑤展開鈕位置不變
        await mountSubflowHost(page, { nodesSettingsTrigger: 'hover', nodesExpandCorner: 'top-right', nodesSettingsCorner: 'top-right' })
        const A = await hostRect(page, nodeSel('A'))
        await page.mouse.move(A.cx, A.cy)
        await page.waitForTimeout(500)
        const g = await hostRect(page, `${nodeSel('A')} .vue-flow__node-settings`)
        const e1 = await expandBtnRect(page)
        expectOk('E2E-063 hover 時齒輪在右上角', !!g && Math.abs(g.cx - A.right) <= 16 && Math.abs(g.cy - A.top) <= 16, JSON.stringify({ g, A }))
        expectOk('E2E-063 展開鈕中心較齒輪往左 26px(同高)', !!g && !!e1 && Math.abs(e1.cx - (g.cx - 26)) <= 0.5 && Math.abs(e1.cy - g.cy) <= 0.5, JSON.stringify({ g, e1 }))
        await shot(page, 'flow-E2E-063-subflow-expand-yield', { clip: clipAround({ x: A.left, y: A.top, width: A.width, height: A.height }, 50), parkMouse: false })
        //act: 真實點擊宿主 flow 選單之鎖頭鈕(移到鈕上再點, 同 clickMenu 之理由)
        const btns = await page.$$('#host-box .vue-flow__panel [role="button"]')
        if (btns.length <= MENU.interactive) throw new Error(`宿主選單按鈕不足: ${btns.length}`)
        const bb = await btns[MENU.interactive].boundingBox()
        await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2, { steps: 5 })
        await page.waitForTimeout(150)
        await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2)
        await page.waitForTimeout(500)
        const locked = await evalHost(page, 'return flow.locked')
        const e2 = await expandBtnRect(page)
        expectOk('E2E-063 上鎖後展開鈕位置不變', locked === true && !!e2 && Math.abs(e2.cx - e1.cx) <= 0.5 && Math.abs(e2.cy - e1.cy) <= 0.5, JSON.stringify({ locked, e1, e2 }))
    }),

    mkCase('E2E-064', 'subflow-body-canvas', async (page) => {
        //①宿主頁(C 置於 A 展開後之框身空白處)→ ②點 A 之展開鈕 → ③框身蓋住 C → ④點 B 選取後點框身空白處 → ⑤選取清空、發 pane-click → ④'自框身空白拖曳 → ⑤'視口平移
        await mountSubflowHost(page, { cPos: { x: 225, y: 136 } })
        const C0 = await hostRect(page, nodeSel('C'))
        const P = { x: C0.cx, y: C0.cy }
        const hit0 = await hitAt(page, P)
        await clickExpandA(page)
        const F = await hostRect(page, nodeSel('A'))
        const hit1 = await hitAt(page, P)
        expectOk('E2E-064 前置: 展開前該點為 C, 且落在 A 展開後之框內', hit0.nodeId === 'C' && P.x > F.left && P.x < F.right && P.y > F.top && P.y < F.bottom, JSON.stringify({ hit0, P, F }))
        expectOk('E2E-064 被框蓋住之 C 點不到(elementFromPoint 為框身)', hit1.nodeId !== 'C' && hit1.isBody, JSON.stringify(hit1))
        const B = await hostRect(page, nodeSel('B'))
        await page.mouse.click(B.cx, B.cy)
        await page.waitForTimeout(400)
        const sel0 = await evalHost(page, 'return flow.selectedNodes.slice()')
        const pane0 = (await hostEventsOf(page, 'pane-click')).length
        await page.mouse.click(P.x, P.y)
        await page.waitForTimeout(400)
        const sel1 = await evalHost(page, 'return flow.selectedNodes.slice()')
        const pane1 = (await hostEventsOf(page, 'pane-click')).length
        expectOk('E2E-064 前置: 點 B 後選取為 [B]', JSON.stringify(sel0) === '["B"]', JSON.stringify(sel0))
        expectOk('E2E-064 點框身空白: 選取清空並發 pane-click 一次', sel1.length === 0 && pane1 === pane0 + 1, JSON.stringify({ sel1, pane0, pane1 }))
        await shot(page, 'flow-E2E-064-subflow-body-canvas', { clip: await hostClip(page) })
        const vp0 = await evalHost(page, 'return { ...flow.viewport }')
        await mouseDrag(page, P, { x: P.x + 50, y: P.y + 30 })
        const vp1 = await evalHost(page, 'return { ...flow.viewport }')
        expectOk('E2E-064 自框身空白拖曳: 視口平移 (50,30)', Math.abs(vp1.x - vp0.x - 50) < 0.5 && Math.abs(vp1.y - vp0.y - 30) < 0.5 && vp1.zoom === vp0.zoom, JSON.stringify({ vp0, vp1 }))
    }),

    mkCase('E2E-065', 'subflow-different-level', async (page) => {
        //①宿主頁 → ②點 A 之展開鈕 → ③框出現 → ④自 A1 右側把手拖線至 B 上側把手 → ⑤滑過時該把手標 invalid, 放開不建線(different-level)
        //→ ④'自 A1 右側把手拖至 A2 左側把手 → ⑤'同層但已有 A1→A2: 不建線(duplicate)
        await mountSubflowHost(page)
        await clickExpandA(page)
        const n0 = await evalHost(page, 'return host.opt.conns.length')
        const K1 = await hostRect(page, nodeSel('A1'))
        await page.mouse.move(K1.cx, K1.cy)
        await page.waitForTimeout(300)
        const h1 = await hostRect(page, `${nodeSel('A1')} .vue-flow__handle--right`)
        const hb = await hostRect(page, `${nodeSel('B')} .vue-flow__handle--top`)
        await page.mouse.move(h1.cx, h1.cy)
        await page.mouse.down()
        await page.mouse.move(hb.cx, hb.cy, { steps: 14 })
        await page.waitForTimeout(300)
        const status = await page.evaluate(() => {
            const h = document.querySelector('#host-box .vue-flow__node[data-id="B"] .vue-flow__handle--top')
            return h ? h.getAttribute('data-connect-status') : null
        })
        await shot(page, 'flow-E2E-065-subflow-different-level', { clip: await hostClip(page), parkMouse: false })
        await page.mouse.up()
        await page.waitForTimeout(300)
        const ends1 = await hostEventsOf(page, 'connect-end')
        const last1 = ends1.length ? ends1[ends1.length - 1][2] : null
        expectOk('E2E-065 拖線滑過不同層之把手即標 invalid', status === 'invalid', String(status))
        expectOk('E2E-065 A1 → B: 不建線, connect-end 之 reason 為 different-level', (await evalHost(page, 'return host.opt.conns.length')) === n0 && !!last1 && last1.valid === false && last1.reason === 'different-level', JSON.stringify(ends1))
        await page.mouse.move(K1.cx, K1.cy)
        await page.waitForTimeout(300)
        const h1b = await hostRect(page, `${nodeSel('A1')} .vue-flow__handle--right`)
        const h2 = await hostRect(page, `${nodeSel('A2')} .vue-flow__handle--left`)
        await mouseDrag(page, { x: h1b.cx, y: h1b.cy }, { x: h2.cx, y: h2.cy }, 14)
        const ends2 = await hostEventsOf(page, 'connect-end')
        const last2 = ends2.length ? ends2[ends2.length - 1][2] : null
        expectOk('E2E-065 A1 → A2 之他邊把手: 同層而已有 A1→A2, 不建線(duplicate)', (await evalHost(page, 'return host.opt.conns.length')) === n0 && ends2.length === ends1.length + 1 && !!last2 && last2.reason === 'duplicate', JSON.stringify(ends2))
    }),

    mkCase('E2E-066', 'subflow-delete-confirm', async (page) => {
        //①宿主頁(宿主提供 funConfirmDeleting: 記錄 payload 後回 true)→ ②雙擊 A 開設定 → ③設定表單 → ④點 Delete → ⑤A 與其子孫、連帶之連線消失 → ⑥opt.nodes / opt.conns 就地移除
        await mountSubflowHost(page, {}, { confirmDeleting: true })
        const A = await hostRect(page, nodeSel('A'))
        await page.mouse.move(A.cx, A.cy)
        await page.waitForTimeout(300)
        await page.mouse.dblclick(A.cx, A.cy)
        const del = page.locator('.vue-flow__delete-btn:visible').first()
        await del.waitFor({ state: 'visible', timeout: 5000 })
        await del.click()
        await page.waitForFunction(() => window.__host.opt.nodes.length === 2, null, { timeout: 5000 })
        await page.waitForTimeout(300)
        const conf = await hostEventsOf(page, 'confirm-deleting')
        const p = conf.length ? conf[0][1] : {}
        const left = await evalHost(page, 'return { nodes: host.opt.nodes.map(n => n.id), conns: host.opt.conns.map(c => c.id) }')
        expectOk('E2E-066 確認閘門恰被呼叫一次(from = node-settings)', conf.length === 1 && p.from === 'node-settings', JSON.stringify(conf))
        expectOk('E2E-066 payload.nodes 之 id 為 A, A1, A2', JSON.stringify(p.nodes) === '["A","A1","A2"]', JSON.stringify(p.nodes))
        expectOk('E2E-066 payload.conns 含 A1→A2 與 A→B(不含 B→C)', Array.isArray(p.conns) && p.conns.includes('c12') && p.conns.includes('cAB') && !p.conns.includes('cBC'), JSON.stringify(p.conns))
        expectOk('E2E-066 刪後 opt.nodes 只剩 B、C, opt.conns 只剩 B→C', JSON.stringify(left) === '{"nodes":["B","C"],"conns":["cBC"]}', JSON.stringify(left))
        await shot(page, 'flow-E2E-066-subflow-deleted', { clip: await hostClip(page) })
    }),

    mkCase('E2E-067', 'subflow-collapse-selection', async (page) => {
        //①宿主頁 → ②點 A 之展開鈕 → ③框出現 → ④點選框內 A1 → ⑤A1 被選取 → ④'點框頭之收合鈕 → ⑤'框收回, A1 自選取移除並發 selection-change
        await mountSubflowHost(page)
        await clickExpandA(page)
        const K = await hostRect(page, nodeSel('A1'))
        await page.mouse.click(K.cx, K.cy)
        await page.waitForTimeout(500)
        const sel1 = await evalHost(page, 'return flow.selectedNodes.slice()')
        const sc0 = (await hostEventsOf(page, 'selection-change')).length
        const cb = await expandBtnRect(page)
        await page.mouse.click(cb.cx, cb.cy)
        await waitSubflow(page, false)
        await page.waitForTimeout(300)
        const sel2 = await evalHost(page, 'return flow.selectedNodes.slice()')
        const scs = await hostEventsOf(page, 'selection-change')
        const lastNodes = scs.length ? (scs[scs.length - 1][1] || {}).nodes : null
        const expanded = await evalHost(page, 'return flow.getExpandedSubflowIds()')
        expectOk('E2E-067 前置: 點 A1 後選取為 [A1]', JSON.stringify(sel1) === '["A1"]', JSON.stringify(sel1))
        expectOk('E2E-067 收合後 A 已無展開', Array.isArray(expanded) && expanded.length === 0, JSON.stringify(expanded))
        expectOk('E2E-067 收合後 A1 不在選取中', !sel2.includes('A1'), JSON.stringify(sel2))
        expectOk('E2E-067 收合後發 selection-change 一次, 其最後一次不含 A1', scs.length === sc0 + 1 && Array.isArray(lastNodes) && !lastNodes.includes('A1'), JSON.stringify(scs))
        await shot(page, 'flow-E2E-067-subflow-collapsed-selection', { clip: await hostClip(page) })
    }),

    // ─── E2E-068~073 群組(契約 §15): 宿主掛載與資料為 setup(非 act), 其後一律真實滑鼠(fitView、改 opt 為宿主程式呼叫, 標「未走 UI」); 截圖已經業主認可、2026-12-10 入 test/pics, 照常比對 ───

    mkCase('E2E-068', 'group-tab-toggle', async (page) => {
        //①宿主頁(G1 展開)→ ②於 G1 之頁籤按下、移 6px、放開(GroupLayer .vue-flow__group-tab @click; 頁籤為 affordance, R3.1)→ ③P、Q 與 cPQ 消失, 出現收合框「2 nodes」
        //→ ⑥元件內收合狀態(不寫回宿主), 發 group-expand-change → ④'再點收合框上之頁籤 → ⑤'復原
        await mountGroupHost(page, groupOpt())
        const P0 = await hostRect(page, nodeSel('P'))
        const Q0 = await hostRect(page, nodeSel('Q'))
        const vp0 = await evalHost(page, 'return { ...flow.viewport }')
        const T = await groupTabRect(page, 'G1')
        //頁籤之 mousedown 不平移視口: 按住移動 6px(仍在頁籤內, 放開仍為同一元素之 click); 若被當成畫布拖曳, 視口會平移 6px
        await page.mouse.move(T.cx, T.cy)
        await page.waitForTimeout(150)
        await page.mouse.down()
        await page.mouse.move(T.cx + 6, T.cy, { steps: 3 })
        await page.mouse.up()
        await waitGroupBoxes(page, 1)
        await page.waitForTimeout(300)
        const vp1 = await evalHost(page, 'return { ...flow.viewport }')
        const hasP = await hostHas(page, nodeSel('P'))
        const hasQ = await hostHas(page, nodeSel('Q'))
        const hasPQ = await hostHas(page, '.vue-flow__edge[data-id="cPQ"]')
        const boxes = await page.evaluate(() => [...document.querySelectorAll('#host-box .vue-flow__group-box')].map(b => b.textContent.trim()))
        const gec = await grpEvents(page, 'group-expand-change')
        expectOk('E2E-068 頁籤之 mousedown→mouseup 不平移視口', JSON.stringify(vp1) === JSON.stringify(vp0), `${JSON.stringify(vp0)} → ${JSON.stringify(vp1)}`)
        expectOk('E2E-068 收合後 P、Q 之節點元素不存在', !hasP && !hasQ, JSON.stringify({ hasP, hasQ }))
        expectOk('E2E-068 收合後群組內部之 cPQ 不在畫面上', !hasPQ, String(hasPQ))
        expectOk('E2E-068 收合框恰 1 個且其文字含「2 nodes」', boxes.length === 1 && boxes[0].includes('2 nodes'), JSON.stringify(boxes))
        expectOk('E2E-068 group-expand-change 恰 1 次且 payload 為 { collapsedIds:[G1], changed:[{ id:G1, expanded:false }] }',
            gec.length === 1 && JSON.stringify(gec[0]) === JSON.stringify({ collapsedIds: ['G1'], changed: [{ id: 'G1', expanded: false }] }), JSON.stringify(gec))
        await shot(page, 'flow-E2E-068-group-tab-collapsed', { clip: await hostClip(page) })
        await clickGroupTab(page, 'G1', 0)
        const P1 = await hostRect(page, nodeSel('P'))
        const Q1 = await hostRect(page, nodeSel('Q'))
        const gec2 = await grpEvents(page, 'group-expand-change')
        expectOk('E2E-068 再點頁籤即復原: P、Q 之矩形與收合前相同(≤ 0.5px)', sameRect(P0, P1) && sameRect(Q0, Q1), JSON.stringify({ P0, P1, Q0, Q1 }))
        expectOk('E2E-068 復原時再發 group-expand-change(collapsedIds 為空、G1 expanded:true)',
            gec2.length === 2 && JSON.stringify(gec2[1]) === JSON.stringify({ collapsedIds: [], changed: [{ id: 'G1', expanded: true }] }), JSON.stringify(gec2))
    }),

    mkCase('E2E-069', 'group-proxy-click', async (page) => {
        //①宿主頁 → ②點 G1 之頁籤收合 → ③收合框與一條往 R 之代理連線 → ④真實點擊該代理連線 → ⑤發 conn-click(proxy、connIds), 不選取、不開資訊 popup
        await mountGroupHost(page, groupOpt())
        await clickGroupTab(page, 'G1', 1)
        const proxies = await page.evaluate(() => [...document.querySelectorAll('#host-box .vue-flow__edge[data-conn-proxy="true"]')].length)
        //代理連線之路徑中點(client 座標); 確認該點之命中即該代理連線(不是收合框或節點)
        const mid = await page.evaluate(() => {
            const e = document.querySelector('#host-box .vue-flow__edge[data-conn-proxy="true"]')
            const p = e && e.querySelector('path')
            if (!p) return null
            const pt = p.getPointAtLength(p.getTotalLength() / 2)
            const m = p.getScreenCTM()
            const x = m.a * pt.x + m.c * pt.y + m.e
            const y = m.b * pt.x + m.d * pt.y + m.f
            const hit = document.elementFromPoint(x, y)
            const he = hit && hit.closest('.vue-flow__edge')
            return { x, y, hitProxy: !!he && he.getAttribute('data-conn-proxy') === 'true' }
        })
        expectOk('E2E-069 收合後代理連線恰 1 條', proxies === 1, String(proxies))
        expectOk('E2E-069 前置: 代理連線之中點命中該連線', !!mid && mid.hitProxy, JSON.stringify(mid))
        const sc0 = (await hostEventsOf(page, 'selection-change')).length
        await page.mouse.move(mid.x, mid.y)
        await page.waitForTimeout(150)
        await page.mouse.click(mid.x, mid.y)
        await page.waitForTimeout(500)
        const cc = await grpEvents(page, 'conn-click')
        const sel = await evalHost(page, 'return { conns: flow.selectedConns.slice(), nodes: flow.selectedNodes.slice() }')
        const sc1 = (await hostEventsOf(page, 'selection-change')).length
        //資訊 popup: cQR、cPR 之 description 若被開出即可見(代理連線不帶 name/description, 亦不得有資訊 popup)
        const popupTexts = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((el) => {
            if (el.children.length) return false
            const t = el.textContent || ''
            if (!t.includes('desc-QR') && !t.includes('desc-PR')) return false
            const r = el.getBoundingClientRect()
            return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
        }).map(el => el.textContent.trim()))
        expectOk('E2E-069 conn-click 恰 1 次, proxy === true、connIds 為 [cQR, cPR](依 opt.conns 之順序, 不只第一條)',
            cc.length === 1 && cc[0].proxy === true && JSON.stringify(cc[0].connIds) === '["cQR","cPR"]', JSON.stringify(cc))
        expectOk('E2E-069 選取仍為空(selectedConns、selectedNodes)', sel.conns.length === 0 && sel.nodes.length === 0, JSON.stringify(sel))
        expectOk('E2E-069 不發 selection-change', sc0 === 0 && sc1 === 0, JSON.stringify({ sc0, sc1 }))
        expectOk('E2E-069 不開資訊 popup(畫面上無 cQR/cPR 之 description)', popupTexts.length === 0, JSON.stringify(popupTexts))
        //亦無內容為空之 popup: 畫面上無任何可見之 popup 容器(WPopup 之內容層; 2026-12-09 外審補: 只查 description 分不出「開了空 popup」)
        const popups = await page.evaluate(() => [...document.querySelectorAll('.WPopperFix')].filter((el) => {
            const r = el.getBoundingClientRect()
            return getComputedStyle(el).display !== 'none' && r.width > 0 && r.height > 0
        }).length)
        expectOk('E2E-069 不開任何 popup(畫面上無可見之 popup 容器)', popups === 0, String(popups))
        await shot(page, 'flow-E2E-069-group-proxy-click', { clip: await hostClip(page) })
    }),

    mkCase('E2E-070', 'group-fit-view', async (page) => {
        //①宿主頁(視口放大並偏移, 頁籤在圖台外)→ ②宿主程式呼叫 fitView()(未走 UI)→ ③外框與頁籤皆在圖台內
        //→ ②'fitView({ nodeIds:[P] })(未走 UI)→ ③'範圍只以 P 計(不含只含部分成員之外框)→ ②''fitView({ nodeIds:[P,Q] })(未走 UI)→ ③''含外框與頁籤
        await mountGroupHost(page, groupOpt())
        await evalHost(page, 'flow.setViewport({ x: -150, y: -160, zoom: 1.6 }); return true')
        await page.waitForTimeout(300)
        const inFlow = async () => {
            const F = await hostRect(page, '.vue-flow')
            const O = await groupOutlineRect(page, 'G1')
            const T = await groupTabRect(page, 'G1')
            return { F, O, T, ok: rectInside(O, F) && rectInside(T, F) }
        }
        const s0 = await inFlow()
        expectOk('E2E-070 前置: 放大偏移後頁籤或外框不全在圖台內', !s0.ok, JSON.stringify(s0))
        const r1 = await evalHost(page, 'return flow.fitView()')
        await page.waitForTimeout(300)
        const s1 = await inFlow()
        expectOk('E2E-070 fitView() 回 true 且外框與頁籤之矩形皆在圖台內', r1 === true && s1.ok, JSON.stringify({ r1, s1 }))
        await shot(page, 'flow-E2E-070-group-fit-view', { clip: await hostClip(page) })
        //nodeIds 只含 P: 外框只含部分成員 → 不納入(D2); 期望值由幾何另算(P 之資料矩形 + 圖台尺寸 + fitViewPadding + zoomMax), 不沿用實作之 withGroupDecor
        const env = await evalHost(page, 'return { size: flow.containerSize(), pad: flow.fitViewPadding, zmax: flow.zoomMax }')
        const expP = computeFitView({ minX: 80, minY: 120, maxX: 200, maxY: 170 }, env.size, { padding: env.pad, maxZoom: env.zmax })
        const r2 = await evalHost(page, 'return flow.fitView(undefined, { nodeIds: [\'P\'] })')
        await page.waitForTimeout(200)
        const vp2 = await evalHost(page, 'return { ...flow.viewport }')
        const near = (a, b) => !!a && !!b && ['x', 'y', 'zoom'].every(k => Math.abs(a[k] - b[k]) < 1e-6)
        expectOk('E2E-070 fitView({ nodeIds:[P] }) 之視口與只含 P 之計算相同(外框不納入)', r2 === true && near(vp2, expP), JSON.stringify({ r2, vp2, expP, env }))
        const r3 = await evalHost(page, 'return flow.fitView(undefined, { nodeIds: [\'P\', \'Q\'] })')
        await page.waitForTimeout(300)
        const vp3 = await evalHost(page, 'return { ...flow.viewport }')
        const s3 = await inFlow()
        expectOk('E2E-070 fitView({ nodeIds:[P,Q] }) 後外框與頁籤皆在圖台內, 且視口不同於只含 P 者', r3 === true && s3.ok && !near(vp3, expP), JSON.stringify({ r3, s3, vp3 }))
        //全部成員皆指定: 視口 = 含外框與頁籤之範圍之計算(2026-12-09 外審補: 上兩條於只算節點時亦可能成立)。
        //期望值由契約之算式另算: 外框 = P、Q 之聯集外擴 16(§15.4); 頁籤在外框上緣之外, 高 = max(22, ⌈12.5 + 9.5⌉) = 22,
        //左緣距外框左緣 12 且右緣不超出外框(前提另驗), 故範圍為 x 64~436、y 82~186
        const pre3 = await evalHost(page, 'return { f: flow.groupsTitleFontSize }')
        expectOk('E2E-070 前置: 頁籤之左右緣在外框之內、字級為預設 12.5', s3.T.left >= s3.O.left - 0.5 && s3.T.right <= s3.O.right + 0.5 && pre3.f === 12.5, JSON.stringify({ s3, pre3 }))
        const expPQ = computeFitView({ minX: 80 - 16, minY: 120 - 16 - 22, maxX: 420 + 16, maxY: 170 + 16 }, env.size, { padding: env.pad, maxZoom: env.zmax })
        const expNodesOnly = computeFitView({ minX: 80, minY: 120, maxX: 420, maxY: 170 }, env.size, { padding: env.pad, maxZoom: env.zmax })
        expectOk('E2E-070 前置: 含外框與頁籤之視口不同於只含節點者(本夾具可分辨兩者)', !near(expPQ, expNodesOnly), JSON.stringify({ expPQ, expNodesOnly }))
        expectOk('E2E-070 fitView({ nodeIds:[P,Q] }) 之視口與含外框與頁籤之計算相同', near(vp3, expPQ), JSON.stringify({ vp3, expPQ }))
    }),

    mkCase('E2E-071', 'group-node-delete', async (page) => {
        //①宿主頁 → ②雙擊 P 開設定 → ③設定表單 → ④點 Delete → ⑤P 消失, 外框改包住 Q → ⑥opt.groups[0].nodeIds 就地清理為 [Q], elements-deleted 帶 groups 清理紀錄
        await mountGroupHost(page, groupOpt())
        await evalHost(page, 'window.__nid0 = host.opt.groups[0].nodeIds; return true')
        const O0 = await groupOutlineRect(page, 'G1')
        const P = await hostRect(page, nodeSel('P'))
        await page.mouse.move(P.cx, P.cy)
        await page.waitForTimeout(300)
        await page.mouse.dblclick(P.cx, P.cy)
        const del = page.locator('.vue-flow__delete-btn:visible').first()
        await del.waitFor({ state: 'visible', timeout: 5000 })
        await del.click()
        await page.waitForFunction(() => window.__host.opt.nodes.length === 2, null, { timeout: 5000 })
        await page.waitForTimeout(400)
        const g = await evalHost(page, 'return { same: host.opt.groups[0].nodeIds === window.__nid0, ids: host.opt.groups[0].nodeIds.slice() }')
        const ed = await grpEvents(page, 'elements-deleted')
        const O1 = await groupOutlineRect(page, 'G1')
        const Q = await hostRect(page, nodeSel('Q'))
        expectOk('E2E-071 opt.groups[0].nodeIds 就地清理為 [Q](同一陣列物件)', g.same === true && JSON.stringify(g.ids) === '["Q"]', JSON.stringify(g))
        expectOk('E2E-071 elements-deleted 恰 1 次且 groups 為 [{ id:G1, nodeIds:[P] }]',
            ed.length === 1 && JSON.stringify(ed[0].groups) === JSON.stringify([{ id: 'G1', nodeIds: ['P'] }]) && JSON.stringify(ed[0].deleted.nodeIds) === '["P"]', JSON.stringify(ed))
        expectOk('E2E-071 外框改包住 Q 且寬度小於刪除前', rectInside(Q, O1) && !!O0 && O1.width < O0.width, JSON.stringify({ O0, O1, Q }))
        await shot(page, 'flow-E2E-071-group-node-deleted', { clip: await hostClip(page) })
    }),

    mkCase('E2E-072', 'group-in-subflow', async (page) => {
        //①宿主頁(子流程 A 收合, 其內 A1、A2 屬群組 GA)→ ②點 A 之展開鈕 → ③框內出現 GA 之外框與頁籤(層之 z-index)
        //→ ④點 GA 之頁籤 → ⑤收合框在框內
        await mountGroupHost(page, subflowOpt({ groups: [{ id: 'GA', name: 'GA', nodeIds: ['A1', 'A2'] }] }))
        const outlines0 = await page.evaluate(() => document.querySelectorAll('#host-box .vue-flow__group-outline').length)
        expectOk('E2E-072 收合 A 時不見 GA 之外框', outlines0 === 0, String(outlines0))
        await clickExpandA(page)
        const F = await hostRect(page, nodeSel('A'))
        const O = await groupOutlineRect(page, 'GA')
        const z = await page.evaluate(() => {
            const o = document.querySelector('#host-box .vue-flow__group-outline[data-group-id="GA"]')
            const t = document.querySelector('#host-box .vue-flow__group-tab[data-group-id="GA"]')
            return { outline: o ? getComputedStyle(o.ownerSVGElement).zIndex : null, tab: t ? getComputedStyle(t.ownerSVGElement).zIndex : null }
        })
        expectOk('E2E-072 展開 A 後 GA 之外框在框內', rectInside(O, F), JSON.stringify({ O, F }))
        expectOk('E2E-072 外框之 svg 之 z-index 為 10001、頁籤之 svg 為 10003', z.outline === '10001' && z.tab === '10003', JSON.stringify(z))
        await shot(page, 'flow-E2E-072-group-in-subflow', { clip: await hostClip(page) })
        await clickGroupTab(page, 'GA', 1)
        const B = await groupBoxRect(page, 'GA')
        const F2 = await hostRect(page, nodeSel('A'))
        expectOk('E2E-072 點頁籤收合後收合框在框內', rectInside(B, F2), JSON.stringify({ B, F2 }))
    }),

    mkCase('E2E-073', 'group-style', async (page) => {
        //①宿主頁(預設樣式: 虛線)→ ②宿主程式改 opt 之樣式鍵(未走 UI; groupsLineWidth 給數字字串)→ ③外框與頁籤之樣式隨之改變, 不發 console.warn
        const warns = []
        page.on('console', (m) => {
            if (m.type() === 'warning') warns.push(m.text())
        })
        await mountGroupHost(page, groupOpt())
        const attrs = () => page.evaluate(() => {
            const o = document.querySelector('#host-box .vue-flow__group-outline[data-group-id="G1"]')
            const b = document.querySelector('#host-box .vue-flow__group-tab[data-group-id="G1"] .vue-flow__group-tab-bg')
            return {
                stroke: o.getAttribute('stroke'),
                width: o.getAttribute('stroke-width'),
                dash: o.getAttribute('stroke-dasharray'),
                tabFill: b.getAttribute('fill'),
            }
        })
        const a0 = await attrs()
        await evalHost(page, 'for (const k of Object.keys(arg)) host.$set(host.opt, k, arg[k]); return true', {
            groupsLineColor: '#c62828',
            groupsLineStyle: 'solid',
            groupsLineWidth: '2',
            groupsTitleBackgroundColor: '#ffe0b2',
        })
        await page.waitForTimeout(400)
        const a1 = await attrs()
        expectOk('E2E-073 前置: 預設為虛線且色不同', !!a0.dash && a0.dash !== 'none' && a0.stroke !== '#c62828' && a0.tabFill !== '#ffe0b2', JSON.stringify(a0))
        expectOk('E2E-073 外框 stroke = #c62828、stroke-width = 2(數字字串)、無 stroke-dasharray',
            a1.stroke === '#c62828' && Number(a1.width) === 2 && (a1.dash === null || a1.dash === 'none' || a1.dash === ''), JSON.stringify(a1))
        expectOk('E2E-073 頁籤底之 fill = #ffe0b2', a1.tabFill === '#ffe0b2', JSON.stringify(a1))
        expectOk('E2E-073 不發 console.warn', warns.length === 0, JSON.stringify(warns))
        await shot(page, 'flow-E2E-073-group-style', { clip: await hostClip(page) })
    }),

    // ─── E2E-074~077 繞線與圖層(契約 §17): 宿主掛載與資料為 setup(非 act), 其後一律真實滑鼠; 標準圖 2026-12-10 經主控審圖認可入庫 ───

    mkCase('E2E-074', 'route-avoid', async (page) => {
        //①宿主頁(A 收合; X、A、Y 同列)→ ③cXY 繞開 A → ②真實點擊 A 之展開鈕 → ③框出現, cXY 改繞開框 → ⑥兩端不變(元件內繞線, 不寫回宿主)
        await mountRouteHost(page)
        const X = await hostRect(page, nodeSel('X'))
        const Y = await hostRect(page, nodeSel('Y'))
        const A = await hostRect(page, nodeSel('A'))
        //§4.1 連接點為邊之中點: X 右側、Y 左側
        const s0 = { x: X.right, y: X.cy }
        const t0 = { x: Y.left, y: Y.cy }
        const p0 = await hostConnPoly(page, 'cXY')
        //前提: 兩端連接點同高 ⇒ 以兩端節點為障礙之預設 step 路徑為 s0→t0 之水平直線, 其穿過 A(修正前之畫面即此)
        expectOk('E2E-074 前提: 預設路徑(兩端同高之直線)穿過 A', Math.abs(s0.y - t0.y) <= 0.5 && polyCrossesRect([s0, t0], A) === true, JSON.stringify({ s0, t0, A }))
        expectOk('E2E-074 cXY 之 d 為 M/L 折線', !!p0 && p0.cmds === 'LM' && p0.pts.length >= 2, JSON.stringify(p0))
        expectOk('E2E-074 收合時 cXY 不穿過 A 之矩形內部(內縮 0.5px)', !!p0 && polyCrossesRect(p0.pts, A) === false, JSON.stringify({ pts: p0 && p0.pts, A }))
        expectOk('E2E-074 收合時兩端在 X 右側、Y 左側之連接點(≤ 0.5px)', !!p0 && ptDist(p0.pts[0], s0) <= 0.5 && ptDist(p0.pts[p0.pts.length - 1], t0) <= 0.5,
            JSON.stringify({ first: p0 && p0.pts[0], last: p0 && p0.pts[p0.pts.length - 1], s0, t0 }))
        await shot(page, 'flow-E2E-074-route-avoid-collapsed', { clip: await hostClip(page) })
        await clickExpandA(page)
        const F = await hostRect(page, nodeSel('A'))
        const p1 = await hostConnPoly(page, 'cXY')
        expectOk('E2E-074 前置: 框之左上角 = A 之左上角、尺寸 356×128', Math.abs(F.left - A.left) <= 0.5 && Math.abs(F.top - A.top) <= 0.5 && Math.abs(F.width - 356) <= 0.5 && Math.abs(F.height - 128) <= 0.5, JSON.stringify({ A, F }))
        expectOk('E2E-074 展開後 cXY 為 M/L 折線且不穿過框之矩形內部(內縮 0.5px)', !!p1 && p1.cmds === 'LM' && polyCrossesRect(p1.pts, F) === false, JSON.stringify({ pts: p1 && p1.pts, F }))
        expectOk('E2E-074 展開後兩端不變(≤ 0.5px)', !!p1 && ptDist(p1.pts[0], s0) <= 0.5 && ptDist(p1.pts[p1.pts.length - 1], t0) <= 0.5,
            JSON.stringify({ first: p1 && p1.pts[0], last: p1 && p1.pts[p1.pts.length - 1], s0, t0 }))
        expectOk('E2E-074 展開後路徑改變(改繞開框)', !!p1 && p1.d !== p0.d, `${p0.d} → ${p1 && p1.d}`)
        await shot(page, 'flow-E2E-074-route-avoid-expanded', { clip: await hostClip(page) })
    }),

    mkCase('E2E-075', 'route-layer-lift', async (page) => {
        //①宿主頁 → ②真實點擊 A 之展開鈕 → ③框蓋住 cXYb(曲線, 不避障)之一段 → ④該連線改由第 1 層之連線容器繪製; 其框內之段(y 140)在框頭之高度內, 該處命中框頭 → ②'點框頭之收合鈕 → ⑥回到第 0 層
        //(2026-12-10 fv1052: 原斷言「框內之路徑點命中連線」所選之點恰在框頭內, 斷言的正是 #325 之缺陷 → 改為命中框頭; 框身上之連線仍命中連線改由 E2E-078 之 cBody 驗)
        await mountRouteHost(page)
        const z0 = await edgeLayerZ(page, 'cXYb')
        await clickExpandA(page)
        const F = await hostRect(page, nodeSel('A'))
        const kids = [await hostRect(page, nodeSel('A1')), await hostRect(page, nodeSel('A2'))]
        const z1 = await edgeLayerZ(page, 'cXYb')
        const h = await edgeHitInFrame(page, 'cXYb', F, kids)
        expectOk('E2E-075 前置: 收合時 cXYb 在第 0 層(容器無 z-index)', z0 === '', JSON.stringify(z0))
        expectOk('E2E-075 展開後 cXYb 之容器 z-index 為 10002(第 1 層)', z1 === '10002', JSON.stringify(z1))
        expectOk('E2E-075 前提: 路徑上有落在框內(內縮 4px)且不在子節點上之點, 且該點在框頭之矩形內', !!h && !!h.pt && h.ptInHead === true, JSON.stringify(h))
        expectOk('E2E-075 該點之 elementFromPoint 在框頭內(框頭在同層連線之上, §17.6)', !!h && h.inHead === true && h.inEdge === false, JSON.stringify(h))
        await shot(page, 'flow-E2E-075-route-layer-lift', { clip: await hostClip(page) })
        await clickCollapseA(page)
        const z2 = await edgeLayerZ(page, 'cXYb')
        expectOk('E2E-075 收合後回到第 0 層(容器無 z-index)', z2 === '', JSON.stringify(z2))
    }),

    mkCase('E2E-076', 'route-layer-order', async (page) => {
        //①宿主頁(A1 之 zIndex 50000、Y 之 zIndex 5)→ ②真實點擊 A 之展開鈕 → ③框、第 1 層連線容器與子節點依層疊放, 最上層節點不夾值
        await mountRouteHost(page)
        await clickExpandA(page)
        const z = {
            frame: await nodeZ(page, 'A'),
            edges1: await edgeLayerZ(page, 'cA'),
            A1: await nodeZ(page, 'A1'),
            A2: await nodeZ(page, 'A2'),
            Y: await nodeZ(page, 'Y'),
        }
        expectOk('E2E-076 框之 z-index = 10000', z.frame === '10000', JSON.stringify(z))
        expectOk('E2E-076 第 1 層連線容器 = 10002', z.edges1 === '10002', JSON.stringify(z))
        expectOk('E2E-076 A1 = 19999(10003 + 夾值 9996)、A2 = 10003', z.A1 === '19999' && z.A2 === '10003', JSON.stringify(z))
        expectOk('E2E-076 最上層之 Y = 5(第 0 層不夾值)', z.Y === '5', JSON.stringify(z))
        //畫面與 E2E-075 展開後相同(同資料、同操作), 共用 flow-E2E-075-route-layer-lift.png, 不另設標準圖(spec〈標準圖對照〉)
    }),

    mkCase('E2E-077', 'conn-gear-unselectable', async (page) => {
        //①宿主頁(無階層; elementsSelectable: false, 齒輪 hover 呈現)→ ②滑鼠移入連線之標籤 → ③齒輪出現 → ④點齒輪 → ⑤設定 popup 開啟、選取仍為空
        //→ ②'點選單之鎖頭鈕 → ③'再移入標籤, 齒輪不出現(裁示 B: 齒輪只依上鎖, 不依 elementsSelectable)
        await mountHostFlow(page, { opt: gearOpt(), events: ['conn-settings-click', 'selection-change'] })
        const lb = await hostRect(page, '.vue-flow__edge[data-id="cPQ"] .vue-flow__edge-label')
        if (!lb) throw new Error('找不到 cPQ 之標籤')
        await page.mouse.move(lb.cx, lb.cy, { steps: 5 })
        await page.waitForTimeout(500)
        const shown1 = await gearShown(page)
        expectOk('E2E-077 移入標籤後齒輪可見', shown1 === true, JSON.stringify(shown1))
        const g = await hostRect(page, GEAR_SEL)
        if (!g) throw new Error('找不到齒輪')
        await page.mouse.move(g.cx, g.cy, { steps: 5 })
        await page.waitForTimeout(150)
        await page.mouse.click(g.cx, g.cy)
        await page.waitForTimeout(600)
        const forms = await visibleSettingsForms(page)
        const clicks = await hostEventsOf(page, 'conn-settings-click')
        const sel = await evalHost(page, 'return { conns: flow.selectedConns.slice(), nodes: flow.selectedNodes.slice() }')
        const sc = await hostEventsOf(page, 'selection-change')
        expectOk('E2E-077 點齒輪後設定表單可見', forms === 1, `forms=${forms}`)
        expectOk('E2E-077 發 conn-settings-click 恰 1 次', clicks.length === 1, JSON.stringify(clicks))
        expectOk('E2E-077 選取仍為空、不發 selection-change', sel.conns.length === 0 && sel.nodes.length === 0 && sc.length === 0, JSON.stringify({ sel, sc }))
        //截圖範圍: 宿主 flow 之畫布與設定 popup 之聯集(popup 可能開出畫布外)
        const u = await page.evaluate(() => {
            const rs = [document.querySelector('#host-box .vue-flow'), ...document.querySelectorAll('.vue-flow__settings-form')].filter(Boolean).map(e => e.getBoundingClientRect())
            const l = Math.min(...rs.map(r => r.left))
            const t = Math.min(...rs.map(r => r.top))
            return { x: l, y: t, width: Math.max(...rs.map(r => r.right)) - l, height: Math.max(...rs.map(r => r.bottom)) - t }
        })
        await shot(page, 'flow-E2E-077-conn-gear-unselectable', { clip: clipAround(u, 0) })
        //act: 真實點擊宿主 flow 選單之鎖頭鈕(移到鈕上再點, 同 clickMenu 之理由)
        const btns = await page.$$('#host-box .vue-flow__panel [role="button"]')
        if (btns.length <= MENU.interactive) throw new Error(`宿主選單按鈕不足: ${btns.length}`)
        const bb = await btns[MENU.interactive].boundingBox()
        await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2, { steps: 5 })
        await page.waitForTimeout(150)
        await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2)
        await page.waitForTimeout(500)
        const locked = await evalHost(page, 'return flow.locked')
        await page.mouse.move(lb.cx, lb.cy, { steps: 5 })
        await page.waitForTimeout(500)
        //正向證據: 游標確在標籤上(否則「齒輪不出現」無鑑別力)
        const onLabel = await page.evaluate(({ x, y }) => {
            const el = document.elementFromPoint(x, y)
            return !!el && !!el.closest('#host-box .vue-flow__edge[data-id="cPQ"] .vue-flow__edge-label')
        }, { x: lb.cx, y: lb.cy })
        const exists = await hostHas(page, GEAR_SEL)
        expectOk('E2E-077 上鎖後移入標籤, 齒輪不出現', locked === true && onLabel === true && exists === false, JSON.stringify({ locked, onLabel, exists }))
    }),

    mkCase('E2E-078', 'frame-head-above-conns', async (page) => {
        //①宿主頁(cTop 沿框之上緣、cHead 經框頭中央、cBody 經框身)→ ②真實點擊 A 之展開鈕 → ③三條連線上移至第 1 層; 收合鈕與框頭在其上(該處命中鈕與框頭),
        //框頭與圓鈕以外之連線段與框身上之連線段仍命中連線 → ②'真實點擊收合鈕 → ③'框收合 → 再展開、移入框頭 → 齒輪出現且在連線之上 → 點齒輪 → 設定 popup 開啟
        await mountHostFlow(page, { opt: frameHeadOpt(), events: [...SUBFLOW_EVENTS, 'node-settings-click'] })
        await clickExpandA(page)
        const F = await hostRect(page, nodeSel('A'))
        const hd = await hostRect(page, `${nodeSel('A')} .vue-flow__subflow-head`)
        const ex = await expandBtnRect(page)
        if (!F || !hd || !ex) throw new Error('找不到框、框頭或收合鈕')
        const z = { cTop: await edgeLayerZ(page, 'cTop'), cHead: await edgeLayerZ(page, 'cHead'), cBody: await edgeLayerZ(page, 'cBody') }
        expectOk('E2E-078 前置: 三條連線皆由第 1 層之容器繪製(z-index 10002)', z.cTop === '10002' && z.cHead === '10002' && z.cBody === '10002', JSON.stringify(z))
        const P = { top: await hostConnPoly(page, 'cTop'), head: await hostConnPoly(page, 'cHead'), body: await hostConnPoly(page, 'cBody') }
        const exC = { x: ex.cx, y: ex.cy }
        const hdC = { x: hd.cx, y: hd.cy }
        //spec: 收合鈕中心距框之左上角各軸 4.5px(圓鈕外徑 22、外凸 8px、框線 1.5)
        expectOk('E2E-078 收合鈕中心距框之左上角各軸 4.5px(±0.75)', Math.abs(exC.x - (F.left + 4.5)) <= 0.75 && Math.abs(exC.y - (F.top + 4.5)) <= 0.75, JSON.stringify({ exC, F }))
        //前提: 連線確經過該兩點(互動路徑之半寬 10 內), 否則「命中鈕/框頭」無鑑別力
        expectOk('E2E-078 前提: cTop 經過收合鈕中心、cHead 經過框頭中心(距折線 ≤ 8px)', distToPoly(P.top.pts, exC) <= 8 && distToPoly(P.head.pts, hdC) <= 8,
            JSON.stringify({ dTop: distToPoly(P.top.pts, exC), dHead: distToPoly(P.head.pts, hdC) }))
        const hEx = await hitInfo(page, exC)
        const hHd = await hitInfo(page, hdC)
        expectOk('E2E-078 收合鈕中心之 elementFromPoint 為收合鈕', hEx.expand === true && hEx.edge === null, JSON.stringify(hEx))
        expectOk('E2E-078 框頭中心之 elementFromPoint 為框頭', hHd.head === true && hHd.edge === null, JSON.stringify(hHd))
        //收合鈕外凸於框之外框盒之外之部分(框左緣外 4px、cTop 上; 距鈕心約 8.6px < 半徑 11): 在框頭之洞之外, 只由圓鈕之洞使鈕在連線之上
        const exOut = { x: F.left - 4, y: F.top + 3 }
        expectOk('E2E-078 前提: cTop 經過收合鈕外凸之點(距折線 ≤ 8px)、該點在框之外框盒之外且距鈕心 ≤ 9px', distToPoly(P.top.pts, exOut) <= 8 && exOut.x < F.left && Math.hypot(exOut.x - exC.x, exOut.y - exC.y) <= 9,
            JSON.stringify({ exOut, exC }))
        const hExOut = await hitInfo(page, exOut)
        expectOk('E2E-078 收合鈕外凸於框外之點之 elementFromPoint 為收合鈕', hExOut.expand === true && hExOut.edge === null, JSON.stringify(hExOut))
        //cHead 之標籤(foreignObject 內之 HTML)落在框頭內: 裁切同時去除其命中, 該處命中框頭
        const lbH = await hostRect(page, '.vue-flow__edge[data-id="cHead"] .vue-flow__edge-label')
        expectOk('E2E-078 前提: cHead 之標籤已渲染且其中心在框頭之矩形內', !!lbH && lbH.width > 0 && lbH.cx > hd.left + 1 && lbH.cx < hd.right - 1 && lbH.cy > hd.top + 1 && lbH.cy < hd.bottom - 1, JSON.stringify({ lbH, hd }))
        const hLb = await hitInfo(page, { x: lbH.cx, y: lbH.cy })
        expectOk('E2E-078 cHead 之標籤中心之 elementFromPoint 為框頭(標籤亦被裁切)', hLb.head === true && hLb.edge === null, JSON.stringify(hLb))
        //框頭與圓鈕以外: cTop 於框左緣外 15px 與右緣外 12px(在兩圓鈕之外)仍命中 cTop; 框身上 cBody 之點(兩子節點之間)仍命中 cBody
        const outL = { x: F.left - 15, y: F.top + 3 }
        const outR = { x: F.right + 12, y: F.top + 3 }
        const bodyPt = { x: (F.left + F.right) / 2, y: F.top + 115 }
        expectOk('E2E-078 前提: cTop 經過框外兩點、cBody 經過框身之點(距折線 ≤ 8px)', distToPoly(P.top.pts, outL) <= 8 && distToPoly(P.top.pts, outR) <= 8 && distToPoly(P.body.pts, bodyPt) <= 8,
            JSON.stringify({ outL, outR, bodyPt }))
        const hL = await hitInfo(page, outL)
        const hR = await hitInfo(page, outR)
        const hB = await hitInfo(page, bodyPt)
        expectOk('E2E-078 框頭與圓鈕以外之 cTop 段仍命中 cTop', hL.edge === 'cTop' && hR.edge === 'cTop', JSON.stringify({ hL, hR }))
        expectOk('E2E-078 框身上之 cBody 段仍命中 cBody(連線在框身之上)', hB.edge === 'cBody', JSON.stringify(hB))
        await shot(page, 'flow-E2E-078-frame-head-above-conns', { clip: await hostClip(page) })
        //縮放與平移下(§17.6: 洞與連線同在連線容器之座標系, 隨視口一起變換; 2026-12-10 外審 C 之 F3 增列): 宿主程式取景(setup, 非受測互動)放大 1.5 倍並平移,
        //收合鈕中心、框頭中心仍命中鈕與框頭, 框身上之 cBody 段仍命中 cBody; 其後還原取景(後續之點擊沿用改前量得之座標)
        const vp0 = await evalHost(page, 'return { ...flow.viewport }')
        await evalHost(page, 'flow.setViewport({ x: -120, y: -60, zoom: 1.5 }); return true')
        await page.waitForTimeout(300)
        const Fz = await hostRect(page, nodeSel('A'))
        const hdz = await hostRect(page, `${nodeSel('A')} .vue-flow__subflow-head`)
        const exz = await expandBtnRect(page)
        if (!Fz || !hdz || !exz) throw new Error('縮放後找不到框、框頭或收合鈕')
        const Pz = { top: await hostConnPoly(page, 'cTop'), head: await hostConnPoly(page, 'cHead'), body: await hostConnPoly(page, 'cBody') }
        const exzC = { x: exz.cx, y: exz.cy }
        const hdzC = { x: hdz.cx, y: hdz.cy }
        const bodyZ = { x: (Fz.left + Fz.right) / 2, y: Fz.top + 115 * 1.5 }
        expectOk('E2E-078 前提(放大 1.5 倍並平移): 框寬為改前之 1.5 倍(±1px), 收合鈕中心、框頭中心、框身之點各在 cTop、cHead、cBody 上(距折線 ≤ 8px)',
            Math.abs(Fz.width - F.width * 1.5) <= 1 && distToPoly(Pz.top.pts, exzC) <= 8 && distToPoly(Pz.head.pts, hdzC) <= 8 && distToPoly(Pz.body.pts, bodyZ) <= 8,
            JSON.stringify({ Fz, F, exzC, hdzC, bodyZ }))
        const hz = { ex: await hitInfo(page, exzC), hd: await hitInfo(page, hdzC), body: await hitInfo(page, bodyZ) }
        expectOk('E2E-078 放大並平移後: 收合鈕中心、框頭中心命中鈕與框頭, 框身上之 cBody 段仍命中 cBody',
            hz.ex.expand === true && hz.ex.edge === null && hz.hd.head === true && hz.hd.edge === null && hz.body.edge === 'cBody', JSON.stringify(hz))
        await evalHost(page, 'flow.setViewport(arg); return true', vp0)
        await page.waitForTimeout(300)
        //act: 真實點擊收合鈕(移到鈕上再按下放開)
        await page.mouse.move(exC.x, exC.y, { steps: 5 })
        await page.waitForTimeout(150)
        await page.mouse.click(exC.x, exC.y)
        const collapsed = await waitSubflowOk(page, false)
        expectOk('E2E-078 真實點擊收合鈕後框收合(框頭消失)', collapsed === true, JSON.stringify({ collapsed }))
        if (!collapsed) return
        await page.waitForTimeout(300)
        //再展開, 滑鼠移入框頭中央 → 齒輪出現(右上角)
        await clickExpandA(page)
        const F2 = await hostRect(page, nodeSel('A'))
        const hd2 = await hostRect(page, `${nodeSel('A')} .vue-flow__subflow-head`)
        await page.mouse.move(hd2.cx, hd2.cy, { steps: 5 })
        await page.waitForTimeout(400)
        const gr = await hostRect(page, `${nodeSel('A')} .vue-flow__node-settings`)
        expectOk('E2E-078 移入框頭後齒輪出現', !!gr && gr.width > 0, JSON.stringify(gr))
        if (!gr) return
        const gC = { x: gr.cx, y: gr.cy }
        expectOk('E2E-078 齒輪中心距框之右上角各軸 4.5px(±0.75)', Math.abs(gC.x - (F2.right - 4.5)) <= 0.75 && Math.abs(gC.y - (F2.top + 4.5)) <= 0.75, JSON.stringify({ gC, F2 }))
        const P2 = await hostConnPoly(page, 'cTop')
        expectOk('E2E-078 前提: cTop 經過齒輪中心(距折線 ≤ 8px)', distToPoly(P2.pts, gC) <= 8, JSON.stringify({ d: distToPoly(P2.pts, gC) }))
        await page.mouse.move(gC.x, gC.y, { steps: 5 })
        await page.waitForTimeout(200)
        const hG = await hitInfo(page, gC)
        expectOk('E2E-078 齒輪中心之 elementFromPoint 為齒輪', hG.gear === true && hG.edge === null, JSON.stringify(hG))
        //齒輪外凸於框外之點(框右緣外 4px、cTop 上)
        const gOut = { x: F2.right + 4, y: F2.top + 3 }
        expectOk('E2E-078 前提: cTop 經過齒輪外凸之點、該點在框外且距齒輪心 ≤ 9px', distToPoly(P2.pts, gOut) <= 8 && gOut.x > F2.right && Math.hypot(gOut.x - gC.x, gOut.y - gC.y) <= 9, JSON.stringify({ gOut, gC }))
        const hGOut = await hitInfo(page, gOut)
        expectOk('E2E-078 齒輪外凸於框外之點之 elementFromPoint 為齒輪', hGOut.gear === true && hGOut.edge === null, JSON.stringify(hGOut))
        await page.mouse.click(gC.x, gC.y)
        await page.waitForTimeout(600)
        const forms = await visibleSettingsForms(page)
        const clicks = await hostEventsOf(page, 'node-settings-click')
        expectOk('E2E-078 真實點擊齒輪後設定表單可見、node-settings-click 恰 1 次', forms === 1 && clicks.length === 1, JSON.stringify({ forms, clicks }))
    }),

    mkCase('E2E-079', 'frame-covers-conns', async (page) => {
        //①宿主頁(同 E2E-078, 另加 cXY 與 nodesSubflowFrameCoversConns: true)→ ②真實點擊 A 之展開鈕 → ③cXY 之路徑不變(障礙仍為收合時之節點矩形), 連線皆留在第 0 層;
        //框頭、收合鈕與框身蓋住連線(該處命中框之元素)→ ②'真實點擊收合鈕 → ③'框收合
        const cXY = { id: 'cXY', from: 'X', to: 'Y', type: 'step', fromPosition: 'right', toPosition: 'left' }
        await mountHostFlow(page, { opt: frameHeadOpt({ conns: [cXY], nodesSubflowFrameCoversConns: true }), events: SUBFLOW_EVENTS })
        const p0 = await hostConnPoly(page, 'cXY')
        await clickExpandA(page)
        const F = await hostRect(page, nodeSel('A'))
        const hd = await hostRect(page, `${nodeSel('A')} .vue-flow__subflow-head`)
        const ex = await expandBtnRect(page)
        if (!F || !hd || !ex) throw new Error('找不到框、框頭或收合鈕')
        const p1 = await hostConnPoly(page, 'cXY')
        expectOk('E2E-079 展開前後 cXY 之路徑相同(障礙為收合時之節點矩形)', !!p0 && !!p1 && p1.d === p0.d, `${p0 && p0.d} → ${p1 && p1.d}`)
        const z = { cTop: await edgeLayerZ(page, 'cTop'), cHead: await edgeLayerZ(page, 'cHead'), cBody: await edgeLayerZ(page, 'cBody'), cXY: await edgeLayerZ(page, 'cXY') }
        expectOk('E2E-079 展開後連線皆在第 0 層之容器(無 z-index)', Object.values(z).every(v => v === ''), JSON.stringify(z))
        const P = { top: await hostConnPoly(page, 'cTop'), head: await hostConnPoly(page, 'cHead'), body: await hostConnPoly(page, 'cBody') }
        const exC = { x: ex.cx, y: ex.cy }
        const hdC = { x: hd.cx, y: hd.cy }
        const bodyPt = { x: (F.left + F.right) / 2, y: F.top + 115 }
        expectOk('E2E-079 前提: cTop 經過收合鈕中心、cHead 經過框頭中心、cBody 經過框身之點(距折線 ≤ 8px)',
            distToPoly(P.top.pts, exC) <= 8 && distToPoly(P.head.pts, hdC) <= 8 && distToPoly(P.body.pts, bodyPt) <= 8, JSON.stringify({ exC, hdC, bodyPt }))
        const hEx = await hitInfo(page, exC)
        const hHd = await hitInfo(page, hdC)
        const hB = await hitInfo(page, bodyPt)
        expectOk('E2E-079 收合鈕中心之 elementFromPoint 為收合鈕', hEx.expand === true && hEx.edge === null, JSON.stringify(hEx))
        expectOk('E2E-079 框頭中心之 elementFromPoint 為框頭', hHd.head === true && hHd.edge === null, JSON.stringify(hHd))
        expectOk('E2E-079 框身上 cBody 經過之點命中框身(連線被框身蓋住)', hB.body === true && hB.edge === null, JSON.stringify(hB))
        await shot(page, 'flow-E2E-079-frame-covers-conns', { clip: await hostClip(page) })
        //§17.12: 被框身蓋住之段之點擊落在框身(依 §14.4 為畫布): 先真實點擊 X 選取之, 再真實點擊 cBody 經過之框身之點 → 選取清除、pane-click 增 1、cBody 不被選取
        const X = await hostRect(page, nodeSel('X'))
        await page.mouse.click(X.cx, X.cy)
        await page.waitForTimeout(200)
        const sel0 = await evalHost(page, 'return { conns: flow.selectedConns.slice(), nodes: flow.selectedNodes.slice() }')
        expectOk('E2E-079 前提: 點 X 後選取為 [X]', sel0.nodes.length === 1 && String(sel0.nodes[0]) === 'X' && sel0.conns.length === 0, JSON.stringify(sel0))
        const pc0 = (await hostEventsOf(page, 'pane-click')).length
        await page.mouse.move(bodyPt.x, bodyPt.y, { steps: 5 })
        await page.mouse.click(bodyPt.x, bodyPt.y)
        await page.waitForTimeout(200)
        const sel1 = await evalHost(page, 'return { conns: flow.selectedConns.slice(), nodes: flow.selectedNodes.slice() }')
        const pc1 = (await hostEventsOf(page, 'pane-click')).length
        expectOk('E2E-079 點框身上 cBody 經過之點: 選取清除、pane-click 增 1(cBody 未被選取)', sel1.nodes.length === 0 && sel1.conns.length === 0 && pc1 === pc0 + 1, JSON.stringify({ sel1, pc0, pc1 }))
        await page.mouse.move(exC.x, exC.y, { steps: 5 })
        await page.waitForTimeout(150)
        await page.mouse.click(exC.x, exC.y)
        const collapsed = await waitSubflowOk(page, false)
        expectOk('E2E-079 真實點擊收合鈕後框收合(框頭消失)', collapsed === true, JSON.stringify({ collapsed }))
    }),

    mkCase('E2E-080', 'frame-group', async (page) => {
        //①宿主頁: A 有子節點 A1、A2, 其上有群組 G1 → ②真實點擊 A 之展開鈕 → ③框 388×182, 頁籤在框頭之下、框頭標題不被蓋住 →
        //④真實點擊 G1 之頁籤(收合)→ ⑤框之矩形與最上層節點不動, 收合框在框內
        await mountGroupHost(page, frameGroupOpt(false))
        await clickExpandA(page)
        const F = await hostRect(page, nodeSel('A'))
        const head = await hostRect(page, `${nodeSel('A')} .vue-flow__subflow-head`)
        const B0 = await hostRect(page, nodeSel('B'))
        const tab = await groupTabRect(page, 'G1')
        const outline = await groupOutlineRect(page, 'G1')
        if (!F || !head || !tab || !outline) throw new Error('找不到框、框頭、頁籤或外框')
        //§14.3: 子內容 = 外框 -16..316 × -16..56 與頁籤(上緣 -38) → W 388、H 62 + 94 + 26 = 182
        expectOk('E2E-080 框之尺寸依 §14.3(388×182)', Math.abs(F.width - 388) <= 0.5 && Math.abs(F.height - 182) <= 0.5, JSON.stringify(F))
        expectOk('E2E-080 頁籤上緣距框頂 62', Math.abs(tab.top - F.top - 62) <= 0.5, JSON.stringify({ tab, F }))
        expectOk('E2E-080 外框與頁籤皆在框內且在框頭下緣之下', insideFrame(tab, F, head.bottom) && insideFrame(outline, F, head.bottom), JSON.stringify({ tab, outline, F, head }))
        const bad = await badHeaderHits(page)
        expectOk('E2E-080 框頭取樣點(標題列與下緣列)皆命中框頭且整疊無群組頁籤', bad.length === 0, JSON.stringify(bad))
        expectOk('E2E-080 頁籤中心可點(elementFromPoint 為該頁籤)', await tabHit(page, 'G1', tab), JSON.stringify(tab))
        await shot(page, 'flow-E2E-080-frame-group-expanded', { clip: await hostClip(page) })
        await clickGroupTab(page, 'G1', 1)
        const F1 = await hostRect(page, nodeSel('A'))
        const B1 = await hostRect(page, nodeSel('B'))
        const box = await groupBoxRect(page, 'G1')
        const tab1 = await groupTabRect(page, 'G1')
        const evs = await grpEvents(page, 'group-expand-change')
        expectOk('E2E-080 點頁籤收合: 發 group-expand-change 一次(G1)', evs.length === 1 && JSON.stringify(evs[0].collapsedIds) === '["G1"]', JSON.stringify(evs))
        expectOk('E2E-080 收合前後框之矩形與 B 逐值相同', sameRect(F, F1, 0.01) && sameRect(B0, B1, 0.01), JSON.stringify({ F, F1, B0, B1 }))
        expectOk('E2E-080 收合框與其頁籤在框內', insideFrame(box, F1, head.bottom) && insideFrame(tab1, F1, head.bottom), JSON.stringify({ box, tab1, F1 }))
        await shot(page, 'flow-E2E-080-frame-group-collapsed', { clip: await hostClip(page) })
    }),

    mkCase('E2E-081', 'frame-nested-groups', async (page) => {
        //①宿主頁: A 內有巢狀群組 G0(Outer)⊃ G1 → ②真實點擊 A 之展開鈕 → ③框 420×236, 兩層頁籤皆在框頭之下 →
        //④真實點擊內層頁籤、再點外層頁籤(收合)→ ⑤框之矩形不動
        await mountGroupHost(page, frameGroupOpt(true))
        await clickExpandA(page)
        const F = await hostRect(page, nodeSel('A'))
        const head = await hostRect(page, `${nodeSel('A')} .vue-flow__subflow-head`)
        const t0 = await groupTabRect(page, 'G0')
        const t1 = await groupTabRect(page, 'G1')
        const o0 = await groupOutlineRect(page, 'G0')
        if (!F || !head || !t0 || !t1 || !o0) throw new Error('找不到框、框頭、頁籤或外框')
        //§14.3: 內層外框 -16..316(頁籤 -38)→ 外層外框 -32..332 × -54..72(頁籤 -76) → W 420、H 62 + 148 + 26 = 236
        expectOk('E2E-081 框之尺寸依 §14.3(420×236)', Math.abs(F.width - 420) <= 0.5 && Math.abs(F.height - 236) <= 0.5, JSON.stringify(F))
        expectOk('E2E-081 兩層頁籤與外層外框皆在框內且在框頭下緣之下', [t0, t1, o0].every(r => insideFrame(r, F, head.bottom)), JSON.stringify({ t0, t1, o0, F, head }))
        const bad = await badHeaderHits(page)
        expectOk('E2E-081 框頭取樣點(標題列與下緣列)皆命中框頭且整疊無群組頁籤', bad.length === 0, JSON.stringify(bad))
        expectOk('E2E-081 兩頁籤中心皆可點', (await tabHit(page, 'G0', t0)) && (await tabHit(page, 'G1', t1)), JSON.stringify({ t0, t1 }))
        await shot(page, 'flow-E2E-081-frame-nested-groups', { clip: await hostClip(page) })
        await clickGroupTab(page, 'G1', 1)
        const F1 = await hostRect(page, nodeSel('A'))
        const boxInner = await groupBoxRect(page, 'G1')
        expectOk('E2E-081 收合內層: 框不動, 內層收合框在框內', sameRect(F, F1, 0.01) && insideFrame(boxInner, F1, head.bottom), JSON.stringify({ F, F1, boxInner }))
        await clickGroupTab(page, 'G0', 1)
        const F2 = await hostRect(page, nodeSel('A'))
        const boxOuter = await groupBoxRect(page, 'G0')
        const tabOuter = await groupTabRect(page, 'G0')
        expectOk('E2E-081 收合外層: 框不動, 外層收合框與其頁籤在框內', sameRect(F, F2, 0.01) && insideFrame(boxOuter, F2, head.bottom) && insideFrame(tabOuter, F2, head.bottom), JSON.stringify({ F, F2, boxOuter, tabOuter }))
    }),

]

// ─────────────────────────── runner ───────────────────────────

async function run() {
    if (isBaseline && !fs.existsSync(baselineWriteDir)) {
        fs.mkdirSync(baselineWriteDir, { recursive: true })
    }
    console.log(isBaseline ? '產製標準圖 (spec/流程_圖台互動.md)\n' : 'E2E 圖台互動測試 (spec/流程_圖台互動.md)\n')

    //開跑最前集中取得外部資源(排程第 632 項; 本檔為單檔直跑、非 mocha, 無 hook 時限, 時限由各取得函數自帶之預算約束):
    //  ①受管瀏覽器(缺檔時安裝一次, 時限為 INSTALL_BUDGET_MS(取自 w-playwright 之共用常數); 其後之啟動一律 autoInstall: false, 見 test/tools/e2eLaunch.mjs, R-WPW-INSTALL-01);
    //  ②頁面所需之 CDN 副本(首次連網下載並校驗, 其後離線可跑; 頁面不連 CDN, 見 test/tools/e2eCdn.mjs, R-CDN-01)
    await ensureE2eBrowser()
    await ensureE2eCdn()

    //前端 dev server 由本檔起停(排程第 309 項): 埠經 reserveE2ePorts 保留, 被占用則換埠, 絕不沿用或下殺他人; 實際埠印於輸出
    await startServers()
    console.log(`  前端 ${baseUrl}\n`)

    for (const c of CASES) {
        if (onlyNames && !onlyNames.includes(c.id)) continue
        console.log(`  ${c.id} ${c.kebab}`)
        //自此標記起之外部請求(清單外之 CDN 等)於本 case 結束後斷言為 0
        const cdnMark = cdn.violationMark()
        //per-case fresh browser: 每個 case 全新 browser/context/page, 不帶前一 case 狀態
        //launchE2eBrowser(test/tools/e2eLaunch.mjs, 本檔唯一啟動點): 一律經自有套件w-playwright啟動(守門參數, 見該檔說明), 啟動不安裝(瀏覽器已於開跑最前取得), 回傳之 browser 已掛 CDN 本地副本路由
        const browser = await launchE2eBrowser()
        try {
            const page = await openPage(browser, c.opts)
            await c.run(page)
        }
        catch (err) {
            record(false, `${c.id} 執行例外`, err.message)
        }
        finally {
            await browser.close()
        }
        //頁面不得連清單外之外部網址(測試不連 CDN, R-CDN-01); 違規使本 case 失敗, 不中斷其後各 case
        try {
            cdn.assertNoViolation(cdnMark)
        }
        catch (err) {
            record(false, `${c.id} 頁面連了清單外之外部網址`, err.message)
        }
    }

    console.log(`\nResults: ${passed} passed, ${failed} failed`)
    if (errors.length > 0) {
        console.log('\nFailed:')
        errors.forEach(e => console.log('  ' + e))
    }
}

//收尾之兩條觸發來源之一: 主函式結束(含失敗)後顯式 cleanup(); 另一條為 e2e-setup 註冊之 exit／SIGINT／SIGTERM 備援
run()
    .then(() => {
        cleanup()
        process.exit(failed > 0 ? 1 : 0)
    })
    .catch((e) => {
        console.error(e)
        cleanup()
        process.exit(1)
    })
