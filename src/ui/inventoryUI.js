import { EQUIPMENT_SLOTS, RARITY_META } from '../core/config.js';
import { gameState, getItemDef, computeEquipStatDelta } from '../core/gameState.js';
import { getItemIconDataUrl, getSlotSilhouetteSvg } from '../core/itemIcons.js';
import { audio } from '../core/audio.js';
import {
  canSalvageItem,
  getSalvageYield,
  formatSalvageYieldShort,
  salvageItemFromContainer,
  salvageMultipleFromContainer,
  MERCHANT_SKILLS,
} from '../systems/phase2System.js';
import { formatItemStatsPills } from './baseUI.js';

export function renderInRunInventoryModal(modalEl, run, engine, onClose) {
  modalEl.className = 'modal-box wide';
  let selectedUid = null;
  let multiSalvageMode = false;
  const multiSalvageSet = new Set();
  let noticeText = '';
  let dragPayload = null;

  const getMultiSummary = () => {
    const skills = gameState.save?.unlockedSkills || [];
    let count = 0;
    const totals = new Map();
    for (const uid of multiSalvageSet) {
      const inst = run.runBag.find((i) => i.uid === uid);
      if (!inst) continue;
      const def = getItemDef(inst.itemId);
      if (!canSalvageItem(def)) continue;
      count += 1;
      for (const y of getSalvageYield(inst, def, skills)) {
        totals.set(y.itemId, (totals.get(y.itemId) || 0) + y.qty);
      }
    }
    const yields = [...totals.entries()].map(([itemId, qty]) => ({ itemId, qty }));
    return { count, summaryText: formatSalvageYieldShort(yields) };
  };

  const draw = () => {
    const selectedInst = run.runBag.find((i) => i.uid === selectedUid) || null;
    const selectedDef = selectedInst ? getItemDef(selectedInst.itemId) : null;
    const selectedMeta = selectedDef ? RARITY_META[selectedDef.tier] || RARITY_META.common : null;
    const selectedPills = selectedDef ? formatItemStatsPills(selectedDef) : [];
    const selectedDiffs =
      selectedInst && selectedDef && selectedDef.slot
        ? computeEquipStatDelta(run.player.equipment, selectedInst)
        : [];
    const canSalvage = selectedInst && selectedDef && canSalvageItem(selectedDef);
    const salvageYields = canSalvage
      ? getSalvageYield(selectedInst, selectedDef, gameState.save?.unlockedSkills || [])
      : [];
    const salvagePreview = formatSalvageYieldShort(salvageYields);
    const multiSum = multiSalvageMode ? getMultiSummary() : null;

    const eqHtml = EQUIPMENT_SLOTS.map((slot) => {
      const inst = run.player.equipment[slot.key];
      const def = inst ? getItemDef(inst.itemId) : null;
      const meta = def ? RARITY_META[def.tier] : null;
      return `
        <div class="gear-socket ${slot.key === 'specialCharm' ? 'special-socket' : ''} ${def ? 'filled' : 'empty'}"
             style="${meta ? `--rarity:${meta.color}; --rarity-bg:${meta.bg};` : ''}"
             data-run-drop-equip="${slot.key}"
             ${def ? `draggable="true" data-run-drag-slot="${slot.key}"` : ''}
             title="${def ? `${def.name}${inst.enhanceLevel ? ` +${inst.enhanceLevel}` : ''} — ${def.description}` : slot.label}">
          ${
            def
              ? `<img class="socket-icon" src="${getItemIconDataUrl(def)}" alt="${def.name}" draggable="false" />
                 ${inst.enhanceLevel ? `<span class="socket-enh">+${inst.enhanceLevel}</span>` : ''}
                 <span class="socket-rarity-dot"></span>`
              : `<div class="socket-silhouette">${getSlotSilhouetteSvg(slot.key)}</div>`
          }
          <span class="socket-tag">${slot.short}</span>
        </div>
      `;
    }).join('');

    let socketsHtml = '';
    for (let i = 0; i < run.runBagCapacity; i++) {
      const inst = run.runBag[i];
      if (!inst) {
        socketsHtml += `<div class="inv-socket empty-socket" data-run-drop-idx="${i}"></div>`;
        continue;
      }
      const def = getItemDef(inst.itemId);
      if (!def) {
        socketsHtml += `<div class="inv-socket empty-socket" data-run-drop-idx="${i}"></div>`;
        continue;
      }
      const meta = RARITY_META[def.tier] || RARITY_META.common;
      const isSel = !multiSalvageMode && inst.uid === selectedUid;
      const isChecked = multiSalvageMode && multiSalvageSet.has(inst.uid);
      const isSalv = canSalvageItem(def);
      socketsHtml += `
        <div class="inv-socket filled-socket ${isSel ? 'selected' : ''} ${isChecked ? 'multi-sell-checked' : ''}"
             style="--rarity:${meta.color}; --rarity-bg:${meta.bg}; ${multiSalvageMode && !isSalv ? 'opacity:0.45;' : ''}"
             draggable="${multiSalvageMode ? 'false' : 'true'}"
             data-run-uid="${inst.uid}"
             data-run-drop-idx="${i}"
             title="${def.name}${inst.enhanceLevel ? ` +${inst.enhanceLevel}` : ''} (${meta.label})">
          <img class="socket-icon" src="${getItemIconDataUrl(def)}" alt="${def.name}" draggable="false" />
          ${inst.enhanceLevel ? `<span class="socket-enh">+${inst.enhanceLevel}</span>` : ''}
          ${isChecked ? `<span class="socket-check">✓</span>` : ''}
          ${inst.qty > 1 ? `<span class="socket-qty">x${inst.qty}</span>` : ''}
          <span class="socket-rarity-bar"></span>
        </div>
      `;
    }

    let bottomBarHtml = '';
    if (multiSalvageMode) {
      bottomBarHtml = `
        <div style="flex:1;">
          <strong style="color:var(--amber); font-size:13px;">🔧 โหมดย่อยหลายชิ้นในกระเป๋า (MULTI-SALVAGE)</strong>
          <div class="muted" style="font-size:11px; margin-top:2px;">
            คลิกเลือกไอเทมหลาย ๆ ชิ้นเพื่อย่อยเป็นเศษเหล็ก/เศษขยะพร้อมกัน · เลือกแล้ว <strong>${multiSum.count}</strong> ชิ้น
            ${multiSum.count > 0 ? `→ <strong style="color:var(--amber);">${multiSum.summaryText}</strong>` : ''}
          </div>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap; justify-content:flex-end;">
          <button class="btn small" id="run-ms-gear">เลือกอุปกรณ์ Com/Unc</button>
          <button class="btn small" id="run-ms-clear">ล้างที่เลือก</button>
          <button class="btn salvage-btn small" id="run-ms-confirm" ${multiSum.count === 0 ? 'disabled' : ''}>🔧 ย่อย ${multiSum.count} ชิ้น</button>
          <button class="btn danger small" id="run-toggle-ms">ปิดโหมดย่อย</button>
        </div>
      `;
    } else if (selectedDef) {
      bottomBarHtml = `
        <div style="flex:1;">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <strong style="color:${selectedMeta.color};">${selectedDef.name}${selectedInst.enhanceLevel ? ` +${selectedInst.enhanceLevel}` : ''}${selectedInst.qty > 1 ? ` ×${selectedInst.qty}` : ''}</strong>
            ${selectedDiffs
              .map(
                (d) => `<span class="stat-delta-pill ${d.delta > 0 ? 'up' : 'down'}">${d.label} ${d.deltaStr} ${d.delta > 0 ? '▲' : '▼'}</span>`
              )
              .join('')}
          </div>
          <div class="dock-pills" style="margin:4px 0;">
            ${selectedPills.map((p) => `<span class="stat-pill">${p}</span>`).join('')}
          </div>
          <div class="muted" style="font-size:11px;">${selectedDef.description}</div>
        </div>
        <div style="display:flex; gap:6px; flex-shrink:0; flex-wrap:wrap; justify-content:flex-end;">
          ${selectedDef.category === 'consumable' ? `<button class="btn success small" id="run-use">Use</button>` : ''}
          ${selectedDef.slot ? `<button class="btn primary small" id="run-equip">Equip</button>` : ''}
          ${canSalvage ? `<button class="btn salvage-btn small" id="run-salvage" title="ย่อยเป็น ${salvagePreview}">🔧 ย่อย (${salvagePreview})</button>` : ''}
          <button class="btn danger small" id="run-drop">Drop</button>
        </div>
      `;
    } else {
      bottomBarHtml = `
        <span class="muted" style="font-size:11px;">
          ${noticeText ? `<strong style="color:var(--amber);">${noticeText}</strong> · ` : ''}
          คลิกหรือลากวางไอเทมเพื่อสวมใส่/สลับช่อง หรือกด <b>🔧 ย่อยหลายชิ้น</b> เพื่อย่อยอุปกรณ์ส่วนเกินเป็นเศษเหล็ก
        </span>
      `;
    }

    const ownedSkillIds = new Set(gameState.save?.unlockedSkills || []);
    const learnedSkills = MERCHANT_SKILLS.filter((s) => ownedSkillIds.has(s.id));
    const skillsStripHtml =
      learnedSkills.length === 0
        ? `<div class="muted" style="font-size:10px; line-height:1.35;">ยังไม่มีสกิลในตัว (ซื้อได้ที่พ่อค้า $ SHOP ในแมพ · กด [K] เพื่อดูทั้งหมด)</div>`
        : learnedSkills
            .map(
              (sk) => `
              <div style="padding:4px 6px; background:rgba(74,222,128,0.1); border:1px solid rgba(74,222,128,0.45); font-size:10px; margin-bottom:4px;" title="${sk.description}">
                <strong style="color:var(--green);">✓ ${sk.name}</strong>
                <div class="muted" style="font-size:9px;">${sk.tag}</div>
              </div>
            `
            )
            .join('');

    modalEl.innerHTML = `
      <div class="modal-header">
        <h2>TACTICAL FIELD PACK (PAUSED)</h2>
        <button class="btn small" id="inv-close">Resume [Tab]</button>
      </div>
      <div class="modal-body" style="display:grid; grid-template-columns: 230px 1fr; gap:16px;">
        <div id="run-rig-dropzone">
          <strong style="color:var(--amber); display:block; margin-bottom:8px; font-size:11px;">EQUIPPED RIG (DRAG TO EQUIP)</strong>
          <div style="display:grid; grid-template-columns:repeat(2, 64px); gap:8px; justify-content:center;">${eqHtml}</div>
          <div style="margin-top:12px; border-top:1px solid var(--border); padding-top:8px;">
            <strong style="color:var(--cyan); display:block; margin-bottom:6px; font-size:11px;">⚡ ACTIVE SKILLS (${learnedSkills.length}/${MERCHANT_SKILLS.length}) [K]</strong>
            ${skillsStripHtml}
          </div>
        </div>
        <div style="display:flex; flex-direction:column; gap:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <strong style="color:var(--blue); font-size:11px;">FIELD BACKPACK (${run.runBag.length}/${run.runBagCapacity}) — UNEXTRACTED</strong>
            <button class="btn small ${multiSalvageMode ? 'salvage-btn' : ''}" id="run-toggle-ms-top">
              ${multiSalvageMode ? '✓ โหมดย่อยหลายชิ้น' : '🔧 ย่อยหลายชิ้น'}
            </button>
          </div>
          <div class="backpack-surface" id="run-bag-dropzone" style="min-height:220px;">
            <div class="backpack-watermark" aria-hidden="true"></div>
            <div class="socket-grid backpack-grid">${socketsHtml}</div>
          </div>
          <div class="hud-panel" style="min-height:88px; display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
            ${bottomBarHtml}
          </div>
        </div>
      </div>
    `;

    modalEl.querySelector('#inv-close').addEventListener('click', onClose);

    const equipFromRunBag = (uid) => {
      const idx = run.runBag.findIndex((i) => i.uid === uid);
      if (idx === -1) return;
      const inst = run.runBag[idx];
      const def = getItemDef(inst.itemId);
      if (!def || !def.slot) return;
      const prev = run.player.equipment[def.slot];
      run.player.equipment[def.slot] = inst;
      run.runBag.splice(idx, 1);
      if (prev) run.runBag.push(prev);
      run.player.refreshStats(true);
      selectedUid = null;
      draw();
    };

    const unequipToRunBag = (slotKey) => {
      const inst = run.player.equipment[slotKey];
      if (!inst || run.runBag.length >= run.runBagCapacity) return;
      run.runBag.push(inst);
      run.player.equipment[slotKey] = null;
      run.player.refreshStats(true);
      draw();
    };

    const reorderRunBag = (fromUid, toIdx) => {
      const fromIdx = run.runBag.findIndex((i) => i.uid === fromUid);
      if (fromIdx === -1) return;
      const clamped = Math.max(0, Math.min(run.runBag.length - 1, toIdx));
      if (fromIdx === clamped) return;
      const [moved] = run.runBag.splice(fromIdx, 1);
      run.runBag.splice(clamped, 0, moved);
      draw();
    };

    modalEl.querySelectorAll('#run-toggle-ms-top, #run-toggle-ms').forEach((btn) => {
      btn.addEventListener('click', () => {
        multiSalvageMode = !multiSalvageMode;
        if (!multiSalvageMode) multiSalvageSet.clear();
        draw();
      });
    });

    modalEl.querySelector('#run-ms-gear')?.addEventListener('click', () => {
      for (const inst of run.runBag) {
        const def = getItemDef(inst.itemId);
        if (def && def.slot && (def.tier === 'common' || def.tier === 'uncommon') && canSalvageItem(def)) {
          multiSalvageSet.add(inst.uid);
        }
      }
      draw();
    });

    modalEl.querySelector('#run-ms-clear')?.addEventListener('click', () => {
      multiSalvageSet.clear();
      draw();
    });

    modalEl.querySelector('#run-ms-confirm')?.addEventListener('click', () => {
      const res = salvageMultipleFromContainer(run.runBag, run.runBagCapacity, multiSalvageSet, {
        unlockedSkills: gameState.save?.unlockedSkills || [],
      });
      if (res.ok) {
        audio.clang();
        const gainedText = formatSalvageYieldShort(res.gained);
        noticeText = `🔧 ย่อย ${res.salvagedCount} ชิ้น → ${gainedText}`;
        run.particles.floatText(run.player.x, run.player.y - 30, `ย่อย ${res.salvagedCount} ชิ้น → ${gainedText}`, '#fbbf24', 12);
      }
      multiSalvageSet.clear();
      selectedUid = null;
      draw();
    });

    modalEl.querySelectorAll('[data-run-uid]').forEach((el) => {
      el.addEventListener('click', () => {
        const uid = el.dataset.runUid;
        if (multiSalvageMode) {
          const inst = run.runBag.find((i) => i.uid === uid);
          const def = inst ? getItemDef(inst.itemId) : null;
          if (!canSalvageItem(def)) return;
          if (multiSalvageSet.has(uid)) multiSalvageSet.delete(uid);
          else multiSalvageSet.add(uid);
          draw();
          return;
        }
        selectedUid = uid;
        draw();
      });
      el.addEventListener('dblclick', () => {
        if (multiSalvageMode) return;
        const inst = run.runBag.find((i) => i.uid === el.dataset.runUid);
        const def = inst ? getItemDef(inst.itemId) : null;
        if (!def) return;
        if (def.category === 'consumable') {
          engine.consumeBagItemByUid(inst.uid);
          draw();
        } else if (def.slot) {
          equipFromRunBag(inst.uid);
        }
      });

      // Drag from Field Backpack
      el.addEventListener('dragstart', (e) => {
        if (multiSalvageMode) {
          e.preventDefault();
          return;
        }
        dragPayload = { source: 'runBag', uid: el.dataset.runUid };
        el.classList.add('dragging');
      });
      el.addEventListener('dragend', () => {
        dragPayload = null;
        modalEl.querySelectorAll('.drag-over, .dragging').forEach((n) => n.classList.remove('drag-over', 'dragging'));
      });
    });

    // Drag from Equipped Rig
    modalEl.querySelectorAll('[data-run-drag-slot]').forEach((el) => {
      el.addEventListener('dragstart', () => {
        dragPayload = { source: 'equip', slotKey: el.dataset.runDragSlot };
        el.classList.add('dragging');
      });
      el.addEventListener('dragend', () => {
        dragPayload = null;
        modalEl.querySelectorAll('.drag-over, .dragging').forEach((n) => n.classList.remove('drag-over', 'dragging'));
      });
    });

    // Drop on Equipped Rig to Equip
    const rigZone = modalEl.querySelector('#run-rig-dropzone');
    if (rigZone) {
      rigZone.addEventListener('dragover', (e) => {
        if (dragPayload?.source === 'runBag') {
          e.preventDefault();
          rigZone.classList.add('drag-over');
        }
      });
      rigZone.addEventListener('dragleave', () => rigZone.classList.remove('drag-over'));
      rigZone.addEventListener('drop', (e) => {
        if (dragPayload?.source === 'runBag') {
          e.preventDefault();
          const uid = dragPayload.uid;
          dragPayload = null;
          equipFromRunBag(uid);
        }
      });
    }

    // Drop on Backpack slots / surface to Unequip or Reorder
    modalEl.querySelectorAll('[data-run-drop-idx]').forEach((slotEl) => {
      slotEl.addEventListener('dragover', (e) => {
        if (!dragPayload) return;
        e.preventDefault();
        slotEl.classList.add('drag-over');
      });
      slotEl.addEventListener('dragleave', () => slotEl.classList.remove('drag-over'));
      slotEl.addEventListener('drop', (e) => {
        if (!dragPayload) return;
        e.preventDefault();
        e.stopPropagation();
        const p = dragPayload;
        dragPayload = null;
        if (p.source === 'equip') unequipToRunBag(p.slotKey);
        else if (p.source === 'runBag') reorderRunBag(p.uid, Number(slotEl.dataset.runDropIdx));
      });
    });

    const bagZone = modalEl.querySelector('#run-bag-dropzone');
    if (bagZone) {
      bagZone.addEventListener('dragover', (e) => {
        if (dragPayload?.source === 'equip') {
          e.preventDefault();
          bagZone.classList.add('drag-over');
        }
      });
      bagZone.addEventListener('dragleave', () => bagZone.classList.remove('drag-over'));
      bagZone.addEventListener('drop', (e) => {
        if (dragPayload?.source === 'equip') {
          e.preventDefault();
          const sk = dragPayload.slotKey;
          dragPayload = null;
          unequipToRunBag(sk);
        }
      });
    }

    modalEl.querySelector('#run-use')?.addEventListener('click', () => {
      if (selectedUid) engine.consumeBagItemByUid(selectedUid);
      draw();
    });
    modalEl.querySelector('#run-equip')?.addEventListener('click', () => {
      if (selectedUid) equipFromRunBag(selectedUid);
    });
    modalEl.querySelector('#run-salvage')?.addEventListener('click', () => {
      if (!selectedUid) return;
      const res = salvageItemFromContainer(run.runBag, run.runBagCapacity, selectedUid, {
        unlockedSkills: gameState.save?.unlockedSkills || [],
      });
      if (res.ok) {
        audio.clang();
        const gainedText = formatSalvageYieldShort(res.gained);
        noticeText = `🔧 ย่อย ${res.itemName} → ${gainedText}`;
        run.particles.floatText(run.player.x, run.player.y - 30, `ย่อยได้ ${gainedText}`, '#fbbf24', 12);
        selectedUid = null;
        draw();
      }
    });
    modalEl.querySelector('#run-drop')?.addEventListener('click', () => {
      const idx = run.runBag.findIndex((i) => i.uid === selectedUid);
      if (idx !== -1) {
        run.runBag.splice(idx, 1);
        selectedUid = null;
        draw();
      }
    });
  };

  draw();
}
