import { EventEmitter } from "node:events";
import { createDemoCharacter } from "@vellum/core";
import { describe, expect, it } from "vitest";
import { RoomHub, type RoomSocket } from "../src/rooms/hub.js";
import type { ServerMessage } from "../src/rooms/protocol.js";
import { RoomStore } from "../src/rooms/store.js";
import { buildServer } from "../src/server.js";

class MockSocket extends EventEmitter {
  readyState = 1;
  sent: ServerMessage[] = [];
  closed = false;

  send(payload: string): void {
    this.sent.push(JSON.parse(payload) as ServerMessage);
  }

  close(): void {
    this.closed = true;
    this.readyState = 3;
    this.emit("close");
  }

  receiveFromClient(msg: unknown): void {
    this.emit("message", JSON.stringify(msg));
  }
}

describe("Rooms HTTP API", () => {
  it("creates and retrieves a room by code", async () => {
    const app = buildServer({ persistPath: null, logger: false });

    const createRes = await app.inject({
      method: "POST",
      url: "/api/rooms",
      payload: { name: "Mesa de Sábado" },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json() as { code: string; name: string };
    expect(created.code).toHaveLength(6);
    expect(created.name).toBe("Mesa de Sábado");

    const getRes = await app.inject({
      method: "GET",
      url: `/api/rooms/${created.code}`,
    });
    expect(getRes.statusCode).toBe(200);
    expect(getRes.json()).toMatchObject({
      code: created.code,
      name: "Mesa de Sábado",
      characterCount: 0,
    });

    const missingRes = await app.inject({
      method: "GET",
      url: "/api/rooms/NOPE99",
    });
    expect(missingRes.statusCode).toBe(404);

    await app.close();
  });
});

describe("RoomHub (WebSockets, authoritative rolls, HP deltas, and GM tools)", () => {
  it("syncs characters, broadcasts HP deltas, executes authoritative & hidden GM rolls, and enforces GM permissions", () => {
    const store = new RoomStore(null);
    const hub = new RoomHub(store);
    const room = store.createRoom("Campanha Vellum");

    const gmSocket = new MockSocket();
    const playerSocket = new MockSocket();

    hub.join(room.code, gmSocket as unknown as RoomSocket, {
      clientId: "gm-1",
      name: "Mestre",
      role: "gm",
    });
    hub.join(room.code, playerSocket as unknown as RoomSocket, {
      clientId: "p-1",
      name: "Luw",
      role: "player",
    });

    expect(
      gmSocket.sent.some((m) => m.type === "presence_update" && m.participants.length === 2),
    ).toBe(true);
    expect(playerSocket.sent.some((m) => m.type === "room_snapshot")).toBe(true);

    // 1. Player syncs their character
    const kael = createDemoCharacter();
    playerSocket.receiveFromClient({ type: "sync_character", character: kael });

    expect(
      gmSocket.sent.some((m) => m.type === "character_updated" && m.character.id === kael.id),
    ).toBe(true);

    // 2. Player sends lightweight HP delta
    playerSocket.receiveFromClient({
      type: "update_hp",
      characterId: kael.id,
      current: 30,
      temp: 2,
    });

    expect(
      gmSocket.sent.some(
        (m) =>
          m.type === "character_hp_delta" &&
          m.characterId === kael.id &&
          m.current === 30 &&
          m.temp === 2,
      ),
    ).toBe(true);

    // 3. Player requests authoritative attack roll on the server
    playerSocket.receiveFromClient({
      type: "roll_request",
      characterId: kael.id,
      kind: "action_attack",
      targetId: "act-greataxe",
      situational: { formula: "+2" },
    });

    const gmRollEvent = gmSocket.sent.find(
      (m) => m.type === "feed_event" && m.event.title === "Machado Grande",
    );
    const playerRollEvent = playerSocket.sent.find(
      (m) => m.type === "feed_event" && m.event.title === "Machado Grande",
    );
    expect(gmRollEvent).toBeDefined();
    expect(playerRollEvent).toBeDefined();
    if (gmRollEvent?.type === "feed_event" && playerRollEvent?.type === "feed_event") {
      expect(gmRollEvent.event.result?.total).toBe(playerRollEvent.event.result?.total);
      expect(gmRollEvent.event.result?.steps.length).toBeGreaterThan(0);
    }

    // 4. GM executes a hidden roll (must NOT leak to player)
    gmSocket.receiveFromClient({
      type: "roll_request",
      kind: "formula",
      expression: "1d20 + 5",
      hidden: true,
    });

    expect(gmSocket.sent.some((m) => m.type === "feed_event" && m.event.hidden === true)).toBe(
      true,
    );
    expect(playerSocket.sent.some((m) => m.type === "feed_event" && m.event.hidden === true)).toBe(
      false,
    );

    // 5. GM toggles Bless ON for Kael in real time
    gmSocket.receiveFromClient({
      type: "gm_toggle_effect",
      characterId: kael.id,
      effectId: "buff-bless",
    });

    expect(
      playerSocket.sent.some(
        (m) =>
          m.type === "character_updated" &&
          m.character.activeEffects.find((e) => e.id === "buff-bless")?.enabled === true,
      ),
    ).toBe(true);

    // 6. Player trying to invoke GM-only command receives an error
    playerSocket.receiveFromClient({
      type: "gm_toggle_effect",
      characterId: kael.id,
      effectId: "buff-bless",
    });
    expect(playerSocket.sent.some((m) => m.type === "error")).toBe(true);

    // 7. GM spawns an NPC, starts combat, advances turn, and applies assisted damage
    gmSocket.receiveFromClient({ type: "gm_spawn_npc", templateId: "goblin" });
    expect(room.npcIds).toHaveLength(1);

    gmSocket.receiveFromClient({ type: "gm_start_combat" });
    expect(room.combat.active).toBe(true);
    expect(room.combat.entries).toHaveLength(2);

    gmSocket.receiveFromClient({ type: "gm_next_turn" });
    expect(room.combat.turnIndex).toBe(1);

    // Apply 12 slashing damage to Kael (who has Rage resistance -> 6 dmg, temp HP 2 absorbs 2 -> 4 HP lost: 30 -> 26)
    gmSocket.receiveFromClient({
      type: "gm_apply_damage",
      characterId: kael.id,
      amount: 12,
      damageType: "slashing",
    });
    expect(room.characters[kael.id]?.hp).toEqual({ current: 26, maxBase: 52, temp: 0 });
  });
});
