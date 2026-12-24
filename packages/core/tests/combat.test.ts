import { describe, expect, it } from "vitest";
import {
  DND5E_BASE_RULESET,
  type Effect,
  advanceCombatTurn,
  applyAssistedDamage,
  computeEffectiveCharacter,
  createDemoCharacter,
  createNpcCharacter,
  createSequenceRng,
  evaluateEffectHooks,
  sortCombatEntries,
  tickEffectsDuration,
} from "../src/index.js";

describe("combat tracker, buff lifecycle, hooks, and assisted damage", () => {
  it("sorts initiative descending and advances turns/rounds properly", () => {
    const entries = sortCombatEntries([
      { characterId: "npc-1", name: "Goblin", kind: "npc", initiative: 12 },
      { characterId: "char-1", name: "Kael", kind: "player", initiative: 18 },
      { characterId: "char-2", name: "Lyra", kind: "player", initiative: 15 },
    ]);

    expect(entries.map((e) => e.name)).toEqual(["Kael", "Lyra", "Goblin"]);

    const step1 = advanceCombatTurn({ active: true, round: 1, turnIndex: 0, entries });
    expect(step1.newRoundStarted).toBe(false);
    expect(step1.nextState.round).toBe(1);
    expect(step1.currentActorId).toBe("char-2");

    const stepWrap = advanceCombatTurn({ active: true, round: 1, turnIndex: 2, entries });
    expect(stepWrap.newRoundStarted).toBe(true);
    expect(stepWrap.nextState.round).toBe(2);
    expect(stepWrap.nextState.turnIndex).toBe(0);
    expect(stepWrap.currentActorId).toBe("char-1");
  });

  it("decrements and expires turn-based and round-based effects cleanly", () => {
    const effects: Effect[] = [
      {
        id: "e1",
        name: "Atordoado",
        source: "debuff",
        enabled: true,
        duration: { type: "turns", remaining: 1 },
        modifiers: [],
      },
      {
        id: "e2",
        name: "Fúria",
        source: "buff",
        enabled: true,
        duration: { type: "rounds", remaining: 2 },
        modifiers: [],
      },
      {
        id: "e3",
        name: "Passiva",
        source: "class",
        enabled: true,
        duration: { type: "permanent" },
        modifiers: [],
      },
    ];

    const afterTurn = tickEffectsDuration(effects, "turn");
    expect(afterTurn.expiredNames).toEqual(["Atordoado"]);
    expect(afterTurn.activeEffects.map((e) => e.id)).toEqual(["e2", "e3"]);

    const afterRound1 = tickEffectsDuration(afterTurn.activeEffects, "round");
    expect(afterRound1.expiredNames).toEqual([]);
    expect(afterRound1.activeEffects[0]?.duration.remaining).toBe(1);

    const afterRound2 = tickEffectsDuration(afterRound1.activeEffects, "round");
    expect(afterRound2.expiredNames).toEqual(["Fúria"]);
    expect(afterRound2.activeEffects.map((e) => e.id)).toEqual(["e3"]);
  });

  it("evaluates onTurnStart hooks for DoT damage and regeneration", () => {
    const effects: Effect[] = [
      {
        id: "burn",
        name: "Queimadura",
        source: "debuff:burn",
        enabled: true,
        duration: { type: "rounds", remaining: 2 },
        modifiers: [],
        hooks: [
          {
            event: "onTurnStart",
            label: "Dano de Queimadura",
            damageFormula: "1d6",
            damageType: "fire",
          },
        ],
      },
      {
        id: "regen",
        name: "Regeneração",
        source: "buff:regen",
        enabled: true,
        duration: { type: "rounds", remaining: 3 },
        modifiers: [],
        hooks: [
          {
            event: "onTurnStart",
            label: "Cura Regenerativa",
            healFormula: "1d4 + 1",
          },
        ],
      },
    ];

    const triggers = evaluateEffectHooks("onTurnStart", effects, {}, createSequenceRng([5, 3]));
    expect(triggers).toEqual([
      {
        effectName: "Queimadura",
        label: "Dano de Queimadura",
        kind: "damage",
        amount: 5,
        damageType: "fire",
      },
      {
        effectName: "Regeneração",
        label: "Cura Regenerativa",
        kind: "heal",
        amount: 4,
      },
    ]);
  });

  it("applies assisted damage respecting target resistances and absorbing temp HP first", () => {
    const kael = createDemoCharacter();
    // Kael has Rage enabled (resistance to slashing), HP 44/52, Temp HP 5
    const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, kael);

    // Raw 19 slashing -> resistance halves to floor(9.5) = 9 -> 5 absorbed by temp HP, 4 lost from HP
    const res = applyAssistedDamage(effective, 19, "slashing");
    expect(res.finalDamage).toBe(9);
    expect(res.tempAbsorbed).toBe(5);
    expect(res.hpLost).toBe(4);
    expect(res.nextHp).toEqual({ current: 40, temp: 0 });
  });

  it("creates quick NPC characters compatible with EffectiveCharacter", () => {
    const goblin = createNpcCharacter({ id: "npc-goblin-1", name: "Goblin #1", hp: 7, ac: 15 });
    const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, goblin);
    expect(effective.combat.ac).toBe(15);
    expect(effective.hp.max).toBe(7);
  });
});
