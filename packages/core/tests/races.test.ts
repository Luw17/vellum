import { describe, expect, it } from "vitest";
import {
  DND5E_BASE_RULESET,
  DND5E_STANDARD_RACES,
  STARTER_CLASS_CATALOG,
  applyRaceToCharacter,
  computeEffectiveCharacter,
  createDemoCharacter,
  syncHpLevelGains,
} from "../src/index.js";

describe("Races / Species module integration", () => {
  it("applies Hill Dwarf (+2 CON, +1 WIS, +1 HP/level, poison resistance, speed 7.5m, darkvision)", () => {
    const hillDwarf = DND5E_STANDARD_RACES.find((r) => r.id === "dnd5e-race-hill-dwarf");
    expect(hillDwarf).toBeDefined();
    if (!hillDwarf) return;

    const base = createDemoCharacter();
    base.classes = [{ classId: "fighter", level: 4 }];
    base.attributes.con = 14; // +2 -> becomes 16 (+3) with +2 CON
    base.attributes.wis = 12; // becomes 13
    base.activeEffects = [];
    base.hp = {
      current: 36,
      maxBase: 36,
      temp: 0,
      mode: "fixed",
      levelGains: syncHpLevelGains(base.classes, undefined, STARTER_CLASS_CATALOG),
    };

    const withRace = applyRaceToCharacter(base, hillDwarf);
    expect(withRace.raceName).toBe("Anão da Colina");
    expect(withRace.baseSpeed).toBe(7.5);
    expect(withRace.proficiencies?.languages).toContain("Anão");
    expect(withRace.proficiencies?.senses).toContain("Visão no Escuro 18m");

    const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, withRace, {
      classCatalog: STARTER_CLASS_CATALOG,
    });
    expect(eff.attributes.con?.score).toBe(16);
    expect(eff.attributes.wis?.score).toBe(13);
    // Fighter 4 fixed hit dice: 10 + 6 + 6 + 6 = 28
    // CON (+3 * 4 = 12) + Dwarven Toughness (+1 * 4 = 4) => 28 + 12 + 4 = 44
    expect(eff.hp.max).toBe(44);
    expect(eff.defenses.poison?.resistance).toBe(true);
    expect(eff.combat.speed).toBe(7.5);
  });

  it("applies Wood Elf (+2 DEX, +1 WIS, 10.5m speed, Perception proficiency, elven weapons)", () => {
    const woodElf = DND5E_STANDARD_RACES.find((r) => r.id === "dnd5e-race-wood-elf");
    expect(woodElf).toBeDefined();
    if (!woodElf) return;

    const base = createDemoCharacter();
    base.skills = {};
    base.activeEffects = [];
    const withRace = applyRaceToCharacter(base, woodElf);

    expect(withRace.baseSpeed).toBe(10.5);
    expect(withRace.skills.perception).toBe("proficient");
    expect(withRace.proficiencies?.weapons).toContain("Arco Longo");
  });
});
