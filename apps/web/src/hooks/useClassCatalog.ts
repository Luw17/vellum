import type {
  ArmorType,
  ClassCollectionDefinition,
  ClassDefinition,
  ClassDieDefinition,
  ClassFeatureDefinition,
  ClassResourceDefinition,
  ClassSpellcastingSpec,
  SubclassDefinition,
} from "@vellum/core";
import { useCallback, useEffect, useState } from "react";

export interface CreateCustomClassPayload {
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
  features: ClassFeatureDefinition[];
}

export function useClassCatalog(token: string | null) {
  const [classes, setClasses] = useState<ClassDefinition[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/classes", {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (res.ok) {
        const data = (await res.json()) as { classes: ClassDefinition[] };
        setClasses(data.classes);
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

  const createClass = useCallback(
    async (payload: CreateCustomClassPayload): Promise<ClassDefinition> => {
      if (!token) throw new Error("Faça login para criar classes na database geral.");
      const res = await fetch("/api/classes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { classDef?: ClassDefinition; error?: string };
      if (!res.ok || !data.classDef) {
        throw new Error(data.error ?? "Erro ao criar classe.");
      }
      const created = data.classDef;
      setClasses((prev) => [created, ...prev]);
      return created;
    },
    [token],
  );

  const deleteClass = useCallback(
    async (classId: string) => {
      if (!token) return;
      const res = await fetch(`/api/classes/${encodeURIComponent(classId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setClasses((prev) => prev.filter((c) => c.id !== classId));
      }
    },
    [token],
  );

  return {
    classes,
    loading,
    refresh,
    createClass,
    deleteClass,
  };
}
