/**
 * Apollo.io contact enrichment module.
 *
 * Uses the Apollo.io People Search API to find senior leaders at target
 * defense companies, then optionally reveals their emails via the
 * People Match / Enrich endpoint.
 *
 * Required env var:
 *   APOLLO_API_KEY  — your Apollo.io API key (free tier works for search)
 *
 * Apollo.io API docs: https://apolloio.github.io/apollo-api-docs/
 */
const axios = require("axios");
const { TARGET_ROLES } = require("../defense/companies");

const APOLLO_BASE = "https://api.apollo.io/api/v1";

// Maximum contacts to fetch per company in one call (Apollo free tier limit)
const DEFAULT_PER_PAGE = 25;

/**
 * Search Apollo.io for people matching given titles at a company.
 *
 * @param {string} companyName  - Company name as known to Apollo
 * @param {string[]} [titles]   - Optional title filter (defaults to TARGET_ROLES)
 * @param {number} [page]       - Page number (1-based)
 * @returns {Promise<{people: object[], total: number, hasMore: boolean}>}
 */
async function searchPeople(companyName, titles, page = 1) {
  const apiKey = process.env.APOLLO_API_KEY;
  if (!apiKey) throw new Error("APOLLO_API_KEY environment variable is not set.");

  const roleTitles = titles && titles.length ? titles : TARGET_ROLES;

  const payload = {
    api_key: apiKey,
    organization_names: [companyName],
    person_titles: roleTitles,
    page,
    per_page: DEFAULT_PER_PAGE,
    // Seniority filters map to: owner, founder, c_suite, partner, vp, head, director, manager
    person_seniorities: ["owner", "founder", "c_suite", "partner", "vp", "head", "director"],
  };

  const res = await axios.post(`${APOLLO_BASE}/mixed_people/search`, payload, {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-cache" },
  });

  const { people = [], pagination = {} } = res.data;
  const total = pagination.total_entries || people.length;
  const hasMore = page * DEFAULT_PER_PAGE < total;

  return { people, total, hasMore };
}

/**
 * Enrich a single person — attempts to reveal their verified email.
 * Uses Apollo's "people/match" endpoint.
 *
 * Note: each reveal consumes credits. Apollo free tier includes ~50/month.
 *
 * @param {object} person - { firstName, lastName, organizationName, linkedinUrl }
 * @returns {Promise<object>} enriched person object
 */
async function enrichPerson(person) {
  const apiKey = process.env.APOLLO_API_KEY;
  if (!apiKey) throw new Error("APOLLO_API_KEY environment variable is not set.");

  const payload = {
    api_key: apiKey,
    first_name: person.firstName,
    last_name: person.lastName,
    organization_name: person.organizationName,
    linkedin_url: person.linkedinUrl,
    reveal_personal_emails: false,
    reveal_phone_number: false,
  };

  const res = await axios.post(`${APOLLO_BASE}/people/match`, payload, {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-cache" },
  });

  return res.data.person || {};
}

/**
 * Fetch all pages of people for a company (up to maxPages).
 * Respects Apollo rate limits with a 1.2s delay between pages.
 *
 * @param {string} companyName
 * @param {string[]} [titles]
 * @param {number} [maxPages=4]  - Safety cap (4 * 25 = 100 contacts max)
 * @returns {Promise<object[]>}
 */
async function fetchAllPeopleForCompany(companyName, titles, maxPages = 4) {
  const allPeople = [];
  let page = 1;

  while (page <= maxPages) {
    const { people, hasMore } = await searchPeople(companyName, titles, page);
    allPeople.push(...people);

    if (!hasMore || people.length === 0) break;
    page++;

    // Respect Apollo rate limits (10 req/s on free tier)
    if (page <= maxPages) await delay(1200);
  }

  return allPeople;
}

/**
 * Convert an Apollo "person" object to our defense pipeline contact schema.
 *
 * @param {object} person - raw Apollo person object
 * @param {object} companyMeta - entry from TARGET_COMPANIES
 * @returns {object} contact ready for pipeline.addContact / bulkAddContacts
 */
function apolloPersonToContact(person, companyMeta) {
  const firstName  = person.first_name || "";
  const lastName   = person.last_name  || "";
  const name       = [firstName, lastName].filter(Boolean).join(" ");

  const org        = person.organization || {};
  const phones     = person.phone_numbers || [];
  const phone      = phones.length ? phones[0].raw_number : "";

  return {
    name,
    title:           person.title || "",
    company:         companyMeta ? companyMeta.name : (org.name || ""),
    division:        companyMeta ? companyMeta.division : "",
    sector:          companyMeta ? companyMeta.sector : "",
    linkedin:        person.linkedin_url || "",
    email:           person.email || "",
    phone,
    source:          "Apollo",
    stage:           "Identified",
    programArea:     companyMeta ? (companyMeta.focus || []).join(", ") : "",
    contractContext: "",
    nextAction:      "",
    notes:           `Apollo ID: ${person.id || ""}`,
  };
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = {
  searchPeople,
  enrichPerson,
  fetchAllPeopleForCompany,
  apolloPersonToContact,
};
