# w-flow-vue
A vue component for flowchart and workflow diagram editing.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![language](https://img.shields.io/badge/vue-2.x-brightgreen.svg)](https://github.com/vuejs/vue) 
[![npm version](http://img.shields.io/npm/v/w-flow-vue.svg?style=flat)](https://npmjs.org/package/w-flow-vue) 
[![license](https://img.shields.io/npm/l/w-flow-vue.svg?style=flat)](https://npmjs.org/package/w-flow-vue) 
[![npm download](https://img.shields.io/npm/dt/w-flow-vue.svg)](https://npmjs.org/package/w-flow-vue) 
[![npm download](https://img.shields.io/npm/dm/w-flow-vue.svg)](https://npmjs.org/package/w-flow-vue) 
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-flow-vue.svg)](https://www.jsdelivr.com/package/npm/w-flow-vue)

## 定位

可拖曳連線與編輯節點之互動式流程圖Vue2元件

## 何時用 / 不適用

- 適用:讓使用者在網頁上拖曳節點、由把手拉出連線、縮放節點、框選多選,並以內建彈窗編輯節點與連線
- 適用:以 `opt.nodes`、`opt.conns` 呈現流程或相依關係圖,需要平移縮放、`fitView` 與各種操作事件
- 不適用:只要由資料自動佈局、產出靜態 PNG 或 SVG 者,請用 w-flowchart
- 不適用:甘特圖請用 w-ganttchart

## API 一覽

<!-- wpt:api:start files=components/WFlowVue.vue -->

| 名稱 | 參數 | 說明 |
| --- | --- | --- |
| WFlowVue |  | WFlowVue — Vue 2 flow/graph editor component. |

<!-- wpt:api:end -->

## Example
To view some examples for more understanding, visit examples:

> **all examples:** [web](https://yuda-lyu.github.io/w-flow-vue/examples/app.html) [[source code](https://github.com/yuda-lyu/w-flow-vue/blob/master/docs/examples/app.html)]

## Installation

### Using npm(ES6 module):
```alias
npm i w-flow-vue
```

### In a browser(UMD module):

Add script for vue.
```alias
<script src="https://cdn.jsdelivr.net/npm/vue@2.x/dist/vue.min.js"></script>
```

Add script for w-flow-vue.
```alias
<script src="https://yuda-lyu.github.io/w-flow-vue/dist/w-flow-vue.umd.js"></script>
```

## 用法

以 `opt.nodes`、`opt.conns` 給節點與連線(改寫自 `src/AppBasic.vue`,只留三個節點):

```vue
<template>
    <w-flow-vue :opt="opt"></w-flow-vue>
</template>

<script>
import WFlowVue from 'w-flow-vue'

export default {
    components: { WFlowVue },
    data: function() {
        return {
            opt: {
                width: 800,
                height: 600,
                nodes: [
                    { id: '1', name: '資料來源', position: { x: 260, y: 40 } },
                    { id: '2', name: '資料驗證', position: { x: 100, y: 180 } },
                    { id: '3', name: '資料轉換', position: { x: 420, y: 180 } },
                ],
                conns: [
                    { id: 'e1-2', from: '1', to: '2', type: 'bezier', name: '原始資料' },
                    { id: 'e1-3', from: '1', to: '3', type: 'step', name: '備份資料' },
                ],
            },
        }
    },
}
</script>
```

## Settings popup texts

The node and connection settings popups ship with English texts and no language pack. Every visible text is its own `opt` key — set only the ones you want to change; each key you leave out keeps its English default. Node and connection popups have separate keys, so the same group or field can read differently in the two popups.

```js
opt: {
    nodesSettingsBasicGroupTitle: '節點',
    nodesSettingsTextLabelName: '名稱',
    nodesSettingsTextLabelShape: '形狀',
    nodesSettingsShapeTextForDiamond: '菱形',
    nodesSettingsDeleteText: '刪除節點',
    nodesSettingsColorConfirmText: '確定',
    connsSettingsBasicGroupTitle: '連線',
    connsSettingsTextLabelType: '線型',
    connsSettingsTypeTextForBezier: '貝茲曲線',
    connsSettingsMarkerTextForNone: '無',
    connsSettingsPointsAddBtnTooltip: '新增轉折點',
    connsSettingsPointsRemoveBtnTooltip: '移除轉折點',
    connsSettingsPointsTextEmpty: '無(自動路由)',
    connsSettingsDeleteText: '刪除連線',
}
```

Node settings popup (26 keys; `/` lists several keys sharing the first one's prefix, e.g. `nodesSettingsShapeTextForDiamond`):

| Key | Default |
|---|---|
| `nodesSettingsBasicGroupTitle` / `AppearanceGroupTitle` / `TextGroupTitle` / `AdvancedGroupTitle` | Basic / Appearance / Text / Advanced |
| `nodesSettingsTextLabelName` / `TextLabelDescription` | Name / Description |
| `nodesSettingsTextLabelShape` / `TextLabelFaceColor` / `TextLabelEdgeColor` / `TextLabelEdgeWidth` | Shape / Face Color / Edge Color / Edge Width |
| `nodesSettingsTextLabelFontSize` / `TextLabelFontColor` / `TextLabelPopupDirection` | Font Size / Font Color / Popup Direction |
| `nodesSettingsShapeTextForRectangle` / `ForDiamond` / `ForEllipse` | Rectangle / Diamond / Ellipse |
| `nodesSettingsShapeTextForTriangleUp` / `ForTriangleRight` / `ForTriangleDown` / `ForTriangleLeft` | Triangle Up / Triangle Right / Triangle Down / Triangle Left |
| `nodesSettingsPopupDirectionTextForTop` / `ForRight` / `ForBottom` / `ForLeft` | Top / Right / Bottom / Left |
| `nodesSettingsDeleteText` (delete button) / `nodesSettingsColorConfirmText` (color picker confirm button) | Delete / Confirm |

Connection settings popup (48 keys):

| Key | Default |
|---|---|
| `connsSettingsBasicGroupTitle` / `PathGroupTitle` / `AppearanceGroupTitle` / `ArrowsGroupTitle` / `TextGroupTitle` / `AdvancedGroupTitle` | Basic / Path / Appearance / Arrows / Text / Advanced |
| `connsSettingsTextLabelName` / `TextLabelDescription` | Name / Description |
| `connsSettingsTextLabelType` / `TextLabelFromPosition` / `TextLabelToPosition` / `TextLabelPoints` | Type / From Anchor / To Anchor / Waypoints |
| `connsSettingsTextLabelEdgeColor` / `TextLabelEdgeWidth` / `TextLabelAnimated` | Edge Color / Edge Width / Animated |
| `connsSettingsTextLabelMarkerFrom` / `TextLabelMarkerFromSize` / `TextLabelMarkerFromFaceColor` / `TextLabelMarkerFromEdgeColor` | From Marker / From Marker Size / From Marker Face Color / From Marker Edge Color |
| `connsSettingsTextLabelMarkerTo` / `TextLabelMarkerToSize` / `TextLabelMarkerToFaceColor` / `TextLabelMarkerToEdgeColor` | To Marker / To Marker Size / To Marker Face Color / To Marker Edge Color |
| `connsSettingsTextLabelFontSize` / `TextLabelFontColor` / `TextLabelPopupDirection` | Font Size / Font Color / Popup Direction |
| `connsSettingsTypeTextForBezier` / `ForStraight` / `ForStep` / `ForSmoothstep` | Bezier / Straight / Step / Smooth Step |
| `connsSettingsPositionTextForTop` / `ForRight` / `ForBottom` / `ForLeft` | Top / Right / Bottom / Left |
| `connsSettingsMarkerTextForNone` / `ForArrow` / `ForArrowclosed` | None / Arrow / Arrow Closed |
| `connsSettingsPopupDirectionTextForTop` / `ForRight` / `ForBottom` / `ForLeft` | Top / Right / Bottom / Left |
| `connsSettingsPointsAddBtnTooltip` / `PointsRemoveBtnTooltip` | Add Waypoint / Remove Waypoint |
| `connsSettingsPointsTextEmpty` | None (auto-routed) |
| `connsSettingsPointsXTooltip` / `PointsYTooltip` | X / Y |
| `connsSettingsDeleteText` / `connsSettingsColorConfirmText` | Delete / Confirm |

- **Naming** follows the text props of `w-component-vue`: `…GroupTitle` (group titles), `…TextLabel{Field}` (field labels), `…{Field}TextFor{Value}` (dropdown options), `…BtnTooltip`, `…TextEmpty`. `connsSettingsPositionTextFor*` serves both anchor dropdowns and `connsSettingsMarkerTextFor*` both arrow dropdowns; `MarkerTextForNone` is the "no arrow" option.
- **Fallback**: a value that is not a string, or `''`, keeps the default. A whitespace-only string is used as given.
- `connsSettingsPointsAddBtnTooltip` / `PointsRemoveBtnTooltip` are both the tooltip and the accessible name (`aria-label`) of the ＋ / × waypoint buttons; `PointsXTooltip` / `PointsYTooltip` are the tooltips of the coordinate inputs; `PointsTextEmpty` is the hint shown while a connection has no waypoints.
- **Typos are reported**: an unknown key starting with `nodesSettings` / `connsSettings` / `settings`, or a non-string text, is listed once via `console.warn`.
- **Changing texts at runtime**: assign to a key that already exists in `opt`; adding a key that was not there before needs `Vue.set` / `this.$set` (Vue 2 cannot detect new properties).
- **Length**: longer texts widen the popup or wrap; group titles are cut with an ellipsis.
- **Not covered**: the color picker's own `RGBA` / `HSVA` tabs and `R` `G` `B` `A` / `H` `S` `V` `A` labels come from `w-component-vue` and cannot be changed here. The toolbar tooltips are set with `opt.menu*Tooltip`.

### Migration from earlier versions

- `opt.nodesSettingsDeleteText` and `opt.connsSettingsDeleteText` are unchanged.
- `opt.settingsColorConfirmText` (shared by both popups) has been removed: use `opt.nodesSettingsColorConfirmText` and `opt.connsSettingsColorConfirmText`. The old key no longer has any effect; if it is still present, a one-time `console.warn` names the replacements.
- The waypoint texts that used to be hard-coded in Chinese now default to English (`Add Waypoint`, `Remove Waypoint`, `None (auto-routed)`). To keep the Chinese wording, set `connsSettingsPointsAddBtnTooltip`, `connsSettingsPointsRemoveBtnTooltip` and `connsSettingsPointsTextEmpty` as in the example above.

## Settings form components (for advanced use)

The node / connection settings popups are built from standalone components that can be imported directly, so a host app can embed the same form in its own panel, or assemble a custom one:

```js
import NodeSettingsForm from 'w-flow-vue/src/components/ui/NodeSettingsForm.vue'
import ConnSettingsForm from 'w-flow-vue/src/components/ui/ConnSettingsForm.vue'
import SettingsGroup from 'w-flow-vue/src/components/ui/SettingsGroup.vue'
import { NODE_SETTING_GROUPS, CONN_SETTING_GROUPS, visibleGroups } from 'w-flow-vue/src/js/settingsGroups.mjs'
```

- `NodeSettingsForm` / `ConnSettingsForm` — the full form. Props: `node` / `conn`, `defNode` / `defConn`, one prop per visible text (the opt key without the `nodesSettings` / `connsSettings` prefix, first letter lower-cased — e.g. `textLabelName`, `shapeTextForDiamond`, `pointsAddBtnTooltip`, `deleteText`; see [Settings popup texts](#settings-popup-texts); omit a prop for its English default), `excludes` (field keys to hide), `defaultOpenGroups` (which groups start expanded, default `['basic']` — read once on create, not a controlled prop), `maxHeight` (CSS length; the form scrolls inside itself past this, `opt.settingsPopupMaxHeight` defaults to `'400px'`), `textFontSize`, `backgroundColor` (the popup background; group headers switch to a light-on-dark style on a dark color). `ConnSettingsForm` also takes `defaultPoint` (`{ x, y }` where the ＋ button puts the first waypoint, e.g. the path midpoint) and `targetPoint` (`{ x, y }` of the to-anchor; each further waypoint goes halfway between the last one and it). Emits `update(key, value)` and `delete`. Both mount standalone — every `inject` has a default, and each form imports its own `settingsForm.css` — so they work and look right outside `WFlowVue`.
- `SettingsGroup` — one collapsible group. Props: `title`, `open`, `headingLevel` (default 3); emits `update:open` (so `:open.sync` works). The disclosure triangle points right when collapsed and down when expanded (the symbol shows the current state, as in macOS Finder), and the whole header row is clickable. Markup follows the [W3C ARIA APG accordion pattern](https://www.w3.org/WAI/ARIA/apg/patterns/accordion/): the header button is wrapped in a `role="heading"` element with `aria-level`.
- `settingsGroups.mjs` — the grouping definition (`{ key, title, fields }`, array order is display order) plus `visibleGroups(groups, excludes)`. Import it to drive your own layout, or to decide which fields to exclude.
These are `.vue` / `.mjs` sources, so your build must handle Vue 2 SFCs (the same way this package consumes `w-component-vue`). The prebuilt `dist/w-flow-vue.umd.js` bundle only exports the `WFlowVue` component itself.

## Arrows on bezier connections

A bezier connection enters its arrow head straight: the curve stops at the arrow's base and the last arrow-length segment (`size × 10 / 12`) is drawn straight along the side's normal, so the line goes into the triangle through the middle of its base instead of cutting in through a slanted side or a corner.

| Option | Field | Default | Description |
|---|---|---|---|
| `opt.defConnMarkerStraight` | `conn.markerStraight` | `true` | `false` draws the curve all the way to the endpoint (the old look). `true` / `false` only. |

- Applies only to `bezier` connections (including those with waypoints), and only to an end that has an arrow (`arrow` or `arrowclosed`). `straight`, `step` and `smoothstep` are unaffected, as is the preview line while you draw a connection (it has no arrow).
- The label keeps its usual formula, computed from the shortened curve, so it moves by a few pixels.
- The connection settings popup has no switch for it; set it in your data or with `opt`.
- `undefined` / `null` mean "not set" and are silent. Any other value (`'true'`, `1`, …) is also treated as not set — the connection falls back to `opt`, `opt` falls back to `true` — and is reported once with `console.warn` (`[w-flow-vue] invalid opt.defConnMarkerStraight: …` / `invalid conn.markerStraight: …`).
- When two ends are closer than about twice the arrow length, the curve may overlap the straight segment; the line still enters the arrow straight.

## Node appearance, custom node content, info popups and fitView

### Options

| Key | Default | Description |
|---|---|---|
| `opt.defNodeBorderRadius` | not set | Corner radius of rectangle nodes in px: one number, or `[topLeft, topRight, bottomRight, bottomLeft]`. Per node: `node.borderRadius` (same forms). |
| `opt.defNodeOuterCornerAnchor` | `'arc'` | Where the four corner slots (`node-top-left` …) are centered, both on the middle of the border line, where the outline is seen: `'arc'` = the point at 45° on that line's rounded corner, `'box'` = that line's square corner. Per node: `node.outerCornerAnchor` (same values). |
| `opt.nodesInfoPopupEnabled` | `true` | Set `false` to stop node clicks from opening the info popup. |
| `opt.connsInfoPopupEnabled` | `true` | Same for connection labels. |

- **Corner slot anchor**: corner slots are measured from the middle of the border line (`bw / 2` inside the outer edge, `bw` = border width). With `'box'` the anchor is the square corner formed by the border's middle lines (on a rounded node this point lies outside the rounded outline). With `'arc'` it moves further inward along the diagonal by `rc × (1 − 1/√2)` on each axis, where `rc = max(0, r − bw / 2)` is the radius of the border's middle line and `r` is that corner's outer radius (about 4.8px from the node's outer corner for a 14px radius and a 2px border), so a badge sits on the outline you see. When adjacent radii add up to more than a side, they are scaled down the way CSS does it, and the anchor follows the scaled arc. Only rectangle nodes whose radius comes from `node.borderRadius` / `opt.defNodeBorderRadius` use the arc; when the package does not know the radius (only the stylesheet's 3px, your own CSS, or a radius in `node.style`) and for diamond, ellipse and triangle shapes, the anchor stays on the square corner (for those three shapes that is the corner of the bounding box). `bw` is the declared `edgeWidth` (`node.edgeWidth`, then `opt.defNodeEdgeWidth`, then 1; a layer whose value is not a number `>= 0` — negative, `Infinity`, `''`, `'abc'`, `'0x10'` — is skipped like a missing one, while a numeric string such as `'2'` counts), not the border the browser ends up drawing: if your own CSS or `node.style` changes the border width or style, the corners follow the declared value and can miss the outline; browsers also round a non-integer border width to whole pixels, so with such widths a corner can be off by up to 0.65px. A selected node's extra 1px ring does not move the anchor. `undefined` / `null` mean "not set" and are silent; any other value is treated as not set — the node falls back to `opt`, `opt` falls back to `'arc'` — and is reported once with `console.warn`. The settings popups have no field for it. Nested flows are not affected by an outer flow's setting.
- **Corner radius**: values are numbers `>= 0` (numeric strings are accepted). When neither the node nor `opt` gives a valid value, nothing is written inline and the stylesheet default (3px) applies, so your own CSS keeps working. If `node.style` sets a border radius (shorthand or any single corner), it wins and these options are skipped for that node. Diamond, ellipse and triangle shapes ignore both.
- **Info popup switches**: only an explicit `false` turns a popup off. Clicks still select the element and emit `node-click` / `conn-click`; `openNodeInfoPopup()` / `openConnInfoPopup()` return `false`; `panToNode(id, { openPopup: true })` pans without opening. Turning a switch off at runtime closes an open popup. Declare the key in `opt` from the start if you plan to change it later (Vue 2 cannot detect new properties).

### Node slots

All slots are scoped slots with the scope `{ node, selected, hovered }`:

```html
<WFlowVue :opt="opt">
    <template v-slot:node-content="{ node, selected }">
        <div class="card" :class="{ 'card--on': selected }">{{ node.icon }}</div>
    </template>
    <template v-slot:node-top-right="{ node }">
        <span v-if="node.error" class="badge">!</span>
    </template>
    <template v-slot:node-bottom="{ node }">
        <div style="max-width:120px">{{ node.name }}</div>
    </template>
</WFlowVue>
```

| Slot | Where it renders |
|---|---|
| `node-content` | Inside the node box, replacing the `node.name` text. The content area has no padding, centers its children (flex) and does not clip. |
| `node-top`, `node-right`, `node-bottom`, `node-left` | Outside that side, touching it and centered on it. The box is `width: max-content`; set `max-width` on your own element to wrap. |
| `node-top-left`, `node-top-right`, `node-bottom-right`, `node-bottom-left` | Centered on that corner of the border line (the middle of the border; for status badges): on the rounded corner's arc by default, on the square corner with `opt.defNodeOuterCornerAnchor: 'box'` or when the node has no rounded corner given to the package. |

- Slots you do not provide render nothing; without `node-content` the node shows `node.name` as before.
- The eight outer slots never change the node's size: connection endpoints, `fitView`, `panToNode` and box selection still use the node box. Outer content can therefore extend past the area `fitView` frames — leave room with `opt.fitViewPadding`. Side slots are measured from the node's outer border and corner slots from the middle of the border, both using its declared `edgeWidth`. For non-rectangle shapes they follow the bounding box (like the resize corners), so diamond/ellipse corner badges sit away from the outline.
- Outer content behaves like part of the node (drag, `node-click`, double click, context menu, the `click`/`dblclick` settings triggers) but does **not** open the info popup. It stacks above the node body and below the resize corners, the settings gear and the connection handles, so those stay clickable. Content on a side can cover connection lines and arrowheads at that side's midpoint.
- A node is selected on `mousedown`, so `selected` changes while the button is still down. Toggle classes or styles on it; if a `v-if` / `:key` swaps out the element under the pointer, the browser drops that `click` (the info popup and your own `@click` will not fire; `node-click` still does).

### fitView

```js
flow.fitView()                       // all nodes, instantly (unchanged)
flow.fitView(40)                     // padding in CSS px, or { top, right, bottom, left }
flow.fitView(40, {
    nodeIds: ['a', 'b'],             // only these nodes (unknown or hidden ids are skipped)
    maxZoom: 1.2,                    // cap for this call, never above opt.zoomMax
    duration: 450,                   // animate (ms), same easing as panToNode
})
```

- Returns `true` when the viewport was applied or the animation started, `false` when there is no usable node (including an empty or fully unknown `nodeIds`); in that case nothing changes. Earlier versions returned `undefined`.
- `nodeIds`, `maxZoom` and `duration` accept numeric strings where numbers are expected; an invalid value is ignored (the default is used) — pass `debug: true` to be warned about it. `padding` follows its existing rule (numbers only).
- If `opt.width` / `opt.height` changes while a `fitView` animation is running, the target is recomputed for the new size and the animation continues for the remaining time. The `resize` event emitted at that moment carries the current mid-animation `viewport`; the final value arrives with the following `viewport-change`. Any later gesture, `fitView` or `panToNode` takes over (`setViewport` does not stop an animation, as before). Without a running `fitView` animation, a resize keeps the old center as before.
- The `resize` event is emitted before the canvas is re-rendered at the new size. If your handler calls `fitView` or `panToNode`, wrap it in `this.$nextTick(...)` so it measures the new size.
- Known limitation: a `fitView` or `panToNode` called from your code while the user is still dragging a node uses the position in your data, not the one under the pointer; the data changes when the mouse is released.

## Subflows (nested nodes)

Give a node `parent: '<id of another node>'` to put it inside that node's subflow. `opt.nodes` stays one flat array; a child's `position` is in its subflow's own coordinates. Without any `parent`, nothing changes (same DOM, events and rendering as before).

```js
nodes: [
    { id: 'A', name: 'Stage A', position: { x: 80, y: 100 } },
    { id: 'A1', name: 'Step 1', parent: 'A', position: { x: 0, y: 0 } },
    { id: 'A2', name: 'Step 2', parent: 'A', position: { x: 200, y: 0 } },
    { id: 'B', name: 'Stage B', position: { x: 600, y: 100 } },
],
```

- **Expand / collapse**: a node with children shows a round `+` button on one corner. Clicking it expands the node in place into a frame whose top-left corner stays where the node was; other nodes and connections do not move. The frame header is the node itself (click, drag, settings); the empty frame body behaves like the canvas (click clears the selection, drag pans). Collapsing hides the children again; a hidden child that was selected is removed from the selection and `selection-change` is emitted once. Subflows start collapsed and the expanded state is not written to your data.
- **Methods** (a required argument of the wrong type returns `false`, nothing is thrown): `expandSubflow(id, { fit })` (also expands its ancestors; `fit: true` fits the view to it), `collapseSubflow(id)`, `expandAllSubflows()`, `collapseAllSubflows()` (each returns whether anything changed) and `getExpandedSubflowIds()`.
- **Event**: `subflow-expand-change` with `{ expandedIds, changed: [{ id, expanded }] }`, once per change.
- **Connections**: both ends must be at the same level. A connection across levels is not drawn (one `console.warn` per flow); drawing one is refused with `reason: 'different-level'` in `connect-end`. A connection from outside to an expanded node attaches to the frame's outline.
- **Deleting** a node also deletes all its descendants and their connections (see Breaking changes).
- **Invalid `parent`**: pointing to itself or to a missing id, or forming a cycle, puts those nodes at the top level (the result does not depend on the order of `opt.nodes`) and is reported once per kind with `console.warn`.
- **Groups inside a subflow**: an expanded frame is sized to hold the outlines, title tabs and collapsed boxes of the [groups](#groups) on its level, together with its nodes (same padding: 62 px below the top with a one-line header, 28 px at the sides, 26 px at the bottom), so no tab covers the frame header. It reserves room for every combination of collapsed and expanded groups, so clicking a tab never resizes the frame or moves the other nodes. Inner frames are sized first, so nesting works. Groups whose members are all hidden, and invalid groups, take no room.

| Key | Default | Description |
|---|---|---|
| `opt.nodesExpandEnabled` | `true` | `false` hides the expand / collapse buttons (the methods still work). |
| `opt.nodesExpandCorner` | `'top-left'` | Corner of the expand button: `'top-left'`, `'top-right'`, `'bottom-right'` or `'bottom-left'`. |
| `opt.nodesSettingsCorner` | `'auto'` | Corner of the settings gear; `'auto'` follows the popup direction as before. When the gear and the expand button share a corner, the expand button moves inward next to the gear. |
| `opt.funGetSubflowTitle` | not set | `(node) => string` for the frame header title; otherwise `node.name`. |
| `opt.nodesExpandBtnTooltip` | `'Expand'` | Tooltip and `aria-label` of the expand button. |
| `opt.nodesCollapseBtnTooltip` | `'Collapse'` | Tooltip and `aria-label` of the collapse button. |
| `opt.nodesSubflowCountText` | `'{n} nodes'` | Count shown in the frame header; `{n}` is the number of descendants. |
| `opt.nodesSubflowFrameCoversConns` | `false` | `true`: an expanded frame covers lower-level connections like an opaque node. Connections from outside that do not end at the frame's own node keep the routes they had with the node collapsed (those that end at it attach to the frame's outline) and are not lifted, so the parts hidden by the frame body are neither visible nor clickable. `false`: they route around the frame or are drawn above its body. A value other than `true`, `false`, `null` or `undefined` counts as `false`, with one `console.warn`. See [Routing and layers](#routing-and-layers). |

**Known limitations**: after dragging or resizing a child changes the frame size, the frame re-centers its content, so the dragged node and its siblings may shift on release. Connections from outside route around an expanded frame or are drawn above its body (see [Routing and layers](#routing-and-layers)); while a frame header is being dragged they are not recomputed, so one may pass under the moving frame until you release it. A frame that contains groups can show blank space while a group is collapsed (it keeps room for the expanded state), and a collapsed box wider than the outline, or a tab longer than it, keeps its room in the frame while the group is expanded; changing `opt.groupsTitleFontSize`, `opt.groupsTitlePosition`, `opt.groupsBoxWidth` or `opt.groupsBoxHeight` resizes such frames. With `opt.nodesSubflowFrameCoversConns: true`, a connection hidden by a frame body cannot be clicked there (the click goes to the frame body, which acts as the canvas), and one whose whole path lies under a frame body is hidden entirely; if a node style makes the frame body transparent, the covered parts show through but still cannot be clicked. The part of a connection that passes under a frame header or its corner buttons is not drawn and cannot be clicked; click it elsewhere. While a corner button is only hidden by style (for example in multi-select mode or during a drag), a short gap of the button's size stays in such a connection; during the 0.15 s fade-out of a frame's gear, connections may be drawn over the gear. These gaps follow the frame geometry of the flow, so a node `style` or `class` that moves or resizes a frame (such as a margin or a transform) shifts the frame but not the gaps (connection endpoints and routes follow the flow geometry too). The clipping area grows with the flow: when connections, including the control points of a bezier with a very large `curvature`, reach beyond about ±500000, it exceeds ±1000000, and at such sizes Chromium may draw the clipping inaccurately (observed at ±10000000; clicks are still handled correctly).

## Groups

`opt.groups` draws a dashed outline with a title tab around a set of nodes and lets the user collapse the set into one box. Groups only refer to nodes by id: the nodes stay in `opt.nodes` with their own `position`. Without `opt.groups` (or with an empty array), nothing changes (same DOM, events and rendering as before).

```js
groups: [
    { id: 'G1', name: 'Preparation', nodeIds: ['a', 'b'] },
    { id: 'G2', name: 'Checks', nodeIds: ['c'], parent: 'G1' }, // nested group
],
```

- **Fields**: `id` (string or finite number; ids are compared as strings, so `1` and `'1'` are the same group, see [Element ids](#element-ids)), `name` (tab title; line breaks make more lines; a number is shown as text), `nodeIds` (direct member node ids; unknown ids are skipped), `parent` (id of the enclosing group; missing, `null` or `''` for top level).
- **Expand / collapse**: groups start expanded and the state is not written to your data. Clicking a tab toggles its group. A collapsed group is drawn as one box (same center as its members, a few member thumbnails and a node count) and hides all its members, including nested groups and subflows. Inside an expanded subflow frame, the frame is sized to hold the group's outline, tab and box in every state (see [Subflows](#subflows-nested-nodes)).
- **Connections to a collapsed group** are redrawn from or to the box (the outermost collapsed one). Connections with the same two ends after this are merged into one proxy connection. A proxy takes the type and line style of its first connection, without waypoints or label, and is routed like other connections (see [Routing and layers](#routing-and-layers)); it cannot be selected, deleted or box-selected, and has no info popup (`openConnInfoPopup` on its id returns `false`). Nodes and connections you hid yourself (`hidden: true`) are not redrawn to the box. Clicking it emits `conn-click` with `{ conn, event, proxy: true, connIds }`, where `connIds` lists every connection it stands for in `opt.conns` order (`conn-double-click`, `conn-context-menu`, `conn-mouseenter` / `conn-mouseleave` likewise).
- **Methods** (a required argument of the wrong type returns `false`, nothing is thrown; each returns whether anything changed): `expandGroup(id)` (also expands collapsed enclosing groups), `collapseGroup(id)`, `expandGroupsToLevel(k)` (groups at depth ≤ `k` expanded, deeper ones collapsed; top-level groups have depth 1, `k` is an integer ≥ 0, `0` collapses all), `expandAllGroups()`, `collapseAllGroups()`, and `getCollapsedGroupIds()`.
- **Event**: `group-expand-change` with `{ collapsedIds, changed: [{ id, expanded }] }`, once per change. If hidden members were selected, they are removed from the selection and `selection-change` is emitted once afterwards. The same happens on the next update when you change `opt.groups` so that a selected node ends up inside a collapsed group.
- **Deleting nodes** removes their ids from every group's `nodeIds` in place (the same arrays you passed), before `elements-deleted`. When `opt.groups` is an array, `elements-deleted` carries `groups: [{ id, nodeIds }]` with the ids removed from each changed group (an empty array if none changed); without `opt.groups` the payload is as before. A group left without nodes stays in `opt.groups` and is simply not drawn; remove it yourself if you want to.
- **fitView**: `fitView()` and `opt.fitViewOnInit` include the outlines, boxes and tabs on screen. With `fitView(padding, { nodeIds })`, an expanded group's outline counts only when all of its member nodes are listed; a listed node hidden in a collapsed group is replaced by that box. `panToNode(id)` on such a node pans to the box.
- **Conflicting data** is resolved the same way whatever the order of `opt.groups` and `nodeIds`, with one `console.warn` per kind: a duplicate group id drops all groups with that id; a node listed by more than one group belongs to none; a group whose direct nodes are at different subflow levels is dropped; a `parent` that is missing, points to itself, forms a cycle or is at another level makes the group top-level. A non-array `opt.groups` is ignored with a warning.
- A tab never starts a pan, box selection or drag, and clicking it does not emit `pane-click` or change the selection. In multi-select mode clicking a tab does nothing. The empty area inside an outline belongs to whatever is under it; a collapsed box behaves like the canvas.

| Key | Default | Description |
|---|---|---|
| `opt.groupsLineWidth` | `1.3` | Border width of the outline and the collapsed box (≥ 0). |
| `opt.groupsLineStyle` | `'dashed'` | Outline style: `'solid'`, `'dashed'`, `'dotted'` or a dash list such as `'6 4'`. The collapsed box stands in for its nodes, so its border is always solid (same color and width as the outline). |
| `opt.groupsLineColor` | `'#8a94a0'` | Border color of the outline and the collapsed box. |
| `opt.groupsBackgroundColor` | `'rgba(138,148,160,0.06)'` | Fill inside the outline. |
| `opt.groupsTitleFontSize` | `12.5` | Tab font size (> 0). |
| `opt.groupsTitleColor` | `'#3d4753'` | Tab text color. |
| `opt.groupsTitleBorderColor` | `'#8a94a0'` | Tab border color. |
| `opt.groupsTitleBackgroundColor` | `'#e9edf1'` | Tab background. |
| `opt.groupsTitlePosition` | `'auto'` | `'auto'` / `'left'` (12px from the outline's left edge), `'center'` or `'right'`. |
| `opt.groupsBoxBackgroundColor` | `'#f6f7f9'` | Collapsed box background. |
| `opt.groupsBoxTextColor` | `'#5a6470'` | Collapsed box text color. |
| `opt.groupsBoxWidth` | `'auto'` | Collapsed box width: `'auto'` (the most common width among nodes that are not hidden, larger one on a tie) or a positive number. |
| `opt.groupsBoxHeight` | `46` | Collapsed box height (≥ 24). |
| `opt.groupsExpandBtnTooltip` | `'Expand {name}'` | Tab tooltip and `aria-label` while collapsed; `{name}` is the group's `name`. |
| `opt.groupsCollapseBtnTooltip` | `'Collapse {name}'` | Tab tooltip and `aria-label` while expanded. |
| `opt.groupsCountText` | `'{n} nodes'` | Count in the collapsed box; `{n}` is the number of member nodes. Not shown when the box is too narrow for it. |

Numeric keys also accept numeric strings (`'2'`). A value out of range falls back to the default with one `console.warn`; an unknown key starting with `groups` is reported the same way.

**Known limitations**: `step` / `smoothstep` connections (proxies included) route around collapsed boxes and outlines that neither end belongs to, but other connection types do not (see [Routing and layers](#routing-and-layers)), and outlines and boxes never move to make room for connections; while a node is being dragged the outline and the routes update on release, not during the drag; an outline around an expanded subflow grows with its frame; groups cannot be dragged as a whole, and a collapsed box cannot start or receive a connection. Replacing the whole `opt` object (instead of changing a key on it) rebuilds the group layout and the subflow scene; the result is the same, only slower. Very deep nesting (thousands of levels) may exceed the JavaScript call stack.

## Routing and layers

When the flow has subflows (`node.parent`) or `opt.groups`, connections avoid what they would otherwise cross. Without either, routing and layers change nothing (same paths and DOM as before); the change to connection gears in [Breaking changes](#breaking-changes) applies to every flow.

- **Rerouted**: `step` and `smoothstep` connections without waypoints (group proxy connections of those types included) whose default path passes through something at their own level: a node (including an expanded frame, with the frame's size), a collapsed group box with its tab (only the box itself when it is one of the ends), or the outline and tab of a group that neither end belongs to. They take an orthogonal path around it, keeping a margin of half `defOffset` (12px by default) and leaving each end along its side for `defOffset`, with the same corner rounding and label position (half the path length) as the default path. A connection that crosses nothing keeps its default path.
- **Not rerouted**: `bezier` and `straight` connections, and connections with waypoints (`conn.points`), are drawn as you defined them. Rerouted paths do not avoid each other or labels, so two of them may share a lane.
- **Layers**: a connection that still passes over an expanded frame of a deeper level (a curve, a straight line, one with waypoints, one whose end is covered by the frame, or one for which no path was found) is drawn in that frame's layer, above the frame body and below that frame's nodes (those with a `zIndex` of 0 or more), so a frame body never hides it. Its data, events, selection and settings are unchanged. Top-level nodes keep the same `zIndex` stacking as without subflows; inside an expanded frame, `zIndex` orders the frame's nodes within its layer.
- **Frame header above connections**: the header of an expanded frame and the buttons on its corners (expand / collapse, and the settings gear while it is shown on hover) stay above the connections of the frame's layer and of deeper layers. The part of such a connection that lies under them is not drawn and cannot be clicked (its label and gear included when they fall there), so the header and its buttons always receive the click. Where a frame of a deeper layer overlaps a header, that frame body already covers the header, so its connections there are drawn as before. Without subflows nothing changes (no clipping, same DOM).
- **`opt.nodesSubflowFrameCoversConns: true`** turns off rerouting around and lifting over expanded frames: the obstacle of an expanded frame at its own level is the rectangle of the collapsed node (same top-left corner, collapsed size), no connection is lifted, and the frame body covers lower-level connections like an opaque node. The covered parts are neither visible nor clickable; a click there lands on the frame body, which acts as the canvas. Connections to the frame's own node still attach to the frame's outline, collapsed group boxes and group outlines are routed around as before, and the frame header and its buttons stay above the connections of the frame's layer. Changing the key at run time recomputes the routes.
- **While dragging** a node, a frame header or a waypoint, paths and layers are not recomputed (a full recompute takes about 20 ms for 1600 nodes, too slow for every mouse move): the dragged node's connections follow it with their default path, the others keep their route until you release the mouse; a connection whose waypoint you drag over a deeper frame may be hidden by that frame until you release it.
- **Limits**: each search covers the two ends and the obstacles in the way plus 160px around them, at most 40000 grid cells. When that is exceeded or when no path exists, the connection keeps its default path (and moves to a higher layer if it passes over a frame). An obstacle that cannot be avoided is ignored: one whose margin contains the point `defOffset` (24px by default) out from an end, or one that the segment leaving an end crosses. The path may cross such an obstacle near that end.

## Element ids

Node, connection and group ids must be strings or finite numbers. Ids are compared as strings: `1` and `'1'` are the same id (`'01'` or `'1.0'` are not). This applies everywhere an id is used: the ids themselves, `conn.from` / `conn.to`, `node.parent`, a group's `nodeIds` and `parent`, and the id arguments of the methods.

- Ids handed back to you (events, return values, new connections) are the element's own id as written in your data: a node with `id: 1` is reported as `1` even if you asked for `'1'`. Ids that match nothing (`notFound`) are reported as you gave them.
- Items of `opt.nodes` / `opt.conns` that are not objects, have no valid id, or share an id with another item (including `1` and `'1'`) are all ignored, whatever their order: they are not drawn, cannot be referenced or selected, and are left in your arrays untouched (`update:nodes`, `update:conns` and `getFlowData()` still include them). Each kind is reported once with `console.warn` (`invalid opt.nodes: ...` / `invalid opt.conns: ...`). Groups follow the same rule.
- Known limitation: do not use `'__ob__'` as a node id. Vue 2 uses that property name on its reactive objects, and dragging such a node breaks the drag state.

## Reading `opt` and checking inputs

Every `opt` key, the `opt` / target arguments of the methods and the number fields of the settings popups are read the same way, so a wrong value never throws and never reaches the drawing:

- **`opt` must be a plain object** (`{ … }`). An array, a function or a class instance reads as empty: every key takes its default. The same holds for the `opt` argument and the target object of `panToNode`, `fitView`, `deleteElements` and `expandSubflow`, and for the menu keys.
- **Own properties only**, each read once. A key inherited through the prototype is ignored. `undefined` and `null` mean "not set" and are silent.
- **A wrong type or a value outside its range counts as not set**: the default is used and the key is reported once per instance with `console.warn` (`[w-flow-vue] invalid opt.<key>: must be <what>, using default <value>`; the message never contains your value). With `opt.debug: true` each invalid key is also logged once through `opt.funLog` (or `console.warn`). `opt.fitViewPadding` falls back per side without a warning. The toolbar keys (`useMenu`, `useSetting`, `useMenuItem*` and `menu*`) fall back to their defaults in the same way but are **not** reported (silent fallback).
- **Booleans are `true` / `false` only.** `1`, `0`, `'true'` and `'false'` are not booleans, so the default applies. Keys that default to `true` and are only switched off by an explicit `false` (`fitViewOnInit`, `nodesInfoPopupEnabled`, `connsInfoPopupEnabled`, `nodesExpandEnabled`) follow the same rule.
- **Numbers** are numbers or decimal numeric strings: `2`, `'2'`, `' 2 '`, `'-1.5'`, `'.5'`, `'1e1'` — the value used is a number. `'0x10'`, `'0b11'`, `'Infinity'`, `''`, `' '`, `'2px'`, booleans and arrays are not numbers.
- **Strings**: colors, key codes and type names must be non-empty strings (a whitespace-only color is invalid); display texts must be non-empty strings (whitespace-only text is used as given, as before). `defConnCreatingEdgeDasharray` and `defConnEdgeDasharray` also accept `''` (a solid line), and `settingsPopupMaxHeight` accepts `''` (no height limit).
- **Callbacks** (`funValidConnCreating`, `funConfirmDeleting`, `funGetSubflowTitle`) must be functions; anything else reads as not given.

| Range | Keys |
|---|---|
| `> 0` | `width`, `height`, `snapGridSize`, `zoom`, `zoomMax`, `groupsTitleFontSize`, `defNodeWidth`, `defNodeHeight`, `defNodeFontSize` / `…Min` / `…Max`, `defHandleSize`, `defConnFontSize` / `…Min` / `…Max`, `defConnMarkerFromSize`, `defConnMarkerToSize`; `groupsBoxWidth` is `'auto'` or `> 0` |
| `>= 0` | `zoomMin`, `platformBackgroundPatternGap`, `platformBackgroundPatternSize`, `defConnCreatingEdgeWidth`, `groupsLineWidth`, `defNodeEdgeWidth`, `defHandleEdgeWidth`, `defConnEdgeWidth`, `defOffset` |
| `>= 24` | `groupsBoxHeight` |
| two numbers | `center` (`[x, y]`) |
| four numbers | `panLimits` (`[[minX, minY], [maxX, maxY]]`; not set when invalid) |

Methods and forms follow the same rules: `panToNode(id, { zoom })` needs a number `> 0` (otherwise the current zoom is kept) and `{ duration }` a number from `0` to `2147483647` milliseconds (otherwise 400; `0` jumps at once, `Infinity` no longer hangs the animation); `expandGroupsToLevel(k)` needs an integer `>= 0` (a numeric string such as `'1'` is fine); a number field of a settings popup ignores anything that is not a decimal number (`'0x10'`, `'Infinity'`, `'1e999'`) and keeps its value, and a waypoint list with any invalid coordinate is dropped as a whole (the connection is routed automatically). Nodes, connections and groups that are not plain objects (class instances, `Date`, arrays, functions) are ignored like other invalid items.

`zoomMin: 0` means "no lower limit of your own": the zoom level itself always stays above zero. The wheel, pinch and the zoom buttons stop at `0.000001` (a view that `fitView` already put lower keeps its level as the limit). `panToNode(id, { zoom })` raises a smaller zoom to `0.000001`, whatever the current level, and is not limited by `zoomMin` / `zoomMax`. `opt.zoom`, `fitView` and `setViewport` go no lower than `1e-100`, so zooming back in always works. `defOffset: 0` makes `step` / `smoothstep` connections turn right at the connection point. `platformBackgroundPatternGap: 0` draws no pattern (the background color stays).
When `zoomMin` is greater than `zoomMax`, `zoomMax` wins: it is used as the lower limit too, so the wheel, pinch and the zoom buttons never go above it. This also applies when you give only one of the two and it conflicts with the default of the other (`zoomMax: 0.4` with the default `zoomMin` of `0.5`). It is reported once with `console.warn`.

**`null` in your node and connection data means "not set"**, exactly like `undefined`: the `opt` default applies. `node.draggable: null` follows `opt.nodesDraggable`, `conn.animated: null` follows `opt.defConnAnimated`. Use `false` to switch something off for one element. `conn.edgeDasharray: ''` is a value (a solid line).

**Names and descriptions that are numbers are shown as text**, `0` included (`node.name`, `conn.name`, `description`, `group.name`). `undefined`, `null` and `''` show nothing.

**Number fields in your node and connection data** follow the same definition of a number. Your data is only read: nothing is rewritten until the user moves or resizes the node, and what is written then is a number.

| Field | Used when | Otherwise |
|---|---|---|
| `node.position.x`, `node.position.y` | a number or a decimal numeric string | `0` for that axis (also when `position` is missing); the rest of the flow is drawn as usual |
| `node.width`, `node.height` in calculations (connection points, frames, resizing) | a number `> 0`, not a string | the measured size. A string is CSS text (`'64px'`, `'50%'`), `'200'` included, and is passed to the node's style as it is |
| `node.fontSize`, `conn.fontSize` | `> 0` | `opt.defNodeFontSize` / `opt.defConnFontSize` |
| `node.edgeWidth`, `conn.edgeWidth` | `>= 0` | `opt.defNodeEdgeWidth` / `opt.defConnEdgeWidth` |
| `conn.markerFromSize`, `conn.markerToSize` | any number, then limited to 4–40 | `opt.defConnMarkerFromSize` / `opt.defConnMarkerToSize` |
| `conn.curvature` (bezier) | any number; the control points stay at least 25px out | `0.25` |

`conn.type` must be one of the type names as a string; anything else (another string, an array such as `['step']`, an object) is drawn, routed and shown in the settings popup as `bezier`. A `popupDirection` that is not one of the four side names as a string opens the popup on the right.

If your code replaces the nodes while the user is still dragging or resizing one of them, the gesture is cancelled on release when that node no longer exists or is on another level (its `parent` changed, or its frame is no longer drawn): nothing is written, and neither `update:nodes` nor `node-drag-stop` is emitted. With several nodes dragged together, one such node cancels the whole drag. Dragging a waypoint follows the same rule for the two nodes its connection joins.
If you put a different node in the list under an id that was already there, its size is measured again; replacing the objects with equal ones, or changing only fields that do not affect the size (position, switches, `description`, `zIndex`, …), keeps the measured size.

With `opt.debug: true`, missing or invalid positions are reported once per instance through `opt.funLog` (or `console.warn`), with the field names and the number of nodes, never their ids or values.

## Breaking changes

- **Deleting, gestures without a change, `null` and numeric names, zoom limits, pinch** (versions after 1.1.109). Data, options and events not listed here behave as before.
  - Deleting an element whose data cannot be copied as JSON (a circular reference or a `BigInt`) now deletes nothing. The method still rejects with the same message, but your arrays, the selection and the groups stay as they were. Before, the elements were already removed from your arrays when it rejected, and neither `update:nodes` nor `elements-deleted` was emitted. The Delete key and the settings popups report it with `console.error` instead of an unhandled rejection. Remove the field first, then delete.
  - Dragging a node, resizing it or dragging a waypoint and releasing it where it started no longer writes to your data, and `update:nodes` / `conn-settings-update` are not emitted. Before, they were emitted, and a waypoint press without movement rewrote `conn.points`. If you need to know about every release, listen to `node-drag-stop` or `conn-waypoint-end`.
  - `node.draggable`, `node.resizable`, `conn.animated` and `conn.edgeDasharray` set to `null` now follow the `opt` default, and `node.style.zIndex: null` follows `node.zIndex`. `null` used to mean `false` (no dash, `0`) while the settings popup showed the default, and a node with `draggable: null` could not be dragged by itself but moved along with other selected nodes. Use `false`, or `''` for a solid line.
  - A `name` or `description` that is a number is shown as text: `0` used to be hidden on connection labels and in info popups, and a numeric group name was blank. Use `''` to show nothing.
  - `zoomMin` greater than `zoomMax`: the zoom now stays at `zoomMax`. It used to stay at `zoomMin`, above your maximum.
  - Pinch zoom is computed from where the two fingers started. Before, each step used the current midpoint, so the view drifted when the fingers moved while pinching and the result depended on the number of steps. After going past a zoom limit, the fingers now have to come back past it before the zoom changes again.
  - The DOM ids of the arrow markers (`vue-flow__mk-…`) are now different for each flow and layer, so hiding one flow no longer removes the arrows of another on the same page. If your own SVG referred to these ids, define your own marker.
- **Node and connection data, `defOffset: 0`, `platformBackgroundPatternGap: 0` and very small zoom levels** (versions after 1.1.106; see [Reading `opt` and checking inputs](#reading-opt-and-checking-inputs)). Data and options that were valid numbers give the same output as before, except `defOffset: 0`, `platformBackgroundPatternGap: 0`, `zoomMin` below `0.000001` and `zoom` below `1e-100`.
  - `node.position`: a numeric string such as `'100'` used to be joined as text (`'100' + 100` gave `100100`), so connection points, `fitView`, selection and dragging were wrong, and subflows read it as `0`. Now it is the number. An invalid coordinate is `0` instead of `NaN`, and a node without `position` is drawn at `(0, 0)` instead of stopping the whole flow from rendering. Such nodes now count in `fitView`, group outlines and routing. After a drag or resize the node's `position` holds numbers; a missing or non-object `position` is replaced by a new object.
  - `node.width` / `node.height` as strings: a resize now starts from the measured size. Before, `'64px'` and `'50%'` wrote `NaN` into your data and `'200'` plus 5 became `2005`.
  - Pressing a resize corner and releasing it without moving is no longer a resize (later versions also cover moving and returning to the start, see above): `width`, `height` and `position` stay as you gave them and `update:nodes` is not emitted. It used to be emitted, and `0`, `null`, `''` or a missing size was replaced by the measured one.
  - `node.width` / `node.height` added by a resize are reactive: later assignments to them (`node.width = 200`) redraw the node. They used to need `Vue.set`.
  - Replacing the nodes during a drag or resize so that the node is gone or on another level cancels the gesture on release. It used to write the old position and size into the new node, or emit `update:nodes` with nothing changed.
  - `conn.curvature`: `null`, `''`, `' '` and `[]` used to give the flattest curve, `'abc'` made the connection disappear, `true` was `1` and `'0x10'` was `16`. All of them now mean the default `0.25`.
  - `node.fontSize` / `conn.fontSize`: `'14px'` used to become `14pxpx` and a negative number was written as it was; now an invalid size falls back to `opt.defNodeFontSize` / `opt.defConnFontSize`. Use `14` or `'14'`.
  - `conn.markerFromSize` / `conn.markerToSize`: an invalid size now falls back to `opt.defConnMarkerFromSize` / `opt.defConnMarkerToSize`; it used to be `10` whatever those were. The settings popups show the size that is actually drawn, the 4–40 limit included (`'100'` shows `40`), instead of the value in your data.
  - `defOffset: 0` used to be treated as "not set" (24). Now it is zero: connections turn at the connection point, and rerouted ones keep no margin around obstacles. Remove the key, or set `24`, for the old look.
  - `platformBackgroundPatternGap: 0` draws no pattern element, only the background color. It used to write a pattern of width `0` with `NaN` coordinates.
  - `zoomMin: 0`: one large wheel step could set the zoom to `0` and the next one made the view `NaN`, with no way back. The zoom now stops at `0.000001`. A `zoomMin` below that, and `panToNode(id, { zoom })` with a smaller zoom, are raised to it. `opt.zoom`, `fitView` and `setViewport` stop at `1e-100`; below that, zooming in no longer moved and screen positions became `Infinity`.
  - `conn.type` or `opt.defConnType` set to the name of a built-in object property (`'constructor'`, `'toString'`, …) is an unknown type like any other and is drawn as `bezier`; it used to throw or draw nothing. A type that is not a string is unknown too: `['step']` used to be drawn as `step` but not routed around obstacles, and `{ toString: null }` threw. For any unknown type, the connection's class is now `vue-flow__edge-bezier` (it used to contain your value) and the settings popup shows `bezier`. `node.popupDirection` / `conn.popupDirection` such as `['left']` now mean `right`.
- **Expanded subflow frames with groups inside are larger.** The frame now holds the group outlines, title tabs and collapsed boxes too (see [Subflows](#subflows-nested-nodes)); before, only the nodes counted, so a tab covered the frame header and nested groups reached outside the frame. Such frames grow, and the nodes inside move down (or sideways) relative to the frame; data and options do not change. Frames without groups on their level, flows without subflows and groups outside subflows are unchanged.
- **`opt` keys are checked: a wrong type or an out-of-range value now falls back to the default** (see [Reading `opt` and checking inputs](#reading-opt-and-checking-inputs); it covers the 189 keys that have a type and a range, `def*` keys included, and the menu keys). Before, the 13 boolean switches (`nodesDraggable`, …), `zoomMin` / `zoomMax` / `zoom`, `defConnCreatingEdgeWidth`, `platformBackgroundPatternGap` / `…Size` and `settingsPopupMaxHeight` used any value that was not `undefined`, as it was: `nodesDraggable: 0` switched dragging off, `zoom: 'abc'` and `zoomMax: 0` reached the zoom math, `zoom: '2'` stayed a string. `width`, `height`, `snapGridSize`, `center`, the colors, key codes, type names and `nodesSettingsExcludes` / `connsSettingsExcludes` used every truthy value and replaced only the falsy ones: `width: -1`, `width: '2'`, `center: 'abc'`, `platformBackgroundColor: true`, `boxSelectionKeyCode: 1` and `nodesSettingsExcludes: 'abc'` were taken as given. `panLimits` and `funValidConnCreating` took any truthy value (`panLimits: 'abc'`, `funValidConnCreating: 1`). The `defNode*` / `defHandle*` / `defConn*` keys took `defNodeFontSize: -1`, `defConnType: 1`, `defConnEdgeWidth: ''` or `defNodeWidth: '0x10'` as given, and `'0x10'` for `groupsLineWidth` / `groupsTitleFontSize` / `groupsBoxWidth` was read as 16. Now each of these gives the key's default (`nodesDraggable: 0` → `true`, `zoom: 'abc'` → `1`, `zoomMax: 0` → `2`, `width: -1` → `800`, `center: 'abc'` → `[0, 0]`, `panLimits: 'abc'` and `funValidConnCreating: 'abc'` → not set, `'0x10'` → the default) with one `console.warn` per key, while numeric strings (`'2'`, `' 2 '`) are accepted and used as numbers. The one value that now means something new: `opt.defConnCreatingEdgeDasharray: ''` is a solid line (before, `''` was replaced by `'5 5'`). To adjust: give booleans as `true` / `false`, numbers as numbers or decimal strings, strings as non-empty strings; to turn a switch off, use `false`, not `0`.
- **Number fields in the settings popups, waypoints and edge widths no longer take non-decimal text.** `'0x10'`, `'Infinity'` and `'1e999'` typed into a font size, edge width or marker size field were applied (16, or clamped to the maximum); a waypoint coordinate `' '` became `0` and `'Infinity'` was emitted as a string. Now such input is ignored: the field keeps its value and nothing is emitted. A waypoint list with one invalid coordinate used to keep the valid points (`[[1, 2], [null, 3]]` gave `(1, 2)` and `(0, 3)`; `null`, `''`, `' '`, `[]` and `true` were read as `0`, `0`, `0`, `0` and `1`, `'0x10'` as `16`); now the whole list is invalid and the connection is routed automatically. `conn.edgeWidth` and `node.edgeWidth` no longer turn `null`, `''`, `' '`, `'abc'`, `true`, `false`, `[]`, `'0x10'`, `NaN` or a negative number into `0`, `1`, `16` or a negative width, and `conn.markerFromSize` / `markerToSize` no longer turn `' '`, `true`, `false`, `[]` or `'0x10'` into the smallest size (4) or 16: a layer with an invalid value is skipped like a missing one (`conn.edgeWidth` → `opt.defConnEdgeWidth` → 1; `node.edgeWidth` → `opt.defNodeEdgeWidth` → 1; marker size → `opt.defConnMarkerFromSize` / `opt.defConnMarkerToSize` → 10). The outline of diamond, ellipse and triangle nodes (drawn as SVG) takes the same value, so an invalid `node.edgeWidth` no longer gives it a different width from the other shapes' border. A border width that is not a number `>= 0` no longer shifts the connection handles (`'0x10'`, `true` and negative numbers used to). The duplicate `parseWaypoints` of `js/edgeStyle.mjs` is removed (deep imports: use `js/edgePath.mjs`). The data keys follow the same rule: `opt.nodes`, `opt.conns` and `opt.groups` are read only as own properties of a plain-object `opt` (a class instance, or a key inherited through the prototype, reads as empty and nothing is drawn). A `node.zIndex` or `node.style.zIndex` that is not a number or a decimal numeric string is written as `0` (`[10001]`, `'auto'` and `'0x10'` used to be passed to CSS as they were, while the stacking logic of subflows already treated them as `0`). Waypoints of a connection inside an expanded subflow now accept decimal numeric strings like those of other connections (they used to be dropped, and the connection was routed automatically).
- **`panToNode` and the other methods check their arguments.** `panToNode(id, { zoom })` with `null`, `''`, `0`, a negative number, `'abc'`, `NaN`, `Infinity`, `true` or `[]` used to set the viewport zoom to that value (a `NaN` or `±Infinity` viewport for `'abc'` or `Infinity`); now it keeps the current zoom, while `'2'` and `' 1.5 '` are accepted as numbers. `{ duration }` with `NaN`, `null`, `-1`, `''`, `'abc'`, `false` or `[]` used to jump at once and `Infinity`, `'Infinity'` or `2147483648` used to start an animation that never ended (the viewport stayed at its start); now any invalid duration is 400 ms like an omitted one, so pass `duration: 0` for an immediate jump. A class instance as the `opt` or target argument of `panToNode`, `deleteElements` (`opt.confirm`, `opt.from`, `nodeIds` / `connIds`) and `expandSubflow` (`opt.fit`), or as the menu keys object, used to be read; it now reads as empty (`deleteElements` of such a target returns `{ ok: false, reason: 'empty' }`). `expandGroupsToLevel('1')`, `(' 1 ')` and `('0')` used to return `false`; they now work like `1` and `0`. `getFlowData()` and the deletion payload throw a readable message (`… cannot copy the data as JSON (it contains a circular reference or a BigInt) …`) for circular or BigInt data instead of the engine's JSON error; the copy is still made by a JSON round trip.
- **A connection's gear and waypoints no longer depend on `elementsSelectable`.** Like the node gear, they follow only `locked` and `connsSettingsEnabled`: with `elementsSelectable: false`, the gear appears (per `connsSettingsTrigger`), opens the settings popup and emits `conn-settings-click`, and waypoints can be dragged; the selection stays unchanged. Before, `elementsSelectable: false` hid the gear and the waypoints of connections. To keep the old behavior, also set `connsSettingsEnabled: false` (or `locked: true`). The internal `interactive` prop of `EdgeWrapper` / `EdgeRenderer` is removed.
- **Connections in flows with subflows or groups may take a different path.** `step` / `smoothstep` connections without waypoints that used to pass through a node, frame, box or unrelated outline now route around it, and connections passing over an expanded frame are drawn above its body (see [Routing and layers](#routing-and-layers)). The part of a connection in a frame's layer that passes under the frame header or its corner buttons is no longer drawn and cannot be clicked there, so the collapse button and the header stay clickable. To keep connections under frames as an opaque node would, set `opt.nodesSubflowFrameCoversConns: true`. Flows without `node.parent` and `opt.groups` are unchanged.
- **Ids are compared as strings** (see [Element ids](#element-ids)). Before, `1` and `'1'` were sometimes the same and sometimes not: `conn.from: 1` did not reach a node with `id: '1'`, `node.parent`, group `nodeIds`, `deleteNodes([1])` and the other methods did not find it, and nodes with numeric ids could not be connected by dragging. Now they always match. `''` and `0` are valid ids everywhere: `addConn` and the connection check used to treat them as missing. Ids such as `'toString'` or `'constructor'` no longer make Vue report duplicate keys (a warning Vue says may cause an update error) when the nodes or connections are drawn or the list is replaced. Duplicate ids (also `1` next to `'1'`) and invalid ids (`undefined`, objects, `NaN`, …) used to be drawn, with the order of your arrays deciding which copy was used; now every such item is ignored, with one `console.warn` per kind (`invalid opt.nodes: …`, `invalid opt.conns: …`) instead of the former `duplicate nodes id detected: <ids>`. The `from` / `to` of a connection drawn by the user (validator, `connect`, the new connection) and `connect-start`'s `nodeId` are now the nodes' own ids (a number for a numeric id) instead of strings. To adjust: give every node, connection and group a unique string or number id, and compare ids with `String(a) === String(b)` in your own code.
- **`elementsSelectable: false` no longer swallows clicks.** It still prevents selection (clicks, pressing a node before dragging it, the gear and resize handles, box selection (also when the flag turns `false` before the mouse is released) and multi-select leave the selection unchanged; pressing a node used to select it even when `elementsSelectable` was `false`), but `node-click` and `conn-click` (also on group proxy connections, with `proxy` and `connIds`) are now emitted, like double-click, context-menu and mouse enter / leave already were. If you handled clicks only when selection was enabled, check `elementsSelectable` in your `node-click` / `conn-click` handlers.
- **`deletable` is removed.** Nodes and connections can no longer be marked undeletable: the field is ignored, the settings form's delete button is never disabled, and the delete key and `deleteElements` / `deleteNodes` / `deleteConns` no longer report an `'excluded'` reason or an `excluded` list. Use `opt.funConfirmDeleting` to decide whether a deletion goes ahead.
- **Deleting a node deletes its descendants** (nodes under it through `parent`) and their connections. The confirm payload's `nodes` lists the requested nodes (in request order) followed by their descendants, and `conns` lists the requested connections followed by every connection removed with them; `elements-deleted` adds `descendants: [{ nodeId, nodeIds }]`. Without any `parent`, `descendants` is an empty array and everything else is as before.
- **New `connect-end` reason `'different-level'`** when the two ends of a new connection are at different subflow levels. It is checked before `'duplicate'`. It cannot occur without `parent`.
- **Bezier connections with arrows now enter the arrow straight** (`conn.markerStraight` / `opt.defConnMarkerStraight`, default `true`). The curve ends at the arrow's base, so such connections look slightly different and their labels move by a few pixels. To keep the old geometry, set `opt.defConnMarkerStraight: false` (a connection that sets `markerStraight: true` still overrides it; see [Arrows on bezier connections](#arrows-on-bezier-connections)).
- **Corner slots follow rounded corners** (`opt.defNodeOuterCornerAnchor`, default `'arc'`). On rectangle nodes with a radius from `node.borderRadius` / `opt.defNodeBorderRadius`, the contents of `node-top-left` … move inward onto the corner arc. To keep them on the square corner, set `opt.defNodeOuterCornerAnchor: 'box'` (a node that sets `outerCornerAnchor: 'arc'` still overrides it).
- **Corner slots are measured from the middle of the border**, where the outline is drawn, instead of the node's outer edge, for both `'arc'` and `'box'`. On rectangle nodes with a border, each corner slot moves inward on each axis by `bw / 2` on square corners (`'box'`, or no radius given to the package) and by `bw / (2√2)` on rounded corners (`'arc'` with a radius `r` of at least `bw / 2`; with a smaller radius, by `bw / 2 − r × (1 − 1/√2)`), where `bw` is the border width: 0.5px / about 0.35px with the default 1px border, 1px / about 0.71px with 2px. Node size, connection endpoints, `fitView`, box selection, the four side slots and diamond, ellipse and triangle nodes are unchanged. There is no option for the old outer-edge position.

## Touch support

Touch and pen input work out of the box — the flow listens on a pointer channel that runs alongside the existing mouse one, so nothing changes for mouse users:

- **Drag gestures**: pan the canvas, drag nodes, resize from the corners, drag waypoints, and draw a connection from a handle. A gesture starts once the finger has moved past the drag threshold, so tapping a handle or a corner never starts one by accident.
- **Tap**: select, open info / settings popups and use the toolbar, exactly as a click does.
- **Pinch**: two fingers zoom around the midpoint they had when the gesture started; moving both fingers together does not pan the view, and bringing them back to the starting distance brings back the starting view. Disable with `opt.zoomOnPinch: false` (`opt.zoomOnScroll` covers the wheel separately).
- `.vue-flow` declares `touch-action: none`, so a touch that starts inside the flow drives the flow instead of scrolling the page — the same deal the wheel already had (`@wheel.prevent` means scrolling over the flow zooms it and never scrolls the page). Move off the flow and the page scrolls normally. Nothing calls `preventDefault()` on pointer/touch down, which keeps the browser's compatibility mouse events for taps intact — popups and click handlers depend on them.
- On coarse pointers, handles, resize corners and waypoints get a larger invisible hit area (extended away from the node, so the node body stays fully draggable). Their drawn size is unchanged.

**By design**: multi-select and box-select stay keyboard-driven (`opt.multiSelectionKeyCode` / `opt.boxSelectionKeyCode`, both `Shift`), so they are unavailable on touch-only devices — selection there is always single-select. No touch-reachable mode switch is planned.

## Required setup for Vue 2 apps

Node and connection popups are rendered inside SVG `foreignObject`. Vue 2 has a known bug ([vuejs/vue#7330](https://github.com/vuejs/vue/issues/7330)) where components inside `foreignObject` inherit the SVG namespace, so their HTML content renders as `SVGElement` with zero size. Add this global mixin once in your app entry (e.g. `main.js`) before mounting:

```js
import Vue from 'vue'

// Fix Vue 2 bug #7330: components inside SVG foreignObject inherit
// SVG namespace, causing HTML elements to render as SVGElement (0x0).
Vue.mixin({
    beforeCreate() {
        if (this.$vnode && this.$vnode.ns === 'svg') this.$vnode.ns = undefined
    },
    beforeMount() {
        if (this.$vnode && this.$vnode.ns === 'svg') this.$vnode.ns = undefined
    },
    beforeUpdate() {
        if (this.$vnode && this.$vnode.ns === 'svg') this.$vnode.ns = undefined
    },
})
```

The mixin only clears the inherited namespace on component boundaries; SVG tags still resolve to the SVG namespace via `getTagNamespace`, so normal SVG rendering is unaffected.

## Testing (contributors)

`npm test` runs the jest unit tests and then the end-to-end test `node test/e2e-flow.test.mjs` (pixel baselines in `test/pics`). The e2e test starts its own dev server and drives Chromium (the headless shell, not a system Chrome or Edge) through [w-playwright](https://www.npmjs.com/package/w-playwright), a dev dependency. This package never depends on `playwright` or `playwright-core` directly; `src/` and the built component do not use a browser driver at all.

- **Network needs (first run only)**: the tests need network access twice, then run offline. (1) The Chromium headless shell is downloaded once into Playwright's browser folder. (2) The page under test (`public/index.html`) loads CSS, icon fonts and two scripts from a CDN; the tests never connect to it: the requests are answered from local copies (`test/_cache/cdn`, content-addressed, git-ignored, downloaded once and verified by sha256 against `test/tools/cdn.manifest.json`). A request to any other external address makes the case fail. Set `W_CDN_OFFLINE=1` to forbid downloading (a missing copy then fails at once). To refresh the manifest after changing the CDN addresses in `public/index.html`: edit `test/tools/cdn.roots.json` (and `STUB_URLS` in `test/tools/e2eCdn.mjs` for scripts that are served empty), then run `node node_modules/w-package-tools-e2e/tools/genCdnManifest.mjs --roots test/tools/cdn.roots.json --out test/tools/cdn.manifest.json` (add `--check` to verify without writing).
- **Managed browser**: the e2e entry points call `ensureE2eBrowser()` (`test/tools/e2eLaunch.mjs`) first, which installs the Chromium headless shell that matches the `playwright-core` version pinned by `w-playwright` once, within a 15-minute budget. Launches themselves never install (`autoInstall: false`): a missing browser fails at once with `E_BROWSER_MISSING`. To fetch it ahead of time use `await wpw.ensureChromium()` (`import wpw from 'w-playwright'`). Do not run `npx playwright install`: another copy of Playwright hoisted in the dependency tree would download a different browser revision.
- **Offline**: on a machine with network access run `ensureChromium()` and the tests once (or copy `test/_cache/cdn`), copy the Playwright browser folder to the target machine and point the environment variable `PLAYWRIGHT_BROWSERS_PATH` at it. Set it before anything loads `w-playwright` (Playwright reads it at module load).
- **System Chrome / Edge**: not used by these tests. If you adapt them to `channel: 'chrome'` or `'msedge'`, Google Chrome / Microsoft Edge must be installed on the machine; `wpw.findSystemChrome()` only checks that the executable exists.
- **Launch-guard flag, always added**: on Windows, Chromium 153 and later makes one `LogonUser` call with an invalid password for the current user each time a new browser root process starts (security event 4625). Ten of them within ten minutes lock the account. Every launch through `w-playwright` therefore carries exactly one `--disable-features` switch (Playwright's default list, `AutofillAiWalletPrivatePasses`, and anything the caller adds), because Chromium only honours the last such switch. There is no option to turn this off. `PWDEBUG` (inspector mode) and `SELENIUM_REMOTE_URL` are rejected because they bypass it.
- **Optional launch check**: set the environment variable `W_PLAYWRIGHT_LOGON_GUARD=1` and `w-playwright` refuses to start any non-headless-shell browser while the current Windows user already has a bad-password count of 1 or more.

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-flow-vue/module-WFlowVue.html).
