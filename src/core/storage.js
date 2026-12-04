import { SAVE_KEY, DEFAULT_STASH_CAPACITY, DEFAULT_RUN_BAG_CAPACITY, EQUIPMENT_SLOTS } from './config.js';

export const ACCOUNT_KEY = 'ashvault_account_v2';
export const ACCOUNT_VERSION = 2;

export const CHARACTER_BACKGROUNDS = [
  {
    id: 'scavenger',
    label: 'Vault Scavenger',
    summary: 'Balanced starter kit: Long Scrap Pipe, Leather Rig, Dust Mask, Sidearm in Locker & extra Banknotes.',
    accent: '#f59e0b',
  },
  {
    id: 'scout',
    label: 'Ashland Scout',
    summary: 'Mobile ranged kit: 9mm Sidearm, Ash-Tread Boots, Cargo Pants & Stim-Coffee for fast looting.',
    accent: '#38bdf8',
  },
  {
    id: 'bruiser',
    label: 'Iron Bruiser',
    summary: 'Heavy melee kit: Rebar Saw-Cleaver, Reinforced Hard Hat, Leather Rig & Canned Stew.',
    accent: '#f43f5e',
  },
];

export const CHARACTER_ACCENTS = [
  { name: 'Amber Nomad', color: '#f59e0b' },
  { name: 'Cobalt Recon', color: '#38bdf8' },
  { name: 'Crimson Raider', color: '#f43f5e' },
  { name: 'Emerald Medic', color: '#4ade80' },
  { name: 'Violet Stalker', color: '#a855f7' },
];

let uidCounter = 1;

export function generateUid(prefix = 'itm') {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createItemInstance(itemId, qty = 1, extra = {}) {
  return {
    uid: generateUid(),
    itemId,
    qty,
    enhanceLevel: extra.enhanceLevel || 0,
    meta: extra.meta || null,
  };
}

export function createEmptyEquipment() {
  const eq = {};
  for (const slot of EQUIPMENT_SLOTS) {
    eq[slot.key] = null;
  }
  return eq;
}

export function createCharacterProfile({
  name = 'NOMAD-01',
  background = 'scavenger',
  accentColor = '#f59e0b',
} = {}) {
  const equipment = createEmptyEquipment();
  let runBag = [];
  let stash = [];
  let banknotes = 120;

  if (background === 'scout') {
    equipment.weapon = createItemInstance('wpn_rust_pistol', 1);
    equipment.boots = createItemInstance('eq_boots_tread', 1);
    equipment.pants = createItemInstance('eq_pants_cargo', 1);
    runBag = [
      createItemInstance('food_stale_ration', 2),
      createItemInstance('drink_stim_brew', 2),
      createItemInstance('drink_filtered_water', 1),
    ];
    stash = [
      createItemInstance('wpn_scrap_pipe', 1),
      createItemInstance('acc_mask_dust', 1),
      createItemInstance('mat_rust_scrap', 6),
      createItemInstance('mat_wire_coil', 4),
    ];
    banknotes = 95;
  } else if (background === 'bruiser') {
    equipment.weapon = createItemInstance('wpn_rebar_cleaver', 1);
    equipment.helmet = createItemInstance('eq_helmet_hard_hat', 1);
    equipment.armor = createItemInstance('eq_armor_leather_vest', 1);
    runBag = [
      createItemInstance('food_canned_stew', 2),
      createItemInstance('drink_filtered_water', 2),
    ];
    stash = [
      createItemInstance('wpn_scrap_pipe', 1),
      createItemInstance('food_stale_ration', 3),
      createItemInstance('mat_rust_scrap', 10),
    ];
    banknotes = 80;
  } else {
    equipment.weapon = createItemInstance('wpn_scrap_pipe', 1);
    equipment.armor = createItemInstance('eq_armor_leather_vest', 1);
    equipment.mask = createItemInstance('acc_mask_dust', 1);
    runBag = [
      createItemInstance('food_stale_ration', 3),
      createItemInstance('drink_filtered_water', 2),
    ];
    stash = [
      createItemInstance('wpn_rust_pistol', 1),
      createItemInstance('eq_helmet_hard_hat', 1),
      createItemInstance('eq_boots_tread', 1),
      createItemInstance('food_canned_stew', 2),
      createItemInstance('drink_stim_brew', 2),
      createItemInstance('mat_rust_scrap', 8),
      createItemInstance('mat_ash_cloth', 5),
    ];
    banknotes = 120;
  }

  return {
    id: generateUid('char'),
    name: String(name || 'NOMAD-01').trim().slice(0, 20) || 'NOMAD-01',
    background,
    accentColor,
    createdAt: Date.now(),
    currencies: {
      banknotes,
      soulGems: 0,
    },
    stashCapacity: DEFAULT_STASH_CAPACITY,
    runBagCapacity: DEFAULT_RUN_BAG_CAPACITY,
    equipment,
    runBag,
    stash,
    stats: {
      runsCompleted: 0,
      runsExtracted: 0,
      runsDied: 0,
      monstersSlain: 0,
      minibossesSlain: 0,
      mapBossesSlain: 0,
      totalBanknotesEarned: banknotes,
      mockShopSpentUsd: 0,
    },
    baseUpgrades: {
      stashLevel: 1,
      runBagLevel: 1,
      craftingBenchLevel: 0,
      enhancementAnvilLevel: 0,
      supplyShopLevel: 0,
    },
    unlockedSkills: [],
    unlockedCosmetics: [],
    pets: {
      activePet: null,
      soulPets: [],
      memorialHistory: [],
    },
    discoveredRelics: [],
    discoveredLore: [0, 1, 2],
    selectedZone: 'classic',
    selectedDifficulty: 'Normal',
    settings: {
      muted: false,
    },
  };
}

// Keep backward compatibility helper for tests
export function createDefaultSave() {
  return createCharacterProfile({ name: 'NOMAD-01', background: 'scavenger', accentColor: '#f59e0b' });
}

function hydrateCharacter(raw) {
  const base = createCharacterProfile({
    name: raw?.name || 'NOMAD-01',
    background: raw?.background || 'scavenger',
    accentColor: raw?.accentColor || '#f59e0b',
  });
  if (!raw || typeof raw !== 'object') return base;

  return {
    ...base,
    ...raw,
    id: raw.id || base.id,
    name: raw.name || base.name,
    currencies: { ...base.currencies, ...(raw.currencies || {}) },
    equipment: { ...createEmptyEquipment(), ...(raw.equipment || {}) },
    stats: { ...base.stats, ...(raw.stats || {}) },
    baseUpgrades: { ...base.baseUpgrades, ...(raw.baseUpgrades || {}) },
    pets: { ...base.pets, ...(raw.pets || {}) },
    settings: { ...base.settings, ...(raw.settings || {}) },
    runBag: Array.isArray(raw.runBag) ? raw.runBag : base.runBag,
    stash: Array.isArray(raw.stash) ? raw.stash : base.stash,
    unlockedSkills: Array.isArray(raw.unlockedSkills) ? raw.unlockedSkills : [],
    unlockedCosmetics: Array.isArray(raw.unlockedCosmetics) ? raw.unlockedCosmetics : [],
    discoveredRelics: Array.isArray(raw.discoveredRelics) ? raw.discoveredRelics : [],
    discoveredLore: Array.isArray(raw.discoveredLore) ? raw.discoveredLore : base.discoveredLore,
  };
}

export function createDefaultAccount() {
  const starter = createCharacterProfile({ name: 'NOMAD-01', background: 'scavenger', accentColor: '#f59e0b' });
  return {
    version: ACCOUNT_VERSION,
    activeCharacterId: starter.id,
    settings: { muted: false },
    characters: [starter],
  };
}

function hydrateAccount(raw) {
  if (!raw || typeof raw !== 'object') return createDefaultAccount();

  // If importing an old v1 single-character save, wrap it cleanly into v2 account
  if (!Array.isArray(raw.characters)) {
    const migrated = hydrateCharacter(raw);
    return {
      version: ACCOUNT_VERSION,
      activeCharacterId: migrated.id,
      settings: { muted: Boolean(raw.settings?.muted) },
      characters: [migrated],
    };
  }

  const chars = raw.characters.map((c) => hydrateCharacter(c));
  if (chars.length === 0) return createDefaultAccount();

  const activeExists = chars.some((c) => c.id === raw.activeCharacterId);
  return {
    version: ACCOUNT_VERSION,
    activeCharacterId: activeExists ? raw.activeCharacterId : chars[0].id,
    settings: { muted: Boolean(raw.settings?.muted) },
    characters: chars,
  };
}

export function loadAccount() {
  try {
    const v2 = localStorage.getItem(ACCOUNT_KEY);
    if (v2) return hydrateAccount(JSON.parse(v2));

    // Auto-migrate v1 save if present
    const v1 = localStorage.getItem(SAVE_KEY);
    if (v1) {
      const migrated = hydrateAccount(JSON.parse(v1));
      writeAccount(migrated);
      return migrated;
    }

    const fresh = createDefaultAccount();
    writeAccount(fresh);
    return fresh;
  } catch (err) {
    console.warn('Failed to load ASHVAULT account, creating default:', err);
    return createDefaultAccount();
  }
}

export function writeAccount(account) {
  try {
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
    return true;
  } catch (err) {
    console.error('Failed to write ASHVAULT account:', err);
    return false;
  }
}

export function exportAccountJson(account) {
  return JSON.stringify(account, null, 2);
}

export function importAccountJson(jsonStr) {
  const parsed = JSON.parse(jsonStr);
  const hydrated = hydrateAccount(parsed);
  writeAccount(hydrated);
  return hydrated;
}

export function resetAccount() {
  const fresh = createDefaultAccount();
  writeAccount(fresh);
  return fresh;
}

// Legacy aliases
export const loadSave = loadAccount;
export const writeSave = writeAccount;
export const exportSaveJson = exportAccountJson;
export const importSaveJson = importAccountJson;
export const resetSave = resetAccount;
