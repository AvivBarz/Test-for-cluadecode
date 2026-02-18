const { google } = require("googleapis");
const { GoogleAuth } = require("google-auth-library");

// Column mapping for the deal flow sheet
// Adjust these to match your actual sheet column order (1-indexed)
const COLUMNS = {
  NAME: 1,
  COMPANY: 2,
  STAGE: 3,
  PHONE: 4,
  EMAIL: 5,
  DEAL_VALUE: 6,
  NEXT_ACTION: 7,
  NOTES: 8,
  DATE_ADDED: 9,
  LAST_UPDATED: 10,
};

const STAGES = [
  "Prospecting",
  "Qualified",
  "Proposal",
  "Negotiation",
  "Closed Won",
  "Closed Lost",
];

function getAuth() {
  // Supports both service account JSON file and JSON string in env var
  const credentials = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
    ? JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON)
    : require("../credentials.json");

  return new GoogleAuth({
    credentials,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
}

async function getSheetsClient() {
  const auth = getAuth();
  return google.sheets({ version: "v4", auth });
}

const SPREADSHEET_ID = process.env.SPREADSHEET_ID;
const SHEET_NAME = process.env.SHEET_NAME || "Sheet1";

// ──────────────────────────────────────────────
// Read all rows from the sheet
// ──────────────────────────────────────────────
async function getAllLeads() {
  const sheets = await getSheetsClient();
  const range = `${SHEET_NAME}!A2:J`;

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range,
  });

  return res.data.values || [];
}

// ──────────────────────────────────────────────
// Add a new lead row
// ──────────────────────────────────────────────
async function addLead(lead) {
  const sheets = await getSheetsClient();
  const now = new Date().toISOString().split("T")[0];

  const row = [
    lead.name || "",
    lead.company || "",
    lead.stage || "Prospecting",
    lead.phone || "",
    lead.email || "",
    lead.dealValue || "",
    lead.nextAction || "",
    lead.notes || "",
    now,
    now,
  ];

  await sheets.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID,
    range: `${SHEET_NAME}!A:J`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [row] },
  });

  return row;
}

// ──────────────────────────────────────────────
// Find a lead row by name or company (case-insensitive partial match)
// Returns { rowIndex (1-based sheet row), data }
// ──────────────────────────────────────────────
async function findLead(query) {
  const rows = await getAllLeads();
  const q = query.toLowerCase().trim();

  const matches = rows
    .map((row, idx) => ({ row, sheetRow: idx + 2 }))
    .filter(({ row }) => {
      const name = (row[COLUMNS.NAME - 1] || "").toLowerCase();
      const company = (row[COLUMNS.COMPANY - 1] || "").toLowerCase();
      return name.includes(q) || company.includes(q);
    });

  return matches;
}

// ──────────────────────────────────────────────
// Update a specific field on a lead row
// ──────────────────────────────────────────────
async function updateLead(sheetRow, updates) {
  const sheets = await getSheetsClient();
  const now = new Date().toISOString().split("T")[0];

  // Read current row first
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${SHEET_NAME}!A${sheetRow}:J${sheetRow}`,
  });

  const current = (res.data.values || [[]])[0] || [];

  // Apply updates by column index
  const columnMap = {
    name: COLUMNS.NAME - 1,
    company: COLUMNS.COMPANY - 1,
    stage: COLUMNS.STAGE - 1,
    phone: COLUMNS.PHONE - 1,
    email: COLUMNS.EMAIL - 1,
    dealValue: COLUMNS.DEAL_VALUE - 1,
    nextAction: COLUMNS.NEXT_ACTION - 1,
    notes: COLUMNS.NOTES - 1,
  };

  for (const [field, value] of Object.entries(updates)) {
    const colIdx = columnMap[field];
    if (colIdx !== undefined) {
      current[colIdx] = value;
    }
  }

  current[COLUMNS.LAST_UPDATED - 1] = now;

  await sheets.spreadsheets.values.update({
    spreadsheetId: SPREADSHEET_ID,
    range: `${SHEET_NAME}!A${sheetRow}:J${sheetRow}`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [current] },
  });
}

// ──────────────────────────────────────────────
// Get a summary of the pipeline by stage
// ──────────────────────────────────────────────
async function getPipelineSummary() {
  const rows = await getAllLeads();

  const summary = {};
  for (const stage of STAGES) {
    summary[stage] = 0;
  }
  summary["Other"] = 0;

  for (const row of rows) {
    const stage = row[COLUMNS.STAGE - 1] || "";
    if (STAGES.includes(stage)) {
      summary[stage]++;
    } else if (stage) {
      summary["Other"]++;
    }
  }

  return { summary, total: rows.length };
}

module.exports = {
  addLead,
  findLead,
  updateLead,
  getAllLeads,
  getPipelineSummary,
  STAGES,
  COLUMNS,
};
