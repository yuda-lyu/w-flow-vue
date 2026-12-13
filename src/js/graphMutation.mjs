/**
 * graphMutation — 圖資料之變更核心(無框架、無狀態純函式)
 *
 * 邊界(三層架構之最底層):
 * - 只處理 id 解析/去重、連帶(cascade)計算、就地套用與 change record 產出;
 * - 不碰 Vue instance、$emit、選取、拖曳 ghost、路由 cache——那些屬 WFlowVue 內之 transaction coordinator。
 * - graph = { nodes, conns } 為宿主陣列本身(1.x 維持「宿主陣列就地 mutate」模型), 每次呼叫皆重新解析,
 *   不快取任何狀態; preview 無副作用, apply 才 splice。
 *
 * 政策:
 * - id 依 elementId 之比對鍵比對(1 與 '1' 同, 契約 §16); 交回之 id 為元素之原值, 找不到者照所給之值。
 *   graph 之 nodes / conns 由呼叫端給: 預覽用有效元素(無效與重複 id 已略過, §16.2), 套用給宿主之陣列本身(就地 splice;
 *   有效元素之比對鍵在宿主陣列內唯一, 故以比對鍵找到者即該元素)。
 * - 刪除節點時參照完整性優先: 其相鄰邊一律連帶移除; 有子流程者(node.parent, 見 subflowTree)其全部子孫節點與子孫之相鄰邊一併連帶移除
 *   (不因任何欄位而排除, 亦不使整次刪除失敗; 可否刪除只由確認閘門決定)。
 * - 2026-12-09 移除 deletable(節點與連線之欄位不再有作用)與 excluded(契約 §4.4)。
 */
import { descendantIds } from './subflowTree.mjs'
import { IdMap, IdSet, hasId, uniqIds } from './elementId.mjs'

/**
 * 預覽刪除(無副作用): 解析目標、計算連帶之子孫節點與邊, 產出可供確認閘門與提交共用之 plan
 *
 * @param {Object} graph { nodes, conns }
 * @param {Object} target { nodeIds=[], connIds=[] }
 * @param {Object} [opt]
 * @param {Object} [opt.tree] 子流程之有效樹(subflowTree.buildSubflowTree; 有子流程時才給): 給定時直接指定之節點之子孫一併連帶
 * @returns {Object} plan
 *   requested: { nodeIds, connIds }        去重後之直接要求
 *   nodeIds / connIds                       將被刪除之 id(nodeIds 含連帶之子孫, connIds 含連帶之邊; 已去重)
 *   nodes / conns                           對應之圖內物件(nodes = 直接指定者(依請求之順序)在前、連帶之子孫(依圖內順序)在後; conns = 直接指定者(依請求之順序)在前、連帶者(依圖內順序)在後)
 *   cascades: [{ nodeId, connIds }]         各節點(含子孫)連帶刪除之邊(僅列「非直接指定」者)
 *   descendants: [{ nodeId, nodeIds }]      各直接指定之節點連帶刪除之子孫(僅列「非直接指定」者; 無子流程時為空陣列)
 *   notFound: { nodeIds, connIds }          直接要求但圖上不存在者
 *   empty: Boolean                          requested 為空
 */
export function previewDelete(graph, target, opt) {
    const nodes = (graph && graph.nodes) || []
    const conns = (graph && graph.conns) || []
    const tree = (opt && opt.tree) || null
    //同一請求之 1 與 '1' 只算一次(取先給者; §16.1)
    const reqNodeIds = uniqIds(target && target.nodeIds)
    const reqConnIds = uniqIds(target && target.connIds)

    const notFound = { nodeIds: [], connIds: [] }

    //nodes: 直接指定者(集合內為元素之 id 原值)
    const delNodes = []
    const delNodeIdSet = new IdSet()
    for (const id of reqNodeIds) {
        const n = nodes.find(x => hasId(x, id))
        if (!n) {
            notFound.nodeIds.push(id)
            continue
        }
        delNodes.push(n)
        delNodeIdSet.add(n.id)
    }

    //子孫: 各直接指定之節點之子孫(依直接指定之順序歸屬, 先者為準; 直接指定者不重列), 物件依圖內順序接於直接指定者之後
    const descendants = []
    if (tree && delNodeIdSet.size > 0) {
        const claimed = new IdSet()
        for (const id of [...delNodeIdSet]) {
            const own = descendantIds(tree, [id]).filter(d => !delNodeIdSet.has(d) && !claimed.has(d))
            for (const d of own) claimed.add(d)
            if (own.length > 0) descendants.push({ nodeId: id, nodeIds: own })
        }
        if (claimed.size > 0) {
            for (const n of nodes) {
                if (n && claimed.has(n.id) && !delNodeIdSet.has(n.id)) {
                    delNodes.push(n)
                    delNodeIdSet.add(n.id)
                }
            }
        }
    }

    //conns: 直接指定者
    const delConns = []
    const delConnIdSet = new IdSet()
    for (const id of reqConnIds) {
        const c = conns.find(x => hasId(x, id))
        if (!c) {
            notFound.connIds.push(id)
            continue
        }
        delConns.push(c)
        delConnIdSet.add(c.id)
    }

    //cascade: 被刪節點(含子孫)之相鄰邊(完整性優先); 依圖內順序, 去重. 端點以比對鍵比對, 歸屬之 nodeId 為節點之 id 原值
    const cascades = []
    if (delNodeIdSet.size > 0) {
        const perNode = new IdMap()
        for (const id of delNodeIdSet) perNode.set(id, [])
        for (const c of conns) {
            const hitFrom = delNodeIdSet.has(c.from)
            const hitTo = delNodeIdSet.has(c.to)
            if (!hitFrom && !hitTo) continue
            if (delConnIdSet.has(c.id)) continue //直接指定者不重列於 cascade
            delConns.push(c)
            delConnIdSet.add(c.id)
            //因果歸屬: 兩端皆被刪時歸於 from 端(單一歸屬, 避免同一邊在 cascades 內出現兩次)
            const owner = hitFrom ? c.from : c.to
            perNode.get(owner).push(c.id)
        }
        for (const [nodeId, connIds] of perNode) {
            if (connIds.length > 0) cascades.push({ nodeId, connIds })
        }
    }

    return {
        requested: { nodeIds: reqNodeIds, connIds: reqConnIds },
        nodeIds: delNodes.map(n => n.id),
        connIds: delConns.map(c => c.id),
        nodes: delNodes,
        conns: delConns,
        cascades,
        descendants,
        notFound,
        empty: reqNodeIds.length === 0 && reqConnIds.length === 0,
    }
}

/**
 * 就地套用刪除: 以 id 重新解析(不信任 preview 當下之物件參照), 自宿主陣列 splice 移除
 *
 * @param {Object} graph { nodes, conns }
 * @param {Object} plan { nodeIds, connIds }(connIds 須已含連帶邊, 本函式不再計算 cascade)
 * @returns {Object} { nodes, conns } 實際被移除之物件(依 plan 之 id 順序; 不存在者略過)
 */
export function applyDelete(graph, plan) {
    const nodes = (graph && graph.nodes) || []
    const conns = (graph && graph.conns) || []
    const removedNodes = []
    const removedConns = []
    for (const id of uniqIds(plan && plan.nodeIds)) {
        const idx = nodes.findIndex(n => hasId(n, id))
        if (idx === -1) continue
        removedNodes.push(nodes[idx])
        nodes.splice(idx, 1)
    }
    for (const id of uniqIds(plan && plan.connIds)) {
        const idx = conns.findIndex(c => hasId(c, id))
        if (idx === -1) continue
        removedConns.push(conns[idx])
        conns.splice(idx, 1)
    }
    return { nodes: removedNodes, conns: removedConns }
}

/**
 * 刪除後就地清理群組之 nodeIds(契約 §15.7, 業主裁示 D3): 自各群組之 nodeIds 移除被刪之節點 id(重複者一併移除),
 * 群組本身不移除(無節點之群組依 §15.2 不繪製). 只動陣列內容(splice), 不換陣列物件.
 * @param {Array} groups opt.groups
 * @param {Array} deletedNodeIds 實際被刪之節點 id
 * @returns {Array<{id:any, nodeIds:Array}>} 有變動之群組(依 groups 之順序)與其被移除之 id(依原本在 nodeIds 之順序)
 */
export function cleanGroupNodeIds(groups, deletedNodeIds) {
    const out = []
    if (!Array.isArray(groups) || !deletedNodeIds || deletedNodeIds.length === 0) return out
    //以比對鍵比對(§16): nodeIds 內寫 1 者亦清 id 為 '1' 之被刪節點; 移除之紀錄照 nodeIds 內之寫法
    const del = new IdSet(deletedNodeIds)
    //先記錄全部群組之移除, 再移除: 多個群組共用同一個 nodeIds 陣列時, 各群組皆依其原本內容列出(與群組之順序無關)
    const arrays = new Set()
    for (const g of groups) {
        if (!g || typeof g !== 'object' || !Array.isArray(g.nodeIds)) continue
        const ids = g.nodeIds
        const removed = []
        for (let i = 0; i < ids.length; i++) {
            if (del.has(ids[i])) removed.push(ids[i])
        }
        if (removed.length === 0) continue
        arrays.add(ids)
        out.push({ id: g.id, nodeIds: removed })
    }
    for (const ids of arrays) {
        for (let i = ids.length - 1; i >= 0; i--) {
            if (del.has(ids[i])) ids.splice(i, 1)
        }
    }
    return out
}

/**
 * 深複製快照(與內部狀態脫鉤): 事件為歷史紀錄, 不得因後續畫布變動而失真, 亦防宿主改動事件物件汙染內部。
 * 採 JSON 往返(與 getFlowData 同策略): 函式/undefined 欄位不保留。
 * 資料含循環參照或 BigInt 時 JSON 往返會拋錯(原訊息只說「Converting circular structure」, 看不出是哪個方法、哪份資料):
 * 改拋明確之訊息, 指出是哪個方法(what)複製哪份資料失敗與原因; 訊息為固定詞彙, 不含資料內容或原錯誤之文字。
 * @param {*} v 欲複製之資料
 * @param {string} [what] 呼叫之方法或事件名(出現於錯誤訊息; 未給為 'snapshotDeep')
 */
export function snapshotDeep(v, what) {
    try {
        return JSON.parse(JSON.stringify(v))
    }
    catch (err) {
        const w = (typeof what === 'string' && what !== '') ? what : 'snapshotDeep'
        throw new Error(`${w}: cannot copy the data as JSON (it contains a circular reference or a BigInt); remove it from nodes / conns before calling`)
    }
}
