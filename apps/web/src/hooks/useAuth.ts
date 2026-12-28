import type { BaseCharacter } from "@vellum/core";
import { useCallback, useEffect, useRef, useState } from "react";

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  createdAt: string;
}

export interface AccountApiKey {
  id: string;
  label: string;
  prefix: string;
  createdAt: string;
}

const TOKEN_KEY = "vellum:v1:authToken";
const ACTIVE_CHAR_KEY = "vellum:v1:activeCharacterId";

function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function useAuth() {
  const [token, setToken] = useState<string | null>(readToken);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [characters, setCharacters] = useState<BaseCharacter[]>([]);
  const [apiKeys, setApiKeys] = useState<AccountApiKey[]>([]);
  const [activeCharacterId, setActiveCharacterId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(ACTIVE_CHAR_KEY);
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState<boolean>(() => Boolean(readToken()));
  const [saving, setSaving] = useState(false);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const authHeaders = useCallback(
    (authToken: string) => ({
      "Content-Type": "application/json",
      Authorization: `Bearer ${authToken}`,
    }),
    [],
  );

  const fetchAccountData = useCallback(
    async (authToken: string) => {
      setLoading(true);
      try {
        const meRes = await fetch("/api/auth/me", { headers: authHeaders(authToken) });
        if (!meRes.ok) {
          setToken(null);
          setUser(null);
          setCharacters([]);
          try {
            localStorage.removeItem(TOKEN_KEY);
          } catch {
            // ignore
          }
          return;
        }
        const meData = (await meRes.json()) as { user: AuthUser };
        setUser(meData.user);

        const charsRes = await fetch("/api/characters", { headers: authHeaders(authToken) });
        if (charsRes.ok) {
          const charsData = (await charsRes.json()) as { characters: BaseCharacter[] };
          setCharacters(charsData.characters);
          setActiveCharacterId((prev) => {
            if (prev && charsData.characters.some((c) => c.id === prev)) return prev;
            return charsData.characters[0]?.id ?? null;
          });
        }
        const keysRes = await fetch("/api/auth/api-keys", { headers: authHeaders(authToken) });
        if (keysRes.ok) {
          const keysData = (await keysRes.json()) as { apiKeys: AccountApiKey[] };
          setApiKeys(keysData.apiKeys);
        }
      } finally {
        setLoading(false);
      }
    },
    [authHeaders],
  );

  useEffect(() => {
    if (!token) {
      setUser(null);
      setCharacters([]);
      setLoading(false);
      return;
    }
    void fetchAccountData(token);
  }, [token, fetchAccountData]);

  useEffect(() => {
    try {
      if (activeCharacterId) {
        localStorage.setItem(ACTIVE_CHAR_KEY, activeCharacterId);
      } else {
        localStorage.removeItem(ACTIVE_CHAR_KEY);
      }
    } catch {
      // ignore
    }
  }, [activeCharacterId]);

  const register = useCallback(async (username: string, password: string, displayName?: string) => {
    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password, displayName: displayName || undefined }),
    });
    const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
    if (!res.ok || !data.token || !data.user) {
      throw new Error(data.error ?? "Não foi possível criar a conta.");
    }
    try {
      localStorage.setItem(TOKEN_KEY, data.token);
    } catch {
      // ignore
    }
    setToken(data.token);
    setUser(data.user);
    setCharacters([]);
    setActiveCharacterId(null);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
    if (!res.ok || !data.token || !data.user) {
      throw new Error(data.error ?? "Usuário ou senha inválidos.");
    }
    try {
      localStorage.setItem(TOKEN_KEY, data.token);
    } catch {
      // ignore
    }
    setToken(data.token);
    setUser(data.user);
  }, []);

  const logout = useCallback(async () => {
    if (token) {
      try {
        await fetch("/api/auth/logout", {
          method: "POST",
          headers: authHeaders(token),
        });
      } catch {
        // ignore network errors on logout
      }
    }
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(ACTIVE_CHAR_KEY);
    } catch {
      // ignore
    }
    setToken(null);
    setUser(null);
    setCharacters([]);
    setActiveCharacterId(null);
  }, [token, authHeaders]);

  const createCharacter = useCallback(
    async (options: {
      campaignId?: string;
      name: string;
      template: "blank" | "demo";
      classId?: string;
    }) => {
      if (!token) throw new Error("Faça login para criar uma ficha.");
      const res = await fetch("/api/characters", {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify(options),
      });
      const data = (await res.json()) as { character?: BaseCharacter; error?: string };
      if (!res.ok || !data.character) {
        throw new Error(data.error ?? "Erro ao criar ficha.");
      }
      const created = data.character;
      setCharacters((prev) => [created, ...prev]);
      setActiveCharacterId(created.id);
      return created;
    },
    [token, authHeaders],
  );

  const isSavingRef = useRef(false);

  const saveCharacterDebounced = useCallback(
    (character: BaseCharacter) => {
      if (!token) return;
      setCharacters((prev) => prev.map((c) => (c.id === character.id ? character : c)));
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      isSavingRef.current = true;
      setSaving(true);
      saveTimerRef.current = setTimeout(async () => {
        saveTimerRef.current = null;
        try {
          await fetch(`/api/characters/${encodeURIComponent(character.id)}`, {
            method: "PUT",
            headers: authHeaders(token),
            body: JSON.stringify({ character }),
          });
        } finally {
          isSavingRef.current = false;
          setSaving(false);
        }
      }, 350);
    },
    [token, authHeaders],
  );

  const refreshCharacters = useCallback(async () => {
    if (!token || isSavingRef.current) return;
    try {
      const res = await fetch("/api/characters", { headers: authHeaders(token) });
      if (!res.ok || isSavingRef.current) return;
      const data = (await res.json()) as { characters: BaseCharacter[] };
      if (isSavingRef.current) return;
      setCharacters(data.characters);
      setActiveCharacterId((prev) => {
        if (prev && data.characters.some((c) => c.id === prev)) return prev;
        return data.characters[0]?.id ?? null;
      });
    } catch {
      // ignore transient network errors on background sync
    }
  }, [token, authHeaders]);

  const deleteCharacter = useCallback(
    async (characterId: string) => {
      if (!token) return;
      const res = await fetch(`/api/characters/${encodeURIComponent(characterId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      setCharacters((prev) => {
        const remaining = prev.filter((c) => c.id !== characterId);
        setActiveCharacterId((curr) => (curr === characterId ? (remaining[0]?.id ?? null) : curr));
        return remaining;
      });
    },
    [token],
  );

  const transferCharacter = useCallback(
    async (
      characterId: string,
      target: { targetUserId?: string; targetUsername?: string; campaignId?: string },
    ): Promise<{ character: BaseCharacter; newOwner: AuthUser }> => {
      if (!token) throw new Error("Faça login para transferir uma ficha.");
      const res = await fetch(`/api/characters/${encodeURIComponent(characterId)}/transfer`, {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify(target),
      });
      const data = (await res.json()) as {
        character?: BaseCharacter;
        newOwner?: AuthUser;
        error?: string;
      };
      if (!res.ok || !data.character || !data.newOwner) {
        throw new Error(data.error ?? "Não foi possível transferir a ficha.");
      }
      setCharacters((prev) => {
        const remaining = prev.filter((c) => c.id !== characterId);
        setActiveCharacterId((curr) => (curr === characterId ? (remaining[0]?.id ?? null) : curr));
        return remaining;
      });
      return { character: data.character, newOwner: data.newOwner };
    },
    [token, authHeaders],
  );

  const createApiKey = useCallback(
    async (label?: string): Promise<{ apiKey: AccountApiKey; key: string }> => {
      if (!token) throw new Error("Faça login para gerar uma chave MCP.");
      const res = await fetch("/api/auth/api-keys", {
        method: "POST",
        headers: authHeaders(token),
        body: JSON.stringify({ label: label?.trim() || "Chave MCP" }),
      });
      if (!res.ok) throw new Error("Não foi possível gerar a chave MCP.");
      const data = (await res.json()) as { apiKey: AccountApiKey; key: string };
      setApiKeys((prev) => [data.apiKey, ...prev]);
      return data;
    },
    [token, authHeaders],
  );

  const revokeApiKey = useCallback(
    async (keyId: string) => {
      if (!token) return;
      const res = await fetch(`/api/auth/api-keys/${encodeURIComponent(keyId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setApiKeys((prev) => prev.filter((k) => k.id !== keyId));
      }
    },
    [token],
  );

  const activeCharacter = characters.find((c) => c.id === activeCharacterId) ?? null;

  return {
    user,
    token,
    loading,
    saving,
    characters,
    apiKeys,
    activeCharacter,
    activeCharacterId,
    selectCharacter: setActiveCharacterId,
    register,
    login,
    logout,
    createCharacter,
    saveCharacterDebounced,
    refreshCharacters,
    deleteCharacter,
    transferCharacter,
    createApiKey,
    revokeApiKey,
  };
}
