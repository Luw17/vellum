import type {
  BaseCharacter,
  CatalogRace,
  CatalogSpell,
  Effect,
  Modifier,
  RaceDefinition,
  RaceGrantedResource,
  RaceTraitDefinition,
} from "../types.js";
import { createEmptyProficiencies } from "./proficiencies.js";
import { catalogSpellToCharacterSpell } from "./spells.js";

const SYSTEM_DATE = "2026-01-01T00:00:00.000Z";

/**
 * Builds an Effect representing a race's innate attribute bonuses (e.g., +2 DES, +1 INT).
 */
export function buildRaceAbilityBonusTrait(
  race: Pick<RaceDefinition, "id" | "name" | "abilityBonuses">,
): RaceTraitDefinition | null {
  const entries = Object.entries(race.abilityBonuses ?? {}).filter(([, val]) => val !== 0);
  if (entries.length === 0) return null;

  const modifiers: Modifier[] = entries.map(([attrId, val]) => ({
    label: `Bônus Racial (${race.name})`,
    target: `attr:${attrId}`,
    phase: "flat",
    formula: String(val),
  }));

  const summary = entries
    .map(([attrId, val]) => `${val > 0 ? `+${val}` : val} ${attrId.toUpperCase()}`)
    .join(", ");

  return {
    id: `race-asi-${race.id}`,
    name: `Aumento de Atributos (${summary})`,
    description: `Bônus inatos de ${race.name}: ${summary}.`,
    enabled: true,
    effect: {
      id: `eff-race-asi-${race.id}`,
      name: `Atributos (${race.name})`,
      source: `race:${race.id}`,
      enabled: true,
      duration: { type: "permanent" },
      modifiers,
    },
  };
}

export interface ApplyRaceOptions {
  catalogSpells?: CatalogSpell[];
  /** Selected attribute IDs when race.choices.abilityIncrease is defined (e.g. ["dex", "wis"]) */
  selectedAbilities?: string[];
  /** Selected catalog spell IDs when race.choices.spellPicks is defined */
  selectedSpellIds?: string[];
}

/**
 * Applies a RaceDefinition cleanly to a BaseCharacter:
 * - Sets raceId, raceName, size, baseSpeed
 * - Replaces raceTraits with the new race's traits (+ ability bonus trait including choices)
 * - Merges languages, senses, armor/weapon/skill proficiencies without erasing user custom ones
 * - Grants spells (`grantedSpellIds` + `selectedSpellIds`) and resources (`grantedResource` on race/traits)
 * - Syncs situational trait effects (`enabled: false`) into `activeEffects` as toggleable checkboxes
 */
export function applyRaceToCharacter(
  base: BaseCharacter,
  race: RaceDefinition,
  options: ApplyRaceOptions = {},
): BaseCharacter {
  const currentProfs = base.proficiencies ?? createEmptyProficiencies();

  const mergedArmors = Array.from(
    new Set([...currentProfs.armors, ...(race.armorProficiencies ?? [])]),
  );
  const mergedWeapons = Array.from(
    new Set([...currentProfs.weapons, ...(race.weaponProficiencies ?? [])]),
  );
  const mergedLanguages = Array.from(new Set([...currentProfs.languages, ...race.languages]));
  const mergedSenses = Array.from(
    new Set([...(currentProfs.senses ?? []), ...(race.senses ?? [])]),
  );

  const nextSkills = { ...base.skills };
  for (const skillId of race.skillProficiencies ?? []) {
    if (!nextSkills[skillId] || nextSkills[skillId] === "none") {
      nextSkills[skillId] = "proficient";
    }
  }

  // Merge innate abilityBonuses with any chosen abilityIncrease picks
  const mergedAbilityBonuses: Record<string, number> = { ...(race.abilityBonuses ?? {}) };
  if (race.choices?.abilityIncrease && options.selectedAbilities?.length) {
    const maxPicks = race.choices.abilityIncrease.count ?? 1;
    const allowed = new Set(race.choices.abilityIncrease.options);
    const picks = Array.from(new Set(options.selectedAbilities))
      .filter((attr) => allowed.has(attr))
      .slice(0, maxPicks);
    for (const attr of picks) {
      mergedAbilityBonuses[attr] =
        (mergedAbilityBonuses[attr] ?? 0) + race.choices.abilityIncrease.amount;
    }
  }

  const asiTrait = buildRaceAbilityBonusTrait({
    id: race.id,
    name: race.name,
    abilityBonuses: mergedAbilityBonuses,
  });

  const nextActiveEffects = [...(base.activeEffects ?? [])];
  const clonedTraits: RaceTraitDefinition[] = [
    ...(asiTrait ? [asiTrait] : []),
    ...race.traits.map((t) => {
      const clonedEffect = t.effect
        ? ({
            ...(JSON.parse(JSON.stringify(t.effect)) as Effect),
            modifiers: t.effect.modifiers ?? [],
            defenses: t.effect.defenses ?? [],
          } as Effect)
        : undefined;

      // Situational trait effect (enabled === false) becomes a toggleable effect in activeEffects
      if (clonedEffect && clonedEffect.enabled === false) {
        if (!nextActiveEffects.some((e) => e.id === clonedEffect.id)) {
          nextActiveEffects.push(clonedEffect);
        }
      }

      return {
        ...t,
        enabled: t.enabled ?? true,
        effect: clonedEffect,
      };
    }),
  ];

  // Collect granted resources (race-level + trait-level)
  const nextResources = [...base.resources];
  const grantedResources: RaceGrantedResource[] = [
    ...(race.grantedResource ? [race.grantedResource] : []),
    ...race.traits
      .map((t) => t.grantedResource)
      .filter((r): r is RaceGrantedResource => Boolean(r)),
  ];
  for (const res of grantedResources) {
    if (!nextResources.some((r) => r.id === res.id)) {
      const initCount = Number.parseInt(res.maxFormula, 10) || 1;
      nextResources.push({
        id: res.id,
        name: res.name,
        current: Math.max(1, initCount),
        maxFormula: res.maxFormula,
        resetOn: res.resetOn,
        description: res.description,
      });
    }
  }

  // Collect granted spells (race-level + trait-level + chosen spellPicks)
  const allGrantedSpellIds = Array.from(
    new Set([
      ...(race.grantedSpellIds ?? []),
      ...race.traits.flatMap((t) => t.grantedSpellIds ?? []),
      ...(options.selectedSpellIds ?? []),
    ]),
  );
  const nextSpells = [...(base.spells ?? [])];
  if (allGrantedSpellIds.length > 0 && options.catalogSpells && options.catalogSpells.length > 0) {
    for (const spId of allGrantedSpellIds) {
      if (nextSpells.some((s) => s.id === spId)) continue;
      const found = options.catalogSpells.find((s) => s.id === spId);
      if (found) {
        nextSpells.push({
          ...catalogSpellToCharacterSpell(found),
          prepared: true,
          alwaysPrepared: true,
        });
      }
    }
  }

  return {
    ...base,
    raceId: race.id,
    raceName: race.name,
    size: race.size,
    baseSpeed: race.baseSpeed,
    skills: nextSkills,
    raceTraits: clonedTraits,
    resources: nextResources,
    spells: nextSpells,
    activeEffects: nextActiveEffects,
    proficiencies: {
      ...currentProfs,
      armors: mergedArmors,
      weapons: mergedWeapons,
      languages: mergedLanguages,
      senses: mergedSenses,
    },
  };
}

function makeSystemRace(spec: Omit<CatalogRace, "isSystem" | "createdAt">): CatalogRace {
  return {
    ...spec,
    isSystem: true,
    createdAt: SYSTEM_DATE,
  };
}

export const DND5E_STANDARD_RACES: CatalogRace[] = [
  makeSystemRace({
    id: "dnd5e-race-human",
    name: "Humano",
    size: "medium",
    baseSpeed: 9,
    abilityBonuses: { str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 },
    languages: ["Comum"],
    tags: ["versatile", "core"],
    description:
      "Versáteis e ambiciosos. +1 em todos os seis atributos e deslocamento padrão de 9m.",
    traits: [
      {
        id: "trait-human-versatile",
        name: "Versatilidade Humana",
        description: "Você recebe +1 em todos os atributos e fala Comum + 1 idioma adicional.",
        enabled: true,
      },
    ],
  }),
  makeSystemRace({
    id: "dnd5e-race-high-elf",
    name: "Alto Elfo",
    size: "medium",
    baseSpeed: 9,
    abilityBonuses: { dex: 2, int: 1 },
    languages: ["Comum", "Élfico"],
    senses: ["Visão no Escuro 18m"],
    weaponProficiencies: ["Espada Longa", "Espada Curta", "Arco Curto", "Arco Longo"],
    skillProficiencies: ["perception"],
    grantedSpellIds: ["dnd5e-spell-fire-bolt"],
    tags: ["elf", "fey", "magic"],
    description:
      "+2 DES, +1 INT, Visão no Escuro 18m, proficiência em Percepção, armas élficas e 1 truque arcano.",
    traits: [
      {
        id: "trait-fey-ancestry",
        name: "Ancestralidade Feérica",
        description: "Vantagem em salvaguardas contra ser Enfeitiçado e imune a sono mágico.",
        enabled: true,
      },
      {
        id: "trait-trance",
        name: "Transe",
        description: "Medita por 4 horas em vez de dormir 8 horas para um Descanso Longo.",
        enabled: true,
      },
    ],
  }),
  makeSystemRace({
    id: "dnd5e-race-wood-elf",
    name: "Elfo da Floresta",
    size: "medium",
    baseSpeed: 10.5,
    abilityBonuses: { dex: 2, wis: 1 },
    languages: ["Comum", "Élfico"],
    senses: ["Visão no Escuro 18m"],
    weaponProficiencies: ["Espada Longa", "Espada Curta", "Arco Curto", "Arco Longo"],
    skillProficiencies: ["perception"],
    tags: ["elf", "fey", "speed"],
    description:
      "+2 DES, +1 SAB, deslocamento base 10,5m (Pés Ligeiros), Visão no Escuro 18m e Percepção.",
    traits: [
      {
        id: "trait-mask-wild",
        name: "Máscara da Natureza",
        description:
          "Pode tentar se esconder mesmo quando levemente obscurecido por folhagem, chuva, neve ou neblina.",
        enabled: true,
      },
      {
        id: "trait-fey-ancestry-wood",
        name: "Ancestralidade Feérica",
        description: "Vantagem em salvaguardas contra ser Enfeitiçado e imune a sono mágico.",
        enabled: true,
      },
    ],
  }),
  makeSystemRace({
    id: "dnd5e-race-hill-dwarf",
    name: "Anão da Colina",
    size: "medium",
    baseSpeed: 7.5,
    abilityBonuses: { con: 2, wis: 1 },
    languages: ["Comum", "Anão"],
    senses: ["Visão no Escuro 18m"],
    weaponProficiencies: ["Machado de Batalha", "Machadinha", "Martelo de Guerra"],
    tags: ["dwarf", "hp", "poison_resistance"],
    description: "+2 CON, +1 SAB, Resistência a Veneno e Tenacidade Anã (+1 HP Máximo por nível).",
    traits: [
      {
        id: "trait-dwarven-resilience",
        name: "Resiliência Anã",
        description: "Resistência a dano de Veneno e vantagem em salvaguardas contra veneno.",
        enabled: true,
        effect: {
          id: "eff-race-dwarven-resilience",
          name: "Resiliência Anã",
          source: "race:hill_dwarf",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [],
          defenses: [{ damageType: "poison", kind: "resistance" }],
        },
      },
      {
        id: "trait-dwarven-toughness",
        name: "Tenacidade Anã (+1 HP/nível)",
        description: "Seu HP Máximo aumenta em +1 por nível (escala automaticamente).",
        enabled: true,
        effect: {
          id: "eff-race-dwarven-toughness",
          name: "Tenacidade Anã",
          source: "race:hill_dwarf",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [{ target: "resource:hp.max", phase: "flat", formula: "@level" }],
        },
      },
    ],
  }),
  makeSystemRace({
    id: "dnd5e-race-mountain-dwarf",
    name: "Anão da Montanha",
    size: "medium",
    baseSpeed: 7.5,
    abilityBonuses: { con: 2, str: 2 },
    languages: ["Comum", "Anão"],
    senses: ["Visão no Escuro 18m"],
    armorProficiencies: ["light", "medium"],
    weaponProficiencies: ["Machado de Batalha", "Machadinha", "Martelo de Guerra"],
    tags: ["dwarf", "armor", "poison_resistance"],
    description:
      "+2 CON, +2 FOR, proficiência com Armaduras Leves e Médias e Resistência a Veneno.",
    traits: [
      {
        id: "trait-dwarven-resilience-mtn",
        name: "Resiliência Anã",
        description: "Resistência a dano de Veneno e vantagem em salvaguardas contra veneno.",
        enabled: true,
        effect: {
          id: "eff-race-dwarven-resilience-mtn",
          name: "Resiliência Anã",
          source: "race:mountain_dwarf",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [],
          defenses: [{ damageType: "poison", kind: "resistance" }],
        },
      },
    ],
  }),
  makeSystemRace({
    id: "dnd5e-race-halfling",
    name: "Halfling (Pés-Leves)",
    size: "small",
    baseSpeed: 7.5,
    abilityBonuses: { dex: 2, cha: 1 },
    languages: ["Comum", "Pequenino"],
    tags: ["halfling", "small", "luck"],
    description: "+2 DES, +1 CAR, Sortudo (rerola 1 natural no d20) e Furtividade Natural.",
    traits: [
      {
        id: "trait-halfling-lucky",
        name: "Sortudo",
        description: "Ao rolar 1 no d20 em ataque, teste ou salvaguarda, pode rolar novamente.",
        enabled: true,
      },
      {
        id: "trait-halfling-brave",
        name: "Bravura",
        description: "Vantagem em salvaguardas contra ficar Amedrontado.",
        enabled: true,
      },
    ],
  }),
  makeSystemRace({
    id: "dnd5e-race-dragonborn",
    name: "Draconato",
    size: "medium",
    baseSpeed: 9,
    abilityBonuses: { str: 2, cha: 1 },
    languages: ["Comum", "Dracônico"],
    tags: ["dragonborn", "fire", "resistance"],
    description: "+2 FOR, +1 CAR, Arma de Sopro e Resistência Elemental (Fogo por padrão).",
    traits: [
      {
        id: "trait-draconic-resistance",
        name: "Resistência Dracônica (Fogo)",
        description: "Resistência ao tipo de dano associado à sua ancestralidade dracônica.",
        enabled: true,
        effect: {
          id: "eff-race-dragonborn-res",
          name: "Resistência Dracônica",
          source: "race:dragonborn",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [],
          defenses: [{ damageType: "fire", kind: "resistance" }],
        },
      },
      {
        id: "trait-breath-weapon",
        name: "Arma de Sopro",
        description:
          "Ação: exala energia destrutiva em cone/linha (2d6, escala nos níveis 6/11/16).",
        enabled: true,
      },
    ],
  }),
  makeSystemRace({
    id: "dnd5e-race-gnome",
    name: "Gnomo das Rochas",
    size: "small",
    baseSpeed: 7.5,
    abilityBonuses: { int: 2, con: 1 },
    languages: ["Comum", "Gnômico"],
    senses: ["Visão no Escuro 18m"],
    tags: ["gnome", "small", "magic"],
    description: "+2 INT, +1 CON, Visão no Escuro 18m e Esperteza Gnômica contra magia.",
    traits: [
      {
        id: "trait-gnome-cunning",
        name: "Esperteza Gnômica",
        description: "Vantagem em salvaguardas de INT, SAB e CAR contra magia.",
        enabled: true,
        effect: {
          id: "eff-race-gnome-cunning",
          name: "Esperteza Gnômica",
          source: "race:gnome",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [],
          advantageTags: ["save:int", "save:wis", "save:cha"],
        },
      },
    ],
  }),
  makeSystemRace({
    id: "dnd5e-race-half-elf",
    name: "Meio-Elfo",
    size: "medium",
    baseSpeed: 9,
    abilityBonuses: { cha: 2, dex: 1, con: 1 },
    languages: ["Comum", "Élfico"],
    senses: ["Visão no Escuro 18m"],
    skillProficiencies: ["persuasion", "insight"],
    tags: ["half_elf", "fey", "social"],
    description: "+2 CAR, +1 em dois atributos, Visão no Escuro 18m e Versatilidade em Perícias.",
    traits: [
      {
        id: "trait-half-elf-fey",
        name: "Ancestralidade Feérica",
        description: "Vantagem em salvaguardas contra ser Enfeitiçado e imune a sono mágico.",
        enabled: true,
      },
    ],
  }),
  makeSystemRace({
    id: "dnd5e-race-half-orc",
    name: "Meio-Orc",
    size: "medium",
    baseSpeed: 9,
    abilityBonuses: { str: 2, con: 1 },
    languages: ["Comum", "Orc"],
    senses: ["Visão no Escuro 18m"],
    skillProficiencies: ["intimidation"],
    tags: ["half_orc", "martial", "tough"],
    description: "+2 FOR, +1 CON, Intimidação, Resistência Implacável e Ataques Selvagens.",
    traits: [
      {
        id: "trait-relentless-endurance",
        name: "Resistência Implacável",
        description: "1× por Descanso Longo, ao cair a 0 PV (sem morrer), fica com 1 PV.",
        enabled: true,
      },
      {
        id: "trait-savage-attacks",
        name: "Ataques Selvagens",
        description: "Em um crítico corpo a corpo, rola 1 dado de dano da arma adicional.",
        enabled: true,
      },
    ],
  }),
  makeSystemRace({
    id: "dnd5e-race-tiefling",
    name: "Tiefling",
    size: "medium",
    baseSpeed: 9,
    abilityBonuses: { cha: 2, int: 1 },
    languages: ["Comum", "Infernal"],
    senses: ["Visão no Escuro 18m"],
    grantedSpellIds: ["dnd5e-spell-fire-bolt"],
    tags: ["tiefling", "fire", "resistance", "magic"],
    description:
      "+2 CAR, +1 INT, Visão no Escuro 18m, Resistência Infernal (Fogo) e Legado Infernal.",
    traits: [
      {
        id: "trait-hellish-resistance",
        name: "Resistência Infernal",
        description: "Resistência a dano de Fogo (metade do dano).",
        enabled: true,
        effect: {
          id: "eff-race-hellish-res",
          name: "Resistência Infernal",
          source: "race:tiefling",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [],
          defenses: [{ damageType: "fire", kind: "resistance" }],
        },
      },
    ],
  }),
];
