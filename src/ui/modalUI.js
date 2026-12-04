import { RARITY_META } from '../core/config.js';
import { gameState, persistSave, getItemDef, addItemToContainer } from '../core/gameState.js';
import { audio } from '../core/audio.js';
import { MERCHANT_SKILLS, MERCHANT_FIELD_SUPPLIES } from '../systems/phase2System.js';

export class ModalUI {
  constructor() {
    this.backdrop = document.getElementById('modal-backdrop');
    this.container = document.getElementById('modal-container');
    this.isOpen = false;
    this.currentKind = null;
  }

  open(kind) {
    this.isOpen = true;
    this.currentKind = kind;
    this.backdrop.classList.remove('hidden');
  }

  close() {
    this.isOpen = false;
    this.currentKind = null;
    this.backdrop.classList.add('hidden');
    this.container.innerHTML = '';
  }

  showExtractionChoice(portal, run, onExtract, onPushForward, onCancel) {
    this.open('extraction');
    this.container.className = 'modal-box success';
    const targetMb = run.zoneDef.minibossesForMapBoss || 12;
    const delaySec = Math.round(run.spawnSystem?.nextBossDelaySec || 30);
    const nextIsMapBoss = run.minibossesDefeated >= targetMb;
    const isMapBossPortal = Boolean(portal.fromMapBoss);

    const pushDesc = isMapBossPortal
      ? `Remain in the wasteland to keep scavenging. The <b>Sovereign Extraction Portal</b> remains open until you are ready to extract.`
      : nextIsMapBoss
      ? `<b>The Extraction Portal will disappear!</b> A <b>${delaySec}s countdown</b> will begin before the <b>Map Boss</b> awakens. Warning: dying permanently loses everything equipped and carried!`
      : `<b>The Extraction Portal will disappear!</b> A <b>${delaySec}s countdown</b> will begin before the next <b>Miniboss</b> spawns. Warning: dying permanently loses everything equipped and carried!`;

    const pushBtnLabel = isMapBossPortal
      ? 'KEEP SCAVENGING'
      : nextIsMapBoss
      ? `PUSH FORWARD (${delaySec}s → MAP BOSS)`
      : `PUSH FORWARD (${delaySec}s → NEXT BOSS)`;

    this.container.innerHTML = `
      <div class="modal-header">
        <h2 style="color:var(--cyan);">EXTRACTION PORTAL STABILIZED</h2>
        <span class="badge live">${isMapBossPortal ? 'MAP BOSS RIFT' : 'MINIBOSS RIFT'}</span>
      </div>
      <div class="modal-body">
        <div>Opened by defeating <strong>${portal.sourceName}</strong>.</div>
        <div style="margin-top:6px; color:var(--muted);">
          Miniboss Progress: <strong style="color:var(--amber);">${run.minibossesDefeated} / ${targetMb}</strong> ·
          Unextracted Banknotes: <strong style="color:var(--green);">฿ ${run.banknotesEarned}</strong> ·
          Run Bag Items: <strong>${run.runBag.length}</strong>
        </div>

        <div class="choice-grid">
          <div class="choice-card extract">
            <div>
              <strong style="color:var(--cyan); font-size:14px;">EXTRACT TO SAFE HOUSE</strong>
              <p style="color:var(--muted); margin:6px 0 0 0;">
                Return safely to Base with all collected Banknotes, SoulGems, Run Bag loot, and equipped gear. Everything transfers to your persistent Home Stash.
              </p>
            </div>
            <button class="btn success" id="btn-choice-extract">EXTRACT NOW (SAFE)</button>
          </div>

          <div class="choice-card push">
            <div>
              <strong style="color:var(--amber); font-size:14px;">PUSH FORWARD</strong>
              <p style="color:var(--muted); margin:6px 0 0 0;">
                ${pushDesc}
              </p>
            </div>
            <button class="btn primary" id="btn-choice-push">${pushBtnLabel}</button>
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <span class="muted" style="font-size:11px; margin-right:auto;">Need to pick up drops first? Step back without closing the portal.</span>
        <button class="btn" id="btn-choice-cancel">Loot First [Esc]</button>
      </div>
    `;

    this.container.querySelector('#btn-choice-extract').addEventListener('click', () => {
      this.close();
      onExtract();
    });

    this.container.querySelector('#btn-choice-push').addEventListener('click', () => {
      this.close();
      onPushForward();
    });

    this.container.querySelector('#btn-choice-cancel').addEventListener('click', () => {
      portal.interactCooldown = 0.6;
      this.close();
      if (onCancel) onCancel();
    });
  }

  showRunSummary(summary, onReturnBase) {
    this.open('summary');
    const extracted = summary.outcome === 'extracted';
    this.container.className = `modal-box ${extracted ? 'success' : 'danger'}`;

    const listRows = extracted
      ? summary.lootCollected.length === 0
        ? `<div class="muted">No items looted during this run.</div>`
        : summary.lootCollected
            .map((it) => {
              const meta = RARITY_META[it.tier] || RARITY_META.common;
              return `<div class="summary-row"><span style="color:${meta.color};">${it.name}</span><span>x${it.qty}</span></div>`;
            })
            .join('')
      : summary.lostItems.length === 0
      ? `<div class="muted">No gear was carried.</div>`
      : summary.lostItems
          .map((it) => {
            const meta = RARITY_META[it.tier] || RARITY_META.common;
            return `<div class="summary-row"><span style="color:${meta.color};">${it.name} (${it.source})</span><span style="color:var(--crimson);">LOST x${it.qty}</span></div>`;
          })
          .join('');

    this.container.innerHTML = `
      <div class="modal-header">
        <h2 style="color:${extracted ? 'var(--cyan)' : 'var(--crimson)'};">
          ${extracted ? 'EXTRACTION SUCCESSFUL' : 'SIGNAL LOST — SURVIVOR KILLED'}
        </h2>
        <span class="badge">${summary.zoneName} · ${summary.difficulty}</span>
      </div>
      <div class="modal-body">
        <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:8px; margin-bottom:12px;">
          <div class="hud-panel">Time: <strong>${summary.durationSec}s</strong></div>
          <div class="hud-panel">Monsters: <strong>${summary.monstersSlain}</strong></div>
          <div class="hud-panel">Minibosses: <strong style="color:var(--amber);">${summary.minibossesDefeated}</strong></div>
        </div>

        ${
          extracted
            ? `<div style="color:var(--green); font-weight:bold;">
                Banked +฿ ${summary.banknotesEarned} Banknotes ${summary.soulGemsEarned ? `· +◆ ${summary.soulGemsEarned} SoulGem!` : ''}
              </div>
              <div class="muted" style="margin-top:4px;">
                Extracted items were transferred safely into your Home Stash${summary.overflowCount ? ` (${summary.overflowCount} overflow stacks kept in Run Bag)` : ''}.
              </div>
              <div style="margin-top:10px; font-weight:bold;">LOOT HAUL:</div>`
            : `<div style="color:#fda4af; font-weight:bold;">
                ${summary.reason}. Lost ฿ ${summary.banknotesLost} unextracted Banknotes and all equipped & carried gear.
              </div>
              ${
                summary.emergencyKitGranted
                  ? `<div style="margin-top:6px; color:var(--amber);">Base Emergency Protocol granted a Scrap Iron Pipe & 2 Stale Rations so you can deploy again.</div>`
                  : `<div class="muted" style="margin-top:4px;">Everything stored in your Home Stash remains untouched.</div>`
              }
              <div style="margin-top:10px; font-weight:bold; color:var(--crimson);">PERMANENTLY LOST ITEMS:</div>`
        }

        <div class="summary-list">${listRows}</div>
      </div>
      <div class="modal-footer">
        <button class="btn primary" id="btn-return-base">
          ${extracted ? 'OPEN VAULT LOCKER & BACKPACK ▶' : 'RETURN TO CHARACTER LOBBY ▶'}
        </button>
      </div>
    `;

    this.container.querySelector('#btn-return-base').addEventListener('click', () => {
      this.close();
      onReturnBase();
    });
  }

  showPauseMenu(onResume, onAbandon, zoneName = 'WASTELAND') {
    this.open('pause');
    this.container.className = 'modal-box';
    const muted = Boolean(gameState.account?.settings?.muted);

    this.container.innerHTML = `
      <div class="modal-header">
        <h2>RUN PAUSED</h2>
        <span class="badge">${zoneName.toUpperCase()}</span>
      </div>
      <div class="modal-body">
        <p style="margin-top:0;">Wasteland simulation paused. To keep your carried gear and loot, defeat a Miniboss or Map Boss and extract through an <b>Extraction Portal</b>.</p>
        <div class="risk-note">
          <b>ABANDON WARNING:</b> Aborting a run without an Extraction Portal counts as <b>DEATH</b> and permanently forfeits all equipped & Run Bag items!
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn" id="pause-mute">${muted ? 'Unmute Audio' : 'Mute Audio'}</button>
        <button class="btn danger" id="pause-abandon">Abandon Run (Lose Gear)</button>
        <button class="btn primary" id="pause-resume">Resume [Esc]</button>
      </div>
    `;

    this.container.querySelector('#pause-resume').addEventListener('click', () => {
      this.close();
      onResume();
    });

    this.container.querySelector('#pause-mute').addEventListener('click', () => {
      gameState.account.settings.muted = !gameState.account.settings.muted;
      audio.setMuted(gameState.account.settings.muted);
      persistSave();
      this.showPauseMenu(onResume, onAbandon);
    });

    this.container.querySelector('#pause-abandon').addEventListener('click', () => {
      this.close();
      onAbandon();
    });
  }

  showMockSoulGemShop(onUpdated) {
    this.open('shop');
    this.container.className = 'modal-box';

    const draw = () => {
      const save = gameState.save;
      this.container.innerHTML = `
        <div class="modal-header">
          <h2 style="color:var(--soulgem);">SOULGEM (GEMSOUL) MOCK SHOP</h2>
          <span class="badge">LOCAL TEST TRANSACTION</span>
        </div>
        <div class="modal-body">
          <p style="margin-top:0;">
            Ultra-rare premium currency (<b>0.001%</b> Map Boss / <b>0.00015%</b> Miniboss drop rate).<br/>
            Rate: <strong>1 SoulGem = $2.00 USD</strong> (100% local mock transaction — no real money charged).
          </p>
          <div style="display:flex; justify-content:space-between; padding:8px 10px; background:#14110f; border:1px solid var(--border); margin-bottom:12px;">
            <span>Current Balance: <strong style="color:var(--soulgem);">◆ ${save.currencies.soulGems} SoulGems</strong></span>
            <span class="muted">Mock Spent: $${save.stats.mockShopSpentUsd.toFixed(2)} USD</span>
          </div>
          <div class="choice-grid">
            <div class="choice-card">
              <div>
                <strong style="color:var(--soulgem);">1 × SoulGem</strong>
                <div class="muted">$2.00 USD (Mock)</div>
              </div>
              <button class="btn violet" data-buy="1" data-usd="2">Mock Buy ($2)</button>
            </div>
            <div class="choice-card">
              <div>
                <strong style="color:var(--soulgem);">5 × SoulGems</strong>
                <div class="muted">$10.00 USD (Mock)</div>
              </div>
              <button class="btn violet" data-buy="5" data-usd="10">Mock Buy ($10)</button>
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn primary" id="shop-close">Close</button>
        </div>
      `;

      this.container.querySelector('#shop-close').addEventListener('click', () => {
        this.close();
      });

      this.container.querySelectorAll('[data-buy]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const qty = Number(btn.dataset.buy);
          const usd = Number(btn.dataset.usd);
          save.currencies.soulGems += qty;
          save.stats.mockShopSpentUsd += usd;
          persistSave();
          audio.pickup(true);
          onUpdated();
          draw();
        });
      });
    };

    draw();
  }

  showMerchantModal(merchantObj, run, onClose) {
    this.open('merchant');
    this.container.className = 'modal-box wide success';
    let feedback = '';
    const qtyMap = new Map();

    const draw = () => {
      const save = gameState.save;
      const owned = new Set(save.unlockedSkills || []);
      const carriedBn = run.banknotesEarned;

      const skillsHtml = MERCHANT_SKILLS.map((sk) => {
        const has = owned.has(sk.id);
        const canBuy = !has && carriedBn >= sk.cost;
        return `
          <div class="p2-card">
            <div style="display:flex; justify-content:space-between; gap:6px; align-items:center;">
              <strong style="color:${has ? 'var(--green)' : 'var(--amber)'}; font-size:12px;">${has ? '✓ ' : ''}${sk.name}</strong>
              <span class="badge ${has ? 'live' : 'phase2'}">${sk.tag}</span>
            </div>
            <div class="muted" style="font-size:11px; line-height:1.35;">${sk.description}</div>
            <button class="btn ${canBuy ? 'success' : ''} small" data-buy-skill="${sk.id}" ${canBuy ? '' : 'disabled'}>
              ${has ? 'UNLOCKED (PERMANENT)' : `LEARN SKILL (฿ ${sk.cost.toLocaleString()})`}
            </button>
          </div>
        `;
      }).join('');

      const suppliesHtml = MERCHANT_FIELD_SUPPLIES.map((s) => {
        const def = getItemDef(s.itemId);
        if (!def) return '';
        const q = Math.max(1, Math.min(20, qtyMap.get(s.itemId) || 1));
        const totalCost = s.cost * q;
        const canBuy = carriedBn >= totalCost;
        return `
          <div class="p2-card">
            <div style="display:flex; justify-content:space-between; gap:6px; align-items:center;">
              <strong style="color:#e7e2da; font-size:12px;">${def.name}</strong>
              <span class="badge">฿${s.cost.toLocaleString()}/ชิ้น</span>
            </div>
            <div class="muted" style="font-size:10px;">${def.description}</div>
            <div class="qty-stepper">
              <span class="muted" style="font-size:10px;">จำนวน:</span>
              <button class="btn small qty-btn" data-m-dec="${s.itemId}">−</button>
              <input class="qty-input" type="number" min="1" max="20" value="${q}" data-m-input="${s.itemId}" />
              <button class="btn small qty-btn" data-m-inc="${s.itemId}">+</button>
              <button class="btn small qty-chip" data-m-set="${s.itemId}" data-q="1">×1</button>
              <button class="btn small qty-chip" data-m-set="${s.itemId}" data-q="3">×3</button>
              <button class="btn small qty-chip" data-m-set="${s.itemId}" data-q="5">×5</button>
            </div>
            <button class="btn ${canBuy ? 'primary' : ''} small" data-buy-field="${s.itemId}" ${canBuy ? '' : 'disabled'}>
              BUY ×${q} → FIELD PACK (฿ ${totalCost.toLocaleString()})
            </button>
          </div>
        `;
      }).join('');

      this.container.innerHTML = `
        <div class="modal-header">
          <h2 style="color:var(--green);">$ ${(merchantObj?.name || 'WASTELAND MERCHANT').toUpperCase()}</h2>
          <span class="badge live">CARRIED: ฿ ${carriedBn.toLocaleString()}</span>
        </div>
        <div class="modal-body">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; gap:10px;">
            <span class="muted" style="font-size:11px;">Spend Banknotes collected during this run on <b>permanent Skills</b> or emergency supplies.</span>
            ${feedback ? `<span style="color:var(--cyan); font-size:11px; font-weight:bold;">${feedback}</span>` : ''}
          </div>
          <div style="font-size:11px; color:var(--amber); font-weight:bold; margin-bottom:6px;">PERMANENT SURVIVOR SKILLS (KEPT EVEN AFTER DEATH)</div>
          <div class="p2-grid" style="margin-bottom:14px;">${skillsHtml}</div>
          <div style="font-size:11px; color:var(--cyan); font-weight:bold; margin-bottom:6px;">EMERGENCY FIELD SUPPLIES (RUN BAG: ${run.runBag.length}/${run.runBagCapacity})</div>
          <div class="p2-grid">${suppliesHtml}</div>
        </div>
        <div class="modal-footer">
          <button class="btn primary" id="merchant-close">Leave Stall [Esc]</button>
        </div>
      `;

      this.container.querySelector('#merchant-close').addEventListener('click', () => {
        this.close();
        onClose();
      });

      this.container.querySelectorAll('[data-m-dec]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.mDec;
          qtyMap.set(id, Math.max(1, (qtyMap.get(id) || 1) - 1));
          draw();
        });
      });
      this.container.querySelectorAll('[data-m-inc]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.mInc;
          qtyMap.set(id, Math.min(20, (qtyMap.get(id) || 1) + 1));
          draw();
        });
      });
      this.container.querySelectorAll('[data-m-set]').forEach((btn) => {
        btn.addEventListener('click', () => {
          qtyMap.set(btn.dataset.mSet, Math.max(1, Math.min(20, Number(btn.dataset.q) || 1)));
          draw();
        });
      });
      this.container.querySelectorAll('[data-m-input]').forEach((inp) => {
        inp.addEventListener('change', () => {
          qtyMap.set(inp.dataset.mInput, Math.max(1, Math.min(20, Math.floor(Number(inp.value) || 1))));
          draw();
        });
      });

      this.container.querySelectorAll('[data-buy-skill]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const sk = MERCHANT_SKILLS.find((s) => s.id === btn.dataset.buySkill);
          if (!sk || owned.has(sk.id) || run.banknotesEarned < sk.cost) return;
          run.banknotesEarned -= sk.cost;
          if (!Array.isArray(save.unlockedSkills)) save.unlockedSkills = [];
          save.unlockedSkills.push(sk.id);
          persistSave();
          run.player.refreshStats(true);
          audio.pickup(true);
          feedback = `✓ Learned ${sk.name}!`;
          draw();
        });
      });

      this.container.querySelectorAll('[data-buy-field]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const entry = MERCHANT_FIELD_SUPPLIES.find((e) => e.itemId === btn.dataset.buyField);
          const q = Math.max(1, Math.min(20, qtyMap.get(btn.dataset.buyField) || 1));
          const totalCost = entry ? entry.cost * q : 0;
          if (!entry || run.banknotesEarned < totalCost) return;
          const totalQty = entry.qty * q;
          const simBag = run.runBag.map((it) => ({ ...it }));
          const canFit = addItemToContainer(simBag, run.runBagCapacity, entry.itemId, totalQty);
          if (!canFit) {
            feedback = '⚠ Field Backpack does not have enough space!';
            draw();
            return;
          }
          addItemToContainer(run.runBag, run.runBagCapacity, entry.itemId, totalQty);
          run.banknotesEarned -= totalCost;
          audio.pickup(false);
          const def = getItemDef(entry.itemId);
          feedback = `✓ Bought ${def?.name || entry.itemId} ×${totalQty} (-฿${totalCost.toLocaleString()})`;
          draw();
        });
      });
    };

    draw();
  }

  showSkillsModal(save, onClose = null) {
    this.open('skills');
    this.container.className = 'modal-box wide success';
    const owned = new Set(save?.unlockedSkills || []);

    const learnedList = MERCHANT_SKILLS.filter((s) => owned.has(s.id));
    const lockedList = MERCHANT_SKILLS.filter((s) => !owned.has(s.id));

    const renderSkillCard = (sk, isOwned) => `
      <div class="p2-card" style="${isOwned ? 'border-color:var(--green); background:rgba(74,222,128,0.08);' : 'opacity:0.72; border-style:dashed;'}">
        <div style="display:flex; justify-content:space-between; gap:6px; align-items:center;">
          <strong style="color:${isOwned ? 'var(--green)' : 'var(--muted)'}; font-size:12px;">
            ${isOwned ? '✓ ' : '🔒 '}${sk.name}
          </strong>
          <span class="badge ${isOwned ? 'live' : ''}">${isOwned ? 'ACTIVE' : `฿ ${sk.cost.toLocaleString()}`}</span>
        </div>
        <div style="font-size:10px; color:${isOwned ? 'var(--cyan)' : 'var(--amber)'}; font-weight:bold;">${sk.tag}</div>
        <div class="muted" style="font-size:11px; line-height:1.4;">${sk.description}</div>
      </div>
    `;

    this.container.innerHTML = `
      <div class="modal-header">
        <h2 style="color:var(--cyan);">⚡ SURVIVOR SKILLS — ${(save?.name || 'SURVIVOR').toUpperCase()}</h2>
        <span class="badge live">${learnedList.length} / ${MERCHANT_SKILLS.length} ACTIVE</span>
      </div>
      <div class="modal-body">
        <div style="font-size:11px; color:var(--green); font-weight:bold; margin-bottom:6px;">
          สกิลที่มีในตัวและทำงานอยู่ถาวร (${learnedList.length})
        </div>
        ${
          learnedList.length === 0
            ? `<div class="hud-panel muted" style="font-size:11px; margin-bottom:14px;">
                 ยังไม่มีสกิลในตัว — ลงแมพแล้วเดินไปหาพ่อค้า <b>$ SHOP</b> สีเขียว (กด <b>[E]</b>) เพื่อใช้ธนบัตรที่หาได้ในรอบนั้นซื้อสกิลถาวร!
               </div>`
            : `<div class="p2-grid" style="margin-bottom:14px;">${learnedList.map((s) => renderSkillCard(s, true)).join('')}</div>`
        }

        ${
          lockedList.length > 0
            ? `
              <div style="font-size:11px; color:var(--muted); font-weight:bold; margin-bottom:6px;">
                สกิลที่ยังไม่ได้ปลดล็อก (${lockedList.length}) — ซื้อได้ที่พ่อค้า $ SHOP ในแมพ
              </div>
              <div class="p2-grid">${lockedList.map((s) => renderSkillCard(s, false)).join('')}</div>
            `
            : `<div style="color:var(--green); font-size:12px; font-weight:bold;">★ ปลดล็อกสกิลครบทุกสกิลแล้ว!</div>`
        }
      </div>
      <div class="modal-footer">
        <button class="btn primary" id="skills-close">Close [Esc]</button>
      </div>
    `;

    this.container.querySelector('#skills-close').addEventListener('click', () => {
      this.close();
      if (onClose) onClose();
    });
  }

  showNotice(title, message) {
    this.open('notice');
    this.container.className = 'modal-box';
    this.container.innerHTML = `
      <div class="modal-header"><h2>${title}</h2></div>
      <div class="modal-body">${message}</div>
      <div class="modal-footer"><button class="btn primary" id="notice-ok">OK</button></div>
    `;
    this.container.querySelector('#notice-ok').addEventListener('click', () => this.close());
  }
}
