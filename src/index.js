require("dotenv").config();

const { Client, LocalAuth } = require("whatsapp-web.js");
const qrcode = require("qrcode-terminal");
const { handleCommand } = require("./commands");

// ──────────────────────────────────────────────
// Validate required env vars
// ──────────────────────────────────────────────
const required = ["SPREADSHEET_ID", "AUTHORIZED_NUMBER"];
for (const key of required) {
  if (!process.env[key]) {
    console.error(`[ERROR] Missing required environment variable: ${key}`);
    process.exit(1);
  }
}

// Authorized phone number that can control the bot
// Format: country code + number, e.g. "972501234567" (no + or spaces)
const AUTHORIZED_NUMBER = process.env.AUTHORIZED_NUMBER;

// ──────────────────────────────────────────────
// WhatsApp client setup
// ──────────────────────────────────────────────
const client = new Client({
  authStrategy: new LocalAuth({ dataPath: "./.wwebjs_auth" }),
  puppeteer: {
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-accelerated-2d-canvas",
      "--no-first-run",
      "--no-zygote",
      "--single-process",
      "--disable-gpu",
    ],
  },
});

// ──────────────────────────────────────────────
// QR Code — scan once with your phone
// ──────────────────────────────────────────────
client.on("qr", (qr) => {
  console.log("\n[AUTH] Scan the QR code below with WhatsApp:\n");
  qrcode.generate(qr, { small: true });
});

client.on("authenticated", () => {
  console.log("[AUTH] Authenticated successfully. Session saved.");
});

client.on("auth_failure", (msg) => {
  console.error("[AUTH] Authentication failed:", msg);
});

client.on("ready", () => {
  console.log(`[READY] WhatsApp bot is running.`);
  console.log(`[READY] Authorized number: ${AUTHORIZED_NUMBER}`);
  console.log(`[READY] Sheet ID: ${process.env.SPREADSHEET_ID}`);
  console.log('[READY] Send "help" from your WhatsApp to see available commands.');
});

client.on("disconnected", (reason) => {
  console.warn("[DISCONNECTED]", reason);
  // Auto-restart after disconnection
  setTimeout(() => client.initialize(), 5000);
});

// ──────────────────────────────────────────────
// Message handler
// ──────────────────────────────────────────────
client.on("message", async (msg) => {
  // Only process messages from the authorized number
  const sender = msg.from.replace("@c.us", "");
  if (sender !== AUTHORIZED_NUMBER) {
    console.log(`[SKIP] Message from unauthorized number: ${sender}`);
    return;
  }

  // Skip group messages
  if (msg.isGroupMsg) return;

  const text = msg.body.trim();
  if (!text) return;

  console.log(`[MSG] Received: ${text}`);

  try {
    const reply = await handleCommand(text);
    await msg.reply(reply);
    console.log(`[REPLY] Sent reply for command: ${text.substring(0, 50)}`);
  } catch (err) {
    console.error("[ERROR] Command failed:", err.message);
    await msg.reply(
      `An error occurred: ${err.message}\nPlease check your command and try again.`
    );
  }
});

// ──────────────────────────────────────────────
// Start the client
// ──────────────────────────────────────────────
console.log("[START] Initializing WhatsApp client...");
client.initialize();

// Graceful shutdown
process.on("SIGTERM", async () => {
  console.log("[SHUTDOWN] Received SIGTERM, closing...");
  await client.destroy();
  process.exit(0);
});

process.on("SIGINT", async () => {
  console.log("[SHUTDOWN] Received SIGINT, closing...");
  await client.destroy();
  process.exit(0);
});
