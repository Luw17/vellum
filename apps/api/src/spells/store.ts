import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  type CatalogSpell,
  DND5E_STANDARD_SPELLS,
  type Effect,
  type SpellActionKind,
  type SpellComponent,
  type SpellSchool,
} from "@vellum/core";

export interface CreateCatalogSpellInput {
  name: string;
  level: number;
  school: SpellSchool;
  castingTime: string;
  range: string;
  duration: string;
  concentration: boolean;
  ritual: boolean;
  components: SpellComponent[];
  materialDescription?: string;
  actionKind: SpellActionKind;
  useProficiencyOnAttack?: boolean;
  addProficiencyToDamage?: boolean;
  damageFormula?: string;
  damageType?: string;
  healFormula?: string;
  saveAttribute?: string;
  saveSuccessEffect?: string;
  higherLevelFormula?: string;
  higherLevelDescription?: string;
  cantripScaling?: boolean;
  effect?: Effect;
  classes?: string[];
  tags?: string[];
  description?: string;
}

export interface ListSpellsFilter {
  level?: number;
  school?: string;
  tag?: string;
  query?: string;
}

export class SpellDatabaseStore {
  private customSpells = new Map<string, CatalogSpell>();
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
      const parsed = JSON.parse(raw) as Record<string, CatalogSpell>;
      for (const spell of Object.values(parsed)) {
        if (!spell.isSystem) {
          this.customSpells.set(spell.id, spell);
        }
      }
    } catch {
      // First run: no custom spells persisted yet
    }
  }

  private flush(): void {
    if (!this.persistPath) return;
    try {
      mkdirSync(dirname(this.persistPath), { recursive: true });
      const data = Object.fromEntries(this.customSpells.entries());
      const tmp = `${this.persistPath}.tmp`;
      writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
      renameSync(tmp, this.persistPath);
    } catch (err) {
      console.error("[SpellDatabaseStore] Failed to persist spells:", err);
    }
  }

  list(filter: ListSpellsFilter = {}): CatalogSpell[] {
    const all: CatalogSpell[] = [
      ...Array.from(this.customSpells.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
      ...DND5E_STANDARD_SPELLS,
    ];

    const q = filter.query?.trim().toLowerCase();
    const tagFilter = filter.tag?.trim().toLowerCase();

    return all.filter((spell) => {
      if (filter.level !== undefined && spell.level !== filter.level) return false;
      if (filter.school && filter.school !== "all" && spell.school !== filter.school) return false;
      if (tagFilter && !spell.tags.some((t) => t.toLowerCase() === tagFilter)) return false;
      if (q) {
        const hay =
          `${spell.name} ${spell.description ?? ""} ${spell.tags.join(" ")} ${spell.school}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  create(createdBy: string, input: CreateCatalogSpellInput): CatalogSpell {
    const id = `spell-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
    const userTags = (input.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean);
    const effectiveUserTags = userTags.length > 0 ? userTags : ["magia"];
    const tags = Array.from(
      new Set([
        ...effectiveUserTags,
        input.level === 0 ? "cantrip" : `circle:${input.level}`,
        input.school,
      ]),
    );

    const spell: CatalogSpell = {
      id,
      name: input.name.trim(),
      level: Math.max(0, Math.min(9, Math.floor(input.level))),
      school: input.school,
      castingTime: input.castingTime.trim() || "1 ação",
      range: input.range.trim() || "18 m",
      duration: input.duration.trim() || "Instantânea",
      concentration: input.concentration,
      ritual: input.ritual,
      components: input.components.length > 0 ? input.components : ["V", "S"],
      materialDescription: input.materialDescription?.trim() || undefined,
      actionKind: input.actionKind,
      useProficiencyOnAttack: input.useProficiencyOnAttack,
      addProficiencyToDamage: input.addProficiencyToDamage,
      damageFormula: input.damageFormula?.trim() || undefined,
      damageType: input.damageType?.trim() || undefined,
      healFormula: input.healFormula?.trim() || undefined,
      saveAttribute: input.saveAttribute?.trim() || undefined,
      saveSuccessEffect: input.saveSuccessEffect?.trim() || undefined,
      higherLevelFormula: input.higherLevelFormula?.trim() || undefined,
      higherLevelDescription: input.higherLevelDescription?.trim() || undefined,
      cantripScaling: input.level === 0 ? Boolean(input.cantripScaling) : undefined,
      effect: input.effect,
      classes: input.classes?.length ? input.classes : undefined,
      tags,
      description: input.description?.trim() || undefined,
      isSystem: false,
      createdBy,
      createdAt: new Date().toISOString(),
    };

    this.customSpells.set(id, spell);
    this.flush();
    return spell;
  }

  update(
    id: string,
    username: string,
    patch: Partial<CreateCatalogSpellInput>,
  ): { spell: CatalogSpell } | { error: "not_found" | "forbidden" } {
    const existing = this.customSpells.get(id);
    if (!existing) {
      if (DND5E_STANDARD_SPELLS.some((s) => s.id === id)) return { error: "forbidden" };
      return { error: "not_found" };
    }
    if (existing.createdBy && existing.createdBy !== username) {
      return { error: "forbidden" };
    }
    const updated: CatalogSpell = {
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
    this.customSpells.set(id, updated);
    this.flush();
    return { spell: updated };
  }

  delete(id: string, username: string): "deleted" | "not_found" | "forbidden" {
    const existing = this.customSpells.get(id);
    if (!existing) {
      if (DND5E_STANDARD_SPELLS.some((s) => s.id === id)) {
        return "forbidden";
      }
      return "not_found";
    }
    if (existing.createdBy && existing.createdBy !== username) {
      return "forbidden";
    }
    this.customSpells.delete(id);
    this.flush();
    return "deleted";
  }
}
