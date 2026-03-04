/**
 * Bulk contact enrichment CLI script.
 *
 * Searches Apollo.io for senior leaders at one or all target companies,
 * then writes discovered contacts to the "Defense Pipeline" Google Sheet.
 *
 * Usage:
 *   # Enrich a single company
 *   node scripts/enrich-contacts.js --company "Northrop Grumman"
 *
 *   # Enrich all 17 target companies (takes several minutes)
 *   node scripts/enrich-contacts.js --all
 *
 *   # Enrich all US companies only
 *   node scripts/enrich-contacts.js --all --sector US
 *
 *   # Dry run — print what would be added without writing to sheet
 *   node scripts/enrich-contacts.js --company "BAE Systems" --dry-run
 *
 *   # Use custom role titles instead of defaults
 *   node scripts/enrich-contacts.js --company "Boeing Defense" --titles "VP Sales,CRO,Director BD"
 *
 * Required env vars:
 *   APOLLO_API_KEY         — Apollo.io API key
 *   SPREADSHEET_ID         — Google Sheet ID
 *   GOOGLE_SERVICE_ACCOUNT_JSON  (or credentials.json)
 */
require("dotenv").config();
const { TARGET_COMPANIES } = require("../src/defense/companies");
const { fetchAllPeopleForCompany, apolloPersonToContact } = require("../src/enrichment/apollo");
const { bulkAddContacts } = require("../src/defense/pipeline");

// ─────────────────────────────────────────────────────────────
// Parse CLI arguments
// ─────────────────────────────────────────────────────────────
function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        args[key] = next;
        i++;
      } else {
        args[key] = true;
      }
    }
  }
  return args;
}

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ─────────────────────────────────────────────────────────────
// Enrich a single company
// ─────────────────────────────────────────────────────────────
async function enrichCompany(companyMeta, customTitles, dryRun) {
  const titles = customTitles && customTitles.length ? customTitles : null;

  console.log(`\n  Searching Apollo for: ${companyMeta.apolloSearch}`);
  if (titles) console.log(`  Titles filter: ${titles.join(", ")}`);

  const people = await fetchAllPeopleForCompany(companyMeta.apolloSearch, titles, 3);

  if (!people.length) {
    console.log(`  No results found.`);
    return { found: 0, added: 0, skipped: 0 };
  }

  const contacts = people.map((p) => apolloPersonToContact(p, companyMeta));

  console.log(`  Found ${contacts.length} people:`);
  for (const c of contacts.slice(0, 5)) {
    console.log(`    • ${c.name} — ${c.title} (${c.email || "no email"})`);
  }
  if (contacts.length > 5) {
    console.log(`    ...and ${contacts.length - 5} more`);
  }

  if (dryRun) {
    console.log(`  [DRY RUN] Would add up to ${contacts.length} contacts.`);
    return { found: contacts.length, added: 0, skipped: 0 };
  }

  const { added, skipped } = await bulkAddContacts(contacts);
  console.log(`  Added: ${added} | Skipped (dupes): ${skipped}`);
  return { found: contacts.length, added, skipped };
}

// ─────────────────────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────────────────────
async function main() {
  const args = parseArgs(process.argv);

  // Validate env
  if (!process.env.APOLLO_API_KEY) {
    console.error("[ERROR] APOLLO_API_KEY is not set in .env");
    console.error("        Sign up for a free API key at https://app.apollo.io/");
    process.exit(1);
  }
  if (!process.env.SPREADSHEET_ID) {
    console.error("[ERROR] SPREADSHEET_ID is not set in .env");
    process.exit(1);
  }

  const dryRun      = !!args["dry-run"];
  const customTitles = args["titles"] ? args["titles"].split(",").map((t) => t.trim()) : null;
  const sectorFilter = args["sector"] ? args["sector"].toUpperCase() : null;

  if (dryRun) console.log("[DRY RUN MODE] No changes will be written to the sheet.\n");

  // Determine which companies to process
  let companies = [];

  if (args["all"]) {
    companies = sectorFilter
      ? TARGET_COMPANIES.filter((c) => c.sector.toUpperCase() === sectorFilter)
      : TARGET_COMPANIES;

    if (sectorFilter) {
      console.log(`Enriching all ${companies.length} companies in sector: ${sectorFilter}`);
    } else {
      console.log(`Enriching all ${companies.length} target companies...`);
    }
  } else if (args["company"]) {
    const q = args["company"].toLowerCase();
    const match = TARGET_COMPANIES.find(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.aliases || []).some((a) => a.toLowerCase().includes(q))
    );

    if (!match) {
      console.error(`[ERROR] Company not found: "${args["company"]}"`);
      console.error("Available companies:");
      TARGET_COMPANIES.forEach((c) => console.error(`  • ${c.name}`));
      process.exit(1);
    }

    companies = [match];
    console.log(`Enriching: ${match.name}`);
  } else {
    console.log("Usage:");
    console.log("  node scripts/enrich-contacts.js --company \"Northrop Grumman\"");
    console.log("  node scripts/enrich-contacts.js --all");
    console.log("  node scripts/enrich-contacts.js --all --sector US");
    console.log("  node scripts/enrich-contacts.js --company \"Boeing Defense\" --dry-run");
    console.log("  node scripts/enrich-contacts.js --company \"L3Harris\" --titles \"VP Sales,CRO\"");
    process.exit(0);
  }

  // Process companies sequentially to respect Apollo rate limits
  let totalFound   = 0;
  let totalAdded   = 0;
  let totalSkipped = 0;
  let errors       = 0;

  for (let i = 0; i < companies.length; i++) {
    const company = companies[i];
    console.log(`\n[${i + 1}/${companies.length}] ${company.name} [${company.sector}]`);

    try {
      const result = await enrichCompany(company, customTitles, dryRun);
      totalFound   += result.found;
      totalAdded   += result.added;
      totalSkipped += result.skipped;
    } catch (err) {
      errors++;
      if (err.response?.status === 401) {
        console.error(`  [ERROR] Apollo API key invalid or expired. Stopping.`);
        break;
      } else if (err.response?.status === 429) {
        console.error(`  [RATE LIMIT] Apollo rate limit hit — waiting 30s...`);
        await delay(30000);
        i--; // retry this company
      } else {
        console.error(`  [ERROR] ${err.message}`);
      }
    }

    // Polite delay between companies (avoid hammering Apollo)
    if (i < companies.length - 1) {
      const waitMs = 3000 + Math.random() * 2000;
      console.log(`  Waiting ${(waitMs / 1000).toFixed(1)}s before next company...`);
      await delay(waitMs);
    }
  }

  // ── Summary ──────────────────────────────────────────────
  console.log("\n" + "─".repeat(50));
  console.log("ENRICHMENT COMPLETE");
  console.log("─".repeat(50));
  console.log(`Companies processed : ${companies.length - errors}`);
  console.log(`Contacts found      : ${totalFound}`);
  console.log(`Added to pipeline   : ${totalAdded}`);
  console.log(`Skipped (dupes)     : ${totalSkipped}`);
  if (errors) console.log(`Errors              : ${errors}`);
  if (dryRun) console.log("\n[DRY RUN] No changes were made to the sheet.");
  else {
    console.log(`\nSheet: https://docs.google.com/spreadsheets/d/${process.env.SPREADSHEET_ID}`);
    console.log(`Tab: "Defense Pipeline"`);
  }
}

main().catch((err) => {
  console.error("[FATAL]", err.message);
  if (err.response?.data) console.error(JSON.stringify(err.response.data, null, 2));
  process.exit(1);
});
