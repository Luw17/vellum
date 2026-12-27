import type {
  Campaign,
  CampaignPermissions,
  CampaignSettings,
  ClassDefinition,
  SkillDefinition,
} from "@vellum/core";
import { useCallback, useEffect, useState } from "react";

const ACTIVE_CAMPAIGN_KEY = "vellum:v1:activeCampaignId";

export interface PatchCampaignPayload {
  name?: string;
  description?: string;
  settings?: Partial<CampaignSettings>;
  addSkill?: SkillDefinition;
  removeSkillId?: string;
  addDamageType?: string;
  upsertClass?: ClassDefinition;
  updateMember?: {
    userId: string;
    role?: "gm" | "player";
    permissions?: Partial<CampaignPermissions>;
  };
  removeMemberUserId?: string;
  transferOwnerToUserId?: string;
  keepManageRules?: boolean;
}

export function useCampaigns(token: string | null) {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [activeCampaignId, setActiveCampaignId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(ACTIVE_CAMPAIGN_KEY);
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(false);

  const authHeaders = useCallback(
    (authToken: string) => ({
      "Content-Type": "application/json",
      Authorization: `Bearer ${authToken}`,
    }),
    [],
  );

  const refresh = useCallback(async () => {
    if (!token) {
      setCampaigns([]);
      setActiveCampaignId(null);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/campaigns", { headers: authHeaders(token) });
      if (res.ok) {
        const data = (await res.json()) as { campaigns: Campaign[] };
        setCampaigns(data.campaigns);
        setActiveCampaignId((prev) =>
          prev && data.campaigns.some((c) => c.id === prev) ? prev : null,
        );
      }
    } finally {
      setLoading(false);
    }
  }, [token, authHeaders]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    try {
      if (activeCampaignId) {
        localStorage.setItem(ACTIVE_CAMPAIGN_KEY, activeCampaignId);
      } else {
        localStorage.removeItem(ACTIVE_CAMPAIGN_KEY);
      }
    } catch {
      // ignore
    }
  }, [activeCampaignId]);

  const createCampaign = useCallback(
    async (input: {
      name: string;
      description?: string;
      settings?: Partial<CampaignSettings>;
    }): Promise<Campaign> => {
      if (!token) throw new Error("Faça login para criar uma campanha.");
      const res = await fetch("/api/campaigns", {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as { campaign?: Campaign; error?: string };
      if (!res.ok || !data.campaign) {
        throw new Error(data.error ?? "Erro ao criar campanha.");
      }
      const created = data.campaign;
      setCampaigns((prev) => [created, ...prev]);
      setActiveCampaignId(created.id);
      return created;
    },
    [token, authHeaders],
  );

  const joinCampaign = useCallback(
    async (code: string): Promise<Campaign> => {
      if (!token) throw new Error("Faça login para entrar em uma campanha.");
      const res = await fetch("/api/campaigns/join", {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify({ code: code.trim().toUpperCase() }),
      });
      const data = (await res.json()) as { campaign?: Campaign; error?: string };
      if (!res.ok || !data.campaign) {
        throw new Error(data.error ?? "Campanha não encontrada.");
      }
      const joined = data.campaign;
      setCampaigns((prev) => {
        const exists = prev.some((c) => c.id === joined.id);
        return exists ? prev.map((c) => (c.id === joined.id ? joined : c)) : [joined, ...prev];
      });
      setActiveCampaignId(joined.id);
      return joined;
    },
    [token, authHeaders],
  );

  const patchCampaign = useCallback(
    async (campaignId: string, patch: PatchCampaignPayload): Promise<Campaign> => {
      if (!token) throw new Error("Não autenticado.");
      const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignId)}`, {
        method: "PATCH",
        headers: authHeaders(token),
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { campaign?: Campaign; error?: string };
      if (!res.ok || !data.campaign) {
        throw new Error(data.error ?? "Erro ao atualizar regras da campanha.");
      }
      const updated = data.campaign;
      setCampaigns((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      return updated;
    },
    [token, authHeaders],
  );

  const activeCampaign = campaigns.find((c) => c.id === activeCampaignId) ?? null;

  return {
    campaigns,
    activeCampaign,
    activeCampaignId,
    loading,
    selectCampaign: setActiveCampaignId,
    exitCampaign: () => setActiveCampaignId(null),
    refresh,
    createCampaign,
    joinCampaign,
    patchCampaign,
  };
}
