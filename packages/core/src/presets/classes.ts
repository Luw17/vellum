import type {
  BaseCharacter,
  ClassDefinition,
  PactSlotPool,
  ResourceState,
  SpellSlotPool,
  SpellcastingConfig,
} from "../types.js";
import { createEmptyProficiencies } from "./proficiencies.js";
import { buildStandardSpellSlots } from "./spells.js";

const SYSTEM_DATE = "2026-01-01T00:00:00.000Z";

function makeSystemClass(def: Omit<ClassDefinition, "isSystem" | "createdAt">): ClassDefinition {
  return {
    ...def,
    isSystem: true,
    createdAt: SYSTEM_DATE,
  };
}

export const DND5E_STANDARD_CLASSES: Record<string, ClassDefinition> = {
  fighter: makeSystemClass({
    id: "fighter",
    name: "Guerreiro",
    description: "Mestre das armas e armaduras, versátil em qualquer estilo de combate.",
    hitDie: 10,
    primaryAbility: "FOR ou DES",
    tags: ["martial"],
    savingThrowProficiencies: ["str", "con"],
    armorProficiencies: ["light", "medium", "heavy", "shield"],
    weaponProficiencies: ["simple", "martial"],
    subclassLevel: 3,
    subclasses: [
      {
        id: "champion",
        name: "Campeão",
        description: "Crítico aprimorado (19–20) e vigor atlético.",
      },
      {
        id: "battlemaster",
        name: "Mestre de Batalha",
        description: "Manobras táticas com Dados de Superioridade.",
      },
    ],
    resources: [
      {
        id: "second_wind",
        name: "Retomar Fôlego",
        minLevel: 1,
        maxFormula: "1",
        resetOn: "short_rest",
      },
      {
        id: "action_surge",
        name: "Surto de Ação",
        minLevel: 2,
        maxFormula: "1",
        resetOn: "short_rest",
      },
      {
        id: "superiority_dice",
        name: "Dados de Superioridade",
        minLevel: 3,
        subclassId: "battlemaster",
        maxFormula: "4",
        resetOn: "short_rest",
      },
    ],
    features: [
      {
        id: "fighting-style-defense",
        name: "Estilo de Luta: Defesa",
        description: "+1 na CA (passiva marcial).",
        minLevel: 1,
        effect: {
          id: "class-fighter-defense",
          name: "Estilo de Luta: Defesa",
          source: "classe:guerreiro",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [{ target: "combat:ac", phase: "flat", formula: "1" }],
        },
      },
      {
        id: "fighter-extra-attack",
        name: "Ataque Extra",
        description: "Pode atacar duas vezes sempre que usar a ação Atacar (nível 5).",
        minLevel: 5,
      },
      {
        id: "champion-athletics",
        name: "Atleta Extraordinário",
        description: "+2 em testes de Atletismo (Campeão nv 3).",
        minLevel: 3,
        subclassId: "champion",
        effect: {
          id: "class-champion-athletics",
          name: "Atleta Extraordinário",
          source: "subclasse:campeao",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [{ target: "skill:athletics", phase: "flat", formula: "2" }],
        },
      },
    ],
  }),

  barbarian: makeSystemClass({
    id: "barbarian",
    name: "Bárbaro",
    description: "Guerreiro feroz movido por fúria primal e resistência sobrenatural.",
    hitDie: 12,
    primaryAbility: "FOR",
    tags: ["martial", "primal"],
    savingThrowProficiencies: ["str", "con"],
    armorProficiencies: ["light", "medium", "shield"],
    weaponProficiencies: ["simple", "martial"],
    subclassLevel: 3,
    subclasses: [
      {
        id: "berserker",
        name: "Caminho do Furioso",
        description: "Frenesi implacável em combate corpo a corpo.",
      },
      {
        id: "totem",
        name: "Guerreiro Totêmico",
        description: "Espíritos animais (Urso, Águia, Lobo) amplificam sua fúria.",
      },
    ],
    resources: [
      {
        id: "rage",
        name: "Fúria",
        minLevel: 1,
        maxFormula: "2 + floor(@class.barbarian.level / 3)",
        resetOn: "long_rest",
      },
    ],
    features: [
      {
        id: "unarmored-defense",
        name: "Defesa sem Armadura",
        description: "CA base alternativa: 10 + DES + CON.",
        minLevel: 1,
        effect: {
          id: "class-barbarian-unarmored",
          name: "Defesa sem Armadura",
          source: "classe:barbaro",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [{ target: "combat:ac", phase: "base", formula: "10 + @dex.mod + @con.mod" }],
        },
      },
      {
        id: "reckless-attack",
        name: "Ataque Descuidado",
        description:
          "Nível 2: pode ganhar Vantagem em ataques corpo a corpo com FOR (inimigos ganham vantagem contra você).",
        minLevel: 2,
      },
      {
        id: "fast-movement",
        name: "Movimento Rápido",
        description: "+3m de deslocamento a partir do nível 5 de Bárbaro.",
        minLevel: 5,
        effect: {
          id: "class-barbarian-fast-movement",
          name: "Movimento Rápido",
          source: "classe:barbaro",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [{ target: "combat:speed", phase: "flat", formula: "3" }],
        },
      },
    ],
  }),

  rogue: makeSystemClass({
    id: "rogue",
    name: "Ladino",
    description: "Especialista ágil em furtividade, perícias e Ataques Furtivos letais.",
    hitDie: 8,
    primaryAbility: "DES",
    tags: ["martial", "expert"],
    savingThrowProficiencies: ["dex", "int"],
    armorProficiencies: ["light"],
    weaponProficiencies: ["simple", "Espada Curta", "Espada Longa", "Rapieira"],
    subclassLevel: 3,
    subclasses: [
      {
        id: "assassin",
        name: "Assassino",
        description: "Críticos garantidos contra alvos surpresos e disfarce.",
      },
      {
        id: "thief",
        name: "Ladrão",
        description: "Mãos Rápidas e mobilidade superior em escalada e saltos.",
      },
    ],
    classDice: [
      {
        id: "sneak_attack",
        name: "Ataque Furtivo",
        defaultDie: "1d6",
        progression: [
          { minLevel: 1, die: "1d6" },
          { minLevel: 3, die: "2d6" },
          { minLevel: 5, die: "3d6" },
          { minLevel: 7, die: "4d6" },
          { minLevel: 9, die: "5d6" },
          { minLevel: 11, die: "6d6" },
          { minLevel: 13, die: "7d6" },
          { minLevel: 15, die: "8d6" },
          { minLevel: 17, die: "9d6" },
          { minLevel: 19, die: "10d6" },
        ],
      },
    ],
    features: [
      {
        id: "sneak-attack",
        name: "Ataque Furtivo",
        description:
          "Causa +1d6 extra (sobe a cada nível ímpar de Ladino) com armas de Acuidade ou à distância.",
        minLevel: 1,
      },
      {
        id: "cunning-initiative",
        name: "Reflexos de Ladino",
        description: "+2 na Iniciativa a partir do nível 2.",
        minLevel: 2,
        effect: {
          id: "class-rogue-reflex",
          name: "Reflexos de Ladino",
          source: "classe:ladino",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [{ target: "combat:initiative", phase: "flat", formula: "2" }],
        },
      },
      {
        id: "uncanny-dodge",
        name: "Esquiva Sobrenatural",
        description:
          "Nível 5: usa sua Reação para reduzir pela metade o dano de um ataque que você possa ver.",
        minLevel: 5,
      },
    ],
  }),

  wizard: makeSystemClass({
    id: "wizard",
    name: "Mago",
    description: "Estudioso arcano com o grimório mais versátil e poderoso.",
    hitDie: 6,
    primaryAbility: "INT",
    tags: ["caster", "arcane"],
    savingThrowProficiencies: ["int", "wis"],
    weaponProficiencies: ["Adaga", "Cajado", "Besta Leve"],
    subclassLevel: 2,
    subclasses: [
      {
        id: "evocation",
        name: "Escola de Evocação",
        description: "Esculpe magias em área para proteger aliados.",
      },
      {
        id: "abjuration",
        name: "Escola de Abjuração",
        description: "Proteção Arcana que absorve dano.",
      },
    ],
    spellcasting: { ability: "int", progression: "full", preparationMode: "prepared", minLevel: 1 },
    resources: [
      {
        id: "arcane_recovery",
        name: "Recuperação Arcana",
        minLevel: 1,
        maxFormula: "1",
        resetOn: "long_rest",
      },
    ],
    features: [
      {
        id: "wizard-spellbook",
        name: "Grimório & Conjuração Ritual",
        description:
          "Prepara magias por Inteligência e conjura magias de ritual direto do grimório.",
        minLevel: 1,
      },
      {
        id: "evocation-sculpt",
        name: "Esculpir Magias",
        description: "Nível 2 (Evocação): cria bolsões seguros para aliados em magias de área.",
        minLevel: 2,
        subclassId: "evocation",
      },
    ],
  }),

  cleric: makeSystemClass({
    id: "cleric",
    name: "Clérigo",
    description: "Campeão divino que canaliza cura, proteção e ira sagrada.",
    hitDie: 8,
    primaryAbility: "SAB",
    tags: ["caster", "divine"],
    savingThrowProficiencies: ["wis", "cha"],
    armorProficiencies: ["light", "medium", "shield"],
    weaponProficiencies: ["simple"],
    subclassLevel: 1,
    subclasses: [
      {
        id: "life",
        name: "Domínio da Vida",
        description: "Armaduras pesadas e curas potencializadas.",
      },
      {
        id: "war",
        name: "Domínio da Guerra",
        description: "Armas marciais, armaduras pesadas e ataques bônus.",
      },
    ],
    spellcasting: { ability: "wis", progression: "full", preparationMode: "prepared", minLevel: 1 },
    resources: [
      {
        id: "channel_divinity",
        name: "Canalizar Divindade",
        minLevel: 2,
        maxFormula: "if(@class.cleric.level >= 6, 2, 1)",
        resetOn: "short_rest",
      },
    ],
    features: [
      {
        id: "life-disciple",
        name: "Discípulo da Vida (+2 Cura)",
        description: "Domínio da Vida: suas magias de cura recuperam +2 PV adicionais.",
        minLevel: 1,
        subclassId: "life",
        effect: {
          id: "class-cleric-life-heal",
          name: "Discípulo da Vida",
          source: "subclasse:vida",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [{ target: "roll:heal", phase: "flat", formula: "2" }],
        },
      },
    ],
  }),

  warlock: makeSystemClass({
    id: "warlock",
    name: "Bruxo",
    description: "Conjurador de pacto cujos espaços de magia recuperam em Descanso Curto.",
    hitDie: 8,
    primaryAbility: "CAR",
    tags: ["caster", "pact"],
    savingThrowProficiencies: ["wis", "cha"],
    armorProficiencies: ["light"],
    weaponProficiencies: ["simple"],
    subclassLevel: 1,
    subclasses: [
      {
        id: "fiend",
        name: "O Corruptor",
        description: "HP temporário ao abater inimigos e magias de fogo.",
      },
      {
        id: "hexblade",
        name: "Lâmina Maldita",
        description: "Combate marcial canalizado por Carisma e escudos.",
      },
    ],
    spellcasting: { ability: "cha", progression: "pact", preparationMode: "known", minLevel: 1 },
    features: [
      {
        id: "pact-magic",
        name: "Magia de Pacto",
        description:
          "Seus espaços de Pacto são sempre do maior círculo disponível e recuperam no Descanso Curto.",
        minLevel: 1,
      },
      {
        id: "eldritch-invocations",
        name: "Invocações Místicas",
        description: "Nível 2: desbloqueia poderes arcanos permanentes (ex.: Rajada Agonizante).",
        minLevel: 2,
      },
    ],
  }),

  sorcerer: makeSystemClass({
    id: "sorcerer",
    name: "Feiticeiro",
    description: "Magia inata no sangue, moldada com Metamagia e Pontos de Feitiçaria.",
    hitDie: 6,
    primaryAbility: "CAR",
    tags: ["caster", "arcane"],
    savingThrowProficiencies: ["con", "cha"],
    weaponProficiencies: ["Adaga", "Cajado", "Besta Leve"],
    subclassLevel: 1,
    subclasses: [
      {
        id: "draconic",
        name: "Linhagem Dracônica",
        description: "Escamas naturais (CA 13 + DES) e +1 HP/nível.",
      },
      { id: "wild_magic", name: "Magia Selvagem", description: "Surtos caóticos e Marés do Caos." },
    ],
    spellcasting: { ability: "cha", progression: "full", preparationMode: "known", minLevel: 1 },
    resources: [
      {
        id: "sorcery_points",
        name: "Pontos de Feitiçaria",
        minLevel: 2,
        maxFormula: "@class.sorcerer.level",
        resetOn: "long_rest",
      },
    ],
    features: [
      {
        id: "draconic-resilience",
        name: "Resiliência Dracônica (CA 13 + DES, +1 HP/nv)",
        description:
          "Linhagem Dracônica: CA base 13 + DES sem armadura e +1 HP por nível de Feiticeiro.",
        minLevel: 1,
        subclassId: "draconic",
        effect: {
          id: "class-sorcerer-draconic",
          name: "Resiliência Dracônica",
          source: "subclasse:draconica",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [
            { target: "combat:ac", phase: "base", formula: "13 + @dex.mod" },
            { target: "resource:hp.max", phase: "flat", formula: "@class.sorcerer.level" },
          ],
        },
      },
    ],
  }),

  bard: makeSystemClass({
    id: "bard",
    name: "Bardo",
    description: "Artista conjurador que inspira aliados e domina qualquer perícia.",
    hitDie: 8,
    primaryAbility: "CAR",
    tags: ["caster", "support", "expert"],
    savingThrowProficiencies: ["dex", "cha"],
    armorProficiencies: ["light"],
    weaponProficiencies: ["simple", "Espada Longa", "Espada Curta", "Rapieira"],
    subclassLevel: 3,
    subclasses: [
      {
        id: "lore",
        name: "Colégio do Conhecimento",
        description: "Perícias extras e Palavras Cortantes.",
      },
      {
        id: "valor",
        name: "Colégio do Valor",
        description: "Armaduras médias, escudos e armas marciais.",
      },
    ],
    spellcasting: { ability: "cha", progression: "full", preparationMode: "known", minLevel: 1 },
    resources: [
      {
        id: "bardic_inspiration",
        name: "Inspiração de Bardo",
        minLevel: 1,
        maxFormula: "max(1, @cha.mod)",
        resetOn: "long_rest",
      },
    ],
    features: [
      {
        id: "jack-of-all-trades",
        name: "Versatilidade (Iniciativa +½ PB)",
        description:
          "Nível 2: soma metade do PB (arredondado para baixo) na Iniciativa e testes sem proficiência.",
        minLevel: 2,
        effect: {
          id: "class-bard-jack",
          name: "Versatilidade (Iniciativa)",
          source: "classe:bardo",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [{ target: "combat:initiative", phase: "flat", formula: "floor(@pb / 2)" }],
        },
      },
    ],
  }),

  druid: makeSystemClass({
    id: "druid",
    name: "Druida",
    description: "Guardião da natureza capaz de conjurar magias primais e assumir Forma Selvagem.",
    hitDie: 8,
    primaryAbility: "SAB",
    tags: ["caster", "primal"],
    savingThrowProficiencies: ["int", "wis"],
    armorProficiencies: ["light", "medium", "shield"],
    weaponProficiencies: ["Clava", "Adaga", "Cajado", "Lança", "Cimitarra"],
    subclassLevel: 2,
    subclasses: [
      {
        id: "moon",
        name: "Círculo da Lua",
        description: "Forma Selvagem de combate como ação bônus.",
      },
      {
        id: "land",
        name: "Círculo da Terra",
        description: "Recuperação Natural e magias de terreno.",
      },
    ],
    spellcasting: { ability: "wis", progression: "full", preparationMode: "prepared", minLevel: 1 },
    resources: [
      {
        id: "wild_shape",
        name: "Forma Selvagem",
        minLevel: 2,
        maxFormula: "2",
        resetOn: "short_rest",
      },
    ],
    features: [
      {
        id: "druid-wild-shape",
        name: "Forma Selvagem",
        description: "Nível 2: transforma-se em bestas conhecidas (2 usos por Descanso Curto).",
        minLevel: 2,
      },
    ],
  }),

  monk: makeSystemClass({
    id: "monk",
    name: "Monge",
    description: "Artista marcial veloz que canaliza energia Ki em golpes e defesa sem armadura.",
    hitDie: 8,
    primaryAbility: "DES e SAB",
    tags: ["martial", "ki"],
    savingThrowProficiencies: ["str", "dex"],
    weaponProficiencies: ["simple", "Espada Curta"],
    subclassLevel: 3,
    subclasses: [
      {
        id: "open_hand",
        name: "Caminho da Mão Aberta",
        description: "Derruba e empurra inimigos com Rajada de Golpes.",
      },
      {
        id: "shadow",
        name: "Caminho da Sombra",
        description: "Artes furtivas e teleporte entre sombras.",
      },
    ],
    resources: [
      {
        id: "ki_points",
        name: "Pontos de Ki",
        minLevel: 2,
        maxFormula: "@class.monk.level",
        resetOn: "short_rest",
      },
    ],
    features: [
      {
        id: "monk-unarmored-defense",
        name: "Defesa sem Armadura (10 + DES + SAB)",
        description: "CA base 10 + DES + SAB enquanto sem armadura nem escudo.",
        minLevel: 1,
        effect: {
          id: "class-monk-unarmored",
          name: "Defesa sem Armadura (Monge)",
          source: "classe:monge",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [{ target: "combat:ac", phase: "base", formula: "10 + @dex.mod + @wis.mod" }],
        },
      },
      {
        id: "monk-unarmored-movement",
        name: "Movimento sem Armadura (+3m)",
        description: "Nível 2: +3m de deslocamento (+4,5m no nv 6, +6m no nv 10).",
        minLevel: 2,
        effect: {
          id: "class-monk-speed",
          name: "Movimento sem Armadura",
          source: "classe:monge",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [
            {
              target: "combat:speed",
              phase: "flat",
              formula: "if(@class.monk.level >= 10, 6, if(@class.monk.level >= 6, 4.5, 3))",
            },
          ],
        },
      },
    ],
  }),

  paladin: makeSystemClass({
    id: "paladin",
    name: "Paladino",
    description: "Guerreiro sagrado de armadura pesada, Destruição Divina e Auras protetoras.",
    hitDie: 10,
    primaryAbility: "FOR e CAR",
    tags: ["martial", "divine", "caster"],
    savingThrowProficiencies: ["wis", "cha"],
    armorProficiencies: ["light", "medium", "heavy", "shield"],
    weaponProficiencies: ["simple", "martial"],
    subclassLevel: 3,
    subclasses: [
      {
        id: "devotion",
        name: "Juramento da Devoção",
        description: "Arma Sagrada e proteção contra encantamentos.",
      },
      {
        id: "vengeance",
        name: "Juramento da Vingança",
        description: "Voto de Inimizade para vantagem implacável.",
      },
    ],
    spellcasting: { ability: "cha", progression: "half", preparationMode: "prepared", minLevel: 2 },
    resources: [
      {
        id: "lay_on_hands",
        name: "Cura pelas Mãos (PV)",
        minLevel: 1,
        maxFormula: "@class.paladin.level * 5",
        resetOn: "long_rest",
      },
    ],
    features: [
      {
        id: "divine-smite",
        name: "Destruição Divina",
        description:
          "Nível 2: gasta espaço de magia ao acertar corpo a corpo para causar +2d8 radiante (+1d8/círculo).",
        minLevel: 2,
      },
      {
        id: "aura-of-protection",
        name: "Aura de Proteção (+CAR em Salvaguardas)",
        description:
          "Nível 6: soma seu modificador de Carisma (mínimo +1) em todas as Salvaguardas.",
        minLevel: 6,
        effect: {
          id: "class-paladin-aura",
          name: "Aura de Proteção",
          source: "classe:paladino",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [{ target: "save", phase: "flat", formula: "max(1, @cha.mod)" }],
        },
      },
    ],
  }),

  ranger: makeSystemClass({
    id: "ranger",
    name: "Patrulheiro",
    description: "Rastreador e caçador das fronteiras, combinando combate marcial e magia primal.",
    hitDie: 10,
    primaryAbility: "DES e SAB",
    tags: ["martial", "primal", "caster"],
    savingThrowProficiencies: ["str", "dex"],
    armorProficiencies: ["light", "medium", "shield"],
    weaponProficiencies: ["simple", "martial"],
    subclassLevel: 3,
    subclasses: [
      {
        id: "hunter",
        name: "Caçador",
        description: "Matador de Colossos (+1d8 dano em alvos feridos).",
      },
      {
        id: "beastmaster",
        name: "Mestre das Feras",
        description: "Luta ao lado de um companheiro animal.",
      },
    ],
    spellcasting: { ability: "wis", progression: "half", preparationMode: "known", minLevel: 2 },
    features: [
      {
        id: "ranger-fighting-archery",
        name: "Estilo de Luta: Arquearia (+2 Atq à Distância)",
        description: "Nível 2: +2 nas jogadas de ataque com armas à distância.",
        minLevel: 2,
        effect: {
          id: "class-ranger-archery",
          name: "Arquearia (+2 Atq Dist.)",
          source: "classe:patrulheiro",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [
            {
              target: "roll:attack",
              phase: "flat",
              formula: "2",
              requireTags: ["ranged", "weapon"],
            },
          ],
        },
      },
    ],
  }),
};

/**
 * Computes official D&D 5e multiclass spell slots + separate Pact Magic slots
 * purely from the character's classes and their ClassDefinition.spellcasting specs.
 */
export function computeClassSpellcastingSlots(
  classes: BaseCharacter["classes"],
  classCatalog: Record<string, ClassDefinition>,
): {
  primaryAbility?: string;
  preparationMode?: "prepared" | "known";
  slots: SpellSlotPool[];
  pactSlots?: PactSlotPool;
} {
  let effectiveCasterLevel = 0;
  let pactLevel = 0;
  let primaryAbility: string | undefined;
  let preparationMode: "prepared" | "known" | undefined;

  for (const entry of classes) {
    const def = classCatalog[entry.classId];
    const sc = def?.spellcasting;
    if (!sc) continue;
    const minLvl = sc.minLevel ?? 1;
    if (entry.level < minLvl) continue;

    if (!primaryAbility) {
      primaryAbility = sc.ability;
      preparationMode = sc.preparationMode;
    }

    if (sc.progression === "pact") {
      pactLevel += entry.level;
    } else if (sc.progression === "full") {
      effectiveCasterLevel += entry.level;
    } else if (sc.progression === "half") {
      effectiveCasterLevel += Math.floor(entry.level / 2);
    } else if (sc.progression === "third") {
      effectiveCasterLevel += Math.floor(entry.level / 3);
    }
  }

  const slots =
    effectiveCasterLevel > 0 ? buildStandardSpellSlots(effectiveCasterLevel, "full") : [];

  let pactSlots: PactSlotPool | undefined;
  if (pactLevel > 0) {
    const slotLevel = Math.min(5, Math.ceil(pactLevel / 2));
    const max = pactLevel >= 17 ? 4 : pactLevel >= 11 ? 3 : pactLevel >= 2 ? 2 : 1;
    pactSlots = { slotLevel, current: max, max };
  }

  return { primaryAbility, preparationMode, slots, pactSlots };
}

/**
 * Syncs a character's proficiencies, primary saving throws, class resources, and spell slots
 * whenever classes/levels/subclasses change — while preserving existing user customizations.
 */
export function syncCharacterWithClasses(
  base: BaseCharacter,
  classCatalog: Record<string, ClassDefinition>,
): BaseCharacter {
  const currentProfs = base.proficiencies ?? createEmptyProficiencies();
  const armors = new Set(currentProfs.armors);
  const weapons = new Set(currentProfs.weapons);
  const nextSaves = { ...base.savingThrows };
  const nextResources: ResourceState[] = [...base.resources];
  const nextActiveEffects = [...(base.activeEffects ?? [])];

  base.classes.forEach((entry, idx) => {
    const def = classCatalog[entry.classId];
    if (!def) return;

    // Primary class (index 0) grants saving throw proficiencies
    if (idx === 0) {
      for (const saveId of def.savingThrowProficiencies) {
        if (!nextSaves[saveId] || nextSaves[saveId] === "none") {
          nextSaves[saveId] = "proficient";
        }
      }
    }

    for (const a of def.armorProficiencies ?? []) armors.add(a);
    for (const w of def.weaponProficiencies ?? []) weapons.add(w);

    for (const res of def.resources ?? []) {
      if (entry.level < res.minLevel) continue;
      const reqSub = res.requiredSubclassId ?? res.subclassId;
      if (reqSub && reqSub !== entry.subclassId) continue;
      if (!nextResources.some((r) => r.id === res.id)) {
        const initCount = Number.parseInt(res.maxFormula, 10) || 1;
        nextResources.push({
          id: res.id,
          name: res.name,
          current: Math.max(1, initCount),
          maxFormula: res.maxFormula,
          resetOn: res.resetOn,
        });
      }
    }

    // Sync situational class/subclass feature effects (enabled === false) into activeEffects as toggles
    for (const feat of def.features ?? []) {
      if (entry.level < feat.minLevel) continue;
      const reqSub = feat.requiredSubclassId ?? feat.subclassId;
      if (reqSub && reqSub !== entry.subclassId) continue;
      if (feat.effect && feat.effect.enabled === false) {
        if (!nextActiveEffects.some((e) => e.id === feat.effect?.id)) {
          nextActiveEffects.push({
            ...JSON.parse(JSON.stringify(feat.effect)),
            enabled: false,
            modifiers: feat.effect.modifiers ?? [],
            defenses: feat.effect.defenses ?? [],
          });
        }
      }
    }
  });

  // Sync spellcasting slots if any class grants spellcasting
  const computedSc = computeClassSpellcastingSlots(base.classes, classCatalog);
  let nextSpellcasting: SpellcastingConfig | undefined = base.spellcasting;
  if (computedSc.primaryAbility) {
    const prevSlots = base.spellcasting?.slots ?? [];
    const mergedSlots = computedSc.slots.map((slot) => {
      const prev = prevSlots.find((s) => s.level === slot.level);
      if (!prev) return slot;
      const diff = Math.max(0, slot.max - prev.max);
      return {
        ...slot,
        current: Math.min(slot.max, prev.current + diff),
      };
    });

    const prevPact = base.spellcasting?.pactSlots;
    const mergedPact = computedSc.pactSlots
      ? prevPact
        ? {
            ...computedSc.pactSlots,
            current: Math.min(
              computedSc.pactSlots.max,
              prevPact.current + Math.max(0, computedSc.pactSlots.max - prevPact.max),
            ),
          }
        : computedSc.pactSlots
      : base.spellcasting?.pactSlots;

    nextSpellcasting = {
      ability: base.spellcasting?.ability ?? computedSc.primaryAbility,
      preparationMode:
        base.spellcasting?.preparationMode ?? computedSc.preparationMode ?? "prepared",
      maxPreparedFormula: base.spellcasting?.maxPreparedFormula,
      attackBonusFormula: base.spellcasting?.attackBonusFormula,
      saveDcFormula: base.spellcasting?.saveDcFormula,
      slots: mergedSlots,
      pactSlots: mergedPact,
    };
  }

  return {
    ...base,
    savingThrows: nextSaves,
    resources: nextResources,
    activeEffects: nextActiveEffects,
    spellcasting: nextSpellcasting,
    proficiencies: {
      ...currentProfs,
      armors: Array.from(armors),
      weapons: Array.from(weapons),
    },
  };
}
