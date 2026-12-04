import { BASE_PLAYER_STATS, EQUIPMENT_SLOTS } from './config.js';
import { createItemInstance, createCharacterProfile, writeAccount } from './storage.js';

export const gameState = {
  dataLoaded: false,
  itemsData: null,
  itemsById: new Map(),
  monstersById: new Map(),
  zonesById: new Map(),
  zonesList: [],
  account: null,
  save: null, // Active character profile inside account.characters
  mode: 'base', // 'base' | 'run'
  activeRun: null,
};

export async function loadGameData() {
  const [itemsRes, monstersRes, zonesRes] = await Promise.all([
    fetch('./data/items.json'),
    fetch('./data/monsters.json'),
    fetch('./data/zones.json'),
  ]);

  if (!itemsRes.ok || !monstersRes.ok || !zonesRes.ok) {
    throw new Error('Failed to load ASHVAULT JSON data files.');
  }

  const itemsJson = await itemsRes.json();
  const monstersJson = await monstersRes.json();
  const zonesJson = await zonesRes.json();

  gameState.itemsData = itemsJson;
  gameState.itemsById.clear();
  for (const item of itemsJson.items) {
    gameState.itemsById.set(item.id, item);
  }

  gameState.monstersById.clear();
  for (const m of monstersJson.monsters) {
    gameState.monstersById.set(m.id, m);
  }

  gameState.zonesById.clear();
  gameState.zonesList = zonesJson.zones;
  for (const z of zonesJson.zones) {
    gameState.zonesById.set(z.id, z);
  }

  gameState.dataLoaded = true;
}

export function setAccount(account) {
  gameState.account = account;
  syncActiveCharacter();
}

export function syncActiveCharacter() {
  if (!gameState.account || !Array.isArray(gameState.account.characters) || gameState.account.characters.length === 0) {
    gameState.save = null;
    return null;
  }
  const found =
    gameState.account.characters.find((c) => c.id === gameState.account.activeCharacterId) ||
    gameState.account.characters[0];
  gameState.account.activeCharacterId = found.id;
  gameState.save = found;
  return found;
}

export function selectCharacter(charId) {
  if (!gameState.account) return null;
  const found = gameState.account.characters.find((c) => c.id === charId);
  if (!found) return null;
  gameState.account.activeCharacterId = found.id;
  gameState.save = found;
  persistSave();
  return found;
}

export function createNewCharacter({ name, background, accentColor }) {
  if (!gameState.account) return null;
  const profile = createCharacterProfile({ name, background, accentColor });
  gameState.account.characters.push(profile);
  gameState.account.activeCharacterId = profile.id;
  gameState.save = profile;
  persistSave();
  return profile;
}

export function deleteCharacterById(charId) {
  if (!gameState.account) return false;
  if (gameState.account.characters.length <= 1) return false;
  const idx = gameState.account.characters.findIndex((c) => c.id === charId);
  if (idx === -1) return false;
  gameState.account.characters.splice(idx, 1);
  syncActiveCharacter();
  persistSave();
  return true;
}

export function getItemDef(itemId) {
  return gameState.itemsById.get(itemId) || null;
}

export function persistSave() {
  if (gameState.account) {
    writeAccount(gameState.account);
  }
}

export function canContainerAcceptItem(container, capacity, itemId) {
  const def = getItemDef(itemId);
  if (!def) return false;
  if (def.stackable) {
    const maxStack = def.maxStack || 20;
    for (const entry of container) {
      if (entry.itemId === itemId && entry.qty < maxStack) return true;
    }
  }
  return container.length < capacity;
}

export function addItemPartialToContainer(container, capacity, itemId, qty = 1, extra = {}) {
  const def = getItemDef(itemId);
  if (!def) return { added: 0, remaining: qty };

  let remaining = qty;
  if (def.stackable) {
    const maxStack = def.maxStack || 20;
    for (const entry of container) {
      if (entry.itemId === itemId && entry.qty < maxStack) {
        const space = maxStack - entry.qty;
        const add = Math.min(space, remaining);
        entry.qty += add;
        remaining -= add;
        if (remaining <= 0) return { added: qty, remaining: 0 };
      }
    }
  }

  while (remaining > 0 && container.length < capacity) {
    const maxStack = def.stackable ? (def.maxStack || 20) : 1;
    const take = Math.min(maxStack, remaining);
    container.push(createItemInstance(itemId, take, extra));
    remaining -= take;
  }

  return { added: qty - remaining, remaining };
}

export function addItemToContainer(container, capacity, itemId, qty = 1, extra = {}) {
  const res = addItemPartialToContainer(container, capacity, itemId, qty, extra);
  return res.remaining === 0;
}

export function ensureAntiSoftlockGear(save) {
  const hasWeaponEquipped = Boolean(save.equipment.weapon);
  const hasWeaponInStash = save.stash.some((it) => {
    const def = getItemDef(it.itemId);
    return def && def.slot === 'weapon';
  });
  const hasWeaponInBag = save.runBag.some((it) => {
    const def = getItemDef(it.itemId);
    return def && def.slot === 'weapon';
  });

  let granted = false;
  if (!hasWeaponEquipped && !hasWeaponInStash && !hasWeaponInBag) {
    save.equipment.weapon = createItemInstance('wpn_scrap_pipe', 1);
    granted = true;
  }

  const hasFoodAnywhere = [...save.stash, ...save.runBag].some((it) => {
    const def = getItemDef(it.itemId);
    return def && def.category === 'consumable';
  });
  if (!hasFoodAnywhere && save.runBag.length < save.runBagCapacity) {
    addItemToContainer(save.runBag, save.runBagCapacity, 'food_stale_ration', 2);
    granted = true;
  }
  return granted;
}

export function computePlayerStats(equipment, buffs = [], unlockedSkills = null) {
  const skills = Array.isArray(unlockedSkills) ? unlockedSkills : (gameState.save?.unlockedSkills || []);
  const stats = {
    maxHp: BASE_PLAYER_STATS.maxHp,
    maxStamina: BASE_PLAYER_STATS.maxStamina,
    maxFatigue: BASE_PLAYER_STATS.maxFatigue,
    moveSpeed: BASE_PLAYER_STATS.moveSpeed,
    defense: BASE_PLAYER_STATS.defense,
    damageBonus: BASE_PLAYER_STATS.damage,
    critChance: BASE_PLAYER_STATS.critChance,
    critMult: BASE_PLAYER_STATS.critMult,
    pickupRadius: BASE_PLAYER_STATS.pickupRadius,
    hpRegen: BASE_PLAYER_STATS.hpRegen,
    staminaRegen: BASE_PLAYER_STATS.staminaRegen,
    fatigueResist: 0,
    lifesteal: 0,
    banknoteBonus: 0,
    dodgeCooldownBonus: 0,
    radarRangeBonus: 1,
    weapon: null,
  };

  // Permanent skills bought from In-Map Wasteland Merchant (Phase 2)
  if (skills.includes('skill_taming')) {
    stats.damageBonus += 5;
    stats.critChance += 0.04;
  }
  if (skills.includes('skill_scavenger')) {
    stats.banknoteBonus += 0.2;
    stats.pickupRadius += 40;
  }
  if (skills.includes('skill_iron_lungs')) {
    stats.maxStamina += 25;
    stats.fatigueResist += 0.15;
    stats.moveSpeed += 10;
  }
  if (skills.includes('skill_medic')) {
    stats.maxHp += 25;
    stats.hpRegen += 0.45;
  }

  for (const slotDef of EQUIPMENT_SLOTS) {
    const inst = equipment[slotDef.key];
    if (!inst) continue;
    const def = getItemDef(inst.itemId);
    if (!def) continue;

    const enhMult = 1 + (inst.enhanceLevel || 0) * 0.08;

    if (slotDef.key === 'weapon') {
      stats.weapon = {
        ...def,
        enhanceLevel: inst.enhanceLevel || 0,
        computedDamage: Math.round((def.stats?.damage || 12) * enhMult),
      };
      if (def.stats?.critChance) stats.critChance += def.stats.critChance;
      if (def.stats?.moveSpeed) stats.moveSpeed += def.stats.moveSpeed;
      continue;
    }

    const s = def.stats || {};
    if (s.maxHp) stats.maxHp += Math.round(s.maxHp * enhMult);
    if (s.maxStamina) stats.maxStamina += Math.round(s.maxStamina * enhMult);
    if (s.defense) stats.defense += Math.round(s.defense * enhMult);
    if (s.damage) stats.damageBonus += Math.round(s.damage * enhMult);
    if (s.moveSpeed) stats.moveSpeed += s.moveSpeed;
    if (s.critChance) stats.critChance += s.critChance;
    if (s.pickupRadius) stats.pickupRadius += s.pickupRadius;
    if (s.hpRegen) stats.hpRegen += s.hpRegen;
    if (s.staminaRegen) stats.staminaRegen += s.staminaRegen;
    if (s.fatigueResist) stats.fatigueResist += s.fatigueResist;
    if (s.lifesteal) stats.lifesteal += s.lifesteal;
    if (s.banknoteBonus) stats.banknoteBonus += s.banknoteBonus;
    if (s.dodgeCooldownBonus) stats.dodgeCooldownBonus += s.dodgeCooldownBonus;
    if (s.radarRangeBonus) stats.radarRangeBonus = Math.max(stats.radarRangeBonus, s.radarRangeBonus);

    if (inst.meta && inst.meta.memorialStats) {
      const ms = inst.meta.memorialStats;
      if (ms.defense) stats.defense += ms.defense;
      if (ms.hpRegen) stats.hpRegen += ms.hpRegen;
      if (ms.maxHp) stats.maxHp += ms.maxHp;
    }
  }

  // Non-stacking buff aggregation: take highest single bonus per stat (no duplicate stacking!)
  let bestSpeedBonus = 0;
  let bestDamageBonus = 0;
  let fatigueDrainMult = 1;
  for (const buff of buffs) {
    if (buff.speedBonus) bestSpeedBonus = Math.max(bestSpeedBonus, buff.speedBonus);
    if (buff.damageBonus) bestDamageBonus = Math.max(bestDamageBonus, buff.damageBonus);
    if (buff.fatigueDrainMult) fatigueDrainMult = Math.min(fatigueDrainMult, buff.fatigueDrainMult);
  }
  stats.damageBonus += bestDamageBonus;

  stats.moveSpeed = Math.max(95, Math.round(stats.moveSpeed * (1 + bestSpeedBonus)));
  stats.fatigueResist = Math.min(0.85, stats.fatigueResist);
  stats.effectiveFatigueDrainMult = fatigueDrainMult * (1 - stats.fatigueResist);
  stats.dodgeCooldown = Math.max(0.45, BASE_PLAYER_STATS.dodgeCooldown * (1 - Math.min(0.55, stats.dodgeCooldownBonus)));

  if (!stats.weapon) {
    stats.weapon = {
      id: 'unarmed',
      name: 'Bare Knuckles',
      weaponType: 'melee',
      iconColor: '#d6d3d1',
      computedDamage: 10,
      stats: {
        damage: 10,
        attackSpeed: 2.5,
        range: 74,
        arc: 1.5,
        staminaCost: 5,
      },
    };
  }

  stats.totalAttack = stats.weapon.computedDamage + stats.damageBonus;
  stats.weaponRange = stats.weapon.stats?.range || 74;
  return stats;
}

/**
 * Calculates exact Before -> After stat deltas if `candidateInst` were equipped into `equipment`.
 */
export function computeEquipStatDelta(equipment, candidateInst) {
  if (!candidateInst) return [];
  const def = getItemDef(candidateInst.itemId);
  if (!def || !def.slot) return [];

  const before = computePlayerStats(equipment, []);
  const simulated = { ...equipment, [def.slot]: candidateInst };
  const after = computePlayerStats(simulated, []);

  const checks = [
    { key: 'totalAttack', label: 'ATK', fmt: (v) => `${v}` },
    { key: 'weaponRange', label: 'Range', fmt: (v) => `${v}px` },
    { key: 'maxHp', label: 'Max HP', fmt: (v) => `${v}` },
    { key: 'defense', label: 'DEF', fmt: (v) => `${v}` },
    { key: 'maxStamina', label: 'Stamina', fmt: (v) => `${v}` },
    { key: 'moveSpeed', label: 'Speed', fmt: (v) => `${v}` },
    { key: 'critChance', label: 'Crit', fmt: (v) => `${Math.round(v * 100)}%`, pct: true },
    { key: 'fatigueResist', label: 'Fatigue Res', fmt: (v) => `${Math.round(v * 100)}%`, pct: true },
    { key: 'pickupRadius', label: 'Pickup', fmt: (v) => `${v}px` },
    { key: 'hpRegen', label: 'HP Regen', fmt: (v) => `${v.toFixed(1)}/s` },
    { key: 'lifesteal', label: 'Lifesteal', fmt: (v) => `${Math.round(v * 100)}%`, pct: true },
    { key: 'banknoteBonus', label: 'Banknotes', fmt: (v) => `+${Math.round(v * 100)}%`, pct: true },
  ];

  const diffs = [];
  for (const c of checks) {
    const bv = before[c.key] || 0;
    const av = after[c.key] || 0;
    const delta = av - bv;
    if (Math.abs(delta) < 0.001) continue;
    const deltaStr = c.pct
      ? `${delta > 0 ? '+' : ''}${Math.round(delta * 100)}%`
      : Number.isInteger(delta)
      ? `${delta > 0 ? '+' : ''}${delta}`
      : `${delta > 0 ? '+' : ''}${delta.toFixed(1)}`;
    diffs.push({
      label: c.label,
      before: c.fmt(bv),
      after: c.fmt(av),
      delta,
      deltaStr,
    });
  }
  return diffs;
}
