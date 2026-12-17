const fs = require("fs");
const path = require("path");

const VEGA_RAW_BASE = "https://raw.githubusercontent.com/Zenda-Cross/vega-providers/main";
const STATE_FILE = path.join(__dirname, "..", ".sync-state.json");
const PLUGIN_DIR = path.join(__dirname, "..", "plugin");
const PROVIDERS_DIR = path.join(PLUGIN_DIR, "providers");
const ADDON_DIR = path.join(__dirname, "..", "addon");

fs.mkdirSync(PROVIDERS_DIR, { recursive: true });
fs.mkdirSync(ADDON_DIR, { recursive: true });

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  return res.json();
}

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) return null;
  return res.text();
}

async function translateWithAI(providerId, providerName, postsTs, streamTs) {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) return null;

  const prompt = `Convert this Vega provider ("${providerName}", id: "${providerId}") into a standalone Nuvio local JavaScript plugin.
Requirements:
- Must export: module.exports = { getStreams };
- Signature: async function getStreams(tmdbId, mediaType, seasonNum, episodeNum)
- Fetch live domain dynamically from "https://raw.githubusercontent.com/Zenda-Cross/vega-providers/main/urls.json" using key "${providerId}"
- Use standard fetch() and regex/string parsing (no external npm imports).
- Return an array of objects: [{ name: "${providerName}", title: "...", url: "...", quality: "1080p", headers: {} }]
- Output ONLY valid JavaScript code without markdown fences.

Vega posts.ts:
${postsTs || "// none"}

Vega stream.ts:
${streamTs || "// none"}`;

  try {
    const res = await fetch("https://api.deepseek.com/chat/completions", {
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
    console.error(`DeepSeek translation failed for ${providerId}:`, err.message);
    return null;
  }
}

function buildFallbackStub(providerId, providerName) {
  return `// Auto-synced stub for ${providerName} (${providerId})
const VEGA_URLS = "https://raw.githubusercontent.com/Zenda-Cross/vega-providers/main/urls.json";

async function getStreams(tmdbId, mediaType, seasonNum, episodeNum) {
  try {
    const urls = await (await fetch(VEGA_URLS)).json();
    const baseUrl = urls["${providerId}"] || "";
    if (!baseUrl) return [];
    return [];
  } catch (e) {
    return [];
  }
}

module.exports = { getStreams };
`;
}

async function main() {
  console.log("Fetching upstream Zenda-Cross/vega-providers manifest...");
  const vegaManifest = await fetchJson(`${VEGA_RAW_BASE}/manifest.json`);
  const vegaUrls = await fetchJson(`${VEGA_RAW_BASE}/urls.json`);

  const providerList = Array.isArray(vegaManifest)
    ? vegaManifest
    : vegaManifest.providers || Object.values(vegaManifest);

  let prevState = {};
  if (fs.existsSync(STATE_FILE)) {
    prevState = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  }

  const nextState = {};
  const nuvioScrapers = [];
  const addonRegistry = [];

  for (const item of providerList) {
    const id = item.value || item.id || item.name;
    if (!id) continue;

    const name = item.display_name || item.name || id;
    const version = item.version || "1.0.0";
    const type = (item.type || "").toLowerCase();
    const supportedTypes = type === "movie" ? ["movie"] : type === "series" ? ["tv"] : ["movie", "tv"];

    const postsTs = await fetchText(`${VEGA_RAW_BASE}/providers/${id}/posts.ts`);
    const streamTs = await fetchText(`${VEGA_RAW_BASE}/providers/${id}/stream.ts`);
    const codeSignature = `${version}:${(postsTs || "").length}:${(streamTs || "").length}`;

    nextState[id] = codeSignature;
    const targetFile = path.join(PROVIDERS_DIR, `${id}.js`);
    const isUpdated = prevState[id] !== codeSignature || !fs.existsSync(targetFile);

    if (isUpdated) {
      console.log(`Syncing new/updated provider: ${name} (${id}) v${version}`);
      const aiCode = await translateWithAI(id, name, postsTs, streamTs);
      const finalCode = aiCode || buildFallbackStub(id, name);
      fs.writeFileSync(targetFile, finalCode, "utf8");
    }

    nuvioScrapers.push({
      id: `vega-${id}`,
      name: `${name} (Vega)`,
      version,
      filename: `plugin/providers/${id}.js`,
      supportedTypes
    });

    addonRegistry.push({
      id,
      name,
      version,
      domain: vegaUrls[id] || null,
      supportedTypes,
      rawPluginUrl: `plugin/providers/${id}.js`
    });
  }

  const nuvioPluginManifest = {
    name: "Zenda-Cross All Vega Providers (Auto-Synced)",
    version: new Date().toISOString().slice(0, 10).replace(/-/g, "."),
    scrapers: nuvioScrapers
  };
  fs.writeFileSync(
    path.join(PLUGIN_DIR, "manifest.json"),
    JSON.stringify(nuvioPluginManifest, null, 2),
    "utf8"
  );

  fs.writeFileSync(
    path.join(ADDON_DIR, "providers-registry.json"),
    JSON.stringify({ updatedAt: new Date().toISOString(), providers: addonRegistry }, null, 2),
    "utf8"
  );

  fs.writeFileSync(STATE_FILE, JSON.stringify(nextState, null, 2), "utf8");
  console.log(`Done! Synced ${nuvioScrapers.length} providers.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
