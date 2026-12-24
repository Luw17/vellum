import { describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

describe("Vellum MCP Server (/mcp) & Personal API Keys", () => {
  it("authenticates via API key, creates/updates characters via MCP tools, and respects key revocation", async () => {
    const app = buildServer({ persistPath: null, logger: false });

    // 1. Register user and generate an API key
    const reg = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "luw", displayName: "Luw", password: "secret123" },
    });
    const { token: sessionToken } = reg.json() as { token: string };

    const keyRes = await app.inject({
      method: "POST",
      url: "/api/auth/api-keys",
      headers: { authorization: `Bearer ${sessionToken}` },
      payload: { label: "Antigravity MCP" },
    });
    expect(keyRes.statusCode).toBe(201);
    const { apiKey, key } = keyRes.json() as {
      apiKey: { id: string; label: string; prefix: string };
      key: string;
    };
    expect(key.startsWith("vlm_")).toBe(true);

    const mcpCall = async (method: string, params?: Record<string, unknown>, authKey = key) => {
      return app.inject({
        method: "POST",
        url: "/mcp",
        headers: { authorization: `Bearer ${authKey}` },
        payload: { jsonrpc: "2.0", id: 1, method, params },
      });
    };

    // 2. initialize & tools/list
    const initRes = await mcpCall("initialize");
    expect(initRes.statusCode).toBe(200);
    expect(initRes.json().result.serverInfo.name).toBe("vellum-mcp");

    const toolsRes = await mcpCall("tools/list");
    expect(toolsRes.statusCode).toBe(200);
    const toolNames = (toolsRes.json().result.tools as Array<{ name: string }>).map((t) => t.name);
    expect(toolNames).toContain("create_character");
    expect(toolNames).toContain("add_effect");
    expect(toolNames).toContain("add_action");

    // 3. Create a multiclass character via MCP
    const createRes = await mcpCall("tools/call", {
      name: "create_character",
      arguments: {
        name: "Draven",
        classes: [
          { classId: "fighter", level: 3, subclassId: "champion" },
          { classId: "rogue", level: 2 },
        ],
        attributes: { str: 16, dex: 18, con: 14, int: 10, wis: 12, cha: 10 },
        skills: { stealth: "expertise", athletics: "proficient" },
        hpMax: 42,
      },
    });
    expect(createRes.statusCode).toBe(200);
    const createdPayload = JSON.parse(createRes.json().result.content[0].text) as {
      character: { id: string; name: string };
      effective: { level: number; skills: Record<string, { bonus: number }> };
    };
    expect(createdPayload.character.name).toBe("Draven");
    expect(createdPayload.effective.level).toBe(5);
    expect(createdPayload.effective.skills.stealth?.bonus).toBe(10); // +4 DEX + 6 expertise

    // 4. Add an action and a buff via MCP
    const actRes = await mcpCall("tools/call", {
      name: "add_action",
      arguments: {
        characterId: createdPayload.character.id,
        action: {
          name: "Espada Curta",
          kind: "attack",
          tags: ["weapon", "melee", "piercing"],
          attackBonusFormula: "@dex.mod + @pb",
          criticalThreshold: 19,
          damageFormula: "1d6 + @dex.mod",
          damageType: "piercing",
        },
      },
    });
    expect(actRes.statusCode).toBe(200);

    const effRes = await mcpCall("tools/call", {
      name: "add_effect",
      arguments: {
        characterId: createdPayload.character.id,
        effect: {
          name: "Manto Élfico",
          source: "mcp:item",
          enabled: true,
          duration: { type: "permanent" },
          modifiers: [{ target: "combat:ac", phase: "flat", formula: "2" }],
        },
      },
    });
    expect(effRes.statusCode).toBe(200);
    const effPayload = JSON.parse(effRes.json().result.content[0].text) as {
      effective: { combat: { ac: number } };
    };
    // Base AC 10 + 4 DEX + 1 Fighter Defense + 2 Manto Élfico = 17
    expect(effPayload.effective.combat.ac).toBe(17);

    // 5. Revoke API key -> MCP must reject with 401
    const revokeRes = await app.inject({
      method: "DELETE",
      url: `/api/auth/api-keys/${apiKey.id}`,
      headers: { authorization: `Bearer ${sessionToken}` },
    });
    expect(revokeRes.statusCode).toBe(204);

    const afterRevoke = await mcpCall("tools/list");
    expect(afterRevoke.statusCode).toBe(401);

    await app.close();
  });
});
