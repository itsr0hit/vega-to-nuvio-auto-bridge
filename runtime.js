/* ===== Vega -> Nuvio bridge runtime (generated; do not edit by hand) ===== */
var __g =
  typeof globalThis !== "undefined" ? globalThis :
  typeof global !== "undefined" ? global :
  typeof self !== "undefined" ? self : {};

var __TIMEOUT_MS = 60000;
var __MAX_TARGETS = 4;

function __log() {
  if (!__g.NUVIO_BRIDGE_DEBUG) return;
  try {
    console.log.apply(console, ["[vega-bridge:" + __PROVIDER_ID + "]"].concat([].slice.call(arguments)));
  } catch (e) {}
}

function __load(fn) {
  var m = { exports: {} };
  fn(m.exports, m);
  return m.exports;
}

/* ---------- minimal axios replacement on top of fetch ---------- */
function __hasHeader(h, name) {
  var n = name.toLowerCase();
  return Object.keys(h).some(function (k) { return k.toLowerCase() === n; });
}

function __withParams(url, params) {
  if (!params) return url;
  var parts = [];
  Object.keys(params).forEach(function (k) {
    var v = params[k];
    if (v === undefined || v === null) return;
    (Array.isArray(v) ? v : [v]).forEach(function (x) {
      parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(x));
    });
  });
  if (!parts.length) return url;
  return url + (url.indexOf("?") > -1 ? "&" : "?") + parts.join("&");
}

function __axiosError(message, config, response, code) {
  var err = new Error(message);
  err.isAxiosError = true;
  err.config = config;
  err.response = response;
  err.code = code;
  return err;
}

async function __request(config) {
  var method = String(config.method || "get").toUpperCase();
  var url = __withParams(config.url, config.params);
  var headers = {};
  Object.keys(config.headers || {}).forEach(function (k) {
    var v = config.headers[k];
    if (v !== undefined && v !== null) headers[k] = String(v);
  });

  var body = config.data;
  if (method === "GET" || method === "HEAD" || body === undefined || body === null) {
    body = undefined;
  } else if (typeof URLSearchParams !== "undefined" && body instanceof URLSearchParams) {
    if (!__hasHeader(headers, "content-type")) headers["Content-Type"] = "application/x-www-form-urlencoded";
    body = body.toString();
  } else if (
    typeof body === "object" &&
    !(typeof FormData !== "undefined" && body instanceof FormData) &&
    !(typeof ArrayBuffer !== "undefined" && (body instanceof ArrayBuffer || ArrayBuffer.isView(body)))
  ) {
    if (!__hasHeader(headers, "content-type")) headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }

  var controller = new AbortController();
  var timer = null;
  if (config.timeout > 0) timer = setTimeout(function () { controller.abort(); }, config.timeout);
  if (config.signal) {
    if (config.signal.aborted) controller.abort();
    else config.signal.addEventListener("abort", function () { controller.abort(); });
  }

  try {
    var res = await fetch(url, {
      method: method,
      headers: headers,
      body: body,
      signal: controller.signal,
      redirect: config.maxRedirects === 0 ? "manual" : "follow",
    });

    var resHeaders = {};
    if (res.headers && typeof res.headers.forEach === "function") {
      res.headers.forEach(function (v, k) { resHeaders[String(k).toLowerCase()] = v; });
    }

    var data;
    if (method === "HEAD") {
      data = "";
    } else if (config.responseType === "arraybuffer") {
      data = await res.arrayBuffer();
    } else {
      var text = await res.text();
      var tr = config.transformResponse;
      if (tr) {
        (Array.isArray(tr) ? tr : [tr]).forEach(function (fn) {
          if (typeof fn === "function") text = fn(text, resHeaders);
        });
        data = text;
      } else if (config.responseType === "text") {
        data = text;
      } else {
        data = text;
        var t = typeof text === "string" ? text.trim() : "";
        if (t && (t.charAt(0) === "{" || t.charAt(0) === "[")) {
          try { data = JSON.parse(t); } catch (e) { data = text; }
        }
      }
    }

    var response = {
      data: data,
      status: res.status,
      statusText: res.statusText || "",
      headers: resHeaders,
      config: config,
      request: { responseURL: res.url, res: { responseUrl: res.url } },
    };

    var validate = typeof config.validateStatus === "function"
      ? config.validateStatus
      : function (s) { return s >= 200 && s < 300; };
    if (!validate(res.status)) {
      throw __axiosError("Request failed with status code " + res.status, config, response, "ERR_BAD_REQUEST");
    }
    return response;
  } catch (e) {
    if (e && e.isAxiosError) throw e;
    var aborted = e && (e.name === "AbortError" || /abort/i.test(String(e.message)));
    throw __axiosError(
      aborted ? "timeout of " + (config.timeout || 0) + "ms exceeded" : String((e && e.message) || e),
      config, undefined, aborted ? "ECONNABORTED" : "ERR_NETWORK"
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function __mergeConfig(url, config, extra) {
  var c = {};
  Object.keys(config || {}).forEach(function (k) { c[k] = config[k]; });
  Object.keys(extra || {}).forEach(function (k) { c[k] = extra[k]; });
  c.url = url;
  return c;
}

var __axios = function (config) { return __request(config); };
__axios.request = __request;
__axios.get = function (url, config) { return __request(__mergeConfig(url, config, { method: "get" })); };
__axios.head = function (url, config) { return __request(__mergeConfig(url, config, { method: "head" })); };
__axios.delete = function (url, config) { return __request(__mergeConfig(url, config, { method: "delete" })); };
__axios.post = function (url, data, config) { return __request(__mergeConfig(url, config, { method: "post", data: data })); };
__axios.put = function (url, data, config) { return __request(__mergeConfig(url, config, { method: "put", data: data })); };
__axios.isAxiosError = function (e) { return !!(e && e.isAxiosError); };
__axios.defaults = { headers: { common: {} } };

/* ---------- Vega providerContext ---------- */
var __kvData = {};
var __kvStore = {
  get: async function (k) { return Object.prototype.hasOwnProperty.call(__kvData, k) ? __kvData[k] : undefined; },
  set: async function (k, v) { __kvData[k] = v; },
  delete: async function (k) { var had = k in __kvData; delete __kvData[k]; return had; },
  keys: async function () { return Object.keys(__kvData); },
  clear: async function () { __kvData = {}; },
};

var __ctx = {
  axios: __axios,
  cheerio: __cheerioLib,
  commonHeaders: __COMMON_HEADERS,
  kvStore: __kvStore,
  getCookies: async function () { return {}; },
  openWebView: async function () {
    throw new Error("WebView / WAF challenges are not supported inside Nuvio plugins");
  },
};

/* ---------- title matching helpers ---------- */
function __norm(s) {
  return String(s || "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
}

function __uniq(arr) {
  var seen = {};
  return arr.filter(function (x) { if (!x || seen[x]) return false; seen[x] = true; return true; });
}

function __score(post, info) {
  var t = __norm(post && post.title);
  if (!t) return 0;
  var best = 0;
  [info.title, info.originalTitle].forEach(function (name) {
    var q = __norm(name);
    if (!q) return;
    var s = 0;
    if (t === q) s += 100;
    else if ((" " + t + " ").indexOf(" " + q + " ") > -1) {
      s += 60;
      if (t.indexOf(q) === 0) s += 20;
    }
    if (s) s += Math.max(0, 20 - Math.abs(t.length - q.length) / 2);
    if (s > best) best = s;
  });
  if (best && info.year && t.indexOf(info.year) > -1) best += 25;
  return best;
}

function __seasonOf(title) {
  var s = String(title || "");
  var m = s.match(/(?:season|series)\s*[-:._]?\s*0*(\d{1,2})\b/i) || s.match(/\bS0*(\d{1,2})\b/);
  return m ? parseInt(m[1], 10) : null;
}

function __episodeOf(title) {
  var s = String(title || "");
  var m =
    s.match(/\b(?:episode|ep)\s*[-:._]?\s*0*(\d{1,4})\b/i) ||
    s.match(/\bS\d{1,2}\s*E0*(\d{1,4})\b/i) ||
    s.match(/\bE0*(\d{1,4})\b/) ||
    s.match(/^\s*0*(\d{1,4})\s*$/);
  return m ? parseInt(m[1], 10) : null;
}

function __qualityLabel(q) {
  var s = String(q || "").toLowerCase();
  if (/4k|2160/.test(s)) return "2160p";
  var m = s.match(/(1440|1080|720|480|360)/);
  return m ? m[1] + "p" : "";
}

function __qualityRank(label) {
  var m = String(label || "").match(/\d+/);
  return m ? parseInt(m[0], 10) : 0;
}

/* ---------- TMDB lookup ---------- */
var __tmdbCache = {};

async function __tmdbInfo(tmdbId, type) {
  var cacheKey = type + ":" + tmdbId;
  if (__tmdbCache[cacheKey]) return __tmdbCache[cacheKey];

  var key = __TMDB_API_KEY || __g.TMDB_API_KEY || "";
  if (!key) throw new Error("TMDB API key is not configured");

  var kind = type === "movie" ? "movie" : "tv";
  var res = await fetch(
    "https://api.themoviedb.org/3/" + kind + "/" + encodeURIComponent(tmdbId) +
    "?api_key=" + encodeURIComponent(key) + "&append_to_response=external_ids"
  );
  if (!res.ok) throw new Error("TMDB HTTP " + res.status);
  var d = await res.json();

  var info = {
    title: d.title || d.name || "",
    originalTitle: d.original_title || d.original_name || "",
    year: String(d.release_date || d.first_air_date || "").slice(0, 4),
    imdbId: (d.external_ids && d.external_ids.imdb_id) || d.imdb_id || "",
  };
  __tmdbCache[cacheKey] = info;
  return info;
}

/* ---------- Vega flow: search -> meta -> (episodes) -> stream ---------- */
async function __collectTargets(meta, type, season, episode, signal) {
  var linkList = (meta && meta.linkList) || [];
  var metaType = meta && (meta.type === "movie" || meta.type === "series") ? meta.type : null;
  var targets = [];
  var i, j;

  if (type === "movie") {
    for (i = 0; i < linkList.length && targets.length < __MAX_TARGETS; i++) {
      var ml = linkList[i];
      if (ml.directLinks && ml.directLinks.length) {
        for (j = 0; j < ml.directLinks.length && j < 3; j++) {
          targets.push({ link: ml.directLinks[j].link, type: ml.directLinks[j].type || metaType || "movie", quality: ml.quality || "" });
        }
      } else if (ml.episodesLink && __mods.episodes && __mods.episodes.getEpisodes) {
        var meps = await __mods.episodes.getEpisodes({ url: ml.episodesLink, providerContext: __ctx });
        for (j = 0; j < (meps || []).length && j < 3; j++) {
          targets.push({ link: meps[j].link, type: metaType || "movie", quality: ml.quality || "" });
        }
      }
    }
    return targets.slice(0, __MAX_TARGETS);
  }

  // TV: find the link entries for the requested season
  var seasonLinks = linkList.filter(function (l) { return __seasonOf(l.title) === season; });
  if (!seasonLinks.length) {
    if (linkList.length === 1) seasonLinks = linkList;
    else if (season === 1) seasonLinks = linkList.filter(function (l) { return __seasonOf(l.title) === null; });
  }

  for (i = 0; i < seasonLinks.length && targets.length < __MAX_TARGETS; i++) {
    var sl = seasonLinks[i];
    var eps = [];
    if (sl.directLinks && sl.directLinks.length) {
      eps = sl.directLinks;
    } else if (sl.episodesLink && __mods.episodes && __mods.episodes.getEpisodes) {
      eps = (await __mods.episodes.getEpisodes({ url: sl.episodesLink, providerContext: __ctx })) || [];
    }
    if (!eps.length) continue;

    var hit = null;
    for (j = 0; j < eps.length; j++) {
      if (__episodeOf(eps[j].title) === episode) { hit = eps[j]; break; }
    }
    // Index fallback only when no episode title carries a number at all
    if (!hit && !eps.some(function (e) { return __episodeOf(e.title) !== null; }) && eps[episode - 1]) {
      hit = eps[episode - 1];
    }
    if (hit) targets.push({ link: hit.link, type: metaType || "series", quality: sl.quality || "" });
  }
  return targets.slice(0, __MAX_TARGETS);
}

async function __streamsFromPost(post, type, season, episode, signal) {
  var meta = await __mods.meta.getMeta({ link: post.link, provider: __PROVIDER_ID, providerContext: __ctx });
  var targets = await __collectTargets(meta, type, season, episode, signal);
  __log("targets", targets.length);
  if (!targets.length) return [];

  var results = await Promise.all(targets.map(function (t) {
    return Promise.resolve()
      .then(function () {
        return __mods.stream.getStream({
          link: t.link, type: t.type, signal: signal, providerContext: __ctx, isDownload: false,
        });
      })
      .then(function (streams) { return { t: t, streams: streams || [] }; })
      .catch(function (e) { __log("getStream failed", e && e.message); return { t: t, streams: [] }; });
  }));

  var out = [];
  var seen = {};
  var title = (meta && meta.title) || post.title || __DISPLAY_NAME;
  results.forEach(function (r) {
    r.streams.forEach(function (s) {
      if (!s || !s.link || s.drm || seen[s.link]) return;
      seen[s.link] = true;
      var q = __qualityLabel(s.quality) || __qualityLabel(r.t.quality) || "Unknown";
      out.push({
        name: __DISPLAY_NAME,
        title: title + (s.server ? " \u2022 " + s.server : ""),
        url: s.link,
        quality: q,
        headers: s.headers || {},
      });
    });
  });
  out.sort(function (a, b) { return __qualityRank(b.quality) - __qualityRank(a.quality); });
  return out;
}

async function __run(tmdbId, type, season, episode, signal) {
  if (!__mods.posts || !__mods.posts.getSearchPosts || !__mods.meta || !__mods.meta.getMeta ||
      !__mods.stream || !__mods.stream.getStream) {
    __log("provider is missing required modules");
    return [];
  }

  var info = await __tmdbInfo(tmdbId, type);
  var queries = __uniq([
    info.title,
    info.originalTitle,
    String(info.title || "").replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim(),
  ]).slice(0, 3);

  var candidates = [];
  for (var qi = 0; qi < queries.length && !candidates.length; qi++) {
    var posts = [];
    try {
      posts = await __mods.posts.getSearchPosts({
        searchQuery: queries[qi], page: 1, providerValue: __PROVIDER_ID, signal: signal, providerContext: __ctx,
      });
    } catch (e) {
      __log("search failed", e && e.message);
    }
    candidates = (posts || [])
      .map(function (p) { return { post: p, score: __score(p, info) }; })
      .filter(function (x) { return x.score >= 60; })
      .sort(function (a, b) { return b.score - a.score; });
  }
  __log("candidates", candidates.length);

  for (var ci = 0; ci < candidates.length && ci < 2; ci++) {
    try {
      var streams = await __streamsFromPost(candidates[ci].post, type, season, episode, signal);
      if (streams.length) return streams;
    } catch (e) {
      __log("candidate failed", e && e.message);
    }
  }
  return [];
}

async function getStreams(tmdbId, mediaType, seasonNum, episodeNum) {
  var timer = null;
  try {
    var kind = /^(tv|series|show)$/i.test(String(mediaType)) ? "tv" : "movie";
    var season = parseInt(seasonNum, 10) || 1;
    var episode = parseInt(episodeNum, 10) || 1;
    var controller = new AbortController();
    timer = setTimeout(function () { controller.abort(); }, __TIMEOUT_MS);
    return await __run(tmdbId, kind, season, episode, controller.signal);
  } catch (e) {
    __log("getStreams failed", e && e.message);
    return [];
  } finally {
    if (timer) clearTimeout(timer);
  }
}
