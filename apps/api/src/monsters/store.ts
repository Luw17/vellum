import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  type CatalogMonster,
  type MonsterAttack,
  type RaceSize,
  STARTER_NPC_TEMPLATES,
} from "@vellum/core";

export interface CreateCatalogMonsterInput {
  name: string;
  size?: RaceSize;
  creatureType?: string;
  cr?: string;
  hpMax: number;
  ac: number;
  initiativeBonus?: number;
  speed?: number;
  resistances?: string[];
  immunities?: string[];
  vulnerabilities?: string[];
  attacks?: Array<Omit<MonsterAttack, "id"> & { id?: string }>;
  notes?: string;
  tags?: string[];
}

export interface ListMonstersFilter {
  query?: string;
}

const SYSTEM_DATE = "2026-01-01T00:00:00.000Z";

const SYSTEM_MONSTERS: CatalogMonster[] = Object.values(STARTER_NPC_TEMPLATES).map((tpl) => ({
  id: tpl.id,
  name: tpl.name,
  size: "medium",
  creatureType: "humanoid",
  hpMax: tpl.hp,
  ac: tpl.ac,
  initiativeBonus: Math.floor((tpl.dexScore - 10) / 2),
  speed: 9,
  attacks: [
    {
      id: `${tpl.id}-atk-1`,
      name: tpl.attackName,
      attackBonus: tpl.attackBonus,
      damageFormula: tpl.damageFormula,
      damageType: tpl.damageType,
    },
  ],
  tags: ["starter", "npc"],
  isSystem: true,
  createdAt: SYSTEM_DATE,
}));

export class MonsterDatabaseStore {
  private customMonsters = new Map<string, CatalogMonster>();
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
      const parsed = JSON.parse(raw) as Record<string, CatalogMonster>;
      for (const m of Object.values(parsed)) {
        if (!m.isSystem) {
          this.customMonsters.set(m.id, m);
        }
      }
    } catch {
      // First run
    }
  }

  private flush(): void {
    if (!this.persistPath) return;
    try {
      mkdirSync(dirname(this.persistPath), { recursive: true });
      const data = Object.fromEntries(this.customMonsters.entries());
      const tmp = `${this.persistPath}.tmp`;
      writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
      renameSync(tmp, this.persistPath);
    } catch (err) {
      console.error("[MonsterDatabaseStore] Failed to persist monsters:", err);
    }
  }

  list(filter: ListMonstersFilter = {}): CatalogMonster[] {
    const all: CatalogMonster[] = [
      ...Array.from(this.customMonsters.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
      ...SYSTEM_MONSTERS,
    ];
    const q = filter.query?.trim().toLowerCase();
    if (!q) return all;
    return all.filter((m) =>
      `${m.name} ${m.creatureType ?? ""} ${m.cr ?? ""} ${m.notes ?? ""} ${m.tags.join(" ")}`
        .toLowerCase()
        .includes(q),
    );
  }

  get(id: string): CatalogMonster | undefined {
    return this.customMonsters.get(id) ?? SYSTEM_MONSTERS.find((m) => m.id === id);
  }

  create(createdBy: string, input: CreateCatalogMonsterInput): CatalogMonster {
    const id = `mon-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
    const attacks: MonsterAttack[] = (input.attacks ?? []).map((atk, idx) => ({
      id: atk.id?.trim() || `atk-${idx + 1}-${randomBytes(2).toString("hex")}`,
      name: atk.name.trim() || "Ataque",
      attackBonus: Math.floor(atk.attackBonus),
      damageFormula: atk.damageFormula.trim() || "1d6",
      damageType: atk.damageType.trim() || "slashing",
      description: atk.description?.trim() || undefined,
    }));

    const monster: CatalogMonster = {
      id,
      name: input.name.trim(),
      size: input.size ?? "medium",
      creatureType: input.creatureType?.trim() || undefined,
      cr: input.cr?.trim() || undefined,
      hpMax: Math.max(1, Math.floor(input.hpMax)),
      ac: Math.max(1, Math.floor(input.ac)),
      initiativeBonus: Math.floor(input.initiativeBonus ?? 0),
      speed: input.speed ?? 9,
      resistances: input.resistances?.length ? input.resistances : undefined,
      immunities: input.immunities?.length ? input.immunities : undefined,
      vulnerabilities: input.vulnerabilities?.length ? input.vulnerabilities : undefined,
      attacks,
      notes: input.notes?.trim() || undefined,
      tags: Array.from(
        new Set([
          ...(input.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean),
          "custom",
        ]),
      ),
      isSystem: false,
      createdBy,
      createdAt: new Date().toISOString(),
    };

    this.customMonsters.set(id, monster);
    this.flush();
    return monster;
  }

  update(
    id: string,
    username: string,
    patch: Partial<CreateCatalogMonsterInput>,
  ): { monster: CatalogMonster } | { error: "not_found" | "forbidden" } {
    const existing = this.customMonsters.get(id);
    if (!existing) {
      if (SYSTEM_MONSTERS.some((m) => m.id === id)) return { error: "forbidden" };
      return { error: "not_found" };
    }
    if (existing.createdBy && existing.createdBy !== username) {
      return { error: "forbidden" };
    }
    const updated: CatalogMonster = {
      ...existing,
      ...patch,
      id: existing.id,
      name: typeof patch.name === "string" && patch.name.trim() ? patch.name.trim() : existing.name,
      attacks: Array.isArray(patch.attacks)
        ? patch.attacks.map((atk, idx) => ({
            id: atk.id?.trim() || `atk-${idx + 1}-${randomBytes(2).toString("hex")}`,
            name: atk.name.trim() || "Ataque",
            attackBonus: Math.floor(atk.attackBonus),
            damageFormula: atk.damageFormula.trim() || "1d6",
            damageType: atk.damageType.trim() || "slashing",
            description: atk.description?.trim() || undefined,
          }))
        : existing.attacks,
      tags: Array.isArray(patch.tags)
        ? Array.from(new Set(patch.tags.map((t) => t.trim().toLowerCase()).filter(Boolean)))
        : existing.tags,
      isSystem: false,
      createdBy: existing.createdBy,
      createdAt: existing.createdAt,
    };
    this.customMonsters.set(id, updated);
    this.flush();
    return { monster: updated };
  }

  delete(id: string, username: string): "deleted" | "not_found" | "forbidden" {
    const existing = this.customMonsters.get(id);
    if (!existing) {
      if (SYSTEM_MONSTERS.some((m) => m.id === id)) return "forbidden";
      return "not_found";
    }
    if (existing.createdBy && existing.createdBy !== username) {
      return "forbidden";
    }
    this.customMonsters.delete(id);
    this.flush();
    return "deleted";
  }
}
