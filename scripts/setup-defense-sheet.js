/**
 * One-time setup script for the defense sales pipeline.
 *
 * Run once:
 *   node scripts/setup-defense-sheet.js
 *
 * What it does:
 *  1. Creates (or reuses) a "Defense Pipeline" tab in your Google Sheet
 *  2. Writes the 16-column header row
 *  3. Creates a "Target Companies" tab pre-populated with all 17 companies
 *  4. Applies basic column formatting (bold headers, frozen row)
 *
 * Env vars required (same as main bot):
 *   SPREADSHEET_ID
 *   GOOGLE_SERVICE_ACCOUNT_JSON  (or credentials.json in project root)
 */
require("dotenv").config();
const { google } = require("googleapis");
const { GoogleAuth } = require("google-auth-library");
const { TARGET_COMPANIES, DEFENSE_STAGES } = require("../src/defense/companies");
const { HEADERS, DEFENSE_SHEET_NAME } = require("../src/defense/pipeline");

const SPREADSHEET_ID = process.env.SPREADSHEET_ID;

if (!SPREADSHEET_ID) {
  console.error("[ERROR] SPREADSHEET_ID is not set in .env");
  process.exit(1);
}

function getAuth() {
  const credentials = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
    ? JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON)
    : require("../credentials.json");
  return new GoogleAuth({
    credentials,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
}

async function main() {
  const auth = getAuth();
  const sheets = google.sheets({ version: "v4", auth });

  // ── Step 1: Fetch existing sheet tabs ──────────────────────
  console.log("[1/4] Fetching existing sheet tabs...");
  const meta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID });
  const existingSheets = meta.data.sheets.map((s) => ({
    title: s.properties.title,
    sheetId: s.properties.sheetId,
  }));

  const existingTitles = existingSheets.map((s) => s.title);

  // ── Step 2: Create missing tabs ────────────────────────────
  const tabsToCreate = [];
  if (!existingTitles.includes(DEFENSE_SHEET_NAME)) {
    tabsToCreate.push({ addSheet: { properties: { title: DEFENSE_SHEET_NAME } } });
  }
  if (!existingTitles.includes("Target Companies")) {
    tabsToCreate.push({ addSheet: { properties: { title: "Target Companies" } } });
  }

  if (tabsToCreate.length > 0) {
    console.log(`[2/4] Creating ${tabsToCreate.length} new tab(s)...`);
    const batchRes = await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SPREADSHEET_ID,
      requestBody: { requests: tabsToCreate },
    });

    // Collect new sheet IDs from the response
    for (const reply of batchRes.data.replies || []) {
      if (reply.addSheet) {
        const props = reply.addSheet.properties;
        existingSheets.push({ title: props.title, sheetId: props.sheetId });
      }
    }
  } else {
    console.log("[2/4] Tabs already exist — skipping creation.");
  }

  // Resolve sheet IDs
  const defenseSheetId = existingSheets.find((s) => s.title === DEFENSE_SHEET_NAME)?.sheetId;
  const companiesSheetId = existingSheets.find((s) => s.title === "Target Companies")?.sheetId;

  // ── Step 3: Write headers and company data ─────────────────
  console.log("[3/4] Writing headers and company data...");

  // Defense Pipeline headers
  await sheets.spreadsheets.values.update({
    spreadsheetId: SPREADSHEET_ID,
    range: `${DEFENSE_SHEET_NAME}!A1:P1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [HEADERS] },
  });

  // Target Companies tab headers
  const companyHeaders = [
    "Company Name",
    "Division / Business Unit",
    "Sector",
    "HQ Location",
    "Aliases",
    "Key Focus Areas",
    "LinkedIn Slug",
    "Apollo Search Term",
    "USAspending Search Term",
  ];

  const companyRows = TARGET_COMPANIES.map((c) => [
    c.name,
    c.division,
    c.sector,
    c.hq,
    (c.aliases || []).join(", "),
    (c.focus || []).join(", "),
    c.linkedinSlug,
    c.apolloSearch,
    c.usaSpendingQ,
  ]);

  await sheets.spreadsheets.values.update({
    spreadsheetId: SPREADSHEET_ID,
    range: `Target Companies!A1:I${1 + companyRows.length}`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [companyHeaders, ...companyRows] },
  });

  // ── Step 4: Apply formatting ──────────────────────────────
  console.log("[4/4] Applying formatting...");

  const formatRequests = [];

  // Bold + background for Defense Pipeline headers
  if (defenseSheetId !== undefined) {
    formatRequests.push({
      repeatCell: {
        range: {
          sheetId: defenseSheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: HEADERS.length,
        },
        cell: {
          userEnteredFormat: {
            textFormat: { bold: true },
            backgroundColor: { red: 0.15, green: 0.23, blue: 0.37 },
            foregroundColor: { red: 1, green: 1, blue: 1 },
          },
        },
        fields: "userEnteredFormat(textFormat,backgroundColor,foregroundColor)",
      },
    });

    // Freeze header row
    formatRequests.push({
      updateSheetProperties: {
        properties: {
          sheetId: defenseSheetId,
          gridProperties: { frozenRowCount: 1 },
        },
        fields: "gridProperties.frozenRowCount",
      },
    });

    // Auto-resize columns A–P
    formatRequests.push({
      autoResizeDimensions: {
        dimensions: {
          sheetId: defenseSheetId,
          dimension: "COLUMNS",
          startIndex: 0,
          endIndex: HEADERS.length,
        },
      },
    });

    // Data validation for Stage column (column J = index 9)
    formatRequests.push({
      setDataValidation: {
        range: {
          sheetId: defenseSheetId,
          startRowIndex: 1,
          endRowIndex: 1000,
          startColumnIndex: 9,
          endColumnIndex: 10,
        },
        rule: {
          condition: {
            type: "ONE_OF_LIST",
            values: DEFENSE_STAGES.map((s) => ({ userEnteredValue: s })),
          },
          strict: false,
          showCustomUi: true,
        },
      },
    });
  }

  // Bold + background for Target Companies headers
  if (companiesSheetId !== undefined) {
    formatRequests.push({
      repeatCell: {
        range: {
          sheetId: companiesSheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: companyHeaders.length,
        },
        cell: {
          userEnteredFormat: {
            textFormat: { bold: true },
            backgroundColor: { red: 0.15, green: 0.23, blue: 0.37 },
            foregroundColor: { red: 1, green: 1, blue: 1 },
          },
        },
        fields: "userEnteredFormat(textFormat,backgroundColor,foregroundColor)",
      },
    });

    formatRequests.push({
      updateSheetProperties: {
        properties: {
          sheetId: companiesSheetId,
          gridProperties: { frozenRowCount: 1 },
        },
        fields: "gridProperties.frozenRowCount",
      },
    });

    formatRequests.push({
      autoResizeDimensions: {
        dimensions: {
          sheetId: companiesSheetId,
          dimension: "COLUMNS",
          startIndex: 0,
          endIndex: companyHeaders.length,
        },
      },
    });
  }

  if (formatRequests.length > 0) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SPREADSHEET_ID,
      requestBody: { requests: formatRequests },
    });
  }

  // ── Done ───────────────────────────────────────────────────
  console.log("\n✓ Defense pipeline sheet setup complete!\n");
  console.log(`Sheet: https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}`);
  console.log(`\nTabs created:`);
  console.log(`  • "${DEFENSE_SHEET_NAME}" — 16-column contact pipeline`);
  console.log(`  • "Target Companies" — ${TARGET_COMPANIES.length} pre-populated companies`);
  console.log("\nNext steps:");
  console.log("  1. Run enrichment: node scripts/enrich-contacts.js --company \"Northrop Grumman\"");
  console.log("  2. From WhatsApp:  enrich: Northrop Grumman");
  console.log("  3. From WhatsApp:  contracts: Lockheed Martin");
}

main().catch((err) => {
  console.error("[ERROR]", err.message);
  if (err.response?.data) console.error(JSON.stringify(err.response.data, null, 2));
  process.exit(1);
});
