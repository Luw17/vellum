import type { CatalogFeat, Effect, FeatCategory, ResourceResetRule } from "@vellum/core";
import { useCallback, useEffect, useState } from "react";

export interface CreateCustomFeatPayload {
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

export function useFeatCatalog(token: string | null) {
  const [feats, setFeats] = useState<CatalogFeat[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/feats", {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (res.ok) {
        const data = (await res.json()) as { feats: CatalogFeat[] };
        setFeats(data.feats);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const createFeat = useCallback(
    async (payload: CreateCustomFeatPayload): Promise<CatalogFeat> => {
      if (!token) throw new Error("Faça login para criar talentos na database geral.");
      const res = await fetch("/api/feats", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { feat?: CatalogFeat; error?: string };
      if (!res.ok || !data.feat) {
        throw new Error(data.error ?? "Erro ao criar talento.");
      }
      const created = data.feat;
      setFeats((prev) => [created, ...prev]);
      return created;
    },
    [token],
  );

  const deleteFeat = useCallback(
    async (featId: string) => {
      if (!token) return;
      const res = await fetch(`/api/feats/${encodeURIComponent(featId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setFeats((prev) => prev.filter((f) => f.id !== featId));
      }
    },
    [token],
  );

  return {
    feats,
    loading,
    refresh,
    createFeat,
    deleteFeat,
  };
}
