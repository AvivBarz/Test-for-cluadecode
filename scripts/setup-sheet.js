/**
 * Run this once to add the header row to your Google Sheet:
 *   node scripts/setup-sheet.js
 */
require("dotenv").config();
const { google } = require("googleapis");
const { GoogleAuth } = require("google-auth-library");

async function main() {
  const credentials = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
    ? JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON)
    : require("../credentials.json");

  const auth = new GoogleAuth({
    credentials,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });

  const sheets = google.sheets({ version: "v4", auth });
  const SPREADSHEET_ID = process.env.SPREADSHEET_ID;
  const SHEET_NAME = process.env.SHEET_NAME || "Sheet1";

  const headers = [
    "Name",
    "Company",
    "Stage",
    "Phone",
    "Email",
    "Deal Value",
    "Next Action",
    "Notes",
    "Date Added",
    "Last Updated",
  ];

  await sheets.spreadsheets.values.update({
    spreadsheetId: SPREADSHEET_ID,
    range: `${SHEET_NAME}!A1:J1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [headers] },
  });

  console.log("Header row written to sheet successfully.");
  console.log("Columns: " + headers.join(", "));
}

main().catch((err) => {
  console.error("Error:", err.message);
  process.exit(1);
});
