import {
  type BaseCharacter,
  type ClassDefinition,
  DND5E_BASE_RULESET,
  type Effect,
  type RollResult,
  STARTER_CLASS_CATALOG,
  STARTER_NPC_TEMPLATES,
  advanceCombatTurn,
  applyAssistedDamage,
  collectCharacterActions,
  collectCharacterEffects,
  computeEffectiveCharacter,
  createInitialCombatState,
  createNpcCharacter,
  evaluateEffectHooks,
  evaluateFormula,
  isHealingAction,
  rollActionAttack,
  rollActionDamage,
  rollD20,
  rollFormulaExpression,
  rollSavingThrow,
  rollSkillCheck,
  rollSpellAttack,
  rollSpellDamageOrHeal,
  rollToolCheck,
  sortCombatEntries,
  tickEffectsDuration,
} from "@vellum/core";
import type { ClassDatabaseStore } from "../classes/store.js";
import {
  type ClientMessage,
  type InvalidateScope,
  type ParticipantRole,
  type RoomFeedEvent,
  type RoomParticipant,
  type ServerMessage,
  clientMessageSchema,
} from "./protocol.js";
import type { RoomStore } from "./store.js";

export interface RoomSocket {
  readyState?: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  on(event: string, listener: (...args: unknown[]) => void): unknown;
}

interface ActiveConnection {
  clientId: string;
  name: string;
  role: ParticipantRole;
  characterId?: string;
  socket: RoomSocket;
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function makeEventId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export class RoomHub {
  private connectionsByRoom = new Map<string, Map<string, ActiveConnection>>();

  constructor(
    private readonly store: RoomStore,
    private readonly classesDb?: ClassDatabaseStore,
  ) {}

  private getEffectiveClassCatalog(room: {
    classCatalog: Record<string, ClassDefinition>;
  }): Record<string, ClassDefinition> {
    const merged: Record<string, ClassDefinition> = { ...STARTER_CLASS_CATALOG };
    if (this.classesDb) {
      for (const cls of this.classesDb.list()) {
        merged[cls.id] = cls;
      }
    }
    return { ...merged, ...room.classCatalog };
  }

  private getRoomMap(code: string): Map<string, ActiveConnection> {
    const key = code.toUpperCase();
    let map = this.connectionsByRoom.get(key);
    if (!map) {
      map = new Map();
      this.connectionsByRoom.set(key, map);
    }
    return map;
  }

  private listParticipants(code: string): RoomParticipant[] {
    const map = this.connectionsByRoom.get(code.toUpperCase());
    if (!map) return [];
    return Array.from(map.values()).map((conn) => ({
      clientId: conn.clientId,
      name: conn.name,
      role: conn.role,
      characterId: conn.characterId,
      online: conn.socket.readyState === undefined || conn.socket.readyState === 1,
    }));
  }

  private send(socket: RoomSocket, msg: ServerMessage): void {
    if (socket.readyState === undefined || socket.readyState === 1) {
      socket.send(JSON.stringify(msg));
    }
  }

  private broadcast(
    code: string,
    msg: ServerMessage,
    filter?: (conn: ActiveConnection) => boolean,
  ): void {
    const map = this.connectionsByRoom.get(code.toUpperCase());
    if (!map) return;
    const payload = JSON.stringify(msg);
    for (const conn of map.values()) {
      if (conn.socket.readyState !== undefined && conn.socket.readyState !== 1) continue;
      if (filter && !filter(conn)) continue;
      conn.socket.send(payload);
    }
  }

  broadcastInvalidateToRoom(code: string, scope: InvalidateScope): void {
    this.broadcast(code, { type: "invalidate", scope });
  }

  broadcastInvalidateAll(scope: InvalidateScope): void {
    const payload = JSON.stringify({ type: "invalidate", scope } satisfies ServerMessage);
    for (const map of this.connectionsByRoom.values()) {
      for (const conn of map.values()) {
        if (conn.socket.readyState !== undefined && conn.socket.readyState !== 1) continue;
        conn.socket.send(payload);
      }
    }
  }

  join(
    code: string,
    socket: RoomSocket,
    info: { clientId: string; name: string; role: ParticipantRole },
  ): void {
    const room = this.store.getRoom(code);
    if (!room) {
      this.send(socket, { type: "error", message: `Sala "${code}" não encontrada.` });
      socket.close(4004, "Room not found");
      return;
    }

    const roomKey = room.code;
    const roomConns = this.getRoomMap(roomKey);
    const conn: ActiveConnection = {
      clientId: info.clientId,
      name: info.name,
      role: info.role,
      socket,
    };
    roomConns.set(info.clientId, conn);

    // Filter hidden GM rolls from non-GM participants in initial snapshot
    const visibleFeed = info.role === "gm" ? room.feed : room.feed.filter((item) => !item.hidden);

    this.send(socket, {
      type: "room_snapshot",
      room: {
        code: room.code,
        name: room.name,
        characters: room.characters,
        npcIds: room.npcIds,
        classCatalog: this.getEffectiveClassCatalog(room),
        combat: room.combat,
        feed: visibleFeed,
      },
      participants: this.listParticipants(roomKey),
    });

    this.broadcast(roomKey, {
      type: "presence_update",
      participants: this.listParticipants(roomKey),
    });

    socket.on("message", (raw: unknown) => {
      try {
        const text = typeof raw === "string" ? raw : String(raw);
        const parsedJson: unknown = JSON.parse(text);
        const parsed = clientMessageSchema.safeParse(parsedJson);
        if (!parsed.success) {
          this.send(socket, { type: "error", message: "Payload de evento inválido." });
          return;
        }
        this.handleMessage(roomKey, conn, parsed.data);
      } catch (err) {
        this.send(socket, {
          type: "error",
          message: err instanceof Error ? err.message : "Erro ao processar mensagem.",
        });
      }
    });

    socket.on("close", () => {
      const current = roomConns.get(info.clientId);
      if (current?.socket === socket) {
        roomConns.delete(info.clientId);
      }
      this.broadcast(roomKey, {
        type: "presence_update",
        participants: this.listParticipants(roomKey),
      });
    });
  }

  private handleMessage(roomCode: string, conn: ActiveConnection, msg: ClientMessage): void {
    const room = this.store.getRoom(roomCode);
    if (!room) return;

    switch (msg.type) {
      case "ping": {
        this.send(conn.socket, { type: "pong" });
        return;
      }

      case "sync_character": {
        const character = msg.character as unknown as BaseCharacter;
        if (!character || typeof character.id !== "string" || !character.id) {
          this.send(conn.socket, { type: "error", message: "Personagem inválido." });
          return;
        }
        room.characters[character.id] = character;
        conn.characterId = character.id;
        this.store.save();

        this.broadcast(roomCode, { type: "character_updated", character });
        this.broadcast(roomCode, {
          type: "presence_update",
          participants: this.listParticipants(roomCode),
        });
        return;
      }

      case "update_hp": {
        const target = room.characters[msg.characterId];
        if (!target) {
          this.send(conn.socket, { type: "error", message: "Personagem não encontrado na sala." });
          return;
        }
        target.hp.current = msg.current;
        target.hp.temp = msg.temp;
        this.store.save();

        // Delta-only broadcast: never resend the entire sheet for HP updates
        this.broadcast(roomCode, {
          type: "character_hp_delta",
          characterId: msg.characterId,
          current: msg.current,
          temp: msg.temp,
        });

        if (room.combat.active && room.npcIds.includes(target.id) && target.hp.current <= 0) {
          const removedIdx = room.combat.entries.findIndex((e) => e.characterId === target.id);
          if (removedIdx >= 0) {
            room.combat.entries = room.combat.entries.filter((e) => e.characterId !== target.id);
            if (removedIdx < room.combat.turnIndex) {
              room.combat.turnIndex = Math.max(0, room.combat.turnIndex - 1);
            } else if (room.combat.turnIndex >= room.combat.entries.length) {
              room.combat.turnIndex = 0;
            }
            this.store.save();
            this.broadcast(roomCode, { type: "combat_updated", combat: room.combat });
            const koEvent: RoomFeedEvent = {
              id: makeEventId(),
              timestamp: nowTimeLabel(),
              kind: "system",
              senderName: "Combate",
              senderRole: "gm",
              message: `☠️ ${target.name} chegou a 0 HP e saiu da iniciativa.`,
            };
            this.store.appendFeed(roomCode, koEvent);
            this.broadcast(roomCode, { type: "feed_event", event: koEvent });
          }
        }
        return;
      }

      case "chat_message": {
        const event: RoomFeedEvent = {
          id: makeEventId(),
          timestamp: nowTimeLabel(),
          kind: "chat",
          senderName: conn.name,
          senderRole: conn.role,
          message: msg.message,
        };
        this.store.appendFeed(roomCode, event);
        this.broadcast(roomCode, { type: "feed_event", event });
        return;
      }

      case "gm_toggle_effect": {
        if (conn.role !== "gm") {
          this.send(conn.socket, {
            type: "error",
            message: "Apenas o Mestre pode alterar buffs de outros personagens.",
          });
          return;
        }
        const target = room.characters[msg.characterId];
        if (!target) return;
        target.activeEffects = target.activeEffects.map((e) =>
          e.id === msg.effectId ? { ...e, enabled: !e.enabled } : e,
        );
        this.store.save();
        this.broadcast(roomCode, { type: "character_updated", character: target });
        return;
      }

      case "gm_add_effect": {
        if (conn.role !== "gm") {
          this.send(conn.socket, {
            type: "error",
            message: "Apenas o Mestre pode aplicar buffs em outros personagens.",
          });
          return;
        }
        const target = room.characters[msg.characterId];
        if (!target) return;
        const effect = msg.effect as unknown as Effect;
        target.activeEffects = [effect, ...target.activeEffects];
        this.store.save();
        this.broadcast(roomCode, { type: "character_updated", character: target });
        return;
      }

      case "gm_remove_effect": {
        if (conn.role !== "gm") {
          this.send(conn.socket, {
            type: "error",
            message: "Apenas o Mestre pode remover buffs de outros personagens.",
          });
          return;
        }
        const target = room.characters[msg.characterId];
        if (!target) return;
        target.activeEffects = target.activeEffects.filter((e) => e.id !== msg.effectId);
        this.store.save();
        this.broadcast(roomCode, { type: "character_updated", character: target });
        return;
      }

      case "gm_start_combat": {
        if (conn.role !== "gm") {
          this.send(conn.socket, {
            type: "error",
            message: "Apenas o Mestre pode iniciar combate.",
          });
          return;
        }
        const npcSet = new Set(room.npcIds);
        const mergedCatalog = this.getEffectiveClassCatalog(room);
        const entries = Object.values(room.characters).map((char) => {
          const eff = computeEffectiveCharacter(room.ruleset ?? DND5E_BASE_RULESET, char, {
            classCatalog: mergedCatalog,
          });
          const initRoll = rollD20({
            label: "Iniciativa",
            target: "roll:initiative",
            baseBonusFormula: String(eff.combat.initiative),
            tags: ["initiative"],
            context: eff.variables,
          });
          return {
            characterId: char.id,
            name: char.name,
            kind: npcSet.has(char.id) ? ("npc" as const) : ("player" as const),
            initiative: initRoll.total,
          };
        });
        room.combat = {
          active: true,
          round: 1,
          turnIndex: 0,
          entries: sortCombatEntries(entries),
        };
        this.store.save();
        this.broadcast(roomCode, { type: "combat_updated", combat: room.combat });

        const sysEvent: RoomFeedEvent = {
          id: makeEventId(),
          timestamp: nowTimeLabel(),
          kind: "system",
          senderName: "Combate",
          senderRole: "gm",
          message: `Combate iniciado — Rodada 1 (${room.combat.entries.length} combatentes).`,
        };
        this.store.appendFeed(roomCode, sysEvent);
        this.broadcast(roomCode, { type: "feed_event", event: sysEvent });
        return;
      }

      case "gm_end_combat": {
        if (conn.role !== "gm") {
          this.send(conn.socket, {
            type: "error",
            message: "Apenas o Mestre pode encerrar combate.",
          });
          return;
        }
        room.combat = createInitialCombatState();
        this.store.save();
        this.broadcast(roomCode, { type: "combat_updated", combat: room.combat });
        const sysEvent: RoomFeedEvent = {
          id: makeEventId(),
          timestamp: nowTimeLabel(),
          kind: "system",
          senderName: "Combate",
          senderRole: "gm",
          message: "Combate encerrado.",
        };
        this.store.appendFeed(roomCode, sysEvent);
        this.broadcast(roomCode, { type: "feed_event", event: sysEvent });
        return;
      }

      case "gm_set_initiative": {
        if (conn.role !== "gm") {
          this.send(conn.socket, {
            type: "error",
            message: "Apenas o Mestre pode ajustar iniciativa.",
          });
          return;
        }
        const char = room.characters[msg.characterId];
        if (!char) return;
        const currentActorId = room.combat.entries[room.combat.turnIndex]?.characterId;
        const npcSet = new Set(room.npcIds);
        const filtered = room.combat.entries.filter((e) => e.characterId !== msg.characterId);
        filtered.push({
          characterId: char.id,
          name: char.name,
          kind: npcSet.has(char.id) ? "npc" : "player",
          initiative: msg.initiative,
        });
        room.combat.entries = sortCombatEntries(filtered);
        if (currentActorId) {
          const newIdx = room.combat.entries.findIndex((e) => e.characterId === currentActorId);
          if (newIdx >= 0) room.combat.turnIndex = newIdx;
        }
        this.store.save();
        this.broadcast(roomCode, { type: "combat_updated", combat: room.combat });
        return;
      }

      case "gm_roll_initiative_for": {
        if (conn.role !== "gm") {
          this.send(conn.socket, {
            type: "error",
            message: "Apenas o Mestre pode rolar iniciativa para combatentes.",
          });
          return;
        }
        const char = room.characters[msg.characterId];
        if (!char) return;
        const currentActorId = room.combat.entries[room.combat.turnIndex]?.characterId;
        const npcSet = new Set(room.npcIds);
        const eff = computeEffectiveCharacter(room.ruleset ?? DND5E_BASE_RULESET, char, {
          classCatalog: this.getEffectiveClassCatalog(room),
        });
        const init = rollD20({
          label: "Iniciativa",
          target: "roll:initiative",
          baseBonusFormula: String(eff.combat.initiative),
        });
        const filtered = room.combat.entries.filter((e) => e.characterId !== msg.characterId);
        filtered.push({
          characterId: char.id,
          name: char.name,
          kind: npcSet.has(char.id) ? "npc" : "player",
          initiative: init.total,
        });
        room.combat.entries = sortCombatEntries(filtered);
        if (currentActorId) {
          const newIdx = room.combat.entries.findIndex((e) => e.characterId === currentActorId);
          if (newIdx >= 0) room.combat.turnIndex = newIdx;
        }
        this.store.save();
        this.broadcast(roomCode, { type: "combat_updated", combat: room.combat });
        return;
      }

      case "gm_next_turn": {
        if (conn.role !== "gm") {
          this.send(conn.socket, {
            type: "error",
            message: "Apenas o Mestre pode avançar turnos.",
          });
          return;
        }
        const { nextState, newRoundStarted, previousActorId, currentActorId } = advanceCombatTurn(
          room.combat,
        );
        room.combat = nextState;

        if (previousActorId && room.characters[previousActorId]) {
          const prevChar = room.characters[previousActorId];
          if (prevChar) {
            const ticked = tickEffectsDuration(prevChar.activeEffects, "turn");
            if (ticked.expiredNames.length > 0 || ticked.activeEffects !== prevChar.activeEffects) {
              prevChar.activeEffects = ticked.activeEffects;
              this.broadcast(roomCode, { type: "character_updated", character: prevChar });
              if (ticked.expiredNames.length > 0) {
                const expEvent: RoomFeedEvent = {
                  id: makeEventId(),
                  timestamp: nowTimeLabel(),
                  kind: "system",
                  senderName: "Efeitos",
                  senderRole: "gm",
                  message: `${prevChar.name}: expirou ${ticked.expiredNames.join(", ")}.`,
                };
                this.store.appendFeed(roomCode, expEvent);
                this.broadcast(roomCode, { type: "feed_event", event: expEvent });
              }
            }
          }
        }

        if (newRoundStarted) {
          for (const char of Object.values(room.characters)) {
            const ticked = tickEffectsDuration(char.activeEffects, "round");
            if (ticked.expiredNames.length > 0 || ticked.activeEffects !== char.activeEffects) {
              char.activeEffects = ticked.activeEffects;
              this.broadcast(roomCode, { type: "character_updated", character: char });
              if (ticked.expiredNames.length > 0) {
                const expEvent: RoomFeedEvent = {
                  id: makeEventId(),
                  timestamp: nowTimeLabel(),
                  kind: "system",
                  senderName: "Efeitos",
                  senderRole: "gm",
                  message: `${char.name}: expirou ${ticked.expiredNames.join(", ")}.`,
                };
                this.store.appendFeed(roomCode, expEvent);
                this.broadcast(roomCode, { type: "feed_event", event: expEvent });
              }
            }
          }
        }

        if (currentActorId && room.characters[currentActorId]) {
          const actor = room.characters[currentActorId];
          if (actor) {
            const eff = computeEffectiveCharacter(room.ruleset ?? DND5E_BASE_RULESET, actor, {
              classCatalog: this.getEffectiveClassCatalog(room),
            });
            const hooks = evaluateEffectHooks("onTurnStart", actor.activeEffects, eff.variables);
            for (const h of hooks) {
              if (h.kind === "damage") {
                const applied = applyAssistedDamage(eff, h.amount, h.damageType ?? "force");
                actor.hp.current = applied.nextHp.current;
                actor.hp.temp = applied.nextHp.temp;
                this.broadcast(roomCode, {
                  type: "character_hp_delta",
                  characterId: actor.id,
                  current: actor.hp.current,
                  temp: actor.hp.temp,
                });
                const hookEvent: RoomFeedEvent = {
                  id: makeEventId(),
                  timestamp: nowTimeLabel(),
                  kind: "system",
                  senderName: h.effectName,
                  senderRole: "gm",
                  message: `${actor.name} sofreu ${applied.finalDamage} de dano (${h.label}).`,
                };
                this.store.appendFeed(roomCode, hookEvent);
                this.broadcast(roomCode, { type: "feed_event", event: hookEvent });
              } else if (h.kind === "heal") {
                actor.hp.current = Math.min(eff.hp.max, actor.hp.current + h.amount);
                this.broadcast(roomCode, {
                  type: "character_hp_delta",
                  characterId: actor.id,
                  current: actor.hp.current,
                  temp: actor.hp.temp,
                });
                const hookEvent: RoomFeedEvent = {
                  id: makeEventId(),
                  timestamp: nowTimeLabel(),
                  kind: "system",
                  senderName: h.effectName,
                  senderRole: "gm",
                  message: `${actor.name} recuperou ${h.amount} HP (${h.label}).`,
                };
                this.store.appendFeed(roomCode, hookEvent);
                this.broadcast(roomCode, { type: "feed_event", event: hookEvent });
              }
            }
          }
        }

        this.store.save();
        this.broadcast(roomCode, { type: "combat_updated", combat: room.combat });
        return;
      }

      case "gm_spawn_npc": {
        if (conn.role !== "gm") {
          this.send(conn.socket, { type: "error", message: "Apenas o Mestre pode criar NPCs." });
          return;
        }
        const template = msg.templateId ? STARTER_NPC_TEMPLATES[msg.templateId] : undefined;
        const npcId = `npc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

        // Auto-number duplicate NPCs (e.g. "Cantora desafinada #1", "#2", "#3")
        const rawBaseName = (msg.name ?? template?.name ?? "Inimigo").trim();
        const baseName = rawBaseName.replace(/\s+#\d+$/, "").trim() || "Inimigo";
        const existingSameNpcs = room.npcIds
          .map((id) => room.characters[id])
          .filter((c): c is BaseCharacter => {
            if (!c) return false;
            const cBase = c.name.replace(/\s+#\d+$/, "").trim();
            return cBase.toLowerCase() === baseName.toLowerCase();
          });

        let finalNpcName = rawBaseName;
        let combatRenamed = false;
        if (existingSameNpcs.length > 0) {
          let maxNum = 0;
          for (const existing of existingSameNpcs) {
            const match = existing.name.match(/\s+#(\d+)$/);
            if (match?.[1]) {
              maxNum = Math.max(maxNum, Number.parseInt(match[1], 10));
            } else {
              // Rename the unnumbered first instance to "#1"
              maxNum = Math.max(maxNum, 1);
              existing.name = `${baseName} #1`;
              this.broadcast(roomCode, { type: "character_updated", character: existing });
              for (const entry of room.combat.entries) {
                if (entry.characterId === existing.id) {
                  entry.name = existing.name;
                  combatRenamed = true;
                }
              }
            }
          }
          finalNpcName = `${baseName} #${maxNum + 1}`;
        }

        const npc = createNpcCharacter({
          id: npcId,
          name: finalNpcName,
          hp: msg.hp ?? template?.hp ?? 12,
          ac: msg.ac ?? template?.ac ?? 13,
          dexScore:
            msg.initiativeBonus !== undefined
              ? 10 + msg.initiativeBonus * 2
              : (template?.dexScore ?? 12),
          attackName: template?.attackName,
          attackBonus: template?.attackBonus,
          damageFormula: template?.damageFormula,
          damageType: template?.damageType,
        });
        if (msg.attacks && msg.attacks.length > 0) {
          npc.actions = msg.attacks.map((atk, idx) => ({
            id: atk.id ?? `npc-atk-${idx}-${Date.now().toString(36)}`,
            name: atk.name,
            kind: "attack",
            tags: ["weapon", "melee"],
            attackBonusFormula: String(atk.attackBonus),
            damageFormula: atk.damageFormula,
            damageType: atk.damageType,
          }));
        }
        const defenses = [
          ...(msg.resistances ?? []).map((damageType) => ({
            damageType,
            kind: "resistance" as const,
          })),
          ...(msg.immunities ?? []).map((damageType) => ({
            damageType,
            kind: "immunity" as const,
          })),
          ...(msg.vulnerabilities ?? []).map((damageType) => ({
            damageType,
            kind: "vulnerability" as const,
          })),
        ];
        if (defenses.length > 0) {
          npc.activeEffects.push({
            id: `npc-def-${npcId}`,
            name: "Defesas do Monstro",
            source: "npc:monster",
            enabled: true,
            duration: { type: "permanent" },
            modifiers: [],
            defenses,
          });
        }
        room.characters[npc.id] = npc;
        room.npcIds.push(npc.id);

        if (room.combat.active) {
          const currentActorId = room.combat.entries[room.combat.turnIndex]?.characterId;
          let initTotal: number;
          if (typeof msg.manualInitiative === "number" && !Number.isNaN(msg.manualInitiative)) {
            initTotal = Math.floor(msg.manualInitiative);
          } else {
            const eff = computeEffectiveCharacter(room.ruleset ?? DND5E_BASE_RULESET, npc);
            initTotal = rollD20({
              label: "Iniciativa",
              target: "roll:initiative",
              baseBonusFormula: String(eff.combat.initiative),
            }).total;
          }
          room.combat.entries = sortCombatEntries([
            ...room.combat.entries,
            { characterId: npc.id, name: npc.name, kind: "npc", initiative: initTotal },
          ]);
          if (currentActorId) {
            const newIdx = room.combat.entries.findIndex((e) => e.characterId === currentActorId);
            if (newIdx >= 0) room.combat.turnIndex = newIdx;
          }
          this.broadcast(roomCode, { type: "combat_updated", combat: room.combat });
        } else if (combatRenamed) {
          this.broadcast(roomCode, { type: "combat_updated", combat: room.combat });
        }

        this.store.save();
        this.broadcast(roomCode, { type: "character_updated", character: npc });
        return;
      }

      case "gm_remove_npc":
      case "gm_remove_character": {
        if (conn.role !== "gm") {
          this.send(conn.socket, {
            type: "error",
            message: "Apenas o Mestre pode remover fichas da sala.",
          });
          return;
        }
        delete room.characters[msg.characterId];
        room.npcIds = room.npcIds.filter((id) => id !== msg.characterId);
        room.combat.entries = room.combat.entries.filter((e) => e.characterId !== msg.characterId);
        if (room.combat.turnIndex >= room.combat.entries.length) {
          room.combat.turnIndex = 0;
        }
        this.store.save();
        this.broadcast(roomCode, { type: "character_removed", characterId: msg.characterId });
        this.broadcast(roomCode, { type: "combat_updated", combat: room.combat });
        return;
      }

      case "gm_prune_inactive_characters": {
        if (conn.role !== "gm") {
          this.send(conn.socket, {
            type: "error",
            message: "Apenas o Mestre pode limpar fichas inativas da sala.",
          });
          return;
        }
        const activeCharIds = new Set(
          this.listParticipants(roomCode)
            .filter((p) => p.online && p.characterId)
            .map((p) => p.characterId as string),
        );
        const npcSet = new Set(room.npcIds);
        const toRemove = Object.keys(room.characters).filter(
          (id) => !activeCharIds.has(id) && !npcSet.has(id),
        );
        if (toRemove.length === 0) return;

        for (const charId of toRemove) {
          delete room.characters[charId];
          room.combat.entries = room.combat.entries.filter((e) => e.characterId !== charId);
        }
        if (room.combat.turnIndex >= room.combat.entries.length) {
          room.combat.turnIndex = 0;
        }
        this.store.save();
        for (const charId of toRemove) {
          this.broadcast(roomCode, { type: "character_removed", characterId: charId });
        }
        this.broadcast(roomCode, { type: "combat_updated", combat: room.combat });
        return;
      }

      case "gm_apply_damage": {
        if (conn.role !== "gm") {
          this.send(conn.socket, {
            type: "error",
            message: "Apenas o Mestre pode aplicar dano assistido.",
          });
          return;
        }
        const target = room.characters[msg.characterId];
        if (!target) return;
        const eff = computeEffectiveCharacter(room.ruleset ?? DND5E_BASE_RULESET, target, {
          classCatalog: this.getEffectiveClassCatalog(room),
        });
        const applied = applyAssistedDamage(eff, msg.amount, msg.damageType);
        target.hp.current = applied.nextHp.current;
        target.hp.temp = applied.nextHp.temp;
        this.store.save();

        this.broadcast(roomCode, {
          type: "character_hp_delta",
          characterId: target.id,
          current: target.hp.current,
          temp: target.hp.temp,
        });

        const dmgEvent: RoomFeedEvent = {
          id: makeEventId(),
          timestamp: nowTimeLabel(),
          kind: "system",
          senderName: "Dano",
          senderRole: "gm",
          message: `${target.name} recebeu ${applied.finalDamage} de dano ${msg.damageType}${
            applied.finalDamage !== applied.rawDamage ? ` (bruto ${applied.rawDamage})` : ""
          }${applied.tempAbsorbed > 0 ? ` • ${applied.tempAbsorbed} absorvido por Temp HP` : ""}.`,
        };
        this.store.appendFeed(roomCode, dmgEvent);
        this.broadcast(roomCode, { type: "feed_event", event: dmgEvent });

        // Automatically remove defeated NPC (0 HP) from active combat initiative
        if (room.combat.active && room.npcIds.includes(target.id) && target.hp.current <= 0) {
          const removedIdx = room.combat.entries.findIndex((e) => e.characterId === target.id);
          if (removedIdx >= 0) {
            room.combat.entries = room.combat.entries.filter((e) => e.characterId !== target.id);
            if (removedIdx < room.combat.turnIndex) {
              room.combat.turnIndex = Math.max(0, room.combat.turnIndex - 1);
            } else if (room.combat.turnIndex >= room.combat.entries.length) {
              room.combat.turnIndex = 0;
            }
            this.store.save();
            this.broadcast(roomCode, { type: "combat_updated", combat: room.combat });
            const koEvent: RoomFeedEvent = {
              id: makeEventId(),
              timestamp: nowTimeLabel(),
              kind: "system",
              senderName: "Combate",
              senderRole: "gm",
              message: `☠️ ${target.name} chegou a 0 HP e saiu da iniciativa.`,
            };
            this.store.appendFeed(roomCode, koEvent);
            this.broadcast(roomCode, { type: "feed_event", event: koEvent });
          }
        }
        return;
      }

      case "roll_request": {
        const roomRuleset = room.ruleset ?? DND5E_BASE_RULESET;
        const mergedCatalog = this.getEffectiveClassCatalog(room);
        const hidden = Boolean(msg.hidden && conn.role === "gm");
        const character = msg.characterId ? room.characters[msg.characterId] : undefined;
        const effective = character
          ? computeEffectiveCharacter(roomRuleset, character, {
              classCatalog: mergedCatalog,
            })
          : undefined;
        const allEffects = character ? collectCharacterEffects(character, mergedCatalog) : [];

        let title = "Rolagem";
        let subtitle: string | undefined;
        let result: RollResult;

        if (msg.kind === "formula") {
          const expr = msg.expression?.trim();
          if (!expr) {
            this.send(conn.socket, { type: "error", message: "Fórmula vazia." });
            return;
          }
          const evaluated = rollFormulaExpression(expr, {
            context: effective?.variables,
            diceVars: effective?.diceVars,
            situational: msg.situational,
            maximizeDice: msg.maximizeDice,
          });
          title = msg.title?.trim() || (hidden ? "Rolagem Oculta" : evaluated.expression);
          subtitle =
            msg.subtitle?.trim() ||
            (evaluated.batchResults ? `${evaluated.batchResults.length} rolagens` : undefined);
          result = evaluated;
        } else {
          if (!character || !effective) {
            this.send(conn.socket, {
              type: "error",
              message: "Personagem não encontrado para executar a rolagem.",
            });
            return;
          }

          if (msg.kind === "action_attack") {
            const action = collectCharacterActions(character, mergedCatalog).find(
              (a) => a.id === msg.targetId,
            );
            if (!action) {
              this.send(conn.socket, { type: "error", message: "Ação não encontrada." });
              return;
            }
            title = action.name;
            subtitle = "Ataque";
            result = rollActionAttack(effective, character, action, {
              classCatalog: mergedCatalog,
              situational: msg.situational,
            });
          } else if (msg.kind === "action_damage") {
            const action = collectCharacterActions(character, mergedCatalog).find(
              (a) => a.id === msg.targetId,
            );
            if (!action) {
              this.send(conn.socket, { type: "error", message: "Ação não encontrada." });
              return;
            }
            title = action.name;
            const healing = isHealingAction(action);
            subtitle = healing
              ? `Cura${msg.maximizeDice ? " • Máx" : ""}`
              : `Dano (${msg.damageTypeOverride || action.damageType || "físico"})${msg.maximizeDice ? " • Máx" : ""}`;
            result = rollActionDamage(effective, character, action, {
              classCatalog: mergedCatalog,
              isCritical: healing ? false : msg.isCritical,
              criticalDiceMultiplier: healing ? 1 : msg.criticalDiceMultiplier,
              maximizeDice: msg.maximizeDice,
              damageTypeOverride: healing ? undefined : msg.damageTypeOverride,
              extraParts: healing ? undefined : msg.extraDamageParts,
              situational: msg.situational,
            });
          } else if (msg.kind === "spell_attack") {
            const spell = (character.spells ?? []).find((s) => s.id === msg.targetId);
            if (!spell) {
              this.send(conn.socket, { type: "error", message: "Magia não encontrada." });
              return;
            }
            title = msg.title?.trim() || spell.name;
            subtitle = msg.subtitle?.trim() || "Ataque Mágico";
            result = rollSpellAttack(effective, spell, {
              castLevel: msg.castLevel ?? spell.level,
              useProficiency: msg.useProficiency,
              effects: allEffects,
              situational: msg.situational,
            });
          } else if (msg.kind === "spell_damage") {
            const spell = (character.spells ?? []).find((s) => s.id === msg.targetId);
            if (!spell) {
              this.send(conn.socket, { type: "error", message: "Magia não encontrada." });
              return;
            }
            title = msg.title?.trim() || spell.name;
            subtitle =
              msg.subtitle?.trim() ||
              (spell.actionKind === "heal"
                ? "Cura Mágica"
                : `Dano (${spell.damageType ?? "mágico"})`);
            result = rollSpellDamageOrHeal(effective, spell, {
              castLevel: msg.castLevel ?? spell.level,
              isCritical: msg.isCritical,
              addProficiencyToDamage: msg.addProficiencyToDamage,
              effects: allEffects,
              situational: msg.situational,
            });
          } else if (msg.kind === "tool") {
            const tool = (character.proficiencies?.tools ?? []).find((t) => t.id === msg.targetId);
            if (!tool) {
              this.send(conn.socket, { type: "error", message: "Ferramenta não encontrada." });
              return;
            }
            title = msg.title?.trim() || tool.name;
            subtitle =
              msg.subtitle?.trim() ||
              `Ferramenta (${(msg.attributeOverride ?? tool.defaultAttribute).toUpperCase()})`;
            result = rollToolCheck(effective, allEffects, tool, {
              attributeOverride: msg.attributeOverride,
              situational: msg.situational,
            });
          } else if (msg.kind === "skill") {
            const skillId = msg.targetId ?? "";
            const skillDef = roomRuleset.skills.find((s) => s.id === skillId);
            title = skillDef?.name ?? skillId;
            subtitle = "Perícia";
            result = rollSkillCheck(effective, allEffects, skillId, {
              situational: msg.situational,
            });
          } else if (msg.kind === "save") {
            const attrId = msg.targetId ?? "";
            const attrDef = roomRuleset.attributes.find((a) => a.id === attrId);
            title = `Salvaguarda: ${attrDef?.shortName ?? attrId}`;
            result = rollSavingThrow(effective, allEffects, attrId, {
              situational: msg.situational,
            });
          } else if (msg.kind === "attribute") {
            const attrId = msg.targetId ?? "";
            const attrDef = roomRuleset.attributes.find((a) => a.id === attrId);
            const mod = effective.attributes[attrId]?.mod ?? 0;
            title = `Teste: ${attrDef?.name ?? attrId}`;
            result = rollD20({
              label: title,
              target: "roll:check",
              baseBonusFormula: String(mod),
              tags: ["check", `attr:${attrId}`],
              effects: allEffects,
              context: effective.variables,
              situational: msg.situational,
            });
          } else {
            title = "Iniciativa";
            result = rollD20({
              label: "Iniciativa",
              target: "roll:initiative",
              baseBonusFormula: String(effective.combat.initiative),
              tags: ["initiative", "check"],
              effects: allEffects,
              context: effective.variables,
              situational: msg.situational,
            });
          }
        }

        const event: RoomFeedEvent = {
          id: makeEventId(),
          timestamp: nowTimeLabel(),
          kind: "roll",
          senderName: character?.name ?? conn.name,
          senderRole: conn.role,
          hidden,
          title,
          subtitle,
          result,
        };

        this.store.appendFeed(roomCode, event);
        this.broadcast(
          roomCode,
          { type: "feed_event", event },
          hidden ? (c) => c.role === "gm" : undefined,
        );
      }
    }
  }
}
