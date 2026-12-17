// Auto-synced stub for Cinewood (1cinevood)
const VEGA_URLS = "https://raw.githubusercontent.com/Zenda-Cross/vega-providers/main/urls.json";

async function getStreams(tmdbId, mediaType, seasonNum, episodeNum) {
  try {
    const urls = await (await fetch(VEGA_URLS)).json();
    const baseUrl = urls["1cinevood"] || "";
    if (!baseUrl) return [];
    return [];
  } catch (e) {
    return [];
  }
}

module.exports = { getStreams };
