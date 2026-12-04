import { gameState, getItemDef } from '../core/gameState.js';
import { LootDrop } from '../entities/lootDrop.js';
import { RARITY_META } from '../core/config.js';

function pickRandom(arr) {
  if (!arr || arr.length === 0) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}

function getItemsByTier(tier, filterFn = null) {
  const list = [];
  for (const item of gameState.itemsById.values()) {
    if (item.tier === tier && (!filterFn || filterFn(item))) {
      list.push(item);
    }
  }
  return list;
}

function makeItemDrop(x, y, def, qty = 1) {
  return new LootDrop({
    x,
    y,
    kind: 'item',
    itemId: def.id,
    qty,
    tier: def.tier,
    label: def.name,
    iconColor: def.iconColor || RARITY_META[def.tier]?.color,
  });
}

/**
 * Rolls monster death loot using the exact data-driven drop rates in data/items.json.
 */
export function rollMonsterLoot(monster, zoneDef, diffScalars, playerStats) {
  const drops = [];
  const rates = gameState.itemsData.dropRates;
  const tier = monster.tier; // 'normal' | 'elite' | 'miniboss' | 'mapBoss'
  const bossLootMult = zoneDef.bonuses?.bossLootMult || 1.0;
  const lootMult = diffScalars.lootMult || 1.0;
  const banknoteMult = (diffScalars.banknoteMult || 1.0) * (1 + (playerStats.banknoteBonus || 0));

  // 1. Banknotes (scaled by monster tier & difficulty)
  const bnChance = monster.def.banknoteChance ?? 0.65;
  if (Math.random() < bnChance) {
    const min = monster.def.banknoteMin || 6;
    const max = monster.def.banknoteMax || 15;
    const raw = min + Math.random() * (max - min);
    const amount = Math.max(1, Math.round(raw * banknoteMult));
    drops.push(new LootDrop({
      x: monster.x,
      y: monster.y,
      kind: 'banknotes',
      qty: amount,
      tier: 'uncommon',
      label: `${amount} Banknotes`,
    }));
  }

  // 2. SoulGem (GemSoul) — NEVER boosted by zone or difficulty bonuses!
  if (tier === 'mapBoss') {
    if (Math.random() < rates.soulGem.mapBoss) {
      drops.push(new LootDrop({
        x: monster.x,
        y: monster.y,
        kind: 'soulgem',
        qty: 1,
        tier: 'soulgem',
        label: 'SoulGem (GemSoul)',
      }));
    }
  } else if (tier === 'miniboss') {
    if (Math.random() < rates.soulGem.miniboss) {
      drops.push(new LootDrop({
        x: monster.x,
        y: monster.y,
        kind: 'soulgem',
        qty: 1,
        tier: 'soulgem',
        label: 'SoulGem (GemSoul)',
      }));
    }
  }

  // 3. Secret Ending Relics (0.01% = 0.0001 global drop rate; 12 Secret + 1 Special)
  if (Math.random() < rates.secretRelic.globalRate) {
    const relics = getItemsByTier('secret_relic');
    const discovered = new Set(gameState.save?.discoveredRelics || []);
    const uncollected = relics.filter((r) => !discovered.has(r.id));
    const chosen = pickRandom(uncollected.length > 0 ? uncollected : relics);
    if (chosen) drops.push(makeItemDrop(monster.x, monster.y, chosen, 1));
  }

  // 4. Dimensional (0.7% Map Boss, 0.025% Miniboss; strictly Charms & Accessories)
  if (tier === 'mapBoss' || tier === 'miniboss') {
    const baseDim = tier === 'mapBoss' ? rates.dimensional.mapBoss : rates.dimensional.miniboss;
    const dimChance = baseDim * bossLootMult;
    if (Math.random() < dimChance) {
      const allowed = new Set(rates.dimensional.allowedSlots);
      const dimPool = getItemsByTier('dimensional', (it) => allowed.has(it.slot));
      const chosen = pickRandom(dimPool);
      if (chosen) drops.push(makeItemDrop(monster.x, monster.y, chosen, 1));
    }
  }

  // 5. Artifact (7%-10% from Minibosses, 25% from Map Boss)
  if (tier === 'miniboss' || tier === 'mapBoss') {
    const baseArt =
      tier === 'mapBoss'
        ? rates.artifact.mapBoss
        : rates.artifact.minibossMin + Math.random() * (rates.artifact.minibossMax - rates.artifact.minibossMin);
    if (Math.random() < baseArt * bossLootMult) {
      const artPool = getItemsByTier('artifact', (it) => it.category !== 'boss_material' && it.category !== 'special_charm');
      const chosen = pickRandom(artPool);
      if (chosen) drops.push(makeItemDrop(monster.x, monster.y, chosen, 1));
    }
  }

  // 6. Map Boss Exclusive Materials (Phase 3 Pet Revive Material + Boss Special Charm)
  if (tier === 'mapBoss') {
    if (Math.random() < (monster.def.bossReviveMatChance || 0.35)) {
      const mat = getItemDef('mat_boss_revive_core');
      if (mat) drops.push(makeItemDrop(monster.x, monster.y, mat, 1));
    }
    if (Math.random() < (monster.def.bossSpecialCharmChance || 0.12) * bossLootMult) {
      const charm = getItemDef('spec_boss_charm_aegis');
      if (charm) drops.push(makeItemDrop(monster.x, monster.y, charm, 1));
    }
  }

  // 7. Very Rare (Endless zone can override normal/elite rate to 5%)
  const vrTable = rates.veryRare;
  let vrChance =
    tier === 'mapBoss'
      ? vrTable.mapBoss * bossLootMult
      : tier === 'miniboss'
      ? vrTable.miniboss * bossLootMult
      : tier === 'elite'
      ? vrTable.elite * lootMult
      : vrTable.normalMob * lootMult;
  if (zoneDef.bonuses?.rareOverride && (tier === 'normal' || tier === 'elite')) {
    vrChance = Math.max(vrChance, zoneDef.bonuses.rareOverride);
  }
  if (Math.random() < vrChance) {
    const vrPool = getItemsByTier('very_rare', (it) => it.category !== 'cosmetic');
    const chosen = pickRandom(vrPool);
    if (chosen) drops.push(makeItemDrop(monster.x, monster.y, chosen, 1));
  }

  // 8. Uncommon Gear / Accessories
  const uncChance =
    (tier === 'mapBoss'
      ? rates.uncommon.mapBoss
      : tier === 'miniboss'
      ? rates.uncommon.miniboss
      : tier === 'elite'
      ? rates.uncommon.elite
      : rates.uncommon.normalMob) * lootMult;
  if (Math.random() < uncChance) {
    const uncPool = getItemsByTier('uncommon');
    const chosen = pickRandom(uncPool);
    if (chosen) drops.push(makeItemDrop(monster.x, monster.y, chosen, 1));
  }

  // 9. Common Food / Drinks / Crafting Mats (Foundry & Phase 2 zones can boost scrap/material yields)
  const scrapMult = zoneDef.bonuses?.scrapLootMult || 1.0;
  const comChance =
    tier === 'mapBoss'
      ? rates.common.mapBoss
      : tier === 'miniboss'
      ? rates.common.miniboss
      : tier === 'elite'
      ? rates.common.elite
      : rates.common.normalMob;
  if (Math.random() < comChance) {
    const comPool = getItemsByTier('common', (it) => it.category !== 'weapon');
    const chosen = pickRandom(comPool);
    if (chosen) {
      const baseQty =
        chosen.category === 'material'
          ? tier === 'miniboss' || tier === 'mapBoss'
            ? 3
            : 1 + Math.floor(Math.random() * 2)
          : 1;
      const qty = chosen.category === 'material' ? Math.max(1, Math.round(baseQty * scrapMult)) : baseQty;
      drops.push(makeItemDrop(monster.x, monster.y, chosen, qty));
    }
  }

  // 10. Zone 3 Endless Exclusive Safe House Cosmetics / Decorations
  const cosmeticChance = zoneDef.bonuses?.cosmeticDropChance || 0;
  if (cosmeticChance > 0 && (tier === 'elite' || tier === 'miniboss' || tier === 'mapBoss')) {
    const mult = tier === 'mapBoss' ? 5 : tier === 'miniboss' ? 2.5 : 1;
    if (Math.random() < cosmeticChance * mult) {
      const cosmetics = [...gameState.itemsById.values()].filter((it) => it.category === 'cosmetic');
      const owned = new Set(gameState.save?.unlockedCosmetics || []);
      const unowned = cosmetics.filter((c) => !owned.has(c.id));
      const chosen = pickRandom(unowned.length > 0 ? unowned : cosmetics);
      if (chosen) drops.push(makeItemDrop(monster.x, monster.y, chosen, 1));
    }
  }

  return drops;
}

/**
 * Rolls loot when the player opens a wasteland container [E]:
 * 'crate' | 'military_locker' | 'med_cabinet'
 */
export function rollContainerLoot(kind, x, y, diffScalars, zoneDef = null) {
  const drops = [];
  const scrapMult = zoneDef?.bonuses?.scrapLootMult || 1.0;
  const consumables = getItemsByTier('common', (it) => it.category === 'consumable');
  const mats = getItemsByTier('common', (it) => it.category === 'material');
  const uncommons = getItemsByTier('uncommon');
  const veryRares = getItemsByTier('very_rare', (it) => it.category !== 'cosmetic');

  if (kind === 'military_locker') {
    // High-value gear & weapons cache
    const gear = pickRandom(uncommons);
    if (gear) drops.push(makeItemDrop(x, y, gear, 1));

    if (Math.random() < 0.22 * (diffScalars.lootMult || 1)) {
      const vr = pickRandom(veryRares);
      if (vr) drops.push(makeItemDrop(x, y, vr, 1));
    }

    const bn = Math.round((25 + Math.random() * 35) * (diffScalars.banknoteMult || 1));
    drops.push(new LootDrop({ x, y, kind: 'banknotes', qty: bn, tier: 'uncommon', label: `${bn} Banknotes` }));

    const mat = pickRandom(mats);
    if (mat) drops.push(makeItemDrop(x, y, mat, Math.max(2, Math.round(2 * scrapMult))));
    return drops;
  }

  if (kind === 'med_cabinet') {
    // Medical & high-recovery rations/drinks
    const stew = getItemDef('food_canned_stew');
    const stim = getItemDef('drink_stim_brew');
    const water = getItemDef('drink_filtered_water');
    const medPool = [stew, stim, water].filter(Boolean);

    const first = pickRandom(medPool) || pickRandom(consumables);
    const second = pickRandom(medPool) || pickRandom(consumables);
    if (first) drops.push(makeItemDrop(x, y, first, 1));
    if (second) drops.push(makeItemDrop(x, y, second, 1));

    if (Math.random() < 0.5) {
      const bn = Math.round((12 + Math.random() * 18) * (diffScalars.banknoteMult || 1));
      drops.push(new LootDrop({ x, y, kind: 'banknotes', qty: bn, tier: 'uncommon', label: `${bn} Banknotes` }));
    }
    return drops;
  }

  // Standard Salvage Crate
  const food = pickRandom(consumables);
  if (food) drops.push(makeItemDrop(x, y, food, 1));

  const mat = pickRandom(mats);
  if (mat && Math.random() < 0.85) {
    const baseMatQty = 1 + Math.floor(Math.random() * 2);
    drops.push(makeItemDrop(x, y, mat, Math.max(1, Math.round(baseMatQty * scrapMult))));
  }

  if (Math.random() < 0.65) {
    const bn = Math.round((12 + Math.random() * 20) * (diffScalars.banknoteMult || 1));
    drops.push(new LootDrop({
      x,
      y,
      kind: 'banknotes',
      qty: bn,
      tier: 'uncommon',
      label: `${bn} Banknotes`,
    }));
  }

  if (Math.random() < 0.22) {
    const eq = pickRandom(uncommons);
    if (eq) drops.push(makeItemDrop(x, y, eq, 1));
  }

  return drops;
}

export function rollCrateLoot(x, y, diffScalars) {
  return rollContainerLoot('crate', x, y, diffScalars);
}
