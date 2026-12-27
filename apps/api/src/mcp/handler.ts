import {
  type ActionDefinition,
  type ArmorSpec,
  type BaseCharacter,
  CORE_VERSION,
  type CharacterNote,
  type ClassDefinition,
  type CompanionEntry,
  type CurrencyWallet,
  DND5E_BASE_RULESET,
  type Effect,
  type EquipmentItem,
  type InventoryItem,
  type ResourceState,
  STARTER_CLASS_CATALOG,
  applyRaceToCharacter,
  catalogFeatToCharacterFeat,
  catalogItemToEquipment,
  catalogSpellToCharacterSpell,
  computeEffectiveCharacter,
  evaluateFormula,
  normalizeProficiencies,
  syncItemGrantedSpells,
  toggleEquipItem,
} from "@vellum/core";
import type { AccountStore, PublicUser } from "../auth/store.js";
import type { CampaignStore } from "../campaigns/store.js";
import type { ClassDatabaseStore } from "../classes/store.js";
import type { FeatDatabaseStore } from "../feats/store.js";
import type { ItemDatabaseStore } from "../items/store.js";
import type { MonsterDatabaseStore } from "../monsters/store.js";
import type { CampaignNoteStore } from "../notes/store.js";
import type { RaceDatabaseStore } from "../races/store.js";
import type { SpellDatabaseStore } from "../spells/store.js";
import {
  MCP_FULL_GUIDE_MD,
  MCP_GUIDE_PROMPT_NAME,
  MCP_GUIDE_RESOURCE_URI,
  MCP_INITIALIZE_INSTRUCTIONS,
} from "./guide.js";

export interface McpStores {
  itemsDb?: ItemDatabaseStore;
  spellsDb?: SpellDatabaseStore;
  featsDb?: FeatDatabaseStore;
  racesDb?: RaceDatabaseStore;
  classesDb?: ClassDatabaseStore;
  monstersDb?: MonsterDatabaseStore;
  campaigns?: CampaignStore;
  campaignNotes?: CampaignNoteStore;
}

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
    name: "get_mcp_guide",
    description:
      "[LEIA PRIMEIRO] Retorna o guia completo e sempre atualizado do servidor MCP do Vellum (todas as 48 tools, schemas exatos, fórmulas @vellum/core, combate modular, damageParts, rollTables/Wild Brew, coleções de classe e erros comuns). Chame antes de criar ou editar conteúdo complexo.",
    inputSchema: { type: "object", properties: {} },
  },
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
        campaignId: { type: "string" },
        xp: { type: "number" },
        avatarUrl: { type: "string" },
        proficiencies: { type: "object" },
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
      "Adiciona um item/armadura/arma/acessório da Database Geral a uma ficha (com opção de já equipar e sintonizar).",
    inputSchema: {
      type: "object",
      properties: {
        characterId: { type: "string" },
        catalogItemId: { type: "string" },
        equip: { type: "boolean" },
        attune: { type: "boolean" },
      },
      required: ["characterId", "catalogItemId"],
    },
  },
  {
    name: "create_catalog_item",
    description:
      "Cria qualquer item (arma, armadura, escudo, acessório mágico com efeito/sintonização ou item de aventura) na Database Geral compartilhada.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        category: { type: "string", enum: ["weapon", "armor", "shield", "accessory", "gear"] },
        rarity: { type: "string", enum: ["common", "uncommon", "rare", "very_rare", "legendary"] },
        accessorySlot: { type: "string" },
        requiresAttunement: { type: "boolean" },
        tags: { type: "array", items: { type: "string" } },
        description: { type: "string" },
        imageUrl: { type: "string" },
        weightKg: { type: "number" },
        costGp: { type: "number" },
        armor: { type: "object" },
        weapon: { type: "object" },
        effect: { type: "object" },
        grantedSpellIds: { type: "array", items: { type: "string" } },
        grantedCollections: { type: "array", items: { type: "object" } },
        grantedCollectionsActivation: { type: "string", enum: ["equipped", "carried"] },
      },
      required: ["name", "category"],
    },
  },
  {
    name: "list_catalog_spells",
    description:
      "Lista magias e receitas da Database Geral (padrão D&D 5e com tag 'magia' + customizadas com qualquer tag como 'petisco').",
    inputSchema: {
      type: "object",
      properties: {
        level: { type: "number" },
        tag: { type: "string" },
        query: { type: "string" },
      },
    },
  },
  {
    name: "create_catalog_spell",
    description: "Cria uma nova magia (ex.: Magia de Sangue, Poção, Homebrew) na Database Geral.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        level: { type: "number" },
        school: { type: "string" },
        castingTime: { type: "string" },
        range: { type: "string" },
        duration: { type: "string" },
        concentration: { type: "boolean" },
        ritual: { type: "boolean" },
        components: { type: "array", items: { type: "string" } },
        actionKind: { type: "string", enum: ["attack", "save", "heal", "buff", "utility"] },
        damageFormula: { type: "string" },
        damageType: { type: "string" },
        healFormula: { type: "string" },
        saveAttribute: { type: "string" },
        higherLevelFormula: { type: "string" },
        cantripScaling: { type: "boolean" },
        effect: { type: "object" },
        classes: { type: "array", items: { type: "string" } },
        tags: { type: "array", items: { type: "string" } },
        description: { type: "string" },
      },
      required: ["name", "level", "school"],
    },
  },
  {
    name: "add_spell_to_character",
    description: "Adiciona uma magia da Database Geral ao grimório de uma ficha.",
    inputSchema: {
      type: "object",
      properties: {
        characterId: { type: "string" },
        catalogSpellId: { type: "string" },
        prepared: { type: "boolean" },
      },
      required: ["characterId", "catalogSpellId"],
    },
  },
  {
    name: "list_catalog_feats",
    description: "Lista talentos da Database Geral.",
    inputSchema: { type: "object", properties: { query: { type: "string" } } },
  },
  {
    name: "create_catalog_feat",
    description: "Cria um novo talento na Database Geral compartilhada.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        category: { type: "string" },
        prerequisite: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
        description: { type: "string" },
        effect: { type: "object" },
        grantedSpellIds: { type: "array", items: { type: "string" } },
        grantedSaveProficiencies: { type: "array", items: { type: "string" } },
        grantedResource: { type: "object" },
      },
      required: ["name"],
    },
  },
  {
    name: "add_feat_to_character",
    description:
      "Adiciona um talento da Database Geral a uma ficha (com suporte a escolhas de atributo/magias e concessão automática de magias e recursos).",
    inputSchema: {
      type: "object",
      properties: {
        characterId: { type: "string" },
        catalogFeatId: { type: "string" },
        selectedAbility: { type: "string" },
        selectedSpellIds: { type: "array", items: { type: "string" } },
      },
      required: ["characterId", "catalogFeatId"],
    },
  },
  {
    name: "list_catalog_races",
    description: "Lista raças/espécies da Database Geral.",
    inputSchema: { type: "object", properties: { query: { type: "string" } } },
  },
  {
    name: "create_catalog_race",
    description:
      "Cria uma nova raça/espécie homebrew na Database Geral (com suporte a choices, grantedSpellIds, grantedResource e traits com effect/grantedSpellIds/grantedResource).",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        size: { type: "string" },
        baseSpeed: { type: "number" },
        abilityBonuses: { type: "object" },
        choices: {
          type: "object",
          description:
            "Escolhas opcionais ao aplicar a raça: { abilityIncrease?: { options, amount, count? }, spellPicks?: [{ label, level, schools?, count }] }",
        },
        languages: { type: "array", items: { type: "string" } },
        senses: { type: "array", items: { type: "string" } },
        armorProficiencies: { type: "array", items: { type: "string" } },
        weaponProficiencies: { type: "array", items: { type: "string" } },
        skillProficiencies: { type: "array", items: { type: "string" } },
        grantedSpellIds: { type: "array", items: { type: "string" } },
        grantedResource: {
          type: "object",
          description:
            "Recurso racial concedido automaticamente: { id, name, maxFormula, resetOn }",
        },
        traits: {
          type: "array",
          items: { type: "object" },
          description:
            "Traços raciais (aceita effect com enabled: false para checkbox situacional, grantedSpellIds e grantedResource).",
        },
        tags: { type: "array", items: { type: "string" } },
        description: { type: "string" },
      },
      required: ["name"],
    },
  },
  {
    name: "set_character_race",
    description:
      "Aplica uma raça da Database Geral em uma ficha (concede magias inatas, recursos raciais, efeitos situacionais e aplica escolhas de atributos/magias).",
    inputSchema: {
      type: "object",
      properties: {
        characterId: { type: "string" },
        catalogRaceId: { type: "string" },
        selectedAbilities: {
          type: "array",
          items: { type: "string" },
          description:
            "Atributos escolhidos quando a raça possui choices.abilityIncrease (ex.: ['dex', 'wis']).",
        },
        selectedSpellIds: {
          type: "array",
          items: { type: "string" },
          description:
            "IDs de magias do catálogo escolhidas quando a raça possui choices.spellPicks.",
        },
      },
      required: ["characterId", "catalogRaceId"],
    },
  },
  {
    name: "list_catalog_classes",
    description: "Lista classes (12 D&D 5e + homebrew) da Database Geral.",
    inputSchema: { type: "object", properties: { query: { type: "string" } } },
  },
  {
    name: "create_catalog_class",
    description:
      "Cria uma nova classe homebrew (ex.: Alquimista, Artífice, Cozinheiro, Hemoalquimista) na Database Geral.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        description: { type: "string" },
        hitDie: { type: "number" },
        savingThrowProficiencies: { type: "array", items: { type: "string" } },
        armorProficiencies: { type: "array", items: { type: "string" } },
        weaponProficiencies: { type: "array", items: { type: "string" } },
        subclassLevel: { type: "number" },
        subclasses: { type: "array", items: { type: "object" } },
        spellcasting: { type: "object" },
        resources: { type: "array", items: { type: "object" } },
        classDice: { type: "array", items: { type: "object" } },
        collections: { type: "array", items: { type: "object" } },
        rollTables: { type: "array", items: { type: "object" } },
        features: { type: "array", items: { type: "object" } },
      },
      required: ["name", "hitDie"],
    },
  },
  {
    name: "list_campaigns",
    description: "Lista as campanhas da conta autenticada.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "create_campaign",
    description: "Cria uma nova campanha (como Mestre).",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string" }, description: { type: "string" } },
      required: ["name"],
    },
  },
  {
    name: "patch_campaign",
    description:
      "Altera regras da campanha (ex.: sintonização, XP, adicionar perícias extras como Sedução, tipos de dano como sangue).",
    inputSchema: {
      type: "object",
      properties: {
        campaignId: { type: "string" },
        patch: { type: "object" },
      },
      required: ["campaignId", "patch"],
    },
  },
  {
    name: "add_inventory_item",
    description:
      "Adiciona um item à mochila/estoque da ficha (bombas, poções, munições, ingredientes, com quantidade e fórmula opcional).",
    inputSchema: {
      type: "object",
      properties: { characterId: { type: "string" }, item: { type: "object" } },
      required: ["characterId", "item"],
    },
  },
  {
    name: "update_currency",
    description: "Atualiza a carteira de moedas (cp, sp, ep, gp, pp) de uma ficha.",
    inputSchema: {
      type: "object",
      properties: { characterId: { type: "string" }, currency: { type: "object" } },
      required: ["characterId", "currency"],
    },
  },
  {
    name: "add_resource",
    description:
      "Adiciona um recurso, carga de item (com dawnRollFormula opcional) ou contador (isCounter) à ficha.",
    inputSchema: {
      type: "object",
      properties: { characterId: { type: "string" }, resource: { type: "object" } },
      required: ["characterId", "resource"],
    },
  },
  {
    name: "add_companion",
    description: "Adiciona um pet, familiar ou montaria à ficha.",
    inputSchema: {
      type: "object",
      properties: { characterId: { type: "string" }, companion: { type: "object" } },
      required: ["characterId", "companion"],
    },
  },
  {
    name: "add_note",
    description: "Adiciona uma nota, guia de combate, receita ou texto de lore/legado à ficha.",
    inputSchema: {
      type: "object",
      properties: { characterId: { type: "string" }, note: { type: "object" } },
      required: ["characterId", "note"],
    },
  },
  {
    name: "update_catalog_item",
    description:
      "Atualiza um item customizado existente na Database Geral (ex.: adicionar grantedSpellIds, effect, weapon, tags).",
    inputSchema: {
      type: "object",
      properties: { itemId: { type: "string" }, patch: { type: "object" } },
      required: ["itemId", "patch"],
    },
  },
  {
    name: "delete_catalog_item",
    description: "Remove um item customizado da Database Geral.",
    inputSchema: {
      type: "object",
      properties: { itemId: { type: "string" } },
      required: ["itemId"],
    },
  },
  {
    name: "update_catalog_spell",
    description:
      "Atualiza uma magia ou receita customizada na Database Geral (ex.: adicionar tag 'magia', preencher classes, higherLevelFormula).",
    inputSchema: {
      type: "object",
      properties: { spellId: { type: "string" }, patch: { type: "object" } },
      required: ["spellId", "patch"],
    },
  },
  {
    name: "delete_catalog_spell",
    description: "Remove uma magia ou receita customizada da Database Geral.",
    inputSchema: {
      type: "object",
      properties: { spellId: { type: "string" } },
      required: ["spellId"],
    },
  },
  {
    name: "update_catalog_feat",
    description: "Atualiza um talento customizado na Database Geral.",
    inputSchema: {
      type: "object",
      properties: { featId: { type: "string" }, patch: { type: "object" } },
      required: ["featId", "patch"],
    },
  },
  {
    name: "delete_catalog_feat",
    description: "Remove um talento customizado da Database Geral.",
    inputSchema: {
      type: "object",
      properties: { featId: { type: "string" } },
      required: ["featId"],
    },
  },
  {
    name: "update_catalog_race",
    description: "Atualiza uma raça customizada na Database Geral.",
    inputSchema: {
      type: "object",
      properties: { raceId: { type: "string" }, patch: { type: "object" } },
      required: ["raceId", "patch"],
    },
  },
  {
    name: "delete_catalog_race",
    description: "Remove uma raça customizada da Database Geral.",
    inputSchema: {
      type: "object",
      properties: { raceId: { type: "string" } },
      required: ["raceId"],
    },
  },
  {
    name: "update_catalog_class",
    description:
      "Atualiza uma classe homebrew existente na Database Geral (ex.: adicionar collections, catalogSource, classDice, subclasses, features).",
    inputSchema: {
      type: "object",
      properties: { classId: { type: "string" }, patch: { type: "object" } },
      required: ["classId", "patch"],
    },
  },
  {
    name: "delete_catalog_class",
    description: "Remove uma classe homebrew da Database Geral.",
    inputSchema: {
      type: "object",
      properties: { classId: { type: "string" } },
      required: ["classId"],
    },
  },
  {
    name: "list_catalog_monsters",
    description: "Lista monstros/NPCs da Database Geral (para uso do Mestre em combate).",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" } },
    },
  },
  {
    name: "create_catalog_monster",
    description:
      "Cria um monstro/NPC personalizado na Database Geral (HP, CA, iniciativa, resistências/imunidades/vulnerabilidades e ataques).",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        size: { type: "string" },
        creatureType: { type: "string" },
        cr: { type: "string" },
        hpMax: { type: "number" },
        ac: { type: "number" },
        initiativeBonus: { type: "number" },
        speed: { type: "number" },
        resistances: { type: "array", items: { type: "string" } },
        immunities: { type: "array", items: { type: "string" } },
        vulnerabilities: { type: "array", items: { type: "string" } },
        attacks: { type: "array", items: { type: "object" } },
        notes: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["name", "hpMax", "ac"],
    },
  },
  {
    name: "update_catalog_monster",
    description: "Atualiza um monstro/NPC personalizado na Database Geral.",
    inputSchema: {
      type: "object",
      properties: { monsterId: { type: "string" }, patch: { type: "object" } },
      required: ["monsterId", "patch"],
    },
  },
  {
    name: "delete_catalog_monster",
    description: "Remove um monstro/NPC personalizado da Database Geral.",
    inputSchema: {
      type: "object",
      properties: { monsterId: { type: "string" } },
      required: ["monsterId"],
    },
  },
  {
    name: "transfer_character",
    description:
      "Transfere a propriedade de uma ficha que você possui para outro usuário (somente o dono atual pode transferir; se a ficha pertence a uma campanha, o destinatário precisa ser membro dela).",
    inputSchema: {
      type: "object",
      properties: {
        characterId: { type: "string" },
        targetUsername: { type: "string" },
        targetUserId: { type: "string" },
        campaignId: { type: "string" },
      },
      required: ["characterId"],
    },
  },
  {
    name: "list_campaign_notes",
    description:
      "Lista anotações da campanha visíveis para você (suas notas privadas/públicas + notas públicas de outros membros).",
    inputSchema: {
      type: "object",
      properties: { campaignId: { type: "string" } },
      required: ["campaignId"],
    },
  },
  {
    name: "create_campaign_note",
    description:
      "Cria uma anotação na campanha (privada por padrão; passe visibility: 'public' para compartilhar com toda a mesa).",
    inputSchema: {
      type: "object",
      properties: {
        campaignId: { type: "string" },
        title: { type: "string" },
        content: { type: "string" },
        category: {
          type: "string",
          enum: ["session", "lore", "npc", "quest", "rules", "general"],
        },
        visibility: { type: "string", enum: ["private", "public"] },
      },
      required: ["campaignId", "title", "content"],
    },
  },
  {
    name: "update_campaign_note",
    description:
      "Edita título, conteúdo, categoria ou visibilidade ('private' | 'public') de uma anotação sua na campanha.",
    inputSchema: {
      type: "object",
      properties: {
        campaignId: { type: "string" },
        noteId: { type: "string" },
        patch: { type: "object" },
      },
      required: ["campaignId", "noteId", "patch"],
    },
  },
  {
    name: "delete_campaign_note",
    description: "Remove uma anotação sua na campanha.",
    inputSchema: {
      type: "object",
      properties: {
        campaignId: { type: "string" },
        noteId: { type: "string" },
      },
      required: ["campaignId", "noteId"],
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
  storesOrItems?: ItemDatabaseStore | McpStores,
): JsonRpcResponse | null {
  const stores: McpStores =
    storesOrItems && "list" in storesOrItems ? { itemsDb: storesOrItems } : (storesOrItems ?? {});
  const { itemsDb, spellsDb, featsDb, racesDb, classesDb, monstersDb, campaigns, campaignNotes } =
    stores;
  const id = body.id ?? null;

  const mergedClassCatalog: Record<string, ClassDefinition> = { ...STARTER_CLASS_CATALOG };
  if (classesDb) {
    for (const cls of classesDb.list()) {
      mergedClassCatalog[cls.id] = cls;
    }
  }

  const computeForChar = (char: BaseCharacter) => {
    const camp = char.campaignId ? campaigns?.get(char.campaignId) : undefined;
    const baseRuleset = camp?.ruleset ?? DND5E_BASE_RULESET;
    const extraFromSettings = (
      camp?.settings as
        | {
            extraSkills?: Array<{
              id: string;
              name?: string;
              defaultAttribute?: string;
              ability?: string;
            }>;
          }
        | undefined
    )?.extraSkills;
    const mergedSkills = [...baseRuleset.skills];
    for (const sk of extraFromSettings ?? []) {
      if (sk?.id && !mergedSkills.some((s) => s.id === sk.id)) {
        mergedSkills.push({
          id: sk.id,
          name: sk.name || sk.id,
          defaultAttribute: (sk.defaultAttribute ?? sk.ability ?? "cha").toLowerCase(),
        });
      }
    }
    return computeEffectiveCharacter({ ...baseRuleset, skills: mergedSkills }, char, {
      classCatalog: { ...mergedClassCatalog, ...(camp?.classCatalog ?? {}) },
      defaultMaxAttunements: camp?.settings.defaultMaxAttunements ?? 3,
      proficiencyMode: camp?.settings.proficiencyMode,
    });
  };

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
          resources: {},
          prompts: {},
        },
        instructions: MCP_INITIALIZE_INSTRUCTIONS,
      },
    };
  }

  if (body.method === "prompts/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        prompts: [
          {
            name: MCP_GUIDE_PROMPT_NAME,
            description:
              "Guia completo de onboarding do Vellum MCP (schemas, fórmulas, combate modular, rollTables, coleções e boas práticas).",
            arguments: [],
          },
        ],
      },
    };
  }

  if (body.method === "prompts/get") {
    const promptName = String(body.params?.name ?? "");
    if (promptName !== MCP_GUIDE_PROMPT_NAME) {
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32602, message: `Prompt "${promptName}" not found` },
      };
    }
    return {
      jsonrpc: "2.0",
      id,
      result: {
        description: "Guia oficial do servidor MCP do Vellum.",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: MCP_FULL_GUIDE_MD,
            },
          },
        ],
      },
    };
  }

  if (body.method === "resources/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        resources: [
          {
            uri: MCP_GUIDE_RESOURCE_URI,
            name: "Vellum MCP Guide",
            description:
              "Guia completo de uso, schemas, fórmulas, tags e boas práticas do servidor MCP do Vellum.",
            mimeType: "text/markdown",
          },
        ],
      },
    };
  }

  if (body.method === "resources/read") {
    const uri = String(body.params?.uri ?? "");
    if (uri !== MCP_GUIDE_RESOURCE_URI) {
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32602, message: `Resource "${uri}" not found` },
      };
    }
    return {
      jsonrpc: "2.0",
      id,
      result: {
        contents: [
          {
            uri: MCP_GUIDE_RESOURCE_URI,
            mimeType: "text/markdown",
            text: MCP_FULL_GUIDE_MD,
          },
        ],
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
      case "get_mcp_guide":
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: MCP_FULL_GUIDE_MD }],
            isError: false,
          },
        };

      case "whoami":
        return {
          jsonrpc: "2.0",
          id,
          result: toolResult({
            user,
            guideHint:
              "Antes de criar ou editar classes, itens, magias, monstros ou fichas, chame `get_mcp_guide` (ou leia `vellum://docs/mcp-guide`).",
          }),
        };

      case "list_characters": {
        const list = accounts.listCharacters(user.id).map((char) => {
          const eff = computeForChar(char);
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
        const effective = computeForChar(char);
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
          campaignId: typeof args.campaignId === "string" ? args.campaignId : created.campaignId,
          xp: typeof args.xp === "number" ? args.xp : created.xp,
          avatarUrl: typeof args.avatarUrl === "string" ? args.avatarUrl : created.avatarUrl,
          proficiencies:
            args.proficiencies && typeof args.proficiencies === "object"
              ? normalizeProficiencies(args.proficiencies as never)
              : created.proficiencies,
        };

        // Validate through @vellum/core before persisting
        const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, patched, {
          classCatalog: mergedClassCatalog,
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
        const patch = (
          args.patch && typeof args.patch === "object" && !Array.isArray(args.patch)
            ? args.patch
            : {}
        ) as Partial<BaseCharacter>;
        const merged: BaseCharacter = {
          ...existing,
          ...patch,
          id: existing.id,
          attributes: patch.attributes
            ? { ...existing.attributes, ...patch.attributes }
            : existing.attributes,
          hp: patch.hp ? { ...existing.hp, ...patch.hp } : existing.hp,
          proficiencies: patch.proficiencies
            ? normalizeProficiencies(patch.proficiencies)
            : existing.proficiencies,
        };
        const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, merged, {
          classCatalog: mergedClassCatalog,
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
          classCatalog: mergedClassCatalog,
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
          classCatalog: mergedClassCatalog,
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
              classCatalog: mergedClassCatalog,
            })
          : undefined;
        const rolled = evaluateFormula(expr, {
          context: eff?.variables,
          diceVars: eff?.diceVars,
        });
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
        const newInstance = catalogItemToEquipment(catalogItem, {
          equipped: false,
          attuned: Boolean(args.attune),
        });
        let nextEquip = [newInstance, ...(existing.equipment ?? [])];
        if (args.equip !== false) {
          nextEquip = toggleEquipItem(nextEquip, newInstance.id);
        }
        let updated: BaseCharacter = { ...existing, equipment: nextEquip };
        if (spellsDb) {
          updated = syncItemGrantedSpells(updated, spellsDb.list());
        }
        const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, updated, {
          classCatalog: mergedClassCatalog,
        });
        accounts.updateCharacter(user.id, existing.id, updated);
        return { jsonrpc: "2.0", id, result: toolResult({ item: newInstance, effective }) };
      }

      case "create_catalog_item": {
        if (!itemsDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de itens indisponível." }, true),
          };
        }
        const item = itemsDb.create(user.username, {
          name: String(args.name ?? "Item Customizado"),
          category: (args.category as never) ?? "gear",
          rarity: args.rarity as never,
          accessorySlot: args.accessorySlot as never,
          requiresAttunement: Boolean(args.requiresAttunement),
          tags: Array.isArray(args.tags) ? (args.tags as string[]) : undefined,
          description: typeof args.description === "string" ? args.description : undefined,
          imageUrl: typeof args.imageUrl === "string" ? args.imageUrl : undefined,
          weightKg: typeof args.weightKg === "number" ? args.weightKg : undefined,
          costGp: typeof args.costGp === "number" ? args.costGp : undefined,
          armor: args.armor as never,
          weapon: args.weapon as never,
          effect: args.effect as never,
          grantedSpellIds: Array.isArray(args.grantedSpellIds)
            ? (args.grantedSpellIds as string[])
            : undefined,
          grantedCollections: Array.isArray(args.grantedCollections)
            ? (args.grantedCollections as never)
            : undefined,
          grantedCollectionsActivation:
            args.grantedCollectionsActivation === "carried" ? "carried" : undefined,
        });
        return { jsonrpc: "2.0", id, result: toolResult({ item }) };
      }

      case "list_catalog_spells": {
        if (!spellsDb) return { jsonrpc: "2.0", id, result: toolResult({ spells: [] }) };
        return {
          jsonrpc: "2.0",
          id,
          result: toolResult({
            spells: spellsDb.list({
              level: typeof args.level === "number" ? args.level : undefined,
              tag: typeof args.tag === "string" ? args.tag : undefined,
              query: typeof args.query === "string" ? args.query : undefined,
            }),
          }),
        };
      }

      case "create_catalog_spell": {
        if (!spellsDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de magias indisponível." }, true),
          };
        }
        const spell = spellsDb.create(user.username, {
          name: String(args.name ?? "Magia Customizada"),
          level: Number(args.level ?? 1),
          school: (args.school as never) ?? "evocation",
          castingTime: String(args.castingTime ?? "1 ação"),
          range: String(args.range ?? "18 m"),
          duration: String(args.duration ?? "Instantânea"),
          concentration: Boolean(args.concentration),
          ritual: Boolean(args.ritual),
          components: Array.isArray(args.components) ? (args.components as never) : ["V", "S"],
          actionKind: (args.actionKind as never) ?? "attack",
          damageFormula: typeof args.damageFormula === "string" ? args.damageFormula : undefined,
          damageType: typeof args.damageType === "string" ? args.damageType : undefined,
          healFormula: typeof args.healFormula === "string" ? args.healFormula : undefined,
          saveAttribute: typeof args.saveAttribute === "string" ? args.saveAttribute : undefined,
          higherLevelFormula:
            typeof args.higherLevelFormula === "string" ? args.higherLevelFormula : undefined,
          cantripScaling:
            typeof args.cantripScaling === "boolean" ? args.cantripScaling : undefined,
          effect: args.effect as never,
          classes: Array.isArray(args.classes) ? (args.classes as string[]) : undefined,
          tags: Array.isArray(args.tags) ? (args.tags as string[]) : undefined,
          description: typeof args.description === "string" ? args.description : undefined,
        });
        return { jsonrpc: "2.0", id, result: toolResult({ spell }) };
      }

      case "add_spell_to_character": {
        if (!spellsDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de magias indisponível." }, true),
          };
        }
        const existing = accounts.getCharacter(user.id, String(args.characterId ?? ""));
        const catalogSpell = spellsDb
          .list()
          .find((s) => s.id === String(args.catalogSpellId ?? ""));
        if (!existing || !catalogSpell) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Ficha ou magia não encontrada." }, true),
          };
        }
        const charSpell = catalogSpellToCharacterSpell(catalogSpell, {
          prepared: args.prepared !== false,
        });
        const updated: BaseCharacter = {
          ...existing,
          spells: [charSpell, ...(existing.spells ?? [])],
        };
        accounts.updateCharacter(user.id, existing.id, updated);
        return { jsonrpc: "2.0", id, result: toolResult({ spell: charSpell }) };
      }

      case "list_catalog_feats": {
        if (!featsDb) return { jsonrpc: "2.0", id, result: toolResult({ feats: [] }) };
        return {
          jsonrpc: "2.0",
          id,
          result: toolResult({
            feats: featsDb.list({ query: typeof args.query === "string" ? args.query : undefined }),
          }),
        };
      }

      case "create_catalog_feat": {
        if (!featsDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de talentos indisponível." }, true),
          };
        }
        const feat = featsDb.create(user.username, {
          name: String(args.name ?? "Talento Customizado"),
          category: (args.category as never) ?? "custom",
          prerequisite: typeof args.prerequisite === "string" ? args.prerequisite : undefined,
          tags: Array.isArray(args.tags) ? (args.tags as string[]) : undefined,
          description: typeof args.description === "string" ? args.description : undefined,
          effect: args.effect as never,
          grantedSpellIds: Array.isArray(args.grantedSpellIds)
            ? (args.grantedSpellIds as string[])
            : undefined,
          grantedSaveProficiencies: Array.isArray(args.grantedSaveProficiencies)
            ? (args.grantedSaveProficiencies as string[])
            : undefined,
          grantedResource: args.grantedResource as never,
        });
        return { jsonrpc: "2.0", id, result: toolResult({ feat }) };
      }

      case "add_feat_to_character": {
        if (!featsDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de talentos indisponível." }, true),
          };
        }
        const existing = accounts.getCharacter(user.id, String(args.characterId ?? ""));
        const catalogFeat = featsDb.list().find((f) => f.id === String(args.catalogFeatId ?? ""));
        if (!existing || !catalogFeat) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Ficha ou talento não encontrado." }, true),
          };
        }
        const selectedAbility =
          typeof args.selectedAbility === "string" ? args.selectedAbility : undefined;
        const charFeat = catalogFeatToCharacterFeat(catalogFeat, {
          enabled: true,
          selectedAbility,
          selectedSpellIds: Array.isArray(args.selectedSpellIds)
            ? (args.selectedSpellIds as string[])
            : undefined,
        });

        let nextSpells = existing.spells ?? [];
        let nextSpellcasting = existing.spellcasting;
        let nextResources = existing.resources;

        if (charFeat.grantedSpellIds && charFeat.grantedSpellIds.length > 0 && spellsDb) {
          if (!nextSpellcasting) {
            nextSpellcasting = { ability: selectedAbility ?? "cha", slots: [] };
          }
          const allCatalogSpells = spellsDb.list();
          for (const spellId of charFeat.grantedSpellIds) {
            if (nextSpells.some((s) => s.catalogSpellId === spellId)) continue;
            const match = allCatalogSpells.find((s) => s.id === spellId);
            if (match) {
              const charSpell = catalogSpellToCharacterSpell(match, { prepared: true });
              charSpell.alwaysPrepared = true;
              nextSpells = [charSpell, ...nextSpells];
            }
          }
        }

        if (charFeat.grantedResource) {
          const resDef = charFeat.grantedResource;
          if (!nextResources.some((r) => r.id === resDef.id)) {
            nextResources = [
              ...nextResources,
              {
                id: resDef.id,
                name: resDef.name,
                current: Number.parseInt(resDef.maxFormula, 10) || 1,
                maxFormula: resDef.maxFormula,
                resetOn: resDef.resetOn,
              },
            ];
          }
        }

        const updated: BaseCharacter = {
          ...existing,
          feats: [charFeat, ...(existing.feats ?? [])],
          spells: nextSpells,
          spellcasting: nextSpellcasting,
          resources: nextResources,
        };
        const effective = computeEffectiveCharacter(DND5E_BASE_RULESET, updated, {
          classCatalog: mergedClassCatalog,
        });
        accounts.updateCharacter(user.id, existing.id, updated);
        return { jsonrpc: "2.0", id, result: toolResult({ feat: charFeat, effective }) };
      }

      case "list_catalog_races": {
        if (!racesDb) return { jsonrpc: "2.0", id, result: toolResult({ races: [] }) };
        return {
          jsonrpc: "2.0",
          id,
          result: toolResult({
            races: racesDb.list({ query: typeof args.query === "string" ? args.query : undefined }),
          }),
        };
      }

      case "create_catalog_race": {
        if (!racesDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de raças indisponível." }, true),
          };
        }
        const race = racesDb.create(user.username, {
          name: String(args.name ?? "Raça Customizada"),
          size: (args.size as never) ?? "medium",
          baseSpeed: typeof args.baseSpeed === "number" ? args.baseSpeed : 9,
          abilityBonuses: args.abilityBonuses as never,
          choices: args.choices as never,
          languages: Array.isArray(args.languages) ? (args.languages as string[]) : ["Comum"],
          senses: Array.isArray(args.senses) ? (args.senses as string[]) : undefined,
          armorProficiencies: Array.isArray(args.armorProficiencies)
            ? (args.armorProficiencies as never)
            : undefined,
          weaponProficiencies: Array.isArray(args.weaponProficiencies)
            ? (args.weaponProficiencies as string[])
            : undefined,
          skillProficiencies: Array.isArray(args.skillProficiencies)
            ? (args.skillProficiencies as string[])
            : undefined,
          grantedSpellIds: Array.isArray(args.grantedSpellIds)
            ? (args.grantedSpellIds as string[])
            : undefined,
          grantedResource: args.grantedResource as never,
          traits: Array.isArray(args.traits) ? (args.traits as never) : [],
          tags: Array.isArray(args.tags) ? (args.tags as string[]) : undefined,
          description: typeof args.description === "string" ? args.description : undefined,
        });
        return { jsonrpc: "2.0", id, result: toolResult({ race }) };
      }

      case "set_character_race": {
        if (!racesDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de raças indisponível." }, true),
          };
        }
        const existing = accounts.getCharacter(user.id, String(args.characterId ?? ""));
        const catalogRace = racesDb.list().find((r) => r.id === String(args.catalogRaceId ?? ""));
        if (!existing || !catalogRace) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Ficha ou raça não encontrada." }, true),
          };
        }
        const updated = applyRaceToCharacter(existing, catalogRace, {
          catalogSpells: spellsDb?.list(),
          selectedAbilities: Array.isArray(args.selectedAbilities)
            ? (args.selectedAbilities as string[])
            : undefined,
          selectedSpellIds: Array.isArray(args.selectedSpellIds)
            ? (args.selectedSpellIds as string[])
            : undefined,
        });
        accounts.updateCharacter(user.id, existing.id, updated);
        return { jsonrpc: "2.0", id, result: toolResult({ character: updated }) };
      }

      case "list_catalog_classes": {
        if (!classesDb) return { jsonrpc: "2.0", id, result: toolResult({ classes: [] }) };
        return {
          jsonrpc: "2.0",
          id,
          result: toolResult({
            classes: classesDb.list({
              query: typeof args.query === "string" ? args.query : undefined,
            }),
          }),
        };
      }

      case "create_catalog_class": {
        if (!classesDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de classes indisponível." }, true),
          };
        }
        const classDef = classesDb.create(user.username, {
          name: String(args.name ?? "Classe Customizada"),
          description: typeof args.description === "string" ? args.description : undefined,
          hitDie: Number(args.hitDie ?? 8),
          savingThrowProficiencies: Array.isArray(args.savingThrowProficiencies)
            ? (args.savingThrowProficiencies as string[])
            : [],
          armorProficiencies: args.armorProficiencies as never,
          weaponProficiencies: args.weaponProficiencies as never,
          subclassLevel: typeof args.subclassLevel === "number" ? args.subclassLevel : 3,
          subclasses: args.subclasses as never,
          spellcasting: args.spellcasting as never,
          resources: args.resources as never,
          classDice: args.classDice as never,
          collections: args.collections as never,
          rollTables: args.rollTables as never,
          features: Array.isArray(args.features) ? (args.features as never) : [],
        });
        return { jsonrpc: "2.0", id, result: toolResult({ classDef }) };
      }

      case "list_campaigns": {
        if (!campaigns) return { jsonrpc: "2.0", id, result: toolResult({ campaigns: [] }) };
        return {
          jsonrpc: "2.0",
          id,
          result: toolResult({ campaigns: campaigns.listForUser(user.id) }),
        };
      }

      case "create_campaign": {
        if (!campaigns) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Store de campanhas indisponível." }, true),
          };
        }
        const campaign = campaigns.create(user, {
          name: String(args.name ?? "Nova Campanha"),
          description: typeof args.description === "string" ? args.description : undefined,
        });
        return { jsonrpc: "2.0", id, result: toolResult({ campaign }) };
      }

      case "patch_campaign": {
        if (!campaigns) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Store de campanhas indisponível." }, true),
          };
        }
        const res = campaigns.patch(
          String(args.campaignId ?? ""),
          user.id,
          (args.patch as never) ?? {},
        );
        if ("error" in res) {
          return { jsonrpc: "2.0", id, result: toolResult({ error: res.error }, true) };
        }
        return { jsonrpc: "2.0", id, result: toolResult({ campaign: res.campaign }) };
      }

      case "add_inventory_item": {
        const existing = accounts.getCharacter(user.id, String(args.characterId ?? ""));
        if (!existing || !args.item || typeof args.item !== "object") {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Ficha ou item inválido." }, true),
          };
        }
        const raw = args.item as Partial<InventoryItem>;
        const item: InventoryItem = {
          id: raw.id ?? `inv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          name: String(raw.name ?? "Item"),
          quantity: Number(raw.quantity ?? 1),
          unit: raw.unit,
          category: raw.category ?? "misc",
          description: raw.description,
          weightKg: raw.weightKg,
          tags: raw.tags,
          rollFormula: raw.rollFormula,
          damageType: raw.damageType,
        };
        const updated: BaseCharacter = {
          ...existing,
          inventory: [item, ...(existing.inventory ?? [])],
        };
        accounts.updateCharacter(user.id, existing.id, updated);
        return { jsonrpc: "2.0", id, result: toolResult({ item }) };
      }

      case "update_currency": {
        const existing = accounts.getCharacter(user.id, String(args.characterId ?? ""));
        if (!existing || !args.currency || typeof args.currency !== "object") {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Ficha ou moedas inválidas." }, true),
          };
        }
        const cur = args.currency as Partial<CurrencyWallet>;
        const prev = existing.currency ?? { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 };
        const nextCurrency: CurrencyWallet = {
          cp: cur.cp ?? prev.cp,
          sp: cur.sp ?? prev.sp,
          ep: cur.ep ?? prev.ep,
          gp: cur.gp ?? prev.gp,
          pp: cur.pp ?? prev.pp,
        };
        accounts.updateCharacter(user.id, existing.id, { ...existing, currency: nextCurrency });
        return { jsonrpc: "2.0", id, result: toolResult({ currency: nextCurrency }) };
      }

      case "add_resource": {
        const existing = accounts.getCharacter(user.id, String(args.characterId ?? ""));
        if (!existing || !args.resource || typeof args.resource !== "object") {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Ficha ou recurso inválido." }, true),
          };
        }
        const raw = args.resource as Partial<ResourceState>;
        const resource: ResourceState = {
          id: raw.id ?? `res-${Date.now().toString(36)}`,
          name: String(raw.name ?? "Recurso"),
          current: Number(raw.current ?? 1),
          maxFormula: String(raw.maxFormula ?? "1"),
          resetOn: raw.resetOn ?? "long_rest",
          dawnRollFormula: raw.dawnRollFormula,
          description: raw.description,
          isCounter: raw.isCounter,
        };
        accounts.updateCharacter(user.id, existing.id, {
          ...existing,
          resources: [...existing.resources, resource],
        });
        return { jsonrpc: "2.0", id, result: toolResult({ resource }) };
      }

      case "add_companion": {
        const existing = accounts.getCharacter(user.id, String(args.characterId ?? ""));
        if (!existing || !args.companion || typeof args.companion !== "object") {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Ficha ou companheiro inválido." }, true),
          };
        }
        const raw = args.companion as Partial<CompanionEntry>;
        const companion: CompanionEntry = {
          id: raw.id ?? `pet-${Date.now().toString(36)}`,
          name: String(raw.name ?? "Companheiro"),
          kind: String(raw.kind ?? "Pet"),
          status: raw.status ?? "active",
          hpCurrent: raw.hpCurrent,
          hpMax: raw.hpMax,
          ac: raw.ac,
          notes: raw.notes,
        };
        accounts.updateCharacter(user.id, existing.id, {
          ...existing,
          companions: [companion, ...(existing.companions ?? [])],
        });
        return { jsonrpc: "2.0", id, result: toolResult({ companion }) };
      }

      case "add_note": {
        const existing = accounts.getCharacter(user.id, String(args.characterId ?? ""));
        if (!existing || !args.note || typeof args.note !== "object") {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Ficha ou nota inválida." }, true),
          };
        }
        const raw = args.note as Partial<CharacterNote>;
        const note: CharacterNote = {
          id: raw.id ?? `note-${Date.now().toString(36)}`,
          title: String(raw.title ?? "Nota"),
          category: raw.category ?? "general",
          content: String(raw.content ?? ""),
        };
        accounts.updateCharacter(user.id, existing.id, {
          ...existing,
          notes: [note, ...(existing.notes ?? [])],
        });
        return { jsonrpc: "2.0", id, result: toolResult({ note }) };
      }

      case "update_catalog_item": {
        if (!itemsDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de itens indisponível." }, true),
          };
        }
        const res = itemsDb.update(
          String(args.itemId ?? ""),
          user.username,
          (args.patch as never) ?? {},
        );
        if ("error" in res) {
          return { jsonrpc: "2.0", id, result: toolResult({ error: res.error }, true) };
        }
        return { jsonrpc: "2.0", id, result: toolResult({ item: res.item }) };
      }

      case "delete_catalog_item": {
        if (!itemsDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de itens indisponível." }, true),
          };
        }
        const status = itemsDb.delete(String(args.itemId ?? ""), user.username);
        return {
          jsonrpc: "2.0",
          id,
          result: toolResult({ status }, status !== "deleted"),
        };
      }

      case "update_catalog_spell": {
        if (!spellsDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de magias indisponível." }, true),
          };
        }
        const res = spellsDb.update(
          String(args.spellId ?? ""),
          user.username,
          (args.patch as never) ?? {},
        );
        if ("error" in res) {
          return { jsonrpc: "2.0", id, result: toolResult({ error: res.error }, true) };
        }
        return { jsonrpc: "2.0", id, result: toolResult({ spell: res.spell }) };
      }

      case "delete_catalog_spell": {
        if (!spellsDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de magias indisponível." }, true),
          };
        }
        const status = spellsDb.delete(String(args.spellId ?? ""), user.username);
        return {
          jsonrpc: "2.0",
          id,
          result: toolResult({ status }, status !== "deleted"),
        };
      }

      case "update_catalog_feat": {
        if (!featsDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de talentos indisponível." }, true),
          };
        }
        const res = featsDb.update(
          String(args.featId ?? ""),
          user.username,
          (args.patch as never) ?? {},
        );
        if ("error" in res) {
          return { jsonrpc: "2.0", id, result: toolResult({ error: res.error }, true) };
        }
        return { jsonrpc: "2.0", id, result: toolResult({ feat: res.feat }) };
      }

      case "delete_catalog_feat": {
        if (!featsDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de talentos indisponível." }, true),
          };
        }
        const status = featsDb.delete(String(args.featId ?? ""), user.username);
        return {
          jsonrpc: "2.0",
          id,
          result: toolResult({ status }, status !== "deleted"),
        };
      }

      case "update_catalog_race": {
        if (!racesDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de raças indisponível." }, true),
          };
        }
        const res = racesDb.update(
          String(args.raceId ?? ""),
          user.username,
          (args.patch as never) ?? {},
        );
        if ("error" in res) {
          return { jsonrpc: "2.0", id, result: toolResult({ error: res.error }, true) };
        }
        return { jsonrpc: "2.0", id, result: toolResult({ race: res.race }) };
      }

      case "delete_catalog_race": {
        if (!racesDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de raças indisponível." }, true),
          };
        }
        const status = racesDb.delete(String(args.raceId ?? ""), user.username);
        return {
          jsonrpc: "2.0",
          id,
          result: toolResult({ status }, status !== "deleted"),
        };
      }

      case "update_catalog_class": {
        if (!classesDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de classes indisponível." }, true),
          };
        }
        const res = classesDb.update(
          String(args.classId ?? ""),
          user.username,
          (args.patch as never) ?? {},
        );
        if ("error" in res) {
          return { jsonrpc: "2.0", id, result: toolResult({ error: res.error }, true) };
        }
        return { jsonrpc: "2.0", id, result: toolResult({ classDef: res.classDef }) };
      }

      case "delete_catalog_class": {
        if (!classesDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de classes indisponível." }, true),
          };
        }
        const status = classesDb.delete(String(args.classId ?? ""), user.username);
        return {
          jsonrpc: "2.0",
          id,
          result: toolResult({ status }, status !== "deleted"),
        };
      }

      case "list_catalog_monsters": {
        if (!monstersDb) return { jsonrpc: "2.0", id, result: toolResult({ monsters: [] }) };
        return {
          jsonrpc: "2.0",
          id,
          result: toolResult({
            monsters: monstersDb.list({
              query: typeof args.query === "string" ? args.query : undefined,
            }),
          }),
        };
      }

      case "create_catalog_monster": {
        if (!monstersDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de monstros indisponível." }, true),
          };
        }
        const monster = monstersDb.create(user.username, {
          name: String(args.name ?? "Monstro Customizado"),
          size: args.size as never,
          creatureType: typeof args.creatureType === "string" ? args.creatureType : undefined,
          cr: typeof args.cr === "string" ? args.cr : undefined,
          hpMax: Number(args.hpMax ?? 20),
          ac: Number(args.ac ?? 13),
          initiativeBonus: typeof args.initiativeBonus === "number" ? args.initiativeBonus : 0,
          speed: typeof args.speed === "number" ? args.speed : 9,
          resistances: Array.isArray(args.resistances) ? (args.resistances as string[]) : undefined,
          immunities: Array.isArray(args.immunities) ? (args.immunities as string[]) : undefined,
          vulnerabilities: Array.isArray(args.vulnerabilities)
            ? (args.vulnerabilities as string[])
            : undefined,
          attacks: Array.isArray(args.attacks) ? (args.attacks as never) : [],
          notes: typeof args.notes === "string" ? args.notes : undefined,
          tags: Array.isArray(args.tags) ? (args.tags as string[]) : undefined,
        });
        return { jsonrpc: "2.0", id, result: toolResult({ monster }) };
      }

      case "update_catalog_monster": {
        if (!monstersDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de monstros indisponível." }, true),
          };
        }
        const res = monstersDb.update(
          String(args.monsterId ?? ""),
          user.username,
          (args.patch as never) ?? {},
        );
        if ("error" in res) {
          return { jsonrpc: "2.0", id, result: toolResult({ error: res.error }, true) };
        }
        return { jsonrpc: "2.0", id, result: toolResult({ monster: res.monster }) };
      }

      case "delete_catalog_monster": {
        if (!monstersDb) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Database de monstros indisponível." }, true),
          };
        }
        const status = monstersDb.delete(String(args.monsterId ?? ""), user.username);
        return {
          jsonrpc: "2.0",
          id,
          result: toolResult({ status }, status !== "deleted"),
        };
      }

      case "transfer_character": {
        const charId = String(args.characterId ?? "");
        const targetUserIdArg =
          typeof args.targetUserId === "string" ? args.targetUserId.trim() : "";
        const targetUsernameArg =
          typeof args.targetUsername === "string" ? args.targetUsername.trim() : "";
        const campaignIdArg = typeof args.campaignId === "string" ? args.campaignId.trim() : "";

        if (!targetUserIdArg && !targetUsernameArg) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Informe targetUsername ou targetUserId." }, true),
          };
        }
        const stored = accounts.getStoredCharacter(charId);
        if (!stored) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Ficha não encontrada." }, true),
          };
        }
        if (stored.ownerUserId !== user.id) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Apenas o dono atual da ficha pode transferi-la." }, true),
          };
        }
        const targetUser = targetUserIdArg
          ? accounts.getUserById(targetUserIdArg)
          : accounts.getUserByUsername(targetUsernameArg);
        if (!targetUser) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Usuário destinatário não encontrado." }, true),
          };
        }
        if (targetUser.id === user.id) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Esta ficha já pertence à sua conta." }, true),
          };
        }
        const effectiveCampaignId = stored.character.campaignId ?? (campaignIdArg || undefined);
        if (
          effectiveCampaignId &&
          campaigns &&
          !campaigns.isMember(effectiveCampaignId, targetUser.id)
        ) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult(
              { error: "O destinatário precisa ser membro da mesma campanha." },
              true,
            ),
          };
        }
        const result = accounts.transferCharacter(
          user.id,
          charId,
          targetUser.id,
          campaignIdArg || undefined,
        );
        if ("error" in result) {
          return { jsonrpc: "2.0", id, result: toolResult({ error: result.error }, true) };
        }
        return {
          jsonrpc: "2.0",
          id,
          result: toolResult({
            transferred: true,
            characterId: result.character.id,
            characterName: result.character.name,
            newOwner: result.newOwner,
          }),
        };
      }

      case "list_campaign_notes": {
        if (!campaignNotes || !campaigns) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Serviço de anotações de campanha indisponível." }, true),
          };
        }
        const campaignId = String(args.campaignId ?? "");
        if (!campaigns.isMember(campaignId, user.id)) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Campanha não encontrada ou sem acesso." }, true),
          };
        }
        return {
          jsonrpc: "2.0",
          id,
          result: toolResult({ notes: campaignNotes.listVisible(campaignId, user.id) }),
        };
      }

      case "create_campaign_note": {
        if (!campaignNotes || !campaigns) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Serviço de anotações de campanha indisponível." }, true),
          };
        }
        const campaignId = String(args.campaignId ?? "");
        const campaign = campaigns.get(campaignId);
        if (!campaign || !campaigns.isMember(campaignId, user.id)) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Campanha não encontrada ou sem acesso." }, true),
          };
        }
        const member = campaign.members.find((m) => m.userId === user.id);
        const note = campaignNotes.create({
          campaignId,
          authorUserId: user.id,
          authorUsername: user.username,
          authorDisplayName: user.displayName,
          authorRole: member?.role === "gm" ? "gm" : "player",
          title: String(args.title ?? "Anotação"),
          category: (typeof args.category === "string" ? args.category : "general") as never,
          content: String(args.content ?? ""),
          visibility: args.visibility === "public" ? "public" : "private",
        });
        return { jsonrpc: "2.0", id, result: toolResult({ note }) };
      }

      case "update_campaign_note": {
        if (!campaignNotes || !campaigns) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Serviço de anotações de campanha indisponível." }, true),
          };
        }
        const campaignId = String(args.campaignId ?? "");
        const noteId = String(args.noteId ?? "");
        if (!campaigns.isMember(campaignId, user.id)) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Campanha não encontrada ou sem acesso." }, true),
          };
        }
        const res = campaignNotes.update(campaignId, noteId, user.id, (args.patch as never) ?? {});
        if ("error" in res) {
          return { jsonrpc: "2.0", id, result: toolResult({ error: res.error }, true) };
        }
        return { jsonrpc: "2.0", id, result: toolResult({ note: res.note }) };
      }

      case "delete_campaign_note": {
        if (!campaignNotes || !campaigns) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Serviço de anotações de campanha indisponível." }, true),
          };
        }
        const campaignId = String(args.campaignId ?? "");
        const noteId = String(args.noteId ?? "");
        if (!campaigns.isMember(campaignId, user.id)) {
          return {
            jsonrpc: "2.0",
            id,
            result: toolResult({ error: "Campanha não encontrada ou sem acesso." }, true),
          };
        }
        const status = campaignNotes.delete(campaignId, noteId, user.id);
        return { jsonrpc: "2.0", id, result: toolResult({ status }, status !== "deleted") };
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
