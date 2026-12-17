# Personal Vega-to-Nuvio Auto-Bridge

A personal, self-updating bridge that mirrors all streaming providers and live domain updates from [Zenda-Cross/vega-providers](https://github.com) into **Nuvio** automatically.

---

## ⚡ Quick Install Links (Nuvio)

### 1. Local Nuvio Plugin (Recommended for Personal Use)
* **URL to Paste (`Nuvio > Settings > Plugins`):**
  ```text
  https://githubusercontent.com
  ```
* **Direct App Deep-Link (Tap on Mobile/TV with Nuvio installed):**
  ```text
  nuvio://install-plugin?url=https://githubusercontent.com
  ```

### 2. Remote Nuvio / Stremio Addon (Optional — Requires Cloudflare Worker)
* **Live Provider & Domain Registry JSON:**
  ```text
  https://githubusercontent.com
  ```
* **URL to Paste (`Nuvio > Settings > Addons` after deploying `addon/worker.js`):**
  ```text
  https://<YOUR-WORKER-NAME>.workers.dev/manifest.json
  ```
* **Direct App Deep-Link (`stremio://` protocol supported by Nuvio):**
  ```text
  stremio://<YOUR-WORKER-NAME>.workers.dev/manifest.json
  ```

---

## ⚙️ How It Works (Step-by-Step)

1. **Scheduled Upstream Monitoring (`.github/workflows/auto-sync-vega.yml`)**
   * Every **6 hours** (`0 */6 * * *`), GitHub Actions automatically wakes up and runs `scripts/sync-all-providers.js`.
   * You can also trigger an instant sync anytime from **Actions > Auto-Sync All Vega Providers to Nuvio > Run workflow**.

2. **Change Detection & Cost Protection (`.sync-state.json`)**
   * The script downloads the latest `manifest.json` and `urls.json` from `Zenda-Cross/vega-providers`.
   * It compares each provider's version and file length against `.sync-state.json`.
   * If a provider has **not** changed since the last run, it is skipped completely—saving your DeepSeek API credits.

3. **Automated AI Code Translation (`scripts/sync-all-providers.js`)**
   * Whenever `Zenda-Cross` adds a brand-new provider or updates an existing scraper (`posts.ts` or `stream.ts`), the script sends the TypeScript code to **DeepSeek (`deepseek-chat`)** using your encrypted `DEEPSEEK_API_KEY` secret.
   * DeepSeek converts the Vega scraper into a standalone Nuvio JavaScript plugin (`plugin/providers/<id>.js`) exporting `getStreams(tmdbId, mediaType, seasonNum, episodeNum)`.

4. **Zero-Downtime Live Domain Updates (`urls.json`)**
   * Streaming websites frequently change domains (e.g., `.com` to `.lol`).
   * Every generated Nuvio plugin fetches `Zenda-Cross/vega-providers/main/urls.json` dynamically at runtime, so domain updates work immediately without needing to regenerate `.js` files.

5. **Automatic Commit & Nuvio Sync**
   * GitHub Actions commits any updated `.js` files, `plugin/manifest.json`, and `addon/providers-registry.json` back to this repository.
   * Next time you open **Nuvio**, it automatically pulls the updated manifest and plugins.

---

## 📱 How to Add to Nuvio

### Method A: Local Plugin (Best Speed & Reliability)
1. Make sure you have the **sideloaded / GitHub release** of Nuvio installed (standard Play Store/App Store versions restrict local JS execution).
2. Open **Nuvio** and go to **Settings > Plugins**.
3. Tap **Add Repository** (or `+`), paste:
   ```text
   https://githubusercontent.com
   ```
4. Refresh the list and toggle on the providers you want to use.

### Method B: Remote Addon (Optional Cloudflare Worker)
1. Create a free account at [Cloudflare Workers](https://cloudflare.com) and create a new Worker.
2. Paste the contents of **`addon/worker.js`** into the editor and click **Deploy**.
3. Open **Nuvio > Settings > Addons**, paste `https://<YOUR-WORKER-NAME>.workers.dev/manifest.json`, and tap **Install**.

---

## 📂 Repository Files

| File / Folder | Purpose |
| :--- | :--- |
| `.github/workflows/auto-sync-vega.yml` | Runs the sync script every 6 hours and commits changes |
| `scripts/sync-all-providers.js` | Fetches upstream Vega providers and translates changes via DeepSeek |
| `plugin/manifest.json` | Master plugin manifest URL for **Nuvio > Settings > Plugins** |
| `plugin/providers/*.js` | Individual auto-generated Nuvio JavaScript scrapers |
| `addon/providers-registry.json` | Live JSON index of active providers and domains |
| `addon/worker.js` | Optional Cloudflare Worker for remote Stremio-protocol streaming |
| `.sync-state.json` | Tracks provider versions so unchanged scrapers don't reuse API credits |

---

## 🔒 Personal Maintenance Notes
* **Repository Visibility:** Keep this repository **Public** if you want Nuvio to fetch `https://githubusercontent.com` URLs directly without GitHub token authentication. Your `DEEPSEEK_API_KEY` remains completely hidden and encrypted inside **Settings > Secrets and variables > Actions**.
* **Permissions:** Ensure **Settings > Actions > General > Workflow permissions** remains set to **Read and write permissions**.
