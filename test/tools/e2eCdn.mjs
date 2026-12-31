//e2e 測試不連 CDN 之橋接檔(規則帳本 R-CDN-01; 排程第 632 項)。
//
//問題: 頁面(public/index.html)載入時自 CDN／github.io 取 CSS 與腳本, 使 e2e 受外網穩定度影響, 且測到之內容隨上游改版而飄。
//作法(不改 public/index.html 與 src, 產品行為不變): 以共用庫 w-package-tools-e2e 之 createCdnLocal 建立本行程唯一之實例 cdn,
//  - 清單 test/tools/cdn.manifest.json(入版控): 兩個釘版之 CSS(fontawesome@6.4.2、@mdi/font@7.4.47)及其相對引用之字型, 含網址、sha256、大小;
//    由 test/tools/cdn.roots.json 經 w-package-tools-e2e 之 tools/genCdnManifest.mjs 產生(命令見規則帳本 R-CDN-01);
//  - 快取 test/_cache/cdn(內容定址, 不入版控、不入包): 首次須能連 CDN 下載並以 sha256 校驗, 之後離線可跑; 環境變數 W_CDN_OFFLINE=1 強制離線(缺檔即拋錯);
//  - 未釘版之兩個腳本(lodash 與 github.io 之 wsemi)內容可變, 以 sha256 釘選會於上游變動時拒收; e2e 之頁面不使用其全域(App 與元件皆以 ESM 匯入並打包),
//    故以空腳本供應(共用庫之 opt.stubs: 0 位元組之內容, 不下載), 頁面不連外、不依賴可變內容, 也不放行;
//  - 清單外之外部請求一律中止並記錄違規, 由 runner 於每個 case 前後以 violationMark／assertNoViolation 使該 case 失敗;
//    回送位址(dev server 本身、webpack HMR 之 WebSocket)由共用庫預設放行。
//掛路由之接線(2026-12-31 起, 排程第 1438 項; 原為本檔自寫之啟動後鉤子與空腳本預置): 本檔載入時於模組頂層呼叫共用庫之 cdn.install({ wpw })(全 repo 恰一處),
//由它以 w-playwright 之啟動後鉤子(wpw.onBrowserCreated)於 wpw.launchChromium 回傳前掛上並斷言已掛, 故單一啟動出口 test/tools/e2eLaunch.mjs 之 launchE2eBrowser
//不自行掛路由, 只斷言已掛(cdn.isRouted)。鉤子與 wpw.setBrowserTypeForTest(替換)正交, 自設替身時仍生效;
//掛失敗時由 w-playwright 先關閉該 browser(免瀏覽器子行程使 node 不結束)再以 E_LAUNCH_HOOK 拒絕啟動, 原錯誤交啟動呼叫之 funLog('hook-error')。
import path from 'path'
import { fileURLToPath } from 'url'
import wpw from 'w-playwright'
import createCdnLocal from 'w-package-tools-e2e/src/createCdnLocal.mjs'

const __dir = path.dirname(fileURLToPath(import.meta.url))

//清單與快取之位置以檔案位置定位(不隨 process.cwd()), 使各行程共用同一快取與鎖
const MANIFEST_PATH = path.resolve(__dir, 'cdn.manifest.json')
const CACHE_DIR = path.resolve(__dir, '..', '_cache', 'cdn')

//以空腳本供應之網址(內容可變、未釘版, 且 e2e 之頁面不使用其全域); 不得列入 cdn.manifest.json(清單由產生器依實際下載內容釘選, 與空腳本矛盾)
const STUB_URLS = [
    'https://cdn.jsdelivr.net/npm/lodash/lodash.min.js',
    'https://yuda-lyu.github.io/wsemi/dist/wsemi.umd.js',
]

//本行程唯一之實例; allowLoopback 用預設(true): 頁面由本機 dev server 提供, webpack HMR 之 WebSocket 亦走回送位址
const cdn = createCdnLocal({ manifest: MANIFEST_PATH, stubs: STUB_URLS, cacheDir: CACHE_DIR })

//載入本檔即安裝(不還原: 本行程之全部 wpw.launchChromium 啟動皆須掛路由); 啟動出口以 import 本檔之 cdn 確保安裝先於啟動
//failOnClose 為 false: 違規不於 browser.close() 時拋出(會中斷 runner 之 finally 與其後各 case), 改由 runner 於每個 case 前後以 cdn.violationMark／cdn.assertNoViolation 斷言
cdn.install({ wpw, failOnClose: false })

/**
 * 取得清單內之全部檔案(已備妥且校驗相符者不連網; 離線缺檔即拋 E_CDN_OFFLINE_MISSING); 本行程只做一次
 * e2e 為單檔直跑(非 mocha), 無 hook 時限; 取得之時限由共用庫之下載預算約束(cdn.timeouts)
 */
async function ensureE2eCdn() {
    await cdn.ensure()
}

export { cdn, ensureE2eCdn, MANIFEST_PATH, CACHE_DIR, STUB_URLS }
