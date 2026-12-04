export const SAVE_KEY = 'ashvault_save_v1';
export const SAVE_VERSION = 1;

export const RARITY_META = {
  common: {
    label: 'Common',
    color: '#a3a3a3',
    bg: 'rgba(163, 163, 163, 0.14)',
    beam: false,
  },
  uncommon: {
    label: 'Uncommon',
    color: '#4ade80',
    bg: 'rgba(74, 222, 128, 0.14)',
    beam: false,
  },
  very_rare: {
    label: 'Very Rare',
    color: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.18)',
    beam: true,
  },
  artifact: {
    label: 'Artifact',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.22)',
    beam: true,
  },
  dimensional: {
    label: 'Dimensional',
    color: '#a855f7',
    bg: 'rgba(168, 85, 247, 0.24)',
    beam: true,
  },
  secret_relic: {
    label: 'Secret Relic',
    color: '#f43f5e',
    bg: 'rgba(244, 63, 94, 0.26)',
    beam: true,
  },
  soulgem: {
    label: 'SoulGem',
    color: '#e879f9',
    bg: 'rgba(232, 121, 249, 0.28)',
    beam: true,
  },
};

export const EQUIPMENT_SLOTS = [
  { key: 'weapon', label: 'Weapon', group: 'combat', short: 'WPN' },
  { key: 'helmet', label: 'Helmet', group: 'armor', short: 'HLM' },
  { key: 'armor', label: 'Armor', group: 'armor', short: 'ARM' },
  { key: 'pants', label: 'Pants', group: 'armor', short: 'PNT' },
  { key: 'boots', label: 'Boots', group: 'armor', short: 'BTS' },
  { key: 'necklace', label: 'Necklace', group: 'accessory', short: 'NCK' },
  { key: 'mask', label: 'Mask', group: 'accessory', short: 'MSK' },
  { key: 'ring', label: 'Ring', group: 'accessory', short: 'RNG' },
  { key: 'charm', label: 'Charm', group: 'accessory', short: 'CHM' },
  { key: 'specialCharm', label: 'Special Charm', group: 'special', short: 'SPC' },
];

export const BASE_PLAYER_STATS = {
  maxHp: 110,
  maxStamina: 100,
  maxFatigue: 100,
  moveSpeed: 185,
  sprintMult: 1.48,
  defense: 2,
  damage: 4,
  critChance: 0.05,
  critMult: 1.65,
  pickupRadius: 54,
  hpRegen: 0.25,
  staminaRegen: 22,
  fatigueDrainPerSec: 0.42, // ~4 minutes from 100->0 without food/sprint
  dodgeCooldown: 1.15,
  dodgeDuration: 0.22,
  dodgeSpeed: 470,
  dodgeStaminaCost: 22,
};

export const DEFAULT_STASH_CAPACITY = 28;
export const DEFAULT_RUN_BAG_CAPACITY = 16;

export const LORE_LOGS = [
  'LOG 01 // Year 47 After Ashfall: Vault 04 surface seals failed during the second ash storm.',
  'LOG 02 // Twelve Sector Wardens remain locked in patrol loops around the Sovereign Core.',
  'LOG 03 // Scavenger Rule #1: Never carry into the dust what you cannot bear to lose.',
  'LOG 04 // Pre-fall Banknotes still buy favors from bunker smiths and wasteland peddlers.',
  'LOG 05 // Dimensional trinkets hum when held near extraction rifts. Do not pry them open.',
  'LOG 06 // Rumor speaks of 12 Vault Fragments and 1 Core Heart hidden across the ruins.',
  'LOG 07 // Even after the sky burned gray, stray hounds still waited by sealed blast doors.',
];
