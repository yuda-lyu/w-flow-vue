/**
 * Default values for node and connection properties.
 */

export const NODE_DEFAULTS = {
    shape: 'rectangle',
    width: 100,
    height: 40,
    fontSize: 12,
    fontSizeMin: 1,
    fontSizeMax: 72,
    fontColor: '#333333',
    faceColor: '#ffffff',
    edgeColor: '#bbbbbb',
    edgeWidth: 1,
    //矩形之圓角: null = 未給, 不寫行內樣式, 由 NodeWrapper 樣式表之 3px 決定(宿主以 CSS 覆寫者照常作用);
    //給值(opt.defNodeBorderRadius / node.borderRadius, 解析見 nodeStyle.parseBorderRadius)才寫行內樣式; 菱形/橢圓/三角不適用
    borderRadius: null,
    //外圍四角區(node-top-left 等 slot)之錨點: 'arc' = 外框線(中心線)之圓弧上 45° 之點(預設, 見 nodeStyle.outerCornerInsets), 'box' = 外框線(中心線)之直角角點
    outerCornerAnchor: 'arc',
    popupDirection: 'right',
    //連接點(把手)樣式: 節點四邊中點各一, 無連出/連入之分, 故單一組樣式
    //Size 為外徑(含框線, box-sizing:border-box)
    handleFaceColor: '#555555',
    handleEdgeColor: '#ffffff',
    handleEdgeWidth: 1,
    handleSize: 10,
}

/**
 * 節點之宿主自訂區(scoped slot 名為 'node-' + 鍵): 內容區 content, 外圍之四邊與四角(亦為外圍區之渲染順序)
 */
export const NODE_OUTER_REGIONS = ['top', 'right', 'bottom', 'left', 'top-left', 'top-right', 'bottom-right', 'bottom-left']
export const NODE_SLOT_KEYS = ['content', ...NODE_OUTER_REGIONS]

/** 外圍四角區之錨點值域(opt.defNodeOuterCornerAnchor / node.outerCornerAnchor) */
export const NODE_OUTER_CORNER_ANCHORS = ['box', 'arc']

export const CONN_DEFAULTS = {
    type: 'bezier',
    fontSize: 10,
    fontSizeMin: 1,
    fontSizeMax: 72,
    fontColor: '#333333',
    edgeColor: '#b1b1b1',
    edgeWidth: 1,
    //兩端方位(邊自己持有; 未給時之預設)
    fromPosition: 'bottom',
    toPosition: 'top',
    //兩端箭頭: type '' | 'arrow' | 'arrowclosed'; size px; color 為實心箭頭之填充色(未給即線色)
    markerFrom: '',
    markerFromSize: 10,
    //箭頭之填色與框色分列(與節點之 faceColor / edgeColor 同一語彙):
    //  FaceColor 為三角形填色, 僅 arrowclosed 有意義(arrow 為線式, fill 恆 none), '' = 線色加深 20%
    //  EdgeColor 為箭頭外框色, arrow 與 arrowclosed 皆有意義, '' = 跟隨線色(既有行為)
    markerFromFaceColor: '',
    markerFromEdgeColor: '',
    markerTo: '',
    markerToSize: 10,
    markerToFaceColor: '',
    markerToEdgeColor: '',
    //箭頭段取直(僅 bezier): true(預設)時有箭頭之一端, 曲線只畫到箭頭底邊, 最後一段(長同箭頭)沿該端法線取直,
    //線由底邊中點沿箭頭中軸進入三角形; false = 曲線直達端點
    markerStraight: true,
    animated: false,
    defOffset: 24,
    //設定 popup 之開啟方向(相對 label; 與節點之 popupDirection 同一語義, 見 popupPolicy.settingsPopupLayout)
    popupDirection: 'right',
}

/** 設定齒輪顯示方式 */
export const SETTINGS_TRIGGERS = ['hover', 'click', 'dblclick']

/** dblclick 模式下, 單擊之資訊 popup 延後開啟之雙擊判定窗(ms): 期間收到 dblclick 即取消 */
export const INFO_POPUP_DEFER_MS = 250

/** 設定表單之線寬上限(節點外框/連線線寬共用) */
export const EDGE_WIDTH_MAX = 24

/** 節點設定更新入口受理之欄位(schema allowlist): 已移除之 type / toPosition / fromPosition 不在其中 */
export const NODE_SETTING_KEYS = [
    'name', 'description', 'shape', 'popupDirection', 'fontSize', 'fontColor', 'faceColor', 'edgeColor', 'edgeWidth',
    'width', 'height', 'connectable', 'draggable', 'resizable', 'hidden', 'class', 'zIndex',
]

/** 連線設定更新入口受理之欄位(schema allowlist) */
export const CONN_SETTING_KEYS = [
    'name', 'description', 'type', 'fromPosition', 'toPosition', 'fontSize', 'fontColor', 'animated',
    'edgeColor', 'edgeWidth', 'edgeDasharray', 'points', 'curvature',
    'markerFrom', 'markerFromSize', 'markerFromFaceColor', 'markerFromEdgeColor',
    'markerTo', 'markerToSize', 'markerToFaceColor', 'markerToEdgeColor',
    'popupDirection',
    'hidden', 'class', 'style',
]

/** 節點之四角(子流程展開鈕之位置 opt.nodesExpandCorner、齒輪之指定角 opt.nodesSettingsCorner) */
export const NODE_CORNERS = Object.freeze(['top-left', 'top-right', 'bottom-right', 'bottom-left'])

/** 群組頁籤之位置(opt.groupsTitlePosition; 契約 §15.4): 'auto' 同 'left' */
export const GROUP_TITLE_POSITIONS = Object.freeze(['auto', 'left', 'center', 'right'])

/** 群組外框之線樣式(opt.groupsLineStyle; 另可為數列如 '6 4') */
export const GROUP_LINE_STYLES = Object.freeze(['solid', 'dashed', 'dotted'])
