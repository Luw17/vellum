import {
  type BaseCharacter,
  type ClassDefinition,
  type CombatState,
  type DamagePart,
  type Effect,
  type SituationalModifier,
  createInitialCombatState,
} from "@vellum/core";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ParticipantRole, RollFeedEntry, RoomParticipant } from "../types.js";

export interface RoomSession {
  code: string;
  roomName: string;
  userName: string;
  role: ParticipantRole;
  clientId: string;
}

export interface RoomRollRequest {
  characterId?: string;
  kind:
    | "action_attack"
    | "action_damage"
    | "spell_attack"
    | "spell_damage"
    | "tool"
    | "skill"
    | "save"
    | "attribute"
    | "initiative"
    | "formula";
  targetId?: string;
  expression?: string;
  castLevel?: number;
  useProficiency?: boolean;
  addProficiencyToDamage?: boolean;
  attributeOverride?: string;
  title?: string;
  subtitle?: string;
  isCritical?: boolean;
  criticalDiceMultiplier?: number;
  maximizeDice?: boolean;
  hidden?: boolean;
  damageTypeOverride?: string;
  extraDamageParts?: DamagePart[];
  situational?: SituationalModifier;
}

interface UseRoomSocketOptions {
  character: BaseCharacter;
  onRemoteCharacterUpdate: (character: BaseCharacter) => void;
  onRemoteHpDelta: (characterId: string, current: number, temp: number) => void;
  onFeedEvent: (event: RollFeedEntry) => void;
  onFeedSnapshot: (events: RollFeedEntry[]) => void;
  onInvalidate?: (scope: string) => void;
}

function getOrCreateClientId(): string {
  const key = "vellum:v1:clientId";
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const created = `cli-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    localStorage.setItem(key, created);
    return created;
  } catch {
    return `cli-${Math.random().toString(36).slice(2, 8)}`;
  }
}

export function useRoomSocket({
  character,
  onRemoteCharacterUpdate,
  onRemoteHpDelta,
  onFeedEvent,
  onFeedSnapshot,
  onInvalidate,
}: UseRoomSocketOptions) {
  const [session, setSession] = useState<RoomSession | null>(null);
  const [status, setStatus] = useState<"disconnected" | "connecting" | "connected">("disconnected");
  const [error, setError] = useState<string | null>(null);
  const [participants, setParticipants] = useState<RoomParticipant[]>([]);
  const [roomCharacters, setRoomCharacters] = useState<Record<string, BaseCharacter>>({});
  const [npcIds, setNpcIds] = useState<string[]>([]);
  const [combat, setCombat] = useState<CombatState>(createInitialCombatState);
  const [roomClassCatalog, setRoomClassCatalog] = useState<Record<string, ClassDefinition> | null>(
    null,
  );

  const socketRef = useRef<WebSocket | null>(null);
  const characterRef = useRef(character);
  characterRef.current = character;

  const callbacksRef = useRef({
    onRemoteCharacterUpdate,
    onRemoteHpDelta,
    onFeedEvent,
    onFeedSnapshot,
    onInvalidate,
  });
  callbacksRef.current = {
    onRemoteCharacterUpdate,
    onRemoteHpDelta,
    onFeedEvent,
    onFeedSnapshot,
    onInvalidate,
  };

  const sendRaw = useCallback((payload: unknown) => {
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const sessionCode = session?.code;
  const sessionClientId = session?.clientId;
  const sessionRole = session?.role;
  const sessionUserName = session?.userName;

  useEffect(() => {
    if (!sessionCode || !sessionClientId || !sessionRole || !sessionUserName) {
      setStatus("disconnected");
      setParticipants([]);
      setRoomCharacters({});
      setNpcIds([]);
      setCombat(createInitialCombatState());
      return;
    }

    let cancelled = false;
    let activeWs: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let reconnectAttempt = 0;

    const clearTimers = () => {
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (pingTimer !== null) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
    };

    const connect = () => {
      if (cancelled) return;
      clearTimers();
      setStatus("connecting");
      setError(null);

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const params = new URLSearchParams({
        clientId: sessionClientId,
        name: sessionUserName,
        role: sessionRole,
      });
      const wsUrl = `${protocol}//${window.location.host}/ws/rooms/${sessionCode}?${params.toString()}`;
      const ws = new WebSocket(wsUrl);
      activeWs = ws;
      socketRef.current = ws;

      ws.addEventListener("open", () => {
        if (cancelled || activeWs !== ws) return;
        reconnectAttempt = 0;
        setStatus("connected");
        setError(null);
        ws.send(JSON.stringify({ type: "sync_character", character: characterRef.current }));

        // Keep-alive heartbeat every 25s so reverse proxies (Traefik/Cloudflare) never drop idle sockets
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, 25_000);
      });

      ws.addEventListener("message", (event) => {
        if (cancelled || activeWs !== ws) return;
        try {
          const msg = JSON.parse(String(event.data)) as
            | {
                type: "room_snapshot";
                room: {
                  code: string;
                  name: string;
                  characters: Record<string, BaseCharacter>;
                  npcIds?: string[];
                  classCatalog: Record<string, ClassDefinition>;
                  combat?: CombatState;
                  feed: RollFeedEntry[];
                };
                participants: RoomParticipant[];
              }
            | { type: "presence_update"; participants: RoomParticipant[] }
            | { type: "character_updated"; character: BaseCharacter }
            | { type: "character_removed"; characterId: string }
            | { type: "character_hp_delta"; characterId: string; current: number; temp: number }
            | { type: "combat_updated"; combat: CombatState }
            | { type: "feed_event"; event: RollFeedEntry }
            | { type: "invalidate"; scope: string }
            | { type: "pong" }
            | { type: "error"; message: string };

          switch (msg.type) {
            case "pong":
              break;
            case "invalidate":
              callbacksRef.current.onInvalidate?.(msg.scope);
              break;
            case "room_snapshot":
              setSession((prev) => (prev ? { ...prev, roomName: msg.room.name } : prev));
              setParticipants(msg.participants);
              setRoomCharacters(msg.room.characters);
              setNpcIds(msg.room.npcIds ?? []);
              setCombat(msg.room.combat ?? createInitialCombatState());
              setRoomClassCatalog(msg.room.classCatalog);
              callbacksRef.current.onFeedSnapshot(msg.room.feed);
              break;
            case "presence_update":
              setParticipants(msg.participants);
              break;
            case "character_updated":
              setRoomCharacters((prev) => ({ ...prev, [msg.character.id]: msg.character }));
              if (msg.character.id.startsWith("npc-")) {
                setNpcIds((prev) =>
                  prev.includes(msg.character.id) ? prev : [...prev, msg.character.id],
                );
              }
              if (msg.character.id === characterRef.current.id) {
                callbacksRef.current.onRemoteCharacterUpdate(msg.character);
              }
              break;
            case "character_removed":
              setRoomCharacters((prev) => {
                const next = { ...prev };
                delete next[msg.characterId];
                return next;
              });
              setNpcIds((prev) => prev.filter((id) => id !== msg.characterId));
              break;
            case "combat_updated":
              setCombat(msg.combat);
              break;
            case "character_hp_delta":
              setRoomCharacters((prev) => {
                const target = prev[msg.characterId];
                if (!target) return prev;
                return {
                  ...prev,
                  [msg.characterId]: {
                    ...target,
                    hp: { ...target.hp, current: msg.current, temp: msg.temp },
                  },
                };
              });
              if (msg.characterId === characterRef.current.id) {
                callbacksRef.current.onRemoteHpDelta(msg.characterId, msg.current, msg.temp);
              }
              break;
            case "feed_event":
              callbacksRef.current.onFeedEvent(msg.event);
              break;
            case "error":
              setError(msg.message);
              break;
          }
        } catch {
          // ignore malformed packets
        }
      });

      ws.addEventListener("close", () => {
        if (cancelled || activeWs !== ws) return;
        clearTimers();
        setStatus("connecting");
        const delayMs = Math.min(15_000, 1000 * 2 ** Math.min(reconnectAttempt, 4));
        reconnectAttempt += 1;
        reconnectTimer = setTimeout(() => {
          connect();
        }, delayMs);
      });

      ws.addEventListener("error", () => {
        if (cancelled || activeWs !== ws) return;
        // Close event will trigger automatic reconnect with backoff
        try {
          ws.close();
        } catch {
          // ignore
        }
      });
    };

    const handleWakeup = () => {
      if (cancelled) return;
      if (
        document.visibilityState === "visible" &&
        (!activeWs ||
          activeWs.readyState === WebSocket.CLOSED ||
          activeWs.readyState === WebSocket.CLOSING)
      ) {
        reconnectAttempt = 0;
        connect();
      }
    };

    window.addEventListener("online", handleWakeup);
    document.addEventListener("visibilitychange", handleWakeup);

    connect();

    return () => {
      cancelled = true;
      clearTimers();
      window.removeEventListener("online", handleWakeup);
      document.removeEventListener("visibilitychange", handleWakeup);
      if (activeWs) {
        activeWs.close();
        if (socketRef.current === activeWs) {
          socketRef.current = null;
        }
      }
    };
  }, [sessionCode, sessionClientId, sessionRole, sessionUserName]);

  const createRoom = useCallback(async (roomName: string, userName: string) => {
    setError(null);
    const res = await fetch("/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: roomName.trim() || "Mesa Vellum" }),
    });
    if (!res.ok) {
      throw new Error("Não foi possível criar a sala.");
    }
    const created = (await res.json()) as { code: string; name: string };
    setSession({
      code: created.code,
      roomName: created.name,
      userName: userName.trim() || "Mestre",
      role: "gm",
      clientId: getOrCreateClientId(),
    });
  }, []);

  const joinRoom = useCallback(async (code: string, userName: string, role: ParticipantRole) => {
    setError(null);
    const normalized = code.trim().toUpperCase();
    const res = await fetch(`/api/rooms/${encodeURIComponent(normalized)}`);
    if (!res.ok) {
      throw new Error(`Sala "${normalized}" não encontrada.`);
    }
    const data = (await res.json()) as { code: string; name: string };
    setSession({
      code: data.code,
      roomName: data.name,
      userName: userName.trim() || (role === "gm" ? "Mestre" : "Jogador"),
      role,
      clientId: getOrCreateClientId(),
    });
  }, []);

  const leaveRoom = useCallback(() => {
    setSession(null);
    setError(null);
  }, []);

  const syncCharacter = useCallback(
    (nextCharacter: BaseCharacter) => {
      sendRaw({ type: "sync_character", character: nextCharacter });
    },
    [sendRaw],
  );

  const sendHpDelta = useCallback(
    (characterId: string, current: number, temp: number) => {
      sendRaw({ type: "update_hp", characterId, current, temp });
    },
    [sendRaw],
  );

  const sendRollRequest = useCallback(
    (req: RoomRollRequest) => {
      sendRaw({ type: "roll_request", ...req });
    },
    [sendRaw],
  );

  const sendChatMessage = useCallback(
    (message: string) => {
      sendRaw({ type: "chat_message", message });
    },
    [sendRaw],
  );

  const gmToggleEffect = useCallback(
    (characterId: string, effectId: string) => {
      sendRaw({ type: "gm_toggle_effect", characterId, effectId });
    },
    [sendRaw],
  );

  const gmAddEffect = useCallback(
    (characterId: string, effect: Effect) => {
      sendRaw({ type: "gm_add_effect", characterId, effect });
    },
    [sendRaw],
  );

  const gmRemoveEffect = useCallback(
    (characterId: string, effectId: string) => {
      sendRaw({ type: "gm_remove_effect", characterId, effectId });
    },
    [sendRaw],
  );

  const gmStartCombat = useCallback(() => {
    sendRaw({ type: "gm_start_combat" });
  }, [sendRaw]);

  const gmEndCombat = useCallback(() => {
    sendRaw({ type: "gm_end_combat" });
  }, [sendRaw]);

  const gmNextTurn = useCallback(() => {
    sendRaw({ type: "gm_next_turn" });
  }, [sendRaw]);

  const gmSpawnNpc = useCallback(
    (spec: {
      templateId?: string;
      name?: string;
      hp?: number;
      ac?: number;
      initiativeBonus?: number;
      manualInitiative?: number;
      resistances?: string[];
      immunities?: string[];
      vulnerabilities?: string[];
      attacks?: Array<{
        id?: string;
        name: string;
        attackBonus: number;
        damageFormula: string;
        damageType: string;
      }>;
    }) => {
      sendRaw({ type: "gm_spawn_npc", ...spec });
    },
    [sendRaw],
  );

  const gmRemoveNpc = useCallback(
    (characterId: string) => {
      sendRaw({ type: "gm_remove_npc", characterId });
    },
    [sendRaw],
  );

  const gmRemoveCharacter = useCallback(
    (characterId: string) => {
      sendRaw({ type: "gm_remove_character", characterId });
    },
    [sendRaw],
  );

  const gmPruneInactiveCharacters = useCallback(() => {
    sendRaw({ type: "gm_prune_inactive_characters" });
  }, [sendRaw]);

  const gmSetInitiative = useCallback(
    (characterId: string, initiative: number) => {
      sendRaw({ type: "gm_set_initiative", characterId, initiative });
    },
    [sendRaw],
  );

  const gmRollInitiativeFor = useCallback(
    (characterId: string) => {
      sendRaw({ type: "gm_roll_initiative_for", characterId });
    },
    [sendRaw],
  );

  const gmApplyDamage = useCallback(
    (characterId: string, amount: number, damageType: string) => {
      sendRaw({ type: "gm_apply_damage", characterId, amount, damageType });
    },
    [sendRaw],
  );

  return {
    session,
    status,
    error,
    participants,
    roomCharacters,
    npcIds,
    combat,
    roomClassCatalog,
    isConnected: status === "connected" && session !== null,
    createRoom,
    joinRoom,
    leaveRoom,
    syncCharacter,
    sendHpDelta,
    sendRollRequest,
    sendChatMessage,
    gmToggleEffect,
    gmAddEffect,
    gmRemoveEffect,
    gmStartCombat,
    gmEndCombat,
    gmNextTurn,
    gmSpawnNpc,
    gmRemoveNpc,
    gmRemoveCharacter,
    gmPruneInactiveCharacters,
    gmSetInitiative,
    gmRollInitiativeFor,
    gmApplyDamage,
  };
}
