import type { BaseCharacter, Campaign } from "@vellum/core";
import { describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

describe("Campaigns, table rules, and linked sheets/sessions (/api/campaigns)", () => {
  it("creates campaign as GM, lets players join by code, propagates custom skills & settings, and filters sheets by campaign", async () => {
    const app = buildServer({ persistPath: null, logger: false });

    // Register GM and Player
    const regGm = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "mestre", displayName: "Mestre Luw", password: "secret" },
    });
    const { token: gmToken } = regGm.json() as { token: string };

    const regPlayer = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { username: "jogador1", displayName: "Rafael", password: "secret" },
    });
    const { token: playerToken } = regPlayer.json() as { token: string };

    // 1. GM creates a campaign
    const createCamp = await app.inject({
      method: "POST",
      url: "/api/campaigns",
      headers: { authorization: `Bearer ${gmToken}` },
      payload: {
        name: "Crônicas de Valoria",
        description: "Campanha de fantasia sombria",
        settings: { defaultMaxAttunements: 4, useXp: false },
      },
    });
    expect(createCamp.statusCode).toBe(201);
    const camp = (createCamp.json() as { campaign: Campaign }).campaign;
    expect(camp.joinCode).toHaveLength(6);
    expect(camp.sessionRoomCode).toHaveLength(6);
    expect(camp.settings).toEqual({
      defaultMaxAttunements: 4,
      useXp: false,
      proficiencyMode: "total_level",
    });

    // 2. Player joins using joinCode
    const joinRes = await app.inject({
      method: "POST",
      url: "/api/campaigns/join",
      headers: { authorization: `Bearer ${playerToken}` },
      payload: { code: camp.joinCode },
    });
    expect(joinRes.statusCode).toBe(200);
    expect((joinRes.json() as { campaign: Campaign }).campaign.members).toHaveLength(2);

    // 3. GM adds a custom skill ("Alquimia") and custom damage type ("verdadeiro")
    const patchRes = await app.inject({
      method: "PATCH",
      url: `/api/campaigns/${camp.id}`,
      headers: { authorization: `Bearer ${gmToken}` },
      payload: {
        addSkill: { id: "alchemy", name: "Alquimia", defaultAttribute: "int" },
        addDamageType: "verdadeiro",
      },
    });
    expect(patchRes.statusCode).toBe(200);
    const updatedCamp = (patchRes.json() as { campaign: Campaign }).campaign;
    expect(updatedCamp.ruleset.skills.some((s) => s.id === "alchemy")).toBe(true);
    expect(updatedCamp.ruleset.damageTypes).toContain("verdadeiro");

    // Player cannot modify campaign rules (403)
    const forbiddenPatch = await app.inject({
      method: "PATCH",
      url: `/api/campaigns/${camp.id}`,
      headers: { authorization: `Bearer ${playerToken}` },
      payload: { settings: { defaultMaxAttunements: 10 } },
    });
    expect(forbiddenPatch.statusCode).toBe(403);

    // GM promotes player to GM (or grants granular permission)
    const playerMember = updatedCamp.members.find((m) => m.username === "jogador1");
    expect(playerMember).toBeDefined();
    if (playerMember) {
      const promoteRes = await app.inject({
        method: "PATCH",
        url: `/api/campaigns/${camp.id}`,
        headers: { authorization: `Bearer ${gmToken}` },
        payload: {
          updateMember: {
            userId: playerMember.userId,
            role: "gm",
          },
        },
      });
      expect(promoteRes.statusCode).toBe(200);
      const promoted = (promoteRes.json() as { campaign: Campaign }).campaign.members.find(
        (m) => m.userId === playerMember.userId,
      );
      expect(promoted?.role).toBe("gm");
      expect(promoted?.permissions?.manageRules).toBe(true);

      // Non-owner GM cannot transfer ownership (403)
      const nonOwnerTransfer = await app.inject({
        method: "PATCH",
        url: `/api/campaigns/${camp.id}`,
        headers: { authorization: `Bearer ${playerToken}` },
        payload: { transferOwnerToUserId: playerMember.userId },
      });
      expect(nonOwnerTransfer.statusCode).toBe(403);

      // Current owner transfers ownership to playerMember and becomes a player (keeping manageRules only)
      const transferRes = await app.inject({
        method: "PATCH",
        url: `/api/campaigns/${camp.id}`,
        headers: { authorization: `Bearer ${gmToken}` },
        payload: {
          transferOwnerToUserId: playerMember.userId,
          keepManageRules: true,
        },
      });
      expect(transferRes.statusCode).toBe(200);
      const afterTransfer = (transferRes.json() as { campaign: Campaign }).campaign;
      expect(afterTransfer.ownerUserId).toBe(playerMember.userId);
      const newOwner = afterTransfer.members.find((m) => m.userId === playerMember.userId);
      const oldOwner = afterTransfer.members.find((m) => m.userId === camp.ownerUserId);
      expect(newOwner?.role).toBe("gm");
      expect(oldOwner?.role).toBe("player");
      expect(oldOwner?.permissions?.manageRules).toBe(true);
      expect(oldOwner?.permissions?.hiddenRolls).toBe(false);
      expect(oldOwner?.permissions?.manageCombat).toBe(false);
    }

    // 4. Player creates a character linked to this campaign
    const createChar = await app.inject({
      method: "POST",
      url: "/api/characters",
      headers: { authorization: `Bearer ${playerToken}` },
      payload: { campaignId: camp.id, name: "Aldric", template: "blank", classId: "fighter" },
    });
    expect(createChar.statusCode).toBe(201);
    const char = (createChar.json() as { character: BaseCharacter }).character;
    expect(char.campaignId).toBe(camp.id);

    // Filtering characters by campaignId returns only sheets from that campaign
    const filteredList = await app.inject({
      method: "GET",
      url: `/api/characters?campaignId=${camp.id}`,
      headers: { authorization: `Bearer ${playerToken}` },
    });
    expect((filteredList.json() as { characters: BaseCharacter[] }).characters).toHaveLength(1);

    const otherList = await app.inject({
      method: "GET",
      url: "/api/characters?campaignId=other-camp",
      headers: { authorization: `Bearer ${playerToken}` },
    });
    expect((otherList.json() as { characters: BaseCharacter[] }).characters).toHaveLength(0);

    await app.close();
  });
});
