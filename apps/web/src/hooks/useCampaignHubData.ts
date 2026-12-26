import type {
  BaseCharacter,
  CampaignCharacterSummary,
  CampaignNote,
  CampaignNoteCategory,
  CampaignNoteVisibility,
} from "@vellum/core";
import { useCallback, useEffect, useState } from "react";

export interface InspectedCharacterPayload {
  character: BaseCharacter;
  isOwner: boolean;
  isReadOnly: boolean;
  owner: {
    userId: string;
    username: string;
    displayName: string;
    role: "gm" | "player";
  };
}

export function useCampaignHubData(token: string | null, campaignId: string | null) {
  const [tableCharacters, setTableCharacters] = useState<CampaignCharacterSummary[]>([]);
  const [notes, setNotes] = useState<CampaignNote[]>([]);
  const [loadingCharacters, setLoadingCharacters] = useState(false);
  const [loadingNotes, setLoadingNotes] = useState(false);

  const authHeaders = useCallback(
    (authToken: string) => ({
      "Content-Type": "application/json",
      Authorization: `Bearer ${authToken}`,
    }),
    [],
  );

  const refreshCharacters = useCallback(async () => {
    if (!token || !campaignId) {
      setTableCharacters([]);
      return;
    }
    setLoadingCharacters(true);
    try {
      const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignId)}/characters`, {
        headers: authHeaders(token),
      });
      if (res.ok) {
        const data = (await res.json()) as { characters: CampaignCharacterSummary[] };
        setTableCharacters(data.characters);
      }
    } finally {
      setLoadingCharacters(false);
    }
  }, [token, campaignId, authHeaders]);

  const refreshNotes = useCallback(async () => {
    if (!token || !campaignId) {
      setNotes([]);
      return;
    }
    setLoadingNotes(true);
    try {
      const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignId)}/notes`, {
        headers: authHeaders(token),
      });
      if (res.ok) {
        const data = (await res.json()) as { notes: CampaignNote[] };
        setNotes(data.notes);
      }
    } finally {
      setLoadingNotes(false);
    }
  }, [token, campaignId, authHeaders]);

  useEffect(() => {
    void refreshCharacters();
    void refreshNotes();
  }, [refreshCharacters, refreshNotes]);

  const fetchCampaignCharacter = useCallback(
    async (charId: string): Promise<InspectedCharacterPayload> => {
      if (!token || !campaignId) throw new Error("Campanha não selecionada.");
      const res = await fetch(
        `/api/campaigns/${encodeURIComponent(campaignId)}/characters/${encodeURIComponent(charId)}`,
        { headers: authHeaders(token) },
      );
      const data = (await res.json()) as Partial<InspectedCharacterPayload> & { error?: string };
      if (!res.ok || !data.character || !data.owner) {
        throw new Error(data.error ?? "Não foi possível carregar esta ficha.");
      }
      return data as InspectedCharacterPayload;
    },
    [token, campaignId, authHeaders],
  );

  const createNote = useCallback(
    async (input: {
      title: string;
      category: CampaignNoteCategory;
      content: string;
      visibility: CampaignNoteVisibility;
    }): Promise<CampaignNote> => {
      if (!token || !campaignId) throw new Error("Campanha não selecionada.");
      const res = await fetch(`/api/campaigns/${encodeURIComponent(campaignId)}/notes`, {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as { note?: CampaignNote; error?: string };
      if (!res.ok || !data.note) {
        throw new Error(data.error ?? "Erro ao criar anotação.");
      }
      const created = data.note;
      setNotes((prev) => [created, ...prev]);
      return created;
    },
    [token, campaignId, authHeaders],
  );

  const updateNote = useCallback(
    async (
      noteId: string,
      patch: {
        title?: string;
        category?: CampaignNoteCategory;
        content?: string;
        visibility?: CampaignNoteVisibility;
      },
    ): Promise<CampaignNote> => {
      if (!token || !campaignId) throw new Error("Campanha não selecionada.");
      const res = await fetch(
        `/api/campaigns/${encodeURIComponent(campaignId)}/notes/${encodeURIComponent(noteId)}`,
        {
          method: "PATCH",
          headers: authHeaders(token),
          body: JSON.stringify(patch),
        },
      );
      const data = (await res.json()) as { note?: CampaignNote; error?: string };
      if (!res.ok || !data.note) {
        throw new Error(data.error ?? "Erro ao atualizar anotação.");
      }
      const updated = data.note;
      setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
      return updated;
    },
    [token, campaignId, authHeaders],
  );

  const deleteNote = useCallback(
    async (noteId: string): Promise<void> => {
      if (!token || !campaignId) return;
      const res = await fetch(
        `/api/campaigns/${encodeURIComponent(campaignId)}/notes/${encodeURIComponent(noteId)}`,
        {
          method: "DELETE",
          headers: authHeaders(token),
        },
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Erro ao remover anotação.");
      }
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
    },
    [token, campaignId, authHeaders],
  );

  return {
    tableCharacters,
    notes,
    loadingCharacters,
    loadingNotes,
    refreshCharacters,
    refreshNotes,
    fetchCampaignCharacter,
    createNote,
    updateNote,
    deleteNote,
  };
}
