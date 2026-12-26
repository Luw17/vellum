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

    // 2. initialize, resources & tools/list
    const initRes = await mcpCall("initialize");
    expect(initRes.statusCode).toBe(200);
    expect(initRes.json().result.serverInfo.name).toBe("vellum-mcp");
    expect(initRes.json().result.instructions).toContain("get_mcp_guide");
    expect(initRes.json().result.capabilities.resources).toBeDefined();

    const resourcesRes = await mcpCall("resources/list");
    expect(resourcesRes.statusCode).toBe(200);
    expect(resourcesRes.json().result.resources[0].uri).toBe("vellum://docs/mcp-guide");

    const readGuideRes = await mcpCall("resources/read", { uri: "vellum://docs/mcp-guide" });
    expect(readGuideRes.statusCode).toBe(200);
    expect(readGuideRes.json().result.contents[0].text).toContain("Vellum MCP");

    const promptsRes = await mcpCall("prompts/list");
    expect(promptsRes.statusCode).toBe(200);
    expect(promptsRes.json().result.prompts[0].name).toBe("vellum-onboarding");

    const getPromptRes = await mcpCall("prompts/get", { name: "vellum-onboarding" });
    expect(getPromptRes.statusCode).toBe(200);
    expect(getPromptRes.json().result.messages[0].content.text).toContain("effectModifierFormula");

    const guideToolRes = await mcpCall("tools/call", { name: "get_mcp_guide", arguments: {} });
    expect(guideToolRes.statusCode).toBe(200);
    expect(guideToolRes.json().result.content[0].text).toContain("catalogSource");

    const publicGuideRes = await app.inject({ method: "GET", url: "/mcp/guide" });
    expect(publicGuideRes.statusCode).toBe(200);
    expect(publicGuideRes.body).toContain("Vellum MCP");

    const toolsRes = await mcpCall("tools/list");
    expect(toolsRes.statusCode).toBe(200);
    const toolNames = (toolsRes.json().result.tools as Array<{ name: string }>).map((t) => t.name);
    expect(toolNames).toContain("get_mcp_guide");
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

    // 4b. Test full catalog & inventory/resource/companion/note MCP tools
    const clsRes = await mcpCall("tools/call", {
      name: "create_catalog_class",
      arguments: { name: "Alquimista Teste", hitDie: 8, savingThrowProficiencies: ["dex", "int"] },
    });
    expect(clsRes.statusCode).toBe(200);
    const createdClsId = JSON.parse(clsRes.json().result.content[0].text).classDef.id as string;
    expect(JSON.parse(clsRes.json().result.content[0].text).classDef.name).toBe("Alquimista Teste");

    const updClsRes = await mcpCall("tools/call", {
      name: "update_catalog_class",
      arguments: {
        classId: createdClsId,
        patch: {
          name: "Alquimista Atualizado",
          classDice: [{ id: "bomba", name: "Dado de Bomba", defaultDie: "1d6" }],
        },
      },
    });
    expect(updClsRes.statusCode).toBe(200);
    expect(JSON.parse(updClsRes.json().result.content[0].text).classDef.name).toBe(
      "Alquimista Atualizado",
    );

    const delClsRes = await mcpCall("tools/call", {
      name: "delete_catalog_class",
      arguments: { classId: createdClsId },
    });
    expect(delClsRes.statusCode).toBe(200);
    expect(JSON.parse(delClsRes.json().result.content[0].text).status).toBe("deleted");

    // 4c. Test custom monster CRUD via MCP
    const monRes = await mcpCall("tools/call", {
      name: "create_catalog_monster",
      arguments: {
        name: "Guarda Imperial",
        hpMax: 52,
        ac: 16,
        initiativeBonus: 2,
        resistances: ["fire"],
        attacks: [
          { name: "Alabarda", attackBonus: 6, damageFormula: "1d10 + 4", damageType: "slashing" },
        ],
      },
    });
    expect(monRes.statusCode).toBe(200);
    const createdMonId = JSON.parse(monRes.json().result.content[0].text).monster.id as string;
    expect(JSON.parse(monRes.json().result.content[0].text).monster.name).toBe("Guarda Imperial");

    const delMonRes = await mcpCall("tools/call", {
      name: "delete_catalog_monster",
      arguments: { monsterId: createdMonId },
    });
    expect(delMonRes.statusCode).toBe(200);
    expect(JSON.parse(delMonRes.json().result.content[0].text).status).toBe("deleted");

    const itemRes = await mcpCall("tools/call", {
      name: "create_catalog_item",
      arguments: {
        name: "Rifle Arcano",
        category: "weapon",
        rarity: "rare",
        requiresAttunement: true,
        weapon: {
          weaponCategory: "martial_ranged",
          damageFormula: "1d8",
          damageType: "piercing",
          properties: ["ammunition"],
          magicBonus: 2,
        },
      },
    });
    expect(itemRes.statusCode).toBe(200);
    expect(JSON.parse(itemRes.json().result.content[0].text).item.name).toBe("Rifle Arcano");

    const invRes = await mcpCall("tools/call", {
      name: "add_inventory_item",
      arguments: {
        characterId: createdPayload.character.id,
        item: {
          name: "Bomba de Fogo",
          quantity: 10,
          category: "bomb",
          rollFormula: "3d6 + @int.mod",
        },
      },
    });
    expect(invRes.statusCode).toBe(200);

    const curRes = await mcpCall("tools/call", {
      name: "update_currency",
      arguments: { characterId: createdPayload.character.id, currency: { gp: 500, pp: 2 } },
    });
    expect(curRes.statusCode).toBe(200);
    expect(JSON.parse(curRes.json().result.content[0].text).currency.gp).toBe(500);

    const resCall = await mcpCall("tools/call", {
      name: "add_resource",
      arguments: {
        characterId: createdPayload.character.id,
        resource: {
          name: "Orbe de Sangue",
          current: 3,
          maxFormula: "3",
          resetOn: "long_rest",
          dawnRollFormula: "1d3",
        },
      },
    });
    expect(resCall.statusCode).toBe(200);

    const petRes = await mcpCall("tools/call", {
      name: "add_companion",
      arguments: {
        characterId: createdPayload.character.id,
        companion: { name: "Filo", kind: "Montaria", status: "active" },
      },
    });
    expect(petRes.statusCode).toBe(200);

    const noteRes = await mcpCall("tools/call", {
      name: "add_note",
      arguments: {
        characterId: createdPayload.character.id,
        note: { title: "Guia de Combate", category: "combat", content: "Abrir com furtividade." },
      },
    });
    expect(noteRes.statusCode).toBe(200);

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
