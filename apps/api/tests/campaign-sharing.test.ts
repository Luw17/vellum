import { describe, expect, it } from "vitest";
import { buildServer } from "../src/server.js";

describe("Campaign Shared Sheets, Ownership Transfer & Campaign Notes", () => {
  it("enforces GM read-only visibility, public sheets, owner-only transfer, and private/public campaign notes", async () => {
    const app = buildServer({ persistPath: null, logger: false });

    const registerUser = async (username: string, displayName: string) => {
      const res = await app.inject({
        method: "POST",
        url: "/api/auth/register",
        payload: { username, displayName, password: "password123" },
      });
      expect(res.statusCode).toBe(201);
      return res.json() as { token: string; user: { id: string; username: string } };
    };

    const gm1 = await registerUser("mestre1", "Mestre Um");
    const gm2 = await registerUser("mestre2", "Mestre Dois");
    const playerA = await registerUser("jogadora", "Jogador A");
    const playerB = await registerUser("jogadorb", "Jogador B");

    const authHeader = (token: string) => ({ authorization: `Bearer ${token}` });

    // 1. GM1 creates campaign; GM2, PlayerA, PlayerB join; GM2 promoted to GM
    const campRes = await app.inject({
      method: "POST",
      url: "/api/campaigns",
      headers: authHeader(gm1.token),
      payload: { name: "Mesa Compartilhada" },
    });
    expect(campRes.statusCode).toBe(201);
    const campaign = campRes.json().campaign as { id: string; joinCode: string };

    for (const u of [gm2, playerA, playerB]) {
      const joinRes = await app.inject({
        method: "POST",
        url: "/api/campaigns/join",
        headers: authHeader(u.token),
        payload: { code: campaign.joinCode },
      });
      expect(joinRes.statusCode).toBe(200);
    }

    const promoteRes = await app.inject({
      method: "PATCH",
      url: `/api/campaigns/${campaign.id}`,
      headers: authHeader(gm1.token),
      payload: { updateMember: { userId: gm2.user.id, role: "gm" } },
    });
    expect(promoteRes.statusCode).toBe(200);

    // 2. Create characters: GM1 (private), GM2 (public), PlayerA (private), PlayerB (public)
    const createChar = async (token: string, name: string, visibility?: "private" | "campaign") => {
      const res = await app.inject({
        method: "POST",
        url: "/api/characters",
        headers: authHeader(token),
        payload: { campaignId: campaign.id, name, template: "blank" },
      });
      expect(res.statusCode).toBe(201);
      const char = res.json().character as { id: string; name: string; visibility?: string };
      if (visibility) {
        const upd = await app.inject({
          method: "PUT",
          url: `/api/characters/${char.id}`,
          headers: authHeader(token),
          payload: { character: { ...char, visibility } },
        });
        expect(upd.statusCode).toBe(200);
        return upd.json().character as { id: string; name: string; visibility?: string };
      }
      return char;
    };

    const gm1Char = await createChar(gm1.token, "NPC Secreto GM1");
    const gm2Char = await createChar(gm2.token, "Aliado Público GM2", "campaign");
    const playerAChar = await createChar(playerA.token, "Tanya Privada");
    const playerBChar = await createChar(playerB.token, "Bardo Público", "campaign");

    // 3. GM1 and GM2 both see ALL 4 characters, with read-only on non-owned ones
    const gm1List = await app.inject({
      method: "GET",
      url: `/api/campaigns/${campaign.id}/characters`,
      headers: authHeader(gm1.token),
    });
    expect(gm1List.statusCode).toBe(200);
    const gm1Chars = gm1List.json().characters as Array<{
      id: string;
      isOwner: boolean;
      isReadOnly: boolean;
    }>;
    expect(gm1Chars).toHaveLength(4);
    expect(gm1Chars.find((c) => c.id === gm1Char.id)?.isReadOnly).toBe(false);
    expect(gm1Chars.find((c) => c.id === gm2Char.id)?.isReadOnly).toBe(true);
    expect(gm1Chars.find((c) => c.id === playerAChar.id)?.isReadOnly).toBe(true);

    // GM1 can inspect GM2's and PlayerA's sheets in read-only mode
    const inspectA = await app.inject({
      method: "GET",
      url: `/api/campaigns/${campaign.id}/characters/${playerAChar.id}`,
      headers: authHeader(gm1.token),
    });
    expect(inspectA.statusCode).toBe(200);
    expect(inspectA.json().isReadOnly).toBe(true);

    // GM1 CANNOT edit PlayerA's sheet
    const forbiddenEdit = await app.inject({
      method: "PUT",
      url: `/api/characters/${playerAChar.id}`,
      headers: authHeader(gm1.token),
      payload: { character: { ...playerAChar, name: "Hackeado" } },
    });
    expect(forbiddenEdit.statusCode).toBe(404);

    // 4. PlayerA sees only own sheet + public sheets (GM2 public + PlayerB public), NOT GM1 private
    const playerAList = await app.inject({
      method: "GET",
      url: `/api/campaigns/${campaign.id}/characters`,
      headers: authHeader(playerA.token),
    });
    expect(playerAList.statusCode).toBe(200);
    const playerAChars = playerAList.json().characters as Array<{ id: string }>;
    const playerAIds = playerAChars.map((c) => c.id).sort();
    expect(playerAIds).toEqual([gm2Char.id, playerAChar.id, playerBChar.id].sort());

    // PlayerA cannot inspect GM1's private sheet
    const blockedInspect = await app.inject({
      method: "GET",
      url: `/api/campaigns/${campaign.id}/characters/${gm1Char.id}`,
      headers: authHeader(playerA.token),
    });
    expect(blockedInspect.statusCode).toBe(403);

    // 5. Ownership Transfer: GM1 creates a sheet for PlayerB and transfers it (only current owner can transfer)
    const draftForB = await createChar(gm1.token, "Ficha Pronta para B");

    // GM2 (not owner) cannot transfer GM1's sheet
    const badTransfer = await app.inject({
      method: "POST",
      url: `/api/characters/${draftForB.id}/transfer`,
      headers: authHeader(gm2.token),
      payload: { targetUserId: playerB.user.id },
    });
    expect(badTransfer.statusCode).toBe(403);

    // GM1 (owner) transfers to PlayerB
    const okTransfer = await app.inject({
      method: "POST",
      url: `/api/characters/${draftForB.id}/transfer`,
      headers: authHeader(gm1.token),
      payload: { targetUsername: "jogadorb" },
    });
    expect(okTransfer.statusCode).toBe(200);
    expect(okTransfer.json().newOwner.id).toBe(playerB.user.id);

    // PlayerB now owns and can edit it; GM1 can no longer edit it
    const bEdit = await app.inject({
      method: "PUT",
      url: `/api/characters/${draftForB.id}`,
      headers: authHeader(playerB.token),
      payload: { character: { ...draftForB, name: "Ficha do B Editada" } },
    });
    expect(bEdit.statusCode).toBe(200);

    const gm1EditAfterTransfer = await app.inject({
      method: "PUT",
      url: `/api/characters/${draftForB.id}`,
      headers: authHeader(gm1.token),
      payload: { character: { ...draftForB, name: "Tentativa GM1" } },
    });
    expect(gm1EditAfterTransfer.statusCode).toBe(404);

    // 6. Campaign Notes: private by default (even GM cannot see PlayerA's private note)
    const pNoteRes = await app.inject({
      method: "POST",
      url: `/api/campaigns/${campaign.id}/notes`,
      headers: authHeader(playerA.token),
      payload: {
        title: "Segredo da Tanya",
        category: "lore",
        content: "Plano secreto só meu.",
      },
    });
    expect(pNoteRes.statusCode).toBe(201);
    const pNote = pNoteRes.json().note as { id: string; visibility: string };
    expect(pNote.visibility).toBe("private");

    // GM1 creates a public note
    const gmNoteRes = await app.inject({
      method: "POST",
      url: `/api/campaigns/${campaign.id}/notes`,
      headers: authHeader(gm1.token),
      payload: {
        title: "Resumo da Sessão 1",
        category: "session",
        content: "O grupo chegou à taverna.",
        visibility: "public",
      },
    });
    expect(gmNoteRes.statusCode).toBe(201);
    const gmNote = gmNoteRes.json().note as { id: string };

    // GM1 does NOT see PlayerA's private note
    const gmNotesBefore = await app.inject({
      method: "GET",
      url: `/api/campaigns/${campaign.id}/notes`,
      headers: authHeader(gm1.token),
    });
    expect(gmNotesBefore.statusCode).toBe(200);
    expect((gmNotesBefore.json().notes as Array<{ id: string }>).map((n) => n.id)).toEqual([
      gmNote.id,
    ]);

    // PlayerA makes their note public -> now GM1 and PlayerB can read it, but cannot edit/delete it
    const publishRes = await app.inject({
      method: "PATCH",
      url: `/api/campaigns/${campaign.id}/notes/${pNote.id}`,
      headers: authHeader(playerA.token),
      payload: { visibility: "public" },
    });
    expect(publishRes.statusCode).toBe(200);

    const playerBNotes = await app.inject({
      method: "GET",
      url: `/api/campaigns/${campaign.id}/notes`,
      headers: authHeader(playerB.token),
    });
    expect((playerBNotes.json().notes as Array<{ id: string }>).map((n) => n.id).sort()).toEqual(
      [gmNote.id, pNote.id].sort(),
    );

    const gmEditPlayerNote = await app.inject({
      method: "PATCH",
      url: `/api/campaigns/${campaign.id}/notes/${pNote.id}`,
      headers: authHeader(gm1.token),
      payload: { title: "Editado pelo GM" },
    });
    expect(gmEditPlayerNote.statusCode).toBe(403);
  });
});
