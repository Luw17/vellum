import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import { type BaseCharacter, CORE_VERSION } from "@vellum/core";
import Fastify, { type FastifyRequest } from "fastify";
import { z } from "zod";
import { AccountStore, type PublicUser } from "./auth/store.js";
import { handleMcpRequest } from "./mcp/handler.js";
import { RoomHub } from "./rooms/hub.js";
import type { ParticipantRole } from "./rooms/protocol.js";
import { RoomStore } from "./rooms/store.js";

export interface BuildServerOptions {
  persistPath?: string | null;
  accountsPersistPath?: string | null;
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
  name: z.string().trim().min(1).max(60).optional(),
  template: z.enum(["blank", "demo"]).optional(),
  classId: z.string().trim().min(1).max(40).optional(),
  character: z.record(z.unknown()).optional(),
});

const updateCharacterSchema = z.object({
  character: z.record(z.unknown()),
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

  const store = new RoomStore(
    options.persistPath === undefined ? "data/rooms.json" : options.persistPath,
  );
  const accounts = new AccountStore(
    options.accountsPersistPath === undefined
      ? options.persistPath === null
        ? null
        : "data/accounts.json"
      : options.accountsPersistPath,
  );
  const hub = new RoomHub(store);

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

    const response = handleMcpRequest(accounts, user, {
      jsonrpc: "2.0",
      id: body.id,
      method: body.method,
      params: body.params,
    });
    if (response === null) {
      return reply.status(202).send();
    }
    return reply.status(200).send(response);
  });

  // --- User Characters CRUD ---
  app.get("/api/characters", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });
    return { characters: accounts.listCharacters(user.id) };
  });

  app.post("/api/characters", async (request, reply) => {
    const user = requireAuth(request);
    if (!user) return reply.status(401).send({ error: "Não autenticado." });

    const parsed = createCharacterSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({ error: "Dados de personagem inválidos." });
    }

    const character = accounts.createCharacter(user.id, {
      name: parsed.data.name,
      template: parsed.data.template,
      classId: parsed.data.classId,
      character: parsed.data.character as unknown as BaseCharacter | undefined,
    });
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
    return { character: updated };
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

  return app;
}
