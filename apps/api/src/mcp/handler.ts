import {
  type ActionDefinition,
  type ArmorSpec,
  type BaseCharacter,
  CORE_VERSION,
  DND5E_BASE_RULESET,
  type Effect,
  type EquipmentItem,
  STARTER_CLASS_CATALOG,
  catalogItemToEquipment,
  computeEffectiveCharacter,
  evaluateFormula,
  toggleEquipItem,
} from "@vellum/core";
import type { AccountStore, PublicUser } from "../auth/store.js";
import type { ItemDatabaseStore } from "../items/store.js";

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

const MCP_TOOLS = [
  {
    name: "whoami",
    description: "Retorna os dados da conta autenticada no Vellum.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_characters",
    description: "Lista todas as fichas de personagem da conta autenticada (com resumo efetivo).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "get_character",
    description: "Retorna a ficha base e a ficha efetiva calculada pelo @vellum/core.",
    inputSchema: {
      type: "object",
      properties: { characterId: { type: "string" } },
      required: ["characterId"],
    },
  },
  {
    name: "create_character",
    description:
      "Cria uma nova ficha na conta do usuário (pode informar atributos, classes/multiclasse, perícias, HP, recursos, equipamentos, buffs e ações).",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        template: { type: "string", enum: ["blank", "demo"] },
        classId: { type: "string" },
        classes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              classId: { type: "string" },
              level: { type: "number" },
              subclassId: { type: "string" },
            },
            required: ["classId", "level"],
          },
        },
        attributes: { type: "object" },
        savingThrows: { type: "object" },
        skills: { type: "object" },
        hpMax: { type: "number" },
        baseSpeed: { type: "number" },
        baseAcFormula: { type: "string" },
      },
      required: ["name"],
    },
  },
  {
    name: "update_character",
    description: "Atualiza campos de uma ficha existente na conta do usuário.",
    inputSchema: {
      type: "object",
      properties: {
        characterId: { type: "string" },
        patch: { type: "object" },
      },
      required: ["characterId", "patch"],
    },
  },
  {
    name: "delete_character",
    description: "Remove uma ficha da conta do usuário.",
    inputSchema: {
      type: "object",
      properties: { characterId: { type: "string" } },
      required: ["characterId"],
    },
  },
  {
    name: "add_effect",
    description: "Adiciona um buff, debuff ou passiva estruturada ao pipeline de uma ficha.",
    inputSchema: {
      type: "object",
      properties: {
        characterId: { type: "string" },
        effect: { type: "object" },
      },
      required: ["characterId", "effect"],
    },
  },
  {
    name: "add_action",
    description: "Adiciona um ataque ou ação rápida (1 toque) a uma ficha.",
    inputSchema: {
      type: "object",
      properties: {
        characterId: { type: "string" },
        action: { type: "object" },
      },
      required: ["characterId", "action"],
    },
  },
  {
    name: "add_equipment",
    description: "Adiciona um equipamento/item (com efeito opcional) a uma ficha.",
    inputSchema: {
      type: "object",
      properties: {
        characterId: { type: "string" },
        item: { type: "object" },
      },
      required: ["characterId", "item"],
    },
  },
  {
    name: "roll_formula",
    description:
      "Avalia uma fórmula de dados no @vellum/core (opcionalmente usando variáveis de uma ficha).",
    inputSchema: {
      type: "object",
      properties: {
        expression: { type: "string" },
        characterId: { type: "string" },
      },
      required: ["expression"],
    },
  },
  {
    name: "list_catalog_items",
    description:
      "Busca armaduras e itens na Database Geral compartilhada (D&D 5e padrão + itens customizados de campanhas).",
    inputSchema: {
      type: "object",
      properties: {
        category: { type: "string" },
        armorType: {
          type: "string",
          enum: ["light", "medium", "heavy", "shield", "custom", "all"],
        },
        query: { type: "string" },
        tag: { type: "string" },
      },
    },
  },
  {
    name: "create_catalog_armor",
    description:
      "Cria uma nova armadura ou escudo personalizado na Database Geral compartilhada (disponível para todas as mesas).",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        armorType: { type: "string", enum: ["light", "medium", "heavy", "shield"] },
        baseAc: { type: "number" },
        dexBonusCap: { type: ["number", "null"] },
        minStrength: { type: "number" },
        stealthDisadvantage: { type: "boolean" },
        magicBonus: { type: "number" },
        tags: { type: "array", items: { type: "string" } },
        description: { type: "string" },
        imageUrl: { type: "string" },
        weightKg: { type: "number" },
        costGp: { type: "number" },
      },
      required: ["name", "armorType", "baseAc"],
    },
  },
  {
    name: "equip_catalog_item",
    description:
      "Adiciona um item/armadura da Database Geral a uma ficha (com opção de já equipar, respeitando 1 armadura + 1 escudo).",
    inputSchema: {
      type: "object",
      properties: {
        characterId: { type: "string" },
        catalogItemId: { type: "string" },
        equip: { type: "boolean" },
      },
      required: ["characterId", "catalogItemId"],
    },
  },
];

function toolResult(data: unknown, isError = false) {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    isError,
  };
}

export function handleMcpRequest(
  accounts: AccountStore,
  user: PublicUser,
  body: JsonRpcRequest,
  itemsDb?: ItemDatabaseStore,
): JsonRpcResponse | null {
  const id = body.id ?? null;

  if (body.method === "notifications/initialized") {
    return null;
  }

  if (body.method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        serverInfo: {
          name: "vellum-mcp",
          version: CORE_VERSION,
        },
        capabilities: {
          tools: {},
        },
      },
    };
  }

  if (body.method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: MCP_TOOLS,
      },
    };
  }

  if (body.method !== "tools/call") {
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method "${body.method}" not found` },
    };
  }

  const params = body.params ?? {};
  const toolName = String(params.name ?? "");
  const args = (params.arguments ?? {}) as Record<string, unknown>;

  try {
    switch (toolName) {
      case "whoami":
        return { jsonrpc: "2.0", id, result: toolResult({ user }) };

      case "list_characters": {
        const list = accounts.listCharacters(user.id).map((char) => {
          const eff = computeEffectiveCharacter(DND5E_BASE_RULESET, char, {
            classCatalog: STARTER_CLASS_CATALOG,
          });
          return {
            id: char.id,
            name: char.name,
            level: eff.level,
            classes: char.classes,
            hp: eff.hp,
            ac: eff.combat.ac,
          };
        });
        return { jsonrpc: "2.0", id, result: toolResult({ characters: list }) };
      }

      case "get_character": {
        const charId = String(args.characterId ?? "");
        const char = accounts.getCharacter(user.id, charId);
        if (!char) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Ficha não encontrada." }, true),
          };
        }
        const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, char, {
          classCatalog: STARTER_CLASS_CATALOG,
        });
        return { jsonrpc: "2.0", id, result: toolResult({ base: char, effective }) };
      }

      case "create_character": {
        const name = String(args.name ?? "Novo Personagem");
        const template = args.template === "demo" ? "demo" : "blank";
        const classId = typeof args.classId === "string" ? args.classId : "fighter";
        const created = accounts.createCharacter(user.id, { name, template, classId });

        // Apply optional initial fields right away
        const patched: BaseCharacter = {
          ...created,
          classes: Array.isArray(args.classes)
            ? (args.classes as BaseCharacter["classes"])
            : created.classes,
          attributes:
            args.attributes && typeof args.attributes === "object"
              ? { ...created.attributes, ...(args.attributes as Record<string, number>) }
              : created.attributes,
          savingThrows:
            args.savingThrows && typeof args.savingThrows === "object"
              ? (args.savingThrows as BaseCharacter["savingThrows"])
              : created.savingThrows,
          skills:
            args.skills && typeof args.skills === "object"
              ? (args.skills as BaseCharacter["skills"])
              : created.skills,
          hp:
            typeof args.hpMax === "number"
              ? { current: args.hpMax, maxBase: args.hpMax, temp: 0 }
              : created.hp,
          baseSpeed: typeof args.baseSpeed === "number" ? args.baseSpeed : created.baseSpeed,
          baseAcFormula:
            typeof args.baseAcFormula === "string" ? args.baseAcFormula : created.baseAcFormula,
        };

        // Validate through @vellum/core before persisting
        const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, patched, {
          classCatalog: STARTER_CLASS_CATALOG,
        });
        const saved = accounts.updateCharacter(user.id, created.id, patched) ?? patched;
        return { jsonrpc: "2.0", id, result: toolResult({ character: saved, effective }) };
      }

      case "update_character": {
        const charId = String(args.characterId ?? "");
        const existing = accounts.getCharacter(user.id, charId);
        if (!existing) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Ficha não encontrada." }, true),
          };
        }
        const patch = (args.patch ?? {}) as Partial<BaseCharacter>;
        const merged: BaseCharacter = {
          ...existing,
          ...patch,
          id: existing.id,
          attributes: patch.attributes
            ? { ...existing.attributes, ...patch.attributes }
            : existing.attributes,
          hp: patch.hp ? { ...existing.hp, ...patch.hp } : existing.hp,
        };
        const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, merged, {
          classCatalog: STARTER_CLASS_CATALOG,
        });
        const saved = accounts.updateCharacter(user.id, existing.id, merged);
        return { jsonrpc: "2.0", id, result: toolResult({ character: saved, effective }) };
      }

      case "delete_character": {
        const charId = String(args.characterId ?? "");
        const ok = accounts.deleteCharacter(user.id, charId);
        return {
          jsonrpc: "2.0",
          id,
          result: toolResult({ deleted: ok }, !ok),
        };
      }

      case "add_effect": {
        const charId = String(args.characterId ?? "");
        const existing = accounts.getCharacter(user.id, charId);
        if (!existing) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Ficha não encontrada." }, true),
          };
        }
        const rawEffect = (args.effect ?? {}) as Partial<Effect>;
        const effect: Effect = {
          id: rawEffect.id ?? `eff-${Date.now().toString(36)}`,
          name: rawEffect.name ?? "Efeito",
          source: rawEffect.source ?? "mcp:custom",
          enabled: rawEffect.enabled ?? true,
          duration: rawEffect.duration ?? { type: "permanent" },
          stacking: rawEffect.stacking,
          modifiers: rawEffect.modifiers ?? [],
          defenses: rawEffect.defenses,
          hooks: rawEffect.hooks,
        };
        const updated: BaseCharacter = {
          ...existing,
          activeEffects: [effect, ...existing.activeEffects],
        };
        const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, updated, {
          classCatalog: STARTER_CLASS_CATALOG,
        });
        accounts.updateCharacter(user.id, existing.id, updated);
        return { jsonrpc: "2.0", id, result: toolResult({ effect, effective }) };
      }

      case "add_action": {
        const charId = String(args.characterId ?? "");
        const existing = accounts.getCharacter(user.id, charId);
        if (!existing) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Ficha não encontrada." }, true),
          };
        }
        const rawAction = (args.action ?? {}) as Partial<ActionDefinition>;
        const action: ActionDefinition = {
          id: rawAction.id ?? `act-${Date.now().toString(36)}`,
          name: rawAction.name ?? "Nova Ação",
          kind: rawAction.kind ?? "attack",
          tags: rawAction.tags ?? ["weapon", "melee"],
          attackBonusFormula: rawAction.attackBonusFormula,
          criticalThreshold: rawAction.criticalThreshold ?? 20,
          damageFormula: rawAction.damageFormula,
          damageType: rawAction.damageType,
          description: rawAction.description,
        };
        const updated: BaseCharacter = {
          ...existing,
          actions: [...(existing.actions ?? []), action],
        };
        accounts.updateCharacter(user.id, existing.id, updated);
        return { jsonrpc: "2.0", id, result: toolResult({ action }) };
      }

      case "add_equipment": {
        const charId = String(args.characterId ?? "");
        const existing = accounts.getCharacter(user.id, charId);
        if (!existing) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Ficha não encontrada." }, true),
          };
        }
        const rawItem = (args.item ?? {}) as Partial<EquipmentItem>;
        const item: EquipmentItem = {
          id: rawItem.id ?? `eq-${Date.now().toString(36)}`,
          name: rawItem.name ?? "Novo Item",
          category: rawItem.category ?? "gear",
          equipped: rawItem.equipped ?? true,
          description: rawItem.description,
          effect: rawItem.effect,
        };
        const updated: BaseCharacter = {
          ...existing,
          equipment: [item, ...(existing.equipment ?? [])],
        };
        const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, updated, {
          classCatalog: STARTER_CLASS_CATALOG,
        });
        accounts.updateCharacter(user.id, existing.id, updated);
        return { jsonrpc: "2.0", id, result: toolResult({ item, effective }) };
      }

      case "roll_formula": {
        const expr = String(args.expression ?? "");
        const charId = typeof args.characterId === "string" ? args.characterId : undefined;
        const char = charId ? accounts.getCharacter(user.id, charId) : null;
        const eff = char
          ? computeEffectiveCharacter(DND5E_BASE_RULESET, char, {
              classCatalog: STARTER_CLASS_CATALOG,
            })
          : undefined;
        const rolled = evaluateFormula(expr, { context: eff?.variables });
        return { jsonrpc: "2.0", id, result: toolResult(rolled) };
      }

      case "list_catalog_items": {
        if (!itemsDb) {
          return { jsonrpc: "2.0", id, result: toolResult({ items: [] }) };
        }
        const items = itemsDb.list({
          category: typeof args.category === "string" ? args.category : undefined,
          armorType: typeof args.armorType === "string" ? args.armorType : undefined,
          query: typeof args.query === "string" ? args.query : undefined,
          tag: typeof args.tag === "string" ? args.tag : undefined,
        });
        return { jsonrpc: "2.0", id, result: toolResult({ items }) };
      }

      case "create_catalog_armor": {
        if (!itemsDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de itens indisponível." }, true),
          };
        }
        const armorType = String(args.armorType ?? "medium") as ArmorSpec["armorType"];
        const defaultCap = armorType === "light" ? null : armorType === "heavy" ? 0 : 2;
        const dexBonusCap =
          args.dexBonusCap === null
            ? null
            : typeof args.dexBonusCap === "number"
              ? args.dexBonusCap
              : defaultCap;
        const item = itemsDb.create(user.username, {
          name: String(args.name ?? "Armadura Customizada"),
          category: armorType === "shield" ? "shield" : "armor",
          tags: Array.isArray(args.tags) ? (args.tags as string[]) : undefined,
          description: typeof args.description === "string" ? args.description : undefined,
          imageUrl: typeof args.imageUrl === "string" ? args.imageUrl : undefined,
          weightKg: typeof args.weightKg === "number" ? args.weightKg : undefined,
          costGp: typeof args.costGp === "number" ? args.costGp : undefined,
          armor: {
            armorType,
            baseAc: Number(args.baseAc ?? 12),
            dexBonusCap,
            minStrength: typeof args.minStrength === "number" ? args.minStrength : undefined,
            stealthDisadvantage: Boolean(args.stealthDisadvantage),
            magicBonus: typeof args.magicBonus === "number" ? args.magicBonus : undefined,
          },
        });
        return { jsonrpc: "2.0", id, result: toolResult({ item }) };
      }

      case "equip_catalog_item": {
        if (!itemsDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de itens indisponível." }, true),
          };
        }
        const charId = String(args.characterId ?? "");
        const catalogItemId = String(args.catalogItemId ?? "");
        const existing = accounts.getCharacter(user.id, charId);
        const catalogItem = itemsDb.get(catalogItemId);
        if (!existing || !catalogItem) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Ficha ou item do catálogo não encontrado." }, true),
          };
        }
        const newInstance = catalogItemToEquipment(catalogItem, { equipped: false });
        let nextEquip = [newInstance, ...(existing.equipment ?? [])];
        if (args.equip !== false) {
          nextEquip = toggleEquipItem(nextEquip, newInstance.id);
        }
        const updated: BaseCharacter = { ...existing, equipment: nextEquip };
        const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, updated, {
          classCatalog: STARTER_CLASS_CATALOG,
        });
        accounts.updateCharacter(user.id, existing.id, updated);
        return { jsonrpc: "2.0", id, result: toolResult({ item: newInstance, effective }) };
      }

      default:
        return {
          jsonrpc: "2.0",
          id,
          result: toolResult({ error: `Tool "${toolName}" não encontrada.` }, true),
        };
    }
  } catch (err) {
    return {
      jsonrpc: "2.0",
      id,
      result: toolResult(
        { error: err instanceof Error ? err.message : "Erro ao executar tool MCP." },
        true,
      ),
    };
  }
}
