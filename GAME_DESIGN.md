# ASHVAULT — Game Design Document (GDD)

> **Genre:** Top-Down 2D Post-Apocalyptic Extraction Survival Action RPG  
> **Visual Style:** 2D Pixel Art / Boxy Geometric Procedural Sprites  
> **Tech Stack:** HTML5 Canvas + Vanilla JavaScript (ES6 Modules) + HTML/CSS UI Overlay (Electron-ready for Steam)  
> **Atmosphere:** Scorched end-of-the-world wasteland, ash-choked ruins, amber terminals, non-intrusive recovered lore logs.

---

## 1. High-Level Vision & Core Pillars

**ASHVAULT** is a high-stakes top-down extraction survival game set in the ruined Vault Sectors after the Ashfall collapse. Players gear up inside their subterranean **Safe House (Base)**, choose a zone and loadout from their persistent **Home Stash**, and descend into hostile wasteland sectors.

### Core Design Pillars
1. **Risk vs. Reward Extraction:** Every Miniboss kill opens a temporary bridge home. Extract safely with your haul—or push deeper toward the **Map Boss** knowing a single fatal mistake erases everything equipped and carried.
2. **Tangible Survival Pressure:** Manage **HP**, **Stamina**, and **Fatigue**. Scavenged rations and drinks slow fatigue decay and provide temporary combat edges.
3. **Deep Chase Economy:** From everyday Banknotes and Scrap up through Artifacts, utility-focused Dimensional accessories, ultra-rare SoulGems, and the 12+1 Secret Ending Relics.
4. **Emotional Attachment (Phase 3):** Tamed wasteland beasts fight beside you, leave a **SoulPet** on first death, can be revived once using a Map Boss drop, and on final death become a **Special Memorial Charm** carrying their name and combat record forever.

---

## 2. Core Extraction Survival Loop

```
[ Safe House / Base ]
   ├─ Manage Home Stash (Persistent JSON / LocalStorage)
   ├─ Equip Loadout (Weapon, 4 Armor, 4 Accessories, 1 Special Charm) & Run Bag
   ├─ Upgrade Base / Craft / Enhance / Buy Pre-Run Supplies (Phase 2)
   └─ Deploy to Selected Zone
           │
           ▼
[ Active Wasteland Run ]
   ├─ Real-time Top-Down Combat (Melee / Ranged / Dodge Roll / Sprint)
   ├─ Survival Management (HP, Stamina, Fatigue, Food/Drink Buffs)
   ├─ Loot Monsters, Crates & Elite Targets
   ├─ Defeat Minibosses (Progress Counter: 0/12 -> 12/12)
   │       │
   │       ├─► After ANY Miniboss or Map Boss kill -> Extraction Portal Spawns
   │       │        ├─ [EXTRACT] -> Safe return to Base with ALL loot & Banknotes
   │       │        └─ [PUSH FORWARD] -> Continue deeper for better loot & Map Boss
   │       │
   │       └─► At 12/12 Minibosses -> MAP BOSS AWAKENS
   │                └─ Defeating Map Boss drops top-tier loot, Boss materials,
   │                   Dimensional/SoulGem/Relic rolls & Guaranteed Extraction Portal
   │
   └─ [ON DEATH] -> Lose ALL Equipped Gear, Run Bag Items & Unextracted Banknotes!
                    Return to Base with only what remained safely inside Home Stash.
```

### Controls (Phase 1)
| Action | Input |
| :--- | :--- |
| Move | `W A S D` or Arrow Keys |
| Aim | Mouse Cursor |
| Primary Attack (Melee / Ranged) | Left Mouse Button (Hold or Click) |
| Dodge Roll / Dash | `Space` (uses Stamina, brief i-frames) |
| Sprint | Hold `Shift` (drains Stamina & accelerates Fatigue) |
| Interact (Extraction Portal / Crates / Merchant) | `E` |
| Quick Consume Slot 1–4 (Food / Drinks) | `1` `2` `3` `4` |
| Toggle Run Inventory / Equipment Overlay | `Tab` or `I` |
| Pause / Options | `Esc` |

---

## 3. Currencies & Economy

| Currency | Icon / Color | Acquisition | Primary Uses |
| :--- | :--- | :--- | :--- |
| **Banknotes (เงินธนบัตร)** | `#6ee787` Green Note | Dropped by all monsters; higher tier = higher drop chance & quantity; large bundles from Minibosses & Map Bosses. | Base Upgrades, Stash Expansion, Pre-run Basic/Crafting Supplies, Gear Enhancement, In-Map Merchant Skills (incl. Taming). |
| **SoulGem (GemSoul)** | `#d946ef` Violet Prism | Ultra-rare drop:<br>• **Map Boss:** `0.001%` (`0.00001`)<br>• **Miniboss:** `0.00015%` (`0.0000015`)<br>• **Mock Shop:** `1 SoulGem = $2 USD` (local mock checkout for testing). | Prestige/premium unlocks, cosmetic vault items, special high-end services (never pay-to-win stat bloat). |

> **Economy Integrity Rule:** Zone bonuses (Challenge Boss Loot Bonus & Endless 5% Rare Boost) **explicitly NEVER boost SoulGem drop rates**. SoulGem probabilities remain strictly constant (`0.001%` Map Boss / `0.00015%` Miniboss) across all zones.

---

## 4. Three Game Zones

### Zone 1: Classic *(Playable in Phase 1)*
- **Map Size:** Standard (`2400 × 2400` px wasteland grid with ruins, crates, cover, and sector markers).
- **Progression:** Defeat **12 Minibosses** to unlock & summon the **Map Boss**.
- **Extraction:** Defeating any Miniboss or the Map Boss spawns an Extraction Portal.
- **4 Selectable Difficulties:**
  - `EZ`: `0.75×` enemy HP/DMG, `0.85×` banknote & loot scalar (forgiving entry).
  - `Normal`: `1.0×` baseline stats & loot.
  - `Hard`: `1.45×` enemy HP, `1.35×` enemy DMG, `1.35×` banknote & rare table scalar.
  - `Master`: `2.0×` enemy HP, `1.75×` enemy DMG, `1.8×` banknote & rare table scalar.

### Zone 2: Challenge — Challenger's Zone *(Phase 2 Hook Ready)*
- **Population:** **No weak/normal mobs.** Populated exclusively by Elite, high-DMG, tanky monsters requiring prepared gear.
- **Bosses:** Rare random ambient spawns of Minibosses and Map Bosses throughout the zone.
- **Exclusive Bonus:** Increased boss loot drop rates (`1.5×` Artifact/Dimensional/Boss Gear rolls — **does NOT boost SoulGem**).
- **Strict Extraction Rule:** Players can **only** extract at dedicated Boss-kill extraction points. Quitting, disconnecting, or aborting mid-run counts as **Death (lose all carried & equipped items)**.

### Zone 3: Endless *(Phase 2 Hook Ready)*
- **Map Size:** **6× larger** than Classic (`5880 × 5880` px / `6×` area).
- **Exit Condition:** Defeat at least **6 Minibosses** OR **1 Map Boss** to spawn an exit portal.
- **Exclusive Bonus:** Rare item drop rate boosted to **5%** (**does NOT boost SoulGem**) + exclusive chance to drop **Special Cosmetics / Safe House Decorations**.

---

## 5. Base (Safe House), Stash, Crafting & Merchants

### Home Stash & Loadout System *(Phase 1)*
- Persistent storage serialized to JSON (`localStorage` key `ashvault_save_v1`, plus JSON Export/Import for backup & Electron filesystem compatibility).
- **Equipment Slots (10 Total):**
  - **Combat:** `Weapon`
  - **Armor (4):** `Helmet`, `Armor`, `Pants`, `Boots`
  - **Accessories (4):** `Necklace`, `Mask`, `Ring`, `Charm`
  - **Dedicated Special Slot (1):** `Special Charm` — strictly separate from normal accessory/charm slots; holds a **Pet Memorial Charm** or a rare **Boss-dropped Special Charm**.
- **Run Bag:** Limited carry slots brought into the wasteland. Items left in **Home Stash** are 100% safe if the player dies in a run.
- **Anti-Softlock Safety:** If a player loses everything and has no weapon in Stash, the Base provides a free **Emergency Scrap Pipe** & **Stale Ration** so runs can always resume.

### Base Upgrades *(Phase 2 Hook)*
Spend Banknotes to upgrade Safe House modules:
1. **Vault Locker Expansion:** Increases Home Stash slots (`24 -> 36 -> 48 -> 72 -> 100`).
2. **Fabrication Bench:** Unlocks Crafting recipes from Scrap & materials.
3. **Enhancement Anvil:** Unlocks gear enhancement (`+1`, `+2`, `+3`... scaling weapon/armor stats with Banknotes + Scrap).
4. **Supply Terminal:** Unlocks Pre-run Basic Shop (food, clean water, medkits, basic ammo/crafting mats).

### In-Map Merchant *(Phase 2 Hook)*
- Randomly spawns in sheltered ruin alcoves during runs.
- Accepts **Banknotes** (carried in current run) for passive/active run & permanent **Skills**, including the **Taming Skill** required for Phase 3.

---

## 6. Item & Loot Tier System (`data/items.json`)

All item definitions, stat ranges, and drop tables are strictly data-driven in `data/items.json`.

| Tier | Color | Drop Rules & Sources | Contents |
| :--- | :--- | :--- | :--- |
| **Common** | `#a3a3a3` Ash Gray | Frequent drops from all mobs & crates. | Food & Drinks (restore HP/Stamina/Fatigue, apply temp buffs & slower fatigue drain), Scrap/Junk, basic crafting materials. |
| **Uncommon** | `#4ade80` Moss Green | Regular drops from standard/elite mobs & bosses. | Banknotes, Equipment (`Helmet`, `Armor`, `Pants`, `Boots`), Accessories (`Necklace`, `Mask`, `Ring`, `Charm`). |
| **Very Rare** | `#38bdf8` Cobalt Blue | Elites, Minibosses, Map Bosses (boosted to 5% in Endless). | High-stat survival Equipment & quality Weapons (Assault Rifles, Plasma Cutters, Heavy Kevlar, Exo-Greaves). |
| **Artifact (อาติแฟค)** | `#f59e0b` Relic Amber | **`7%–10%`** drop rate from **Minibosses** (and elevated on Map Boss). | High-impact Equipment, Accessories, or Weapons with unique wasteland passives. |
| **Dimensional (ระดับต่างมิติ)** | `#a855f7` Rift Violet | **`0.7%`** from **Map Boss**, **`0.025%`** from **Miniboss**. | Powerful utility/convenience effects without breaking combat balance (e.g., auto-magnet pickup radius, fatigue stasis, radar ping, mini-stash tether). **Restricted almost exclusively to Charms & Accessories** (virtually never normal armor/weapons). |
| **Secret Ending Relics** | `#f43f5e` Crimson Gold | **`0.01%`** drop rate (`0.0001`). | **12 Secret Pieces** (`Fragment I–XII`) + **1 Special Piece** (`Heart of the First Vault`). Collecting all 13 unlocks the **Secret Ending**. |
| **Boss / Pet Special Items** | `#2dd4bf` Ethereal Teal | Map Boss & Pet System (Phase 3). | **Lazarus Ash Core** (Map Boss-only Pet Revive mat), **SoulPet**, **Special Memorial Charm**, rare **Boss Special Charms**. |

---

## 7. Monster Variety & Pet Taming System

### Monster Archetypes (`data/monsters.json`)
1. **Melee (`melee`):** Fast pursuers with close-range lunge attacks (e.g., *Ash Stalker*, *Rust Raider*).
2. **Ranged (`ranged`):** Maintains medium distance and fires telegraphed projectiles (e.g., *Cinder Spitter*, *Scrap Marksman*).
3. **Tank (`tank`):** High HP, slow movement, heavy cleave/slam shockwaves (e.g., *Scrap Brute*, *Bunker Hulk*).
4. **Elite (`elite`):** High-damage, armored variants with multi-attack patterns (exclusive base population of Zone 2 Challenge).
5. **Miniboss (`miniboss`):** Named sector guardians (`12` required in Classic to unlock Map Boss). Drop `7%–10%` Artifacts, `0.025%` Dimensional, `0.00015%` SoulGem, large Banknote caches, and open an **Extraction Portal** upon defeat.
6. **Map Boss (`mapBoss`):** Apex wasteland entity (*The Ash Sovereign*). Multi-pattern radial bursts, charge slams, high HP. Drops `0.7%` Dimensional, `0.001%` SoulGem, `0.01%` Secret Relic, Map Boss Revive Material (Phase 3), and Boss Special Charm chance.

### Pet Taming & Permadeath Memorial Loop *(Phase 3 Architecture)*
1. **Unlocking Taming:** Player purchases the **Taming Skill** from an **In-Map Merchant** using Banknotes.
2. **Active Companion:** Tamed beasts accompany the player in runs, attacking enemies and recording combat stats (`kills`, `runsSurvived`, `damageDealt`, `name`, `species`).
3. **1st Death → SoulPet:** When a pet falls for the first time, it drops a **SoulPet** item storing its name, species, and combat history. If the player extracts with it, it is kept safe at Base.
4. **Resurrection (Once Only):** At Base, the player can revive a **SoulPet** using a rare material (**Lazarus Ash Core**) dropped *exclusively* by a **Map Boss**. The revived pet returns permanently stronger (`+25% HP`, `+20% ATK`, marked `revived: true`).
5. **2nd Death (Final) → Special Memorial Charm:** A revived pet cannot be revived again. On its second death, it permanently transforms into a **Special Memorial Charm** (`slot: "specialCharm"`) retaining its full name and memory log, rolling either a **Protection** (`+Armor / Damage Reduction`) or **Healing** (`+HP Regen / Potion Efficiency`) trait with modest, balanced sentimental stats.

---

## 8. Light Background Lore (Non-Intrusive)

Lore is delivered through short 1-sentence terminal fragments on Base screens, item flavor text, and optional recovered logs (`Secret Ending Relics`), never interrupting combat:
- *Year 47 After Ashfall:* The subterranean **Ashvault** bunkers sealed when the orbital dust veil ignited.
- Automated wardens and mutated scavengers now guard the 12 Sector Beacons across each ruined surface district.
- Rumors persist of **12 Vault Fragments** and **1 Core Key** capable of rebooting the atmospheric scrubbers—the **Secret Ending**.

---

## 9. Technical Architecture & Roadmap

### Directory Layout
```text
ASHVAULT/
├── GAME_DESIGN.md          # Complete design specification
├── index.html              # Game shell & UI overlays
├── styles.css              # Wasteland terminal HUD & Base styling
├── package.json            # Electron-ready project manifest & scripts
├── server.mjs              # Zero-dependency local HTTP dev server
├── data/
│   ├── items.json          # All item tiers, stats, drop weights, relics
│   ├── monsters.json       # Archetypes, Minibosses, Map Boss, drop tables
│   └── zones.json          # Classic, Challenge, Endless rules & difficulties
└── src/
    ├── main.js             # Bootstrap & screen controller
    ├── core/
    │   ├── config.js       # Constants, rarity colors, slot definitions
    │   ├── storage.js      # LocalStorage + JSON export/import persistence
    │   ├── input.js        # Keyboard & mouse state tracking
    │   ├── audio.js        # Procedural WebAudio retro sound effects
    │   ├── sprites.js      # Boxy geometric procedural pixel-art renderer
    │   ├── gameState.js    # Shared persistent save & active run state
    │   └── engine.js       # Fixed/clamped timestep loop, camera, arena rendering
    ├── entities/
    │   ├── player.js       # Movement, stamina/fatigue, attacks, dodge roll
    │   ├── monster.js      # AI archetypes, miniboss & map boss behaviors
    │   ├── projectile.js   # Player & enemy projectiles
    │   ├── lootDrop.js     # Ground drops, pickup radius, rarity beams
    │   ├── portal.js       # Extraction Portal entity & pulse FX
    │   └── particle.js     # Dust, sparks, floating damage numbers, ash
    ├── systems/
    │   ├── lootSystem.js       # Exact probability table roller (SoulGem, Dimensional, etc.)
    │   ├── combatSystem.js     # Hit detection, damage calc, buffs, status
    │   ├── spawnSystem.js      # Wave/ambient spawns, 12 Miniboss -> Map Boss tracker
    │   ├── extractionSystem.js # Extract vs Push Forward + Death wipe rules
    │   └── phaseHooks.js       # Clean extension hooks for Phase 2 & Phase 3
    └── ui/
        ├── baseUI.js       # Safe House, Home Stash, Loadout, Mock Shop, Zone Picker
        ├── hudUI.js        # Live HP/Stamina/Fatigue, Quickbar, Miniboss Counter, Minimap
        ├── inventoryUI.js  # In-run Bag & Equipment inspect/consume modal
        └── modalUI.js      # Extraction Choice, Run Summary, Lore Toast, Confirm dialogs
```

### Phased Delivery Plan
- **Phase 1 (Current Build — Playable Core Loop):**
  - Complete `GAME_DESIGN.md` & data-driven `data/*.json` files.
  - Persistent Base / Home Stash / Loadout UI (including Special Charm Slot & Mock SoulGem Shop).
  - Fully playable Zone 1 (Classic — `EZ`, `Normal`, `Hard`, `Master`) with procedural boxy sprites, survival stats (HP, Stamina, Fatigue, Food/Drinks), monster archetypes, `12 Minibosses -> Map Boss` progression, Extraction Portal choice (Extract vs. Push Forward), exact loot table rolls, and Death = Lose Everything Carried/Equipped.
- **Phase 2 (Next):**
  - Zone 2 (Challenge — strict extraction, elite-only, boss loot bonus) & Zone 3 (Endless — 6× map, 6 Miniboss / 1 Map Boss exit, 5% rare boost, cosmetics).
  - Crafting & Enhancement (`+1, +2...`) benches, Base Upgrades (Stash expansion, Pre-run Shop), and In-Map Merchant (Skills including Taming).
- **Phase 3 (Final):**
  - Pet Taming combat AI, 1st Death `SoulPet`, Map Boss Revive Material resurrection, 2nd Death `Special Memorial Charm` into Special Charm Slot.
  - Secret Ending (`12 Secret Pieces + 1 Special Piece`) sequence & full Lore Archive.
  - Electron desktop packaging for Steam release.
