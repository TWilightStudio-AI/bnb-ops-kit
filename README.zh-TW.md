[English](README.md) | 繁體中文

# BnB Ops Kit — Open-Source B&B Operations & LINE AI Concierge

## 推廣重點 ／ Why & Highlights

> **讓 AI 幫你擬回覆，但絕不讓它亂答應客人。**<br>
> **Let AI draft your guest replies, never let it send an unchecked promise.**

小民宿整天回一樣的訊息，房價或空房講錯一次就是真金白銀。<br>
Small guesthouses answer the same messages all day, and one wrong price or availability claim costs real money.

- **單一發送閘門、預設停發、業主核准**<br>A single fail-closed sending gate with owner approval
- **影子帳本避免重複回覆**<br>Shadow ledger prevents double replies
- **唯讀訂單同步與清潔派工**<br>Read-only booking sync and housekeeping dispatch
- **自架在 Cloudflare Workers + D1，附合成範例資料**<br>Self-hosted on Cloudflare Workers + D1, synthetic data included

## 快速上手

```bash
git clone https://github.com/TWilightStudio-AI/bnb-ops-kit.git
cd bnb-ops-kit/worker
npm install
npm run typecheck && npm test
```

這只是離線驗證 Worker；部署需要你自己的 Cloudflare 與 LINE 憑證，見「設定」。

---

## 完整說明

一套開源、可自架的營運中台，給小型民宿、包棟別墅與 B&B。它把 **LINE 官方帳號** 客服訊息、**真人把關的 AI 回覆草稿**、**訂房系統（PMS）訂單同步**（如 OwlNest）、**清潔派工**、**影子帳本新鮮度檢查** 與 **維運告警** 接到同一份正本資料上。

> **設計理念：** 絕不讓 AI 機器人默默送出未經查證的承諾或重複回覆客人。Worker 是唯一的發送閘門（fail-closed 停發、白名單、新鮮度驗證、業主核准後台），本地橋接器只擬草稿與同步資料。

## 核心設計原則

1. **發送權單一守門（Fail-Closed）**：所有對外發送都由 `worker/` 統一控管，內建停機總閘、白名單、新鮮度檢查與五道紅線護欄（不亂報空房、不自創折扣、不自行確認匯款、不提前發門鎖密碼、取消退款轉人工）。本地橋接器只產草稿，不直接碰 LINE 發送 API。
2. **防止重複回覆**：民宿業主常在手機 LINE OA 直接回覆客人。`patrol/` 會把 LINE 後台訊息同步到本地影子帳本，發送前自動比對該題是否已被人工或平台自動回應。
3. **知識庫裁決優先序**：房價表 > 現行營運規則 > 匯款確認規則 > 標準問答庫 > 口吻與紅線，搭配 `check_fingerprints.py` 確認線上與本地一致。
4. **跨平台零硬編碼憑證**：金鑰與設定由環境變數（`.env`）或 Cloudflare Worker Secrets 讀取，不依賴特定作業系統的加密機制，也不含任何真實民宿資料。

上線順序：複製各範本填入自己的資料 → 改寫 `knowledge/` 與房型／通知／清潔範本 → 在 `worker/` 跑 `npm install && npm run typecheck && npm test` → `npx wrangler d1 migrations apply` 與 `npm run deploy` → 啟動 `bridges/` 與 `booking_sync/`，開自動回覆前先用測試帳號完整驗收。

## 架構

```text
                       +-----------------------------------------------+
  LINE Guests  ------->|  Cloudflare Worker (Hono + TypeScript + D1)   |
  Owner Console <----->|  worker/                                      |
                       |  - LINE webhook & signature verification      |
                       |  - Fail-closed reply gate & approval queue    |
                       |  - Bookings, calendar, availability, cleaning |
                       |  - Check-in reminders & notification log      |
                       +------+----------------------+-----------------+
                              | Pull (outbound only) | Import / Shadow Sync
        +---------------------+-------+      +-------+---------------------+
        v                             v      v                             v
+-----------------------+   +-----------------------+   +-----------------------+
| bridges/              |   | booking_sync/         |   | patrol/               |
| - agent_bridge/       |   | - Read-only PMS sync  |   | - LINE OA tab guard   |
| - ai_poller/          |   | - Order -> XLSX check |   | - Local SQLite ledger |
| Pulls pending msgs,   |   | - Safe upload gate    |   | - Shadow import to D1 |
| compiles knowledge/,  |   +-----------------------+   +-----------------------+
| submits drafts only   |
+-----------------------+   +-----------------------+   +-----------------------+
                            | notify/               |   | ops/                  |
                            | - Telegram / ntfy /   |   | - Online SQLite backup|
                            |   Webhook alerts      |   | - Pre-publish scanner |
                            +-----------------------+   +-----------------------+
```

## 專案結構

| 路徑 | 說明 |
|---|---|
| `worker/` | Cloudflare Worker（Hono + TypeScript）＋ D1 SQL 遷移（`migrations/`）＋ Vitest 測試（`test/`）。核心 webhook、業主核准後台、行事曆、訂單、清潔派工與通知引擎。 |
| `bridges/agent_bridge/` | 拉取式 AI 擬稿橋接（`poller.py`），含原子檔案鎖、熔斷器、知識庫編譯與跨平台 `secret_loader.py`（讀環境變數或本機密鑰檔）。 |
| `bridges/ai_poller/` | 以一次性 CLI 擬回覆（`ai_poller.py`、`model_process.py`、`reply.schema.json`），強制 JSON schema 輸出與付款紅線護欄。 |
| `booking_sync/` | 唯讀 PMS（OwlNest）訂單收集器（`owlnest_client.py`）、經驗證的 XLSX 產生器（`build_xlsx.py`）與有閘門的上傳器（`sync_orders.py`）。只用 GET，遇到未對應欄位就擋下上傳。 |
| `patrol/` | 本機優先的 LINE OA 影子帳本（`line_local_store.py`）、受限的 CDP 輔助（`line_cdp.py`）、登入分頁守衛（`line_tab_guard.py`）與 Worker 影子匯入器（`shadow_import.mjs`）。店員直接用手機回覆時避免重複回覆。 |
| `notify/` | 跨平台告警派送（`notify.py`、`notify.ps1`），透過環境變數支援 Telegram、ntfy 與一般 webhook。 |
| `knowledge/` | **Example B&B** 的知識庫範本（`00_core_rules.md` 到 `05_faq_template.md`、`knowledge.example.json`）與 SHA-256 同步驗證（`check_fingerprints.py`）。 |
| `ops/` | 唯讀線上 SQLite 熱備份（`sqlite_online_backup.py`）與發佈前隱私／密鑰掃描器（`secret_scan.py`）。 |

## 安裝

### 前置需求
- **Node.js 20+**（`worker/` 與 `patrol/shadow_import.mjs`）
- **Python 3.11+**（`bridges/`、`booking_sync/`、`patrol/`、`notify/`、`ops/`）
- 選配：**Cloudflare 帳號＋Wrangler CLI**（把 `worker/` 部署到 Cloudflare Workers 與 D1）

### 1. 安裝 Worker 相依套件
```bash
cd worker
npm install
```

### 2. 安裝 Python 相依套件
```bash
python -m venv .venv
# Linux / macOS:
source .venv/bin/activate
# Windows PowerShell:
# .\.venv\Scripts\Activate.ps1

pip install requests openpyxl pytest pyyaml
# Optional (only needed if using browser CDP or Playwright PMS auth):
# pip install websocket-client playwright
```

## 設定

1. 複製範本檔並填入你自己的值（絕不要提交真實密鑰或房客資料）：
   ```bash
   cp .env.example .env
   cp config.example.yaml config.yaml
   cp worker/wrangler.example.jsonc worker/wrangler.jsonc
   cp bridges/agent_bridge/config.example.json bridges/agent_bridge/config.json
   cp bridges/ai_poller/config.example.json bridges/ai_poller/config.json
   ```
2. 在 `worker/wrangler.jsonc` 填入你的 Cloudflare D1 `database_name` 與 `database_id`。
3. 在下列檔案改成你的房源、地址、匯款帳號提示與電話：
   - `worker/src/inventory.ts`（館別與房數）
   - `worker/src/notifications.ts`（入住／付款提醒範本）
   - `worker/src/cleaningTemplates.ts`（房務費用範本）
   - `knowledge/*.md`（你的實際房價表、營運規定與常見問答）
4. 把密鑰上傳到 Cloudflare Workers（絕不寫進 `wrangler.jsonc`）：
   ```bash
   cd worker
   npx wrangler secret put LINE_CHANNEL_SECRET
   npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
   npx wrangler secret put ADMIN_API_TOKEN
   npx wrangler secret put BNB_BRIDGE_TOKEN
   npx wrangler secret put PMS_IMPORT_TOKEN
   ```

## 執行

### Cloudflare Worker（本機開發或雲端部署）
```bash
cd worker
# Apply D1 migrations locally
npx wrangler d1 migrations apply bnb-ops-db --local
# Start local development server
npm run dev
# Deploy to Cloudflare
npm run deploy
```

### AI 擬稿橋接
```bash
# Compile knowledge base and run one poll cycle
export BNB_BRIDGE_TOKEN="<your-bridge-token>"
python bridges/agent_bridge/poller.py --build-knowledge
python bridges/agent_bridge/poller.py --once
```

### PMS 訂單同步（預設試跑；要加 `--upload` 才會推送）
```bash
export PMS_HOTEL_ID="1000"
export PMS_IMPORT_TOKEN="<your-import-token>"
python booking_sync/sync_orders.py
```

### 維運告警
```bash
python notify/notify.py --level urgent --message "Worker health check failed" --dry-run
```

### 線上 SQLite 備份與隱私掃描
```bash
python ops/sqlite_online_backup.py --source ./data/line/line_local.sqlite3 --dest ./backup/line_backup.sqlite3
python ops/secret_scan.py .
```

## 測試

所有測試都用合成資料離線執行，絕不碰真實的 LINE 或 PMS 端點：

```bash
# 1. Worker TypeScript typecheck & Vitest suite
cd worker
npm run typecheck
npm test

# 2. Shadow-ledger importer tests (Node built-in test runner)
cd ../patrol
node --test test_shadow_import.mjs

# 3. Python test suites
cd ..
pytest bridges/agent_bridge/test_poller.py \
       bridges/ai_poller/test_reply_guards.py \
       bridges/ai_poller/test_model_process.py \
       booking_sync/test_sync.py \
       patrol/test_line_cdp.py \
       patrol/test_line_local_store.py \
       patrol/test_line_tab_guard.py \
       notify/test_notify.py \
       ops/test_sqlite_online_backup.py
```

## 限制與安全邊界

- **聚焦單一業者：** 為一間小型民宿（1–10 棟／房）設計，刻意不做多租戶 SaaS 隔離。
- **預設真人把關：** 自動回覆預設停發（`fail-closed`），除非明確啟用並列入白名單。高風險主題（空房宣稱、折扣、付款確認、門鎖密碼、取消退款）以紅線強制擋下。
- **PMS 整合依賴需登入的唯讀端點：** OwlNest 沒有公開 webhook API；`booking_sync/` 用嚴格 schema 驗證的唯讀 GET 客戶端，含未對應代碼的匯出會被隔離。
- **LINE OA 影子掃描使用既有的 CDP 瀏覽器工作階段：** LINE 官方帳號管理後台與 Messaging API 的內部使用者 ID 不同，要防止店員手動回覆後重複回覆，必須在影子帳本比對訊息。
- **不含真實密鑰或房客資料：** 所有 ID、房型、地址、帳號、電話與知識庫檔案都是合成範例（`Example B&B`／`192.0.2.x`）。

## 授權

以 [MIT License](./LICENSE) 釋出。
