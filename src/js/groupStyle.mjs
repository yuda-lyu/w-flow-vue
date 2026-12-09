/**
 * 群組外框之線樣式(契約 §15.4 opt.groupsLineStyle): 只影響繪製, 不參與版面(帳本 R12.2).
 * 'solid' → 實線; 'dashed'(預設)→ 依線寬之虛線; 'dotted' → 圓點(round cap); 其餘為數列字串(如 '6 4', 已經 resolveOpt 驗過)
 * @param {string} style
 * @param {number} width 線寬
 * @returns {{ dasharray: string|null, cap: string|null }}
 */
export function groupLineDash(style, width) {
    const w = (typeof width === 'number' && isFinite(width) && width > 0) ? width : 1
    if (style === 'solid') return { dasharray: null, cap: null }
    if (style === 'dotted') return { dasharray: `0 ${Math.max(3, w * 2.5)}`, cap: 'round' }
    if (style === 'dashed' || typeof style !== 'string') return { dasharray: `${Math.max(6, w * 4)} ${Math.max(4, w * 3)}`, cap: null }
    const nums = style.trim().split(/[\s,]+/).map(Number).filter(v => isFinite(v) && v >= 0)
    return { dasharray: nums.length ? nums.join(' ') : null, cap: null }
}
