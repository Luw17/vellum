import type { BaseCharacter } from "@vellum/core";
import { describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

describe("Accounts & User Characters API", () => {
  it("registers, logs in, manages characters, and isolates characters across accounts", async () => {
    const app = buildServer({ persistPath: null, logger: false });

    // 1. Register user A
    const regA = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "luw", displayName: "Luw", password: "secret123" },
    });
    expect(regA.statusCode).toBe(201);
    const { token: tokenA, user: userA } = regA.json() as {
      token: string;
      user: { id: string; username: string; displayName: string };
    };
    expect(userA.username).toBe("luw");

    // Duplicate username rejected
    const dup = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "LUW", password: "otherpassword" },
    });
    expect(dup.statusCode).toBe(409);

    // Invalid login rejected
    const badLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "luw", password: "wrong" },
    });
    expect(badLogin.statusCode).toBe(401);

    // Valid login succeeds
    const goodLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { username: "luw", password: "secret123" },
    });
    expect(goodLogin.statusCode).toBe(200);

    // /api/auth/me returns current user
    const me = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(me.statusCode).toBe(200);
    expect((me.json() as { user: { username: string } }).user.username).toBe("luw");

    // 2. Create a blank character for user A
    const createChar = await app.inject({
      method: "POST",
      url: "/api/characters",
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { name: "Aragorn", template: "blank", classId: "fighter" },
    });
    expect(createChar.statusCode).toBe(201);
    const created = (createChar.json() as { character: BaseCharacter }).character;
    expect(created.name).toBe("Aragorn");
    expect(created.classes[0]?.classId).toBe("fighter");

    // Update character
    const updateChar = await app.inject({
      method: "PUT",
      url: `/api/characters/${created.id}`,
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { character: { ...created, hp: { ...created.hp, current: 8 } } },
    });
    expect(updateChar.statusCode).toBe(200);
    expect((updateChar.json() as { character: BaseCharacter }).character.hp.current).toBe(8);

    // 3. Register user B and verify isolation
    const regB = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "player2", password: "password2" },
    });
    const { token: tokenB } = regB.json() as { token: string };

    const listB = await app.inject({
      method: "GET",
      url: "/api/characters",
      headers: { authorization: `Bearer ${tokenB}` },
    });
    expect(listB.statusCode).toBe(200);
    expect((listB.json() as { characters: BaseCharacter[] }).characters).toHaveLength(0);

    // User B cannot update or delete user A's character
    const forbiddenUpdate = await app.inject({
      method: "PUT",
      url: `/api/characters/${created.id}`,
      headers: { authorization: `Bearer ${tokenB}` },
      payload: { character: { ...created, name: "Hacked" } },
    });
    expect(forbiddenUpdate.statusCode).toBe(404);

    const forbiddenDelete = await app.inject({
      method: "DELETE",
      url: `/api/characters/${created.id}`,
      headers: { authorization: `Bearer ${tokenB}` },
    });
    expect(forbiddenDelete.statusCode).toBe(404);

    // User A can delete their own character
    const delA = await app.inject({
      method: "DELETE",
      url: `/api/characters/${created.id}`,
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(delA.statusCode).toBe(204);

    // Logout invalidates token
    await app.inject({
      method: "POST",
      url: "/api/auth/logout",
      headers: { authorization: `Bearer ${tokenA}` },
    });
    const afterLogout = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(afterLogout.statusCode).toBe(401);

    await app.close();
  });
});
