# ASHVAULT — Wasteland Extraction Survival RPG (Closed Beta)

> **Live Closed Beta:** [https://ashvault-beta.vercel.app](https://ashvault-beta.vercel.app)  
> *(Invite-Only Test Version — requires an Access Key)*

**ASHVAULT** is a top-down 2D pixel-art post-apocalyptic extraction survival RPG built with vanilla HTML5 Canvas, ES Modules, and a lightweight anti-cheat serverless backend on **Vercel + Neon Serverless Postgres**.

---

## Key Features

### Gameplay & Extraction Loop
- **4 Playable Wasteland Zones**:
  - **Classic Wasteland** — Defeat 12 Minibosses to awaken the Map Boss
  - **Challenger's Citadel** — Elite encounters with boosted boss loot
  - **Endless Expanse** — Massive 6× map with periodic exit portals and rare cosmetics
  - **Scorched Foundry** — High-yield scrap and material farming
- **High-Stakes Extraction**: Extract through portals to bank Banknotes, SoulGems, and loot into your persistent Vault Locker — dying in the wasteland permanently wipes all equipped and carried items.
- **Safe House Progression (Phase 2)**:
  - Salvage gear into Scrap & Materials
  - Craft weapons, armor, and consumables
  - Enhance equipment up to `+10`
  - Upgrade Vault Locker, Tactical Backpack, Crafting Bench, Enhancement Anvil & Supply Shop
  - Unlock permanent skills from in-map Wasteland Merchants & collect Relics
- **Multi-Character Save Slots**: Separate stashes, backpacks, loadouts, and currencies per survivor.

### Closed Beta Access, Telemetry & Leaderboard
- **Enter-Key Gate (`1 Key = 1 Person`)**: Single-use key redemption locked atomically in the database and bound to a cryptographic session token & device hash.
- **Live Monster Hunter Leaderboard**: Compete across **Normal Monsters**, **Minibosses**, **BossMap**, and **Total Kills**.
- **Minimal Anti-Cheat Backend**:
  - Zero direct database access from the client — all requests pass through `/api/*` serverless endpoints.
  - Ultra-compact 2-table Postgres schema (`ashvault_keys`, `ashvault_players`).
  - Server-side wall-clock rate clamping (`last_sync_at`) prevents client-side stat tampering.
- **Owner Telemetry & Key Manager**: Built-in analytics dashboard (visible only to Owner Key sessions) tracking tester playtime, runs, extraction rate, combat growth, and live key controls.

---

## Controls

| Key | Action |
| :--- | :--- |
| `W A S D` | Move |
| `Left Click` | Attack / Shoot |
| `R` | Reload |
| `Space` | Dodge Roll |
| `Shift` | Sprint |
| `E` | Interact (Portal / Merchant / Loot) |
| `1 - 4` | Quick Consume Food / Drink |
| `Tab` / `I` | Open In-Run Backpack |
| `K` | View Unlocked Skills |
| `G` | Emote |
| `Esc` | Pause / Close Modal |

---

## Tech Stack

- **Frontend**: Pure HTML5 Canvas, CSS3, Vanilla ES Modules (zero bundler required)
- **Backend API**: Vercel Serverless Functions (`api/redeem.js`, `api/verify.js`, `api/sync.js`, `api/leaderboard.js`, `api/owner.js`)
- **Database**: Neon Serverless Postgres (`@neondatabase/serverless`)

---

## Local Development

```bash
npm install
npm start
```

Open `http://127.0.0.1:4173`.  
In local dev mode (when `DATABASE_URL` is not set), `server.mjs` uses an automatic local JSON store (`.local-beta-db.json`, gitignored) with demo keys:
- Owner demo key: `ASH-LOCAL-OWNER`
- Tester demo keys: `ASH-LOCAL-TEST1`, `ASH-LOCAL-TEST2`

### Production Deployment (Vercel + Neon)
1. Deploy the repository on Vercel and attach a Neon Serverless Postgres database (`DATABASE_URL`).
2. Database tables (`ashvault_keys`, `ashvault_players`) initialize automatically on first API call.
3. Insert your private Owner & Tester keys directly into `ashvault_keys` in Neon (or pass `ASHVAULT_SEED_KEYS_JSON` as an environment variable).

---

## Project Structure

```text
ASHVAULT/
├── api/                 # Vercel Serverless Anti-Cheat API (Neon Postgres)
│   ├── _db.js
│   ├── redeem.js
│   ├── verify.js
│   ├── sync.js
│   ├── leaderboard.js
│   └── owner.js
├── data/                # Game definitions (items, monsters, zones)
├── src/
│   ├── core/            # Engine, state, sprites, lighting, cloudClient
│   ├── entities/        # Player, monsters, projectiles, loot, portals
│   ├── systems/         # Combat, extraction, spawning, Phase 2 crafting
│   ├── ui/              # BaseUI, HUD, KeyGateUI, Leaderboard & Owner modals
│   └── world/           # Procedural wasteland map generator
├── index.html
├── styles.css
├── server.mjs           # Local dev static + mock API server
└── vercel.json
```
