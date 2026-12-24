import type { CatalogItem } from "@vellum/core";
import { describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

describe("Global Items Database (/api/items)", () => {
  it("lists standard D&D 5e armors and shares custom armors created by any user across all accounts", async () => {
    const app = buildServer({ persistPath: null, logger: false });

    // 1. Standard D&D 5e armors, shields, accessories, and gear are immediately available
    const armorsRes = await app.inject({ method: "GET", url: "/api/items?category=armor" });
    expect(armorsRes.statusCode).toBe(200);
    expect((armorsRes.json() as { items: CatalogItem[] }).items.length).toBe(12);

    const shieldsRes = await app.inject({ method: "GET", url: "/api/items?category=shield" });
    expect((shieldsRes.json() as { items: CatalogItem[] }).items.length).toBe(5);

    const accessoriesRes = await app.inject({
      method: "GET",
      url: "/api/items?category=accessory",
    });
    expect((accessoriesRes.json() as { items: CatalogItem[] }).items.length).toBeGreaterThanOrEqual(
      10,
    );

    const gearRes = await app.inject({ method: "GET", url: "/api/items?category=gear" });
    expect((gearRes.json() as { items: CatalogItem[] }).items.length).toBeGreaterThanOrEqual(5);

    // Filter by medium armor
    const medRes = await app.inject({ method: "GET", url: "/api/items?armorType=medium" });
    const medItems = (medRes.json() as { items: CatalogItem[] }).items;
    expect(medItems.every((i) => i.armor?.armorType === "medium")).toBe(true);
    expect(medItems.length).toBe(5);

    // 2. User A creates a custom armor with optional image and custom DEX cap
    const regA = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "mestre_luw", password: "secret" },
    });
    const { token: tokenA } = regA.json() as { token: string };

    const createRes = await app.inject({
      method: "POST",
      url: "/api/items",
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        name: "Couraça Élfica de Mithral +1",
        category: "armor",
        tags: ["elfica", "mithral", "magica"],
        description: "Leve como seda, permite até +3 de Destreza sem desvantagem em Furtividade.",
        imageUrl: "https://example.com/mithral-armor.png",
        weightKg: 8,
        costGp: 1200,
        armor: {
          armorType: "medium",
          baseAc: 14,
          dexBonusCap: 3,
          stealthDisadvantage: false,
          magicBonus: 1,
        },
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = (createRes.json() as { item: CatalogItem }).item;
    expect(created.createdBy).toBe("mestre_luw");
    expect(created.imageUrl).toBe("https://example.com/mithral-armor.png");
    expect(created.tags).toContain("armor:medium");
    expect(created.tags).toContain("mithral");

    // 3. Another user (User B) can immediately see and use the custom armor from the global DB
    const searchRes = await app.inject({ method: "GET", url: "/api/items?q=mithral" });
    const found = (searchRes.json() as { items: CatalogItem[] }).items;
    expect(found).toHaveLength(1);
    expect(found[0]?.id).toBe(created.id);

    // 4. Another user cannot delete User A's item, and nobody can delete system D&D 5e items
    const regB = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "outro_jogador", password: "secret" },
    });
    const { token: tokenB } = regB.json() as { token: string };

    const delForbidden = await app.inject({
      method: "DELETE",
      url: `/api/items/${created.id}`,
      headers: { authorization: `Bearer ${tokenB}` },
    });
    expect(delForbidden.statusCode).toBe(403);

    const delSystem = await app.inject({
      method: "DELETE",
      url: "/api/items/dnd5e-armor-plate",
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(delSystem.statusCode).toBe(403);

    // Creator can delete their custom item
    const delOwn = await app.inject({
      method: "DELETE",
      url: `/api/items/${created.id}`,
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(delOwn.statusCode).toBe(204);

    await app.close();
  });
});
