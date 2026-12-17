const fs = require("fs");
const path = require("path");

const VEGA_REPO_RAW = [
  "https://",
  "https://githubusercontent.com",
  "/Zenda-Cross/vega-providers/main"
].join("");

const VEGA_URLS_JSON = `${VEGA_REPO_RAW}/urls.json`;
const DEEPSEEK_ENDPOINT = ["https://", "https://deepseek.com", "/chat/completions"].join("");

const PLUGIN_DIR = path.join(__dirname, "..", "plugin");
const PROVIDERS_DIR = path.join(PLUGIN_DIR, "providers");
const ADDON_DIR = path.join(__dirname, "..", "addon");
const STATE_FILE = path.join(__dirname, "..", ".sync-state.json");

fs.mkdirSync(PROVIDERS_DIR, { recursive: true });
fs.mkdirSync(ADDON_DIR, { recursive: true });

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return res.json();
}

async function fetchText(url) {
  const res = await fetch(url);
  return res.ok ? res.text() : null;
}

async function translateWithAI(providerId, providerName, postsTs, streamTs) {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) return null;

  const prompt = `Convert this Vega provider ("${providerName}", id: "${providerId}") into a standalone Nuvio local JavaScript plugin.
Requirements:
- Must export: module.exports = { getStreams };
- Signature: async function getStreams(tmdbId, mediaType, seasonNum, episodeNum)
- Fetch live domain dynamically from "${VEGA_URLS_JSON}"
- Use standard fetch() and regex/string parsing (no external npm imports).
- Return an array of objects: [{ name: "${providerName}", title: "...", url: "...", quality: "1080p", headers: {} }]
- Output ONLY valid JavaScript code without markdown fences.

Vega posts.ts:
${postsTs || "// none"}

Vega stream.ts:
${streamTs || "// none"}`;

  try {
    const res = await fetch(DEEPSEEK_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: "deepseek-chat",
        messages: [
          {
            role: "system",
            content: "You are an expert JavaScript scraper developer. Output only valid, raw JavaScript code with no markdown formatting."
          },
          { role: "user", content: prompt }
        ],
        temperature: 0.1
      })
    });
    const data = await res.json();
    let code = data?.choices?.[0]?.message?.content || "";
    code = code.replace(/^```(?:javascript|js)?\n?/i, "").replace(/```$/i, "").trim();
    return code.includes("getStreams") ? code : null;
  } catch (err) {
    console.error(`AI translation failed for ${providerId}:`, err.message);
    return null;
  }
}

function generateStubPlugin(providerId, providerName) {
  return `// Auto-synced stub for ${providerName} (${providerId})
// Add DEEPSEEK_API_KEY in GitHub Secrets for automatic scraper translation.

async function getStreams(tmdbId, mediaType, seasonNum, episodeNum) {
  try {
    const urlsRes = await fetch("${VEGA_URLS_JSON}");
    const urls = await urlsRes.json();
    const baseUrl = urls["${providerId}"] || "";
    if (!baseUrl) return [];
    return [];
  } catch (err) {
    return [];
  }
}

module.exports = { getStreams };
`;
}

async function main() {
  console.log("Fetching upstream Zenda-Cross manifest and urls.json...");
  const vegaManifest = await fetchJson(`${VEGA_REPO_RAW}/manifest.json`);
  const vegaUrls = await fetchJson(VEGA_URLS_JSON);

  let syncState = {};
  if (fs.existsSync(STATE_FILE)) {
    syncState = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  }

  const nuvioManifest = {
    id: "zenda-cross-vega-bridge",
    name: "Zenda-Cross All Vega Providers (Auto-Synced)",
    version: new Date().toISOString().slice(0, 10).replace(/-/g, "."),
    scrapers: []
  };

  const addonRegistry = {
    updatedAt: new Date().toISOString(),
    domains: vegaUrls,
    providers: []
  };

  for (const item of vegaManifest) {
    const id = item.value || item.id;
    const displayName = item.display_name || item.name || id;
    const version = item.version || "1.0.0";
    if (!id) continue;

    const providerFilePath = path.join(PROVIDERS_DIR, `${id}.js`);
    const postsTs = await fetchText(`${VEGA_REPO_RAW}/providers/${id}/posts.ts`);
    const streamTs = await fetchText(`${VEGA_REPO_RAW}/providers/${id}/stream.ts`);
    const sourceFingerprint = `${version}:${(postsTs || "").length}:${(streamTs || "").length}`;

    const needsUpdate =
      !fs.existsSync(providerFilePath) || syncState[id] !== sourceFingerprint;

    if (needsUpdate) {
      console.log(`Syncing provider: ${displayName} (${id})...`);
      const translatedCode = await translateWithAI(id, displayName, postsTs, streamTs);
      const finalCode = translatedCode || generateStubPlugin(id, displayName);
      fs.writeFileSync(providerFilePath, finalCode, "utf8");
      syncState[id] = sourceFingerprint;
    } else {
      console.log(`Skipping unchanged provider: ${displayName} (${id})`);
    }

    nuvioManifest.scrapers.push({
      id: `vega-${id}`,
      name: `${displayName} (Vega)`,
      description: `${displayName} synced from Zenda-Cross`,
      version: version,
      author: "Zenda-Cross / Auto-Bridge",
      filename: `providers/${id}.js`,
      supportedTypes: ["movie", "tv"],
      enabled: true,
      formats: ["mp4", "mkv"],
      supportsExternalPlayer: true
    });

    addonRegistry.providers.push({
      id,
      name: displayName,
      version,
      domain: vegaUrls[id] || null
    });
  }

  fs.writeFileSync(
    path.join(PLUGIN_DIR, "manifest.json"),
    JSON.stringify(nuvioManifest, null, 2),
    "utf8"
  );
  fs.writeFileSync(
    path.join(ADDON_DIR, "providers-registry.json"),
    JSON.stringify(addonRegistry, null, 2),
    "utf8"
  );
  fs.writeFileSync(STATE_FILE, JSON.stringify(syncState, null, 2), "utf8");

  console.log(`Completed! Total providers synced: ${nuvioManifest.scrapers.length}`);
}

main().catch((err) => {
  console.error("Fatal sync error:", err);
  process.exit(1);
});
