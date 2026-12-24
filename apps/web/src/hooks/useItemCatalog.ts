import type { ArmorSpec, CatalogItem, EquipmentCategory } from "@vellum/core";
import { useCallback, useEffect, useState } from "react";

export interface CreateCustomArmorPayload {
  name: string;
  category: EquipmentCategory;
  tags: string[];
  description?: string;
  imageUrl?: string;
  weightKg?: number;
  costGp?: number;
  armor: ArmorSpec;
}

export function useItemCatalog(token: string | null) {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/items");
      if (res.ok) {
        const data = (await res.json()) as { items: CatalogItem[] };
        setItems(data.items);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const createItem = useCallback(
    async (payload: CreateCustomArmorPayload): Promise<CatalogItem> => {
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
