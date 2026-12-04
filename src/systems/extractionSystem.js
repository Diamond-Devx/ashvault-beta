import { gameState, addItemToContainer, ensureAntiSoftlockGear, getItemDef, persistSave } from '../core/gameState.js';
import { createEmptyEquipment } from '../core/storage.js';
import { EQUIPMENT_SLOTS } from '../core/config.js';
import { phaseHooks } from './phaseHooks.js';

/**
 * Safely extracts the player back to Base with all carried loot, equipped gear, and run currencies.
 */
export function extractRun(run) {
  const save = gameState.save;

  // Bank collected currencies
  save.currencies.banknotes += run.banknotesEarned;
  save.currencies.soulGems += run.soulGemsEarned;

  // Register any Secret Ending Relics & Safe House Cosmetics collected
  for (const item of run.runBag) {
    const def = getItemDef(item.itemId);
    if (def && def.tier === 'secret_relic' && !save.discoveredRelics.includes(def.id)) {
      save.discoveredRelics.push(def.id);
    }
    if (def && def.category === 'cosmetic') {
      if (!Array.isArray(save.unlockedCosmetics)) save.unlockedCosmetics = [];
      if (!save.unlockedCosmetics.includes(def.id)) save.unlockedCosmetics.push(def.id);
    }
  }

  // Move extracted runBag items into Home Stash; overflow remains safely in runBag
  const overflowBag = [];
  let movedToStashCount = 0;
  for (const item of run.runBag) {
    const added = addItemToContainer(save.stash, save.stashCapacity, item.itemId, item.qty, {
      meta: item.meta,
      enhanceLevel: item.enhanceLevel || 0,
    });
    if (added) {
      movedToStashCount += item.qty;
    } else {
      overflowBag.push(item);
    }
  }

  // Keep player's current equipment and any stash-overflow items safely
  save.equipment = run.player.equipment;
  save.runBag = overflowBag;

  // Update career stats
  save.stats.runsCompleted += 1;
  save.stats.runsExtracted += 1;
  save.stats.monstersSlain += run.monstersSlain;
  save.stats.minibossesSlain += run.minibossesDefeated;
  save.stats.mapBossesSlain += run.mapBossesDefeated;
  save.stats.totalBanknotesEarned += run.banknotesEarned;

  persistSave();
  phaseHooks.emit('onRunExtracted', { run, save });

  return {
    outcome: 'extracted',
    zoneName: run.zoneDef.name,
    difficulty: run.difficultyKey,
    durationSec: Math.round(run.elapsed),
    monstersSlain: run.monstersSlain,
    minibossesDefeated: run.minibossesDefeated,
    mapBossesDefeated: run.mapBossesDefeated,
    banknotesEarned: run.banknotesEarned,
    soulGemsEarned: run.soulGemsEarned,
    lootCollected: run.lootLog.slice(),
    movedToStashCount,
    overflowCount: overflowBag.length,
  };
}

/**
 * Player died (or forfeited under strict rules):
 * Permanently wipes ALL equipped items, ALL run bag items, and ALL unextracted run currencies.
 * Only items safely inside Home Stash survive.
 */
export function failRunByDeath(run, reason = 'Killed in action') {
  const save = gameState.save;
  const lostItems = [];

  for (const slot of EQUIPMENT_SLOTS) {
    const inst = run.player.equipment[slot.key];
    if (inst) {
      const def = getItemDef(inst.itemId);
      lostItems.push({
        name: def ? def.name : inst.itemId,
        tier: def ? def.tier : 'common',
        qty: inst.qty || 1,
        source: slot.label,
      });
    }
  }

  for (const inst of run.runBag) {
    const def = getItemDef(inst.itemId);
    lostItems.push({
      name: def ? def.name : inst.itemId,
      tier: def ? def.tier : 'common',
      qty: inst.qty || 1,
      source: 'Run Bag',
    });
  }

  // Wipe equipped & carried inventory
  save.equipment = createEmptyEquipment();
  save.runBag = [];

  // Update career stats
  save.stats.runsCompleted += 1;
  save.stats.runsDied += 1;
  save.stats.monstersSlain += run.monstersSlain;
  save.stats.minibossesSlain += run.minibossesDefeated;
  save.stats.mapBossesSlain += run.mapBossesDefeated;

  // Ensure player isn't soft-locked if stash has no weapon/food
  const emergencyKitGranted = ensureAntiSoftlockGear(save);

  persistSave();
  phaseHooks.emit('onRunFailed', { run, save, lostItems, reason });

  return {
    outcome: 'dead',
    reason,
    zoneName: run.zoneDef.name,
    difficulty: run.difficultyKey,
    durationSec: Math.round(run.elapsed),
    monstersSlain: run.monstersSlain,
    minibossesDefeated: run.minibossesDefeated,
    mapBossesDefeated: run.mapBossesDefeated,
    banknotesLost: run.banknotesEarned,
    soulGemsLost: run.soulGemsEarned,
    lostItems,
    emergencyKitGranted,
  };
}
