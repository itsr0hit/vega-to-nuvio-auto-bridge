/**
 * Offline tests (no real streaming sites are contacted).
 *  1. Builds a fake upstream with one fake provider that follows the Vega contract
 *     (posts/meta/episodes/stream) and checks the whole adapter flow against a mocked fetch.
 *  2. Smoke-tests every generated plugin in plugin/providers: it must load in a bare sandbox
 *     and return [] (not throw) when nothing can be found.
 *
 * Run: npm test
 */
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { execFileSync } = require("child_process");

const ROOT = path.join(__dirname, "..");

function loadPlugin(file, fetchImpl, quiet = false) {
  const noop = () => {};
  const sandbox = {
    fetch: fetchImpl,
    console: quiet ? { log: noop, warn: noop, error: noop, info: noop, debug: noop } : console,
    setTimeout, clearTimeout,
    AbortController, URL, URLSearchParams,
    TextDecoder, TextEncoder, atob, btoa, Buffer,
    module: { exports: {} },
  };
  sandbox.exports = sandbox.module.exports;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(file, "utf8"), sandbox, { filename: file });
  return sandbox.module.exports;
}

// Results come from another vm realm; copy them into plain host objects before comparing.
const plain = (x) => JSON.parse(JSON.stringify(x));

function resp(body, status = 200) {
  const isJson = typeof body === "object";
  const text = isJson ? JSON.stringify(body) : String(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: "",
    url: "",
    headers: new Map([["content-type", isJson ? "application/json" : "text/html"]]),
    text: async () => text,
    json: async () => JSON.parse(text),
    arrayBuffer: async () => Buffer.from(text).buffer,
  };
}

// ---------------------------------------------------------------------------
// 1. fake provider end-to-end
// ---------------------------------------------------------------------------
const FAKE_POSTS = `
exports.getSearchPosts = async function ({ searchQuery, providerContext }) {
  const { axios, cheerio } = providerContext;
  const res = await axios.get("https://fake.site/search?q=" + encodeURIComponent(searchQuery), { timeout: 5000 });
  const $ = cheerio.load(res.data);
  return $("a.post").map((i, el) => ({ title: $(el).text().trim(), link: $(el).attr("href"), image: "" })).get();
};`;

const FAKE_META = `
exports.getMeta = async function ({ link, providerContext }) {
  const { axios, cheerio } = providerContext;
  const res = await axios.get(link);
  const $ = cheerio.load(res.data);
  const title = $("h1").text().trim();
  if (link.includes("/tv/")) {
    return {
      title, image: "", synopsis: "", imdbId: "", type: "series",
      linkList: [
        { title: "Season 1 [720p]", quality: "720", directLinks: [
          { title: "Episode 1", link: "https://fake.site/ep/s1e1" },
          { title: "Episode 2", link: "https://fake.site/ep/s1e2" } ] },
        { title: "Season 2 [1080p]", quality: "1080", episodesLink: "https://fake.site/eps/season2" },
      ],
    };
  }
  const links = $("a.dl").map((i, el) => ({ title: $(el).text(), link: $(el).attr("href") })).get();
  return {
    title, image: "", synopsis: "", imdbId: "", type: "movie",
    linkList: [{ title: "Download", quality: "1080", directLinks: links }],
  };
};`;

const FAKE_EPISODES = `
exports.getEpisodes = async function ({ url, providerContext }) {
  const res = await providerContext.axios.get(url);
  return res.data.episodes;
};`;

const FAKE_STREAM = `
exports.getStream = async function ({ link, type, providerContext }) {
  const res = await providerContext.axios.get(link);
  return [
    { server: "FakeCDN", link: res.data.url, type: "m3u8", quality: res.data.quality, headers: { Referer: "https://fake.site/" } },
    { server: "DrmServer", link: "https://drm.fake/x.mpd", type: "mpd", drm: { type: "widevine" } },
  ];
};`;

function fakeFetch(url, init) {
  url = String(url);
  if (url.startsWith("https://api.themoviedb.org/3/movie/603")) {
    return resp({ title: "The Matrix", original_title: "The Matrix", release_date: "1999-03-31", external_ids: { imdb_id: "tt0133093" } });
  }
  if (url.startsWith("https://api.themoviedb.org/3/tv/1399")) {
    return resp({ name: "Game of Thrones", original_name: "Game of Thrones", first_air_date: "2011-04-17" });
  }
  if (url.startsWith("https://fake.site/search?q=The%20Matrix")) {
    return resp(`<a class="post" href="https://fake.site/m/reloaded">The Matrix Reloaded (2003)</a>
                 <a class="post" href="https://fake.site/m/matrix">The Matrix (1999) 1080p</a>`);
  }
  if (url.startsWith("https://fake.site/search?q=Game%20of%20Thrones")) {
    return resp(`<a class="post" href="https://fake.site/tv/got">Game of Thrones (2011)</a>`);
  }
  if (url === "https://fake.site/m/matrix") {
    return resp(`<h1>The Matrix</h1><a class="dl" href="https://fake.site/dl/1">Server 1</a><a class="dl" href="https://fake.site/dl/2">Server 2</a>`);
  }
  if (url === "https://fake.site/tv/got") return resp(`<h1>Game of Thrones</h1>`);
  if (url === "https://fake.site/eps/season2") {
    return resp({ episodes: [
      { title: "Episode 1", link: "https://fake.site/ep/s2e1" },
      { title: "Episode 2", link: "https://fake.site/ep/s2e2" },
    ] });
  }
  let m = url.match(/^https:\/\/fake\.site\/dl\/(\d)$/);
  if (m) return resp({ url: "https://cdn.fake/movie" + m[1] + ".m3u8", quality: "1080" });
  m = url.match(/^https:\/\/fake\.site\/ep\/s(\d)e(\d)$/);
  if (m) return resp({ url: `https://cdn.fake/s${m[1]}e${m[2]}.m3u8`, quality: m[1] === "2" ? "1080" : "720" });
  return resp("not found", 404);
}

async function testFakeProvider() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fake-upstream-"));
  fs.mkdirSync(path.join(tmp, "dist", "fake"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "manifest.json"), JSON.stringify([
    { display_name: "Fake Site", value: "fake", version: "1.0", type: "global", disabled: false },
  ]));
  fs.writeFileSync(path.join(tmp, "urls.json"), "{}");
  const files = { posts: FAKE_POSTS, meta: FAKE_META, episodes: FAKE_EPISODES, stream: FAKE_STREAM };
  for (const [n, c] of Object.entries(files)) fs.writeFileSync(path.join(tmp, "dist", "fake", n + ".js"), c);

  // Generate into a scratch copy of the project so we never touch the real output.
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "bridge-work-"));
  fs.cpSync(path.join(ROOT, "scripts"), path.join(work, "scripts"), { recursive: true });
  fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(work, "node_modules"), "dir");
  fs.writeFileSync(path.join(work, "package.json"), "{}");
  execFileSync("node", [path.join(work, "scripts", "sync-all-providers.js")], {
    env: { ...process.env, VEGA_UPSTREAM_DIR: tmp, TMDB_API_KEY: "KEY" },
    stdio: "pipe",
  });
  const pluginFile = path.join(work, "plugin", "providers", "fake.js");
  assert(fs.existsSync(pluginFile), "plugin file generated");
  const manifest = JSON.parse(fs.readFileSync(path.join(work, "manifest.json"), "utf8"));
  assert.strictEqual(manifest.scrapers[0].filename, "plugin/providers/fake.js");
  const pm = JSON.parse(fs.readFileSync(path.join(work, "plugin", "manifest.json"), "utf8"));
  assert.strictEqual(pm.scrapers[0].filename, "providers/fake.js");

  const plugin = loadPlugin(pluginFile, async (u, i) => fakeFetch(u, i));
  assert.strictEqual(typeof plugin.getStreams, "function");

  // movie: picks the exact-title post (not "Reloaded"), maps both servers, drops DRM
  let out = plain(await plugin.getStreams("603", "movie"));
  assert.deepStrictEqual(out.map((s) => s.url).sort(), ["https://cdn.fake/movie1.m3u8", "https://cdn.fake/movie2.m3u8"]);
  assert.strictEqual(out[0].quality, "1080p");
  assert.strictEqual(out[0].name, "Fake Site");
  assert.deepStrictEqual(out[0].headers, { Referer: "https://fake.site/" });
  assert(out[0].title.includes("FakeCDN"));

  // tv, season 1 via directLinks
  out = plain(await plugin.getStreams("1399", "tv", 1, 2));
  assert.deepStrictEqual(out.map((s) => s.url), ["https://cdn.fake/s1e2.m3u8"]);
  assert.strictEqual(out[0].quality, "720p");

  // tv, season 2 via episodesLink + getEpisodes
  out = plain(await plugin.getStreams("1399", "tv", 2, 1));
  assert.deepStrictEqual(out.map((s) => s.url), ["https://cdn.fake/s2e1.m3u8"]);
  assert.strictEqual(out[0].quality, "1080p");

  // episode that does not exist -> []
  out = plain(await plugin.getStreams("1399", "tv", 1, 9));
  assert.deepStrictEqual(out, []);

  // unknown season -> []
  out = plain(await plugin.getStreams("1399", "tv", 7, 1));
  assert.deepStrictEqual(out, []);

  // TMDB failure -> [] (never throws)
  out = plain(await plugin.getStreams("999999", "movie"));
  assert.deepStrictEqual(out, []);

  console.log("ok  fake provider end-to-end");
}

// ---------------------------------------------------------------------------
// 2. smoke test of every generated plugin
// ---------------------------------------------------------------------------
async function smokeTestGenerated() {
  const dir = path.join(ROOT, "plugin", "providers");
  if (!fs.existsSync(dir)) { console.log("skip smoke test (no generated plugins yet)"); return; }
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js"));
  let bad = 0;
  for (const f of files) {
    try {
      const plugin = loadPlugin(path.join(dir, f), async (u) => {
        u = String(u);
        if (u.startsWith("https://api.themoviedb.org/")) {
          return resp({ title: "The Matrix", original_title: "The Matrix", release_date: "1999-03-31" });
        }
        return resp("offline", 503);
      }, true);
      assert.strictEqual(typeof plugin.getStreams, "function", "getStreams missing");
      const out = await plugin.getStreams("603", "movie");
      assert(Array.isArray(plain(out)), "did not return an array");
    } catch (err) {
      bad++;
      console.error(`FAIL ${f}: ${err.message}`);
    }
  }
  assert.strictEqual(bad, 0, `${bad} generated plugin(s) failed the smoke test`);
  console.log(`ok  smoke test, ${files.length} generated plugins load and fail safely`);
}

(async () => {
  await testFakeProvider();
  await smokeTestGenerated();
  console.log("\nAll tests passed.");
})().catch((err) => {
  console.error("\nTEST FAILED:", err);
  process.exit(1);
});
