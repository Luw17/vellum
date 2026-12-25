import type { Effect } from "../types.js";

export interface ConditionPreset {
  id: string;
  name: string;
  summary: string;
  effect: Effect;
}

export const DND5E_STANDARD_CONDITIONS: ConditionPreset[] = [
  {
    id: "cond-prone",
    name: "Caído",
    summary: "Desvantagem em ataques; levantar custa metade do deslocamento.",
    effect: {
      id: "eff-cond-prone",
      name: "Condição: Caído",
      source: "condition:prone",
      enabled: true,
      duration: { type: "scene" },
      modifiers: [],
      disadvantageTags: ["attack"],
    },
  },
  {
    id: "cond-poisoned",
    name: "Envenenado",
    summary: "Desvantagem em jogadas de ataque e testes de habilidade.",
    effect: {
      id: "eff-cond-poisoned",
      name: "Condição: Envenenado",
      source: "condition:poisoned",
      enabled: true,
      duration: { type: "scene" },
      modifiers: [],
      disadvantageTags: ["attack", "check"],
    },
  },
  {
    id: "cond-frightened",
    name: "Amedrontado",
    summary: "Desvantagem em testes e ataques enquanto a fonte do medo estiver à vista.",
    effect: {
      id: "eff-cond-frightened",
      name: "Condição: Amedrontado",
      source: "condition:frightened",
      enabled: true,
      duration: { type: "scene" },
      modifiers: [],
      disadvantageTags: ["attack", "check"],
    },
  },
  {
    id: "cond-blinded",
    name: "Cego",
    summary: "Desvantagem em ataques; ataques contra você têm vantagem.",
    effect: {
      id: "eff-cond-blinded",
      name: "Condição: Cego",
      source: "condition:blinded",
      enabled: true,
      duration: { type: "scene" },
      modifiers: [],
      disadvantageTags: ["attack"],
    },
  },
  {
    id: "cond-grappled",
    name: "Agarrado",
    summary: "Deslocamento reduzido a 0m.",
    effect: {
      id: "eff-cond-grappled",
      name: "Condição: Agarrado",
      source: "condition:grappled",
      enabled: true,
      duration: { type: "scene" },
      modifiers: [{ target: "combat:speed", phase: "override", overrideOp: "set", formula: "0" }],
    },
  },
  {
    id: "cond-restrained",
    name: "Contido",
    summary: "Deslocamento 0m; Desvantagem em ataques e Salvaguardas de DES.",
    effect: {
      id: "eff-cond-restrained",
      name: "Condição: Contido",
      source: "condition:restrained",
      enabled: true,
      duration: { type: "scene" },
      modifiers: [{ target: "combat:speed", phase: "override", overrideOp: "set", formula: "0" }],
      disadvantageTags: ["attack", "save:dex"],
    },
  },
  {
    id: "cond-paralyzed",
    name: "Paralisado",
    summary:
      "Incapacitado, deslocamento 0m; falha automática em Salv. FOR/DES; críticos corpo a corpo.",
    effect: {
      id: "eff-cond-paralyzed",
      name: "Condição: Paralisado",
      source: "condition:paralyzed",
      enabled: true,
      duration: { type: "scene" },
      modifiers: [{ target: "combat:speed", phase: "override", overrideOp: "set", formula: "0" }],
    },
  },
  {
    id: "cond-stunned",
    name: "Atordoado",
    summary: "Incapacitado, não se move; falha automática em Salvaguardas de FOR e DES.",
    effect: {
      id: "eff-cond-stunned",
      name: "Condição: Atordoado",
      source: "condition:stunned",
      enabled: true,
      duration: { type: "scene" },
      modifiers: [{ target: "combat:speed", phase: "override", overrideOp: "set", formula: "0" }],
    },
  },
  {
    id: "cond-invisible",
    name: "Invisível",
    summary: "Vantagem em ataques e Furtividade; ataques contra você têm desvantagem.",
    effect: {
      id: "eff-cond-invisible",
      name: "Condição: Invisível",
      source: "condition:invisible",
      enabled: true,
      duration: { type: "scene" },
      modifiers: [],
      advantageTags: ["attack", "skill:stealth"],
    },
  },
  {
    id: "cond-exhaustion-1",
    name: "Exaustão (Nv 1)",
    summary: "Desvantagem em todos os testes de habilidade.",
    effect: {
      id: "eff-cond-exhaustion-1",
      name: "Condição: Exaustão (Nv 1)",
      source: "condition:exhaustion",
      enabled: true,
      duration: { type: "permanent" },
      modifiers: [],
      disadvantageTags: ["check"],
    },
  },
];
