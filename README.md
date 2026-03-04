# WhatsApp → Google Sheets Deal Flow Bot

Control your deal flow pipeline spreadsheet directly from WhatsApp — add leads, update stages, and query your pipeline, all via chat.

---

## How It Works

```
You (WhatsApp) ──► Bot (Node.js) ──► Google Sheets API ──► Your Sheet
```

The bot runs as a persistent process on Google Cloud (Compute Engine), listens for WhatsApp messages from your number only, and reads/writes your Google Sheet.

---

## Quick Start

### 1. Clone & Install

```bash
git clone <this-repo>
cd whatsapp-sheets-dealflow
npm install
```

### 2. Set Up Google Service Account

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project (or use an existing one)
3. Enable the **Google Sheets API**:
   - APIs & Services → Enable APIs → search "Google Sheets API" → Enable
4. Create a Service Account:
   - IAM & Admin → Service Accounts → Create Service Account
   - Give it a name (e.g., `sheets-bot`)
   - Click **Create and Continue** → skip role for now → Done
5. Create a JSON key:
   - Click the service account → Keys tab → Add Key → JSON
   - Download the file and save it as `credentials.json` in this project root
6. **Share your Google Sheet** with the service account email:
   - Open your sheet → Share → paste the service account email (looks like `sheets-bot@project.iam.gserviceaccount.com`)
   - Give it **Editor** access

### 3. Configure Environment

```bash
cp .env.example .env
```

Edit `.env`:

```env
SPREADSHEET_ID=1-eXUV-s-gWenoPo5WRdVL66kPIqipoVHG9R4aYWCh9Y
SHEET_NAME=Sheet1
AUTHORIZED_NUMBER=972501234567   # your number, no + or spaces
```

### 4. Set Up Sheet Headers (run once)

```bash
node scripts/setup-sheet.js
```

This writes the column headers to row 1 of your sheet. **Skip this if your sheet already has headers** — adjust `COLUMNS` in `src/sheets.js` to match your layout instead.

### 5. Run Locally (First Time — to Scan QR)

```bash
npm start
```

A QR code appears in the terminal. **Scan it with WhatsApp** (Settings → Linked Devices → Link a Device). The session is saved to `.wwebjs_auth/` so you only need to do this once.

---

## WhatsApp Commands

Send these messages from your WhatsApp number to **yourself** (or to any number the bot is connected to):

| Command | Example |
|---|---|
| `add lead: Name, Company, Stage, Phone, Email, Value` | `add lead: John Doe, Acme Corp, Prospecting, +1234567890, john@acme.com, 50000` |
| `update: Name > field: value` | `update: John Doe > stage: Negotiation` |
| `update: Company > field: value` | `update: Acme Corp > notes: Call on Monday` |
| `search: query` | `search: Acme` |
| `summary` | `summary` |
| `help` | `help` |

### Updatable Fields
`stage`, `phone`, `email`, `dealValue`, `nextAction`, `notes`, `company`, `name`

### Pipeline Stages
`Prospecting` → `Qualified` → `Proposal` → `Negotiation` → `Closed Won` / `Closed Lost`

---

## Google Cloud Deployment (Compute Engine VM)

> WhatsApp Web requires a persistent WebSocket connection — use a VM, not serverless.

### 1. Build & Push Docker Image

```bash
# Set your project ID
export PROJECT_ID=your-gcp-project-id

# Build
docker build -t gcr.io/$PROJECT_ID/whatsapp-sheets-bot .

# Push
docker push gcr.io/$PROJECT_ID/whatsapp-sheets-bot
```

### 2. Create a VM

```bash
gcloud compute instances create whatsapp-sheets-bot \
  --machine-type=e2-micro \
  --zone=us-central1-a \
  --image-family=debian-12 \
  --image-project=debian-cloud \
  --tags=whatsapp-bot
```

### 3. SSH into VM & Run

```bash
gcloud compute ssh whatsapp-sheets-bot

# Install Docker on the VM
curl -fsSL https://get.docker.com | sh

# Pull and run
docker pull gcr.io/$PROJECT_ID/whatsapp-sheets-bot

docker run -d \
  --name whatsapp-bot \
  --restart unless-stopped \
  -v /home/user/wwebjs_auth:/app/.wwebjs_auth \
  -e SPREADSHEET_ID=your_sheet_id \
  -e SHEET_NAME=Sheet1 \
  -e AUTHORIZED_NUMBER=972501234567 \
  -e GOOGLE_SERVICE_ACCOUNT_JSON='{"type":"service_account",...}' \
  gcr.io/$PROJECT_ID/whatsapp-sheets-bot
```

### 4. Scan QR on First Run

```bash
docker logs -f whatsapp-bot
```

A QR code appears — scan it with WhatsApp. After scanning, the session is stored in the mounted volume and persists across restarts.

### Estimated Cost
An `e2-micro` VM costs ~$7–10/month. You can also use the **free tier** (1 e2-micro per month in `us-central1`).

---

## Sheet Column Layout

| A | B | C | D | E | F | G | H | I | J |
|---|---|---|---|---|---|---|---|---|---|
| Name | Company | Stage | Phone | Email | Deal Value | Next Action | Notes | Date Added | Last Updated |

If your sheet has a different layout, edit the `COLUMNS` object in `src/sheets.js`.

---

## Security

- Only messages from `AUTHORIZED_NUMBER` are processed — all others are silently ignored.
- The `credentials.json` and `.env` files are in `.gitignore` and must never be committed.
- For production, pass secrets via environment variables or Google Secret Manager, not files.

---

## Figma → Google Slides Exporter

`scripts/figma-to-slides.js` reads a Figma file via the Figma REST API and
creates a matching Google Slides presentation via the Google Slides API.

### Required env vars

```env
FIGMA_ACCESS_TOKEN=figd_xxxxxxxxxxxx   # Figma personal access token
# Google auth (same service account used for Sheets, but needs Slides scope)
GOOGLE_SERVICE_ACCOUNT_JSON='{"type":"service_account",...}'
```

### Optional env vars

```env
FIGMA_FILE_KEY=s8y7RltpJ4ITyfMZDGd4ks   # default: Metacentric deck
FIGMA_NODE_ID=15-256                      # default: starting node
SLIDES_TITLE="My Presentation"            # default: Metacentric Slide Deck (from Figma)
```

### Getting a Figma access token

1. Go to Figma → Account Settings → Personal access tokens → **Generate new token**
2. Copy the token and set it as `FIGMA_ACCESS_TOKEN` in your `.env`

### Enable the Google Slides API

In Google Cloud Console, go to **APIs & Services → Enable APIs** and enable
**Google Slides API** for the same project used for Sheets.

### Run

```bash
node scripts/figma-to-slides.js
```

The script prints the new presentation URL when done, e.g.:

```
[DONE] Open it at: https://docs.google.com/presentation/d/<ID>/edit
```

---

## Troubleshooting

| Problem | Fix |
|---|---|
| QR code not appearing | Delete `.wwebjs_auth/` and restart |
| "Session expired" | Re-scan QR code |
| "Permission denied" on sheet | Re-share sheet with the service account email |
| Bot not responding | Check `AUTHORIZED_NUMBER` format (no `+` or spaces) |
| Puppeteer crashes in Docker | Ensure `--no-sandbox` flags are present in `index.js` |
