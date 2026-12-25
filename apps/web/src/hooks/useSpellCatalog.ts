import type {
  CatalogSpell,
  Effect,
  SpellActionKind,
  SpellComponent,
  SpellSchool,
} from "@vellum/core";
import { useCallback, useEffect, useState } from "react";

export interface CreateCustomSpellPayload {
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

export function useSpellCatalog(token: string | null) {
  const [spells, setSpells] = useState<CatalogSpell[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/spells", {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (res.ok) {
        const data = (await res.json()) as { spells: CatalogSpell[] };
        setSpells(data.spells);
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

  const createSpell = useCallback(
    async (payload: CreateCustomSpellPayload): Promise<CatalogSpell> => {
      if (!token) throw new Error("Faça login para criar magias na database geral.");
      const res = await fetch("/api/spells", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { spell?: CatalogSpell; error?: string };
      if (!res.ok || !data.spell) {
        throw new Error(data.error ?? "Erro ao criar magia.");
      }
      const created = data.spell;
      setSpells((prev) => [created, ...prev]);
      return created;
    },
    [token],
  );

  const deleteSpell = useCallback(
    async (spellId: string) => {
      if (!token) return;
      const res = await fetch(`/api/spells/${encodeURIComponent(spellId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setSpells((prev) => prev.filter((s) => s.id !== spellId));
      }
    },
    [token],
  );

  return {
    spells,
    loading,
    refresh,
    createSpell,
    deleteSpell,
  };
}
