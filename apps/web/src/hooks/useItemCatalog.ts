import type {
  AccessorySlot,
  ArmorSpec,
  CatalogItem,
  ClassCollectionDefinition,
  Effect,
  EquipmentCategory,
  ItemRarity,
  WeaponSpec,
} from "@vellum/core";
import { useCallback, useEffect, useState } from "react";

export interface CreateCustomItemPayload {
  name: string;
  category: EquipmentCategory;
  rarity?: ItemRarity;
  accessorySlot?: AccessorySlot;
  requiresAttunement?: boolean;
  tags: string[];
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

export function useItemCatalog(token: string | null) {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/items", {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (res.ok) {
        const data = (await res.json()) as { items: CatalogItem[] };
        setItems(data.items);
      }
    } catch {
      // Ignore transient network errors (e.g. dev server restarting)
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const createItem = useCallback(
    async (payload: CreateCustomItemPayload): Promise<CatalogItem> => {
      if (!token) throw new Error("Faça login para salvar na database geral.");
      const res = await fetch("/api/items", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { item?: CatalogItem; error?: string };
      if (!res.ok || !data.item) {
        throw new Error(data.error ?? "Erro ao salvar item na database.");
      }
      const created = data.item;
      setItems((prev) => [created, ...prev]);
      return created;
    },
    [token],
  );

  const deleteItem = useCallback(
    async (itemId: string) => {
      if (!token) return;
      const res = await fetch(`/api/items/${encodeURIComponent(itemId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setItems((prev) => prev.filter((item) => item.id !== itemId));
      }
    },
    [token],
  );

  return {
    items,
    loading,
    refresh,
    createItem,
    deleteItem,
  };
}
