import type {
  ArmorType,
  CatalogRace,
  RaceChoiceSpec,
  RaceGrantedResource,
  RaceSize,
  RaceTraitDefinition,
} from "@vellum/core";
import { useCallback, useEffect, useState } from "react";

export interface CreateCustomRacePayload {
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

export function useRaceCatalog(token: string | null) {
  const [races, setRaces] = useState<CatalogRace[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/races", {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (res.ok) {
        const data = (await res.json()) as { races: CatalogRace[] };
        setRaces(data.races);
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

  const createRace = useCallback(
    async (payload: CreateCustomRacePayload): Promise<CatalogRace> => {
      if (!token) throw new Error("Faça login para criar raças na database geral.");
      const res = await fetch("/api/races", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { race?: CatalogRace; error?: string };
      if (!res.ok || !data.race) {
        throw new Error(data.error ?? "Erro ao criar raça.");
      }
      const created = data.race;
      setRaces((prev) => [created, ...prev]);
      return created;
    },
    [token],
  );

  const deleteRace = useCallback(
    async (raceId: string) => {
      if (!token) return;
      const res = await fetch(`/api/races/${encodeURIComponent(raceId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setRaces((prev) => prev.filter((r) => r.id !== raceId));
      }
    },
    [token],
  );

  return {
    races,
    loading,
    refresh,
    createRace,
    deleteRace,
  };
}
