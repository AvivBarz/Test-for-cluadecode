const { addLead, findLead, updateLead, getPipelineSummary, STAGES } = require("./sheets");
const { handleDefenseCommand, isDefenseCommand } = require("./defense/commands");

// ──────────────────────────────────────────────
// Help text
// ──────────────────────────────────────────────
const HELP_TEXT = `*Deal Flow Bot Commands* 📊

*Add a new lead:*
\`add lead: Name, Company, Stage, Phone, Email, Value\`
Example: \`add lead: John Doe, Acme Corp, Prospecting, +1234567890, john@acme.com, 50000\`

*Update a lead:*
\`update: Name or Company > field: new value\`
Example: \`update: John Doe > stage: Negotiation\`
Example: \`update: Acme Corp > notes: Follow up next week\`

*Search for leads:*
\`search: name or company\`
Example: \`search: Acme\`

*Pipeline summary:*
\`summary\` or \`pipeline\`

*Available stages:*
${STAGES.join(" → ")}

*Updatable fields:* stage, phone, email, dealValue, nextAction, notes, company

Type \`help\` to see this message again.`;

// ──────────────────────────────────────────────
// Parse an "add lead" command
// Format: add lead: Name, Company, Stage, Phone, Email, Value, Notes
// ──────────────────────────────────────────────
function parseAddLead(text) {
  // Strip the prefix "add lead:" or "add:"
  const body = text.replace(/^add\s+(lead\s*)?:/i, "").trim();
  const parts = body.split(",").map((p) => p.trim());

  return {
    name: parts[0] || "",
    company: parts[1] || "",
    stage: parts[2] || "Prospecting",
    phone: parts[3] || "",
    email: parts[4] || "",
    dealValue: parts[5] || "",
    notes: parts[6] || "",
  };
}

// ──────────────────────────────────────────────
// Parse an "update" command
// Format: update: Name or Company > field: value
// ──────────────────────────────────────────────
function parseUpdate(text) {
  const body = text.replace(/^update\s*:/i, "").trim();
  const [queryPart, updatePart] = body.split(">").map((s) => s.trim());

  if (!queryPart || !updatePart) return null;

  const colonIdx = updatePart.indexOf(":");
  if (colonIdx === -1) return null;

  const field = updatePart.substring(0, colonIdx).trim().toLowerCase();
  const value = updatePart.substring(colonIdx + 1).trim();

  // Normalize field aliases
  const fieldAliases = {
    stage: "stage",
    status: "stage",
    phone: "phone",
    tel: "phone",
    email: "email",
    value: "dealValue",
    deal: "dealValue",
    amount: "dealValue",
    action: "nextAction",
    "next action": "nextAction",
    note: "notes",
    notes: "notes",
    company: "company",
    name: "name",
  };

  const normalizedField = fieldAliases[field];
  if (!normalizedField) return null;

  return { query: queryPart, field: normalizedField, value };
}

// ──────────────────────────────────────────────
// Format a lead row into a readable message
// ──────────────────────────────────────────────
function formatLead(row, sheetRow) {
  const [name, company, stage, phone, email, dealValue, nextAction, notes, dateAdded, lastUpdated] = row;
  const lines = [
    `*${name || "Unknown"}* — ${company || "—"}`,
    `Stage: ${stage || "—"}`,
    phone ? `Phone: ${phone}` : null,
    email ? `Email: ${email}` : null,
    dealValue ? `Deal Value: ${dealValue}` : null,
    nextAction ? `Next Action: ${nextAction}` : null,
    notes ? `Notes: ${notes}` : null,
    `Added: ${dateAdded || "—"} | Updated: ${lastUpdated || "—"}`,
    `_(row ${sheetRow})_`,
  ];
  return lines.filter(Boolean).join("\n");
}

// ──────────────────────────────────────────────
// Main command handler — returns a reply string
// ──────────────────────────────────────────────
async function handleCommand(text) {
  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();

  // ── Help ──
  if (lower === "help" || lower === "?" || lower === "start") {
    return HELP_TEXT;
  }

  // ── Pipeline summary ──
  if (lower === "summary" || lower === "pipeline" || lower === "status") {
    const { summary, total } = await getPipelineSummary();
    const lines = [`*Pipeline Summary* (${total} total leads)\n`];
    for (const [stage, count] of Object.entries(summary)) {
      if (count > 0) lines.push(`• ${stage}: ${count}`);
    }
    return lines.join("\n");
  }

  // ── Add lead ──
  if (/^add\s+(lead\s*)?:/i.test(trimmed)) {
    const lead = parseAddLead(trimmed);
    if (!lead.name) {
      return "Please provide at least a name.\nFormat: `add lead: Name, Company, Stage, Phone, Email, Value`";
    }
    await addLead(lead);
    return (
      `Added lead: *${lead.name}*` +
      (lead.company ? ` (${lead.company})` : "") +
      (lead.stage ? ` — Stage: ${lead.stage}` : "") +
      "\nType `search: " + lead.name + "` to verify."
    );
  }

  // ── Update lead ──
  if (/^update\s*:/i.test(trimmed)) {
    const parsed = parseUpdate(trimmed);
    if (!parsed) {
      return (
        "Could not parse the update command.\n" +
        "Format: `update: Name or Company > field: new value`\n" +
        "Example: `update: John Doe > stage: Negotiation`"
      );
    }

    const matches = await findLead(parsed.query);
    if (matches.length === 0) {
      return `No leads found matching "${parsed.query}". Try \`search: ${parsed.query}\` first.`;
    }
    if (matches.length > 1) {
      const names = matches.map((m) => `• ${m.row[0]} (${m.row[1]}) — row ${m.sheetRow}`).join("\n");
      return `Multiple matches found. Be more specific:\n${names}`;
    }

    const { row, sheetRow } = matches[0];
    await updateLead(sheetRow, { [parsed.field]: parsed.value });
    return `Updated *${row[0]}*: ${parsed.field} → "${parsed.value}"`;
  }

  // ── Search ──
  if (/^search\s*:/i.test(trimmed)) {
    const query = trimmed.replace(/^search\s*:/i, "").trim();
    if (!query) return "Please provide a search term. Example: `search: Acme`";

    const matches = await findLead(query);
    if (matches.length === 0) return `No leads found matching "${query}".`;

    const results = matches
      .slice(0, 5) // cap at 5 results
      .map(({ row, sheetRow }) => formatLead(row, sheetRow))
      .join("\n\n──────────\n\n");

    const suffix = matches.length > 5 ? `\n\n_...and ${matches.length - 5} more results. Refine your search._` : "";
    return `*Found ${matches.length} result(s):*\n\n${results}${suffix}`;
  }

  // ── Defense pipeline commands ──
  if (isDefenseCommand(trimmed)) {
    const defenseReply = await handleDefenseCommand(trimmed);
    if (defenseReply !== null) return defenseReply;
  }

  // ── Unknown command ──
  return `Didn't recognize that command.\nType \`help\` for deal-flow commands or \`defense help\` for the defense pipeline.`;
}

module.exports = { handleCommand };
