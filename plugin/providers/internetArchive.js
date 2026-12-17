// Auto-synced stub for Internet Archive (internetArchive)
const VEGA_URLS = "https://raw.githubusercontent.com/Zenda-Cross/vega-providers/main/urls.json";

async function getStreams(tmdbId, mediaType, seasonNum, episodeNum) {
  try {
    const urls = await (await fetch(VEGA_URLS)).json();
    const baseUrl = urls["internetArchive"] || "";
    if (!baseUrl) return [];
    return [];
  } catch (e) {
    return [];
  }
}

module.exports = { getStreams };
