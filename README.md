English | [繁體中文](README.zh-TW.md)

# BnB Ops Kit — Open-Source B&B Operations & LINE AI Concierge

## Why & Highlights ／ 推廣重點

> **Let AI draft your guest replies, never let it send an unchecked promise.**<br>
> **讓 AI 幫你擬回覆，但絕不讓它亂答應客人。**

Small guesthouses answer the same messages all day, and one wrong price or availability claim costs real money.<br>
小民宿整天回一樣的訊息，房價或空房講錯一次就是真金白銀。

- **A single fail-closed sending gate with owner approval**<br>單一發送閘門、預設停發、業主核准
- **Shadow ledger prevents double replies**<br>影子帳本避免重複回覆
- **Read-only booking sync and housekeeping dispatch**<br>唯讀訂單同步與清潔派工
- **Self-hosted on Cloudflare Workers + D1, synthetic data included**<br>自架在 Cloudflare Workers + D1，附合成範例資料

## Quickstart

```bash
git clone https://github.com/TWilightStudio-AI/bnb-ops-kit.git
cd bnb-ops-kit/worker
npm install
npm run typecheck && npm test
```

That verifies the Worker offline. Deploying needs your own Cloudflare and LINE credentials; see Configuration.

---

## Full documentation

An open-source, self-hostable operations hub designed for small guesthouses, villas, and bed-and-breakfasts (民宿). It connects **LINE Official Account** customer messaging, **human-in-the-loop AI reply drafting**, **PMS booking synchronization** (e.g. OwlNest), **cleaning dispatches**, **shadow-ledger freshness checks**, and **operational alerts** around a single source of truth.

> **Design Philosophy:** Never let an AI bot silently send unverified promises or duplicate replies to guests. The Worker acts as the single sending gate (fail-closed pause, allowlist, freshness verification, and owner approval console), while local bridges only draft text and sync data.

---

## Architecture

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

---

## Repository Layout

| Path | Description |
|---|---|
| `worker/` | Cloudflare Worker (Hono + TypeScript) + D1 SQL migrations (`migrations/`) + Vitest test suite (`test/`). Core webhook, owner approval console, calendar, bookings, cleaning dispatch, and notification engine. |
| `bridges/agent_bridge/` | Pull-based AI drafting bridge (`poller.py`) with atomic file lock, circuit breaker, knowledge compilation, and cross-platform `secret_loader.py` (reads env vars or local secret files). |
| `bridges/ai_poller/` | Ephemeral CLI-based reply drafter (`ai_poller.py`, `model_process.py`, `reply.schema.json`) enforcing JSON schema output and payment red-line guards. |
| `booking_sync/` | Read-only PMS (OwlNest) order collector (`owlnest_client.py`), verified XLSX builder (`build_xlsx.py`), and gated uploader (`sync_orders.py`). Enforces GET-only HTTP sessions and blocks upload on unmapped fields. |
| `patrol/` | Local-first LINE OA shadow ledger (`line_local_store.py`), bounded CDP helper (`line_cdp.py`), login tab guard (`line_tab_guard.py`), and Worker shadow importer (`shadow_import.mjs`). Prevents double replies when staff answer directly on mobile. |
| `notify/` | Cross-platform operational alert dispatcher (`notify.py`, `notify.ps1`) supporting Telegram, ntfy, and generic webhooks via environment variables. |
| `knowledge/` | Canonical B&B knowledge-base template for **Example B&B** (`00_core_rules.md` through `05_faq_template.md`, `knowledge.example.json`) plus SHA-256 sync verification (`check_fingerprints.py`). |
| `ops/` | Online read-only SQLite hot backup (`sqlite_online_backup.py`) and pre-publish privacy/secret scanner (`secret_scan.py`). |

---

## Installation

### Prerequisites
- **Node.js 20+** (for `worker/` and `patrol/shadow_import.mjs`)
- **Python 3.11+** (for `bridges/`, `booking_sync/`, `patrol/`, `notify/`, `ops/`)
- Optional: **Cloudflare account + Wrangler CLI** (for deploying `worker/` to Cloudflare Workers & D1)

### 1. Install Worker dependencies
```bash
cd worker
npm install
```

### 2. Install Python dependencies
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

---

## Configuration

1. Copy the template files and fill in your own values (never commit real secrets or guest data):
   ```bash
   cp .env.example .env
   cp config.example.yaml config.yaml
   cp worker/wrangler.example.jsonc worker/wrangler.jsonc
   cp bridges/agent_bridge/config.example.json bridges/agent_bridge/config.json
   cp bridges/ai_poller/config.example.json bridges/ai_poller/config.json
   ```
2. Edit `worker/wrangler.jsonc` with your own Cloudflare D1 `database_name` and `database_id`.
3. Customize your property inventory, addresses, bank account hint, and phone in:
   - `worker/src/inventory.ts` (buildings & room counts)
   - `worker/src/notifications.ts` (check-in / payment reminder templates)
   - `worker/src/cleaningTemplates.ts` (housekeeping fee templates)
   - `knowledge/*.md` (your property's real rate card, operating policies, and FAQ)
4. Upload secrets to Cloudflare Workers (never put secrets in `wrangler.jsonc`):
   ```bash
   cd worker
   npx wrangler secret put LINE_CHANNEL_SECRET
   npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
   npx wrangler secret put ADMIN_API_TOKEN
   npx wrangler secret put BNB_BRIDGE_TOKEN
   npx wrangler secret put PMS_IMPORT_TOKEN
   ```

---

## Running

### Cloudflare Worker (local dev or cloud deploy)
```bash
cd worker
# Apply D1 migrations locally
npx wrangler d1 migrations apply bnb-ops-db --local
# Start local development server
npm run dev
# Deploy to Cloudflare
npm run deploy
```

### AI Drafting Bridge
```bash
# Compile knowledge base and run one poll cycle
export BNB_BRIDGE_TOKEN="<your-bridge-token>"
python bridges/agent_bridge/poller.py --build-knowledge
python bridges/agent_bridge/poller.py --once
```

### PMS Booking Sync (dry-run by default; requires `--upload` to push)
```bash
export PMS_HOTEL_ID="1000"
export PMS_IMPORT_TOKEN="<your-import-token>"
python booking_sync/sync_orders.py
```

### Operational Alerts
```bash
python notify/notify.py --level urgent --message "Worker health check failed" --dry-run
```

### Online SQLite Backup & Privacy Scan
```bash
python ops/sqlite_online_backup.py --source ./data/line/line_local.sqlite3 --dest ./backup/line_backup.sqlite3
python ops/secret_scan.py .
```

---

## Testing

All suites run offline with synthetic fixtures and never touch live LINE or PMS endpoints:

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

---

## Limitations & Safety Boundaries

- **Single-property focus:** Designed for one small B&B / guesthouse (1–10 villas/rooms). Multi-tenant SaaS isolation is intentionally out of scope.
- **Human-in-the-loop by default:** Auto-reply is paused (`fail-closed`) unless explicitly enabled and allowlisted. High-risk topics (availability claims, discounts, payment confirmation, door lock codes, cancellations/refunds) are enforced as hard red lines.
- **PMS integration relies on authenticated read-only endpoints:** OwlNest does not provide a public webhook API; `booking_sync/` uses a read-only GET client with strict schema validation and quarantines any export with unmapped codes.
- **LINE OA shadow scan uses an existing CDP browser session:** Because LINE Official Account Manager and LINE Messaging API use different internal user IDs, preventing double-replies when staff reply manually requires matching messages in the shadow ledger.
- **No real secrets or guest data included:** All IDs, room configs, addresses, bank accounts, phone numbers, and knowledge files in this repository are synthetic examples (`Example B&B` / `192.0.2.x`).

---

## License

Released under the [MIT License](./LICENSE).
