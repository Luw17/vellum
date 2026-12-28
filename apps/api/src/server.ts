import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import {
  type BaseCharacter,
  CORE_VERSION,
  type CampaignCharacterSummary,
  DND5E_BASE_RULESET,
  STARTER_CLASS_CATALOG,
  computeEffectiveCharacter,
} from "@vellum/core";
import Fastify, { type FastifyRequest } from "fastify";
import { z } from "zod";
import { AccountStore, type PublicUser } from "./auth/store.js";
import { CampaignStore } from "./campaigns/store.js";
import { ClassDatabaseStore } from "./classes/store.js";
import { FeatDatabaseStore } from "./feats/store.js";
import { ItemDatabaseStore } from "./items/store.js";
import { MCP_FULL_GUIDE_MD } from "./mcp/guide.js";
import { handleMcpRequest } from "./mcp/handler.js";
import { MonsterDatabaseStore } from "./monsters/store.js";
import { CampaignNoteStore } from "./notes/store.js";
import { RaceDatabaseStore } from "./races/store.js";
import { RoomHub } from "./rooms/hub.js";
import type { ParticipantRole } from "./rooms/protocol.js";
import { RoomStore } from "./rooms/store.js";
import { SpellDatabaseStore } from "./spells/store.js";

export interface BuildServerOptions {
  persistPath?: string | null;
  accountsPersistPath?: string | null;
  itemsPersistPath?: string | null;
  spellsPersistPath?: string | null;
  featsPersistPath?: string | null;
  racesPersistPath?: string | null;
  classesPersistPath?: string | null;
  campaignsPersistPath?: string | null;
  webDistDir?: string | null;
  logger?: boolean;
}

const createRoomBodySchema = z.object({
  name: z.string().trim().min(1).max(80).default("Mesa Vellum"),
});

const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Usuário deve ter pelo menos 3 caracteres.")
    .max(32)
    .regex(/^[a-zA-Z0-9_.-]+$/, "Use apenas letras, números, _, . ou -."),
  displayName: z.string().trim().min(1).max(50).optional(),
  password: z.string().min(4, "Senha deve ter pelo menos 4 caracteres.").max(128),
});

const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

const createCharacterSchema = z.object({
  campaignId: z.string().trim().min(1).max(60).optional(),
  name: z.string().trim().min(1).max(60).optional(),
  template: z.enum(["blank", "demo"]).optional(),
  classId: z.string().trim().min(1).max(40).optional(),
  character: z.record(z.unknown()).optional(),
});

const createCampaignSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(400).optional(),
  settings: z
    .object({
      defaultMaxAttunements: z.number().int().min(0).max(10).optional(),
      useXp: z.boolean().optional(),
      proficiencyMode: z.enum(["total_level", "highest_class"]).optional(),
    })
    .optional(),
});

const joinCampaignSchema = z.object({
  code: z.string().trim().min(4).max(12),
});

const patchCampaignSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().max(400).optional(),
  settings: z
    .object({
      defaultMaxAttunements: z.number().int().min(0).max(10).optional(),
      useXp: z.boolean().optional(),
      proficiencyMode: z.enum(["total_level", "highest_class"]).optional(),
    })
    .optional(),
  addSkill: z
    .object({
      id: z.string().trim().min(1).max(40),
      name: z.string().trim().min(1).max(60),
      defaultAttribute: z.string().trim().min(1).max(20),
    })
    .optional(),
  removeSkillId: z.string().trim().min(1).max(40).optional(),
  addDamageType: z.string().trim().min(1).max(40).optional(),
  upsertClass: z.record(z.unknown()).optional(),
  updateMember: z
    .object({
      userId: z.string().min(1),
      role: z.enum(["gm", "player"]).optional(),
      permissions: z
        .object({
          manageRules: z.boolean().optional(),
          manageCombat: z.boolean().optional(),
          manageBuffs: z.boolean().optional(),
          hiddenRolls: z.boolean().optional(),
        })
        .optional(),
    })
    .optional(),
  removeMemberUserId: z.string().min(1).optional(),
  transferOwnerToUserId: z.string().min(1).optional(),
  keepManageRules: z.boolean().optional(),
});

const updateCharacterSchema = z.object({
  character: z.record(z.unknown()),
});

const transferCharacterSchema = z.object({
  targetUserId: z.string().trim().min(1).optional(),
  targetUsername: z.string().trim().min(1).optional(),
  campaignId: z.string().trim().min(1).optional(),
});

const createCampaignNoteSchema = z.object({
  title: z.string().trim().min(1).max(120),
  category: z.enum(["session", "lore", "npc", "quest", "rules", "general"]).optional(),
  content: z.string().max(12000).default(""),
  visibility: z.enum(["private", "public"]).optional(),
});

const updateCampaignNoteSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  category: z.enum(["session", "lore", "npc", "quest", "rules", "general"]).optional(),
  content: z.string().max(12000).optional(),
  visibility: z.enum(["private", "public"]).optional(),
});

const armorSpecSchema = z.object({
  armorType: z.enum(["light", "medium", "heavy", "shield"]),
  baseAc: z.number().int().min(0).max(50),
  dexBonusCap: z.number().int().min(0).max(10).nullable(),
  minStrength: z.number().int().min(1).max(30).optional(),
  stealthDisadvantage: z.boolean().optional(),
  magicBonus: z.number().int().min(-5).max(10).optional(),
});

const weaponSpecSchema = z.object({
  weaponCategory: z.enum(["simple_melee", "simple_ranged", "martial_melee", "martial_ranged"]),
  damageFormula: z.string().trim().min(1).max(30),
  versatileDamageFormula: z.string().trim().min(1).max(30).optional(),
  damageType: z.string().trim().min(1).max(30),
  properties: z
    .array(
      z.enum([
        "finesse",
        "light",
        "heavy",
        "two_handed",
        "versatile",
        "reach",
        "thrown",
        "ammunition",
        "loading",
      ]),
    )
    .default([]),
  range: z.string().trim().max(30).optional(),
  magicBonus: z.number().int().min(-5).max(10).optional(),
  extraDamageFormula: z.string().trim().max(30).optional(),
  extraDamageType: z.string().trim().max(30).optional(),
  abilityOverride: z.string().trim().max(20).optional(),
  proficient: z.boolean().optional(),
  criticalThreshold: z.number().int().min(15).max(20).optional(),
});

const createCatalogItemSchema = z.object({
  name: z.string().trim().min(1).max(80),
  category: z.enum(["weapon", "armor", "shield", "accessory", "gear"]).default("armor"),
  rarity: z.enum(["common", "uncommon", "rare", "very_rare", "legendary"]).optional(),
  accessorySlot: z
    .enum(["ring", "amulet", "cloak", "boots", "gloves", "belt", "head", "other"])
    .optional(),
  requiresAttunement: z.boolean().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  description: z.string().max(400).optional(),
  imageUrl: z.string().max(400_000).optional(),
  weightKg: z.number().min(0).max(1000).optional(),
  costGp: z.number().min(0).max(1_000_000).optional(),
  armor: armorSpecSchema.optional(),
  weapon: weaponSpecSchema.optional(),
  effect: z.record(z.unknown()).optional(),
  grantedSpellIds: z.array(z.string().min(1)).max(20).optional(),
  grantedCollections: z.array(z.record(z.unknown())).max(10).optional(),
  grantedCollectionsActivation: z.enum(["equipped", "carried"]).optional(),
});

const createCatalogSpellSchema = z.object({
  name: z.string().trim().min(1).max(80),
  level: z.number().int().min(0).max(9),
  school: z.enum([
    "abjuration",
    "conjuration",
    "divination",
    "enchantment",
    "evocation",
    "illusion",
    "necromancy",
    "transmutation",
  ]),
  castingTime: z.string().trim().min(1).max(40).default("1 ação"),
  range: z.string().trim().min(1).max(40).default("18 m"),
  duration: z.string().trim().min(1).max(60).default("Instantânea"),
  concentration: z.boolean().default(false),
  ritual: z.boolean().default(false),
  components: z.array(z.enum(["V", "S", "M"])).default(["V", "S"]),
  materialDescription: z.string().max(200).optional(),
  actionKind: z.enum(["attack", "save", "heal", "buff", "utility"]).default("attack"),
  useProficiencyOnAttack: z.boolean().optional(),
  addProficiencyToDamage: z.boolean().optional(),
  damageFormula: z.string().max(40).optional(),
  damageType: z.string().max(30).optional(),
  healFormula: z.string().max(40).optional(),
  saveAttribute: z.string().max(20).optional(),
  saveSuccessEffect: z.string().max(120).optional(),
  higherLevelFormula: z.string().max(40).optional(),
  higherLevelDescription: z.string().max(240).optional(),
  cantripScaling: z.boolean().optional(),
  effect: z.record(z.unknown()).optional(),
  classes: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  description: z.string().max(600).optional(),
});

const createCatalogFeatSchema = z.object({
  name: z.string().trim().min(1).max(80),
  category: z.enum(["combat", "magic", "defense", "utility", "custom"]).default("custom"),
  prerequisite: z.string().max(120).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  description: z.string().max(600).optional(),
  effect: z.record(z.unknown()).optional(),
  grantedSpellIds: z.array(z.string().min(1)).max(10).optional(),
  grantedSaveProficiencies: z.array(z.string().min(1)).max(6).optional(),
  grantedResource: z
    .object({
      id: z.string().min(1),
      name: z.string().min(1),
      maxFormula: z.string().min(1),
      resetOn: z.enum(["short_rest", "long_rest", "turn", "manual"]),
    })
    .optional(),
});

const raceGrantedResourceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(80),
  maxFormula: z.string().min(1).max(120),
  resetOn: z.enum(["short_rest", "long_rest", "turn", "manual"]),
});

const createCatalogRaceSchema = z.object({
  name: z.string().trim().min(1).max(80),
  size: z.enum(["tiny", "small", "medium", "large"]).default("medium"),
  baseSpeed: z.number().min(1.5).max(30).default(9),
  abilityBonuses: z.record(z.number().int().min(-4).max(6)).optional(),
  choices: z
    .object({
      abilityIncrease: z
        .object({
          options: z.array(z.string().min(1)).min(1),
          amount: z.number().int().min(1).max(4),
          count: z.number().int().min(1).max(6).optional(),
        })
        .optional(),
      spellPicks: z
        .array(
          z.object({
            label: z.string().min(1).max(80),
            level: z.number().int().min(0).max(9),
            schools: z
              .array(
                z.enum([
                  "abjuration",
                  "conjuration",
                  "divination",
                  "enchantment",
                  "evocation",
                  "illusion",
                  "necromancy",
                  "transmutation",
                ]),
              )
              .optional(),
            count: z.number().int().min(1).max(6),
          }),
        )
        .optional(),
    })
    .optional(),
  languages: z.array(z.string().trim().min(1).max(40)).max(10).default(["Comum"]),
  senses: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
  armorProficiencies: z.array(z.enum(["light", "medium", "heavy", "shield"])).optional(),
  weaponProficiencies: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  skillProficiencies: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  grantedSpellIds: z.array(z.string().min(1)).max(10).optional(),
  grantedResource: raceGrantedResourceSchema.optional(),
  traits: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1).max(80),
        description: z.string().max(400).optional(),
        enabled: z.boolean().optional(),
        effect: z.record(z.unknown()).optional(),
        grantedSpellIds: z.array(z.string().min(1)).max(10).optional(),
        grantedResource: raceGrantedResourceSchema.optional(),
      }),
    )
    .default([]),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  description: z.string().max(600).optional(),
});

const createCatalogClassSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(600).optional(),
  hitDie: z.number().int().min(4).max(20).default(8),
  primaryAbility: z.string().max(40).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  savingThrowProficiencies: z.array(z.string().min(1).max(20)).max(6).default([]),
  armorProficiencies: z.array(z.enum(["light", "medium", "heavy", "shield"])).optional(),
  weaponProficiencies: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  subclassLevel: z.number().int().min(1).max(20).optional(),
  subclasses: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1).max(80),
        description: z.string().max(300).optional(),
      }),
    )
    .optional(),
  spellcasting: z
    .object({
      ability: z.string().min(1).max(20),
      progression: z.enum(["full", "half", "third", "pact"]),
      minLevel: z.number().int().min(1).max(20).optional(),
    })
    .optional(),
  resources: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1).max(60),
        minLevel: z.number().int().min(1).max(20),
        maxFormula: z.string().min(1).max(60),
        resetOn: z.enum(["short_rest", "long_rest", "turn", "manual"]),
        subclassId: z.string().optional(),
        requiredSubclassId: z.string().optional(),
      }),
    )
    .optional(),
  classDice: z.array(z.record(z.unknown())).optional(),
  collections: z.array(z.record(z.unknown())).optional(),
  rollTables: z.array(z.record(z.unknown())).optional(),
  features: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1).max(80),
        description: z.string().max(400).optional(),
        minLevel: z.number().int().min(1).max(20),
        subclassId: z.string().optional(),
        requiredSubclassId: z.string().optional(),
        effect: z.record(z.unknown()).optional(),
      }),
    )
    .default([]),
});

const createCatalogMonsterSchema = z.object({
  name: z.string().trim().min(1).max(80),
  size: z.enum(["tiny", "small", "medium", "large"]).optional(),
  creatureType: z.string().max(40).optional(),
  cr: z.string().max(20).optional(),
  hpMax: z.number().int().min(1).max(9999),
  ac: z.number().int().min(1).max(50),
  initiativeBonus: z.number().int().min(-10).max(30).optional(),
  speed: z.number().min(0).max(60).optional(),
  resistances: z.array(z.string().min(1).max(40)).max(20).optional(),
  immunities: z.array(z.string().min(1).max(40)).max(20).optional(),
  vulnerabilities: z.array(z.string().min(1).max(40)).max(20).optional(),
  attacks: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string().trim().min(1).max(80),
        attackBonus: z.number().int().min(-10).max(40),
        damageFormula: z.string().trim().min(1).max(100),
        damageType: z.string().trim().min(1).max(40),
        description: z.string().max(300).optional(),
      }),
    )
    .max(12)
    .optional(),
  notes: z.string().max(800).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
});

function extractAuthToken(request: FastifyRequest): string | undefined {
  const apiKeyHeader = request.headers["x-api-key"];
  if (typeof apiKeyHeader === "string" && apiKeyHeader.trim()) {
    return apiKeyHeader.trim();
  }
  const header = request.headers.authorization;
  if (!header) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1];
}

export function buildServer(options: BuildServerOptions = {}) {
  const app = Fastify({
    logger: options.logger ?? true,
  });

  const dataDir = process.env.VELLUM_DATA_DIR?.trim() || "data";
  const defaultPath = (file: string) => (options.persistPath === null ? null : join(dataDir, file));

  const store = new RoomStore(
    options.persistPath === undefined ? join(dataDir, "rooms.json") : options.persistPath,
  );
  const accounts = new AccountStore(
    options.accountsPersistPath === undefined
      ? defaultPath("accounts.json")
      : options.accountsPersistPath,
  );
  const itemsDb = new ItemDatabaseStore(
    options.itemsPersistPath === undefined ? defaultPath("items.json") : options.itemsPersistPath,
  );
  const spellsDb = new SpellDatabaseStore(
    options.spellsPersistPath === undefined
      ? defaultPath("spells.json")
      : options.spellsPersistPath,
  );
  const featsDb = new FeatDatabaseStore(
    options.featsPersistPath === undefined ? defaultPath("feats.json") : options.featsPersistPath,
  );
  const racesDb = new RaceDatabaseStore(
    options.racesPersistPath === undefined ? defaultPath("races.json") : options.racesPersistPath,
  );
  const classesDb = new ClassDatabaseStore(
    options.classesPersistPath === undefined
      ? defaultPath("classes.json")
      : options.classesPersistPath,
  );
  const monstersDb = new MonsterDatabaseStore(defaultPath("monsters.json"));
  const campaignNotes = new CampaignNoteStore(defaultPath("campaign-notes.json"));
  const campaigns = new CampaignStore(
    store,
    options.campaignsPersistPath === undefined
      ? defaultPath("campaigns.json")
      : options.campaignsPersistPath,
  );
  const hub = new RoomHub(store, classesDb);

  const requireAuth = (request: FastifyRequest): PublicUser | null => {
    return accounts.getUserByToken(extractAuthToken(request));
  };

  app.register(cors, { origin: true });
  app.register(websocket);

  app.get("/health", async () => {
    return {
      status: "ok",
      service: "vellum-api",
      coreVersion: CORE_VERSION,
    };
  });

  // --- Auth Routes ---
  app.post("/api/auth/register", async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ error: parsed.error.issues[0]?.message ?? "Dados de cadastro inválidos." });
    }
    const result = accounts.register(
      parsed.data.username,
      parsed.data.password,
      parsed.data.displayName,
    );
    if ("error" in result) {
      return reply.status(409).send({ error: "Esse nome de usuário já está em uso." });
    }
    return reply.status(201).send(result);
  });

  app.post("/api/auth/login", async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Informe usuário e senha." });
    }
    const result = accounts.login(parsed.data.username, parsed.data.password);
    if ("error" in result) {
      return reply.status(401).send({ error: "Usuário ou senha inválidos." });
    }
    return reply.status(200).send(result);
  });

  app.post("/api/auth/logout", async (request, reply) => {
    const token = extractAuthToken(request);
    if (token) accounts.logout(token);
    return reply.status(204).send();
  });

  app.get("/api/auth/me", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    return { user };
  });

  // --- Personal API Keys (for MCP Server) ---
  app.get("/api/auth/api-keys", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    return { apiKeys: accounts.listApiKeys(user.id) };
  });

  app.post("/api/auth/api-keys", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    const body = (request.body ?? {}) as { label?: string };
    const created = accounts.createApiKey(user.id, body.label);
    return reply.status(201).send(created);
  });

  app.delete("/api/auth/api-keys/:id", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    const { id } = request.params as { id: string };
    const revoked = accounts.revokeApiKey(user.id, id);
    if (!revoked) return reply.status(404).send({ error: "Chave não encontrada." });
    return reply.status(204).send();
  });

  // --- Global Items Database (shared across all users & campaigns) ---
  app.get("/api/items", async (request) => {
    const query = request.query as {
      category?: string;
      armorType?: string;
      q?: string;
      tag?: string;
    };
    const items = itemsDb.list({
      category: query.category,
      armorType: query.armorType,
      query: query.q,
      tag: query.tag,
    });
    return { items };
  });

  app.post("/api/items", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Faça login para cadastrar itens." });

    const parsed = createCatalogItemSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ error: parsed.error.issues[0]?.message ?? "Dados do item inválidos." });
    }

    const item = itemsDb.create(user.username, {
      ...parsed.data,
      effect: parsed.data.effect as never,
      grantedCollections: parsed.data.grantedCollections as never,
      grantedCollectionsActivation: parsed.data.grantedCollectionsActivation,
    });
    hub.broadcastInvalidateAll("items");
    return reply.status(201).send({ item });
  });

  app.delete("/api/items/:id", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });

    const { id } = request.params as { id: string };
    const status = itemsDb.delete(id, user.username);
    if (status === "not_found") return reply.status(404).send({ error: "Item não encontrado." });
    if (status === "forbidden") {
      return reply.status(403).send({ error: "Sem permissão para remover este item." });
    }
    hub.broadcastInvalidateAll("items");
    return reply.status(204).send();
  });

  // --- Public MCP Guide (Markdown) ---
  app.get("/mcp/guide", async (_request, reply) => {
    return reply.type("text/markdown; charset=utf-8").send(MCP_FULL_GUIDE_MD);
  });

  // --- MCP Streamable HTTP Endpoint (/mcp) ---
  app.post("/mcp", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) {
      return reply.status(401).send({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32001, message: "Unauthorized: forneça Authorization: Bearer vlm_..." },
      });
    }

    const body = request.body as {
      jsonrpc?: string;
      id?: string | number | null;
      method?: string;
      params?: Record<string, unknown>;
    };
    if (!body || body.jsonrpc !== "2.0" || typeof body.method !== "string") {
      return reply.status(400).send({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32600, message: "Invalid JSON-RPC 2.0 request" },
      });
    }

    const response = handleMcpRequest(
      accounts,
      user,
      {
        jsonrpc: "2.0",
        id: body.id,
        method: body.method,
        params: body.params,
      },
      {
        itemsDb,
        spellsDb,
        featsDb,
        racesDb,
        classesDb,
        monstersDb,
        campaigns,
        campaignNotes,
      },
    );
    if (response === null) {
      return reply.status(202).send();
    }
    if (body.method === "tools/call" && !response.error) {
      const toolName = String(body.params?.name ?? "");
      const resObj = response.result as { isError?: boolean } | undefined;
      if (!resObj?.isError) {
        if (toolName.includes("catalog_item")) hub.broadcastInvalidateAll("items");
        else if (toolName.includes("catalog_spell")) hub.broadcastInvalidateAll("spells");
        else if (toolName.includes("catalog_class")) hub.broadcastInvalidateAll("classes");
        else if (toolName.includes("catalog_race")) hub.broadcastInvalidateAll("races");
        else if (toolName.includes("catalog_feat")) hub.broadcastInvalidateAll("feats");
        else if (toolName.includes("catalog_monster")) hub.broadcastInvalidateAll("monsters");
        else if (toolName.includes("campaign_note")) hub.broadcastInvalidateAll("notes");
        else if (toolName === "patch_campaign" || toolName === "create_campaign") {
          hub.broadcastInvalidateAll("campaign");
        } else if (
          toolName.includes("character") ||
          toolName === "add_effect" ||
          toolName === "add_action" ||
          toolName === "add_equipment" ||
          toolName === "add_inventory_item" ||
          toolName === "update_currency"
        ) {
          hub.broadcastInvalidateAll("characters");
        }
      }
    }
    return reply.status(200).send(response);
  });

  // --- Campaigns (Table Rules + Members + Linked Session Room) ---
  app.get("/api/campaigns", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    return { campaigns: campaigns.listForUser(user.id) };
  });

  app.post("/api/campaigns", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });

    const parsed = createCampaignSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Dados da campanha inválidos." });
    }
    const campaign = campaigns.create(user, parsed.data);
    return reply.status(201).send({ campaign });
  });

  app.post("/api/campaigns/join", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });

    const parsed = joinCampaignSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Código de campanha inválido." });
    }
    const campaign = campaigns.joinByCode(parsed.data.code, user);
    if (!campaign) {
      return reply.status(404).send({ error: "Campanha não encontrada para este código." });
    }
    hub.broadcastInvalidateToRoom(campaign.sessionRoomCode, "campaign");
    return { campaign };
  });

  app.get("/api/campaigns/:id", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    const { id } = request.params as { id: string };
    const campaign = campaigns.get(id);
    if (!campaign || !campaigns.isMember(id, user.id)) {
      return reply.status(404).send({ error: "Campanha não encontrada." });
    }
    return { campaign };
  });

  app.patch("/api/campaigns/:id", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    const { id } = request.params as { id: string };
    const parsed = patchCampaignSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Alterações de campanha inválidas." });
    }
    const res = campaigns.patch(id, user.id, {
      ...parsed.data,
      upsertClass: parsed.data.upsertClass as never,
    });
    if ("error" in res) {
      if (res.error === "not_found") {
        return reply.status(404).send({ error: "Campanha não encontrada." });
      }
      return reply.status(403).send({ error: "Apenas o Mestre pode alterar regras da campanha." });
    }
    hub.broadcastInvalidateToRoom(res.campaign.sessionRoomCode, "campaign");
    return { campaign: res.campaign };
  });

  // --- Campaign Shared Characters (GM sees all read-only; players see own + public read-only) ---
  app.get("/api/campaigns/:id/characters", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    const { id } = request.params as { id: string };
    const campaign = campaigns.get(id);
    if (!campaign || !campaigns.isMember(id, user.id)) {
      return reply.status(404).send({ error: "Campanha não encontrada." });
    }

    const requesterIsGm = campaigns.isGm(id, user.id);
    const mergedClassCatalog = {
      ...STARTER_CLASS_CATALOG,
      ...Object.fromEntries(classesDb.list().map((c) => [c.id, c])),
      ...campaign.classCatalog,
    };
    const memberById = new Map(campaign.members.map((m) => [m.userId, m]));

    const summaries: CampaignCharacterSummary[] = [];
    for (const entry of accounts.listStoredCharactersByCampaign(id)) {
      const visibility = entry.character.visibility === "campaign" ? "campaign" : "private";
      const isOwner = entry.ownerUserId === user.id;
      if (!isOwner && !requesterIsGm && visibility !== "campaign") {
        continue;
      }
      const ownerUser = accounts.getUserById(entry.ownerUserId);
      const ownerMember = memberById.get(entry.ownerUserId);
      const eff = computeEffectiveCharacter(
        campaign.ruleset ?? DND5E_BASE_RULESET,
        entry.character,
        {
          classCatalog: mergedClassCatalog,
        },
      );
      summaries.push({
        id: entry.id,
        name: entry.character.name,
        avatarUrl: entry.character.avatarUrl,
        level: eff.level,
        classes: entry.character.classes,
        hpCurrent: eff.hp.current,
        hpMax: eff.hp.max,
        ac: eff.combat.ac,
        ownerUserId: entry.ownerUserId,
        ownerUsername: ownerUser?.username ?? ownerMember?.username ?? "desconhecido",
        ownerDisplayName: ownerUser?.displayName ?? ownerMember?.displayName ?? "Desconhecido",
        ownerRole: ownerMember?.role === "gm" ? "gm" : "player",
        visibility,
        isOwner,
        isReadOnly: !isOwner,
        updatedAt: entry.updatedAt,
      });
    }

    return { characters: summaries, isGm: requesterIsGm };
  });

  app.get("/api/campaigns/:id/characters/:charId", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    const { id, charId } = request.params as { id: string; charId: string };
    const campaign = campaigns.get(id);
    if (!campaign || !campaigns.isMember(id, user.id)) {
      return reply.status(404).send({ error: "Campanha não encontrada." });
    }

    const stored = accounts.getStoredCharacter(charId);
    if (!stored || stored.character.campaignId !== id) {
      return reply.status(404).send({ error: "Ficha não encontrada nesta campanha." });
    }

    const isOwner = stored.ownerUserId === user.id;
    const requesterIsGm = campaigns.isGm(id, user.id);
    const visibility = stored.character.visibility === "campaign" ? "campaign" : "private";
    if (!isOwner && !requesterIsGm && visibility !== "campaign") {
      return reply.status(403).send({ error: "Esta ficha é privada." });
    }

    const ownerUser = accounts.getUserById(stored.ownerUserId);
    const ownerMember = campaign.members.find((m) => m.userId === stored.ownerUserId);

    return {
      character: stored.character,
      isOwner,
      isReadOnly: !isOwner,
      owner: {
        userId: stored.ownerUserId,
        username: ownerUser?.username ?? ownerMember?.username ?? "desconhecido",
        displayName: ownerUser?.displayName ?? ownerMember?.displayName ?? "Desconhecido",
        role: ownerMember?.role === "gm" ? "gm" : "player",
      },
    };
  });

  // --- Campaign Notes (Private by default per author; public notes visible to all members) ---
  app.get("/api/campaigns/:id/notes", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    const { id } = request.params as { id: string };
    if (!campaigns.isMember(id, user.id)) {
      return reply.status(404).send({ error: "Campanha não encontrada." });
    }
    return { notes: campaignNotes.listVisible(id, user.id) };
  });

  app.post("/api/campaigns/:id/notes", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    const { id } = request.params as { id: string };
    const campaign = campaigns.get(id);
    if (!campaign || !campaigns.isMember(id, user.id)) {
      return reply.status(404).send({ error: "Campanha não encontrada." });
    }
    const parsed = createCampaignNoteSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ error: parsed.error.issues[0]?.message ?? "Dados da anotação inválidos." });
    }
    const member = campaign.members.find((m) => m.userId === user.id);
    const note = campaignNotes.create({
      campaignId: id,
      authorUserId: user.id,
      authorUsername: user.username,
      authorDisplayName: user.displayName,
      authorRole: member?.role === "gm" ? "gm" : "player",
      title: parsed.data.title,
      category: parsed.data.category,
      content: parsed.data.content,
      visibility: parsed.data.visibility ?? "private",
    });
    hub.broadcastInvalidateToRoom(campaign.sessionRoomCode, "notes");
    return reply.status(201).send({ note });
  });

  app.patch("/api/campaigns/:id/notes/:noteId", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    const { id, noteId } = request.params as { id: string; noteId: string };
    if (!campaigns.isMember(id, user.id)) {
      return reply.status(404).send({ error: "Campanha não encontrada." });
    }
    const parsed = updateCampaignNoteSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ error: parsed.error.issues[0]?.message ?? "Alterações de anotação inválidas." });
    }
    const res = campaignNotes.update(id, noteId, user.id, parsed.data);
    if ("error" in res) {
      if (res.error === "not_found") {
        return reply.status(404).send({ error: "Anotação não encontrada." });
      }
      return reply.status(403).send({ error: "Apenas o autor pode editar esta anotação." });
    }
    const campForNote = campaigns.get(id);
    if (campForNote) hub.broadcastInvalidateToRoom(campForNote.sessionRoomCode, "notes");
    return { note: res.note };
  });

  app.delete("/api/campaigns/:id/notes/:noteId", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    const { id, noteId } = request.params as { id: string; noteId: string };
    if (!campaigns.isMember(id, user.id)) {
      return reply.status(404).send({ error: "Campanha não encontrada." });
    }
    const status = campaignNotes.delete(id, noteId, user.id);
    if (status === "not_found") {
      return reply.status(404).send({ error: "Anotação não encontrada." });
    }
    if (status === "forbidden") {
      return reply.status(403).send({ error: "Apenas o autor pode remover esta anotação." });
    }
    const campForDelNote = campaigns.get(id);
    if (campForDelNote) hub.broadcastInvalidateToRoom(campForDelNote.sessionRoomCode, "notes");
    return reply.status(204).send();
  });

  // --- User Characters CRUD ---
  app.get("/api/characters", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    const { campaignId } = request.query as { campaignId?: string };
    return { characters: accounts.listCharacters(user.id, campaignId) };
  });

  app.post("/api/characters", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });

    const parsed = createCharacterSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Dados de personagem inválidos." });
    }

    const character = accounts.createCharacter(user.id, {
      campaignId: parsed.data.campaignId,
      name: parsed.data.name,
      template: parsed.data.template,
      classId: parsed.data.classId,
      character: parsed.data.character as unknown as BaseCharacter | undefined,
    });
    if (character.campaignId) {
      const camp = campaigns.get(character.campaignId);
      if (camp) hub.broadcastInvalidateToRoom(camp.sessionRoomCode, "characters");
    }
    return reply.status(201).send({ character });
  });

  app.put("/api/characters/:id", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });

    const { id } = request.params as { id: string };
    const parsed = updateCharacterSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Payload de personagem inválido." });
    }

    const updated = accounts.updateCharacter(
      user.id,
      id,
      parsed.data.character as unknown as BaseCharacter,
    );
    if (!updated) {
      return reply.status(404).send({ error: "Personagem não encontrado." });
    }
    if (updated.campaignId) {
      const camp = campaigns.get(updated.campaignId);
      if (camp) hub.broadcastInvalidateToRoom(camp.sessionRoomCode, "characters");
    }
    return { character: updated };
  });

  app.post("/api/characters/:id/transfer", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });

    const { id } = request.params as { id: string };
    const parsed = transferCharacterSchema.safeParse(request.body ?? {});
    if (!parsed.success || (!parsed.data.targetUserId && !parsed.data.targetUsername)) {
      return reply
        .status(400)
        .send({ error: "Informe o usuário destinatário (targetUserId ou targetUsername)." });
    }

    const stored = accounts.getStoredCharacter(id);
    if (!stored) {
      return reply.status(404).send({ error: "Personagem não encontrado." });
    }
    if (stored.ownerUserId !== user.id) {
      return reply.status(403).send({ error: "Apenas o dono atual da ficha pode transferi-la." });
    }

    const targetUser = parsed.data.targetUserId
      ? accounts.getUserById(parsed.data.targetUserId)
      : accounts.getUserByUsername(parsed.data.targetUsername ?? "");
    if (!targetUser) {
      return reply.status(404).send({ error: "Usuário destinatário não encontrado." });
    }
    if (targetUser.id === user.id) {
      return reply.status(400).send({ error: "Esta ficha já pertence à sua conta." });
    }

    const effectiveCampaignId = stored.character.campaignId ?? parsed.data.campaignId;
    if (effectiveCampaignId && !campaigns.isMember(effectiveCampaignId, targetUser.id)) {
      return reply.status(400).send({
        error: "O usuário destinatário precisa fazer parte da mesma campanha para receber a ficha.",
      });
    }

    const result = accounts.transferCharacter(user.id, id, targetUser.id, parsed.data.campaignId);
    if ("error" in result) {
      return reply.status(400).send({ error: "Não foi possível transferir a ficha." });
    }
    if (effectiveCampaignId) {
      const camp = campaigns.get(effectiveCampaignId);
      if (camp) hub.broadcastInvalidateToRoom(camp.sessionRoomCode, "characters");
    }
    return {
      character: result.character,
      newOwner: result.newOwner,
    };
  });

  app.delete("/api/characters/:id", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });

    const { id } = request.params as { id: string };
    const deleted = accounts.deleteCharacter(user.id, id);
    if (!deleted) {
      return reply.status(404).send({ error: "Personagem não encontrado." });
    }
    return reply.status(204).send();
  });

  // --- Global Shared Spells Database ---
  app.get("/api/spells", async (request) => {
    const query = request.query as { level?: string; school?: string; tag?: string; q?: string };
    const parsedLevel =
      query.level !== undefined && query.level !== ""
        ? Number.parseInt(query.level, 10)
        : undefined;
    return {
      spells: spellsDb.list({
        level: parsedLevel !== undefined && !Number.isNaN(parsedLevel) ? parsedLevel : undefined,
        school: query.school,
        tag: query.tag,
        query: query.q,
      }),
    };
  });

  app.post("/api/spells", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Faça login para criar magias." });
    const parsed = createCatalogSpellSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Dados da magia inválidos." });
    }
    const created = spellsDb.create(user.username, {
      ...parsed.data,
      effect: parsed.data.effect as never,
    });
    hub.broadcastInvalidateAll("spells");
    return reply.status(201).send({ spell: created });
  });

  app.delete("/api/spells/:id", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    const { id } = request.params as { id: string };
    const res = spellsDb.delete(id, user.username);
    if (res === "not_found") return reply.status(404).send({ error: "Magia não encontrada." });
    if (res === "forbidden") {
      return reply.status(403).send({ error: "Sem permissão para remover esta magia." });
    }
    hub.broadcastInvalidateAll("spells");
    return reply.status(204).send();
  });

  // --- Global Shared Monsters Database (for GM & MCP) ---
  app.get("/api/monsters", async (request) => {
    const query = request.query as { q?: string };
    return { monsters: monstersDb.list({ query: query.q }) };
  });

  app.post("/api/monsters", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Faça login para criar monstros." });
    const parsed = createCatalogMonsterSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Dados do monstro inválidos." });
    }
    const created = monstersDb.create(user.username, parsed.data);
    hub.broadcastInvalidateAll("monsters");
    return reply.status(201).send({ monster: created });
  });

  app.delete("/api/monsters/:id", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    const { id } = request.params as { id: string };
    const res = monstersDb.delete(id, user.username);
    if (res === "not_found") return reply.status(404).send({ error: "Monstro não encontrado." });
    if (res === "forbidden") {
      return reply.status(403).send({ error: "Sem permissão para remover este monstro." });
    }
    hub.broadcastInvalidateAll("monsters");
    return reply.status(204).send();
  });

  // --- Global Shared Feats Database ---
  app.get("/api/feats", async (request) => {
    const query = request.query as { category?: string; q?: string };
    return {
      feats: featsDb.list({ category: query.category, query: query.q }),
    };
  });

  app.post("/api/feats", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Faça login para criar talentos." });
    const parsed = createCatalogFeatSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Dados do talento inválidos." });
    }
    const created = featsDb.create(user.username, {
      ...parsed.data,
      effect: parsed.data.effect as never,
    });
    hub.broadcastInvalidateAll("feats");
    return reply.status(201).send({ feat: created });
  });

  app.delete("/api/feats/:id", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    const { id } = request.params as { id: string };
    const res = featsDb.delete(id, user.username);
    if (res === "not_found") return reply.status(404).send({ error: "Talento não encontrado." });
    if (res === "forbidden") {
      return reply.status(403).send({ error: "Sem permissão para remover este talento." });
    }
    hub.broadcastInvalidateAll("feats");
    return reply.status(204).send();
  });

  // --- Global Shared Races Database ---
  app.get("/api/races", async (request) => {
    const query = request.query as { q?: string };
    return {
      races: racesDb.list({ query: query.q }),
    };
  });

  app.post("/api/races", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Faça login para criar raças." });
    const parsed = createCatalogRaceSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Dados da raça inválidos." });
    }
    const created = racesDb.create(user.username, {
      ...parsed.data,
      traits: parsed.data.traits as never,
    });
    hub.broadcastInvalidateAll("races");
    return reply.status(201).send({ race: created });
  });

  app.delete("/api/races/:id", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    const { id } = request.params as { id: string };
    const res = racesDb.delete(id, user.username);
    if (res === "not_found") return reply.status(404).send({ error: "Raça não encontrada." });
    if (res === "forbidden") {
      return reply.status(403).send({ error: "Sem permissão para remover esta raça." });
    }
    hub.broadcastInvalidateAll("races");
    return reply.status(204).send();
  });

  // --- Global Shared Classes Database ---
  app.get("/api/classes", async (request) => {
    const query = request.query as { q?: string };
    return {
      classes: classesDb.list({ query: query.q }),
    };
  });

  app.post("/api/classes", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Faça login para criar classes." });
    const parsed = createCatalogClassSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Dados da classe inválidos." });
    }
    const created = classesDb.create(user.username, {
      ...parsed.data,
      classDice: parsed.data.classDice as never,
      collections: parsed.data.collections as never,
      rollTables: parsed.data.rollTables as never,
      features: parsed.data.features as never,
    });
    hub.broadcastInvalidateAll("classes");
    return reply.status(201).send({ classDef: created });
  });

  app.delete("/api/classes/:id", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    const { id } = request.params as { id: string };
    const res = classesDb.delete(id, user.username);
    if (res === "not_found") return reply.status(404).send({ error: "Classe não encontrada." });
    if (res === "forbidden") {
      return reply.status(403).send({ error: "Sem permissão para remover esta classe." });
    }
    hub.broadcastInvalidateAll("classes");
    return reply.status(204).send();
  });

  // --- Rooms HTTP & WebSockets ---
  app.post("/api/rooms", async (request, reply) => {
    const parsed = createRoomBodySchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Nome da sala inválido." });
    }
    const room = store.createRoom(parsed.data.name);
    return reply.status(201).send({
      code: room.code,
      name: room.name,
      createdAt: room.createdAt,
    });
  });

  app.get("/api/rooms/:code", async (request, reply) => {
    const { code } = request.params as { code: string };
    const room = store.getRoom(code);
    if (!room) {
      return reply.status(404).send({ error: "Sala não encontrada." });
    }
    return {
      code: room.code,
      name: room.name,
      createdAt: room.createdAt,
      characterCount: Object.keys(room.characters).length,
    };
  });

  app.register(async (wsApp) => {
    wsApp.get("/ws/rooms/:code", { websocket: true }, (socket, request) => {
      const { code } = request.params as { code: string };
      const query = request.query as {
        clientId?: string;
        name?: string;
        role?: string;
      };

      const role: ParticipantRole = query.role === "gm" ? "gm" : "player";
      const clientId =
        query.clientId?.trim() || `cli-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const name = query.name?.trim() || (role === "gm" ? "Mestre" : "Jogador");

      hub.join(code, socket, { clientId, name, role });
    });
  });

  // --- Production Static Frontend Serving (SPA + PWA assets) ---
  const configuredWebDir =
    options.webDistDir !== undefined ? options.webDistDir : (process.env.WEB_DIST_DIR ?? null);
  const webDistRoot = configuredWebDir ? resolve(configuredWebDir) : null;

  if (webDistRoot && existsSync(join(webDistRoot, "index.html"))) {
    const MIME_TYPES: Record<string, string> = {
      ".html": "text/html; charset=utf-8",
      ".js": "application/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".svg": "image/svg+xml",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
      ".ico": "image/x-icon",
      ".json": "application/json; charset=utf-8",
      ".webmanifest": "application/manifest+json; charset=utf-8",
      ".woff2": "font/woff2",
    };

    const indexHtml = readFileSync(join(webDistRoot, "index.html"));

    app.setNotFoundHandler((request, reply) => {
      const reqPath = request.url.split("?")[0] ?? "/";
      if (
        request.method !== "GET" ||
        reqPath.startsWith("/api/") ||
        reqPath.startsWith("/ws/") ||
        reqPath === "/mcp"
      ) {
        return reply.status(404).send({ error: "Rota não encontrada." });
      }

      const relPath = reqPath === "/" ? "index.html" : reqPath.replace(/^\/+/, "");
      const candidate = resolve(webDistRoot, relPath);
      if (
        (candidate === webDistRoot || candidate.startsWith(`${webDistRoot}${sep}`)) &&
        existsSync(candidate) &&
        statSync(candidate).isFile()
      ) {
        const ext = extname(candidate).toLowerCase();
        const mime = MIME_TYPES[ext] ?? "application/octet-stream";
        if (relPath.startsWith("assets/")) {
          reply.header("Cache-Control", "public, max-age=31536000, immutable");
        }
        return reply.type(mime).send(readFileSync(candidate));
      }

      return reply.type("text/html; charset=utf-8").send(indexHtml);
    });
  }

  return app;
}
