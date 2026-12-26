import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { STARTER_CLASS_CATALOG, createInitialCombatState } from "@vellum/core";
import type { RoomFeedEvent, RoomState } from "./protocol.js";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_FEED_ITEMS = 100;

function generateRoomCode(existing: Set<string>): string {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    let code = "";
    for (let i = 0; i < 6; i += 1) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)] ?? "A";
    }
    if (!existing.has(code)) return code;
  }
  return `RM${Date.now().toString(36).toUpperCase().slice(-4)}`;
}

export class RoomStore {
  private rooms = new Map<string, RoomState>();
  private persistPath: string | null;

  constructor(persistPath: string | null = null) {
    this.persistPath = persistPath;
    if (persistPath) {
      this.loadFromDisk(persistPath);
    }
  }

  private loadFromDisk(path: string): void {
    try {
      const raw = readFileSync(path, "utf-8");
      const parsed = JSON.parse(raw) as Record<string, RoomState>;
      for (const [code, room] of Object.entries(parsed)) {
        this.rooms.set(code, {
          ...room,
          npcIds: room.npcIds ?? [],
          combat: room.combat ?? createInitialCombatState(),
        });
      }
    } catch {
      // File may not exist on first boot
    }
  }

  private flush(): void {
    if (!this.persistPath) return;
    try {
      mkdirSync(dirname(this.persistPath), { recursive: true });
      const data: Record<string, RoomState> = {};
      for (const [code, room] of this.rooms.entries()) {
        data[code] = room;
      }
      const tmp = `${this.persistPath}.tmp`;
      writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
      renameSync(tmp, this.persistPath);
    } catch (err) {
      console.error("[RoomStore] Failed to persist rooms:", err);
    }
  }

  createRoom(name: string, explicitCode?: string): RoomState {
    const existing = new Set(this.rooms.keys());
    const code = explicitCode?.trim().toUpperCase() || generateRoomCode(existing);
    const room: RoomState = {
      code,
      name: name.trim() || `Mesa ${code}`,
      createdAt: new Date().toISOString(),
      characters: {},
      npcIds: [],
      classCatalog: structuredClone(STARTER_CLASS_CATALOG),
      combat: createInitialCombatState(),
      feed: [],
    };
    this.rooms.set(code, room);
    this.flush();
    return room;
  }

  getRoom(code: string): RoomState | undefined {
    return this.rooms.get(code.trim().toUpperCase());
  }

  appendFeed(code: string, event: RoomFeedEvent): void {
    const room = this.getRoom(code);
    if (!room) return;
    room.feed = [event, ...room.feed].slice(0, MAX_FEED_ITEMS);
    this.flush();
  }

  save(): void {
    this.flush();
  }
}
