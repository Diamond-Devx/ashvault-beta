import {
  EQUIPMENT_SLOTS,
  LORE_LOGS,
  RARITY_META,
} from '../core/config.js';
import {
  gameState,
  addItemToContainer,
  computePlayerStats,
  computeEquipStatDelta,
  getItemDef,
  persistSave,
  selectCharacter,
  createNewCharacter,
  deleteCharacterById,
  setAccount,
} from '../core/gameState.js';
import {
  CHARACTER_BACKGROUNDS,
  CHARACTER_ACCENTS,
  exportAccountJson,
  importAccountJson,
  resetAccount,
} from '../core/storage.js';
import { audio } from '../core/audio.js';
import { cloudClient } from '../core/cloudClient.js';
import { phaseHooks } from '../systems/phaseHooks.js';
import {
  getItemSellPrice,
  canSalvageItem,
  getSalvageYield,
  formatSalvageYieldShort,
  salvageItemFromContainer,
  countMaterialInSave,
  CRAFT_RECIPES,
  canCraftRecipe,
  executeCraftRecipe,
  getMaxEnhanceLevel,
  getEnhanceCost,
  executeEnhanceItem,
  BASE_UPGRADE_DEFS,
  getNextBaseUpgradeTier,
  executeBaseUpgrade,
  SUPPLY_SHOP_CATALOG,
  getSupplyPrice,
  buySupplyEntry,
  MERCHANT_SKILLS,
} from '../systems/phase2System.js';
import { getItemIconDataUrl, getSlotSilhouetteSvg } from '../core/itemIcons.js';
import { getPlayerSprite } from '../core/pixelArt.js';

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function formatItemStatsPills(def) {
  const parts = [];
  if (def.stats) {
    const s = def.stats;
    if (s.damage) parts.push(`ATK +${s.damage}`);
    if (s.range) parts.push(`RANGE ${s.range}px`);
    if (s.pellets) parts.push(`${s.pellets} PELLETS`);
    if (s.attackSpeed) parts.push(`SPD ${s.attackSpeed}/s`);
    if (s.magSize) parts.push(`MAG ${s.magSize}`);
    if (s.reloadTime) parts.push(`RELOAD ${s.reloadTime}s`);
    if (s.pierce) parts.push(`PIERCE +${s.pierce}`);
    if (s.silent) parts.push(`SILENT`);
    if (s.noReload) parts.push(`NO RELOAD`);
    if (def.weaponClass === 'spear') parts.push(`NARROW THRUST`);
    if (def.weaponClass === 'mg') parts.push(`HEAVY AUTO`);
    if (s.defense) parts.push(`DEF +${s.defense}`);
    if (s.maxHp) parts.push(`HP +${s.maxHp}`);
    if (s.maxStamina) parts.push(`STA +${s.maxStamina}`);
    if (s.moveSpeed) parts.push(`MOVE ${s.moveSpeed > 0 ? '+' : ''}${s.moveSpeed}`);
    if (s.critChance) parts.push(`CRIT +${Math.round(s.critChance * 100)}%`);
    if (s.fatigueResist) parts.push(`FAT RES +${Math.round(s.fatigueResist * 100)}%`);
    if (s.pickupRadius) parts.push(`MAGNET +${s.pickupRadius}px`);
    if (s.hpRegen) parts.push(`REGEN +${s.hpRegen}/s`);
    if (s.lifesteal) parts.push(`LEECH ${Math.round(s.lifesteal * 100)}%`);
    if (s.banknoteBonus) parts.push(`฿ +${Math.round(s.banknoteBonus * 100)}%`);
    if (s.dodgeCooldownBonus) parts.push(`DODGE CD -${Math.round(s.dodgeCooldownBonus * 100)}%`);
  }
  if (def.effects) {
    const e = def.effects;
    if (e.healHp) parts.push(`HEAL +${e.healHp} HP`);
    if (e.restoreFatigue) parts.push(`FATIGUE +${e.restoreFatigue}`);
    if (e.restoreStamina) parts.push(`STAMINA +${e.restoreStamina}`);
    if (e.fatigueDrainMult) parts.push(`-${Math.round((1 - e.fatigueDrainMult) * 100)}% FAT DRAIN (${e.buffDuration}s)`);
    if (e.speedBonus) parts.push(`SPEED +${Math.round(e.speedBonus * 100)}% (${e.buffDuration}s)`);
    if (e.damageBonus) parts.push(`ATK +${e.damageBonus} (${e.buffDuration}s)`);
  }
  return parts;
}

export function buildTooltipHtml(inst, def, equipment, isEquipped = false) {
  const meta = RARITY_META[def.tier] || RARITY_META.common;
  const pills = formatItemStatsPills(def);
  const diffs = !isEquipped && def.slot ? computeEquipStatDelta(equipment, inst) : [];

  let diffHtml = '';
  if (isEquipped) {
    diffHtml = `<div class="tt-equipped-tag">✓ CURRENTLY EQUIPPED</div>`;
  } else if (def.slot) {
    if (diffs.length === 0) {
      diffHtml = `<div class="tt-diff-block"><div class="tt-diff-head">IF EQUIPPED:</div><div class="muted">Same stats as equipped item</div></div>`;
    } else {
      diffHtml = `
        <div class="tt-diff-block">
          <div class="tt-diff-head">IF EQUIPPED (STAT CHANGE):</div>
          ${diffs
            .map(
              (d) => `<div class="tt-diff-row ${d.delta > 0 ? 'up' : 'down'}">
                <span>${d.label}: ${d.before} → ${d.after}</span>
                <strong>${d.deltaStr} ${d.delta > 0 ? '▲' : '▼'}</strong>
              </div>`
            )
            .join('')}
        </div>
      `;
    }
  }

  return `
    <div class="tt-header">
      <strong style="color:${meta.color};">${escapeHtml(def.name)}${inst.qty > 1 ? ` ×${inst.qty}` : ''}</strong>
      <span class="badge" style="color:${meta.color}; border-color:${meta.color};">${meta.label.toUpperCase()}</span>
    </div>
    <div class="tt-sub">${escapeHtml(def.slot ? `SLOT: ${def.slot.toUpperCase()}` : def.category.toUpperCase())}</div>
    <div class="dock-pills" style="margin:6px 0;">
      ${pills.map((p) => `<span class="stat-pill">${escapeHtml(p)}</span>`).join('')}
    </div>
    <div class="tt-desc">${escapeHtml(def.description)}</div>
    <div style="margin-top:6px; font-size:10px; color:var(--muted); display:flex; justify-content:space-between;">
      <span>Market Value: <strong style="color:#e7e2da;">฿ ${(def.value || 500).toLocaleString()}</strong></span>
      <span>Sell (1/10): <strong style="color:var(--green);">฿ ${getItemSellPrice(inst, def).toLocaleString()}</strong></span>
    </div>
    ${diffHtml}
  `;
}

export class BaseUI {
  constructor(rootEl, callbacks) {
    this.rootEl = rootEl;
    this.callbacks = callbacks;
    // Separate screens: 'menu' | 'characters' | 'lobby' | 'stash' | 'modules'
    this.screen = 'menu';
    this.extractedMode = false;
    this.moduleTab = 'phase2';
    this.p2SubTab = 'craft'; // 'craft' | 'enhance' | 'upgrades' | 'shop'
    this.p2Feedback = '';
    this.shopQtyMap = new Map();
    this.selected = null; // { source: 'stash' | 'runBag' | 'equip', uid?, slotKey? }
    this.multiSellMode = false;
    this.multiSellSet = new Set(); // keys: `${source}:${uid}`
    this.stashNotice = '';
    this._dragPayload = null;
    this.lastEquipDiffs = []; // Flashes stat changes right after equipping!
    this.loreIndex = Math.floor(Math.random() * LORE_LOGS.length);

    // Character creator draft
    this.showCreateForm = false;
    this.draftName = '';
    this.draftBg = 'scavenger';
    this.draftAccent = '#f59e0b';

    // Shared floating RPG tooltip element
    this.tooltipEl = document.getElementById('item-tooltip');
    if (!this.tooltipEl) {
      this.tooltipEl = document.createElement('div');
      this.tooltipEl.id = 'item-tooltip';
      this.tooltipEl.className = 'item-tooltip hidden';
      document.body.appendChild(this.tooltipEl);
    }
  }

  show(targetScreen = null, opts = {}) {
    if (targetScreen) this.screen = targetScreen;
    this.extractedMode = Boolean(opts.extractedMode);
    this.rootEl.classList.remove('hidden');
    this.hideTooltip();
    this.render();
  }

  hide() {
    this.rootEl.classList.add('hidden');
    this.hideTooltip();
  }

  hideTooltip() {
    if (this.tooltipEl) this.tooltipEl.classList.add('hidden');
  }

  _positionTooltip(e) {
    const pad = 16;
    const rect = this.tooltipEl.getBoundingClientRect();
    let x = e.clientX + pad;
    let y = e.clientY + pad;
    if (x + rect.width > window.innerWidth - 10) x = e.clientX - rect.width - pad;
    if (y + rect.height > window.innerHeight - 10) y = window.innerHeight - rect.height - 10;
    this.tooltipEl.style.left = `${Math.max(8, x)}px`;
    this.tooltipEl.style.top = `${Math.max(8, y)}px`;
  }

  _getSelectedInfo() {
    if (!this.selected) return null;
    const save = gameState.save;
    if (this.selected.source === 'equip') {
      const inst = save.equipment[this.selected.slotKey];
      if (!inst) {
        this.selected = null;
        return null;
      }
      return { source: 'equip', slotKey: this.selected.slotKey, inst, def: getItemDef(inst.itemId) };
    }
    const list = this.selected.source === 'stash' ? save.stash : save.runBag;
    const inst = list.find((i) => i.uid === this.selected.uid);
    if (!inst) {
      this.selected = null;
      return null;
    }
    return { source: this.selected.source, inst, def: getItemDef(inst.itemId) };
  }

  _equipItem(source, uid) {
    const save = gameState.save;
    const list = source === 'stash' ? save.stash : save.runBag;
    const idx = list.findIndex((i) => i.uid === uid);
    if (idx === -1) return;

    const inst = list[idx];
    const def = getItemDef(inst.itemId);
    if (!def || !def.slot) return;

    // Record exact Before->After stat change to highlight for player!
    this.lastEquipDiffs = computeEquipStatDelta(save.equipment, inst);

    const prev = save.equipment[def.slot];
    save.equipment[def.slot] = inst;
    list.splice(idx, 1);

    if (prev) {
      if (save.stash.length < save.stashCapacity) save.stash.push(prev);
      else save.runBag.push(prev);
    }

    this.selected = { source: 'equip', slotKey: def.slot };
    persistSave();
    this.hideTooltip();
    this.render();
  }

  _unequipSlot(slotKey, target = 'stash') {
    const save = gameState.save;
    const inst = save.equipment[slotKey];
    if (!inst) return;
    const destList = target === 'runBag' ? save.runBag : save.stash;
    const destCap = target === 'runBag' ? save.runBagCapacity : save.stashCapacity;
    if (destList.length >= destCap) {
      this.callbacks.showToast(
        target === 'runBag'
          ? 'Tactical Backpack is full! Free a slot before unequipping.'
          : 'Vault Locker is full! Free a slot before unequipping.'
      );
      return;
    }
    const before = computePlayerStats(save.equipment, []);
    destList.push(inst);
    save.equipment[slotKey] = null;
    const after = computePlayerStats(save.equipment, []);
    this.lastEquipDiffs = [];
    if (after.totalAttack !== before.totalAttack) this.lastEquipDiffs.push({ label: 'ATK', delta: after.totalAttack - before.totalAttack, deltaStr: `${after.totalAttack - before.totalAttack}` });
    if (after.defense !== before.defense) this.lastEquipDiffs.push({ label: 'DEF', delta: after.defense - before.defense, deltaStr: `${after.defense - before.defense}` });
    if (after.maxHp !== before.maxHp) this.lastEquipDiffs.push({ label: 'Max HP', delta: after.maxHp - before.maxHp, deltaStr: `${after.maxHp - before.maxHp}` });

    this.selected = null;
    persistSave();
    this.hideTooltip();
    this.render();
  }

  _reorderOrMergeInContainer(source, fromUid, targetIndex) {
    const save = gameState.save;
    const list = source === 'stash' ? save.stash : save.runBag;
    const fromIdx = list.findIndex((i) => i.uid === fromUid);
    if (fromIdx === -1) return;
    const clampedTarget = Math.max(0, Math.min(list.length - 1, targetIndex));
    if (fromIdx === clampedTarget) return;

    const moving = list[fromIdx];
    const targetInst = list[clampedTarget];
    const def = getItemDef(moving.itemId);
    if (def?.stackable && targetInst && targetInst.itemId === moving.itemId) {
      const maxStack = def.maxStack || 20;
      const space = maxStack - (targetInst.qty || 1);
      if (space > 0) {
        const add = Math.min(space, moving.qty || 1);
        targetInst.qty = (targetInst.qty || 1) + add;
        moving.qty = (moving.qty || 1) - add;
        if (moving.qty <= 0) list.splice(fromIdx, 1);
        persistSave();
        this.render();
        return;
      }
    }

    // Swap positions
    const [removed] = list.splice(fromIdx, 1);
    list.splice(clampedTarget, 0, removed);
    persistSave();
    this.render();
  }

  _moveItem(fromSource, uid) {
    const save = gameState.save;
    const fromList = fromSource === 'stash' ? save.stash : save.runBag;
    const toList = fromSource === 'stash' ? save.runBag : save.stash;
    const toCap = fromSource === 'stash' ? save.runBagCapacity : save.stashCapacity;

    const idx = fromList.findIndex((i) => i.uid === uid);
    if (idx === -1) return;
    const inst = fromList[idx];

    const ok = addItemToContainer(toList, toCap, inst.itemId, inst.qty, {
      meta: inst.meta,
      enhanceLevel: inst.enhanceLevel || 0,
    });
    if (!ok) {
      this.callbacks.showToast(fromSource === 'stash' ? 'Tactical Backpack is full!' : 'Vault Locker is full!');
      return;
    }
    fromList.splice(idx, 1);
    this.selected = null;
    persistSave();
    this.hideTooltip();
    this.render();
  }

  _sellItem(source, uid) {
    const save = gameState.save;
    const list = source === 'stash' ? save.stash : save.runBag;
    const idx = list.findIndex((i) => i.uid === uid);
    if (idx === -1) return;
    const inst = list[idx];
    const def = getItemDef(inst.itemId);
    if (!def) return;
    const value = getItemSellPrice(inst, def);
    save.currencies.banknotes += value;
    list.splice(idx, 1);
    this.selected = null;
    this.stashNotice = `ขาย ${def.name} ได้ +${value.toLocaleString()} ฿ (1/10 ราคาตลาด)`;
    audio.pickup(false);
    persistSave();
    this.hideTooltip();
    this.render();
  }

  _salvageItem(source, uid) {
    const save = gameState.save;
    const list = source === 'stash' ? save.stash : save.runBag;
    const cap = source === 'stash' ? save.stashCapacity : save.runBagCapacity;
    const fallbackList = source === 'stash' ? save.runBag : save.stash;
    const fallbackCap = source === 'stash' ? save.runBagCapacity : save.stashCapacity;

    const res = salvageItemFromContainer(list, cap, uid, {
      unlockedSkills: save.unlockedSkills || [],
      fallbackContainer: fallbackList,
      fallbackCapacity: fallbackCap,
    });
    if (!res.ok) {
      this.callbacks.showToast(res.reason);
      return;
    }

    audio.clang();
    this.selected = null;
    const gainedStr = formatSalvageYieldShort(res.gained);
    this.stashNotice = `🔧 ย่อย ${res.itemName} → ได้รับ ${gainedStr}${res.overflowCount > 0 ? ` (ล้นช่อง ${res.overflowCount})` : ''}`;
    persistSave();
    this.hideTooltip();
    this.render();
  }

  _getMultiSalvageSummary() {
    const save = gameState.save;
    let count = 0;
    const totals = new Map();
    for (const key of this.multiSellSet) {
      const [src, uid] = key.split(':');
      const list = src === 'stash' ? save.stash : save.runBag;
      const inst = list.find((i) => i.uid === uid);
      if (!inst) continue;
      const def = getItemDef(inst.itemId);
      if (!canSalvageItem(def)) continue;
      count += 1;
      for (const y of getSalvageYield(inst, def, save.unlockedSkills || [])) {
        totals.set(y.itemId, (totals.get(y.itemId) || 0) + y.qty);
      }
    }
    const yields = [...totals.entries()].map(([itemId, qty]) => ({ itemId, qty }));
    return { count, yields, summaryText: formatSalvageYieldShort(yields) };
  }

  _executeMultiSalvage() {
    const save = gameState.save;
    let salvagedCount = 0;
    const gainedMap = new Map();

    for (const key of [...this.multiSellSet]) {
      const [src, uid] = key.split(':');
      const list = src === 'stash' ? save.stash : save.runBag;
      const cap = src === 'stash' ? save.stashCapacity : save.runBagCapacity;
      const fallbackList = src === 'stash' ? save.runBag : save.stash;
      const fallbackCap = src === 'stash' ? save.runBagCapacity : save.stashCapacity;
      const res = salvageItemFromContainer(list, cap, uid, {
        unlockedSkills: save.unlockedSkills || [],
        fallbackContainer: fallbackList,
        fallbackCapacity: fallbackCap,
      });
      if (res.ok) {
        salvagedCount += 1;
        for (const g of res.gained) {
          gainedMap.set(g.itemId, (gainedMap.get(g.itemId) || 0) + g.qty);
        }
      }
    }

    if (salvagedCount > 0) {
      audio.clang();
      const gainedList = [...gainedMap.entries()].map(([itemId, qty]) => ({ itemId, qty }));
      this.stashNotice = `🔧 ย่อย ${salvagedCount} ชิ้น → ได้รับ ${formatSalvageYieldShort(gainedList)}`;
      persistSave();
    }
    this.multiSellSet.clear();
    this.selected = null;
    this.hideTooltip();
    this.render();
  }

  _getItemSellPrice(inst) {
    return getItemSellPrice(inst);
  }

  _getMultiSellSummary() {
    const save = gameState.save;
    let count = 0;
    let totalBanknotes = 0;
    for (const key of this.multiSellSet) {
      const [src, uid] = key.split(':');
      const list = src === 'stash' ? save.stash : save.runBag;
      const inst = list.find((i) => i.uid === uid);
      if (inst) {
        count += 1;
        totalBanknotes += this._getItemSellPrice(inst);
      }
    }
    return { count, totalBanknotes };
  }

  _executeMultiSell() {
    const save = gameState.save;
    let total = 0;
    let soldCount = 0;
    for (const key of this.multiSellSet) {
      const [src, uid] = key.split(':');
      const list = src === 'stash' ? save.stash : save.runBag;
      const idx = list.findIndex((i) => i.uid === uid);
      if (idx === -1) continue;
      total += this._getItemSellPrice(list[idx]);
      list.splice(idx, 1);
      soldCount += 1;
    }
    if (soldCount > 0) {
      save.currencies.banknotes += total;
      audio.pickup(true);
      persistSave();
    }
    this.multiSellSet.clear();
    this.selected = null;
    this.hideTooltip();
    this.render();
  }

  _selectLockerBatch(filterFn, source = 'stash') {
    const save = gameState.save;
    const sources = source === 'both' ? ['stash', 'runBag'] : [source];
    for (const src of sources) {
      const list = src === 'stash' ? save.stash : save.runBag;
      for (const inst of list) {
        const def = getItemDef(inst.itemId);
        if (def && filterFn(def, inst)) {
          this.multiSellSet.add(`${src}:${inst.uid}`);
        }
      }
    }
    this.render();
  }

  _getAvatarForCharacter(charSave) {
    const armorDef = charSave.equipment.armor ? getItemDef(charSave.equipment.armor.itemId) : null;
    const helmDef = charSave.equipment.helmet ? getItemDef(charSave.equipment.helmet.itemId) : null;
    const armorColor = armorDef ? RARITY_META[armorDef.tier]?.color : (charSave.accentColor || '#57534e');
    const helmColor = helmDef ? RARITY_META[helmDef.tier]?.color : '#78716c';
    return getPlayerSprite(helmColor, armorColor, 0, false).toDataURL();
  }

  render() {
    this.hideTooltip();
    if (this.screen === 'menu') this._renderMainMenu();
    else if (this.screen === 'characters') this._renderCharacterSelect();
    else if (this.screen === 'lobby') this._renderCharacterLobby();
    else if (this.screen === 'stash') this._renderStashScreen();
    else this._renderModulesScreen();

    this._bindCommonEvents();
  }

  _renderTopBar(backTarget = 'menu', backLabel = '◀ MENU') {
    const save = gameState.save;
    const muted = Boolean(gameState.account?.settings?.muted);
    return `
      <div class="base-topbar">
        <div class="brand">
          <button class="btn small" data-nav="${backTarget}">${backLabel}</button>
          <h1>ASHVAULT</h1>
          ${save ? `<span class="char-pill" style="border-color:${save.accentColor}; color:${save.accentColor};">${escapeHtml(save.name)}</span>` : ''}
        </div>
        <div class="topbar-right">
          ${
            save
              ? `<span class="currency-badge banknotes">฿ <strong>${save.currencies.banknotes.toLocaleString()}</strong></span>
                 <span class="currency-badge soulgems">◆ <strong>${save.currencies.soulGems}</strong></span>
                 <button class="btn small" id="btn-view-skills" style="border-color:var(--cyan); color:#ccfbf1;">⚡ สกิล (${(save.unlockedSkills || []).length}/${MERCHANT_SKILLS.length})</button>
                 <button class="btn small" id="btn-open-leaderboard" style="border-color:var(--amber); color:#fde68a;">🏆 Leaderboard</button>
                 ${cloudClient.isOwner() ? `<button class="btn small" id="btn-open-owner" style="border-color:var(--cyan); color:#a5f3fc;">📊 Owner</button>` : ''}
                 <button class="btn violet small" id="btn-mock-shop">SoulGem Shop ($2)</button>`
              : ''
          }
          <button class="btn small" id="btn-mute">${muted ? 'Audio: OFF' : 'Audio: ON'}</button>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // 1. MAIN MENU (Title Screen -> Leads into Character Select!)
  // =========================================================================
  _renderMainMenu() {
    const acc = gameState.account;
    const muted = Boolean(acc?.settings?.muted);

    this.rootEl.innerHTML = `
      <div class="menu-screen">
        <div class="menu-backdrop-art">
          <div class="vault-door-ring"></div>
          <div class="wasteland-horizon"></div>
        </div>

        <div class="menu-topbar">
          <div class="menu-status-pills">
            <span class="badge live">CLOSED BETA // TEST VERSION</span>
            ${
              cloudClient.session
                ? `<span class="badge ${cloudClient.isOwner() ? 'live' : ''}">${cloudClient.isOwner() ? 'OWNER' : 'TESTER'}: ${escapeHtml(cloudClient.session.player_name)}</span>`
                : ''
            }
            <span class="badge">SAVED SURVIVORS: ${acc.characters.length}</span>
          </div>
          <div class="menu-utility-btns">
            <button class="btn small" id="btn-mute">${muted ? 'Audio: OFF' : 'Audio: ON'}</button>
            <button class="btn small" id="btn-export">Export All Saves</button>
            <button class="btn small" id="btn-import">Import Save</button>
            <button class="btn small" id="btn-logout-key">สลับ Key</button>
            <button class="btn danger small" id="btn-reset">Reset All</button>
          </div>
        </div>

        <div class="menu-center-single">
          <div class="menu-kicker">POST-ASHFALL EXTRACTION SURVIVAL // PHASE 2 EXPANSION</div>
          <h1 class="menu-title">ASHVAULT</h1>
          <p class="menu-tagline">
            Deploy across 4 wasteland zones — Classic, Challenger's Citadel, Endless Expanse & Scorched Foundry. Salvage loot into Scrap & Junk, craft gear, enhance up to +10, upgrade your Safe House, and trade with Wasteland Merchants.
          </p>

          <div class="menu-nav-stack" style="margin:0 auto;">
            <button class="menu-action-btn primary" data-nav="characters">
              <span class="menu-btn-title">▶ PLAY — SELECT / CREATE CHARACTER</span>
              <span class="menu-btn-sub">Choose which survivor save slot to load or create a new character</span>
            </button>

            <button class="menu-action-btn" data-nav="lobby">
              <span class="menu-btn-title">CONTINUE AS ${escapeHtml(gameState.save.name)}</span>
              <span class="menu-btn-sub">Jump directly to 4-Zone Lobby & Backpack Prep (฿ ${gameState.save.currencies.banknotes.toLocaleString()})</span>
            </button>

            <button class="menu-action-btn" data-nav="modules">
              <span class="menu-btn-title">⚒ PHASE 2 WORKBENCH, UPGRADES & RELIC CODEX</span>
              <span class="menu-btn-sub">Craft Gear, Enhance (+1..+10), Expand Vault, Buy Supplies & View Relics</span>
            </button>

            <button class="menu-action-btn leaderboard-btn" id="btn-open-leaderboard-menu">
              <span class="menu-btn-title">🏆 LEADERBOARD — กระดานผู้นำนักล่ามอนสเตอร์</span>
              <span class="menu-btn-sub">ดูอันดับการสังหาร มอนสเตอร์ธรรมดา / Miniboss / BossMap แบบเรียลไทม์</span>
            </button>

            ${
              cloudClient.isOwner()
                ? `<button class="menu-action-btn owner-btn" id="btn-open-owner-menu">
                     <span class="menu-btn-title">📊 OWNER ANALYTICS & ACCESS KEYS</span>
                     <span class="menu-btn-sub">ดูเวลาเล่น การเติบโตของ Tester ทุกคน และจัดการ Keys ในฐานข้อมูล</span>
                   </button>`
                : ''
            }
          </div>
        </div>

        <div class="menu-lore-footer">
          <span>${escapeHtml(LORE_LOGS[this.loreIndex])}</span>
          <span class="lore-next" id="btn-next-lore">[NEXT TRANSMISSION]</span>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // 2. CHARACTER SELECT & CHARACTER CREATOR SCREEN (Separate Saves per Character!)
  // =========================================================================
  _renderCharacterSelect() {
    const acc = gameState.account;

    const charCards = acc.characters
      .map((c) => {
        const stats = computePlayerStats(c.equipment, []);
        const isCurrent = c.id === acc.activeCharacterId;
        return `
          <div class="char-save-card ${isCurrent ? 'active-char' : ''}" style="--char-accent:${c.accentColor};">
            <div class="char-card-top">
              <div class="char-avatar-box">
                <img src="${this._getAvatarForCharacter(c)}" class="pixel-avatar-md" alt="${escapeHtml(c.name)}" />
              </div>
              <div class="char-card-meta">
                <div class="char-card-name" style="color:${c.accentColor};">${escapeHtml(c.name)}</div>
                <div class="muted" style="font-size:11px;">${escapeHtml(c.background.toUpperCase())} · ${escapeHtml(stats.weapon.name)}</div>
                <div style="margin-top:6px; display:flex; gap:8px; font-size:11px;">
                  <span style="color:var(--green);">฿ ${c.currencies.banknotes.toLocaleString()}</span>
                  <span style="color:var(--soulgem);">◆ ${c.currencies.soulGems}</span>
                </div>
                <div class="muted" style="font-size:10px; margin-top:4px;">
                  Locker: ${c.stash.length}/${c.stashCapacity} · Pack: ${c.runBag.length}/${c.runBagCapacity} · Runs: ${c.stats.runsCompleted}
                </div>
              </div>
            </div>
            <div class="char-card-actions">
              <button class="btn primary" data-pick-char="${c.id}" style="flex:1;">SELECT & ENTER LOBBY ▶</button>
              ${acc.characters.length > 1 ? `<button class="btn danger small" data-del-char="${c.id}">Delete</button>` : ''}
            </div>
          </div>
        `;
      })
      .join('');

    const createPanel = this.showCreateForm
      ? `
        <div class="char-create-form">
          <h3 style="margin:0 0 10px 0; color:var(--amber);">CREATE NEW SURVIVOR</h3>
          <label class="form-label">Survivor Callsign / Name</label>
          <input id="input-char-name" class="text-input" maxlength="20" placeholder="e.g. VEX-09, KAEL, ASH-WOLF" value="${escapeHtml(this.draftName)}" />

          <label class="form-label" style="margin-top:10px;">Callsign Color</label>
          <div class="accent-row">
            ${CHARACTER_ACCENTS.map(
              (a) => `<button class="accent-chip ${this.draftAccent === a.color ? 'selected' : ''}" data-draft-accent="${a.color}" style="--chip:${a.color};">${a.name}</button>`
            ).join('')}
          </div>

          <label class="form-label" style="margin-top:10px;">Starting Background Kit (Separate Stash & Gear)</label>
          <div class="bg-choice-list">
            ${CHARACTER_BACKGROUNDS.map(
              (bg) => `
                <div class="bg-choice-card ${this.draftBg === bg.id ? 'selected' : ''}" data-draft-bg="${bg.id}">
                  <strong style="color:${bg.accent};">${bg.label}</strong>
                  <div class="muted" style="font-size:11px;">${bg.summary}</div>
                </div>
              `
            ).join('')}
          </div>

          <div style="display:flex; gap:8px; margin-top:12px;">
            <button class="btn success" id="btn-confirm-create" style="flex:1;">CREATE SURVIVOR</button>
            <button class="btn" id="btn-cancel-create">Cancel</button>
          </div>
        </div>
      `
      : `
        <div class="char-save-card create-card" id="btn-open-create">
          <div style="font-size:32px; color:var(--amber); line-height:1;">+</div>
          <strong style="color:var(--amber); margin-top:6px;">CREATE NEW CHARACTER</strong>
          <span class="muted" style="font-size:11px; text-align:center;">Starts with its own independent Steel Vault Locker, Backpack & Currencies</span>
        </div>
      `;

    this.rootEl.innerHTML = `
      ${this._renderTopBar('menu', '◀ MAIN MENU')}
      <div class="subscreen-body">
        <div style="display:flex; justify-content:space-between; align-items:baseline; margin-bottom:14px;">
          <div>
            <h2 style="margin:0; color:var(--amber); letter-spacing:2px;">SELECT SURVIVOR PROFILE</h2>
            <div class="muted" style="font-size:12px;">Each character stores loot, Banknotes, SoulGems & equipment completely separately.</div>
          </div>
        </div>
        <div class="char-grid">
          ${charCards}
          ${createPanel}
        </div>
      </div>
    `;

    this._bindCharacterEvents();
  }

  // =========================================================================
  // 3. CHARACTER LOBBY / PREP HUB (Shown after Character Select AND after Death!)
  // =========================================================================
  _renderCharacterLobby() {
    const save = gameState.save;
    const stats = computePlayerStats(save.equipment, []);
    const activeZone =
      gameState.zonesById.get(save.selectedZone) || gameState.zonesById.get('classic');
    save.selectedZone = activeZone.id;
    const diffKeys = Object.keys(activeZone.difficulties || { Normal: { label: 'Normal', hpMult: 1, dmgMult: 1, banknoteMult: 1, description: '' } });
    if (!diffKeys.includes(save.selectedDifficulty)) {
      save.selectedDifficulty = diffKeys.includes('Normal') ? 'Normal' : diffKeys[0];
    }
    const activeDiff = activeZone.difficulties[save.selectedDifficulty] || activeZone.difficulties[diffKeys[0]];

    // Visual preview of Backpack sockets (8-slot strip or 16 compact icons)
    let packPreview = '';
    for (let i = 0; i < save.runBagCapacity; i++) {
      const inst = save.runBag[i];
      if (!inst) {
        packPreview += `<div class="inv-socket empty-socket mini"></div>`;
        continue;
      }
      const def = getItemDef(inst.itemId);
      if (!def) continue;
      const meta = RARITY_META[def.tier] || RARITY_META.common;
      packPreview += `
        <div class="inv-socket filled-socket mini"
             style="--rarity:${meta.color}; --rarity-bg:${meta.bg};"
             data-hover-source="runBag"
             data-hover-uid="${inst.uid}">
          <img class="socket-icon mini" src="${getItemIconDataUrl(def)}" alt="${escapeHtml(def.name)}" />
          ${inst.enhanceLevel ? `<span class="socket-enh">+${inst.enhanceLevel}</span>` : ''}
          ${inst.qty > 1 ? `<span class="socket-qty">x${inst.qty}</span>` : ''}
          <span class="socket-rarity-bar"></span>
        </div>
      `;
    }

    const zoneCardsHtml = gameState.zonesList
      .map((z) => {
        const isSel = z.id === activeZone.id;
        const sizeStr = `${z.mapWidth}×${z.mapHeight}`;
        const tag =
          z.id === 'challenge'
            ? 'ELITE • 1.5× BOSS LOOT'
            : z.id === 'endless'
            ? '6× MAP • 5% RARE + COSMETIC'
            : z.id === 'foundry'
            ? '2× SCRAP & MATS'
            : '12 MINIBOSS → BOSS';
        return `
          <div class="zone-card ${isSel ? 'active' : 'selectable'}" data-pick-zone="${z.id}">
            <div class="zone-title">
              <span>${escapeHtml(z.name)}</span>
              <span class="badge ${isSel ? 'live' : 'phase2'}">${isSel ? 'SELECTED' : `P${z.phase}`}</span>
            </div>
            <div class="zone-meta-line">${sizeStr} · <strong style="color:var(--amber);">${tag}</strong></div>
            <div class="muted" style="font-size:10px; line-height:1.35;">${escapeHtml(z.description || z.lore || '')}</div>
          </div>
        `;
      })
      .join('');

    this.rootEl.innerHTML = `
      ${this._renderTopBar('characters', '◀ CHANGE CHARACTER')}
      <div class="lobby-grid">
        <!-- LEFT: ACTIVE CHARACTER & QUICK STATS -->
        <div class="storage-panel">
          <div class="storage-header">
            <span>ACTIVE SURVIVOR</span>
            <button class="btn small" data-nav="characters">Switch</button>
          </div>
          <div class="panel-body">
            <div class="survivor-preview-stage" style="height:120px;">
              <img src="${this._getAvatarForCharacter(save)}" class="pixel-avatar-lg" alt="Survivor" />
            </div>
            <div style="text-align:center; margin-bottom:10px;">
              <div style="font-size:16px; font-weight:bold; color:${save.accentColor};">${escapeHtml(save.name)}</div>
              <div class="muted" style="font-size:11px;">${escapeHtml(save.background.toUpperCase())} · ${escapeHtml(stats.weapon.name)}${stats.weapon.enhanceLevel ? ` +${stats.weapon.enhanceLevel}` : ''}</div>
            </div>
            <div class="stats-box">
              <div class="stat-row"><span>Max HP</span><strong>${stats.maxHp}</strong></div>
              <div class="stat-row"><span>ATK</span><strong>${stats.totalAttack}</strong></div>
              <div class="stat-row"><span>DEF</span><strong>${stats.defense}</strong></div>
              <div class="stat-row"><span>Range</span><strong>${stats.weaponRange}px</strong></div>
              <div class="stat-row"><span>Speed</span><strong>${stats.moveSpeed}</strong></div>
              <div class="stat-row"><span>Crit</span><strong>${Math.round(stats.critChance * 100)}%</strong></div>
            </div>
            <div class="career-stats" style="margin-top:8px;">
              <div>Runs: <strong>${save.stats.runsCompleted}</strong></div>
              <div>Extracted: <strong style="color:var(--green);">${save.stats.runsExtracted}</strong></div>
              <div>Deaths: <strong style="color:var(--crimson);">${save.stats.runsDied}</strong></div>
              <div>Miniboss: <strong style="color:var(--amber);">${save.stats.minibossesSlain}</strong></div>
            </div>
            <button class="btn small" id="btn-view-skills-lobby" style="width:100%; margin-top:8px; border-color:var(--cyan); color:#ccfbf1;">
              ⚡ เช็คสกิลที่มีในตัว (${(save.unlockedSkills || []).length}/${MERCHANT_SKILLS.length})
            </button>
          </div>
        </div>

        <!-- CENTER: TACTICAL BACKPACK & LOCKER ACCESS -->
        <div class="storage-panel">
          <div class="storage-header">
            <span>CARRIED BACKPACK (${save.runBag.length}/${save.runBagCapacity})</span>
            <span class="badge risk">LOST ON DEATH</span>
          </div>
          <div class="backpack-surface" style="display:flex; flex-direction:column; justify-content:space-between;">
            <div class="backpack-watermark" aria-hidden="true"></div>
            <div class="socket-grid lobby-pack-grid">${packPreview}</div>
            <div style="position:relative; z-index:2; margin-top:12px; display:flex; flex-direction:column; gap:8px;">
              <button class="btn primary" data-nav="stash" style="width:100%; padding:10px;">
                OPEN VAULT LOCKER, SALVAGE & EQUIP (${save.stash.length}/${save.stashCapacity} Stored)
              </button>
              <button class="btn success" data-nav="modules" style="width:100%;">
                ⚒ PHASE 2 WORKBENCH: CRAFT, ENHANCE & UPGRADE (Relics ${save.discoveredRelics.length}/13)
              </button>
            </div>
          </div>
        </div>

        <!-- RIGHT: MODE / ZONE SELECTION & DEPLOY BUTTON -->
        <div class="storage-panel">
          <div class="storage-header">
            <span>SELECT MAP & DEPLOY</span>
            <span class="badge live">${gameState.zonesList.length} MAPS LIVE</span>
          </div>
          <div class="panel-body">
            <div class="zone-list-scroll">
              ${zoneCardsHtml}
            </div>

            <div class="deploy-box">
              <div style="font-size:11px; color:var(--amber); font-weight:bold; margin-bottom:6px;">
                DIFFICULTY — ${escapeHtml(activeZone.name.toUpperCase())}
              </div>
              <div class="diff-row">
                ${diffKeys
                  .map(
                    (k) => `<button class="diff-btn ${save.selectedDifficulty === k ? 'selected' : ''}" data-diff="${k}">${k}</button>`
                  )
                  .join('')}
              </div>
              <div style="font-size:11px; color:#e7e2da; margin-bottom:4px;">${escapeHtml(activeDiff.description)}</div>
              <div style="font-size:10px; color:var(--amber); margin-bottom:8px;">
                Enemy HP ${activeDiff.hpMult}× · DMG ${activeDiff.dmgMult}× · Banknotes ${activeDiff.banknoteMult}×
              </div>
              <button class="btn primary deploy-btn" id="btn-quick-deploy">▶ ENTER ${escapeHtml(activeZone.shortName.toUpperCase())} [${escapeHtml(save.selectedDifficulty)}]</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this._bindHoverTooltips();
  }

  // =========================================================================
  // 4. DEDICATED VAULT LOCKER & BACKPACK SCREEN (Also Post-Extraction Destination!)
  // =========================================================================
  _renderStashScreen() {
    const save = gameState.save;
    const stats = computePlayerStats(save.equipment, []);
    const selected = this._getSelectedInfo();
    const avatarUrl = this._getAvatarForCharacter(save);

    const diffMap = new Map();
    for (const d of this.lastEquipDiffs) diffMap.set(d.label, d);
    const statBadge = (label) => {
      const d = diffMap.get(label);
      if (!d) return '';
      return `<span class="stat-delta ${d.delta > 0 ? 'up' : 'down'}">${d.deltaStr}</span>`;
    };

    const renderEquipSocket = (slotKey) => {
      const slotMeta = EQUIPMENT_SLOTS.find((s) => s.key === slotKey);
      const inst = save.equipment[slotKey];
      const def = inst ? getItemDef(inst.itemId) : null;
      const meta = def ? RARITY_META[def.tier] : null;
      const isSel = this.selected && this.selected.source === 'equip' && this.selected.slotKey === slotKey;
      const isSpecial = slotKey === 'specialCharm';

      return `
        <div class="gear-socket ${isSpecial ? 'special-socket' : ''} ${def ? 'filled' : 'empty'} ${isSel ? 'selected' : ''}"
             style="${meta ? `--rarity:${meta.color}; --rarity-bg:${meta.bg};` : ''}"
             data-equip-slot="${slotKey}"
             data-drop-slot="${slotKey}"
             ${def ? `draggable="true" data-drag-source="equip" data-drag-slot="${slotKey}" data-hover-source="equip" data-hover-slot="${slotKey}"` : ''}>
          ${
            def
              ? `<img class="socket-icon" src="${getItemIconDataUrl(def)}" alt="${escapeHtml(def.name)}" draggable="false" />
                 ${inst.enhanceLevel ? `<span class="socket-enh">+${inst.enhanceLevel}</span>` : ''}
                 <span class="socket-rarity-dot"></span>`
              : `<div class="socket-silhouette">${getSlotSilhouetteSvg(slotKey)}</div>`
          }
          <span class="socket-tag">${slotMeta.short}</span>
        </div>
      `;
    };

    const renderGridSockets = (items, capacity, source) => {
      let html = '';
      for (let i = 0; i < capacity; i++) {
        const inst = items[i];
        if (!inst) {
          html += `<div class="inv-socket empty-socket" data-drop-zone="${source}" data-drop-index="${i}"></div>`;
          continue;
        }
        const def = getItemDef(inst.itemId);
        if (!def) {
          html += `<div class="inv-socket empty-socket" data-drop-zone="${source}" data-drop-index="${i}"></div>`;
          continue;
        }
        const meta = RARITY_META[def.tier] || RARITY_META.common;
        const isSel = this.selected && this.selected.source === source && this.selected.uid === inst.uid;
        const isMultiChecked = this.multiSellMode && this.multiSellSet.has(`${source}:${inst.uid}`);
        html += `
          <div class="inv-socket filled-socket ${isSel && !this.multiSellMode ? 'selected' : ''} ${isMultiChecked ? 'multi-sell-checked' : ''}"
               style="--rarity:${meta.color}; --rarity-bg:${meta.bg};"
               draggable="${this.multiSellMode ? 'false' : 'true'}"
               data-drag-source="${source}"
               data-drag-uid="${inst.uid}"
               data-drop-zone="${source}"
               data-drop-index="${i}"
               data-inv-source="${source}"
               data-inv-uid="${inst.uid}"
               data-hover-source="${source}"
               data-hover-uid="${inst.uid}">
            <img class="socket-icon" src="${getItemIconDataUrl(def)}" alt="${escapeHtml(def.name)}" draggable="false" />
            ${inst.enhanceLevel ? `<span class="socket-enh">+${inst.enhanceLevel}</span>` : ''}
            ${isMultiChecked ? `<span class="socket-check">✓</span>` : ''}
            ${inst.qty > 1 ? `<span class="socket-qty">x${inst.qty}</span>` : ''}
            <span class="socket-rarity-bar"></span>
          </div>
        `;
      }
      return html;
    };

    // Detailed Bottom Inspector Dock OR Multi-Sell / Multi-Salvage Batch Action Bar
    let dockHtml = `
      <div class="dock-empty">
        ${
          this.stashNotice
            ? `<strong style="color:var(--amber);">${escapeHtml(this.stashNotice)}</strong> · `
            : ''
        }
        <strong>ลากวาง (Drag & Drop)</strong> ไอเทมข้ามระหว่างตู้ Locker ↔ กระเป๋า ↔ ช่องสวมใส่ได้เลย · หรือคลิกเพื่อขาย (1/10 ราคาตลาด) / <strong>🔧 ย่อยเป็นเศษเหล็ก</strong>
      </div>
    `;
    if (this.multiSellMode) {
      const { count, totalBanknotes } = this._getMultiSellSummary();
      const salvSum = this._getMultiSalvageSummary();
      dockHtml = `
        <div class="dock-selected" style="justify-content:space-between; flex-wrap:wrap;">
          <div>
            <strong style="color:var(--green); font-size:14px;">💰 / 🔧 โหมดเลือกหลายชิ้น (ทั้งในตู้ & ในกระเป๋า)</strong>
            <div class="muted" style="font-size:11px;">
              คลิกเลือกไอเทมได้ทั้งใน <b>ตู้ Vault Locker</b> และ <b>กระเป๋า Backpack</b> · เลือกแล้ว <strong>${count}</strong> ชิ้น
              · ขายได้ <strong style="color:var(--green);">+${totalBanknotes.toLocaleString()} ฿</strong>
              ${salvSum.count > 0 ? ` · หรือย่อย ${salvSum.count} ชิ้น → <strong style="color:var(--amber);">${escapeHtml(salvSum.summaryText)}</strong>` : ''}
            </div>
          </div>
          <div class="dock-actions" style="flex-wrap:wrap;">
            <button class="btn small" id="btn-ms-gear">เลือกในตู้ (Com/Unc)</button>
            <button class="btn small" id="btn-ms-bag-gear">เลือกในกระเป๋า (Com/Unc)</button>
            <button class="btn small" id="btn-ms-common">เลือก Common ทั้งหมด</button>
            <button class="btn small" id="btn-ms-clear">ล้างที่เลือก</button>
            <button class="btn salvage-btn" id="btn-ms-salvage" ${salvSum.count === 0 ? 'disabled' : ''}>🔧 ย่อย ${salvSum.count} ชิ้น</button>
            <button class="btn success" id="btn-ms-confirm" ${count === 0 ? 'disabled' : ''}>💰 ขาย ${count} ชิ้น (+${totalBanknotes.toLocaleString()} ฿)</button>
            <button class="btn danger small" id="btn-toggle-multisell">ปิดโหมด</button>
          </div>
        </div>
      `;
    } else if (selected && selected.def) {
      const { source, inst, def, slotKey } = selected;
      const meta = RARITY_META[def.tier] || RARITY_META.common;
      const pills = formatItemStatsPills(def);
      const sellVal = getItemSellPrice(inst, def);
      const diffs = source !== 'equip' && def.slot ? computeEquipStatDelta(save.equipment, inst) : [];
      const salvageable = source !== 'equip' && canSalvageItem(def);
      const salvageYields = salvageable ? getSalvageYield(inst, def, save.unlockedSkills || []) : [];
      const salvagePreview = formatSalvageYieldShort(salvageYields);

      dockHtml = `
        <div class="dock-selected">
          <div class="dock-icon-frame" style="--rarity:${meta.color}; --rarity-bg:${meta.bg};">
            <img src="${getItemIconDataUrl(def)}" alt="${escapeHtml(def.name)}" />
          </div>
          <div class="dock-info">
            <div class="dock-title-row">
              <strong style="color:${meta.color};">${escapeHtml(def.name)}${inst.enhanceLevel ? ` +${inst.enhanceLevel}` : ''}${inst.qty > 1 ? ` ×${inst.qty}` : ''}</strong>
              <span class="badge" style="color:${meta.color}; border-color:${meta.color};">${meta.label.toUpperCase()}</span>
              ${
                diffs.length > 0
                  ? diffs
                      .map(
                        (d) => `<span class="stat-delta-pill ${d.delta > 0 ? 'up' : 'down'}">${d.label} ${d.deltaStr} ${d.delta > 0 ? '▲' : '▼'}</span>`
                      )
                      .join('')
                  : ''
              }
            </div>
            <div class="dock-pills">
              ${pills.map((p) => `<span class="stat-pill">${escapeHtml(p)}</span>`).join('')}
            </div>
            <div class="dock-desc">${escapeHtml(def.description)}</div>
          </div>
          <div class="dock-actions" style="flex-wrap:wrap; justify-content:flex-end;">
            ${
              source === 'equip'
                ? `<button class="btn primary" data-dock-unequip="${slotKey}">Unequip to Locker</button>`
                : `
                  ${def.slot ? `<button class="btn primary" data-dock-equip="1">Equip (${def.slot})</button>` : ''}
                  <button class="btn" data-dock-move="1">${source === 'stash' ? 'Pack → Backpack' : '← Store in Locker'}</button>
                  ${
                    salvageable
                      ? `<button class="btn salvage-btn" data-dock-salvage="1" title="ย่อยไอเทมเป็น ${escapeHtml(salvagePreview)}">🔧 ย่อย (${escapeHtml(salvagePreview)})</button>`
                      : ''
                  }
                  <button class="btn danger" data-dock-sell="1">Sell (+${sellVal} ฿)</button>
                `
            }
          </div>
        </div>
      `;
    }

    // Post-Extraction Action Banner (when arriving here straight from an Extraction Portal!)
    const extractedBanner = this.extractedMode
      ? `
        <div class="extracted-banner">
          <div>
            <strong style="color:var(--cyan);">✓ EXTRACTED SAFELY TO BASE!</strong>
            <span class="muted"> Your haul has been stored in your Steel Vault Locker. Sort your gear, restock food, then choose your next move:</span>
          </div>
          <div style="display:flex; gap:8px; flex-shrink:0;">
            <button class="btn success" id="btn-quick-deploy">▶ ไปตีมอนสเตอร์ต่อ (Deploy Again)</button>
            <button class="btn" data-nav="lobby">เปลี่ยนโหมด (Lobby)</button>
            <button class="btn" data-nav="menu">กลับหน้า Menu</button>
          </div>
        </div>
      `
      : '';

    this.rootEl.innerHTML = `
      ${this._renderTopBar('lobby', '◀ BACK TO LOBBY')}
      ${extractedBanner}
      <div class="stash-workspace">
        <!-- LEFT: PAPER-DOLL SURVIVOR RIG WITH LIVE STAT DELTAS -->
        <div class="storage-panel rig-panel" data-drop-zone="equip">
          <div class="storage-header">
            <span>SURVIVOR GEAR RIG</span>
            <span class="badge risk">LOST ON DEATH</span>
          </div>
          <div class="paperdoll-layout">
            <div class="doll-col">
              ${renderEquipSocket('helmet')}
              ${renderEquipSocket('weapon')}
              ${renderEquipSocket('armor')}
              ${renderEquipSocket('pants')}
              ${renderEquipSocket('boots')}
            </div>
            <div class="doll-center">
              <div class="doll-stage">
                <img src="${avatarUrl}" class="pixel-avatar-md" alt="Survivor" />
                <div class="doll-floor-ring"></div>
              </div>
              <div class="doll-mini-stats">
                <div><span>HP</span><b>${stats.maxHp}${statBadge('Max HP')}</b></div>
                <div><span>ATK</span><b>${stats.totalAttack}${statBadge('ATK')}</b></div>
                <div><span>DEF</span><b>${stats.defense}${statBadge('DEF')}</b></div>
                <div><span>RNG</span><b>${stats.weaponRange}${statBadge('Range')}</b></div>
                <div><span>SPD</span><b>${stats.moveSpeed}${statBadge('Speed')}</b></div>
                <div><span>CRIT</span><b>${Math.round(stats.critChance * 100)}%${statBadge('Crit')}</b></div>
                <div><span>STA</span><b>${stats.maxStamina}${statBadge('Stamina')}</b></div>
                <div><span>FAT-R</span><b>${Math.round(stats.fatigueResist * 100)}%${statBadge('Fatigue Res')}</b></div>
              </div>
            </div>
            <div class="doll-col">
              ${renderEquipSocket('mask')}
              ${renderEquipSocket('necklace')}
              ${renderEquipSocket('ring')}
              ${renderEquipSocket('charm')}
              ${renderEquipSocket('specialCharm')}
            </div>
          </div>
        </div>

        <!-- MIDDLE: TACTICAL FIELD BACKPACK (RUN BAG) -->
        <div class="storage-panel backpack-panel" data-drop-zone="runBag">
          <div class="storage-header">
            <span>TACTICAL BACKPACK (${save.runBag.length}/${save.runBagCapacity})</span>
            <div style="display:flex; align-items:center; gap:6px;">
              <button class="btn small ${this.multiSellMode ? 'salvage-btn' : ''}" id="btn-toggle-multisell-bag">
                ${this.multiSellMode ? '✓ เลือกหลายชิ้น' : '🔧 ย่อยหลายชิ้น'}
              </button>
              <span class="badge risk">CARRIED</span>
            </div>
          </div>
          <div class="backpack-surface" data-drop-zone="runBag">
            <div class="backpack-watermark" aria-hidden="true"></div>
            <div class="socket-grid backpack-grid" data-drop-zone="runBag">
              ${renderGridSockets(save.runBag, save.runBagCapacity, 'runBag')}
            </div>
          </div>
          <div class="storage-foot-bar">
            <button class="btn small" data-nav="modules">⚒ Workbench</button>
            <button class="btn primary small" id="btn-quick-deploy">▶ ลงแมพ ${(gameState.zonesById.get(save.selectedZone)?.shortName || 'Classic').toUpperCase()} [${escapeHtml(save.selectedDifficulty)}]</button>
          </div>
        </div>

        <!-- RIGHT: STEEL VAULT LOCKER (HOME STASH) -->
        <div class="storage-panel locker-panel" data-drop-zone="stash">
          <div class="storage-header">
            <span>VAULT STEEL LOCKER (${save.stash.length}/${save.stashCapacity})</span>
            <div style="display:flex; align-items:center; gap:6px;">
              <button class="btn small ${this.multiSellMode ? 'success' : ''}" id="btn-toggle-multisell">
                ${this.multiSellMode ? '✓ โหมดเลือกหลายชิ้น' : '💰/🔧 ขาย·ย่อยหลายชิ้น'}
              </button>
              <span class="badge live">100% SAFE</span>
            </div>
          </div>
          <div class="locker-surface" data-drop-zone="stash">
            <div class="locker-watermark" aria-hidden="true"></div>
            <div class="socket-grid locker-grid" data-drop-zone="stash">
              ${renderGridSockets(save.stash, save.stashCapacity, 'stash')}
            </div>
          </div>
        </div>
      </div>

      <div class="inspector-dock">${dockHtml}</div>
    `;

    this._bindStashEvents();
    this._bindHoverTooltips();
  }

  // =========================================================================
  // 5. PHASE 2 WORKBENCH (CRAFTING, ENHANCE, BASE UPGRADES, SUPPLY SHOP) & PHASE 3 CODEX
  // =========================================================================
  _renderModulesScreen() {
    const save = gameState.save;
    const relics = [...gameState.itemsById.values()].filter((i) => i.tier === 'secret_relic');
    const cosmetics = [...gameState.itemsById.values()].filter((i) => i.category === 'cosmetic');
    const foundSet = new Set(save.discoveredRelics || []);
    const ownedCosmetics = new Set(save.unlockedCosmetics || []);
    const ownedSkills = new Set(save.unlockedSkills || []);

    const scrapCnt = countMaterialInSave(save, 'mat_rust_scrap');
    const junkCnt = countMaterialInSave(save, 'mat_junk_parts');
    const clothCnt = countMaterialInSave(save, 'mat_ash_cloth');
    const wireCnt = countMaterialInSave(save, 'mat_wire_coil');

    const matLabel = (id) =>
      ({
        mat_rust_scrap: 'Scrap',
        mat_junk_parts: 'Junk',
        mat_ash_cloth: 'Cloth',
        mat_wire_coil: 'Wire',
      }[id] || id);

    let phase2Body = '';
    if (this.p2SubTab === 'craft') {
      const benchLv = save.baseUpgrades?.craftingBenchLevel || 0;
      phase2Body = `
        <div class="p2-section-head">
          <div>
            <strong>FABRICATION BENCH (Lv.${benchLv})</strong>
            <span class="muted"> — Combine Scrap Metal, Junk Parts, Cloth & Wire Coils into gear and rations.</span>
          </div>
          <button class="btn small" data-nav="stash">🔧 ไปย่อยไอเทมที่ตู้ Locker</button>
        </div>
        <div class="p2-grid">
          ${CRAFT_RECIPES.map((r) => {
            const outDef = getItemDef(r.outputItemId);
            if (!outDef) return '';
            const meta = RARITY_META[outDef.tier] || RARITY_META.common;
            const check = canCraftRecipe(save, r);
            const locked = benchLv < r.benchLevel;
            const costChips = r.materials
              .map((m) => {
                const have = countMaterialInSave(save, m.itemId);
                return `<span class="cost-chip ${have >= m.qty ? 'ok' : 'short'}">${matLabel(m.itemId)} ${have}/${m.qty}</span>`;
              })
              .join('');
            return `
              <div class="p2-card ${locked ? 'locked-card' : ''}">
                <div class="p2-card-top">
                  <div class="dock-icon-frame" style="width:44px; height:44px; --rarity:${meta.color}; --rarity-bg:${meta.bg};">
                    <img src="${getItemIconDataUrl(outDef)}" style="width:32px; height:32px;" alt="${escapeHtml(outDef.name)}" />
                  </div>
                  <div style="flex:1; min-width:0;">
                    <div style="display:flex; justify-content:space-between; gap:6px; align-items:center;">
                      <strong style="color:${meta.color}; font-size:12px;">${escapeHtml(outDef.name)}${r.outputQty > 1 ? ` ×${r.outputQty}` : ''}</strong>
                      <span class="badge ${locked ? 'risk' : 'live'}">BENCH Lv.${r.benchLevel}</span>
                    </div>
                    <div class="muted" style="font-size:10px; margin-top:2px;">${escapeHtml(formatItemStatsPills(outDef).slice(0, 3).join(' · ') || outDef.description)}</div>
                  </div>
                </div>
                <div class="cost-row">
                  <span class="cost-chip ${save.currencies.banknotes >= r.banknotes ? 'ok' : 'short'}">฿ ${r.banknotes}</span>
                  ${costChips}
                </div>
                <button class="btn ${check.ok ? 'primary' : ''} small" data-craft-id="${r.id}" ${check.ok ? '' : 'disabled'}>
                  ${check.ok ? '⚒ CRAFT TO LOCKER' : escapeHtml(check.reason)}
                </button>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else if (this.p2SubTab === 'enhance') {
      const anvilLv = save.baseUpgrades?.enhancementAnvilLevel || 0;
      const maxLv = getMaxEnhanceLevel(save);
      const candidates = [];
      for (const slot of EQUIPMENT_SLOTS) {
        const inst = save.equipment[slot.key];
        if (inst) candidates.push({ loc: `EQUIPPED (${slot.short})`, source: 'equip', slotKey: slot.key, inst });
      }
      for (const inst of save.stash) {
        const def = getItemDef(inst.itemId);
        if (def && def.slot) candidates.push({ loc: 'VAULT LOCKER', source: 'stash', uid: inst.uid, inst });
      }

      phase2Body = `
        <div class="p2-section-head">
          <div>
            <strong>ENHANCEMENT ANVIL (Lv.${anvilLv} — Max +${maxLv})</strong>
            <span class="muted"> — Each +1 enhancement permanently boosts item stats by +8%.</span>
          </div>
        </div>
        <div class="p2-grid">
          ${
            candidates.length === 0
              ? `<div class="muted">No equippable gear found in Equipped Rig or Vault Locker.</div>`
              : candidates
                  .map((c) => {
                    const def = getItemDef(c.inst.itemId);
                    if (!def) return '';
                    const meta = RARITY_META[def.tier] || RARITY_META.common;
                    const cur = c.inst.enhanceLevel || 0;
                    const cost = getEnhanceCost(c.inst, def);
                    const atCap = cur >= maxLv;
                    let canPay = !atCap && save.currencies.banknotes >= cost.banknotes;
                    const costChips = cost.materials
                      .map((m) => {
                        const have = countMaterialInSave(save, m.itemId);
                        if (have < m.qty) canPay = false;
                        return `<span class="cost-chip ${have >= m.qty ? 'ok' : 'short'}">${matLabel(m.itemId)} ${have}/${m.qty}</span>`;
                      })
                      .join('');
                    const enhKey = c.source === 'equip' ? `equip:${c.slotKey}` : `stash:${c.uid}`;
                    return `
                      <div class="p2-card">
                        <div class="p2-card-top">
                          <div class="dock-icon-frame" style="width:44px; height:44px; --rarity:${meta.color}; --rarity-bg:${meta.bg};">
                            <img src="${getItemIconDataUrl(def)}" style="width:32px; height:32px;" alt="${escapeHtml(def.name)}" />
                          </div>
                          <div style="flex:1; min-width:0;">
                            <div style="display:flex; justify-content:space-between; gap:6px; align-items:center;">
                              <strong style="color:${meta.color}; font-size:12px;">${escapeHtml(def.name)} ${cur > 0 ? `+${cur}` : ''}</strong>
                              <span class="badge">${c.loc}</span>
                            </div>
                            <div class="muted" style="font-size:10px; margin-top:2px;">
                              Current Bonus: <strong style="color:var(--green);">+${cur * 8}%</strong> → Next: <strong style="color:var(--amber);">+${(cur + 1) * 8}%</strong>
                            </div>
                          </div>
                        </div>
                        ${
                          atCap
                            ? `<div class="muted" style="font-size:11px;">${cur >= 10 ? 'MAX ENHANCEMENT (+10)' : `At Anvil cap (+${maxLv}). Upgrade Anvil in Base Upgrades!`}</div>`
                            : `<div class="cost-row">
                                 <span class="cost-chip ${save.currencies.banknotes >= cost.banknotes ? 'ok' : 'short'}">฿ ${cost.banknotes}</span>
                                 ${costChips}
                               </div>`
                        }
                        <button class="btn ${canPay ? 'primary' : ''} small" data-enhance-key="${enhKey}" ${canPay ? '' : 'disabled'}>
                          ${atCap ? `CAP +${maxLv}` : `⚒ ENHANCE TO +${cost.nextLevel}`}
                        </button>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>
      `;
    } else if (this.p2SubTab === 'upgrades') {
      phase2Body = `
        <div class="p2-section-head">
          <div>
            <strong>SAFE HOUSE MODULE UPGRADES</strong>
            <span class="muted"> — Permanently upgrade your Vault Locker, Backpack, Benches & Supply Terminal.</span>
          </div>
        </div>
        <div class="p2-grid">
          ${BASE_UPGRADE_DEFS.map((u) => {
            const cur = save.baseUpgrades?.[u.key] ?? (u.key === 'stashLevel' || u.key === 'runBagLevel' ? 1 : 0);
            const next = getNextBaseUpgradeTier(save, u.key);
            let canPay = Boolean(next) && save.currencies.banknotes >= (next?.banknotes || 0);
            const costChips = next
              ? next.materials
                  .map((m) => {
                    const have = countMaterialInSave(save, m.itemId);
                    if (have < m.qty) canPay = false;
                    return `<span class="cost-chip ${have >= m.qty ? 'ok' : 'short'}">${matLabel(m.itemId)} ${have}/${m.qty}</span>`;
                  })
                  .join('')
              : '';
            return `
              <div class="p2-card">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <strong style="color:var(--amber); font-size:13px;">${escapeHtml(u.name)}</strong>
                  <span class="badge live">Lv.${cur}</span>
                </div>
                <div class="muted" style="font-size:11px;">${escapeHtml(u.description)}</div>
                ${
                  next
                    ? `
                      <div style="font-size:11px; color:var(--cyan);">Next Tier (Lv.${next.level}): <strong>${escapeHtml(next.label)}</strong></div>
                      <div class="cost-row">
                        <span class="cost-chip ${save.currencies.banknotes >= next.banknotes ? 'ok' : 'short'}">฿ ${next.banknotes}</span>
                        ${costChips}
                      </div>
                      <button class="btn ${canPay ? 'success' : ''} small" data-upgrade-key="${u.key}" ${canPay ? '' : 'disabled'}>
                        ▲ UPGRADE TO Lv.${next.level}
                      </button>
                    `
                    : `<span class="badge live">MAX LEVEL REACHED</span>`
                }
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else {
      const shopLv = save.baseUpgrades?.supplyShopLevel || 0;
      const discText = shopLv >= 2 ? '20% OFF' : shopLv >= 1 ? '10% OFF' : 'STANDARD RATES';
      phase2Body = `
        <div class="p2-section-head">
          <div>
            <strong>PRE-RUN SUPPLY TERMINAL (Lv.${shopLv} · ${discText})</strong>
            <span class="muted"> — Stock up on food, water & scrap before descending into the wasteland.</span>
          </div>
        </div>
        <div class="p2-grid">
          ${SUPPLY_SHOP_CATALOG.map((entry) => {
            const def = getItemDef(entry.itemId);
            if (!def) return '';
            const meta = RARITY_META[def.tier] || RARITY_META.common;
            const locked = shopLv < entry.minShopLevel;
            const unitPrice = getSupplyPrice(save, entry);
            const qtyCount = Math.max(1, Math.min(99, this.shopQtyMap.get(entry.itemId) || 1));
            const totalPrice = unitPrice * qtyCount;
            const canBuy = !locked && save.currencies.banknotes >= totalPrice;
            const sellPreview = getItemSellPrice({ itemId: entry.itemId, qty: 1, enhanceLevel: 0 }, def);
            return `
              <div class="p2-card ${locked ? 'locked-card' : ''}">
                <div class="p2-card-top">
                  <div class="dock-icon-frame" style="width:42px; height:42px; --rarity:${meta.color}; --rarity-bg:${meta.bg};">
                    <img src="${getItemIconDataUrl(def)}" style="width:30px; height:30px;" alt="${escapeHtml(def.name)}" />
                  </div>
                  <div style="flex:1; min-width:0;">
                    <div style="display:flex; justify-content:space-between; gap:6px; align-items:center;">
                      <strong style="color:${meta.color}; font-size:12px;">${escapeHtml(def.name)}</strong>
                      <span class="badge">฿${unitPrice.toLocaleString()}/ชิ้น</span>
                    </div>
                    <div class="muted" style="font-size:10px;">${escapeHtml(def.description)}</div>
                    <div class="muted" style="font-size:9px; margin-top:2px;">ราคาขายคืนเอง (1/10): ฿${sellPreview.toLocaleString()}</div>
                  </div>
                </div>
                <div class="qty-stepper">
                  <span class="muted" style="font-size:10px;">จำนวน:</span>
                  <button class="btn small qty-btn" data-shop-dec="${entry.itemId}" ${locked ? 'disabled' : ''}>−</button>
                  <input class="qty-input" type="number" min="1" max="99" value="${qtyCount}" data-shop-input="${entry.itemId}" ${locked ? 'disabled' : ''} />
                  <button class="btn small qty-btn" data-shop-inc="${entry.itemId}" ${locked ? 'disabled' : ''}>+</button>
                  <button class="btn small qty-chip" data-shop-set="${entry.itemId}" data-qty="1" ${locked ? 'disabled' : ''}>×1</button>
                  <button class="btn small qty-chip" data-shop-set="${entry.itemId}" data-qty="5" ${locked ? 'disabled' : ''}>×5</button>
                  <button class="btn small qty-chip" data-shop-set="${entry.itemId}" data-qty="10" ${locked ? 'disabled' : ''}>×10</button>
                </div>
                <div style="display:flex; gap:6px; margin-top:2px;">
                  <button class="btn ${canBuy ? 'success' : ''} small" style="flex:1;" data-buy-supply="${entry.itemId}" data-buy-target="runBag" ${canBuy ? '' : 'disabled'}>
                    ${locked ? `REQ SHOP Lv.${entry.minShopLevel}` : `BUY ×${qtyCount} → PACK (฿${totalPrice.toLocaleString()})`}
                  </button>
                  <button class="btn small" data-buy-supply="${entry.itemId}" data-buy-target="stash" ${canBuy ? '' : 'disabled'}>
                    → LOCKER
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="hook-card" style="margin-top:14px;">
          <h4>Wasteland Merchant Skills (${ownedSkills.size}/${MERCHANT_SKILLS.length} Unlocked) <span class="badge live">IN-MAP $ SHOP</span></h4>
          <p style="margin-bottom:8px;">Visit the green <b>$ SHOP</b> peddler inside any zone to spend carried Run Banknotes on permanent skills:</p>
          <div class="relic-grid">
            ${MERCHANT_SKILLS.map((sk) => {
              const has = ownedSkills.has(sk.id);
              return `<div class="relic-cell ${has ? 'found' : ''}" style="${has ? 'border-color:var(--green); color:#bbf7d0; background:rgba(74,222,128,0.14);' : ''}">
                <strong>${has ? '✓ ' : ''}${escapeHtml(sk.name)}</strong><br/>
                <span style="opacity:0.8;">${escapeHtml(sk.tag)}</span>
              </div>`;
            }).join('')}
          </div>
        </div>

        <div class="hook-card">
          <h4>Safe House Cosmetics (${ownedCosmetics.size}/${cosmetics.length} Collected) <span class="badge phase2">ZONE 3 ENDLESS DROP</span></h4>
          <div class="relic-grid">
            ${cosmetics
              .map((c) => {
                const has = ownedCosmetics.has(c.id);
                return `<div class="relic-cell ${has ? 'found' : ''}" style="${has ? 'border-color:var(--cyan); color:#ccfbf1; background:rgba(45,212,191,0.14);' : ''}">
                  ${has ? `★ ${escapeHtml(c.name)}` : '??? [ENDLESS COSMETIC]'}
                </div>`;
              })
              .join('')}
          </div>
        </div>
      `;
    }

    this.rootEl.innerHTML = `
      ${this._renderTopBar('lobby', '◀ BACK TO LOBBY')}
      <div class="subscreen-body">
        <div class="tab-bar" style="margin-bottom:10px;">
          <button class="tab-btn ${this.moduleTab === 'phase2' ? 'active' : ''}" data-mod-tab="phase2">⚒ Phase 2: Workbench, Enhance & Upgrades</button>
          <button class="tab-btn ${this.moduleTab === 'phase3' ? 'active' : ''}" data-mod-tab="phase3">Phase 3: Pet Memorial & Secret Relics (${foundSet.size}/13)</button>
        </div>

        ${
          this.moduleTab === 'phase2'
            ? `
              <div class="p2-resource-bar">
                <span>฿ <strong style="color:var(--green);">${save.currencies.banknotes.toLocaleString()}</strong></span>
                <span>⚙ เศษเหล็ก (Scrap): <strong style="color:#e7e2da;">${scrapCnt}</strong></span>
                <span>🔩 เศษขยะ (Junk): <strong style="color:#d6cfc7;">${junkCnt}</strong></span>
                <span>🧵 ผ้า (Cloth): <strong style="color:#cbd5e1;">${clothCnt}</strong></span>
                <span>⚡ ขดลวด (Wire): <strong style="color:var(--amber);">${wireCnt}</strong></span>
                ${this.p2Feedback ? `<span style="margin-left:auto; color:var(--cyan); font-weight:bold;">${escapeHtml(this.p2Feedback)}</span>` : ''}
              </div>
              <div class="tab-bar" style="margin-bottom:12px;">
                <button class="tab-btn ${this.p2SubTab === 'craft' ? 'active' : ''}" data-p2-tab="craft">🛠 Crafting Bench</button>
                <button class="tab-btn ${this.p2SubTab === 'enhance' ? 'active' : ''}" data-p2-tab="enhance">⚒ Enhancement Anvil (+${getMaxEnhanceLevel(save)})</button>
                <button class="tab-btn ${this.p2SubTab === 'upgrades' ? 'active' : ''}" data-p2-tab="upgrades">🏗 Base Upgrades</button>
                <button class="tab-btn ${this.p2SubTab === 'shop' ? 'active' : ''}" data-p2-tab="shop">🏪 Supply Shop & Skills</button>
              </div>
              ${phase2Body}
            `
            : `
              <div class="hook-card">
                <h4>Pet Taming & Memorial Charm Loop <span class="badge phase3">PHASE 3</span></h4>
                <p>
                  • Buy <b>Beast Taming License</b> from the In-Map <b>$ SHOP</b> Merchant (already unlockable now in Phase 2!).<br/>
                  • <b>1st Death:</b> Drops a <b>SoulPet</b> recording name, species & combat history.<br/>
                  • <b>Resurrection:</b> Revive once at Base with a <b>Lazarus Ash Core</b> (Map Boss-only drop) for permanently boosted stats.<br/>
                  • <b>2nd Death (Final):</b> Permanently transforms into a <b>Special Memorial Charm</b> (Protection or Healing) for your dedicated <b>Special Charm Slot</b>.
                </p>
              </div>
              <div class="hook-card">
                <h4>Secret Ending Relics (${foundSet.size} / 13 Collected) <span class="badge phase3">0.01% DROP</span></h4>
                <p>Collect all <b>12 Secret Pieces + 1 Special Piece</b> to unlock the Secret Ending.</p>
                <div class="relic-grid">
                  ${relics
                    .map((r) => {
                      const found = foundSet.has(r.id);
                      return `<div class="relic-cell ${found ? 'found' : ''}">${found ? escapeHtml(r.name) : r.relicKind === 'special' ? '??? [SPECIAL PIECE]' : `??? [FRAGMENT #${r.relicIndex}]`}</div>`;
                    })
                    .join('')}
                </div>
              </div>
            `
        }
      </div>
    `;

    this._bindPhase2Events();
  }

  _bindPhase2Events() {
    const save = gameState.save;
    this.rootEl.querySelectorAll('[data-p2-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.p2SubTab = btn.dataset.p2Tab;
        this.p2Feedback = '';
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-craft-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = executeCraftRecipe(save, btn.dataset.craftId);
        if (res.ok) {
          audio.clang();
          this.p2Feedback = `✓ Crafted ${res.itemName}${res.qty > 1 ? ` ×${res.qty}` : ''} → Vault Locker!`;
        } else {
          this.p2Feedback = `⚠ ${res.reason}`;
        }
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-enhance-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [src, id] = btn.dataset.enhanceKey.split(':');
        const inst = src === 'equip' ? save.equipment[id] : save.stash.find((i) => i.uid === id);
        const res = executeEnhanceItem(save, inst);
        if (res.ok) {
          audio.clang();
          audio.pickup(true);
          this.p2Feedback = `⚒ Enhanced ${res.itemName} to +${res.newLevel}!`;
        } else {
          this.p2Feedback = `⚠ ${res.reason}`;
        }
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-upgrade-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = executeBaseUpgrade(save, btn.dataset.upgradeKey);
        if (res.ok) {
          audio.pickup(true);
          this.p2Feedback = `▲ Upgraded to Lv.${res.level} (${res.label})!`;
        } else {
          this.p2Feedback = `⚠ ${res.reason}`;
        }
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-shop-dec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.shopDec;
        const cur = this.shopQtyMap.get(id) || 1;
        this.shopQtyMap.set(id, Math.max(1, cur - 1));
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-shop-inc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.shopInc;
        const cur = this.shopQtyMap.get(id) || 1;
        this.shopQtyMap.set(id, Math.min(99, cur + 1));
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-shop-set]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.shopSet;
        const q = Math.max(1, Math.min(99, Number(btn.dataset.qty) || 1));
        this.shopQtyMap.set(id, q);
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-shop-input]').forEach((inp) => {
      inp.addEventListener('change', () => {
        const id = inp.dataset.shopInput;
        const q = Math.max(1, Math.min(99, Math.floor(Number(inp.value) || 1)));
        this.shopQtyMap.set(id, q);
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-buy-supply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const itemId = btn.dataset.buySupply;
        const target = btn.dataset.buyTarget || 'runBag';
        const qtyCount = Math.max(1, Math.min(99, this.shopQtyMap.get(itemId) || 1));
        const res = buySupplyEntry(save, itemId, target, qtyCount);
        if (res.ok) {
          audio.pickup(false);
          const def = getItemDef(itemId);
          this.p2Feedback = `✓ Bought ${def?.name || itemId} ×${res.qty} (-฿${res.price.toLocaleString()})`;
        } else {
          this.p2Feedback = `⚠ ${res.reason}`;
        }
        this.render();
      });
    });
  }

  _bindCommonEvents() {
    this.rootEl.querySelectorAll('[data-nav]').forEach((el) => {
      el.addEventListener('click', () => {
        this.screen = el.dataset.nav;
        this.extractedMode = false;
        this.multiSellMode = false;
        this.multiSellSet.clear();
        this.selected = null;
        this.lastEquipDiffs = [];
        this.render();
      });
    });

    this.rootEl.querySelectorAll('#btn-quick-deploy').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.extractedMode = false;
        const zoneId = gameState.save.selectedZone || 'classic';
        this.callbacks.onDeploy(zoneId, gameState.save.selectedDifficulty);
      });
    });

    this.rootEl.querySelectorAll('[data-pick-zone]').forEach((card) => {
      card.addEventListener('click', () => {
        const zId = card.dataset.pickZone;
        const zoneDef = gameState.zonesById.get(zId);
        if (!zoneDef || !zoneDef.unlocked) return;
        gameState.save.selectedZone = zId;
        const keys = Object.keys(zoneDef.difficulties || {});
        if (keys.length > 0 && !keys.includes(gameState.save.selectedDifficulty)) {
          gameState.save.selectedDifficulty = keys.includes('Normal') ? 'Normal' : keys[0];
        }
        persistSave();
        this.render();
      });
    });

    this.rootEl.querySelector('#btn-mock-shop')?.addEventListener('click', () => {
      this.callbacks.onOpenMockShop();
    });

    this.rootEl.querySelectorAll('#btn-view-skills, #btn-view-skills-lobby').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.callbacks.onOpenSkills) this.callbacks.onOpenSkills();
      });
    });

    this.rootEl.querySelectorAll('#btn-open-leaderboard, #btn-open-leaderboard-menu').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.callbacks.onOpenLeaderboard) this.callbacks.onOpenLeaderboard();
      });
    });

    this.rootEl.querySelectorAll('#btn-open-owner, #btn-open-owner-menu').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.callbacks.onOpenOwnerDashboard) this.callbacks.onOpenOwnerDashboard();
      });
    });

    this.rootEl.querySelector('#btn-logout-key')?.addEventListener('click', () => {
      if (window.confirm('ออกจากเซสชัน Access Key ปัจจุบันเพื่อกรอก Key ใหม่หรือไม่?')) {
        if (this.callbacks.onLogoutKey) this.callbacks.onLogoutKey();
      }
    });

    this.rootEl.querySelector('#btn-mute')?.addEventListener('click', () => {
      gameState.account.settings.muted = !gameState.account.settings.muted;
      audio.setMuted(gameState.account.settings.muted);
      persistSave();
      this.render();
    });

    this.rootEl.querySelector('#btn-next-lore')?.addEventListener('click', () => {
      this.loreIndex = (this.loreIndex + 1) % LORE_LOGS.length;
      this.render();
    });

    this.rootEl.querySelector('#btn-export')?.addEventListener('click', () => {
      const json = exportAccountJson(gameState.account);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ashvault-characters-save.json';
      a.click();
      URL.revokeObjectURL(url);
    });

    this.rootEl.querySelector('#btn-import')?.addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        try {
          const text = await file.text();
          setAccount(importAccountJson(text));
          this.selected = null;
          this.render();
        } catch {
          this.callbacks.showToast('Invalid JSON save file.');
        }
      };
      input.click();
    });

    this.rootEl.querySelector('#btn-reset')?.addEventListener('click', () => {
      if (window.confirm('Reset ALL character saves back to default?')) {
        setAccount(resetAccount());
        this.selected = null;
        this.render();
      }
    });

    this.rootEl.querySelectorAll('[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        gameState.save.selectedDifficulty = btn.dataset.diff;
        persistSave();
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-mod-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.moduleTab = btn.dataset.modTab;
        this.render();
      });
    });
  }

  _bindCharacterEvents() {
    this.rootEl.querySelectorAll('[data-pick-char]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectCharacter(btn.dataset.pickChar);
        this.showCreateForm = false;
        this.screen = 'lobby';
        this.selected = null;
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-del-char]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (window.confirm('Permanently delete this character and its entire Vault Locker?')) {
          deleteCharacterById(btn.dataset.delChar);
          this.render();
        }
      });
    });

    this.rootEl.querySelector('#btn-open-create')?.addEventListener('click', () => {
      this.showCreateForm = true;
      this.draftName = `SURVIVOR-0${gameState.account.characters.length + 1}`;
      this.render();
    });

    this.rootEl.querySelector('#btn-cancel-create')?.addEventListener('click', () => {
      this.showCreateForm = false;
      this.render();
    });

    this.rootEl.querySelector('#input-char-name')?.addEventListener('input', (e) => {
      this.draftName = e.target.value;
    });

    this.rootEl.querySelectorAll('[data-draft-accent]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.draftAccent = btn.dataset.draftAccent;
        this.render();
      });
    });

    this.rootEl.querySelectorAll('[data-draft-bg]').forEach((card) => {
      card.addEventListener('click', () => {
        this.draftBg = card.dataset.draftBg;
        this.render();
      });
    });

    this.rootEl.querySelector('#btn-confirm-create')?.addEventListener('click', () => {
      const finalName = (this.draftName || '').trim() || `SURVIVOR-0${gameState.account.characters.length + 1}`;
      createNewCharacter({
        name: finalName,
        background: this.draftBg,
        accentColor: this.draftAccent,
      });
      this.showCreateForm = false;
      this.screen = 'lobby';
      this.render();
    });
  }

  _bindStashEvents() {
    this.rootEl.querySelectorAll('[data-equip-slot]').forEach((el) => {
      const slotKey = el.dataset.equipSlot;
      el.addEventListener('click', () => {
        if (!gameState.save.equipment[slotKey]) return;
        this.selected = { source: 'equip', slotKey };
        this.render();
      });
      el.addEventListener('dblclick', () => {
        this._unequipSlot(slotKey);
      });
    });

    this.rootEl.querySelectorAll('#btn-toggle-multisell, #btn-toggle-multisell-bag').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.multiSellMode = !this.multiSellMode;
        if (!this.multiSellMode) this.multiSellSet.clear();
        this.render();
      });
    });

    this.rootEl.querySelector('#btn-ms-gear')?.addEventListener('click', () => {
      this._selectLockerBatch(
        (def) => Boolean(def.slot) && (def.tier === 'common' || def.tier === 'uncommon'),
        'stash'
      );
    });
    this.rootEl.querySelector('#btn-ms-bag-gear')?.addEventListener('click', () => {
      this._selectLockerBatch(
        (def) => Boolean(def.slot) && (def.tier === 'common' || def.tier === 'uncommon'),
        'runBag'
      );
    });
    this.rootEl.querySelector('#btn-ms-common')?.addEventListener('click', () => {
      this._selectLockerBatch((def) => def.tier === 'common' && canSalvageItem(def), 'both');
    });
    this.rootEl.querySelector('#btn-ms-clear')?.addEventListener('click', () => {
      this.multiSellSet.clear();
      this.render();
    });
    this.rootEl.querySelector('#btn-ms-salvage')?.addEventListener('click', () => {
      this._executeMultiSalvage();
    });
    this.rootEl.querySelector('#btn-ms-confirm')?.addEventListener('click', () => {
      this._executeMultiSell();
    });

    this.rootEl.querySelectorAll('[data-inv-uid]').forEach((el) => {
      const source = el.dataset.invSource;
      const uid = el.dataset.invUid;
      el.addEventListener('click', () => {
        if (this.multiSellMode) {
          const key = `${source}:${uid}`;
          if (this.multiSellSet.has(key)) this.multiSellSet.delete(key);
          else this.multiSellSet.add(key);
          this.render();
          return;
        }
        this.selected = { source, uid };
        this.render();
      });
      el.addEventListener('dblclick', () => {
        if (this.multiSellMode) return;
        const list = source === 'stash' ? gameState.save.stash : gameState.save.runBag;
        const inst = list.find((i) => i.uid === uid);
        const def = inst ? getItemDef(inst.itemId) : null;
        if (def && def.slot) this._equipItem(source, uid);
        else this._moveItem(source, uid);
      });
    });

    this.rootEl.querySelector('[data-dock-unequip]')?.addEventListener('click', (e) => {
      this._unequipSlot(e.currentTarget.dataset.dockUnequip);
    });
    this.rootEl.querySelector('[data-dock-equip]')?.addEventListener('click', () => {
      if (this.selected) this._equipItem(this.selected.source, this.selected.uid);
    });
    this.rootEl.querySelector('[data-dock-move]')?.addEventListener('click', () => {
      if (this.selected) this._moveItem(this.selected.source, this.selected.uid);
    });
    this.rootEl.querySelector('[data-dock-salvage]')?.addEventListener('click', () => {
      if (this.selected) this._salvageItem(this.selected.source, this.selected.uid);
    });
    this.rootEl.querySelector('[data-dock-sell]')?.addEventListener('click', () => {
      if (this.selected) this._sellItem(this.selected.source, this.selected.uid);
    });

    this._bindStashDragDrop();
  }

  _bindStashDragDrop() {
    const clearHighlights = () => {
      this.rootEl.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
      this.rootEl.querySelectorAll('.dragging').forEach((el) => el.classList.remove('dragging'));
    };

    // Draggable items (Locker, Backpack, Equipped Rig)
    this.rootEl.querySelectorAll('[draggable="true"]').forEach((el) => {
      el.addEventListener('dragstart', (e) => {
        if (this.multiSellMode) {
          e.preventDefault();
          return;
        }
        this.hideTooltip();
        const source = el.dataset.dragSource;
        const uid = el.dataset.dragUid || null;
        const slotKey = el.dataset.dragSlot || null;
        this._dragPayload = { source, uid, slotKey };
        el.classList.add('dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', JSON.stringify(this._dragPayload));
        }
      });

      el.addEventListener('dragend', () => {
        this._dragPayload = null;
        clearHighlights();
      });
    });

    // Drop targets: panels (runBag, stash, equip) AND individual sockets (for reorder/stack or specific equip slot)
    const handleDropOnZone = (targetZone, targetIndex = null) => {
      const payload = this._dragPayload;
      if (!payload) return;
      this._dragPayload = null;
      clearHighlights();

      if (targetZone === 'equip') {
        if ((payload.source === 'stash' || payload.source === 'runBag') && payload.uid) {
          this._equipItem(payload.source, payload.uid);
          audio.pickup(false);
        }
        return;
      }

      if (targetZone === 'stash' || targetZone === 'runBag') {
        if (payload.source === 'equip' && payload.slotKey) {
          this._unequipSlot(payload.slotKey, targetZone);
          audio.pickup(false);
        } else if (payload.source === targetZone && payload.uid && targetIndex !== null) {
          this._reorderOrMergeInContainer(targetZone, payload.uid, targetIndex);
        } else if (payload.source !== targetZone && payload.uid) {
          this._moveItem(payload.source, payload.uid);
          audio.pickup(false);
        }
      }
    };

    // Individual grid sockets (allow dropping directly on a slot to reorder/stack OR move cross-container)
    this.rootEl.querySelectorAll('.inv-socket[data-drop-zone]').forEach((slotEl) => {
      slotEl.addEventListener('dragover', (e) => {
        if (!this._dragPayload) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        slotEl.classList.add('drag-over');
      });
      slotEl.addEventListener('dragleave', () => slotEl.classList.remove('drag-over'));
      slotEl.addEventListener('drop', (e) => {
        if (!this._dragPayload) return;
        e.preventDefault();
        e.stopPropagation();
        const zone = slotEl.dataset.dropZone;
        const idx = Number(slotEl.dataset.dropIndex);
        handleDropOnZone(zone, Number.isFinite(idx) ? idx : null);
      });
    });

    // Gear rig sockets
    this.rootEl.querySelectorAll('.gear-socket[data-drop-slot]').forEach((gearEl) => {
      gearEl.addEventListener('dragover', (e) => {
        if (!this._dragPayload) return;
        e.preventDefault();
        gearEl.classList.add('drag-over');
      });
      gearEl.addEventListener('dragleave', () => gearEl.classList.remove('drag-over'));
      gearEl.addEventListener('drop', (e) => {
        if (!this._dragPayload) return;
        e.preventDefault();
        e.stopPropagation();
        handleDropOnZone('equip');
      });
    });

    // Whole panel drop zones (so dropping ANYWHERE on the Backpack or Locker panel works smoothly!)
    this.rootEl.querySelectorAll('.storage-panel[data-drop-zone]').forEach((panelEl) => {
      panelEl.addEventListener('dragover', (e) => {
        if (!this._dragPayload) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        panelEl.classList.add('drag-over');
      });
      panelEl.addEventListener('dragleave', (e) => {
        if (!panelEl.contains(e.relatedTarget)) {
          panelEl.classList.remove('drag-over');
        }
      });
      panelEl.addEventListener('drop', (e) => {
        if (!this._dragPayload) return;
        e.preventDefault();
        handleDropOnZone(panelEl.dataset.dropZone, null);
      });
    });
  }

  _bindHoverTooltips() {
    const save = gameState.save;
    this.rootEl.querySelectorAll('[data-hover-source]').forEach((el) => {
      el.addEventListener('mouseenter', (e) => {
        const src = el.dataset.hoverSource;
        let inst = null;
        let isEq = false;
        if (src === 'equip') {
          inst = save.equipment[el.dataset.hoverSlot];
          isEq = true;
        } else {
          const list = src === 'stash' ? save.stash : save.runBag;
          inst = list.find((i) => i.uid === el.dataset.hoverUid);
        }
        if (!inst) return;
        const def = getItemDef(inst.itemId);
        if (!def) return;
        this.tooltipEl.innerHTML = buildTooltipHtml(inst, def, save.equipment, isEq);
        this.tooltipEl.classList.remove('hidden');
        this._positionTooltip(e);
      });
      el.addEventListener('mousemove', (e) => {
        if (!this.tooltipEl.classList.contains('hidden')) this._positionTooltip(e);
      });
      el.addEventListener('mouseleave', () => this.hideTooltip());
    });
  }
}
