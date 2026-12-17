const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const RAW_HOST = ["raw", "githubusercontent", "com"].join(".");
const VEGA_REPO_RAW = `https://${RAW_HOST}/Zenda-Cross/vega-providers/main`;
const VEGA_URLS_JSON = `${VEGA_REPO_RAW}/urls.json`;

const DS_HOST = ["api", "deepseek", "com"].join(".");
const DEEPSEEK_ENDPOINT = `https://${DS_HOST}/chat/completions`;

const ROOT_DIR = path.join(__dirname, "..");
const PLUGIN_DIR = path.join(ROOT_DIR, "plugin");
const PROVIDERS_DIR = path.join(PLUGIN_DIR, "providers");
const ADDON_DIR = path.join(ROOT_DIR, "addon");
const STATE_FILE = path.join(ROOT_DIR, ".sync-state.json");

// Bump this whenever you change the prompt, so every provider is re-translated.
const PROMPT_VERSION = "2";

const MAX_RETRIES = 3;
const REQUEST_TIMEOUT_MS = 120000;
const DELAY_BETWEEN_PROVIDERS_MS = 1500;
// If more than this fraction of attempted translations fail, the run exits non-zero.
const MAX_FAILURE_RATIO = 0.5;

// Optional. Used so generated plugins can turn a TMDB id into a title.
// WARNING: this repo is public, so anything embedded in generated files is public too.
const TMDB_API_KEY = process.env.TMDB_API_KEY || "";

fs.mkdirSync(PROVIDERS_DIR, { recursive: true });
fs.mkdirSync(ADDON_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function sha(text) {
  return crypto.createHash("sha256").update(text).digest("hex").slice(0, 16);
}

// Only touch a file when its content actually changed (avoids noisy commits).
function writeIfChanged(filePath, content) {
  if (fs.existsSync(filePath) && fs.readFileSync(filePath, "utf8") === content) {
    return false;
  }
  fs.writeFileSync(filePath, content, "utf8");
  return true;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 30000) {
  return fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
}

async function fetchJson(url) {
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return res.json();
}

async function fetchText(url) {
  try {
    const res = await fetchWithTimeout(url);
    return res.ok ? await res.text() : null;
  } catch (err) {
    console.warn(`fetchText failed for ${url}: ${err.message}`);
    return null;
  }
}

// ---------------------------------------------------------------------------
// AI translation
// ---------------------------------------------------------------------------
function buildPrompt(providerId, providerName, postsTs, streamTs) {
  const tmdbNote = TMDB_API_KEY
    ? `const TMDB_API_KEY = "${TMDB_API_KEY}";`
    : `const TMDB_API_KEY = ""; // not configured`;

  return `Convert this Vega provider ("${providerName}", id: "${providerId}") into a standalone Nuvio local JavaScript plugin.

HARD REQUIREMENTS
- Plain JavaScript (CommonJS). No TypeScript syntax, no import/require of npm packages.
- Must end with: module.exports = { getStreams };
- Signature: async function getStreams(tmdbId, mediaType, seasonNum, episodeNum)
  - mediaType is "movie" or "tv". seasonNum and episodeNum are only set for "tv".
- Use only the global fetch(), URL, and regex/string parsing. Do not use axios or cheerio.
  Replace any cheerio usage with regex or string operations.
- Never use eval or new Function.
- Never throw: wrap everything in try/catch and return [] on failure.

HOW TO GO FROM tmdbId TO A STREAM
1. Resolve the title and year from TMDB:
   ${tmdbNote}
   GET https://api.themoviedb.org/3/{movie|tv}/{tmdbId}?api_key=KEY
   (movie: title, release_date; tv: name, first_air_date)
2. Read the live base domain from "${VEGA_URLS_JSON}" at runtime.
   It is a JSON object keyed by provider id. Use the entry for "${providerId}".
   If the key is missing, return [].
3. Port the logic of Vega's posts.ts (search / listing) to find the page matching the title.
4. Port the logic of stream.ts to extract playable links. For tv, select the right episode.
5. If the Vega code imports shared helpers or extractors that are not shown below,
   re-implement the minimum needed from what you can see. If that is impossible, return [].

OUTPUT FORMAT
Return an array of objects:
[{ name: "${providerName}", title: "...", url: "...", quality: "1080p", headers: {} }]
Use the real quality when the source states it.

Output ONLY valid JavaScript code. No markdown fences, no commentary.

=== Vega posts.ts ===
${postsTs || "// none"}

=== Vega stream.ts ===
${streamTs || "// none"}`;
}

function extractCode(text) {
  const fenced = text.match(/```(?:javascript|js)?\s*\n([\s\S]*?)```/i);
  return (fenced ? fenced[1] : text).trim();
}

function validateCode(code) {
  if (!code) throw new Error("empty output");
  new vm.Script(code); // throws SyntaxError if the code does not parse
  if (!/module\.exports\s*=\s*\{[^}]*getStreams/.test(code)) {
    throw new Error("missing module.exports = { getStreams }");
  }
  if (!/async\s+function\s+getStreams\s*\(/.test(code)) {
    throw new Error("missing async function getStreams(...)");
  }
  if (/\beval\s*\(|new\s+Function\s*\(/.test(code)) {
    throw new Error("forbidden construct (eval / new Function)");
  }
  if (/^\s*(import\s.+from|export\s)/m.test(code)) {
    throw new Error("ES module syntax found, CommonJS required");
  }
}

async function translateWithAI(providerId, providerName, postsTs, streamTs) {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) throw new Error("DEEPSEEK_API_KEY is not set");

  const prompt = buildPrompt(providerId, providerName, postsTs, streamTs);

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await fetchWithTimeout(
        DEEPSEEK_ENDPOINT,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: "deepseek-chat",
            temperature: 0.1,
            max_tokens: 8000,
            messages: [
              {
                role: "system",
                content:
                  "You are an expert JavaScript scraper developer. Output only valid, raw JavaScript code with no markdown formatting.",
              },
              { role: "user", content: prompt },
            ],
          }),
        },
        REQUEST_TIMEOUT_MS
      );

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        const err = new Error(`HTTP ${res.status} ${body.slice(0, 200)}`);
        err.status = res.status;
        throw err;
      }

      const data = await res.json();
      const choice = data?.choices?.[0];
      if (choice?.finish_reason === "length") {
        throw new Error("output truncated (finish_reason=length)");
      }

      const code = extractCode(choice?.message?.content || "");
      validateCode(code);
      return code;
    } catch (err) {
      console.error(`[${providerId}] attempt ${attempt}/${MAX_RETRIES} failed: ${err.message}`);
      // Auth or billing errors will not fix themselves on retry.
      if (err.status === 401 || err.status === 402) return null;
      if (attempt < MAX_RETRIES) await sleep(3000 * attempt);
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log("Fetching upstream Zenda-Cross manifest and urls.json...");
  const vegaManifest = await fetchJson(`${VEGA_REPO_RAW}/manifest.json`);
  const vegaUrls = await fetchJson(VEGA_URLS_JSON);

  if (!Array.isArray(vegaManifest)) {
    throw new Error("Upstream manifest.json is not an array, format may have changed");
  }

  let syncState = {};
  if (fs.existsSync(STATE_FILE)) {
    try {
      syncState = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
    } catch (err) {
      console.warn("Could not parse .sync-state.json, starting fresh:", err.message);
    }
  }
  const meta = syncState._meta || { manifestRevision: 0 };

  if (!TMDB_API_KEY) {
    console.warn("TMDB_API_KEY is not set: generated plugins will not be able to resolve titles.");
  }

  const scrapers = [];
  const registryProviders = [];

  let attempted = 0;
  let failed = 0;
  let changedCount = 0;

  for (const item of vegaManifest) {
    const id = item.value || item.id;
    const displayName = item.display_name || item.name || id;
    const version = item.version || "1.0.0";
    if (!id) continue;

    const providerFilePath = path.join(PROVIDERS_DIR, `${id}.js`);
    const postsTs = await fetchText(`${VEGA_REPO_RAW}/providers/${id}/posts.ts`);
    const streamTs = await fetchText(`${VEGA_REPO_RAW}/providers/${id}/stream.ts`);

    // Content hash instead of lengths, plus prompt version so prompt edits re-run everything.
    const fingerprint = sha(
      [PROMPT_VERSION, version, postsTs || "", streamTs || ""].join("\u0000")
    );

    const needsUpdate = !fs.existsSync(providerFilePath) || syncState[id] !== fingerprint;

    if (needsUpdate) {
      if (!postsTs && !streamTs) {
        console.warn(`[${id}] no source files found upstream, skipping`);
      } else {
        attempted++;
        console.log(`Syncing provider: ${displayName} (${id})...`);
        const code = await translateWithAI(id, displayName, postsTs, streamTs);

        if (code) {
          if (writeIfChanged(providerFilePath, code + "\n")) changedCount++;
          syncState[id] = fingerprint; // only recorded on success
        } else {
          failed++;
          console.error(`[${id}] translation failed, will retry next run`);
        }
        await sleep(DELAY_BETWEEN_PROVIDERS_MS);
      }
    }

    // Only list providers that actually have a generated file. No dead stubs.
    if (!fs.existsSync(providerFilePath)) continue;

    scrapers.push({
      id: `vega-${id}`,
      name: `${displayName} (Vega)`,
      description: `${displayName} synced from Zenda-Cross`,
      version,
      author: "Zenda-Cross",
      filename: `providers/${id}.js`, // relative to /plugin; rewritten for root manifest below
      supportedTypes: ["movie", "tv"],
      contentLanguage: "en",
      formats: ["mp4", "mkv"],
      enabled: true,
      supportsExternalPlayer: true,
    });

    registryProviders.push({
      id,
      name: displayName,
      version,
      domain: vegaUrls[id] || null,
    });
  }

  // Deterministic manifest version: only bumps when a provider file changed.
  if (changedCount > 0) meta.manifestRevision += 1;
  const manifestVersion = `1.0.${meta.manifestRevision}`;

  const baseManifest = {
    id: "zenda-cross-vega-bridge",
    name: "Zenda-Cross Vega Bridge",
    version: manifestVersion,
  };

  // Root manifest: paths relative to repo root.
  const rootManifest = {
    ...baseManifest,
    scrapers: scrapers.map((s) => ({ ...s, filename: `plugin/${s.filename}` })),
  };
  // plugin/manifest.json: paths relative to the plugin folder.
  const pluginManifest = { ...baseManifest, scrapers };

  // No updatedAt timestamp: it would force a commit on every run.
  const addonRegistry = {
    domains: vegaUrls,
    providers: registryProviders,
  };

  writeIfChanged(path.join(ROOT_DIR, "manifest.json"), JSON.stringify(rootManifest, null, 2) + "\n");
  writeIfChanged(path.join(PLUGIN_DIR, "manifest.json"), JSON.stringify(pluginManifest, null, 2) + "\n");
  writeIfChanged(path.join(ADDON_DIR, "providers-registry.json"), JSON.stringify(addonRegistry, null, 2) + "\n");

  syncState._meta = meta;
  writeIfChanged(STATE_FILE, JSON.stringify(syncState, null, 2) + "\n");

  console.log(
    `Done. Listed: ${scrapers.length} | Attempted: ${attempted} | Failed: ${failed} | Files changed: ${changedCount}`
  );

  if (attempted > 0 && failed / attempted > MAX_FAILURE_RATIO) {
    console.error("Too many translation failures, exiting with error so the workflow shows red.");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal sync error:", err);
  process.exit(1);
});
