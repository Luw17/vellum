import type { CatalogFeat, CharacterFeat, Effect, Modifier } from "../types.js";

const SYSTEM_DATE = "2026-01-01T00:00:00.000Z";

export interface ResolveFeatOptions {
  enabled?: boolean;
  instanceId?: string;
  selectedAbility?: string;
  selectedSpellIds?: string[];
}

export function catalogFeatToCharacterFeat(
  catalogFeat: CatalogFeat,
  options: ResolveFeatOptions = {},
): CharacterFeat {
  const baseEffect: Effect | undefined = catalogFeat.effect
    ? (JSON.parse(JSON.stringify(catalogFeat.effect)) as Effect)
    : undefined;

  const extraModifiers: Modifier[] = [];
  const saveProfs = new Set<string>(catalogFeat.grantedSaveProficiencies ?? []);
  let resolvedName = catalogFeat.name;

  const abilitySpec = catalogFeat.choices?.abilityIncrease;
  if (abilitySpec && options.selectedAbility) {
    const attrId = options.selectedAbility.toLowerCase();
    extraModifiers.push({
      label: `${catalogFeat.name} (+${abilitySpec.amount} ${attrId.toUpperCase()})`,
      target: `attr:${attrId}`,
      phase: "flat",
      formula: String(abilitySpec.amount),
    });
    if (abilitySpec.grantSaveProficiency) {
      saveProfs.add(attrId);
    }
    resolvedName = `${catalogFeat.name} (${attrId.toUpperCase()})`;
  }

  let finalEffect: Effect | undefined = baseEffect;
  if (extraModifiers.length > 0) {
    if (finalEffect) {
      finalEffect = {
        ...finalEffect,
        modifiers: [...finalEffect.modifiers, ...extraModifiers],
      };
    } else {
      finalEffect = {
        id: `eff-feat-${catalogFeat.id}-${Date.now().toString(36)}`,
        name: resolvedName,
        source: `feat:${catalogFeat.id}`,
        enabled: true,
        duration: { type: "permanent" },
        modifiers: extraModifiers,
      };
    }
  }

  const mergedSpellIds = Array.from(
    new Set([...(catalogFeat.grantedSpellIds ?? []), ...(options.selectedSpellIds ?? [])]),
  );

  return {
    id: options.instanceId ?? `feat-${catalogFeat.id}-${Date.now().toString(36)}`,
    catalogFeatId: catalogFeat.id,
    name: resolvedName,
    category: catalogFeat.category,
    prerequisite: catalogFeat.prerequisite,
    tags: [...catalogFeat.tags],
    description: catalogFeat.description,
    choices: catalogFeat.choices,
    effect: finalEffect,
    grantedSpellIds: mergedSpellIds.length > 0 ? mergedSpellIds : undefined,
    grantedSaveProficiencies: saveProfs.size > 0 ? Array.from(saveProfs) : undefined,
    grantedResource: catalogFeat.grantedResource ? { ...catalogFeat.grantedResource } : undefined,
    enabled: options.enabled ?? true,
  };
}

function makeSystemFeat(spec: Omit<CatalogFeat, "isSystem" | "createdAt">): CatalogFeat {
  return {
    ...spec,
    isSystem: true,
    createdAt: SYSTEM_DATE,
  };
}

export const DND5E_STANDARD_FEATS: CatalogFeat[] = [
  makeSystemFeat({
    id: "dnd5e-feat-tough",
    name: "Vigoroso (Tough)",
    category: "defense",
    tags: ["hp", "defense", "scaling"],
    description:
      "Seu HP Máximo aumenta em +2 por nível de personagem (escala automaticamente ao subir de nível).",
    effect: {
      id: "eff-feat-tough",
      name: "Vigoroso (+2 HP/nível)",
      source: "feat:tough",
      enabled: true,
      duration: { type: "permanent" },
      modifiers: [{ target: "resource:hp.max", phase: "flat", formula: "2 * @level" }],
    },
  }),
  makeSystemFeat({
    id: "dnd5e-feat-alert",
    name: "Alerta (Alert)",
    category: "combat",
    tags: ["initiative", "combat"],
    description:
      "+5 na Iniciativa, não pode ser surpreendido enquanto consciente e inimigos ocultos não têm vantagem contra você.",
    effect: {
      id: "eff-feat-alert",
      name: "Alerta (+5 Iniciativa)",
      source: "feat:alert",
      enabled: true,
      duration: { type: "permanent" },
      modifiers: [{ target: "combat:initiative", phase: "flat", formula: "5" }],
    },
  }),
  makeSystemFeat({
    id: "dnd5e-feat-mobile",
    name: "Móvel (Mobile)",
    category: "utility",
    tags: ["speed", "mobility"],
    description:
      "Seu deslocamento aumenta em +3m, terreno difícil não custa extra ao Disparar e atacar uma criatura evita ataques de oportunidade dela.",
    effect: {
      id: "eff-feat-mobile",
      name: "Móvel (+3m Deslocamento)",
      source: "feat:mobile",
      enabled: true,
      duration: { type: "permanent" },
      modifiers: [{ target: "combat:speed", phase: "flat", formula: "3" }],
    },
  }),
  makeSystemFeat({
    id: "dnd5e-feat-war-caster",
    name: "Conjurador de Guerra (War Caster)",
    category: "magic",
    prerequisite: "Capacidade de conjurar pelo menos 1 magia",
    tags: ["magic", "concentration", "save"],
    description:
      "Concede Vantagem em Salvaguardas de Constituição para manter concentração em magias e permite conjurar com armas/escudo nas mãos.",
    effect: {
      id: "eff-feat-war-caster",
      name: "Conjurador de Guerra",
      source: "feat:war_caster",
      enabled: true,
      duration: { type: "permanent" },
      modifiers: [],
      advantageTags: ["save:con"],
    },
  }),
  makeSystemFeat({
    id: "dnd5e-feat-great-weapon-master",
    name: "Mestre de Armas Grandes (GWM)",
    category: "combat",
    tags: ["combat", "melee", "heavy", "damage"],
    description:
      "Ative/desative quando quiser: aplica -5 na jogada de ataque e +10 de dano em ataques com armas Pesadas corpo a corpo.",
    effect: {
      id: "eff-feat-gwm",
      name: "Mestre de Armas Grandes (-5 Atq / +10 Dano)",
      source: "feat:gwm",
      enabled: true,
      duration: { type: "permanent" },
      modifiers: [
        { target: "roll:attack", phase: "flat", formula: "-5", requireTags: ["heavy", "melee"] },
        { target: "roll:damage", phase: "flat", formula: "10", requireTags: ["heavy", "melee"] },
      ],
    },
  }),
  makeSystemFeat({
    id: "dnd5e-feat-sharpshooter",
    name: "Atirador Aguçado (Sharpshooter)",
    category: "combat",
    tags: ["combat", "ranged", "damage"],
    description:
      "Ignora cobertura parcial e distância longa. Ative/desative para aplicar -5 no ataque e +10 de dano em armas à distância.",
    effect: {
      id: "eff-feat-sharpshooter",
      name: "Atirador Aguçado (-5 Atq / +10 Dano)",
      source: "feat:sharpshooter",
      enabled: true,
      duration: { type: "permanent" },
      modifiers: [
        { target: "roll:attack", phase: "flat", formula: "-5", requireTags: ["ranged", "weapon"] },
        { target: "roll:damage", phase: "flat", formula: "10", requireTags: ["ranged", "weapon"] },
      ],
    },
  }),
  makeSystemFeat({
    id: "dnd5e-feat-piercer",
    name: "Perfurador (Piercer)",
    category: "combat",
    tags: ["combat", "piercing", "attribute"],
    description:
      "Escolha +1 em FOR ou DES. 1× por turno pode rerolar 1 dado de dano perfurante; em acertos críticos perfurantes, rola 1 dado adicional.",
    choices: {
      abilityIncrease: { options: ["str", "dex"], amount: 1 },
    },
  }),
  makeSystemFeat({
    id: "dnd5e-feat-dual-wielder",
    name: "Combate com Duas Armas (Dual Wielder)",
    category: "defense",
    tags: ["combat", "ac", "defense"],
    description: "+1 na CA enquanto empunhar duas armas corpo a corpo (mesmo não sendo leves).",
    effect: {
      id: "eff-feat-dual-wielder",
      name: "Combate com Duas Armas (+1 CA)",
      source: "feat:dual_wielder",
      enabled: true,
      duration: { type: "permanent" },
      modifiers: [{ target: "combat:ac", phase: "flat", formula: "1" }],
    },
  }),
  makeSystemFeat({
    id: "dnd5e-feat-lucky",
    name: "Sortudo (Lucky)",
    category: "utility",
    tags: ["luck", "resource", "utility"],
    description:
      "Concede 3 Pontos de Sorte (recuperam no Descanso Longo) para rolar 1d20 adicional em ataques, testes ou salvaguardas.",
    grantedResource: {
      id: "luck_points",
      name: "Pontos de Sorte",
      maxFormula: "3",
      resetOn: "long_rest",
    },
  }),
  makeSystemFeat({
    id: "dnd5e-feat-resilient",
    name: "Resiliente (Resilient)",
    category: "defense",
    tags: ["attribute", "save", "choice"],
    description:
      "Escolha 1 atributo: recebe +1 nesse atributo e ganha proficiência na Salvaguarda correspondente.",
    choices: {
      abilityIncrease: {
        options: ["str", "dex", "con", "int", "wis", "cha"],
        amount: 1,
        grantSaveProficiency: true,
      },
    },
  }),
  makeSystemFeat({
    id: "dnd5e-feat-fey-touched",
    name: "Tocado pelas Fadas (Fey Touched)",
    category: "magic",
    tags: ["magic", "attribute", "spells", "choice"],
    description:
      "Escolha +1 em INT, SAB ou CAR. Aprende Passo Nebuloso e 1 magia de 1º círculo à sua escolha de Adivinhação ou Encantamento (sempre preparadas).",
    grantedSpellIds: ["dnd5e-spell-misty-step"],
    choices: {
      abilityIncrease: { options: ["int", "wis", "cha"], amount: 1 },
      spellPicks: [
        {
          label: "Magia de 1º Círculo (Adivinhação ou Encantamento)",
          count: 1,
          level: 1,
          schools: ["divination", "enchantment"],
        },
      ],
    },
  }),
  makeSystemFeat({
    id: "dnd5e-feat-magic-initiate",
    name: "Iniciado em Magia (Magic Initiate)",
    category: "magic",
    tags: ["magic", "spells", "choice"],
    description:
      "Escolha 2 truques (nível 0) e 1 magia de 1º círculo da Database Geral para adicionar ao seu Grimório.",
    choices: {
      spellPicks: [
        { label: "Truques (Nível 0)", count: 2, level: 0 },
        { label: "Magia de 1º Círculo", count: 1, level: 1 },
      ],
    },
  }),
  makeSystemFeat({
    id: "dnd5e-feat-observant",
    name: "Observador (Observant)",
    category: "utility",
    tags: ["attribute", "perception", "choice"],
    description:
      "Escolha +1 em INT ou SAB, leitura labial e +5 em Percepção (aumentando também sua Percepção Passiva).",
    choices: {
      abilityIncrease: { options: ["int", "wis"], amount: 1 },
    },
    effect: {
      id: "eff-feat-observant",
      name: "Observador (+5 Percepção)",
      source: "feat:observant",
      enabled: true,
      duration: { type: "permanent" },
      modifiers: [{ target: "skill:perception", phase: "flat", formula: "5" }],
    },
  }),
];
