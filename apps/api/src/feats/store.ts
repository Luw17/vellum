import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  type CatalogFeat,
  DND5E_STANDARD_FEATS,
  type Effect,
  type FeatCategory,
  type ResourceResetRule,
} from "@vellum/core";

export interface CreateCatalogFeatInput {
  name: string;
  category: FeatCategory;
  prerequisite?: string;
  tags?: string[];
  description?: string;
  effect?: Effect;
  grantedSpellIds?: string[];
  grantedSaveProficiencies?: string[];
  grantedResource?: {
    id: string;
    name: string;
    maxFormula: string;
    resetOn: ResourceResetRule;
  };
}

export class FeatDatabaseStore {
  private customFeats = new Map<string, CatalogFeat>();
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
      const parsed = JSON.parse(raw) as Record<string, CatalogFeat>;
      for (const feat of Object.values(parsed)) {
        if (!feat.isSystem) {
          this.customFeats.set(feat.id, feat);
        }
      }
    } catch {
      // First run: no custom feats persisted yet
    }
  }

  private flush(): void {
    if (!this.persistPath) return;
    try {
      mkdirSync(dirname(this.persistPath), { recursive: true });
      const data = Object.fromEntries(this.customFeats.entries());
      const tmp = `${this.persistPath}.tmp`;
      writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
      renameSync(tmp, this.persistPath);
    } catch (err) {
      console.error("[FeatDatabaseStore] Failed to persist feats:", err);
    }
  }

  list(filter: { category?: string; query?: string } = {}): CatalogFeat[] {
    const all: CatalogFeat[] = [
      ...Array.from(this.customFeats.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
      ...DND5E_STANDARD_FEATS,
    ];

    const q = filter.query?.trim().toLowerCase();

    return all.filter((feat) => {
      if (filter.category && filter.category !== "all") {
        if (filter.category === "custom") {
          if (feat.isSystem) return false;
        } else if (feat.category !== filter.category) {
          return false;
        }
      }
      if (q) {
        const hay = `${feat.name} ${feat.description ?? ""} ${feat.tags.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  create(createdBy: string, input: CreateCatalogFeatInput): CatalogFeat {
    const id = `feat-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
    const tags = Array.from(
      new Set([
        ...(input.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean),
        input.category,
      ]),
    );

    const feat: CatalogFeat = {
      id,
      name: input.name.trim(),
      category: input.category,
      prerequisite: input.prerequisite?.trim() || undefined,
      tags,
      description: input.description?.trim() || undefined,
      effect: input.effect,
      grantedSpellIds: input.grantedSpellIds?.length ? input.grantedSpellIds : undefined,
      grantedSaveProficiencies: input.grantedSaveProficiencies?.length
        ? input.grantedSaveProficiencies
        : undefined,
      grantedResource: input.grantedResource,
      isSystem: false,
      createdBy,
      createdAt: new Date().toISOString(),
    };

    this.customFeats.set(id, feat);
    this.flush();
    return feat;
  }

  update(
    id: string,
    username: string,
    patch: Partial<CreateCatalogFeatInput>,
  ): { feat: CatalogFeat } | { error: "not_found" | "forbidden" } {
    const existing = this.customFeats.get(id);
    if (!existing) {
      if (DND5E_STANDARD_FEATS.some((f) => f.id === id)) return { error: "forbidden" };
      return { error: "not_found" };
    }
    if (existing.createdBy && existing.createdBy !== username) {
      return { error: "forbidden" };
    }
    const updated: CatalogFeat = {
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
    this.customFeats.set(id, updated);
    this.flush();
    return { feat: updated };
  }

  delete(id: string, username: string): "deleted" | "not_found" | "forbidden" {
    const existing = this.customFeats.get(id);
    if (!existing) {
      if (DND5E_STANDARD_FEATS.some((f) => f.id === id)) {
        return "forbidden";
      }
      return "not_found";
    }
    if (existing.createdBy && existing.createdBy !== username) {
      return "forbidden";
    }
    this.customFeats.delete(id);
    this.flush();
    return "deleted";
  }
}
