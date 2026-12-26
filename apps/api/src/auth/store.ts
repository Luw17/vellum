import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  type BaseCharacter,
  STARTER_CLASS_CATALOG,
  createDemoCharacter,
  syncCharacterWithClasses,
} from "@vellum/core";

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  createdAt: string;
}

interface StoredUser extends PublicUser {
  passwordHash: string;
  salt: string;
}

interface StoredSession {
  token: string;
  userId: string;
  createdAt: string;
}

export interface PublicApiKey {
  id: string;
  label: string;
  prefix: string;
  createdAt: string;
}

interface StoredApiKey extends PublicApiKey {
  userId: string;
  keyHash: string;
}

export interface StoredCharacter {
  id: string;
  ownerUserId: string;
  character: BaseCharacter;
  updatedAt: string;
}

interface AccountsDiskData {
  users: Record<string, StoredUser>;
  sessions: Record<string, StoredSession>;
  apiKeys?: Record<string, StoredApiKey>;
  characters: Record<string, StoredCharacter>;
}

function hashApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey).digest("hex");
}

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 64).toString("hex");
}

function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
  const actual = Buffer.from(hashPassword(password, salt), "hex");
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export function createBlankCharacter(name: string, classId?: string): BaseCharacter {
  const id = `char-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
  const cleanClassId = classId?.trim() || undefined;
  const hitDie = cleanClassId ? (STARTER_CLASS_CATALOG[cleanClassId]?.hitDie ?? 10) : 0;
  const blank: BaseCharacter = {
    id,
    name: name.trim() || "Novo Personagem",
    rulesetId: "dnd5e-base",
    classes: cleanClassId ? [{ classId: cleanClassId, level: 1 }] : [],
    attributes: {
      str: 10,
      dex: 10,
      con: 10,
      int: 10,
      wis: 10,
      cha: 10,
    },
    savingThrows: {},
    skills: {},
    hp: {
      current: hitDie,
      maxBase: hitDie,
      temp: 0,
      mode: "fixed",
      levelGains: cleanClassId ? [{ level: 1, classId: cleanClassId, hitDie, roll: hitDie }] : [],
    },
    baseSpeed: 9,
    resources: [],
    equipment: [],
    activeEffects: [],
    actions: [
      {
        id: `act-unarmed-${id}`,
        name: "Ataque Básico",
        kind: "attack",
        tags: ["weapon", "melee", "bludgeoning"],
        attackBonusFormula: "@str.mod + @pb",
        criticalThreshold: 20,
        damageFormula: "1d6 + @str.mod",
        damageType: "bludgeoning",
        description: "Ataque corpo a corpo padrão (personalizável).",
      },
    ],
  };
  return cleanClassId ? syncCharacterWithClasses(blank, STARTER_CLASS_CATALOG) : blank;
}

export class AccountStore {
  private users = new Map<string, StoredUser>();
  private usernameIndex = new Map<string, string>();
  private sessions = new Map<string, StoredSession>();
  private apiKeys = new Map<string, StoredApiKey>();
  private apiKeyHashIndex = new Map<string, string>();
  private characters = new Map<string, StoredCharacter>();
  private persistPath: string | null;

  constructor(persistPath: string | null = null) {
    this.persistPath = persistPath;
    if (persistPath) {
      this.loadFromDisk(persistPath);
    }
  }

  private loadFromDisk(path: string): void {
    try {
      const raw = readFileSync(path, "utf-8");
      const data = JSON.parse(raw) as AccountsDiskData;
      for (const user of Object.values(data.users ?? {})) {
        this.users.set(user.id, user);
        this.usernameIndex.set(user.username, user.id);
      }
      for (const session of Object.values(data.sessions ?? {})) {
        this.sessions.set(session.token, session);
      }
      for (const key of Object.values(data.apiKeys ?? {})) {
        this.apiKeys.set(key.id, key);
        this.apiKeyHashIndex.set(key.keyHash, key.id);
      }
      for (const char of Object.values(data.characters ?? {})) {
        this.characters.set(char.id, char);
      }
    } catch {
      // First run: no file yet
    }
  }

  private flush(): void {
    if (!this.persistPath) return;
    try {
      mkdirSync(dirname(this.persistPath), { recursive: true });
      const payload: AccountsDiskData = {
        users: Object.fromEntries(this.users.entries()),
        sessions: Object.fromEntries(this.sessions.entries()),
        apiKeys: Object.fromEntries(this.apiKeys.entries()),
        characters: Object.fromEntries(this.characters.entries()),
      };
      const tmp = `${this.persistPath}.tmp`;
      writeFileSync(tmp, JSON.stringify(payload, null, 2), "utf-8");
      renameSync(tmp, this.persistPath);
    } catch (err) {
      console.error("[AccountStore] Failed to persist accounts:", err);
    }
  }

  private toPublicUser(user: StoredUser): PublicUser {
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      createdAt: user.createdAt,
    };
  }

  private createSession(userId: string): string {
    const token = randomBytes(32).toString("hex");
    this.sessions.set(token, {
      token,
      userId,
      createdAt: new Date().toISOString(),
    });
    this.flush();
    return token;
  }

  register(
    usernameRaw: string,
    password: string,
    displayNameRaw?: string,
  ): { user: PublicUser; token: string } | { error: "username_taken" } {
    const username = usernameRaw.trim().toLowerCase();
    if (this.usernameIndex.has(username)) {
      return { error: "username_taken" };
    }

    const id = `usr-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
    const salt = randomBytes(16).toString("hex");
    const passwordHash = hashPassword(password, salt);

    const user: StoredUser = {
      id,
      username,
      displayName: displayNameRaw?.trim() || usernameRaw.trim(),
      passwordHash,
      salt,
      createdAt: new Date().toISOString(),
    };

    this.users.set(id, user);
    this.usernameIndex.set(username, id);
    const token = this.createSession(id);
    return { user: this.toPublicUser(user), token };
  }

  login(
    usernameRaw: string,
    password: string,
  ): { user: PublicUser; token: string } | { error: "invalid_credentials" } {
    const username = usernameRaw.trim().toLowerCase();
    const userId = this.usernameIndex.get(username);
    if (!userId) return { error: "invalid_credentials" };

    const user = this.users.get(userId);
    if (!user || !verifyPassword(password, user.salt, user.passwordHash)) {
      return { error: "invalid_credentials" };
    }

    const token = this.createSession(user.id);
    return { user: this.toPublicUser(user), token };
  }

  logout(token: string): void {
    if (this.sessions.delete(token)) {
      this.flush();
    }
  }

  getUserByToken(token: string | undefined): PublicUser | null {
    if (!token) return null;
    if (token.startsWith("vlm_")) {
      return this.getUserByApiKey(token);
    }
    const session = this.sessions.get(token);
    if (!session) return null;
    const user = this.users.get(session.userId);
    return user ? this.toPublicUser(user) : null;
  }

  createApiKey(userId: string, labelRaw?: string): { apiKey: PublicApiKey; key: string } {
    const id = `key-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
    const rawKey = `vlm_${randomBytes(24).toString("hex")}`;
    const keyHash = hashApiKey(rawKey);
    const stored: StoredApiKey = {
      id,
      userId,
      label: labelRaw?.trim() || "Chave MCP",
      prefix: `${rawKey.slice(0, 12)}…`,
      keyHash,
      createdAt: new Date().toISOString(),
    };
    this.apiKeys.set(id, stored);
    this.apiKeyHashIndex.set(keyHash, id);
    this.flush();
    return {
      apiKey: {
        id: stored.id,
        label: stored.label,
        prefix: stored.prefix,
        createdAt: stored.createdAt,
      },
      key: rawKey,
    };
  }

  listApiKeys(userId: string): PublicApiKey[] {
    return Array.from(this.apiKeys.values())
      .filter((k) => k.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((k) => ({
        id: k.id,
        label: k.label,
        prefix: k.prefix,
        createdAt: k.createdAt,
      }));
  }

  revokeApiKey(userId: string, keyId: string): boolean {
    const existing = this.apiKeys.get(keyId);
    if (!existing || existing.userId !== userId) return false;
    this.apiKeys.delete(keyId);
    this.apiKeyHashIndex.delete(existing.keyHash);
    this.flush();
    return true;
  }

  getUserByApiKey(rawKey: string | undefined): PublicUser | null {
    if (!rawKey) return null;
    const keyId = this.apiKeyHashIndex.get(hashApiKey(rawKey.trim()));
    if (!keyId) return null;
    const stored = this.apiKeys.get(keyId);
    if (!stored) return null;
    const user = this.users.get(stored.userId);
    return user ? this.toPublicUser(user) : null;
  }

  getUserById(userId: string): PublicUser | null {
    const user = this.users.get(userId);
    return user ? this.toPublicUser(user) : null;
  }

  getUserByUsername(username: string): PublicUser | null {
    const normalized = username.trim().toLowerCase().replace(/^@/, "");
    const userId = this.usernameIndex.get(normalized);
    if (!userId) return null;
    const user = this.users.get(userId);
    return user ? this.toPublicUser(user) : null;
  }

  getStoredCharacter(characterId: string): StoredCharacter | null {
    return this.characters.get(characterId) ?? null;
  }

  listStoredCharactersByCampaign(campaignId: string): StoredCharacter[] {
    return Array.from(this.characters.values())
      .filter((entry) => entry.character.campaignId === campaignId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  transferCharacter(
    ownerUserId: string,
    characterId: string,
    targetUserId: string,
    campaignId?: string,
  ):
    | { character: BaseCharacter; newOwner: PublicUser }
    | { error: "not_found" | "forbidden" | "target_not_found" } {
    const existing = this.characters.get(characterId);
    if (!existing) {
      return { error: "not_found" };
    }
    if (existing.ownerUserId !== ownerUserId) {
      return { error: "forbidden" };
    }
    const targetUser = this.users.get(targetUserId);
    if (!targetUser) {
      return { error: "target_not_found" };
    }

    const updatedCharacter: BaseCharacter = {
      ...existing.character,
      campaignId: existing.character.campaignId ?? campaignId,
    };
    this.characters.set(characterId, {
      id: characterId,
      ownerUserId: targetUser.id,
      character: updatedCharacter,
      updatedAt: new Date().toISOString(),
    });
    this.flush();
    return {
      character: updatedCharacter,
      newOwner: this.toPublicUser(targetUser),
    };
  }

  getCharacter(userId: string, characterId: string): BaseCharacter | null {
    const existing = this.characters.get(characterId);
    if (!existing || existing.ownerUserId !== userId) return null;
    return existing.character;
  }

  listCharacters(userId: string, campaignId?: string): BaseCharacter[] {
    return Array.from(this.characters.values())
      .filter((entry) => {
        if (entry.ownerUserId !== userId) return false;
        if (campaignId) return entry.character.campaignId === campaignId;
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((entry) => entry.character);
  }

  createCharacter(
    userId: string,
    options: {
      campaignId?: string;
      name?: string;
      template?: "blank" | "demo";
      classId?: string;
      character?: BaseCharacter;
    },
  ): BaseCharacter {
    let character: BaseCharacter;
    if (options.character) {
      const uniqueId = `char-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
      character = {
        ...options.character,
        id: uniqueId,
        campaignId: options.campaignId ?? options.character.campaignId,
      };
    } else if (options.template === "demo") {
      const demo = createDemoCharacter();
      const uniqueId = `char-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
      character = {
        ...demo,
        id: uniqueId,
        campaignId: options.campaignId,
        name: options.name?.trim() || demo.name,
      };
    } else {
      character = createBlankCharacter(options.name ?? "Novo Personagem", options.classId);
      if (options.campaignId) {
        character.campaignId = options.campaignId;
      }
    }

    const record: StoredCharacter = {
      id: character.id,
      ownerUserId: userId,
      character,
      updatedAt: new Date().toISOString(),
    };
    this.characters.set(character.id, record);
    this.flush();
    return character;
  }

  updateCharacter(
    userId: string,
    characterId: string,
    character: BaseCharacter,
  ): BaseCharacter | null {
    const existing = this.characters.get(characterId);
    if (!existing || existing.ownerUserId !== userId) {
      return null;
    }

    const updated: BaseCharacter = { ...character, id: characterId };
    this.characters.set(characterId, {
      id: characterId,
      ownerUserId: userId,
      character: updated,
      updatedAt: new Date().toISOString(),
    });
    this.flush();
    return updated;
  }

  deleteCharacter(userId: string, characterId: string): boolean {
    const existing = this.characters.get(characterId);
    if (!existing || existing.ownerUserId !== userId) {
      return false;
    }
    this.characters.delete(characterId);
    this.flush();
    return true;
  }
}
