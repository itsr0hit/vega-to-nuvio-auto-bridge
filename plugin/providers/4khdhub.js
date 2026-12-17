// Auto-synced stub for 4khdHub (4khdhub)
const VEGA_URLS = "https://raw.githubusercontent.com/Zenda-Cross/vega-providers/main/urls.json";

async function getStreams(tmdbId, mediaType, seasonNum, episodeNum) {
  try {
    const urls = await (await fetch(VEGA_URLS)).json();
    const baseUrl = urls["4khdhub"] || "";
    if (!baseUrl) return [];
    return [];
  } catch (e) {
    return [];
  }
}

module.exports = { getStreams };
