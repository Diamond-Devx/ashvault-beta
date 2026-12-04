/**
 * Clean Event & Extension Hooks for Phase 2 and Phase 3 features.
 * Keeps Phase 1 Core Loop modular without dead-end refactoring later.
 */

class PhaseHooksRegistry {
  constructor() {
    this.listeners = new Map();
  }

  on(eventName, fn) {
    if (!this.listeners.has(eventName)) {
      this.listeners.set(eventName, new Set());
    }
    this.listeners.get(eventName).add(fn);
    return () => this.listeners.get(eventName)?.delete(fn);
  }

  emit(eventName, payload) {
    const set = this.listeners.get(eventName);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[phaseHooks:${eventName}]`, err);
      }
    }
  }

  // Phase 2 Active Modules
  getPhase2Modules() {
    return {
      zones: ['challenge', 'endless', 'foundry'],
      craftingBench: { status: 'live', description: 'Combine Rusted Metal Scrap, Wasteland Junk Parts, Ash Cloth & Wire Coils into survival gear.' },
      enhancementAnvil: { status: 'live', description: 'Upgrade equipped & stored gear (+1 to +10) with Banknotes, Scrap & Junk Parts.' },
      baseUpgrades: { status: 'live', description: 'Expand Home Stash & Backpack capacity, upgrade Benches & unlock Pre-Run Supply Terminal.' },
      inMapMerchant: { status: 'live', description: 'Wasteland peddler stationed in ruined alcoves selling permanent Skills (including Taming Skill) & field rations for Run Banknotes.' },
    };
  }

  // Phase 3 Placeholder Contracts
  getPhase3Modules() {
    return {
      petTaming: {
        status: 'planned',
        requiresSkill: 'skill_taming',
        firstDeathItem: 'SoulPet (records name, species, combat history)',
        reviveRequirement: 'Lazarus Ash Core (Map Boss exclusive drop) -> permanently boosted stats',
        secondDeathOutcome: 'Special Memorial Charm (Protection or Healing trait) -> fits Special Charm Slot',
      },
      secretEnding: {
        status: 'planned',
        requirement: '12 Secret Pieces + 1 Special Piece (0.01% drop rate)',
      },
      loreArchive: {
        status: 'planned',
        description: 'Recovered Vault terminal records & Sovereign telemetry.',
      },
    };
  }
}

export const phaseHooks = new PhaseHooksRegistry();
