# CLAUDE.md — AI Assistant Guide for whatsapp-sheets-dealflow

This file provides context and conventions for AI assistants (Claude, Copilot, etc.) working on this codebase.

---

## Project Overview

**WhatsApp → Google Sheets Deal Flow Bot**

A Node.js application that connects WhatsApp Web to Google Sheets, enabling sales pipeline management through WhatsApp messages. Users send text commands to a WhatsApp number, and the bot reads/writes to a designated Google Sheet.

| Attribute | Value |
|-----------|-------|
| Language | JavaScript (Node.js ≥ 18) |
| Entry point | `src/index.js` |
| Runtime | `node src/index.js` (production), `nodemon` (dev) |
| Configuration | `.env` file (see `.env.example`) |
| Backend storage | Google Sheets via Service Account |
| WhatsApp layer | `whatsapp-web.js` (Puppeteer-based) |

---

## Repository Structure

```
/
├── src/
│   ├── index.js       # WhatsApp client initialization & message routing
│   ├── sheets.js      # Google Sheets API CRUD operations
│   └── commands.js    # Command parsing logic & message formatting
├── scripts/
│   └── setup-sheet.js # One-time script: writes header row to the Sheet
├── .env.example       # Required environment variables (template)
├── Dockerfile         # Container build for GCP Compute Engine deployment
├── package.json       # Dependencies and npm scripts
└── README.md          # End-user setup and usage documentation
```

---

## Source Code Responsibilities

### `src/index.js` — Entry point
- Validates required env vars at startup (`SPREADSHEET_ID`, `AUTHORIZED_NUMBER`)
- Initializes `whatsapp-web.js` client with `LocalAuth` session strategy
- Passes Puppeteer flags required inside Docker (`--no-sandbox`, `--disable-gpu`, etc.)
- Emits a QR code to stdout for first-time WhatsApp authentication
- Filters all incoming messages to only the configured `AUTHORIZED_NUMBER`
- Rejects group messages (`msg.isGroupMsg`)
- Delegates each message to `handleCommand()` (from `commands.js`) and replies with the result
- Handles `SIGTERM` / `SIGINT` for graceful shutdown

### `src/sheets.js` — Google Sheets layer
- Authenticates via Google Service Account (JSON file at `credentials.json` or env var `GOOGLE_SERVICE_ACCOUNT_JSON`)
- Hardcoded column mapping (1-indexed, columns A–J):
  ```
  NAME=1, COMPANY=2, STAGE=3, PHONE=4, EMAIL=5,
  DEAL_VALUE=6, NEXT_ACTION=7, NOTES=8, DATE_ADDED=9, LAST_UPDATED=10
  ```
- Pipeline stages (in order): `Prospecting → Qualified → Proposal → Negotiation → Closed Won → Closed Lost`
- Exported functions:
  - `getAllLeads()` — Fetches rows A2:J (everything below the header)
  - `addLead(lead)` — Appends a new row; sets `DATE_ADDED` and `LAST_UPDATED` automatically
  - `findLead(query)` — Case-insensitive partial match on name or company
  - `updateLead(sheetRow, updates)` — Patches specific columns; updates `LAST_UPDATED`
  - `getPipelineSummary()` — Returns per-stage lead counts

### `src/commands.js` — Command parsing & formatting
- `handleCommand(text)` — Top-level dispatcher that regex-matches the message text
- Commands recognized:
  | Trigger | Action |
  |---------|--------|
  | `add lead:` | Parse CSV-style fields, call `addLead()` |
  | `update:` | Parse `Name > field: value`, call `updateLead()` |
  | `search:` | Call `findLead()`, return up to 5 results |
  | `summary` / `pipeline` | Call `getPipelineSummary()` |
  | `help` | Return static help text |
- Field aliases in updates: `stage`/`status`, `deal`/`value`/`amount`, `phone`/`number`, etc.
- `formatLead(lead, index)` — Formats a lead object as a WhatsApp-ready markdown string

---

## Environment Variables

Copy `.env.example` to `.env` and fill in all values before running.

| Variable | Required | Description |
|----------|----------|-------------|
| `SPREADSHEET_ID` | Yes | Google Sheets document ID (from the URL) |
| `SHEET_NAME` | No | Tab name (default: `Sheet1`) |
| `AUTHORIZED_NUMBER` | Yes | WhatsApp number allowed to send commands (digits only, e.g. `972501234567`) |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | No* | Inline JSON of service account key (alternative to `credentials.json`) |

*Either `credentials.json` file or `GOOGLE_SERVICE_ACCOUNT_JSON` env var must be present.

**Never commit `.env` or `credentials.json`** — both are in `.gitignore`.

---

## Development Workflow

### Initial setup
```bash
npm install
cp .env.example .env
# Edit .env with your values
node scripts/setup-sheet.js   # One-time: writes header row to the Sheet
```

### Running locally
```bash
npm run dev    # nodemon — auto-restarts on file changes
npm start      # plain node — production mode
```

On first run, a QR code prints to stdout. Scan it with the WhatsApp app to authenticate. The session is persisted in `.wwebjs_auth/` (excluded from git).

### Docker
```bash
docker build -t whatsapp-sheets-bot .
docker run -d --name whatsapp-bot \
  --env-file .env \
  -v $(pwd)/.wwebjs_auth:/app/.wwebjs_auth \
  whatsapp-sheets-bot
```

The Dockerfile is based on `node:20-slim` and installs Chromium manually (Puppeteer skips its bundled download). The WhatsApp session volume should be mounted to persist auth across container restarts.

---

## Key Conventions

### Error handling
- All async Sheets API calls should be wrapped in try/catch; errors are returned as user-facing strings (not thrown)
- `handleCommand()` returns a string in all code paths — never `undefined` or `null`
- Unknown commands return the help text by default

### Message format
- Bot replies use WhatsApp markdown: `*bold*`, `_italic_`, `` `code` ``
- Reply strings are built directly in `commands.js`; no templating library is used
- Keep reply strings concise — WhatsApp truncates very long messages

### Column indices
- Column numbers in `sheets.js` are **1-indexed** (matching Google Sheets API convention)
- The `COLUMNS` constant at the top of `sheets.js` is the single source of truth — update it there if the sheet layout changes

### Adding new commands
1. Add a new regex branch inside `handleCommand()` in `src/commands.js`
2. Add any new Sheets operations as exported functions in `src/sheets.js`
3. Update the `help` command text in `commands.js`
4. Document the new command in `README.md`

### Security
- Only `AUTHORIZED_NUMBER` can trigger any action; all other senders are silently ignored
- Group messages are always ignored
- Never log or echo the raw service account JSON in output

---

## Dependencies

### Production
| Package | Purpose |
|---------|---------|
| `whatsapp-web.js` | WhatsApp Web client (Puppeteer-based) |
| `qrcode-terminal` | Renders QR code to stdout for first-time auth |
| `googleapis` | Google Sheets / Drive API client |
| `google-auth-library` | Google Service Account authentication |
| `dotenv` | Loads `.env` into `process.env` |

### Dev
| Package | Purpose |
|---------|---------|
| `nodemon` | Auto-restarts server on file change |

---

## Testing

There are currently **no automated tests**. All testing is manual:
- Run `npm run dev` and send WhatsApp messages from the authorized number
- Check Google Sheets for correct data mutations

When adding tests in the future, prefer **Jest** with unit tests for `sheets.js` (mock the Google API client) and `commands.js` (mock the sheets functions).

---

## Deployment

Target platform: **Google Cloud Compute Engine** (single VM running Docker).

```bash
# Build & push to GCR
docker build -t gcr.io/$PROJECT_ID/whatsapp-sheets-bot .
docker push gcr.io/$PROJECT_ID/whatsapp-sheets-bot

# On the VM
docker pull gcr.io/$PROJECT_ID/whatsapp-sheets-bot
docker run -d --name whatsapp-bot \
  --restart unless-stopped \
  -e SPREADSHEET_ID=... \
  -e AUTHORIZED_NUMBER=... \
  -e GOOGLE_SERVICE_ACCOUNT_JSON='...' \
  -v /opt/wwebjs_auth:/app/.wwebjs_auth \
  gcr.io/$PROJECT_ID/whatsapp-sheets-bot
```

There is no CI/CD pipeline. Deployments are manual.

---

## Branch Strategy

| Branch | Purpose |
|--------|---------|
| `master` | Stable production code |
| `claude/*` | AI-assisted feature/fix branches |

Always develop on a feature branch and merge to `master` via pull request.
