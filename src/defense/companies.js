/**
 * Defense industry target companies and senior role titles to prospect.
 *
 * Each company entry includes:
 *  - name          : canonical name used in the sheet
 *  - aliases       : alternate names / abbreviations (used when querying APIs)
 *  - division      : most relevant business unit for maritime / defense autonomy
 *  - sector        : US / EU / UK / IL
 *  - hq            : headquarters location
 *  - linkedinSlug  : slug used in linkedin.com/company/<slug>
 *  - apolloSearch  : exact string to pass to Apollo "organization_names" filter
 *  - usaSpendingQ  : search string for USAspending.gov recipient_search_text
 *  - focus         : relevant program areas
 */
const TARGET_COMPANIES = [
  {
    name: "Boeing Defense",
    aliases: ["Boeing", "Boeing Defense Space & Security", "BDS"],
    division: "Defense, Space & Security",
    sector: "US",
    hq: "Arlington, VA",
    linkedinSlug: "boeing",
    apolloSearch: "Boeing Defense",
    usaSpendingQ: "Boeing Defense Space",
    focus: ["Maritime Patrol", "Autonomous Systems", "Naval Airborne"],
  },
  {
    name: "Northrop Grumman",
    aliases: ["Northrop Grumman Corporation", "NGC"],
    division: "Mission Systems / Marine Systems",
    sector: "US",
    hq: "Falls Church, VA",
    linkedinSlug: "northrop-grumman",
    apolloSearch: "Northrop Grumman",
    usaSpendingQ: "Northrop Grumman",
    focus: ["Unmanned Maritime", "Undersea Systems", "Mission Systems"],
  },
  {
    name: "HII (Huntington Ingalls)",
    aliases: ["HII", "Huntington Ingalls Industries", "HII Mission Technologies"],
    division: "Technical Solutions / Unmanned Systems",
    sector: "US",
    hq: "Newport News, VA",
    linkedinSlug: "huntington-ingalls-industries",
    apolloSearch: "Huntington Ingalls Industries",
    usaSpendingQ: "Huntington Ingalls",
    focus: ["Unmanned Surface Vessels", "Subsea", "Shipbuilding"],
  },
  {
    name: "L3Harris Technologies",
    aliases: ["L3Harris", "Harris Corporation", "L3 Technologies"],
    division: "Integrated Mission Systems",
    sector: "US",
    hq: "Melbourne, FL",
    linkedinSlug: "l3harris-technologies",
    apolloSearch: "L3Harris Technologies",
    usaSpendingQ: "L3Harris Technologies",
    focus: ["Maritime C2", "Autonomous Surface", "Sensors"],
  },
  {
    name: "Lockheed Martin",
    aliases: ["LMT", "Lockheed Martin Corporation"],
    division: "Rotary & Mission Systems / Maritime",
    sector: "US",
    hq: "Bethesda, MD",
    linkedinSlug: "lockheed-martin",
    apolloSearch: "Lockheed Martin",
    usaSpendingQ: "Lockheed Martin",
    focus: ["Maritime Patrol Aircraft", "Unmanned Systems", "Naval Integration"],
  },
  {
    name: "General Dynamics",
    aliases: ["GD", "General Dynamics Corporation", "GDMS", "Bath Iron Works"],
    division: "Mission Systems / NASSCO / Bath Iron Works",
    sector: "US",
    hq: "Reston, VA",
    linkedinSlug: "general-dynamics",
    apolloSearch: "General Dynamics",
    usaSpendingQ: "General Dynamics",
    focus: ["Submarines", "Surface Combatants", "Maritime C4ISR"],
  },
  {
    name: "Kongsberg Maritime",
    aliases: ["Kongsberg", "KONGSBERG", "Kongsberg Gruppen"],
    division: "Autonomous & Remotely Operated Systems",
    sector: "EU",
    hq: "Kongsberg, Norway",
    linkedinSlug: "kongsberg-maritime",
    apolloSearch: "Kongsberg Maritime",
    usaSpendingQ: "Kongsberg Maritime",
    focus: ["AUV", "USV", "Sensor Integration", "Maritime Autonomy"],
  },
  {
    name: "Saab",
    aliases: ["Saab AB", "Saab Kockums"],
    division: "Kockums / Underwater Systems",
    sector: "EU",
    hq: "Stockholm, Sweden",
    linkedinSlug: "saab",
    apolloSearch: "Saab",
    usaSpendingQ: "Saab",
    focus: ["Submarines", "AUV", "Underwater Warfare"],
  },
  {
    name: "Helsing",
    aliases: ["Helsing GmbH", "Helsing AI"],
    division: "AI-enabled Defense Systems",
    sector: "EU",
    hq: "Munich, Germany",
    linkedinSlug: "helsing",
    apolloSearch: "Helsing",
    usaSpendingQ: "Helsing",
    focus: ["AI Sensor Fusion", "Maritime AI", "Defense AI Platform"],
  },
  {
    name: "Saronic Technologies",
    aliases: ["Saronic"],
    division: "Autonomous Surface Vessels",
    sector: "US",
    hq: "Austin, TX",
    linkedinSlug: "saronic-technologies",
    apolloSearch: "Saronic Technologies",
    usaSpendingQ: "Saronic Technologies",
    focus: ["Autonomous Surface Vessels", "Naval Autonomy"],
  },
  {
    name: "Blue Water Autonomy",
    aliases: ["Blue Water"],
    division: "Maritime Autonomy",
    sector: "US",
    hq: "United States",
    linkedinSlug: "blue-water-autonomy",
    apolloSearch: "Blue Water Autonomy",
    usaSpendingQ: "Blue Water Autonomy",
    focus: ["Open-Ocean Autonomy", "Long-Range USV"],
  },
  {
    name: "BAE Systems",
    aliases: ["BAE", "BAE Systems plc"],
    division: "Maritime / Submarines / Naval Guns",
    sector: "UK",
    hq: "London, UK",
    linkedinSlug: "bae-systems",
    apolloSearch: "BAE Systems",
    usaSpendingQ: "BAE Systems",
    focus: ["Submarines", "Surface Ships", "Naval Weapons", "Autonomy"],
  },
  {
    name: "Thales",
    aliases: ["Thales Group", "Thales SA"],
    division: "Naval & Cyber Systems",
    sector: "EU",
    hq: "La Défense, France",
    linkedinSlug: "thales",
    apolloSearch: "Thales",
    usaSpendingQ: "Thales",
    focus: ["Sonar Systems", "Naval Sensors", "Maritime C2"],
  },
  {
    name: "Atlas Elektronik (TKMS)",
    aliases: ["Atlas Elektronik", "TKMS", "ThyssenKrupp Marine Systems"],
    division: "Underwater Systems / Mine Countermeasures",
    sector: "EU",
    hq: "Bremen, Germany",
    linkedinSlug: "atlas-elektronik",
    apolloSearch: "Atlas Elektronik",
    usaSpendingQ: "Atlas Elektronik",
    focus: ["Torpedoes", "AUV", "Mine Warfare", "Sonar"],
  },
  {
    name: "Exail Technologies",
    aliases: ["Exail", "ECA Group", "iXblue"],
    division: "Naval & Subsea Robotics",
    sector: "EU",
    hq: "Saint-Germain-en-Laye, France",
    linkedinSlug: "exail-technologies",
    apolloSearch: "Exail Technologies",
    usaSpendingQ: "Exail Technologies",
    focus: ["AUV/USV", "Inertial Navigation", "Mine Countermeasures"],
  },
  {
    name: "Teledyne/Gavia",
    aliases: ["Teledyne Technologies", "Teledyne Marine", "Gavia", "Teledyne Gavia"],
    division: "Marine Systems / AUV",
    sector: "US",
    hq: "Thousand Oaks, CA",
    linkedinSlug: "teledyne-technologies",
    apolloSearch: "Teledyne Technologies",
    usaSpendingQ: "Teledyne Technologies",
    focus: ["AUV", "Marine Instruments", "Imaging Systems"],
  },
  {
    name: "Israel Aerospace Industries",
    aliases: ["IAI", "IAI Ltd", "Israel Aerospace"],
    division: "Naval Systems / UAS",
    sector: "IL",
    hq: "Lod, Israel",
    linkedinSlug: "israel-aerospace-industries",
    apolloSearch: "Israel Aerospace Industries",
    usaSpendingQ: "Israel Aerospace Industries",
    focus: ["Naval Systems", "USV/UUV", "Maritime Patrol", "C4ISR"],
  },
];

/**
 * Senior roles to target across all companies.
 * These are used as filters in Apollo.io people searches.
 */
const TARGET_ROLES = [
  "VP Business Development",
  "Vice President Business Development",
  "VP Sales",
  "Vice President Sales",
  "Chief Revenue Officer",
  "CRO",
  "Chief Business Development Officer",
  "Director of Business Development",
  "Director Business Development",
  "Business Development Director",
  "Director of Sales",
  "VP Programs",
  "Vice President Programs",
  "VP Strategy",
  "VP International",
  "President",
  "General Manager",
  "SVP",
  "EVP",
  "Senior Vice President",
  "Executive Vice President",
  "Program Director",
  "Head of Business Development",
  "Head of Sales",
  "Managing Director",
];

/**
 * Defense pipeline stages (ordered).
 */
const DEFENSE_STAGES = [
  "Identified",
  "Researched",
  "Outreach Sent",
  "Connected",
  "Meeting Booked",
  "Meeting Done",
  "Proposal Stage",
  "Closed Won",
  "Closed Lost",
  "On Hold",
];

/**
 * Program area categories for tagging contacts.
 */
const PROGRAM_AREAS = [
  "Maritime Autonomy",
  "Unmanned Surface Vessel (USV)",
  "Autonomous Underwater Vehicle (AUV)",
  "Mine Countermeasures",
  "Submarines",
  "Surface Combatants",
  "Naval C2 / C4ISR",
  "Sensors / Sonar",
  "AI / Software",
  "Naval Weapons",
  "Maritime Patrol",
  "Other",
];

/**
 * Look up a company by name or alias (case-insensitive).
 */
function findCompany(query) {
  const q = query.toLowerCase().trim();
  return TARGET_COMPANIES.find(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.aliases.some((a) => a.toLowerCase().includes(q))
  );
}

module.exports = {
  TARGET_COMPANIES,
  TARGET_ROLES,
  DEFENSE_STAGES,
  PROGRAM_AREAS,
  findCompany,
};
