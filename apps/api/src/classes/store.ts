import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  type ArmorType,
  type ClassCollectionDefinition,
  type ClassDefinition,
  type ClassDieDefinition,
  type ClassFeatureDefinition,
  type ClassResourceDefinition,
  type ClassSpellcastingSpec,
  DND5E_STANDARD_CLASSES,
  type RollTableDefinition,
  type SubclassDefinition,
} from "@vellum/core";

export interface CreateCatalogClassInput {
  name: string;
  description?: string;
  hitDie: number;
  primaryAbility?: string;
  tags?: string[];
  savingThrowProficiencies: string[];
  armorProficiencies?: ArmorType[];
  weaponProficiencies?: string[];
  subclassLevel?: number;
  subclasses?: SubclassDefinition[];
  spellcasting?: ClassSpellcastingSpec;
  resources?: ClassResourceDefinition[];
  classDice?: ClassDieDefinition[];
  collections?: ClassCollectionDefinition[];
  rollTables?: RollTableDefinition[];
  features: ClassFeatureDefinition[];
}

export class ClassDatabaseStore {
  private customClasses = new Map<string, ClassDefinition>();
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
      const parsed = JSON.parse(raw) as Record<string, ClassDefinition>;
      for (const cls of Object.values(parsed)) {
        if (!cls.isSystem) {
          this.customClasses.set(cls.id, cls);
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
      const data = Object.fromEntries(this.customClasses.entries());
      const tmp = `${this.persistPath}.tmp`;
      writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
      renameSync(tmp, this.persistPath);
    } catch (err) {
      console.error("[ClassDatabaseStore] Failed to persist classes:", err);
    }
  }

  list(filter: { query?: string } = {}): ClassDefinition[] {
    const all: ClassDefinition[] = [
      ...Array.from(this.customClasses.values()).sort((a, b) =>
        (b.createdAt ?? "").localeCompare(a.createdAt ?? ""),
      ),
      ...Object.values(DND5E_STANDARD_CLASSES),
    ];

    const q = filter.query?.trim().toLowerCase();
    if (!q) return all;

    return all.filter((cls) => {
      const hay = `${cls.name} ${cls.description ?? ""} ${cls.tags.join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }

  create(createdBy: string, input: CreateCatalogClassInput): ClassDefinition {
    const slug = input.name
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[^a-z0-9]+/g, "_")
      .slice(0, 24);
    const id = `cls_${slug || "custom"}_${randomBytes(2).toString("hex")}`;

    const tags = Array.from(
      new Set([
        ...(input.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean),
        ...(input.spellcasting ? ["caster"] : ["martial"]),
        "custom",
      ]),
    );

    const created: ClassDefinition = {
      id,
      name: input.name.trim(),
      description: input.description?.trim() || undefined,
      hitDie: Math.max(4, Math.min(20, Math.floor(input.hitDie))),
      primaryAbility: input.primaryAbility?.trim() || undefined,
      tags,
      savingThrowProficiencies: input.savingThrowProficiencies,
      armorProficiencies: input.armorProficiencies?.length ? input.armorProficiencies : undefined,
      weaponProficiencies: input.weaponProficiencies?.length
        ? input.weaponProficiencies
        : undefined,
      subclassLevel: input.subclassLevel ?? 3,
      subclasses: input.subclasses?.length ? input.subclasses : undefined,
      spellcasting: input.spellcasting,
      resources: input.resources?.length ? input.resources : undefined,
      classDice: input.classDice?.length ? input.classDice : undefined,
      collections: input.collections?.length ? input.collections : undefined,
      rollTables: input.rollTables?.length ? input.rollTables : undefined,
      features: input.features,
      isSystem: false,
      createdBy,
      createdAt: new Date().toISOString(),
    };

    this.customClasses.set(id, created);
    this.flush();
    return created;
  }

  update(
    id: string,
    username: string,
    patch: Partial<CreateCatalogClassInput>,
  ): { classDef: ClassDefinition } | { error: "not_found" | "forbidden" } {
    const existing = this.customClasses.get(id);
    if (!existing) {
      if (DND5E_STANDARD_CLASSES[id]) return { error: "forbidden" };
      return { error: "not_found" };
    }
    if (existing.createdBy && existing.createdBy !== username) {
      return { error: "forbidden" };
    }
    const updated: ClassDefinition = {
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
    this.customClasses.set(id, updated);
    this.flush();
    return { classDef: updated };
  }

  delete(id: string, username: string): "deleted" | "not_found" | "forbidden" {
    const existing = this.customClasses.get(id);
    if (!existing) {
      if (DND5E_STANDARD_CLASSES[id]) {
        return "forbidden";
      }
      return "not_found";
    }
    if (existing.createdBy && existing.createdBy !== username) {
      return "forbidden";
    }
    this.customClasses.delete(id);
    this.flush();
    return "deleted";
  }
}
