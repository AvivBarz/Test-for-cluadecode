#!/usr/bin/env node
/**
 * figma-to-slides.js
 *
 * Fetches a Figma file via the Figma REST API, extracts slide frames,
 * and creates a matching Google Slides presentation.
 *
 * Required env vars:
 *   FIGMA_ACCESS_TOKEN          – Figma personal access token
 *   GOOGLE_SERVICE_ACCOUNT_JSON – Google service-account JSON (string or path)
 *
 * Optional env vars:
 *   FIGMA_FILE_KEY   – override the hard-coded file key
 *   FIGMA_NODE_ID    – override the hard-coded starting node (e.g. "15-256")
 *   SLIDES_TITLE     – title for the new presentation
 */

require("dotenv").config();
const https = require("https");
const { google } = require("googleapis");
const { GoogleAuth } = require("google-auth-library");

// ── Config ────────────────────────────────────────────────────────────────────
const FIGMA_FILE_KEY =
  process.env.FIGMA_FILE_KEY || "s8y7RltpJ4ITyfMZDGd4ks";
const FIGMA_NODE_ID = process.env.FIGMA_NODE_ID || "15-256";
const FIGMA_TOKEN = process.env.FIGMA_ACCESS_TOKEN;
const SLIDES_TITLE =
  process.env.SLIDES_TITLE || "Metacentric Slide Deck (from Figma)";

if (!FIGMA_TOKEN) {
  console.error("[ERROR] FIGMA_ACCESS_TOKEN is not set.");
  process.exit(1);
}

// ── HTTP helper ───────────────────────────────────────────────────────────────
function httpsGet(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers }, (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try {
            resolve(JSON.parse(body));
          } catch {
            resolve(body);
          }
        } else {
          reject(
            new Error(
              `HTTP ${res.statusCode} for ${url}: ${body.substring(0, 300)}`
            )
          );
        }
      });
    });
    req.on("error", reject);
  });
}

// ── Figma API ─────────────────────────────────────────────────────────────────
const FIGMA_HEADERS = { "X-Figma-Token": FIGMA_TOKEN };

async function fetchFigmaFile() {
  const url = `https://api.figma.com/v1/files/${FIGMA_FILE_KEY}`;
  console.log(`[FIGMA] Fetching file: ${FIGMA_FILE_KEY}`);
  return httpsGet(url, FIGMA_HEADERS);
}

async function fetchFigmaNodes(nodeId) {
  // Figma node IDs use ":" in the API but "-" in the URL param
  const id = nodeId.replace(/-/g, ":");
  const url = `https://api.figma.com/v1/files/${FIGMA_FILE_KEY}/nodes?ids=${encodeURIComponent(id)}`;
  console.log(`[FIGMA] Fetching node: ${nodeId}`);
  return httpsGet(url, FIGMA_HEADERS);
}

async function fetchFigmaImages(nodeIds) {
  const ids = nodeIds.join(",");
  const url = `https://api.figma.com/v1/images/${FIGMA_FILE_KEY}?ids=${encodeURIComponent(ids)}&format=png&scale=2`;
  console.log(`[FIGMA] Fetching images for ${nodeIds.length} node(s)`);
  return httpsGet(url, FIGMA_HEADERS);
}

// ── Figma → slide data ────────────────────────────────────────────────────────

/**
 * Convert a Figma RGBA colour object to a Google Slides RGB colour object.
 * Figma values are 0–1 floats; Google Slides also expects 0–1 floats.
 */
function figmaColorToRgb(c) {
  if (!c) return null;
  return { red: c.r || 0, green: c.g || 0, blue: c.b || 0 };
}

/**
 * Walk a Figma node tree and return every TEXT node found.
 */
function extractTextNodes(node, results = []) {
  if (node.type === "TEXT") {
    results.push(node);
  }
  for (const child of node.children || []) {
    extractTextNodes(child, results);
  }
  return results;
}

/**
 * Return the first solid background fill colour from a node (or null).
 */
function getBackgroundColor(node) {
  const fills = node.fills || [];
  const solid = fills.find((f) => f.type === "SOLID" && f.visible !== false);
  return solid ? solid.color : null;
}

/**
 * Classify a text node as "title", "subtitle", or "body" based on font size.
 */
function classifyText(textNode) {
  const size = textNode.style?.fontSize || 12;
  if (size >= 32) return "title";
  if (size >= 20) return "subtitle";
  return "body";
}

/**
 * Determine the top-level frames (slides) from the Figma document.
 * Strategy: look at the node returned for the requested node ID; if it is a
 * FRAME itself, treat its children as individual slides.  If it is a CANVAS /
 * PAGE, treat its direct FRAME children as slides.
 */
function resolveSlideFrames(nodesData) {
  const nodeMap = nodesData.nodes;
  // nodesData.nodes is keyed by node ID (with ":" separator)
  const rootKey = Object.keys(nodeMap)[0];
  const rootNode = nodeMap[rootKey]?.document;

  if (!rootNode) {
    throw new Error("Could not resolve root node from Figma response.");
  }

  console.log(`[FIGMA] Root node type: ${rootNode.type}, name: ${rootNode.name}`);

  // If the root is itself a FRAME (a single slide), wrap it
  if (rootNode.type === "FRAME") {
    return [rootNode];
  }

  // Otherwise collect FRAME children (skip non-visible or GROUP containers)
  const frames = (rootNode.children || []).filter(
    (c) => c.type === "FRAME" && c.visible !== false
  );

  if (frames.length > 0) return frames;

  // Fallback: collect COMPONENT / COMPONENT_SET children
  return (rootNode.children || []).filter(
    (c) => c.type === "COMPONENT" && c.visible !== false
  );
}

/**
 * Convert an array of Figma FRAME nodes into an intermediate slide descriptor.
 */
function parseSlidesFromFrames(frames) {
  return frames.map((frame, idx) => {
    const textNodes = extractTextNodes(frame);
    const bgColor = getBackgroundColor(frame);

    // Separate text nodes by role
    const titleNodes = textNodes.filter((t) => classifyText(t) === "title");
    const subtitleNodes = textNodes.filter(
      (t) => classifyText(t) === "subtitle"
    );
    const bodyNodes = textNodes.filter((t) => classifyText(t) === "body");

    const title =
      titleNodes.map((t) => t.characters).join(" ") ||
      subtitleNodes.map((t) => t.characters).join(" ") ||
      frame.name ||
      `Slide ${idx + 1}`;

    const body = [
      ...subtitleNodes
        .filter((t) => !titleNodes.length)
        .map((t) => t.characters),
      ...bodyNodes.map((t) => t.characters),
    ]
      .filter(Boolean)
      .join("\n");

    return {
      id: frame.id,
      name: frame.name,
      title: title.trim(),
      body: body.trim(),
      bgColor,
      width: frame.absoluteBoundingBox?.width || 960,
      height: frame.absoluteBoundingBox?.height || 540,
    };
  });
}

// ── Google Slides API ─────────────────────────────────────────────────────────

function getSlidesAuth() {
  const credentials = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
    ? JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON)
    : (() => {
        try {
          return require("../credentials.json");
        } catch {
          return null;
        }
      })();

  if (!credentials) {
    throw new Error(
      "Google credentials not found. Set GOOGLE_SERVICE_ACCOUNT_JSON or provide credentials.json."
    );
  }

  return new GoogleAuth({
    credentials,
    scopes: [
      "https://www.googleapis.com/auth/presentations",
      "https://www.googleapis.com/auth/drive",
    ],
  });
}

async function getSlidesClient() {
  const auth = getSlidesAuth();
  return google.slides({ version: "v1", auth });
}

/**
 * Create a blank presentation and return its ID.
 */
async function createBlankPresentation(slides, title) {
  const client = await getSlidesClient();

  console.log(`[SLIDES] Creating presentation: "${title}"`);
  const res = await client.presentations.create({
    requestBody: { title },
  });

  const presentationId = res.data.presentationId;
  console.log(`[SLIDES] Created presentation: ${presentationId}`);

  // The new presentation always starts with 1 blank slide – reuse it for slide 0
  const firstSlideId = res.data.slides?.[0]?.objectId;

  const requests = [];

  slides.forEach((slide, idx) => {
    const slideObjId = idx === 0 ? firstSlideId : `slide_${idx}`;
    const titleBoxId = `title_${idx}`;
    const bodyBoxId = `body_${idx}`;

    // ── 1. Add slide (skip first – it already exists) ──────────────────────
    if (idx > 0) {
      requests.push({
        createSlide: {
          objectId: slideObjId,
          insertionIndex: idx,
          slideLayoutReference: { predefinedLayout: "BLANK" },
        },
      });
    }

    // ── 2. Background colour ───────────────────────────────────────────────
    if (slide.bgColor) {
      requests.push({
        updatePageProperties: {
          objectId: slideObjId,
          pageProperties: {
            pageBackgroundFill: {
              solidFill: {
                color: {
                  rgbColor: figmaColorToRgb(slide.bgColor),
                },
              },
            },
          },
          fields: "pageBackgroundFill",
        },
      });
    }

    // ── 3. Title text box ──────────────────────────────────────────────────
    requests.push(
      {
        createShape: {
          objectId: titleBoxId,
          shapeType: "TEXT_BOX",
          elementProperties: {
            pageObjectId: slideObjId,
            size: {
              height: { magnitude: 100, unit: "PT" },
              width: { magnitude: 620, unit: "PT" },
            },
            transform: {
              scaleX: 1,
              scaleY: 1,
              translateX: 30,
              translateY: 30,
              unit: "PT",
            },
          },
        },
      },
      {
        insertText: {
          objectId: titleBoxId,
          text: slide.title,
        },
      },
      {
        updateTextStyle: {
          objectId: titleBoxId,
          style: {
            fontSize: { magnitude: 32, unit: "PT" },
            bold: true,
            foregroundColor: {
              opaqueColor: {
                rgbColor: slide.bgColor
                  ? { red: 1, green: 1, blue: 1 }
                  : { red: 0.1, green: 0.1, blue: 0.1 },
              },
            },
          },
          fields: "fontSize,bold,foregroundColor",
          textRange: { type: "ALL" },
        },
      }
    );

    // ── 4. Body text box (only if there is body text) ─────────────────────
    if (slide.body) {
      requests.push(
        {
          createShape: {
            objectId: bodyBoxId,
            shapeType: "TEXT_BOX",
            elementProperties: {
              pageObjectId: slideObjId,
              size: {
                height: { magnitude: 270, unit: "PT" },
                width: { magnitude: 620, unit: "PT" },
              },
              transform: {
                scaleX: 1,
                scaleY: 1,
                translateX: 30,
                translateY: 145,
                unit: "PT",
              },
            },
          },
        },
        {
          insertText: {
            objectId: bodyBoxId,
            text: slide.body,
          },
        },
        {
          updateTextStyle: {
            objectId: bodyBoxId,
            style: {
              fontSize: { magnitude: 16, unit: "PT" },
              foregroundColor: {
                opaqueColor: {
                  rgbColor: slide.bgColor
                    ? { red: 0.9, green: 0.9, blue: 0.9 }
                    : { red: 0.2, green: 0.2, blue: 0.2 },
                },
              },
            },
            fields: "fontSize,foregroundColor",
            textRange: { type: "ALL" },
          },
        }
      );
    }
  });

  // Batch all requests
  console.log(
    `[SLIDES] Sending ${requests.length} batchUpdate request(s)...`
  );
  await client.presentations.batchUpdate({
    presentationId,
    requestBody: { requests },
  });

  return presentationId;
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  try {
    // 1. Fetch Figma nodes
    const nodesData = await fetchFigmaNodes(FIGMA_NODE_ID);

    // 2. Resolve slide frames
    const frames = resolveSlideFrames(nodesData);
    console.log(`[FIGMA] Found ${frames.length} slide frame(s).`);

    if (frames.length === 0) {
      console.warn("[WARN] No frames found. Check the FIGMA_NODE_ID.");
      process.exit(0);
    }

    // 3. Parse slides
    const slides = parseSlidesFromFrames(frames);
    slides.forEach((s, i) => {
      console.log(
        `  Slide ${i + 1}: "${s.title}" | body chars: ${s.body.length}`
      );
    });

    // 4. Create Google Slides presentation
    const presentationId = await createBlankPresentation(slides, SLIDES_TITLE);

    console.log("\n[DONE] Presentation created successfully!");
    console.log(
      `[DONE] Open it at: https://docs.google.com/presentation/d/${presentationId}/edit`
    );
  } catch (err) {
    console.error("[ERROR]", err.message || err);
    if (err.errors) {
      console.error("[DETAILS]", JSON.stringify(err.errors, null, 2));
    }
    process.exit(1);
  }
}

main();
