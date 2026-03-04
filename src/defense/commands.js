/**
 * WhatsApp command handlers for the defense sales pipeline.
 *
 * All commands are prefixed with "defense" OR use dedicated keywords
 * that don't conflict with the existing deal-flow commands.
 *
 * ─────────────────────────────────────────────────────────────
 * COMMAND REFERENCE
 * ─────────────────────────────────────────────────────────────
 *
 * defense help            — show this help
 * defense companies       — list all 17 target companies
 * defense summary         — pipeline breakdown by company & stage
 *
 * add contact: Name, Title, Company, Email, LinkedIn, Phone
 *                         — manually add a defense contact
 *
 * search company: Boeing  — all contacts at a company
 * search role: VP         — contacts matching a title keyword
 * search contact: Name    — search by contact name
 *
 * enrich: Northrop Grumman
 *                         — pull senior leaders from Apollo.io (needs APOLLO_API_KEY)
 *
 * contracts: Lockheed Martin
 *                         — fetch recent DoD contract awards from USAspending.gov
 *
 * defense stage: Name > NewStage
 *                         — update stage of a contact
 *
 * defense update: Name > field: value
 *                         — update any field of a defense contact
 */
const {
  addContact,
  findContacts,
  findContactsByCompany,
  updateContact,
  getDefenseSummary,
} = require("./pipeline");

const { TARGET_COMPANIES, DEFENSE_STAGES, findCompany } = require("./companies");
const { fetchAllPeopleForCompany, apolloPersonToContact } = require("../enrichment/apollo");
const { bulkAddContacts } = require("./pipeline");
const { getTopContractsByRecipient, formatContractSummary } = require("../enrichment/usaspending");

// ─────────────────────────────────────────────────────────────
// Help text
// ─────────────────────────────────────────────────────────────
const DEFENSE_HELP = `*Defense Pipeline Commands*

*Add a contact:*
\`add contact: Name, Title, Company, Email, LinkedIn, Phone\`

*Search contacts:*
\`search company: Boeing\`
\`search role: VP Business Development\`
\`search contact: John Smith\`

*Update a contact:*
\`defense stage: John Smith > Connected\`
\`defense update: John Smith > nextaction: Schedule call Q2\`

*Enrichment (Apollo.io):*
\`enrich: Northrop Grumman\`

*Contract intelligence (USAspending.gov):*
\`contracts: Lockheed Martin\`

*Pipeline overview:*
\`defense summary\`
\`defense companies\`

*Available stages:*
${DEFENSE_STAGES.join(" → ")}

*Updatable fields:* stage, title, email, phone, linkedin, division, programarea, nextaction, notes, contractcontext`;

// ─────────────────────────────────────────────────────────────
// Format a single contact row for display
// ─────────────────────────────────────────────────────────────
function formatContact(row, sheetRow) {
  const [
    name, title, company, division, sector, linkedin,
    email, phone, source, stage, programArea,
    contractCtx, nextAction, notes, dateAdded,
  ] = row;

  const lines = [
    `*${name || "Unknown"}* — ${title || "—"}`,
    `Company: ${company || "—"}${division ? ` / ${division}` : ""}${sector ? ` (${sector})` : ""}`,
    stage   ? `Stage: ${stage}`         : null,
    email   ? `Email: ${email}`         : null,
    phone   ? `Phone: ${phone}`         : null,
    linkedin ? `LinkedIn: ${linkedin}`  : null,
    programArea ? `Program: ${programArea}` : null,
    nextAction  ? `Next Action: ${nextAction}` : null,
    notes   ? `Notes: ${notes}`         : null,
    source  ? `Source: ${source}`       : null,
    `Added: ${dateAdded || "—"} | Row ${sheetRow}`,
  ];
  return lines.filter(Boolean).join("\n");
}

// ─────────────────────────────────────────────────────────────
// Parse "add contact: ..." command
// Format: Name, Title, Company, Email, LinkedIn, Phone, Notes
// ─────────────────────────────────────────────────────────────
function parseAddContact(text) {
  const body = text.replace(/^add\s+contact\s*:/i, "").trim();
  const parts = body.split(",").map((p) => p.trim());
  return {
    name:       parts[0] || "",
    title:      parts[1] || "",
    company:    parts[2] || "",
    email:      parts[3] || "",
    linkedin:   parts[4] || "",
    phone:      parts[5] || "",
    notes:      parts[6] || "",
    source:     "Manual",
  };
}

// ─────────────────────────────────────────────────────────────
// Parse "defense update: Name > field: value"
// ─────────────────────────────────────────────────────────────
function parseDefenseUpdate(text) {
  const body = text.replace(/^defense\s+update\s*:/i, "").trim();
  const [queryPart, updatePart] = body.split(">").map((s) => s.trim());
  if (!queryPart || !updatePart) return null;

  const colonIdx = updatePart.indexOf(":");
  if (colonIdx === -1) return null;

  return {
    query: queryPart,
    field: updatePart.substring(0, colonIdx).trim(),
    value: updatePart.substring(colonIdx + 1).trim(),
  };
}

// ─────────────────────────────────────────────────────────────
// Parse "defense stage: Name > NewStage"
// ─────────────────────────────────────────────────────────────
function parseStageUpdate(text) {
  const body = text.replace(/^defense\s+stage\s*:/i, "").trim();
  const [query, newStage] = body.split(">").map((s) => s.trim());
  if (!query || !newStage) return null;
  return { query, stage: newStage };
}

// ─────────────────────────────────────────────────────────────
// Main defense command dispatcher
// Returns a reply string, or null if the command is unrecognized.
// ─────────────────────────────────────────────────────────────
async function handleDefenseCommand(text) {
  const lower = text.toLowerCase().trim();

  // ── Help ──
  if (lower === "defense help" || lower === "defense") {
    return DEFENSE_HELP;
  }

  // ── Companies list ──
  if (lower === "defense companies" || lower === "target companies") {
    const lines = [`*Target Defense Companies (${TARGET_COMPANIES.length})*\n`];
    for (const c of TARGET_COMPANIES) {
      lines.push(`• *${c.name}* [${c.sector}] — ${c.division}`);
    }
    return lines.join("\n");
  }

  // ── Pipeline summary ──
  if (lower === "defense summary" || lower === "defense pipeline") {
    const { byStage, byCompany, total } = await getDefenseSummary();

    const stageLines = Object.entries(byStage)
      .filter(([, v]) => v > 0)
      .map(([s, v]) => `  ${s}: ${v}`);

    const companyLines = Object.entries(byCompany)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
      .map(([c, v]) => `  ${c}: ${v}`);

    return [
      `*Defense Pipeline Summary* (${total} contacts)\n`,
      "*By Stage:*",
      ...stageLines,
      "\n*By Company:*",
      ...companyLines,
    ].join("\n");
  }

  // ── Add contact ──
  if (/^add\s+contact\s*:/i.test(text)) {
    const contact = parseAddContact(text);
    if (!contact.name) {
      return (
        "Please provide at least a name.\n" +
        "Format: `add contact: Name, Title, Company, Email, LinkedIn, Phone`"
      );
    }
    await addContact(contact);
    return (
      `Added: *${contact.name}*` +
      (contact.title   ? ` — ${contact.title}`   : "") +
      (contact.company ? ` @ ${contact.company}` : "") +
      "\nStage: Identified" +
      `\nType \`search contact: ${contact.name}\` to verify.`
    );
  }

  // ── Search by company ──
  if (/^search\s+company\s*:/i.test(text)) {
    const query = text.replace(/^search\s+company\s*:/i, "").trim();
    if (!query) return "Please provide a company name. Example: `search company: Boeing`";

    const matches = await findContactsByCompany(query);
    if (!matches.length) return `No contacts found at "${query}".`;

    const results = matches
      .slice(0, 8)
      .map(({ row, sheetRow }) => formatContact(row, sheetRow))
      .join("\n\n──────────\n\n");

    const suffix =
      matches.length > 8
        ? `\n\n_...and ${matches.length - 8} more. Refine with_ \`search role: VP\``
        : "";
    return `*${matches.length} contact(s) at "${query}":*\n\n${results}${suffix}`;
  }

  // ── Search by role / title ──
  if (/^search\s+role\s*:/i.test(text)) {
    const query = text.replace(/^search\s+role\s*:/i, "").trim();
    if (!query) return "Please provide a role keyword. Example: `search role: VP`";

    const all = await findContacts(query);
    const matches = all.filter(({ row }) =>
      (row[1] || "").toLowerCase().includes(query.toLowerCase())
    );

    if (!matches.length) return `No contacts found with title containing "${query}".`;

    const results = matches
      .slice(0, 8)
      .map(({ row, sheetRow }) => formatContact(row, sheetRow))
      .join("\n\n──────────\n\n");

    const suffix = matches.length > 8
      ? `\n\n_...and ${matches.length - 8} more._`
      : "";
    return `*${matches.length} contact(s) with role "${query}":*\n\n${results}${suffix}`;
  }

  // ── Search by contact name ──
  if (/^search\s+contact\s*:/i.test(text)) {
    const query = text.replace(/^search\s+contact\s*:/i, "").trim();
    if (!query) return "Please provide a name. Example: `search contact: John Smith`";

    const matches = await findContacts(query);
    if (!matches.length) return `No contacts found matching "${query}".`;

    const results = matches
      .slice(0, 5)
      .map(({ row, sheetRow }) => formatContact(row, sheetRow))
      .join("\n\n──────────\n\n");

    const suffix = matches.length > 5 ? `\n\n_...and ${matches.length - 5} more._` : "";
    return `*${matches.length} result(s) for "${query}":*\n\n${results}${suffix}`;
  }

  // ── Enrich from Apollo.io ──
  if (/^enrich\s*:/i.test(text)) {
    const companyQuery = text.replace(/^enrich\s*:/i, "").trim();
    if (!companyQuery) {
      return "Please provide a company name. Example: `enrich: Northrop Grumman`";
    }

    if (!process.env.APOLLO_API_KEY) {
      return (
        "APOLLO_API_KEY is not configured.\n" +
        "Add it to your .env file to use Apollo.io enrichment.\n" +
        "Sign up free at https://app.apollo.io/"
      );
    }

    const companyMeta = findCompany(companyQuery);
    const apolloName = companyMeta ? companyMeta.apolloSearch : companyQuery;

    try {
      const people = await fetchAllPeopleForCompany(apolloName, null, 2);
      if (!people.length) {
        return `No senior contacts found for "${apolloName}" on Apollo.io.`;
      }

      const contacts = people.map((p) => apolloPersonToContact(p, companyMeta));
      const { added, skipped } = await bulkAddContacts(contacts);

      return (
        `*Apollo Enrichment — ${apolloName}*\n` +
        `Found: ${people.length} people\n` +
        `Added to pipeline: ${added}\n` +
        `Skipped (duplicates): ${skipped}\n\n` +
        `Type \`search company: ${companyQuery}\` to view them.`
      );
    } catch (err) {
      if (err.response?.status === 401) {
        return "Apollo.io API error: Invalid API key. Check APOLLO_API_KEY in .env.";
      }
      return `Apollo enrichment failed: ${err.message}`;
    }
  }

  // ── Contract intelligence (USAspending.gov) ──
  if (/^contracts\s*:/i.test(text)) {
    const companyQuery = text.replace(/^contracts\s*:/i, "").trim();
    if (!companyQuery) {
      return "Please provide a company name. Example: `contracts: Lockheed Martin`";
    }

    const companyMeta = findCompany(companyQuery);
    const searchName = companyMeta ? companyMeta.usaSpendingQ : companyQuery;

    try {
      const awards = await getTopContractsByRecipient(searchName, 8);
      return formatContractSummary(companyMeta ? companyMeta.name : companyQuery, awards);
    } catch (err) {
      return `USAspending.gov query failed: ${err.message}`;
    }
  }

  // ── Update stage shorthand ──
  if (/^defense\s+stage\s*:/i.test(text)) {
    const parsed = parseStageUpdate(text);
    if (!parsed) {
      return (
        "Format: `defense stage: Name > NewStage`\n" +
        "Stages: " + DEFENSE_STAGES.join(", ")
      );
    }

    if (!DEFENSE_STAGES.includes(parsed.stage)) {
      return (
        `"${parsed.stage}" is not a valid stage.\n` +
        "Valid stages: " + DEFENSE_STAGES.join(", ")
      );
    }

    const matches = await findContacts(parsed.query);
    if (!matches.length) return `No defense contacts found matching "${parsed.query}".`;
    if (matches.length > 1) {
      const names = matches
        .slice(0, 5)
        .map((m) => `• ${m.row[0]} @ ${m.row[2]} (row ${m.sheetRow})`)
        .join("\n");
      return `Multiple matches — be more specific:\n${names}`;
    }

    const { row, sheetRow } = matches[0];
    await updateContact(sheetRow, { stage: parsed.stage });
    return `Updated *${row[0]}* (${row[2]}): Stage → "${parsed.stage}"`;
  }

  // ── Generic field update ──
  if (/^defense\s+update\s*:/i.test(text)) {
    const parsed = parseDefenseUpdate(text);
    if (!parsed) {
      return (
        "Format: `defense update: Name > field: value`\n" +
        "Fields: stage, title, email, phone, linkedin, division, programarea, nextaction, notes"
      );
    }

    const matches = await findContacts(parsed.query);
    if (!matches.length) return `No defense contacts found matching "${parsed.query}".`;
    if (matches.length > 1) {
      const names = matches
        .slice(0, 5)
        .map((m) => `• ${m.row[0]} @ ${m.row[2]} (row ${m.sheetRow})`)
        .join("\n");
      return `Multiple matches — be more specific:\n${names}`;
    }

    const { row, sheetRow } = matches[0];
    await updateContact(sheetRow, { [parsed.field]: parsed.value });
    return `Updated *${row[0]}*: ${parsed.field} → "${parsed.value}"`;
  }

  // Not a defense command — return null so main router can handle
  return null;
}

/**
 * Quick check: does this text look like a defense command?
 * Used by the main router to decide whether to delegate here.
 */
function isDefenseCommand(text) {
  const lower = text.toLowerCase().trim();
  return (
    lower.startsWith("defense") ||
    lower.startsWith("add contact:") ||
    lower.startsWith("search company:") ||
    lower.startsWith("search role:") ||
    lower.startsWith("search contact:") ||
    lower.startsWith("enrich:") ||
    lower.startsWith("contracts:") ||
    lower === "target companies"
  );
}

module.exports = { handleDefenseCommand, isDefenseCommand };
