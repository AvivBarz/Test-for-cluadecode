/**
 * USAspending.gov contract intelligence module.
 *
 * USAspending.gov is a free, fully public API maintained by the US Treasury.
 * No API key required. Docs: https://api.usaspending.gov/
 *
 * This module provides:
 *  - getTopContractsByRecipient  — recent contract awards for a company
 *  - getRecipientProfile         — total spending summary for a recipient
 *  - formatContractSummary       — human-readable text for WhatsApp / sheet
 */
const axios = require("axios");

const USA_SPENDING_BASE = "https://api.usaspending.gov/api/v2";

// NAICS codes relevant to defense / maritime autonomy
const DEFENSE_NAICS = [
  "336611", // Ship Building & Repairing
  "336612", // Boat Building
  "334511", // Search, Detection, Navigation, Guidance, Aeronautical Systems
  "334512", // Automatic Environmental Control
  "541330", // Engineering Services
  "541712", // Research & Development in Physical, Engineering & Life Sciences
  "336413", // Other Aircraft Parts & Auxiliary Equipment
  "332994", // Small Arms, Ordnance & Accessories
];

/**
 * Search for recent contract awards to a recipient (company).
 *
 * @param {string} recipientName - Company name (e.g. "Northrop Grumman")
 * @param {number} [limit=10]    - Max number of awards to return
 * @param {string} [startYear]   - e.g. "2022" (defaults to 3 years ago)
 * @returns {Promise<object[]>}  - Array of award objects
 */
async function getTopContractsByRecipient(recipientName, limit = 10, startYear) {
  const start = startYear
    ? `${startYear}-01-01`
    : `${new Date().getFullYear() - 3}-01-01`;
  const end = new Date().toISOString().split("T")[0];

  const payload = {
    filters: {
      recipient_search_text: [recipientName],
      award_type_codes: ["A", "B", "C", "D"], // definitive contracts
      time_period: [{ start_date: start, end_date: end }],
    },
    fields: [
      "Award ID",
      "Recipient Name",
      "Award Amount",
      "Awarding Agency",
      "Awarding Sub Agency",
      "Description",
      "Period of Performance Start Date",
      "Period of Performance Current End Date",
      "Place of Performance City Code",
      "Place of Performance State Code",
      "NAICS Code",
      "NAICS Description",
    ],
    sort: "Award Amount",
    order: "desc",
    limit,
    page: 1,
  };

  const res = await axios.post(
    `${USA_SPENDING_BASE}/search/spending_by_award/`,
    payload,
    { headers: { "Content-Type": "application/json" } }
  );

  return res.data.results || [];
}

/**
 * Get total spending / contract summary for a recipient.
 *
 * @param {string} recipientName
 * @returns {Promise<object>} { totalAmount, awardCount, topAgency }
 */
async function getRecipientProfile(recipientName) {
  const currentFY = getFiscalYear();
  const years = [currentFY, currentFY - 1, currentFY - 2];

  let totalAmount = 0;
  let awardCount = 0;
  const agencyCounts = {};

  for (const fy of years) {
    const awards = await getTopContractsByRecipient(recipientName, 25, String(fy));
    for (const a of awards) {
      totalAmount += a["Award Amount"] || 0;
      awardCount++;
      const agency = a["Awarding Agency"] || "Unknown";
      agencyCounts[agency] = (agencyCounts[agency] || 0) + 1;
    }
    await delay(300); // be polite to the API
  }

  const topAgency = Object.entries(agencyCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || "—";

  return { totalAmount, awardCount, topAgency };
}

/**
 * Format contract awards into a short WhatsApp / notes-friendly summary.
 *
 * @param {string} companyName
 * @param {object[]} awards - from getTopContractsByRecipient
 * @returns {string}
 */
function formatContractSummary(companyName, awards) {
  if (!awards.length) {
    return `No recent DoD contracts found for "${companyName}" on USAspending.gov.`;
  }

  const lines = [`*Recent Contracts — ${companyName}*\n`];

  for (const award of awards.slice(0, 8)) {
    const amount = formatDollars(award["Award Amount"]);
    const agency = award["Awarding Sub Agency"] || award["Awarding Agency"] || "—";
    const desc = truncate(award["Description"] || "—", 60);
    const end = award["Period of Performance Current End Date"] || "?";
    lines.push(`• ${amount} | ${agency}\n  ${desc} (ends ${end})`);
  }

  const total = awards.reduce((s, a) => s + (a["Award Amount"] || 0), 0);
  lines.push(`\nTotal (shown): ${formatDollars(total)}`);

  return lines.join("\n");
}

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────
function formatDollars(amount) {
  if (!amount) return "$0";
  if (amount >= 1e9) return `$${(amount / 1e9).toFixed(1)}B`;
  if (amount >= 1e6) return `$${(amount / 1e6).toFixed(1)}M`;
  if (amount >= 1e3) return `$${(amount / 1e3).toFixed(0)}K`;
  return `$${amount.toFixed(0)}`;
}

function truncate(str, len) {
  return str.length > len ? str.substring(0, len) + "…" : str;
}

function getFiscalYear() {
  const now = new Date();
  // US fiscal year runs Oct 1 – Sep 30
  return now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear();
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = {
  getTopContractsByRecipient,
  getRecipientProfile,
  formatContractSummary,
  formatDollars,
};
