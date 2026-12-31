/**
 * 邊之樣式/類別/轉折點解析 —— 純函式(EdgeWrapper 之 computed 只做委派)。
 * 線色/線寬與 marker 同一 resolveLineStyle(edgeMarker.mjs), 兩處不再各自維護 fallback 鏈。
 */
import { resolveLineStyle, resolveMarker, markerLength } from './edgeMarker.mjs'
import { CONN_DEFAULTS } from './defaults.mjs'
import { fontSizeOf, flagOf, isGiven } from './dataFields.mjs'
import { edgeTypeOf } from './edgePath.mjs'

/** 有效邊型: conn.type → defConn.type → CONN_DEFAULTS.type, 再以 edgeTypeOf 正規化(繪製、類別、場景避障、設定表單皆取此) */
export function effectiveEdgeType(conn, defConn) {
    const c = conn || {}
    const d = defConn || {}
    return edgeTypeOf(c.type || d.type || CONN_DEFAULTS.type)
}

/**
 * path 之 inline style。選取態線寬 +1px(與節點選取態外框加粗同一設計語言)。
 */
export function computeConnStyle(conn, defConn, selected) {
    const c = conn || {}
    const d = defConn || {}
    const line = resolveLineStyle(c, d)
    const base = c.style ? { ...c.style } : {}
    base.stroke = line.color
    base.strokeWidth = selected ? line.width + 1 : line.width
    //conn 明確給 ''(實線)者不落回 defConn
    const dash = isGiven(c.edgeDasharray) ? c.edgeDasharray : d.edgeDasharray
    if (dash) base.strokeDasharray = dash
    return base
}

/** label 之字級/字色(字級: conn → defConn, 各層以 fontSizeOf 檢測; 兩層皆無效則不寫) */
export function computeLabelStyle(conn, defConn) {
    const c = conn || {}
    const d = defConn || {}
    const s = {}
    const fontSize = fontSizeOf(c.fontSize, fontSizeOf(d.fontSize))
    const fontColor = c.fontColor || d.fontColor
    if (fontSize !== undefined) s.fontSize = fontSize + 'px'
    if (fontColor) s.color = fontColor
    return s
}

/** animated: 邊未設定(undefined / null)才繼承 defConn(明確 false 覆寫) */
export function effectiveAnimated(conn, defConn) {
    const c = conn || {}
    const d = defConn || {}
    return flagOf(c.animated, d.animated)
}

/**
 * markerStraight(箭頭段取直): conn → defConn → CONN_DEFAULTS.markerStraight; 只認布林,
 * undefined / null / 其他型別視為未給(回退下一層; 誤用之告知由 EdgeWrapper 與 collectOptIssues 處理)
 */
export function effectiveMarkerStraight(conn, defConn) {
    const c = conn || {}
    const d = defConn || {}
    if (typeof c.markerStraight === 'boolean') return c.markerStraight
    if (typeof d.markerStraight === 'boolean') return d.markerStraight
    return CONN_DEFAULTS.markerStraight
}

/**
 * 箭頭段取直之長度(bezier 之 sourceStraight / targetStraight; EdgeWrapper 與繞線之上移判定共用):
 * 取直開啟時各端 = 該端箭頭長度(edgeMarker.markerLength, 與 marker 繪製同一幾何), 無箭頭之端為 0; 關閉時兩端皆 0
 * @returns {{ from: number, to: number }}
 */
export function connStraightLens(conn, defConn) {
    if (!effectiveMarkerStraight(conn, defConn)) return { from: 0, to: 0 }
    return {
        from: markerLength(resolveMarker(conn, defConn, 'from')),
        to: markerLength(resolveMarker(conn, defConn, 'to')),
    }
}

/** 根 <g> 之 class 陣列 */
export function computeEdgeClasses(conn, defConn, state) {
    const c = conn || {}
    const st = state || {}
    const connClasses = c.class ? (Array.isArray(c.class) ? c.class : [c.class]) : []
    return [
        'vue-flow__edge',
        `vue-flow__edge-${effectiveEdgeType(c, defConn)}`,
        ...connClasses,
        {
            'vue-flow__edge--selected': !!st.selected,
            'vue-flow__edge--animated': effectiveAnimated(c, defConn),
            'vue-flow__edge--hovered': !!st.hovered,
        },
    ]
}
