import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  type AccessorySlot,
  type ArmorSpec,
  type CatalogItem,
  type ClassCollectionDefinition,
  DND5E_STANDARD_ITEMS,
  type Effect,
  type EquipmentCategory,
  type ItemRarity,
  type WeaponSpec,
} from "@vellum/core";

export interface CreateCatalogItemInput {
  name: string;
  category: EquipmentCategory;
  rarity?: ItemRarity;
  accessorySlot?: AccessorySlot;
  requiresAttunement?: boolean;
  tags?: string[];
  description?: string;
  imageUrl?: string;
  weightKg?: number;
  costGp?: number;
  armor?: ArmorSpec;
  weapon?: WeaponSpec;
  effect?: Effect;
  grantedSpellIds?: string[];
  grantedCollections?: ClassCollectionDefinition[];
  grantedCollectionsActivation?: "equipped" | "carried";
}

export interface ListItemsFilter {
  category?: string;
  armorType?: string;
  query?: string;
  tag?: string;
}

export class ItemDatabaseStore {
  private customItems = new Map<string, CatalogItem>();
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
      const parsed = JSON.parse(raw) as Record<string, CatalogItem>;
      for (const item of Object.values(parsed)) {
        if (!item.isSystem) {
          this.customItems.set(item.id, item);
        }
      }
    } catch {
      // First run: no custom items persisted yet
    }
  }

  private flush(): void {
    if (!this.persistPath) return;
    try {
      mkdirSync(dirname(this.persistPath), { recursive: true });
      const data = Object.fromEntries(this.customItems.entries());
      const tmp = `${this.persistPath}.tmp`;
      writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
      renameSync(tmp, this.persistPath);
    } catch (err) {
      console.error("[ItemDatabaseStore] Failed to persist items:", err);
    }
  }

  list(filter: ListItemsFilter = {}): CatalogItem[] {
    const all: CatalogItem[] = [
      ...Array.from(this.customItems.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
      ...DND5E_STANDARD_ITEMS,
    ];

    const q = filter.query?.trim().toLowerCase();
    const tag = filter.tag?.trim().toLowerCase();

    return all.filter((item) => {
      if (filter.category && filter.category !== "all") {
        if (filter.category === "custom") {
          if (item.isSystem) return false;
        } else if (item.category !== filter.category) {
          return false;
        }
      }
      if (filter.armorType && filter.armorType !== "all") {
        if (filter.armorType === "custom") {
          if (item.isSystem) return false;
        } else if (item.armor?.armorType !== filter.armorType) {
          return false;
        }
      }
      if (tag && !item.tags.some((t) => t.toLowerCase() === tag)) {
        return false;
      }
      if (q) {
        const hay = `${item.name} ${item.description ?? ""} ${item.tags.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  get(id: string): CatalogItem | undefined {
    const custom = this.customItems.get(id);
    if (custom) return custom;
    return DND5E_STANDARD_ITEMS.find((item) => item.id === id);
  }

  create(createdBy: string, input: CreateCatalogItemInput): CatalogItem {
    const id = `item-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
    const baseTags = new Set<string>(
      (input.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean),
    );
    if (input.armor) {
      baseTags.add("armor");
      baseTags.add(`armor:${input.armor.armorType}`);
      if (input.armor.stealthDisadvantage) {
        baseTags.add("stealth_disadvantage");
      }
    }
    if (input.accessorySlot) {
      baseTags.add("accessory");
      baseTags.add(input.accessorySlot);
    }
    if (input.weapon) {
      baseTags.add("weapon");
      baseTags.add(
        input.weapon.weaponCategory === "simple_ranged" ||
          input.weapon.weaponCategory === "martial_ranged"
          ? "ranged"
          : "melee",
      );
      baseTags.add(input.weapon.weaponCategory);
      for (const prop of input.weapon.properties) {
        baseTags.add(prop);
      }
    }

    const item: CatalogItem = {
      id,
      name: input.name.trim(),
      category: input.weapon
        ? "weapon"
        : input.armor?.armorType === "shield"
          ? "shield"
          : input.armor
            ? "armor"
            : input.category,
      rarity: input.rarity,
      accessorySlot: input.accessorySlot,
      requiresAttunement: input.requiresAttunement,
      tags: Array.from(baseTags),
      description: input.description?.trim() || undefined,
      imageUrl: input.imageUrl?.trim() || undefined,
      weightKg: input.weightKg,
      costGp: input.costGp,
      armor: input.armor,
      weapon: input.weapon,
      effect: input.effect,
      grantedSpellIds: input.grantedSpellIds?.length ? input.grantedSpellIds : undefined,
      grantedCollections: input.grantedCollections?.length ? input.grantedCollections : undefined,
      grantedCollectionsActivation: input.grantedCollectionsActivation,
      isSystem: false,
      createdBy,
      createdAt: new Date().toISOString(),
    };

    this.customItems.set(id, item);
    this.flush();
    return item;
  }

  update(
    id: string,
    username: string,
    patch: Partial<CreateCatalogItemInput>,
  ): { item: CatalogItem } | { error: "not_found" | "forbidden" } {
    const existing = this.customItems.get(id);
    if (!existing) {
      if (DND5E_STANDARD_ITEMS.some((i) => i.id === id)) return { error: "forbidden" };
      return { error: "not_found" };
    }
    if (existing.createdBy && existing.createdBy !== username) {
      return { error: "forbidden" };
    }
    const updated: CatalogItem = {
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
    this.customItems.set(id, updated);
    this.flush();
    return { item: updated };
  }

  delete(id: string, username: string): "deleted" | "not_found" | "forbidden" {
    const existing = this.customItems.get(id);
    if (!existing) {
      if (DND5E_STANDARD_ITEMS.some((i) => i.id === id)) {
        return "forbidden";
      }
      return "not_found";
    }
    if (existing.createdBy && existing.createdBy !== username) {
      return "forbidden";
    }
    this.customItems.delete(id);
    this.flush();
    return "deleted";
  }
}
