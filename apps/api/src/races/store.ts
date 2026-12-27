import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  type ArmorType,
  type CatalogRace,
  DND5E_STANDARD_RACES,
  type RaceChoiceSpec,
  type RaceGrantedResource,
  type RaceSize,
  type RaceTraitDefinition,
} from "@vellum/core";

export interface CreateCatalogRaceInput {
  name: string;
  size: RaceSize;
  baseSpeed: number;
  abilityBonuses?: Record<string, number>;
  choices?: RaceChoiceSpec;
  languages: string[];
  senses?: string[];
  armorProficiencies?: ArmorType[];
  weaponProficiencies?: string[];
  skillProficiencies?: string[];
  grantedSpellIds?: string[];
  grantedResource?: RaceGrantedResource;
  traits: RaceTraitDefinition[];
  tags?: string[];
  description?: string;
}

export class RaceDatabaseStore {
  private customRaces = new Map<string, CatalogRace>();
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
      const parsed = JSON.parse(raw) as Record<string, CatalogRace>;
      for (const race of Object.values(parsed)) {
        if (!race.isSystem) {
          this.customRaces.set(race.id, race);
        }
      }
    } catch {
      // First run: no custom races persisted yet
    }
  }

  private flush(): void {
    if (!this.persistPath) return;
    try {
      mkdirSync(dirname(this.persistPath), { recursive: true });
      const data = Object.fromEntries(this.customRaces.entries());
      const tmp = `${this.persistPath}.tmp`;
      writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
      renameSync(tmp, this.persistPath);
    } catch (err) {
      console.error("[RaceDatabaseStore] Failed to persist races:", err);
    }
  }

  list(filter: { query?: string } = {}): CatalogRace[] {
    const all: CatalogRace[] = [
      ...Array.from(this.customRaces.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
      ...DND5E_STANDARD_RACES,
    ];

    const q = filter.query?.trim().toLowerCase();
    if (!q) return all;

    return all.filter((race) => {
      const hay = `${race.name} ${race.description ?? ""} ${race.tags.join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }

  create(createdBy: string, input: CreateCatalogRaceInput): CatalogRace {
    const id = `race-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
    const tags = Array.from(
      new Set([
        ...(input.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean),
        input.size,
        "custom",
      ]),
    );

    const race: CatalogRace = {
      id,
      name: input.name.trim(),
      size: input.size,
      baseSpeed: Math.max(1.5, Math.min(30, input.baseSpeed)),
      abilityBonuses: input.abilityBonuses,
      choices: input.choices,
      languages: input.languages.length > 0 ? input.languages : ["Comum"],
      senses: input.senses?.length ? input.senses : undefined,
      armorProficiencies: input.armorProficiencies?.length ? input.armorProficiencies : undefined,
      weaponProficiencies: input.weaponProficiencies?.length
        ? input.weaponProficiencies
        : undefined,
      skillProficiencies: input.skillProficiencies?.length ? input.skillProficiencies : undefined,
      grantedSpellIds: input.grantedSpellIds?.length ? input.grantedSpellIds : undefined,
      grantedResource: input.grantedResource,
      traits: input.traits,
      tags,
      description: input.description?.trim() || undefined,
      isSystem: false,
      createdBy,
      createdAt: new Date().toISOString(),
    };

    this.customRaces.set(id, race);
    this.flush();
    return race;
  }

  update(
    id: string,
    username: string,
    patch: Partial<CreateCatalogRaceInput>,
  ): { race: CatalogRace } | { error: "not_found" | "forbidden" } {
    const existing = this.customRaces.get(id);
    if (!existing) {
      if (DND5E_STANDARD_RACES.some((r) => r.id === id)) return { error: "forbidden" };
      return { error: "not_found" };
    }
    if (existing.createdBy && existing.createdBy !== username) {
      return { error: "forbidden" };
    }
    const updated: CatalogRace = {
      ...existing,
      ...patch,
      id: existing.id,
      name: typeof patch.name === "string" && patch.name.trim() ? patch.name.trim() : existing.name,
      tags: Array.isArray(patch.tags)
        ? Array.from(new Set(patch.tags.map((t) => t.trim().toLowerCase()).filter(Boolean)))
        : existing.tags,
      isSystem: false,
      createdBy: existing.createdBy,
      createdAt: existing.createdAt,
    };
    this.customRaces.set(id, updated);
    this.flush();
    return { race: updated };
  }

  delete(id: string, username: string): "deleted" | "not_found" | "forbidden" {
    const existing = this.customRaces.get(id);
    if (!existing) {
      if (DND5E_STANDARD_RACES.some((r) => r.id === id)) {
        return "forbidden";
      }
      return "not_found";
    }
    if (existing.createdBy && existing.createdBy !== username) {
      return "forbidden";
    }
    this.customRaces.delete(id);
    this.flush();
    return "deleted";
  }
}
