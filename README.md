# Vega-to-Nuvio Auto-Bridge (Final Version — `itsr0hit`)

Pre-configured for **`https://github.com/itsr0hit/vega-to-nuvio-auto-bridge`** with **DeepSeek AI** auto-translation.

## Setup Checklist
1. Extract this zip and upload all files/folders (including `.github`) to `https://github.com/itsr0hit/vega-to-nuvio-auto-bridge`.
2. Go to **Settings > Actions > General > Workflow permissions**, select **Read and write permissions**, and click **Save**.
3. Go to **Settings > Secrets and variables > Actions > New repository secret**:
   - **Name:** `DEEPSEEK_API_KEY`
   - **Secret:** Your DeepSeek API key
4. Go to the **Actions** tab > **Auto-Sync All Vega Providers to Nuvio** > click **Run workflow**.
5. **Nuvio Plugin URL (Settings > Plugins):**
   `https://raw.githubusercontent.com/itsr0hit/vega-to-nuvio-auto-bridge/main/plugin/manifest.json`
6. **Nuvio Addon URL (Settings > Addons):**
   Deploy `addon/worker.js` to Cloudflare Workers and paste `https://<YOUR-WORKER>.workers.dev/manifest.json`.
