/**
 * 元素 popup 狀態機(NodeWrapper / EdgeWrapper 共用): 資訊/設定 popup 互斥、複選模式關閉、開啟閘門、
 * 設定入口三模式(hover 齒輪 / click / dblclick 直接開)、dblclick 模式之資訊 popup 延後開啟。
 * 判準本體在 js/popupPolicy.mjs(純函式); 本 mixin 只接 data / watch / 生命週期。
 *
 * 使用元件須提供:
 *   props: settingsTrigger, settingsEnabled, locked, infoEnabled(資訊 popup 開關, 預設 true)
 *   computed settingsInteractive(): 元素可互動旗標(節點 draggable / 連線非代理; 連線不綁 elementsSelectable, §17.9)
 *   computed settingsPopupDirection(): 設定 popup 之開啟方向(節點 node.popupDirection → defNode; 連線 conn.popupDirection → defConn)
 *   method emitActivate(event): 發 *-activate(直接開設定時該元素成為唯一 active)
 */
import { INFO_POPUP_DEFER_MS } from '../../js/defaults.mjs'
import { gearVisible, canOpenPopup, canOpenSettings, infoOpenPlan, settingsPopupLayoutAt } from '../../js/popupPolicy.mjs'

export default {
    inject: {
        //複選鍵是否生效: getter注入而非prop——只被事件handler讀取, 不進渲染面, 按/放複選鍵時不觸發重渲染
        getMultiSelectActive: { default: () => () => false },
        //popup 可否開啟(overlay 規則 §6): 複選模式或任何手勢進行中一律拒開(含公開 API 之程式化開啟)
        getCanOpenPopup: { default: () => () => true },
    },
    data() {
        return {
            hovered: false,
            infoPopupShow: false,
            infoPopupEditable: true,
            settingsPopupShow: false,
            //設定 popup 開啟當下之方向(開啟期間凍結, 關閉即清空; 見 popupLayout)
            settingsPopupOpenedDirection: null,
        }
    },
    computed: {
        //複選模式(反應式讀取注入getter): 供watcher清popup與各開啟入口gating
        multiSelectActive() {
            return this.getMultiSelectActive()
        },
        gearVisible() {
            return gearVisible(this.settingsTrigger, this.hovered)
        },
        //設定 popup 之開啟方向 → 錨點(齒輪)所在角 + WPopup placement(popupPolicy.settingsPopupLayout; 節點與連線同一規則)。
        //popup 開啟期間凍結於開啟當下之方向: WPopup 只在開啟時以 placement 建立定位, 期間在表單改方向若即時移動錨點,
        //後續之重新定位會以舊 placement 對新錨點, 彈窗即疊到元素上; 故新方向於下次開啟生效
        //節點之 opt.nodesSettingsCorner 為四角之一時齒輪固定在該角(popupPolicy.settingsPopupLayoutAt); 連線無此 prop, 同原行為
        popupLayout() {
            return settingsPopupLayoutAt(this.settingsPopupOpenedDirection || this.settingsPopupDirection, this.settingsCorner)
        },
    },
    watch: {
        //資訊/設定 popup 互斥; 開啟當下凍結方向、關閉即解凍(見 popupLayout)
        settingsPopupShow(val) {
            if (val) this.infoPopupShow = false
            this.settingsPopupOpenedDirection = val ? (this.settingsPopupDirection || null) : null
        },
        infoPopupShow(val) {
            if (val) this.settingsPopupShow = false
        },
        //複選模式引擎時關閉已開之popup(進入模式=畫面收束為純選取操作; 開啟入口另有各自gating, 本watcher只清理既有狀態)
        multiSelectActive(val) {
            if (val) {
                this.infoPopupShow = false
                this.settingsPopupShow = false
            }
        },
        //資訊 popup 開關於執行期改為 false: 關閉已開之資訊 popup, 並取消延後開啟(dblclick 模式之計時器)——
        //否則開關改變前已排定之延後開啟於期滿時照開, 已開者亦留在畫面上
        infoEnabled(val) {
            if (val === false) {
                this.cancelPendingInfo()
                this.infoPopupShow = false
            }
        },
    },
    beforeDestroy() {
        this.cancelPendingInfo()
        //銷毀後不再排程還原(mixin 之鉤子先於元件自身之鉤子執行, 後者收尾手勢時即不再起計時器)
        this._popupReleaseOff = true
        clearTimeout(this._popupReleaseTimer)
    },
    methods: {
        //本元素之手勢(拖曳、縮放、標籤位移)期間暫停資訊 popup 之開關(放開後之 click 不得開 popup); 重複呼叫無妨
        holdInfoPopup() {
            this._popupHeld = true
            this.infoPopupEditable = false
        },
        //手勢結束後還原: 不論以何種方式結束(放開、失焦、取消、上鎖、場景改變、被新手勢取代)一律呼叫, 否則資訊 popup 自此開不了也關不掉。
        //延後一個計時器: 放開隨後之 click 仍屬該次手勢; 到期時已有新手勢暫停者不還原(由該手勢自己之結束還原)
        releaseInfoPopup() {
            if (!this._popupHeld) return
            this._popupHeld = false
            if (this._popupReleaseOff) return
            clearTimeout(this._popupReleaseTimer)
            this._popupReleaseTimer = setTimeout(() => {
                if (!this._popupHeld) this.infoPopupEditable = true
            }, 0)
        },
        canOpenPopup() {
            return canOpenPopup({ multiSelectActive: this.getMultiSelectActive(), hostCanOpen: this.getCanOpenPopup() })
        },
        canOpenSettings() {
            return canOpenSettings({ interactive: this.settingsInteractive, locked: this.locked, settingsEnabled: this.settingsEnabled, popupOpen: this.canOpenPopup() })
        },
        //資訊popup之開關請求由本元件裁決(WPopup之isolated為預設false, 故trigger點擊只是$emit請求, 實際狀態由v-model擁有者決定)
        //why: 關閉請求一律放行, 且不可改用editable抑制——editable會連evHide與外部點擊關閉一併擋掉, 使已開之popup關不掉
        onInfoPopupInput(val) {
            if (!val) {
                this.infoPopupShow = false
                return
            }
            this.requestInfoPopup()
        },
        //資訊 popup 開啟請求(popupPolicy.infoOpenPlan): reject / yield / defer / open
        //infoEnabled(opt.nodesInfoPopupEnabled / connsInfoPopupEnabled)為 false 時一律不開(點擊之選取與事件不受影響)
        requestInfoPopup() {
            if (this.infoEnabled === false) return
            const plan = infoOpenPlan({ trigger: this.settingsTrigger, settingsAllowed: this.canOpenSettings(), popupOpen: this.canOpenPopup() })
            if (plan === 'open') this.infoPopupShow = true
            else if (plan === 'defer') this.deferInfoPopup()
        },
        deferInfoPopup() {
            this.cancelPendingInfo()
            this._infoTimer = setTimeout(() => {
                this._infoTimer = null
                if (this.canOpenPopup()) this.infoPopupShow = true
            }, INFO_POPUP_DEFER_MS)
        },
        cancelPendingInfo() {
            if (this._infoTimer) {
                clearTimeout(this._infoTimer)
                this._infoTimer = null
            }
        },
        //設定popup之開關同樣由本元件裁決(拒開條件同上; 關閉請求一律放行)
        onSettingsPopupInput(val) {
            if (val && !this.canOpenPopup()) return
            this.settingsPopupShow = val
        },
        //click/dblclick 模式之直接開啟: 同閘門, 並如點齒輪般使本元素成為唯一 active
        openSettingsPopup(event) {
            if (!this.canOpenSettings()) return
            this.settingsPopupShow = true
            this.emitActivate(event)
        },
        //宿主API入口同樣gating: 程式化開啟於複選/手勢中亦拒絕(回傳false供呼叫端判斷)
        openInfoPopup() {
            if (this.infoEnabled === false || !this.canOpenPopup()) return false
            this.infoPopupShow = true
            return true
        },
        //關閉本元素全部 popup(手勢啟動時由 WFlowVue.closeAllPopups 統一呼叫: 把手/四角之 mousedown 帶 .stop,
        //WPopup 掛在 window 之互斥關閉收不到, 實測 A 之資訊 popup 於自 B 把手拉線/縮放 B 期間整段不關)
        closePopups() {
            this.infoPopupShow = false
            this.settingsPopupShow = false
        },
    },
}
