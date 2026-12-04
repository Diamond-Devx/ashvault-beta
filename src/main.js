import { gameState, loadGameData, setAccount, persistSave } from './core/gameState.js';
import { loadAccount } from './core/storage.js';
import { InputManager } from './core/input.js';
import { audio } from './core/audio.js';
import { RunEngine } from './core/engine.js';
import { extractRun, failRunByDeath } from './systems/extractionSystem.js';
import { phaseHooks } from './systems/phaseHooks.js';
import { cloudClient } from './core/cloudClient.js';
import { BaseUI } from './ui/baseUI.js';
import { HudUI } from './ui/hudUI.js';
import { ModalUI } from './ui/modalUI.js';
import { KeyGateUI } from './ui/keyGateUI.js';
import { showLeaderboardModal, showOwnerDashboardModal } from './ui/betaModals.js';
import { renderInRunInventoryModal } from './ui/inventoryUI.js';

async function bootstrap() {
  const canvas = document.getElementById('game-canvas');
  const baseScreenEl = document.getElementById('base-screen');
  const keyGateEl = document.getElementById('key-gate-screen');
  const keyGateUI = new KeyGateUI(keyGateEl);

  // Hide base screen until Access Key / Session is verified
  baseScreenEl.classList.add('hidden');
  keyGateUI.showChecking();

  await loadGameData();
  setAccount(loadAccount());
  audio.setMuted(Boolean(gameState.account.settings?.muted));

  // Connect real-time combat & run hooks to server-validated telemetry
  phaseHooks.on('onMonsterKilled', ({ monster }) => {
    if (monster) cloudClient.recordKill(monster.tier);
  });
  phaseHooks.on('onRunExtracted', ({ run }) => {
    cloudClient.recordRunEnd({
      outcome: 'extracted',
      durationSec: run?.elapsed || 0,
      zoneId: run?.zoneDef?.id || 'classic',
    });
  });
  phaseHooks.on('onRunFailed', ({ run }) => {
    cloudClient.recordRunEnd({
      outcome: 'dead',
      durationSec: run?.elapsed || 0,
      zoneId: run?.zoneDef?.id || 'classic',
    });
  });

  const input = new InputManager(canvas);
  const modalUI = new ModalUI();

  let engine = null;
  let hudUI = null;
  let baseUI = null;

  /**
   * Transitions back from a run to the exact requested screen:
   * - Extracted after Boss/Miniboss -> cuts straight to 'stash' (Vault Locker & Backpack) with Continue / Menu choices!
   * - Died -> returns to 'lobby' (Character Lobby showing Character, Mode Picker & Backpack)!
   */
  const returnToBase = (targetScreen = 'lobby', opts = {}) => {
    if (engine) engine.stop();
    canvas.classList.add('hidden');
    hudUI.hide();
    gameState.mode = 'base';
    baseUI.show(targetScreen, opts);
  };

  hudUI = new HudUI((quickIdx) => {
    if (engine && gameState.mode === 'run') {
      engine.useQuickConsumable(quickIdx);
    }
  });

  engine = new RunEngine(canvas, input, {
    onHudTick: (run) => hudUI.update(run),
    onAnnouncement: (msg, kind) => hudUI.announce(msg, kind),
    onPortalInteract: (portal, run) => {
      modalUI.showExtractionChoice(
        portal,
        run,
        () => {
          run.ended = true;
          const summary = extractRun(run);
          modalUI.showRunSummary(summary, () => returnToBase('stash', { extractedMode: true }));
        },
        () => {
          const result = engine.handlePushForwardFromPortal(portal);
          engine.setPaused(false);
          if (result.portalRemoved) {
            const sec = Math.round(result.delaySec);
            if (result.nextType === 'mapBoss') {
              hudUI.announce(
                `PORTAL COLLAPSED — MAP BOSS ARRIVES IN ${sec} SECONDS! Prepare for final combat!`,
                'boss'
              );
            } else {
              hudUI.announce(
                `PORTAL COLLAPSED — Next Miniboss spawns in ${sec} seconds! Stay sharp.`,
                'warning'
              );
            }
          } else {
            hudUI.announce('KEEP SCAVENGING — Sovereign Extraction Portal remains open.', 'portal');
          }
        },
        () => {
          engine.setPaused(false);
        }
      );
    },
    onMerchantInteract: (merchantObj, run) => {
      modalUI.showMerchantModal(merchantObj, run, () => {
        engine.setPaused(false);
      });
    },
    onPlayerDeath: (run) => {
      const summary = failRunByDeath(run, 'Killed in the wasteland');
      modalUI.showRunSummary(summary, () => returnToBase('lobby'));
    },
  });

  baseUI = new BaseUI(baseScreenEl, {
    onDeploy: (zoneId, difficultyKey) => {
      baseUI.hide();
      canvas.classList.remove('hidden');
      hudUI.show();
      gameState.mode = 'run';
      engine.resize();
      engine.startRun(zoneId, difficultyKey);
    },
    onOpenMockShop: () => {
      modalUI.showMockSoulGemShop(() => baseUI.render());
    },
    onOpenSkills: () => {
      modalUI.showSkillsModal(gameState.save);
    },
    onOpenLeaderboard: () => {
      showLeaderboardModal(modalUI);
    },
    onOpenOwnerDashboard: () => {
      showOwnerDashboardModal(modalUI);
    },
    onLogoutKey: () => {
      cloudClient.logout();
      baseUI.hide();
      keyGateUI.show((session) => enterGameAfterUnlock(session), gameState.save?.name || '');
    },
    showToast: (msg) => {
      modalUI.showNotice('SAFE HOUSE NOTICE', msg);
    },
  });

  const enterGameAfterUnlock = (session) => {
    // Sync starter callsign with tester name if still default NOMAD-01
    if (session?.player_name && gameState.save && gameState.save.name === 'NOMAD-01') {
      gameState.save.name = session.player_name.slice(0, 20);
      persistSave();
    }
    baseUI.show('menu');
    // Push initial growth snapshot once unlocked
    cloudClient.flushProgress({ force: true });
  };

  window.addEventListener('keydown', (e) => {
    if (gameState.mode === 'base') {
      if (
        e.code === 'Escape' &&
        modalUI.isOpen &&
        (modalUI.currentKind === 'skills' ||
          modalUI.currentKind === 'shop' ||
          modalUI.currentKind === 'notice' ||
          modalUI.currentKind === 'leaderboard' ||
          modalUI.currentKind === 'owner')
      ) {
        e.preventDefault();
        modalUI.close();
      }
      return;
    }
    if (gameState.mode !== 'run' || !engine.run || engine.run.ended) return;

    if (e.code === 'Tab' || e.code === 'KeyI') {
      e.preventDefault();
      if (modalUI.isOpen && modalUI.currentKind === 'inventory') {
        modalUI.close();
        engine.setPaused(false);
      } else if (!modalUI.isOpen) {
        engine.setPaused(true);
        modalUI.open('inventory');
        renderInRunInventoryModal(modalUI.container, engine.run, engine, () => {
          modalUI.close();
          engine.setPaused(false);
        });
      }
    } else if (e.code === 'KeyK') {
      e.preventDefault();
      if (modalUI.isOpen && modalUI.currentKind === 'skills') {
        modalUI.close();
        engine.setPaused(false);
      } else if (!modalUI.isOpen) {
        engine.setPaused(true);
        modalUI.showSkillsModal(gameState.save, () => engine.setPaused(false));
      }
    } else if (e.code === 'Escape') {
      e.preventDefault();
      if (
        modalUI.isOpen &&
        (modalUI.currentKind === 'pause' ||
          modalUI.currentKind === 'inventory' ||
          modalUI.currentKind === 'extraction' ||
          modalUI.currentKind === 'merchant' ||
          modalUI.currentKind === 'skills')
      ) {
        if (modalUI.currentKind === 'extraction' && engine.run?.nearbyInteractable?.type === 'portal') {
          engine.run.nearbyInteractable.entity.interactCooldown = 0.6;
        }
        modalUI.close();
        engine.setPaused(false);
      } else if (!modalUI.isOpen) {
        engine.setPaused(true);
        modalUI.showPauseMenu(
          () => engine.setPaused(false),
          () => {
            engine.run.ended = true;
            const summary = failRunByDeath(engine.run, 'Abandoned run without extracting');
            modalUI.showRunSummary(summary, () => returnToBase('lobby'));
          },
          engine.run.zoneDef?.name || 'WASTELAND'
        );
      }
    }
  });

  // Verify saved session or require Closed Beta Access Key
  const restored = await cloudClient.restoreSession();
  if (restored.ok) {
    keyGateUI.hide();
    enterGameAfterUnlock(restored.session);
  } else {
    keyGateUI.show((session) => enterGameAfterUnlock(session), gameState.save?.name || '');
  }
}

bootstrap().catch((err) => {
  console.error('ASHVAULT failed to start:', err);
  document.body.innerHTML = `<div style="padding:24px; color:#f87171; font-family:monospace;">
    <h2>ASHVAULT BOOT ERROR</h2>
    <p>${err.message}</p>
    <p>Make sure you run ASHVAULT through a local HTTP server (e.g. <code>npm start</code> or <code>node server.mjs</code>).</p>
  </div>`;
});
