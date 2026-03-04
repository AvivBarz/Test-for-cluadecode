/**
 * Google Sheets operations for the defense sales pipeline.
 *
 * Sheet tab: "Defense Pipeline"
 *
 * Column layout (A–P):
 *  A  Name
 *  B  Title
 *  C  Company
 *  D  Division
 *  E  Sector
 *  F  LinkedIn URL
 *  G  Email
 *  H  Phone
 *  I  Source
 *  J  Stage
 *  K  Program Area
 *  L  Contract Context
 *  M  Next Action
 *  N  Notes
 *  O  Date Added
 *  P  Last Updated
 */
require("dotenv").config();
const { google } = require("googleapis");
const { GoogleAuth } = require("google-auth-library");
const { DEFENSE_STAGES } = require("./companies");

const DEFENSE_SHEET_NAME = process.env.DEFENSE_SHEET_NAME || "Defense Pipeline";
const SPREADSHEET_ID = process.env.SPREADSHEET_ID;

const COLS = {
  NAME: 0,
  TITLE: 1,
  COMPANY: 2,
  DIVISION: 3,
  SECTOR: 4,
  LINKEDIN: 5,
  EMAIL: 6,
  PHONE: 7,
  SOURCE: 8,
  STAGE: 9,
  PROGRAM_AREA: 10,
  CONTRACT_CONTEXT: 11,
  NEXT_ACTION: 12,
  NOTES: 13,
  DATE_ADDED: 14,
  LAST_UPDATED: 15,
};

const HEADERS = [
  "Name",
  "Title",
  "Company",
  "Division",
  "Sector",
  "LinkedIn URL",
  "Email",
  "Phone",
  "Source",
  "Stage",
  "Program Area",
  "Contract Context",
  "Next Action",
  "Notes",
  "Date Added",
  "Last Updated",
];

function getAuth() {
  const credentials = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
    ? JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON)
    : require("../../credentials.json");

  return new GoogleAuth({
    credentials,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
}

async function getSheetsClient() {
  const auth = getAuth();
  return google.sheets({ version: "v4", auth });
}

function today() {
  return new Date().toISOString().split("T")[0];
}

// ─────────────────────────────────────────────────────────────
// Read all contacts (skips header row 1)
// ─────────────────────────────────────────────────────────────
async function getAllContacts() {
  const sheets = await getSheetsClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${DEFENSE_SHEET_NAME}!A2:P`,
  });
  return res.data.values || [];
}

// ─────────────────────────────────────────────────────────────
// Add a single contact row
// ─────────────────────────────────────────────────────────────
async function addContact(contact) {
  const sheets = await getSheetsClient();
  const now = today();

  const row = [
    contact.name || "",
    contact.title || "",
    contact.company || "",
    contact.division || "",
    contact.sector || "",
    contact.linkedin || "",
    contact.email || "",
    contact.phone || "",
    contact.source || "Manual",
    contact.stage || "Identified",
    contact.programArea || "",
    contact.contractContext || "",
    contact.nextAction || "",
    contact.notes || "",
    now,
    now,
  ];

  await sheets.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID,
    range: `${DEFENSE_SHEET_NAME}!A:P`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [row] },
  });

  return row;
}

// ─────────────────────────────────────────────────────────────
// Bulk-add contacts (from Apollo enrichment, etc.)
// Skips duplicates based on (name + company) match.
// Returns { added, skipped }
// ─────────────────────────────────────────────────────────────
async function bulkAddContacts(contacts) {
  const existing = await getAllContacts();
  const existingKeys = new Set(
    existing.map((r) =>
      `${(r[COLS.NAME] || "").toLowerCase()}|${(r[COLS.COMPANY] || "").toLowerCase()}`
    )
  );

  const toAdd = [];
  const skipped = [];

  for (const c of contacts) {
    const key = `${(c.name || "").toLowerCase()}|${(c.company || "").toLowerCase()}`;
    if (existingKeys.has(key)) {
      skipped.push(c);
    } else {
      toAdd.push(c);
      existingKeys.add(key); // prevent duplicates within the batch itself
    }
  }

  if (toAdd.length === 0) return { added: 0, skipped: skipped.length };

  const sheets = await getSheetsClient();
  const now = today();

  const rows = toAdd.map((c) => [
    c.name || "",
    c.title || "",
    c.company || "",
    c.division || "",
    c.sector || "",
    c.linkedin || "",
    c.email || "",
    c.phone || "",
    c.source || "Apollo",
    c.stage || "Identified",
    c.programArea || "",
    c.contractContext || "",
    c.nextAction || "",
    c.notes || "",
    now,
    now,
  ]);

  await sheets.spreadsheets.values.append({
    spreadsheetId: SPREADSHEET_ID,
    range: `${DEFENSE_SHEET_NAME}!A:P`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: rows },
  });

  return { added: toAdd.length, skipped: skipped.length };
}

// ─────────────────────────────────────────────────────────────
// Find contacts — by name, company, title, or stage
// ─────────────────────────────────────────────────────────────
async function findContacts(query) {
  const rows = await getAllContacts();
  const q = query.toLowerCase().trim();

  return rows
    .map((row, idx) => ({ row, sheetRow: idx + 2 }))
    .filter(({ row }) => {
      const name    = (row[COLS.NAME]    || "").toLowerCase();
      const company = (row[COLS.COMPANY] || "").toLowerCase();
      const title   = (row[COLS.TITLE]   || "").toLowerCase();
      const stage   = (row[COLS.STAGE]   || "").toLowerCase();
      return (
        name.includes(q) ||
        company.includes(q) ||
        title.includes(q) ||
        stage.includes(q)
      );
    });
}

// ─────────────────────────────────────────────────────────────
// Find contacts at a specific company
// ─────────────────────────────────────────────────────────────
async function findContactsByCompany(companyQuery) {
  const rows = await getAllContacts();
  const q = companyQuery.toLowerCase().trim();

  return rows
    .map((row, idx) => ({ row, sheetRow: idx + 2 }))
    .filter(({ row }) =>
      (row[COLS.COMPANY] || "").toLowerCase().includes(q)
    );
}

// ─────────────────────────────────────────────────────────────
// Update a specific field on a contact row
// ─────────────────────────────────────────────────────────────
async function updateContact(sheetRow, updates) {
  const sheets = await getSheetsClient();

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: `${DEFENSE_SHEET_NAME}!A${sheetRow}:P${sheetRow}`,
  });

  const current = (res.data.values || [[]])[0] || new Array(16).fill("");
  // Pad to 16 columns if needed
  while (current.length < 16) current.push("");

  const fieldMap = {
    name:            COLS.NAME,
    title:           COLS.TITLE,
    company:         COLS.COMPANY,
    division:        COLS.DIVISION,
    sector:          COLS.SECTOR,
    linkedin:        COLS.LINKEDIN,
    email:           COLS.EMAIL,
    phone:           COLS.PHONE,
    source:          COLS.SOURCE,
    stage:           COLS.STAGE,
    programarea:     COLS.PROGRAM_AREA,
    program:         COLS.PROGRAM_AREA,
    contractcontext: COLS.CONTRACT_CONTEXT,
    contracts:       COLS.CONTRACT_CONTEXT,
    nextaction:      COLS.NEXT_ACTION,
    action:          COLS.NEXT_ACTION,
    notes:           COLS.NOTES,
    note:            COLS.NOTES,
  };

  for (const [field, value] of Object.entries(updates)) {
    const colIdx = fieldMap[field.toLowerCase().replace(/\s/g, "")];
    if (colIdx !== undefined) current[colIdx] = value;
  }

  current[COLS.LAST_UPDATED] = today();

  await sheets.spreadsheets.values.update({
    spreadsheetId: SPREADSHEET_ID,
    range: `${DEFENSE_SHEET_NAME}!A${sheetRow}:P${sheetRow}`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [current] },
  });
}

// ─────────────────────────────────────────────────────────────
// Pipeline summary — breakdown by company and stage
// ─────────────────────────────────────────────────────────────
async function getDefenseSummary() {
  const rows = await getAllContacts();

  // By stage
  const byStage = {};
  for (const s of DEFENSE_STAGES) byStage[s] = 0;
  byStage["Other"] = 0;

  // By company
  const byCompany = {};

  for (const row of rows) {
    const stage   = row[COLS.STAGE]   || "Other";
    const company = row[COLS.COMPANY] || "Unknown";

    if (DEFENSE_STAGES.includes(stage)) byStage[stage]++;
    else byStage["Other"]++;

    byCompany[company] = (byCompany[company] || 0) + 1;
  }

  return { byStage, byCompany, total: rows.length };
}

// ─────────────────────────────────────────────────────────────
// Write header row (called by setup script)
// ─────────────────────────────────────────────────────────────
async function writeHeaders() {
  const sheets = await getSheetsClient();
  await sheets.spreadsheets.values.update({
    spreadsheetId: SPREADSHEET_ID,
    range: `${DEFENSE_SHEET_NAME}!A1:P1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [HEADERS] },
  });
}

module.exports = {
  addContact,
  bulkAddContacts,
  findContacts,
  findContactsByCompany,
  updateContact,
  getDefenseSummary,
  getAllContacts,
  writeHeaders,
  HEADERS,
  COLS,
  DEFENSE_SHEET_NAME,
};
