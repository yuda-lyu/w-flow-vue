# 規則帳本:繞線與圖層

本檔為 `rulebook.md` 之分冊(2026-12-26 起,只搬移),總說明與〈分冊索引〉見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依〈分冊索引〉找到所在之檔.

## 14. 繞線與圖層(2026-12-10,Gitea #323 C 輪;契約 `spec/流程_互動契約.md` §17)

(節號接 §13,置於此處.)

### R14.1 端點與節點矩形只有一個來源

- **規則**:連線兩端之座標與方位只由 `geometry.resolveConnEndpoints`(內經 `connSourceSide` / `connTargetSide` + `getHandlePosition`)計算,EdgeWrapper 與場景繞線共用;節點之矩形只由 `geometry.nodeRectOf`(`position` + `resolveNodeSize`:量測 > 宣告 > `defNode` > 內建)計算,繞線之障礙與群組版面(無子流程時之成員矩形,`WFlowVue.groupLayout` 之 `rectOf`)共用.不得在繞線、版面或元件內另寫「位置 + 寬高」或「邊中點」之算式.
- **單一擁有者**:`src/js/geometry.mjs`(`resolveConnEndpoints`、`nodeRectOf`).
- **盤點**:`git grep --untracked -nE "resolveConnEndpoints\(|nodeRectOf\(" -- src`(不加 `--untracked` 時,未入版控之 `sceneRouting.mjs` 等新檔搜不到;git 2.53 實測).
- **站點全集與判準**(2026-12-10):**已套**——`EdgeWrapper.vue` computed `endpoints`(`resolveConnEndpoints`)、`sceneRouting.mjs` `routeScene`(`resolveConnEndpoints`、`nodeRectOf`)、`WFlowVue.vue` computed `groupLayout` 之 `rectOf`(`nodeRectOf`).**刻意不套**(不是連線端點或障礙矩形):`WFlowVue` 之 `onConnectStart` 系(`getHandlePosition`,建線之起點,同一底層函式)、`subflowScene.sizeOf`(框之尺寸,宣告優先,R11.9 ①)、`groupLayout` 之 `modeWidth`(收合框寬度眾數)、`NodeFace` / `NodeWrapper` / `nodeStyle`(繪製與角區)、`viewport.nodesBounds`、`geometry.getOverlappingNodes`(框選).**既有、未改**:`stepRouting.mjs` 之 `resolveNodeSize` 未傳 `defNode`(預設路徑之迴避用,宣告與量測皆無之節點取內建尺寸;C 輪不動,於修正報告提出).
- **測試**:`unit-avoid-routing` V6(與 EdgeWrapper 之端點逐值相同、`nodeRectOf` 之量測 > 宣告 > `defNode`);`unit-scene-routing` S4.

### R14.2 避障只在有階層時、只對 step / smoothstep 且無轉折點者

- **規則**:`WFlowVue` computed `sceneRouting` 為唯一呼叫 `routeScene` 處;無子流程之場景且無群組版面時回 `null`(不呼叫 `avoidRoute`,`EdgeRenderer.routes` 為 `null`,路徑字串與先前逐字相同,R11.2、R12.9 之結構守門照舊).避障對象:`effectiveEdgeType` ∈ `ROUTED_EDGE_TYPES`(`step`、`smoothstep`,只定義於 `sceneRouting.mjs`)、`parseWaypoints(conn.points)` 為 `null`、且預設路徑(`calculateStepPoints`,只以兩端節點)穿過同層障礙之內部(`rect.polylineCrossesRect`;沿邊不算)者;其餘照預設路徑.障礙依契約 §17.2(同層之可見節點〔展開之子流程以框〕、收合框連同頁籤〔為一端者只框〕、與兩端皆不相交之群組外框連同頁籤);不可通行區 = 障礙外擴 `defOffset / 2`;**無從避開之障礙不計**:不可通行區含任一端出入段端點者,或其矩形被任一端之出入段穿過者(判定只在 `avoidRouting.unavoidableObstacle`,場景之改道判定與 `avoidRoute` 共用);收合框、外框之框身與頁籤各為一個矩形(相交與穿越分別判定,不以外接矩形);場景之障礙查找以 `SCENE_INDEX`(格 256、跨格逾 64 者改逐項比對)為界(2026-12-10 外審後補正).
- **單一擁有者**:`src/js/sceneRouting.mjs`(`routeScene`、`ROUTED_EDGE_TYPES`、`SCENE_INDEX`);`WFlowVue.vue` 模組層函式 `routeSceneOf`(組輸入)與 computed `sceneRouting`.
- **盤點**:`git grep --untracked -nE "routeScene\(|sceneRouting|ROUTED_EDGE_TYPES|unavoidableObstacle" -- src`(呼叫 `routeScene` 者只應為 `WFlowVue.routeSceneOf`;`unavoidableObstacle` 只在 `avoidRouting.mjs` 定義、`avoidRoute` 與 `routeScene` 兩處呼叫);`git grep -nE ":routes=|routes\.get\(" -- src/components`(`EdgeRenderer` 一處下傳 `route`).
- **測試**:`unit-scene-routing` S1～S3、W1(結構守門:`sceneRouting === null`、`avoidRouteStats.calls` 不增、`routes` 為 `null`、`conns` 為 `opt.conns` 本身)、W2、W5、W6、S7(出入段穿過之窄節點不計、框身與頁籤分別判定、相距 4 × 10⁶ 之查找量)、W8(代理連線〔step〕亦避障)、S8(變異檢查補案:水平相距 4 × 10⁹ 之查找量〔格數含 x、y 兩向〕、遠處外框之讀取次數不隨連線數增加〔格索引與逐項篩選〕、連線所在之層無障礙時不拋錯);`unit-avoid-routing` V4、V8(`unavoidableObstacle`);E2E-074.

### R14.3 避障之演算法與上限只在 `avoidRouting.mjs`

- **規則**:`avoidRoute(p1, s1, p2, s2, obstacles, { stub, region })`:兩端沿法向走出 `stub`(= `defOffset`,以 `dataFields.mjs` 之 `connOffsetOf` 解讀:不小於 0 之有效數字,否則 24;0 時起訖即連接點、障礙不外擴,2026-12-27 起,原載之 0 視為未給不成立,R6.2)為起訖;格網線取自起訖與範圍內各不可通行區之邊界;Dijkstra 之成本 = 曼哈頓長度 + 每次轉折 `AVOID_ROUTE.bend`(30);範圍 = 兩端與所穿過障礙之外接矩形外擴 `AVOID_ROUTE.regionPad`(160);格數上限 `AVOID_ROUTE.maxCells`(40000),超過或無路者回 `null`(照預設路徑,圖層仍依 R14.5;含起訖點之障礙依 §17.2 不計,故起訖點不在不可通行區).常數只定義於 `AVOID_ROUTE`;`avoidRouteStats`(`calls`、`capped`)只供測試觀察,不入公開 API.路徑經 `simplifyOrthogonal` 去共線且同向之中間點(折返點保留).Dijkstra 之狀態含行進之四向、不折返:起點之方向為起點出入段之方向,抵達終點之方向須同終點出入段之方向(不同軸者另加一次轉折,相反者不可;2026-12-10 外審後由「水平/垂直」改四向).
- **單一擁有者**:`src/js/avoidRouting.mjs`.
- **盤點**:Grep 工具於 `src` 搜 `avoidRoute\(|AVOID_ROUTE|avoidRouteStats`(呼叫 `avoidRoute` 者只應為 `sceneRouting.mjs`;`avoidRouteStats` 只在 `avoidRouting.mjs` 自身與測試).
- **測試**:`unit-avoid-routing` V1～V5、V7(V5 為上限之數字:格數超過即回 `null` 且 `capped` 增、上限內之最大場景之耗時)、V8(不折返、抵達方向之轉折懲罰與懲罰值 30 各有鑑別之格局〔以隨機搜尋取得〕、`simplifyOrthogonal` 保留折返點)、V9(變異檢查補案:座標非有限數、範圍外不計 `capped`、範圍邊界對格線之容差、障礙覆蓋範圍角落或上緣〔差分陣列前綴和於索引 0〕、外擴障礙之右下角格點、三障礙之最小代價〔堆序〕、出入段端點重合於範圍角落、`simplifyOrthogonal` 小數共線點、`roundedPolyline` 長度 1 段／零長段／單點).

### R14.4 EdgeWrapper 只在兩端完全相等時採用避障路徑

- **規則**:`routeScene` 之每條路徑帶其兩端(`sourceX` / `sourceY` / `targetX` / `targetY`);`EdgeWrapper.routePoints` 只在當下之 `endpoints` 與之完全相等(`===`,不設容差)時回其點列,否則 `null`(照預設路徑:拖曳 ghost、尺寸尚未量測等);路徑函式(`edgePath` 之 step / smoothstep)收 `route` 時照點列繪製,標籤在正交折線(圓角不計)之長度之一半(同預設路徑).有轉折點者一律照轉折點(不收 `route`).
- **盤點**:`git grep -nE "routePoints|route\b" -- src/components/edges/EdgeWrapper.vue src/js/edgePath.mjs`
- **測試**:`unit-scene-routing` W3;`unit-avoid-routing` V7.

### R14.5 上移與拖曳中不重算

- **規則**:①連線之最終幾何(避障路徑、預設路徑、轉折點路徑;曲線經 `getPathPolyline` 取樣)穿過較其層為高之展開框之內部(兩端之框除外)者,改由所穿過之框之最高層之連線容器繪製(`edgeConnLayers`;z = k × 10000 + 2),不改連線之資料、事件與選取;無上移且無改道時各層之連線陣列為 A、B 輪之陣列本身(identity 不變).②拖曳節點或框頭中(`isDraggingNode`)`sceneRouting` 回傳拖曳前之結果(快取於模組層 `WeakMap` `routingAtRest`,不放 `data`、不在 computed 內寫 `this`——`vue/no-side-effects-in-computed-properties`),放開後重算;判準與實測見契約 §17.7(參考場景 1600 節點 mix 29.71 ms;外審修正與變異補案後之最終碼重測 19.22 ms;皆 > 4 ms).
- **盤點**:`git grep -nE "edgeConnLayers|routingAtRest|isDraggingNode" -- src/components/WFlowVue.vue`
- **測試**:`unit-scene-routing` S5、W4(上移、收合後回第 0 層)、W6(identity)、W7(拖曳框頭中 `sceneRouting` 同一物件、`avoidRouteStats.calls` 不增、路徑不變;放開後重算)、S7(未畫在畫面上之框不使上移、`smoothstep` 以圓角判定上移)、S8(bezier 以該連線之 `curvature` 之曲線判定上移;變異檢查補案)、W8(`openConnInfoPopup` 找得到已上移之連線、被收合之群組藏起之框不使上移、第 2 層 z 20002、第 0 層節點之 `zIndex` 逾界亦不夾值);E2E-075、E2E-076.
- **外審後之補正**(2026-12-10,契約 §17.6):上移之判定只計畫在畫面上之框(其 id 在端點查找用之節點內;被收合之群組藏起之框不計);`smoothstep` 以圓角後之幾何判定(`edgePath.roundedPolyline`,半徑 `SMOOTHSTEP_RADIUS` 5,與 `buildRoundedPath` 同一圓角);公開方法 `openConnInfoPopup` 依上移後之容器(`edgeConnLayers`)尋找連線;拖曳轉折點中亦不重算(場景只讀放開後寫回之 `conn.points`).

### R14.6 框頭與四角鈕在同層連線之上(2026-12-10,Gitea #325;契約 §17.6 第 3 項、§17.8)

- **規則**:展開之框之節點根(transform + z-index = 框身之 z)自成疊層環境,其內之框頭與四角鈕無法以 z-index 越過同層之連線容器(k × 10000 + 2);故第 k ≥ 1 層之連線容器以 CSS `clip-path` 引用串接之 `<clipPath>`(每個 = 大矩形減一組互不重疊之洞,`clip-rule: evenodd`;串接即交集)去除圖層 ≤ k 之框之框頭與四角鈕範圍內之繪製與命中;圖層介於其間之框(e 之圖層 < g 之圖層 ≤ k)之矩形保留.第 0 層之容器不加任何屬性;無展開之框時不產生 `<clipPath>`.洞之幾何只由 `subflowScene.frameControlHoles` / `holePath` 計算,常數與 NodeWrapper 之樣式同源(`SUBFLOW_LAYOUT.frameBorder` 1.5、`frameRadius` 10、`CORNER_BUTTON.size` 22、`anchor` 8、`shift` 26);分組(洞互不重疊)與保留矩形只在 `frameClipLayers`;大矩形之半邊長由 `clipBoundOf`(`FRAME_CLIP.minBound` 10⁶;取場景範圍之兩倍)、範圍由 `frameClipExtent`(框、第 k ≥ 1 層連線之轉折點與畫面上之節點矩形)加 `frameClipCurvePad`(第 k ≥ 1 層 `curvature` > 0 之曲線之控制點之伸出)算出.**外審後之補正**(2026-12-10):圓鈕之洞之半徑 = `size/2 + FRAME_CLIP.holePad`(1;框線 1.5 取整為 1px 時鈕心各軸近角 0.5、對角 0.71);保留為框之圓角矩形(`r` = `frameRadius`,EdgeRenderer 之 `<rect>` 帶 `rx`/`ry`),每組只保留與其洞相交之框;回報表之鍵為 `frameCtlKey(id)`(`'f:'` + `idKey`;`'_isVue'`、`'__ob__'`、`'__proto__'` 等 id 直接作鍵會與 Vue 2 之內部欄位或原型相撞;`'constructor'` 等 `Object.prototype` 之成員名之框未回報時,查表讀得繼承之成員而憑空開洞).四角鈕是否顯示與所在角由框之 NodeWrapper 以內部事件 `frame-controls` 回報(computed `frameControls`;只有框回報,`beforeDestroy` 回報 null),經 NodeRenderer 轉發至 `WFlowVue.onFrameControls`(`frameControlsById`,鍵 `frameCtlKey`,內容相同不寫入),由 computed `frameClipsByLayer` 組成後以 prop `clipGroups` 下傳.不得另行推算鈕之可見與否,不得把框身與框頭拆成兩個元素(理由見 decisions.tsv 與契約 §17.6).
- **單一擁有者**:`src/js/subflowScene.mjs`(`FRAME_CLIP`、`frameCtlKey`、`clipBoundOf`、`frameControlHoles`、`holePath`、`frameClipLayers`、`frameClipExtent`、`frameClipCurvePad`);`NodeWrapper.vue` computed `frameControls`、`gearShown`、`expandCornerShown`;`WFlowVue.vue` computed `frameClipBound`、`frameClipsByLayer`、方法 `onFrameControls`;`EdgeRenderer.vue` 之 `clipList`、`layerStyle`、`clipId`.
- **盤點**:`git grep --untracked -nE "frameControlHoles|frameClipLayers|frameClipExtent|frameClipCurvePad|frameCtlKey|clipBoundOf|FRAME_CLIP|frame-controls|frameControls|clipGroups|clip-groups|clipPath" -- src`(`<clipPath>` 只在 `EdgeRenderer.vue`;`frameClipLayers` 只被 `WFlowVue.frameClipsByLayer` 呼叫;`frame-controls` 只由 NodeWrapper 發、NodeRenderer 轉發、WFlowVue 收;`frameControlsById` 之讀寫皆經 `frameCtlKey`).
- **站點全集與判準**(2026-12-10;框之節點根內、可被點擊而會被同層連線蓋住者):**已套**——①框頭(框之外框盒之上緣至框頭之下緣,含框線;頂角圓角 10;框渲染即有);②展開/收合鈕 `.vue-flow__node-expand`(`expandBtnVisible` 為真即有;四角與同角讓位 26);③齒輪 `.vue-flow__node-settings`(`gearShown` 且 `settingsTrigger === 'hover'`;角取 `popupLayout.corner`,含 popup 開啟中凍結之角).**不適用**——click / dblclick 模式之齒輪錨區(`--silent`,不渲染可見鈕);框之縮放把手與連接點(框為 `resizable: false`、`connectable: false`);框內之節點與其鈕(z = k × 10000 + 3 + `zIndex`,已在連線之上);群組頁籤(+3);第 0 層之連線容器(本在一切框之下).**已知限制**(契約 §17.10 第 7 項):四角鈕以樣式暫時隱藏(複選模式、手勢中之非擁有者齒輪、齒輪淡入)時洞照留;齒輪淡出(0.15 秒)期間洞已撤;洞依場景之幾何(宿主樣式移動框時錯開).
- **元素數之上界**(2026-12-31):`frameClipLayers` 於各框分組之後再跨框合併——第 k 層中「洞未被任何圖層 ≤ k 之較高之框蓋住」之組,洞互不重疊者併為同一個 `<clipPath>`(交集之語意不變:同一路徑畫多個互不重疊之洞);有保留矩形之組不可併(聯集只及於自己之洞),各自一個.故彼此不重疊之框,每層之裁切元素數為常數,全部圖層合計與框數成正比(原為每層各一個,合計隨框數平方成長).量測(每框一鈕,元素數 改前 → 改後;單次計算之毫秒):不重疊 10／50／100／200 框為 110 → 20、2550 → 100、10100 → 200、40200 → 400,0.23 → 0.12、6.20 → 0.83、37.46 → 1.77、163.01 → 5.51;兩兩重疊 200 框為 60200 → 40598、150.83 → 9.13;200 框全部疊在同一處為 345840 → 345840、192.55 → 55.96.降不下來者見 `rulebook.md` §8.
- **測試(元素數與等價性)**:`unit-frame-clip-scale` S1(不重疊者每層之元素數為常數,含掛載後之 DOM)、S2(以隨機之框逐點與定義比對)、S3(同組之洞兩兩不重疊).
- **測試**:`unit-frame-clip` F1(洞之幾何、四角、讓位〔非有限數以 0 計〕、框線取整之餘裕、與樣式常數同源)、F2(各層只含圖層 ≤ k、分組互不重疊、保留矩形只取相交者且為圓角、相交為外接盒之內部重疊〔四邊相切不保留〕、`frameClipLayers` 之輸入邊界與列舉順序、未回報無洞、大矩形、`frameClipExtent`〔各座標各為唯一最大者〕、`frameClipCurvePad`〔溢位不計〕)、F3(元件:`clip-path` 串接、hover 齒輪出現與消失、收合後無 `<clipPath>`、刪除展開之框即撤回回報、保留之 `<rect>` 之 `rx`/`ry`、同角讓位、click 模式與上鎖無齒輪之洞、遠處端點與極大 `curvature` 使大矩形放大、只有框回報、id 為 `_isVue`/`__ob__`/`__proto__` 之框、未回報之框之 id 為 `constructor`/`toString`/`hasOwnProperty`/`valueOf` 時無洞、選項 `true` 時第 1 層仍裁切)、F4(無階層之結構守門)、F5(z 值之相對次序);E2E-075(框頭內之點命中框頭)、E2E-078(收合鈕、框頭、齒輪之命中與真實點擊;鈕外凸於框外之點;框頭內之標籤;框身上之連線段仍命中連線;視口放大 1.5 倍並平移後鈕、框頭與框身上之連線段之命中).

### R14.7 `opt.nodesSubflowFrameCoversConns`(2026-12-10,Gitea #326;契約 §17.12)

- **規則**:布林,預設 `false`(即 R14.1～R14.6).`true` 時 `WFlowVue.routeSceneOf` 對 `routeScene` 加傳兩個輸入:`obstacleRects`(展開之框 id → 收合時之矩形:左上角 = 框之左上角,寬高 = `resolveNodeSize(宿主節點, nodeInternals, defNode)`)與 `lift: false`(`lifted` 恆空、`connsByLayer` 為輸入之陣列本身);`false` 時不傳(`routes`、`lifted`、`connsByLayer` 與 1.1.77 逐項相同).`obstacleRects` 只覆寫節點類障礙之矩形,端點與兩端矩形照舊以 `nodeRectOf`;群組收合框與外框不變;R14.6 之裁切照舊.值域只認布林(`resolveOpt` 之 kind `'bool'`;`GROUP_VALUE_CHECKS` 告知一次).
- **單一擁有者**:`resolveOpt.mjs` `OPT_SPEC.nodesSubflowFrameCoversConns`;`WFlowVue.vue` `routeSceneOf`;`sceneRouting.mjs` `routeScene` 之 `obstacleRects`、`lift`.
- **盤點**:`git grep -nE "nodesSubflowFrameCoversConns|obstacleRects|lift !== false|lift: false" -- src`(讀取該鍵者只應為 `routeSceneOf`;`obstacleRects` 只在 `routeScene` 讀).
- **測試**:`unit-scene-routing` S9(`obstacleRects` 與 `lift: false`;未給時逐項同先前,並與 1.1.77 之實作算出之 golden 逐項相同)、W9(元件:`true` 時不上移、路徑同收合時、各層陣列為場景之陣列本身;收合時之量測尺寸與宣告不同時以量測為障礙;`false` 與未給同 W4;執行期改值即重算);`unit-resolve-opt`(kind `'bool'`);`unit-subflow-component` C13(值域外告知並回退;同一實例內換值只告知一次);E2E-079(含點框身清除選取、發 `pane-click`).
### R14.8 路徑與裁切之輸出恆為有限數(2026-12-31)

- **規則**:寫入 `d`、`clip-path` 之座標不得為 `Infinity`、`NaN`(瀏覽器整段不繪製,且裁切失效會使整層連線消失).計算入口以 `dataFields.limitCoord` 把座標與長度夾在 ±`COORD_LIMIT`(1e30:瀏覽器以單精度存路徑座標,上限約 3.4 × 10³⁸,座標之和與距離亦須在此之內);一般座標原樣,路徑字串逐位不變.夾限只用於計算,不改寫宿主之資料(`parseWaypoints` 之回傳不夾).兩端皆逾上限者會夾成同一點,而出入線段於此大小不可分辨,折點因此只剩一點:`orthogonalPoints` 之結果恆至少兩點(補上迄點),`step`、`smoothstep` 之路徑不拋錯.不得於各算式之後逐一補 `isFinite` 之判斷.
- **站點全集**:`edgePath`(`limitPoint`、`pathWaypoints`:四種線型之兩端、轉折點、避障路徑;曲線之伸出量、取直長度、折線之出入段長)、`stepRouting.calculateStepPoints`(兩端、障礙;端點相對於極小矩形之比例溢位者視同查無路徑而走後備)、`subflowScene`(`frameRect`、`clipBoundOf`、`frameClipExtent`、`frameClipCurvePad`、讓位).
- **盤點**:`git grep -nE "limitCoord\(|COORD_LIMIT|limitPoint" -- src`(定義只在 `dataFields.mjs` 與 `edgePath.limitPoint`);新增輸出路徑或裁切之函式須先經此
- **已知限制**:見 `rulebook.md` §8(座標超過 1e30 者).
- **測試**:`unit-large-coords` L1～L4.

---
