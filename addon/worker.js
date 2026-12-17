// Pre-configured for https://github.com/itsr0hit/vega-to-nuvio-auto-bridge
const GITHUB_RAW_BASE = "https://raw.githubusercontent.com/itsr0hit/vega-to-nuvio-auto-bridge/main";

const MANIFEST = {
  id: "community.itsr0hit.vega.all.nuvio",
  version: "1.0.0",
  name: "Zenda-Cross All Vega Providers",
  description: "Auto-synced Nuvio/Stremio addon mirroring all Zenda-Cross/vega-providers",
  resources: ["stream"],
  types: ["movie", "series"],
  idPrefixes: ["tt"]
};

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Content-Type": "application/json"
    };

    if (url.pathname === "/manifest.json") {
      try {
        const reg = await (await fetch(`${GITHUB_RAW_BASE}/addon/providers-registry.json`)).json();
        return new Response(
          JSON.stringify({
            ...MANIFEST,
            description: `Auto-synced (${reg.providers?.length || 0} providers active)`
          }),
          { headers }
        );
      } catch {
        return new Response(JSON.stringify(MANIFEST), { headers });
      }
    }

    if (url.pathname.startsWith("/stream/")) {
      const reg = await (await fetch(`${GITHUB_RAW_BASE}/addon/providers-registry.json`)).json();
      const streams = [];
      return new Response(JSON.stringify({ streams }), { headers });
    }

    return new Response("Not Found", { status: 404 });
  }
};
