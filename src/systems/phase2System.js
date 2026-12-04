import {
  gameState,
  getItemDef,
  addItemPartialToContainer,
  addItemToContainer,
  persistSave,
} from '../core/gameState.js';

/**
 * ASHVAULT Phase 2 Core Systems:
 * - Item Salvaging / Dismantling -> Rusted Metal Scrap, Wasteland Junk Parts, Cloth, Wire Coils
 * - Fabrication Bench Crafting Recipes
 * - Enhancement Anvil (+1 to +10 gear upgrading)
 * - Safe House Base Upgrades (Vault Locker, Backpack, Bench, Anvil, Supply Terminal)
 * - Pre-Run Supply Terminal & In-Map Wasteland Merchant Skills
 */

const NON_SALVAGEABLE_IDS = new Set([
  'mat_rust_scrap',
  'mat_junk_parts',
  'mat_ash_cloth',
  'mat_wire_coil',
  'mat_boss_revive_core',
]);

export function countMaterialInSave(save, itemId) {
  let total = 0;
  for (const it of save.stash) {
    if (it.itemId === itemId) total += it.qty || 1;
  }
  for (const it of save.runBag) {
    if (it.itemId === itemId) total += it.qty || 1;
  }
  return total;
}

export function consumeMaterialFromSave(save, itemId, qty) {
  let needed = qty;
  const takeFrom = (list) => {
    for (let i = list.length - 1; i >= 0 && needed > 0; i--) {
      if (list[i].itemId !== itemId) continue;
      const take = Math.min(list[i].qty || 1, needed);
      list[i].qty -= take;
      needed -= take;
      if (list[i].qty <= 0) list.splice(i, 1);
    }
  };
  takeFrom(save.stash);
  if (needed > 0) takeFrom(save.runBag);
  return needed === 0;
}

/**
 * Player sell price is 10x cheaper than shop/market value (10% of item value).
 * Enhanced gear sells for slightly more (+15% per enhance level).
 */
export function getItemSellPrice(inst, def = null) {
  if (!inst) return 0;
  const itemDef = def || getItemDef(inst.itemId);
  if (!itemDef) return 0;
  const unitMarketVal = itemDef.value || 500;
  const enhMult = 1 + (inst.enhanceLevel || 0) * 0.15;
  const unitSell = Math.max(1, Math.round((unitMarketVal * enhMult) / 10));
  return unitSell * Math.max(1, inst.qty || 1);
}

export function canSalvageItem(def) {
  if (!def) return false;
  if (def.tier === 'secret_relic') return false;
  if (def.category === 'material' || def.category === 'boss_material' || def.category === 'relic') return false;
  if (NON_SALVAGEABLE_IDS.has(def.id)) return false;
  return true;
}

/**
 * Computes exact scrap/junk material yields when dismantling an item instance.
 * Returns array of { itemId, qty }.
 */
export function getSalvageYield(inst, def, unlockedSkills = []) {
  if (!inst || !canSalvageItem(def)) return [];
  const qty = Math.max(1, inst.qty || 1);
  const enh = Math.max(0, inst.enhanceLevel || 0);
  const hasScrapper = Array.isArray(unlockedSkills) && unlockedSkills.includes('skill_scrapper');
  const mult = hasScrapper ? 1.5 : 1.0;

  const totals = new Map();
  const add = (id, amount) => {
    if (amount <= 0) return;
    totals.set(id, (totals.get(id) || 0) + amount);
  };

  if (def.category === 'consumable') {
    // Dismantling canned food/bottles yields salvageable junk parts & scrap tin
    add('mat_junk_parts', Math.max(1, Math.round(1 * qty * mult)));
    if ((def.value || 0) >= 20) {
      add('mat_rust_scrap', Math.max(1, Math.round(1 * qty * mult)));
    }
  } else if (def.category === 'cosmetic') {
    add('mat_rust_scrap', Math.round(3 * qty * mult));
    add('mat_junk_parts', Math.round(3 * qty * mult));
    add('mat_wire_coil', Math.round(2 * qty * mult));
  } else {
    // Weapons, Armor, Accessories
    const tierBase = {
      common: { scrap: 2, junk: 1, wire: 0, cloth: 0 },
      uncommon: { scrap: 3, junk: 2, wire: 1, cloth: 1 },
      very_rare: { scrap: 6, junk: 3, wire: 2, cloth: 2 },
      artifact: { scrap: 10, junk: 5, wire: 4, cloth: 3 },
      dimensional: { scrap: 12, junk: 6, wire: 6, cloth: 3 },
    }[def.tier] || { scrap: 2, junk: 1, wire: 0, cloth: 0 };

    const isClothLike = def.slot === 'pants' || def.slot === 'mask' || def.slot === 'armor';
    const isElectronic =
      def.slot === 'ring' ||
      def.slot === 'necklace' ||
      def.slot === 'charm' ||
      def.slot === 'specialCharm' ||
      def.weaponType === 'ranged';

    add('mat_rust_scrap', Math.max(1, Math.round((tierBase.scrap + enh * 2) * qty * mult)));
    add('mat_junk_parts', Math.max(1, Math.round((tierBase.junk + enh) * qty * mult)));
    if (isClothLike && tierBase.cloth > 0) {
      add('mat_ash_cloth', Math.max(1, Math.round(tierBase.cloth * qty * mult)));
    }
    if (isElectronic && tierBase.wire > 0) {
      add('mat_wire_coil', Math.max(1, Math.round(tierBase.wire * qty * mult)));
    }
  }

  return [...totals.entries()].map(([itemId, count]) => ({ itemId, qty: count }));
}

export function formatSalvageYieldShort(yields) {
  if (!yields || yields.length === 0) return '';
  const labels = {
    mat_rust_scrap: 'เศษเหล็ก',
    mat_junk_parts: 'เศษขยะ',
    mat_ash_cloth: 'ผ้า',
    mat_wire_coil: 'ขดลวด',
  };
  return yields.map((y) => `${labels[y.itemId] || y.itemId} ×${y.qty}`).join(', ');
}

/**
 * Dismantles a single item instance inside a container (stash or runBag).
 * Places resulting materials into the target container (or fallback container if in Base).
 */
export function salvageItemFromContainer(container, capacity, uid, opts = {}) {
  const idx = container.findIndex((i) => i.uid === uid);
  if (idx === -1) return { ok: false, reason: 'Item not found.' };
  const inst = container[idx];
  const def = getItemDef(inst.itemId);
  if (!canSalvageItem(def)) return { ok: false, reason: 'This item cannot be salvaged.' };

  const yields = getSalvageYield(inst, def, opts.unlockedSkills || []);
  if (yields.length === 0) return { ok: false, reason: 'No salvageable parts.' };

  // Remove item first so its slot is available for materials
  container.splice(idx, 1);

  const gained = [];
  let overflowCount = 0;
  for (const y of yields) {
    let rem = y.qty;
    const primary = addItemPartialToContainer(container, capacity, y.itemId, rem);
    rem = primary.remaining;
    if (rem > 0 && opts.fallbackContainer && opts.fallbackCapacity) {
      const fb = addItemPartialToContainer(opts.fallbackContainer, opts.fallbackCapacity, y.itemId, rem);
      rem = fb.remaining;
    }
    const addedTotal = y.qty - rem;
    if (addedTotal > 0) gained.push({ itemId: y.itemId, qty: addedTotal });
    if (rem > 0) overflowCount += rem;
  }

  return { ok: true, itemName: def.name, gained, overflowCount };
}

/**
 * Batch-salvages multiple selected UIDs inside one container (e.g. In-Run Field Backpack).
 */
export function salvageMultipleFromContainer(container, capacity, uids, opts = {}) {
  let salvagedCount = 0;
  let overflowCount = 0;
  const gainedMap = new Map();

  for (const uid of [...uids]) {
    const res = salvageItemFromContainer(container, capacity, uid, opts);
    if (res.ok) {
      salvagedCount += 1;
      overflowCount += res.overflowCount || 0;
      for (const g of res.gained) {
        gainedMap.set(g.itemId, (gainedMap.get(g.itemId) || 0) + g.qty);
      }
    }
  }

  const gained = [...gainedMap.entries()].map(([itemId, qty]) => ({ itemId, qty }));
  return { ok: salvagedCount > 0, salvagedCount, gained, overflowCount };
}

// =========================================================================
// FABRICATION BENCH CRAFTING RECIPES
// =========================================================================
export const CRAFT_RECIPES = [
  // Bench Lv 0 (Available immediately in Phase 2!)
  {
    id: 'craft_ration',
    benchLevel: 0,
    outputItemId: 'food_stale_ration',
    outputQty: 2,
    banknotes: 280,
    materials: [{ itemId: 'mat_junk_parts', qty: 2 }],
  },
  {
    id: 'craft_water',
    benchLevel: 0,
    outputItemId: 'drink_filtered_water',
    outputQty: 2,
    banknotes: 320,
    materials: [
      { itemId: 'mat_junk_parts', qty: 2 },
      { itemId: 'mat_ash_cloth', qty: 1 },
    ],
  },
  {
    id: 'craft_stew',
    benchLevel: 0,
    outputItemId: 'food_canned_stew',
    outputQty: 1,
    banknotes: 420,
    materials: [
      { itemId: 'mat_junk_parts', qty: 2 },
      { itemId: 'mat_rust_scrap', qty: 2 },
    ],
  },
  {
    id: 'craft_stim',
    benchLevel: 0,
    outputItemId: 'drink_stim_brew',
    outputQty: 1,
    banknotes: 380,
    materials: [
      { itemId: 'mat_junk_parts', qty: 2 },
      { itemId: 'mat_wire_coil', qty: 1 },
    ],
  },
  // Bench Lv 0 — Starter Spear & Rations
  {
    id: 'craft_spear',
    benchLevel: 0,
    outputItemId: 'wpn_scrap_spear',
    outputQty: 1,
    banknotes: 350,
    materials: [
      { itemId: 'mat_rust_scrap', qty: 4 },
      { itemId: 'mat_junk_parts', qty: 3 },
    ],
  },
  // Bench Lv 1 — Uncommon Gear (Bow, LMG, Cleaver, Pistol, Armor)
  {
    id: 'craft_bow',
    benchLevel: 1,
    outputItemId: 'wpn_scrap_bow',
    outputQty: 1,
    banknotes: 760,
    materials: [
      { itemId: 'mat_rust_scrap', qty: 4 },
      { itemId: 'mat_ash_cloth', qty: 4 },
      { itemId: 'mat_wire_coil', qty: 3 },
    ],
  },
  {
    id: 'craft_lmg',
    benchLevel: 1,
    outputItemId: 'wpn_scrap_smg',
    outputQty: 1,
    banknotes: 920,
    materials: [
      { itemId: 'mat_rust_scrap', qty: 9 },
      { itemId: 'mat_wire_coil', qty: 4 },
      { itemId: 'mat_junk_parts', qty: 5 },
    ],
  },
  {
    id: 'craft_cleaver',
    benchLevel: 1,
    outputItemId: 'wpn_rebar_cleaver',
    outputQty: 1,
    banknotes: 750,
    materials: [
      { itemId: 'mat_rust_scrap', qty: 6 },
      { itemId: 'mat_junk_parts', qty: 4 },
    ],
  },
  {
    id: 'craft_pistol',
    benchLevel: 1,
    outputItemId: 'wpn_rust_pistol',
    outputQty: 1,
    banknotes: 820,
    materials: [
      { itemId: 'mat_rust_scrap', qty: 6 },
      { itemId: 'mat_wire_coil', qty: 3 },
      { itemId: 'mat_junk_parts', qty: 3 },
    ],
  },
  {
    id: 'craft_leather_rig',
    benchLevel: 1,
    outputItemId: 'eq_armor_leather_vest',
    outputQty: 1,
    banknotes: 720,
    materials: [
      { itemId: 'mat_rust_scrap', qty: 4 },
      { itemId: 'mat_ash_cloth', qty: 5 },
    ],
  },
  {
    id: 'craft_dust_mask',
    benchLevel: 1,
    outputItemId: 'acc_mask_dust',
    outputQty: 1,
    banknotes: 680,
    materials: [
      { itemId: 'mat_ash_cloth', qty: 3 },
      { itemId: 'mat_junk_parts', qty: 3 },
      { itemId: 'mat_wire_coil', qty: 2 },
    ],
  },
  {
    id: 'craft_boots',
    benchLevel: 1,
    outputItemId: 'eq_boots_tread',
    outputQty: 1,
    banknotes: 650,
    materials: [
      { itemId: 'mat_rust_scrap', qty: 4 },
      { itemId: 'mat_ash_cloth', qty: 3 },
      { itemId: 'mat_junk_parts', qty: 2 },
    ],
  },
  // Bench Lv 2 — Very Rare Gear
  {
    id: 'craft_pike',
    benchLevel: 2,
    outputItemId: 'wpn_tactical_pike',
    outputQty: 1,
    banknotes: 2050,
    materials: [
      { itemId: 'mat_rust_scrap', qty: 13 },
      { itemId: 'mat_wire_coil', qty: 8 },
      { itemId: 'mat_junk_parts', qty: 5 },
    ],
  },
  {
    id: 'craft_compound_bow',
    benchLevel: 2,
    outputItemId: 'wpn_compound_bow',
    outputQty: 1,
    banknotes: 2250,
    materials: [
      { itemId: 'mat_rust_scrap', qty: 10 },
      { itemId: 'mat_wire_coil', qty: 9 },
      { itemId: 'mat_ash_cloth', qty: 6 },
    ],
  },
  {
    id: 'craft_carbine',
    benchLevel: 2,
    outputItemId: 'wpn_vr_carbine',
    outputQty: 1,
    banknotes: 2200,
    materials: [
      { itemId: 'mat_rust_scrap', qty: 14 },
      { itemId: 'mat_wire_coil', qty: 8 },
      { itemId: 'mat_junk_parts', qty: 6 },
    ],
  },
  {
    id: 'craft_shotgun',
    benchLevel: 2,
    outputItemId: 'wpn_vr_scattergun',
    outputQty: 1,
    banknotes: 2300,
    materials: [
      { itemId: 'mat_rust_scrap', qty: 14 },
      { itemId: 'mat_wire_coil', qty: 6 },
      { itemId: 'mat_junk_parts', qty: 8 },
    ],
  },
  {
    id: 'craft_vibroblade',
    benchLevel: 2,
    outputItemId: 'wpn_vr_vibroblade',
    outputQty: 1,
    banknotes: 2100,
    materials: [
      { itemId: 'mat_rust_scrap', qty: 12 },
      { itemId: 'mat_wire_coil', qty: 8 },
      { itemId: 'mat_ash_cloth', qty: 4 },
    ],
  },
  {
    id: 'craft_kevlar',
    benchLevel: 2,
    outputItemId: 'eq_vr_armor_kevlar',
    outputQty: 1,
    banknotes: 1950,
    materials: [
      { itemId: 'mat_rust_scrap', qty: 14 },
      { itemId: 'mat_ash_cloth', qty: 10 },
      { itemId: 'mat_wire_coil', qty: 4 },
    ],
  },
  {
    id: 'craft_riot_helmet',
    benchLevel: 2,
    outputItemId: 'eq_vr_helmet_riot',
    outputQty: 1,
    banknotes: 1700,
    materials: [
      { itemId: 'mat_rust_scrap', qty: 10 },
      { itemId: 'mat_wire_coil', qty: 6 },
      { itemId: 'mat_junk_parts', qty: 4 },
    ],
  },
  // Bench Lv 3 — Artifact Blueprints
  {
    id: 'craft_vulcan_mg',
    benchLevel: 3,
    outputItemId: 'wpn_vulcan_mg',
    outputQty: 1,
    banknotes: 5400,
    materials: [
      { itemId: 'mat_rust_scrap', qty: 28 },
      { itemId: 'mat_wire_coil', qty: 16 },
      { itemId: 'mat_junk_parts', qty: 14 },
    ],
  },
  {
    id: 'craft_signet_cinder',
    benchLevel: 3,
    outputItemId: 'art_ring_ember',
    outputQty: 1,
    banknotes: 4800,
    materials: [
      { itemId: 'mat_rust_scrap', qty: 22 },
      { itemId: 'mat_wire_coil', qty: 14 },
      { itemId: 'mat_junk_parts', qty: 10 },
    ],
  },
  {
    id: 'craft_rebreather',
    benchLevel: 3,
    outputItemId: 'art_mask_rebreather',
    outputQty: 1,
    banknotes: 4500,
    materials: [
      { itemId: 'mat_ash_cloth', qty: 18 },
      { itemId: 'mat_wire_coil', qty: 14 },
      { itemId: 'mat_rust_scrap', qty: 10 },
    ],
  },
];

export function canCraftRecipe(save, recipe) {
  const benchLv = save.baseUpgrades?.craftingBenchLevel || 0;
  if (benchLv < recipe.benchLevel) return { ok: false, reason: `Requires Bench Lv.${recipe.benchLevel}` };
  if (save.currencies.banknotes < recipe.banknotes) return { ok: false, reason: 'Not enough Banknotes' };
  for (const m of recipe.materials) {
    if (countMaterialInSave(save, m.itemId) < m.qty) {
      const mDef = getItemDef(m.itemId);
      return { ok: false, reason: `Need ${m.qty}x ${mDef?.name || m.itemId}` };
    }
  }
  return { ok: true, reason: '' };
}

export function executeCraftRecipe(save, recipeId) {
  const recipe = CRAFT_RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return { ok: false, reason: 'Unknown recipe' };
  const check = canCraftRecipe(save, recipe);
  if (!check.ok) return check;

  const added = addItemToContainer(save.stash, save.stashCapacity, recipe.outputItemId, recipe.outputQty);
  if (!added) return { ok: false, reason: 'Vault Locker is full!' };

  save.currencies.banknotes -= recipe.banknotes;
  for (const m of recipe.materials) {
    consumeMaterialFromSave(save, m.itemId, m.qty);
  }
  persistSave();
  const outDef = getItemDef(recipe.outputItemId);
  return { ok: true, itemName: outDef?.name || recipe.outputItemId, qty: recipe.outputQty };
}

// =========================================================================
// ENHANCEMENT ANVIL (+1 to +10)
// =========================================================================
export function getMaxEnhanceLevel(save) {
  const lv = save.baseUpgrades?.enhancementAnvilLevel || 0;
  return [3, 5, 8, 10][Math.min(3, Math.max(0, lv))];
}

export function getEnhanceCost(inst, def) {
  const cur = inst.enhanceLevel || 0;
  const next = cur + 1;
  const tierScale = {
    common: 0.75,
    uncommon: 1.0,
    very_rare: 1.45,
    artifact: 2.0,
    dimensional: 2.3,
  }[def?.tier] || 1.0;

  const banknotes = Math.round((250 + cur * 280 + cur * cur * 85) * tierScale);
  const scrap = Math.max(2, Math.round((2 + cur * 2) * tierScale));
  const junk = Math.max(1, Math.round((1 + cur) * tierScale));
  const wire = next >= 4 ? Math.max(1, Math.round((next - 3) * tierScale)) : 0;

  const materials = [
    { itemId: 'mat_rust_scrap', qty: scrap },
    { itemId: 'mat_junk_parts', qty: junk },
  ];
  if (wire > 0) materials.push({ itemId: 'mat_wire_coil', qty: wire });

  return { nextLevel: next, banknotes, materials };
}

export function executeEnhanceItem(save, inst) {
  if (!inst) return { ok: false, reason: 'No item selected' };
  const def = getItemDef(inst.itemId);
  if (!def || !def.slot) return { ok: false, reason: 'Only equippable gear can be enhanced' };

  const maxLv = getMaxEnhanceLevel(save);
  const curLv = inst.enhanceLevel || 0;
  if (curLv >= maxLv) {
    return {
      ok: false,
      reason: curLv >= 10 ? 'Already at MAX (+10)' : `Upgrade Enhancement Anvil to push past +${maxLv}`,
    };
  }

  const cost = getEnhanceCost(inst, def);
  if (save.currencies.banknotes < cost.banknotes) return { ok: false, reason: 'Not enough Banknotes' };
  for (const m of cost.materials) {
    if (countMaterialInSave(save, m.itemId) < m.qty) {
      const mDef = getItemDef(m.itemId);
      return { ok: false, reason: `Need ${m.qty}x ${mDef?.name || m.itemId}` };
    }
  }

  save.currencies.banknotes -= cost.banknotes;
  for (const m of cost.materials) {
    consumeMaterialFromSave(save, m.itemId, m.qty);
  }
  inst.enhanceLevel = curLv + 1;
  persistSave();
  return { ok: true, newLevel: inst.enhanceLevel, itemName: def.name };
}

// =========================================================================
// SAFE HOUSE BASE UPGRADES
// =========================================================================
export const BASE_UPGRADE_DEFS = [
  {
    key: 'stashLevel',
    name: 'Vault Locker Expansion',
    description: 'Expands permanent Home Stash capacity (100% safe on death).',
    tiers: [
      { level: 2, label: '40 Slots', banknotes: 1200, materials: [{ itemId: 'mat_rust_scrap', qty: 8 }, { itemId: 'mat_junk_parts', qty: 6 }], apply: (s) => { s.stashCapacity = 40; } },
      { level: 3, label: '56 Slots', banknotes: 2800, materials: [{ itemId: 'mat_rust_scrap', qty: 16 }, { itemId: 'mat_junk_parts', qty: 12 }], apply: (s) => { s.stashCapacity = 56; } },
      { level: 4, label: '76 Slots', banknotes: 5500, materials: [{ itemId: 'mat_rust_scrap', qty: 28 }, { itemId: 'mat_wire_coil', qty: 10 }], apply: (s) => { s.stashCapacity = 76; } },
      { level: 5, label: '100 Slots', banknotes: 9500, materials: [{ itemId: 'mat_rust_scrap', qty: 45 }, { itemId: 'mat_wire_coil', qty: 18 }], apply: (s) => { s.stashCapacity = 100; } },
    ],
  },
  {
    key: 'runBagLevel',
    name: 'Tactical Backpack Rig',
    description: 'Expands Field Backpack slots carried into wasteland runs.',
    tiers: [
      { level: 2, label: '20 Slots', banknotes: 1800, materials: [{ itemId: 'mat_ash_cloth', qty: 10 }, { itemId: 'mat_junk_parts', qty: 8 }], apply: (s) => { s.runBagCapacity = 20; } },
      { level: 3, label: '24 Slots', banknotes: 4200, materials: [{ itemId: 'mat_ash_cloth', qty: 20 }, { itemId: 'mat_rust_scrap', qty: 16 }], apply: (s) => { s.runBagCapacity = 24; } },
    ],
  },
  {
    key: 'craftingBenchLevel',
    name: 'Fabrication Bench',
    description: 'Unlocks higher-tier Crafting Blueprints (Lv.1 Uncommon, Lv.2 Very Rare, Lv.3 Artifact).',
    tiers: [
      { level: 1, label: 'Uncommon Gear', banknotes: 1000, materials: [{ itemId: 'mat_rust_scrap', qty: 8 }, { itemId: 'mat_junk_parts', qty: 6 }], apply: () => {} },
      { level: 2, label: 'Very Rare Gear', banknotes: 3200, materials: [{ itemId: 'mat_rust_scrap', qty: 18 }, { itemId: 'mat_wire_coil', qty: 10 }], apply: () => {} },
      { level: 3, label: 'Artifact Gear', banknotes: 7500, materials: [{ itemId: 'mat_rust_scrap', qty: 32 }, { itemId: 'mat_wire_coil', qty: 20 }, { itemId: 'mat_ash_cloth', qty: 14 }], apply: () => {} },
    ],
  },
  {
    key: 'enhancementAnvilLevel',
    name: 'Enhancement Anvil',
    description: 'Raises maximum gear enhancement cap (+3 → +5 → +8 → +10).',
    tiers: [
      { level: 1, label: 'Cap +5', banknotes: 1300, materials: [{ itemId: 'mat_rust_scrap', qty: 10 }, { itemId: 'mat_junk_parts', qty: 6 }], apply: () => {} },
      { level: 2, label: 'Cap +8', banknotes: 3600, materials: [{ itemId: 'mat_rust_scrap', qty: 22 }, { itemId: 'mat_wire_coil', qty: 10 }], apply: () => {} },
      { level: 3, label: 'Cap +10', banknotes: 8000, materials: [{ itemId: 'mat_rust_scrap', qty: 36 }, { itemId: 'mat_wire_coil', qty: 18 }], apply: () => {} },
    ],
  },
  {
    key: 'supplyShopLevel',
    name: 'Supply Terminal',
    description: 'Expands pre-run stock & gives permanent 10%–20% Supply Shop discounts.',
    tiers: [
      { level: 1, label: '-10% + Mats', banknotes: 1000, materials: [{ itemId: 'mat_junk_parts', qty: 8 }, { itemId: 'mat_wire_coil', qty: 4 }], apply: () => {} },
      { level: 2, label: '-20% + Gear Stock', banknotes: 2800, materials: [{ itemId: 'mat_rust_scrap', qty: 14 }, { itemId: 'mat_wire_coil', qty: 10 }], apply: () => {} },
    ],
  },
];

export function getNextBaseUpgradeTier(save, key) {
  const def = BASE_UPGRADE_DEFS.find((d) => d.key === key);
  if (!def) return null;
  const cur = save.baseUpgrades?.[key] ?? (key === 'stashLevel' || key === 'runBagLevel' ? 1 : 0);
  return def.tiers.find((t) => t.level > cur) || null;
}

export function executeBaseUpgrade(save, key) {
  const tier = getNextBaseUpgradeTier(save, key);
  if (!tier) return { ok: false, reason: 'Already at MAX level' };
  if (save.currencies.banknotes < tier.banknotes) return { ok: false, reason: 'Not enough Banknotes' };
  for (const m of tier.materials) {
    if (countMaterialInSave(save, m.itemId) < m.qty) {
      const mDef = getItemDef(m.itemId);
      return { ok: false, reason: `Need ${m.qty}x ${mDef?.name || m.itemId}` };
    }
  }

  save.currencies.banknotes -= tier.banknotes;
  for (const m of tier.materials) {
    consumeMaterialFromSave(save, m.itemId, m.qty);
  }
  save.baseUpgrades[key] = tier.level;
  tier.apply(save);
  persistSave();
  return { ok: true, level: tier.level, label: tier.label };
}

// =========================================================================
// PRE-RUN SUPPLY TERMINAL (SHOP) — Rebalanced for 1000+/run Economy (All 500+ ฿)
// Player sell-back price is strictly 1/10 of market value (10x cheaper than shop!)
// =========================================================================
export const SUPPLY_SHOP_CATALOG = [
  { itemId: 'food_stale_ration', qty: 1, basePrice: 550, minShopLevel: 0 },
  { itemId: 'drink_filtered_water', qty: 1, basePrice: 600, minShopLevel: 0 },
  { itemId: 'drink_stim_brew', qty: 1, basePrice: 750, minShopLevel: 0 },
  { itemId: 'food_canned_stew', qty: 1, basePrice: 900, minShopLevel: 0 },
  { itemId: 'mat_junk_parts', qty: 1, basePrice: 500, minShopLevel: 0 },
  { itemId: 'mat_rust_scrap', qty: 1, basePrice: 550, minShopLevel: 0 },
  { itemId: 'mat_ash_cloth', qty: 1, basePrice: 550, minShopLevel: 1 },
  { itemId: 'mat_wire_coil', qty: 1, basePrice: 650, minShopLevel: 1 },
  { itemId: 'wpn_scrap_spear', qty: 1, basePrice: 700, minShopLevel: 0 },
  { itemId: 'wpn_scrap_bow', qty: 1, basePrice: 2200, minShopLevel: 1 },
  { itemId: 'wpn_scrap_smg', qty: 1, basePrice: 2600, minShopLevel: 1 },
  { itemId: 'eq_helmet_hard_hat', qty: 1, basePrice: 1800, minShopLevel: 2 },
  { itemId: 'wpn_rust_pistol', qty: 1, basePrice: 2400, minShopLevel: 2 },
];

export function getSupplyPrice(save, entry) {
  const shopLv = save.baseUpgrades?.supplyShopLevel || 0;
  const discount = shopLv >= 2 ? 0.8 : shopLv >= 1 ? 0.9 : 1.0;
  return Math.max(500, Math.round(entry.basePrice * discount));
}

export function buySupplyEntry(save, itemId, target = 'runBag', count = 1) {
  const buyCount = Math.max(1, Math.min(99, Math.floor(Number(count) || 1)));
  const entry = SUPPLY_SHOP_CATALOG.find((e) => e.itemId === itemId);
  if (!entry) return { ok: false, reason: 'Item unavailable' };
  const shopLv = save.baseUpgrades?.supplyShopLevel || 0;
  if (shopLv < entry.minShopLevel) return { ok: false, reason: `Requires Supply Terminal Lv.${entry.minShopLevel}` };

  const unitPrice = getSupplyPrice(save, entry);
  const totalPrice = unitPrice * buyCount;
  if (save.currencies.banknotes < totalPrice) return { ok: false, reason: `Not enough Banknotes (need ฿ ${totalPrice.toLocaleString()})` };

  const totalQty = entry.qty * buyCount;
  const list = target === 'stash' ? save.stash : save.runBag;
  const cap = target === 'stash' ? save.stashCapacity : save.runBagCapacity;

  // Test-add on a shallow clone first so we never partially charge if container overflows
  const simList = list.map((it) => ({ ...it }));
  const canFit = addItemToContainer(simList, cap, entry.itemId, totalQty);
  if (!canFit) {
    return {
      ok: false,
      reason: target === 'stash' ? 'Vault Locker does not have enough space!' : 'Tactical Backpack does not have enough space!',
    };
  }

  addItemToContainer(list, cap, entry.itemId, totalQty);
  save.currencies.banknotes -= totalPrice;
  persistSave();
  return { ok: true, price: totalPrice, qty: totalQty, count: buyCount };
}

// =========================================================================
// IN-MAP WASTELAND MERCHANT (SKILLS + FIELD SUPPLIES)
// =========================================================================
export const MERCHANT_SKILLS = [
  {
    id: 'skill_taming',
    name: 'Beast Taming License',
    cost: 2200,
    tag: 'PHASE 3 READY',
    description: 'Unlocks the Taming Skill (Phase 3 Pets) + permanently grants +5 ATK & +4% Crit Chance.',
  },
  {
    id: 'skill_scrapper',
    name: 'Master Scrapper',
    cost: 1400,
    tag: 'SALVAGE +50%',
    description: 'Permanently yields +50% bonus Rusted Metal Scrap & Junk Parts when salvaging items.',
  },
  {
    id: 'skill_scavenger',
    name: "Scavenger's Eye",
    cost: 1800,
    tag: 'LOOT & ฿',
    description: 'Permanently grants +20% Banknote drops and +40px loot pickup magnet radius.',
  },
  {
    id: 'skill_iron_lungs',
    name: 'Iron Lungs',
    cost: 1600,
    tag: 'SURVIVAL',
    description: 'Permanently grants +25 Max Stamina, +15% Fatigue Resistance & +10 Move Speed.',
  },
  {
    id: 'skill_medic',
    name: 'Field Medic Training',
    cost: 1900,
    tag: 'VITALITY',
    description: 'Permanently grants +25 Max HP and +0.45 HP/sec regeneration.',
  },
];

export const MERCHANT_FIELD_SUPPLIES = [
  { itemId: 'food_stale_ration', qty: 1, cost: 600 },
  { itemId: 'drink_filtered_water', qty: 1, cost: 650 },
  { itemId: 'drink_stim_brew', qty: 1, cost: 800 },
  { itemId: 'food_canned_stew', qty: 1, cost: 950 },
  { itemId: 'mat_rust_scrap', qty: 1, cost: 600 },
];
