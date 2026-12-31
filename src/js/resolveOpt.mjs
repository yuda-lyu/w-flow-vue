/**
 * opt 解析 —— 單一來源。WFlowVue 之每個 opt 鍵對應一個 computed(名稱即鍵名, 由 OPT_SPEC 生成),
 * 不再逐鍵手寫 fallback 樣板; 群組型(defNode / defConn / menu)以具名解析函式提供。
 *
 * 讀取一律經 wsemi getOptReader(輸入參數之檢測機制 K3、V4、V5、K9): opt 須為一般物件(否則全部視為未給)、
 * 只讀自有屬性且每鍵只取一次、未給(undefined / null)或型別不符或超出值域者取預設(不拋錯、錯誤訊息不含傳入之值)、
 * 通過檢測之值即所用之值(數字之字串寫法轉為數值)。本套件之 opt 鍵皆為一般設定(外觀、互動開關、文字、尺寸),
 * 無 K3 例外之鍵(安全、數量、資料口徑、寫入目標、刪除時機), 故一律寬鬆讀取(rd / rd.num), 不用 rd.strict*。
 * opt.debug 為 true 時 getOptReader 另將每個無效之鍵警告一次; 另 collectOptIssues 固定告知 opt 之誤用(見該函數)。
 *
 * kind(各鍵之值域; 值域外一律取 def):
 *   bool     : 布林(含 true / false 以外之值, 如 'true'、1、0、null, 皆取 def)
 *   notFalse : 布林, 未給預設 true(只有明確 false 才關閉)
 *   enum     : 值須在 values 內
 *   padding  : 非負數值或 { top,right,bottom,left } 物件, 逐邊正規化(非法之邊回退 def; 解析見 viewport.resolvePadding)
 *   fn       : 須為函式, 否則 null
 *   text     : 非空字串(純空白照收; 顯示文字用)
 *   str      : 非空字串(鍵碼、型別名、CSS 字串等)
 *   strAny   : 字串(空字串為合法值, 如 settingsPopupMaxHeight 之「不設限」)
 *   list     : 陣列
 *   point    : [x, y] 兩個有效數字(可為數字字串), 取值為兩個數值之新陣列
 *   extent   : [[minX, minY], [maxX, maxY]] 四個有效數字(可為數字字串), 取值為數值之新陣列, 未給 null
 *   num      : 有效數字(數值或數字字串, 契約 §13 有效數字: 十進位寫法, 不含 '0x10')且 ≥ min(gt 時 > min), 取值為數值
 *   numOrAuto: 'auto' 或同 num(> 0)
 *   color    : 非空(非純空白)字串
 *   lineStyle: 'solid' / 'dashed' / 'dotted' 或數列字串(如 '6 4')
 * 各鍵給了而不合者由 collectOptIssues 告知(§12 第 7 項)
 */
import getOptReader from 'wsemi/src/getOptReader.mjs'
import isenum from 'wsemi/src/isenum.mjs'
import isPlainObj from 'wsemi/src/isPlainObj.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import isstr from 'wsemi/src/isstr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import { NODE_DEFAULTS, CONN_DEFAULTS, SETTINGS_TRIGGERS, NODE_OUTER_CORNER_ANCHORS, NODE_CORNERS, GROUP_TITLE_POSITIONS, GROUP_LINE_STYLES } from './defaults.mjs'
import { resolvePadding } from './viewport.mjs'
import { GROUP_ISSUE_MESSAGES } from './groupModel.mjs'
import { settingsTextOptSpec } from './settingsTexts.mjs'
import { parseBorderRadius } from './nodeStyle.mjs'
import { invalidPositions } from './dataFields.mjs'

//getOptReader 之警告前綴(opt.debug 為 true 時: '[w-flow-vue opt] invalid opt.<key>: must be ..., using default ...')
const TAG = 'w-flow-vue opt'

export const OPT_SPEC = {
    //尺寸
    widthInp: { key: 'width', kind: 'num', def: 800, min: 0, gt: true },
    heightInp: { key: 'height', kind: 'num', def: 600, min: 0, gt: true },
    //互動能力
    nodesDraggable: { kind: 'bool', def: true },
    nodesConnectable: { kind: 'bool', def: true },
    nodesResizable: { kind: 'bool', def: true },
    elementsSelectable: { kind: 'bool', def: true },
    selectNodesOnDrag: { kind: 'bool', def: true },
    multiSelectEnabled: { kind: 'bool', def: true },
    boxSelectionKeyCode: { kind: 'str', def: 'Shift' },
    multiSelectionKeyCode: { kind: 'str', def: 'Shift' },
    deleteKeyEnabled: { kind: 'bool', def: false },
    deleteKeyCode: { kind: 'str', def: 'Backspace' },
    snapToGrid: { kind: 'bool', def: false },
    snapGridSize: { kind: 'num', def: 20, min: 0, gt: true },
    //設定入口: 'hover' | 'click' | 'dblclick'(非法值回退 dblclick)
    nodesSettingsEnabled: { kind: 'bool', def: true },
    connsSettingsEnabled: { kind: 'bool', def: true },
    nodesSettingsTrigger: { kind: 'enum', values: SETTINGS_TRIGGERS, def: 'dblclick' },
    connsSettingsTrigger: { kind: 'enum', values: SETTINGS_TRIGGERS, def: 'dblclick' },
    nodesSettingsExcludes: { kind: 'list', def: [] },
    connsSettingsExcludes: { kind: 'list', def: [] },
    //設定彈窗之顯示文字: 一句一鍵(節點 26 / 連線 48, 如 nodesSettingsTextLabelName), 鍵名與英文預設由 settingsTexts 產生
    ...settingsTextOptSpec(),
    //視口
    zoomOnScroll: { kind: 'bool', def: true },
    //捏合縮放(觸控雙指): 與 zoomOnScroll 各自獨立, 不想要觸控縮放者設 false
    zoomOnPinch: { kind: 'bool', def: true },
    panOnDrag: { kind: 'bool', def: true },
    //zoomMin 0 合法(不另設下限; 倍率仍恆為正, 見 viewport.ZOOM_FLOOR); zoomMax / zoom 須 > 0(0 使整個畫布塌縮)
    zoomMin: { kind: 'num', def: 0.5, min: 0 },
    zoomMax: { kind: 'num', def: 2, min: 0, gt: true },
    zoom: { kind: 'num', def: 1, min: 0, gt: true },
    center: { kind: 'point', def: [0, 0] },
    panLimits: { kind: 'extent', def: null },
    fitViewOnInit: { kind: 'notFalse' },
    fitViewPadding: { kind: 'padding', def: 50 },
    //建線預覽線
    defConnCreatingType: { kind: 'str', def: 'bezier' },
    defConnCreatingEdgeColor: { kind: 'color', def: CONN_DEFAULTS.edgeColor },
    defConnCreatingEdgeWidth: { kind: 'num', def: 1, min: 0 },
    //空字串 = 實線(JSDoc 之 '' for solid)
    defConnCreatingEdgeDasharray: { kind: 'strAny', def: '5 5' },
    //畫布背景
    platformBackgroundPatternType: { kind: 'str', def: 'dots' },
    platformBackgroundPatternGap: { kind: 'num', def: 20, min: 0 },
    platformBackgroundPatternSize: { kind: 'num', def: 1, min: 0 },
    platformBackgroundPatternColor: { kind: 'color', def: '#81818a' },
    platformBackgroundColor: { kind: 'color', def: '#fff' },
    //popup 樣式
    settingsPopupBackgroundColor: { kind: 'color', def: '#fff' },
    settingsPopupTextColor: { kind: 'color', def: '#333' },
    settingsPopupTextFontSize: { kind: 'str', def: '12px' },
    //設定表單之最大高度(CSS 長度字串); 超出即表單內捲動, 使屬性多時 popup 不會長過視窗。
    //kind 為 strAny: 空字串是「明確不設限」之合法值, 非空字串(str)會把它回退成預設值而使該契約失效
    settingsPopupMaxHeight: { kind: 'strAny', def: '400px' },
    inforPopupBackgroundColor: { kind: 'color', def: '#fff' },
    inforPopupTitleTextColor: { kind: 'color', def: '#333' },
    inforPopupTitleTextFontSize: { kind: 'str', def: '12px' },
    inforPopupDescriptionTextColor: { kind: 'color', def: '#888' },
    inforPopupDescriptionTextFontSize: { kind: 'str', def: '10px' },
    //資訊 popup(點擊節點/連線 label 開出之名稱與說明): 宿主另有詳情呈現時設 false 關閉; 點擊仍照常選取並發 node-click / conn-click
    nodesInfoPopupEnabled: { kind: 'notFalse' },
    connsInfoPopupEnabled: { kind: 'notFalse' },
    //callback
    funValidConnCreating: { kind: 'fn' },
    //刪除確認(async): 未提供即直接刪除, 提供則須回傳 true 才真的刪除
    funConfirmDeleting: { kind: 'fn' },
    //子流程(spec §14): 展開/收合鈕之開關與所在角、齒輪之指定角(§6; 'auto' 為依開啟方向)、框頭標題、三句顯示文字(一句一鍵)
    nodesExpandEnabled: { kind: 'notFalse' },
    nodesExpandCorner: { kind: 'enum', values: NODE_CORNERS, def: 'top-left' },
    nodesSettingsCorner: { kind: 'enum', values: ['auto', ...NODE_CORNERS], def: 'auto' },
    funGetSubflowTitle: { kind: 'fn' },
    nodesExpandBtnTooltip: { kind: 'text', def: 'Expand' },
    nodesCollapseBtnTooltip: { kind: 'text', def: 'Collapse' },
    nodesSubflowCountText: { kind: 'text', def: '{n} nodes' },
    //展開之框之框身遮住較低層之連線(§17.12; Gitea #326): true 時框之障礙為收合時之節點矩形、不上移連線; 預設 false(§17.6 之上移)
    nodesSubflowFrameCoversConns: { kind: 'bool', def: false },
    //群組(§15.4): 樣式鍵(數值鍵接受數字字串)與 3 句文字({name} 換成群組名、{n} 換成成員節點數)
    groupsLineWidth: { kind: 'num', def: 1.3, min: 0 },
    groupsLineStyle: { kind: 'lineStyle', def: 'dashed' },
    groupsLineColor: { kind: 'color', def: '#8a94a0' },
    groupsBackgroundColor: { kind: 'color', def: 'rgba(138,148,160,0.06)' },
    groupsTitleFontSize: { kind: 'num', def: 12.5, min: 0, gt: true },
    groupsTitleColor: { kind: 'color', def: '#3d4753' },
    groupsTitleBorderColor: { kind: 'color', def: '#8a94a0' },
    groupsTitleBackgroundColor: { kind: 'color', def: '#e9edf1' },
    groupsTitlePosition: { kind: 'enum', values: GROUP_TITLE_POSITIONS, def: 'auto' },
    groupsBoxBackgroundColor: { kind: 'color', def: '#f6f7f9' },
    groupsBoxTextColor: { kind: 'color', def: '#5a6470' },
    groupsBoxWidth: { kind: 'numOrAuto', def: 'auto' },
    groupsBoxHeight: { kind: 'num', def: 46, min: 24 },
    groupsExpandBtnTooltip: { kind: 'text', def: 'Expand {name}' },
    groupsCollapseBtnTooltip: { kind: 'text', def: 'Collapse {name}' },
    groupsCountText: { kind: 'text', def: '{n} nodes' },
}

//節點預設(opt.defNode* / opt.defHandle* → NODE_DEFAULTS)之逐欄規格: field 為 resolveDefNode 回傳物件之欄名
const nd = NODE_DEFAULTS
export const DEF_NODE_SPEC = {
    defNodeShape: { field: 'shape', kind: 'str', def: nd.shape },
    defNodeWidth: { field: 'width', kind: 'num', def: nd.width, min: 0, gt: true },
    defNodeHeight: { field: 'height', kind: 'num', def: nd.height, min: 0, gt: true },
    defNodeFontSize: { field: 'fontSize', kind: 'num', def: nd.fontSize, min: 0, gt: true },
    defNodeFontSizeMin: { field: 'fontSizeMin', kind: 'num', def: nd.fontSizeMin, min: 0, gt: true },
    defNodeFontSizeMax: { field: 'fontSizeMax', kind: 'num', def: nd.fontSizeMax, min: 0, gt: true },
    defNodeFontColor: { field: 'fontColor', kind: 'color', def: nd.fontColor },
    defNodeFaceColor: { field: 'faceColor', kind: 'color', def: nd.faceColor },
    defNodeEdgeColor: { field: 'edgeColor', kind: 'color', def: nd.edgeColor },
    defNodeEdgeWidth: { field: 'edgeWidth', kind: 'num', def: nd.edgeWidth, min: 0 },
    //圓角: 解析為四值陣列(單值/陣列; 0 為合法之直角), 未給或無效即 null(同 d.borderRadius), 解析見 nodeStyle.parseBorderRadius
    defNodeBorderRadius: { field: 'borderRadius', kind: 'borderRadius', def: nd.borderRadius },
    //外圍四角區之錨點('box' | 'arc'): 無效視為未給(誤用之告知見 collectOptIssues)
    defNodeOuterCornerAnchor: { field: 'outerCornerAnchor', kind: 'enum', values: NODE_OUTER_CORNER_ANCHORS, def: nd.outerCornerAnchor },
    defNodePopupDirection: { field: 'popupDirection', kind: 'str', def: nd.popupDirection },
    //連接點(把手)樣式(四把手同一組)
    defHandleFaceColor: { field: 'handleFaceColor', kind: 'color', def: nd.handleFaceColor },
    defHandleEdgeColor: { field: 'handleEdgeColor', kind: 'color', def: nd.handleEdgeColor },
    defHandleEdgeWidth: { field: 'handleEdgeWidth', kind: 'num', def: nd.handleEdgeWidth, min: 0 },
    defHandleSize: { field: 'handleSize', kind: 'num', def: nd.handleSize, min: 0, gt: true },
}

//連線預設(opt.defConn* → CONN_DEFAULTS)之逐欄規格: 兩端方位/箭頭/animated/step offset 皆在此
//箭頭之型別與色之預設為 '' (見 CONN_DEFAULTS): 皆以 strAny 讀('' 即「無箭頭」或「依線色」之意, 屬合法之值, 不告知; 非字串才取預設 '')
const cd = CONN_DEFAULTS
export const DEF_CONN_SPEC = {
    defConnType: { field: 'type', kind: 'str', def: cd.type },
    defConnFontSize: { field: 'fontSize', kind: 'num', def: cd.fontSize, min: 0, gt: true },
    defConnFontSizeMin: { field: 'fontSizeMin', kind: 'num', def: cd.fontSizeMin, min: 0, gt: true },
    defConnFontSizeMax: { field: 'fontSizeMax', kind: 'num', def: cd.fontSizeMax, min: 0, gt: true },
    defConnFontColor: { field: 'fontColor', kind: 'color', def: cd.fontColor },
    defConnEdgeColor: { field: 'edgeColor', kind: 'color', def: cd.edgeColor },
    defConnEdgeWidth: { field: 'edgeWidth', kind: 'num', def: cd.edgeWidth, min: 0 },
    //空字串 = 實線
    defConnEdgeDasharray: { field: 'edgeDasharray', kind: 'strAny', def: '' },
    defConnFromPosition: { field: 'fromPosition', kind: 'str', def: cd.fromPosition },
    defConnToPosition: { field: 'toPosition', kind: 'str', def: cd.toPosition },
    defConnMarkerFrom: { field: 'markerFrom', kind: 'strAny', def: cd.markerFrom },
    defConnMarkerFromSize: { field: 'markerFromSize', kind: 'num', def: cd.markerFromSize, min: 0, gt: true },
    defConnMarkerFromFaceColor: { field: 'markerFromFaceColor', kind: 'strAny', def: cd.markerFromFaceColor },
    defConnMarkerFromEdgeColor: { field: 'markerFromEdgeColor', kind: 'strAny', def: cd.markerFromEdgeColor },
    defConnMarkerTo: { field: 'markerTo', kind: 'strAny', def: cd.markerTo },
    defConnMarkerToSize: { field: 'markerToSize', kind: 'num', def: cd.markerToSize, min: 0, gt: true },
    defConnMarkerToFaceColor: { field: 'markerToFaceColor', kind: 'strAny', def: cd.markerToFaceColor },
    defConnMarkerToEdgeColor: { field: 'markerToEdgeColor', kind: 'strAny', def: cd.markerToEdgeColor },
    //箭頭段取直: 只認布林, 其餘視為未給(誤用之告知見 collectOptIssues)
    defConnMarkerStraight: { field: 'markerStraight', kind: 'bool', def: cd.markerStraight },
    defConnAnimated: { field: 'animated', kind: 'bool', def: cd.animated },
    defOffset: { field: 'defOffset', kind: 'num', def: cd.defOffset, min: 0 },
    defConnPopupDirection: { field: 'popupDirection', kind: 'str', def: cd.popupDirection },
}

const DASH_ARRAY = /^\s*\d+(\.\d+)?([\s,]+\d+(\.\d+)?)*\s*$/
const POSITIVE = { gt: 0 }

/** isenum 之範圍設定(num kind: gt 時 > min, 否則 ≥ min) */
const numSpec = (spec) => (spec.gt ? { gt: spec.min } : { min: spec.min })
const quoteAll = (vs) => vs.map(v => `'${v}'`).join(', ')

/** [x, y] 兩個有效數字(可為數字字串) → 數值之新陣列, 否則 null(每個元素只讀一次: 檢測之值即所用之值) */
function toPoint(v) {
    if (!Array.isArray(v) || v.length < 2) return null
    const x = v[0]
    const y = v[1]
    if (!isenum(x) || !isenum(y)) return null
    return [Number(x) + 0, Number(y) + 0]
}

/** [[minX, minY], [maxX, maxY]] 四個有效數字 → 數值之新陣列, 否則 null */
function toExtent(v) {
    if (!Array.isArray(v) || v.length < 2) return null
    const a = toPoint(v[0])
    const b = toPoint(v[1])
    return a && b ? [a, b] : null
}

/** 各 kind 之 { check(spec) → 檢測函式, desc(spec) → 種類描述 }; 無 check 者(padding、borderRadius)不告知 */
const KINDS = {
    bool: { check: () => isbol, desc: () => 'a boolean' },
    notFalse: { check: () => isbol, desc: () => 'a boolean' },
    enum: { check: (s) => (v) => s.values.indexOf(v) >= 0, desc: (s) => 'one of ' + quoteAll(s.values) },
    padding: { check: null },
    borderRadius: { check: null },
    fn: { check: () => isfun, desc: () => 'a function' },
    text: { check: () => isestr, desc: () => 'a non-empty string' },
    str: { check: () => isestr, desc: () => 'a non-empty string' },
    strAny: { check: () => isstr, desc: () => 'a string' },
    list: { check: () => Array.isArray, desc: () => 'an array' },
    point: { check: () => (v) => toPoint(v) !== null, desc: () => 'an array of two numbers [x, y]' },
    extent: { check: () => (v) => toExtent(v) !== null, desc: () => 'an array [[minX, minY], [maxX, maxY]] of numbers' },
    num: {
        check: (s) => { const o = numSpec(s); return (v) => isenum(v, o) },
        desc: (s) => (s.gt ? `a number greater than ${s.min}` : `a number of at least ${s.min}`),
    },
    numOrAuto: { check: () => (v) => v === 'auto' || isenum(v, POSITIVE), desc: () => `'auto' or a positive number` },
    color: { check: () => (v) => typeof v === 'string' && v.trim() !== '', desc: () => 'a color string' },
    lineStyle: {
        check: () => (v) => typeof v === 'string' && (GROUP_LINE_STYLES.indexOf(v) >= 0 || DASH_ARRAY.test(v)),
        desc: () => quoteAll(GROUP_LINE_STYLES) + ` or a dash array such as '6 4'`,
    },
}

function kindOf(spec) {
    const k = KINDS[spec.kind]
    if (!k) throw new Error(`resolveOpt: unknown kind '${spec.kind}'`)
    return k
}

/** 預設值之描述(告知訊息用; 預設為程式常數) */
function defText(def) {
    if (typeof def === 'string') return `'${def}'`
    if (def === undefined || def === null) return 'null'
    if (typeof def === 'object') return JSON.stringify(def)
    return String(def)
}

/** 依 spec 自讀取函數 rd 取一個鍵之值: 未給或值域外取 spec.def; 通過檢測之值即所用之值(數字之字串寫法轉為數值) */
function readSpec(rd, key, spec) {
    const k = kindOf(spec)
    const def = spec.def
    switch (spec.kind) {
    case 'padding': return resolvePadding(rd.read(key), def)
    case 'borderRadius': return parseBorderRadius(rd.read(key)) || def
    case 'notFalse': return rd(key, true, isbol, k.desc(spec), 'true')
    case 'num': return rd.num(key, def, numSpec(spec), k.desc(spec))
    case 'numOrAuto': {
        const v = rd(key, undefined, k.check(spec), k.desc(spec), defText(def))
        return v === undefined ? def : (v === 'auto' ? v : Number(v))
    }
    case 'point':
    case 'extent': {
        const conv = spec.kind === 'point' ? toPoint : toExtent
        let out = null
        rd(key, undefined, (v) => {
            out = conv(v)
            return out !== null
        }, k.desc(spec), defText(def))
        //預設為新陣列(呼叫端改動回傳值不汙染規格之預設)
        return out !== null ? out : (def === undefined || def === null ? null : conv(def))
    }
    case 'fn': return rd(key, null, isfun, k.desc(spec), 'null')
    default: return rd(key, def, k.check(spec), k.desc(spec), defText(def))
    }
}

/** 依 OPT_SPEC 解析單一鍵 */
export function resolveOptValue(opt, name) {
    const spec = OPT_SPEC[name]
    if (!spec) throw new Error(`resolveOpt: unknown opt name '${name}'`)
    return readSpec(getOptReader(TAG, opt), spec.key || name, spec)
}

/** 已移除之 opt 鍵 → 取代之鍵(墓碑: 只用於點名新鍵, 不讀其值、不生效, 故非相容層) */
export const REMOVED_OPT_KEYS = Object.freeze({
    //色票確認鈕文字由節點、連線共用一個鍵改為各一個(節點與連線分開命名)
    settingsColorConfirmText: 'opt.nodesSettingsColorConfirmText and opt.connsSettingsColorConfirmText',
})

//拼錯即無聲失效之鍵族: 以此前綴開頭而不在 OPT_SPEC 者視為未知鍵(其他 opt 鍵另有具名解析, 不在此檢查範圍)
//groups: 群組之樣式與文字鍵(§15.4); 資料鍵 opt.groups 本身不屬設定鍵族, 於檢查時排除
const CHECKED_PREFIXES = ['nodesSettings', 'connsSettings', 'settings', 'nodesExpand', 'nodesCollapse', 'nodesSubflow', 'groups']
const DATA_KEYS_IN_PREFIXES = ['groups']

/** 值域不符之訊息(依輸入參數檢測規範: `invalid <名稱>: must be <種類描述>`; 不含傳入之值); using 為所採之預設之描述 */
function invalidValueMsg(name, desc, using) {
    return `invalid ${name}: must be ${desc}, using ${using}`
}

const ANCHOR_DESC = 'one of ' + quoteAll(NODE_OUTER_CORNER_ANCHORS)
const BOOLEAN_DESC = 'a boolean'

/** 資料欄位(node.* / conn.*)值域不符之訊息: 由 Node / EdgeWrapper 經 reportOptIssue 告知(每實例同一則一次) */
export const FIELD_ISSUES = Object.freeze({
    nodeOuterCornerAnchor: invalidValueMsg('node.outerCornerAnchor', ANCHOR_DESC, 'opt.defNodeOuterCornerAnchor'),
    connMarkerStraight: invalidValueMsg('conn.markerStraight', BOOLEAN_DESC, 'opt.defConnMarkerStraight'),
})

//opt 鍵 → 規格(OPT_SPEC 與兩個 def 表); 鍵名取 spec.key || name
const SPEC_BY_KEY = {}
for (const name of Object.keys(OPT_SPEC)) SPEC_BY_KEY[OPT_SPEC[name].key || name] = OPT_SPEC[name]
for (const name of Object.keys(DEF_NODE_SPEC)) SPEC_BY_KEY[name] = DEF_NODE_SPEC[name]
for (const name of Object.keys(DEF_CONN_SPEC)) SPEC_BY_KEY[name] = DEF_CONN_SPEC[name]

/**
 * opt 之誤用(供 WFlowVue 逐則警告一次): 已移除之鍵、上列鍵族中之未知鍵、顯示文字鍵之值非字串、
 * 其餘有規格之鍵給了而不在值域內(值仍視為未給、取預設)、zoomMin 大於 zoomMax。
 * 只讀取需檢查之鍵之值(不碰 nodes / conns 等資料鍵), 避免警告之 computed 依賴到圖資料。opt 非一般物件時無可告知(各鍵視為未給)。
 */
export function collectOptIssues(opt) {
    const o = isPlainObj(opt) ? opt : {}
    const msgs = []
    const unknown = []
    const notText = []
    for (const k of Object.keys(o)) {
        if (Object.prototype.hasOwnProperty.call(REMOVED_OPT_KEYS, k)) {
            if (o[k] !== undefined) msgs.push(`opt.${k} has been removed and has no effect; use ${REMOVED_OPT_KEYS[k]} instead`)
            continue
        }
        const spec = Object.prototype.hasOwnProperty.call(SPEC_BY_KEY, k) ? SPEC_BY_KEY[k] : null
        if (!spec) {
            if (DATA_KEYS_IN_PREFIXES.indexOf(k) >= 0) {
                //opt.groups 給了而非陣列: 視為未給(§15.1); 只讀該鍵本身, 不走訪其內容
                if (k === 'groups' && o[k] !== undefined && o[k] !== null && !Array.isArray(o[k])) msgs.push(GROUP_ISSUE_MESSAGES.notArray)
                continue
            }
            if (CHECKED_PREFIXES.some(p => k.indexOf(p) === 0)) unknown.push(k)
            continue
        }
        const v = o[k]
        if (v === undefined || v === null) continue
        if (spec.kind === 'text') {
            if (typeof v !== 'string') notText.push(k)
            continue
        }
        const kd = kindOf(spec)
        if (kd.check === null) continue
        if (!kd.check(spec)(v)) msgs.push(invalidValueMsg(`opt.${k}`, kd.desc(spec), `default ${defText(spec.kind === 'notFalse' ? true : spec.def)}`)) //notFalse 之預設為 true(規格不寫 def)
    }
    //縮放之上下界矛盾(只給其一而與另一者之預設矛盾者亦同): 以 zoomMax 為準(viewport.clampZoom)
    if (resolveOptValue(o, 'zoomMin') > resolveOptValue(o, 'zoomMax')) msgs.push(invalidValueMsg('opt.zoomMin', 'not greater than opt.zoomMax', 'opt.zoomMax'))
    if (unknown.length) msgs.push(`unknown opt keys ignored: ${unknown.join(', ')}`)
    if (notText.length) msgs.push(`opt texts must be strings, defaults used for: ${notText.join(', ')}`)
    return msgs
}

/** 全部純量鍵一次解析(測試/除錯用; 元件內以 optComputeds 逐鍵 computed, 避免整包失效) */
export function resolveOpt(opt) {
    const rd = getOptReader(TAG, opt)
    const r = {}
    for (const name of Object.keys(OPT_SPEC)) r[name] = readSpec(rd, OPT_SPEC[name].key || name, OPT_SPEC[name])
    return r
}

/** 供 Vue computed 展開: 每個 OPT_SPEC 鍵一個 computed(讀 this.opt) */
export function optComputeds() {
    const c = {}
    for (const name of Object.keys(OPT_SPEC)) {
        c[name] = function() {
            return resolveOptValue(this.opt, name)
        }
    }
    return c
}

//依逐欄規格表解析一組預設(defNode / defConn): 回傳物件之欄名為 spec.field
function resolveDefs(opt, table) {
    const rd = getOptReader(TAG, opt)
    const r = {}
    for (const key of Object.keys(table)) r[table[key].field] = readSpec(rd, key, table[key])
    return r
}

/** 節點預設(opt.defNode* / opt.defHandle* → NODE_DEFAULTS); 數值型須為有效數字(框線寬 0 合法, 其餘須 > 0) */
export function resolveDefNode(opt) {
    return resolveDefs(opt, DEF_NODE_SPEC)
}

/** 連線預設(opt.defConn* → CONN_DEFAULTS): 兩端方位/箭頭/animated/step offset 皆在此 */
export function resolveDefConn(opt) {
    return resolveDefs(opt, DEF_CONN_SPEC)
}

/**
 * 垂直選單設定: 自 opt 原樣透傳(不套預設)——各項未給或型別不符由 Controls.vue 之 menuDef 回退,
 * 預設值單一來源在 Controls(icon 預設需 @mdi/js 常數), 本模組刻意不複製一份。
 * 只讀 opt 之自有屬性(opt 非一般物件時全為 undefined)。
 */
export const MENU_OPT_KEYS = [
    'useMenu', 'menuPosition', 'menuYShift', 'useSetting',
    'menuSettingIcon', 'menuSettingTooltip',
    'useMenuItemZoomIn', 'menuZoomInIcon', 'menuZoomInTooltip',
    'useMenuItemZoomOut', 'menuZoomOutIcon', 'menuZoomOutTooltip',
    'useMenuItemFitView', 'menuFitViewIcon', 'menuFitViewTooltip',
    'useMenuItemLock', 'menuLockIcon', 'menuLockTooltip', 'menuLockIconLocked', 'menuLockTooltipLocked',
    'menuIconColor', 'menuIconColorHover', 'menuIconColorFocus', 'menuIconSize',
    'menuBackgroundColor', 'menuBackgroundColorHover', 'menuBackgroundColorFocus',
    'menuSeparatorColor', 'menuShadow',
    'menuTooltipTextColor', 'menuTooltipTextFontSize', 'menuTooltipBackgroundColor',
]
export function pickMenuOpt(opt) {
    const rd = getOptReader(TAG, opt)
    const r = {}
    for (const k of MENU_OPT_KEYS) r[k] = rd.read(k)
    return r
}

/**
 * 資料鍵(opt.nodes / opt.conns / opt.groups)之讀取: 與純量鍵同一規則——opt 須為一般物件、只讀自有屬性、每次只取一次;
 * 值原樣回傳(不複製、不轉換, 參照不變; null 亦原樣), 型別與內容之判定由資料模型負責; 未給或 opt 非一般物件回 undefined(呼叫端取空)。
 */
export function readDataKey(opt, key) {
    return getOptReader(TAG, opt).read(key)
}

/**
 * 節點位置缺漏或無效(dataFields.nodePosition 以 0 代之)之告知訊息: 只在 opt.debug 恰為 true 時走訪節點;
 * 非 debug 或無此情形回 ''. 只含欄名與節點數, 不含 id 與值
 * @param {Object} opt
 * @param {Array<Object>} nodes
 * @returns {string}
 */
export function positionIssue(opt, nodes) {
    if (readDataKey(opt, 'debug') !== true) return ''
    const { count, fields } = invalidPositions(nodes)
    if (count === 0) return ''
    return invalidValueMsg(fields.map(f => 'node.' + f).join(', '), 'a number', `default 0 (nodes: ${count})`)
}

/**
 * opt.debug 之告知之出口: opt.funLog(msg, { fn, reason, key }), 未給則 console.warn(與 getOptReader 之警告同格式與出口;
 * 其去重以整個行程計, 每實例告知一次者由呼叫端自記並經此輸出). funLog 之拋錯與 rejection 不影響呼叫端
 * @param {Object} opt
 * @param {string} key opt 鍵
 * @param {string} msg
 */
export function debugWarn(opt, key, msg) {
    const text = `[${TAG}] ${msg}`
    const funLog = readDataKey(opt, 'funLog')
    if (!isfun(funLog)) {
        console.warn(text)
        return
    }
    try {
        Promise.resolve(funLog(text, { fn: TAG, reason: 'invalid', key })).catch(() => {})
    }
    catch (err) {
        //funLog 為宿主之函式: 拋錯不得中斷渲染
    }
}
