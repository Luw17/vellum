import type { CatalogMonster, MonsterAttack, RaceSize } from "@vellum/core";
import { useCallback, useEffect, useState } from "react";

export interface CreateCustomMonsterPayload {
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

export function useMonsterCatalog(token: string | null) {
  const [monsters, setMonsters] = useState<CatalogMonster[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/monsters");
      if (!res.ok) return;
      const data = (await res.json()) as { monsters: CatalogMonster[] };
      setMonsters(data.monsters);
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const createMonster = useCallback(
    async (payload: CreateCustomMonsterPayload): Promise<CatalogMonster> => {
      if (!token) throw new Error("Faça login para criar monstros.");
      const res = await fetch("/api/monsters", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { monster?: CatalogMonster; error?: string };
      if (!res.ok || !data.monster) {
        throw new Error(data.error ?? "Erro ao criar monstro.");
      }
      setMonsters((prev) => [data.monster as CatalogMonster, ...prev]);
      return data.monster;
    },
    [token],
  );

  const deleteMonster = useCallback(
    async (monsterId: string): Promise<void> => {
      if (!token) throw new Error("Faça login para remover monstros.");
      const res = await fetch(`/api/monsters/${encodeURIComponent(monsterId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Erro ao remover monstro.");
      }
      setMonsters((prev) => prev.filter((m) => m.id !== monsterId));
    },
    [token],
  );

  return { monsters, loading, refresh, createMonster, deleteMonster };
}
