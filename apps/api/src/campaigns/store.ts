import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  type Campaign,
  type CampaignPermissions,
  type CampaignSettings,
  type ClassDefinition,
  DND5E_BASE_RULESET,
  STARTER_CLASS_CATALOG,
  type SkillDefinition,
} from "@vellum/core";
import type { PublicUser } from "../auth/store.js";
import type { RoomStore } from "../rooms/store.js";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateJoinCode(existing: Set<string>): string {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    let code = "";
    for (let i = 0; i < 6; i += 1) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)] ?? "A";
    }
    if (!existing.has(code)) return code;
  }
  return `CP${Date.now().toString(36).toUpperCase().slice(-4)}`;
}

export interface CreateCampaignInput {
  name: string;
  description?: string;
  settings?: Partial<CampaignSettings>;
}

export const GM_DEFAULT_PERMISSIONS: CampaignPermissions = {
  manageRules: true,
  manageCombat: true,
  manageBuffs: true,
  hiddenRolls: true,
};

export const PLAYER_DEFAULT_PERMISSIONS: CampaignPermissions = {
  manageRules: false,
  manageCombat: false,
  manageBuffs: false,
  hiddenRolls: false,
};

export interface PatchCampaignInput {
  name?: string;
  description?: string;
  settings?: Partial<CampaignSettings>;
  addSkill?: SkillDefinition;
  removeSkillId?: string;
  addDamageType?: string;
  upsertClass?: ClassDefinition;
  updateMember?: {
    userId: string;
    role?: "gm" | "player";
    permissions?: Partial<CampaignPermissions>;
  };
  removeMemberUserId?: string;
  transferOwnerToUserId?: string;
  keepManageRules?: boolean;
}

export class CampaignStore {
  private campaigns = new Map<string, Campaign>();
  private joinCodeIndex = new Map<string, string>();
  private persistPath: string | null;

  constructor(
    private readonly roomStore: RoomStore,
    persistPath: string | null = null,
  ) {
    this.persistPath = persistPath;
    if (persistPath) {
      this.loadFromDisk(persistPath);
    }
  }

  private loadFromDisk(path: string): void {
    try {
      const raw = readFileSync(path, "utf-8");
      const parsed = JSON.parse(raw) as Record<string, Campaign>;
      let migrated = false;
      for (const camp of Object.values(parsed)) {
        const settingsAny = camp.settings as {
          extraSkills?: Array<{
            id?: string;
            name?: string;
            defaultAttribute?: string;
            ability?: string;
          }>;
        };
        if (Array.isArray(settingsAny.extraSkills)) {
          for (const sk of settingsAny.extraSkills) {
            if (sk?.id && !camp.ruleset.skills.some((s) => s.id === sk.id)) {
              camp.ruleset.skills.push({
                id: sk.id,
                name: sk.name || sk.id,
                defaultAttribute: (sk.defaultAttribute ?? sk.ability ?? "cha").toLowerCase(),
              });
            }
          }
          settingsAny.extraSkills = undefined;
          migrated = true;
        }
        this.campaigns.set(camp.id, camp);
        this.joinCodeIndex.set(camp.joinCode, camp.id);
        // Ensure linked session room exists in roomStore
        if (!this.roomStore.getRoom(camp.sessionRoomCode)) {
          const room = this.roomStore.createRoom(camp.name, camp.sessionRoomCode);
          room.ruleset = camp.ruleset;
          room.classCatalog = camp.classCatalog;
          this.roomStore.save();
        }
      }
      if (migrated) {
        this.flush();
      }
    } catch {
      // First run: no campaigns persisted yet
    }
  }

  private flush(): void {
    if (!this.persistPath) return;
    try {
      mkdirSync(dirname(this.persistPath), { recursive: true });
      const data = Object.fromEntries(this.campaigns.entries());
      const tmp = `${this.persistPath}.tmp`;
      writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
      renameSync(tmp, this.persistPath);
    } catch (err) {
      console.error("[CampaignStore] Failed to persist campaigns:", err);
    }
  }

  listForUser(userId: string): Campaign[] {
    return Array.from(this.campaigns.values())
      .filter((c) => c.members.some((m) => m.userId === userId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  get(campaignId: string): Campaign | undefined {
    return this.campaigns.get(campaignId);
  }

  isMember(campaignId: string, userId: string): boolean {
    const camp = this.campaigns.get(campaignId);
    return Boolean(camp?.members.some((m) => m.userId === userId));
  }

  isGm(campaignId: string, userId: string): boolean {
    const camp = this.campaigns.get(campaignId);
    const member = camp?.members.find((m) => m.userId === userId);
    return Boolean(member && (member.role === "gm" || member.permissions?.manageRules));
  }

  canManageMembers(campaignId: string, userId: string): boolean {
    const camp = this.campaigns.get(campaignId);
    if (!camp) return false;
    if (camp.ownerUserId === userId) return true;
    return Boolean(camp.members.some((m) => m.userId === userId && m.role === "gm"));
  }

  create(owner: PublicUser, input: CreateCampaignInput): Campaign {
    const id = `camp-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
    const joinCode = generateJoinCode(new Set(this.joinCodeIndex.keys()));
    const ruleset = structuredClone(DND5E_BASE_RULESET);
    const proficiencyMode = input.settings?.proficiencyMode ?? "total_level";
    ruleset.proficiencyBonusFormula =
      proficiencyMode === "highest_class"
        ? "ceil(@maxClassLevel / 4) + 1"
        : DND5E_BASE_RULESET.proficiencyBonusFormula;
    const classCatalog = structuredClone(STARTER_CLASS_CATALOG);

    // Create the dedicated Session Room linked to this Campaign
    const room = this.roomStore.createRoom(input.name.trim() || `Campanha ${joinCode}`);
    room.ruleset = ruleset;
    room.classCatalog = classCatalog;
    this.roomStore.save();

    const campaign: Campaign = {
      id,
      name: input.name.trim() || `Campanha ${joinCode}`,
      description: input.description?.trim() || undefined,
      joinCode,
      ownerUserId: owner.id,
      members: [
        {
          userId: owner.id,
          username: owner.username,
          displayName: owner.displayName,
          role: "gm",
          permissions: { ...GM_DEFAULT_PERMISSIONS },
          joinedAt: new Date().toISOString(),
        },
      ],
      settings: {
        defaultMaxAttunements: input.settings?.defaultMaxAttunements ?? 3,
        useXp: input.settings?.useXp ?? true,
        proficiencyMode,
      },
      ruleset,
      classCatalog,
      sessionRoomCode: room.code,
      createdAt: new Date().toISOString(),
    };

    this.campaigns.set(id, campaign);
    this.joinCodeIndex.set(joinCode, id);
    this.flush();
    return campaign;
  }

  joinByCode(codeRaw: string, user: PublicUser): Campaign | null {
    const code = codeRaw.trim().toUpperCase();
    const id = this.joinCodeIndex.get(code);
    if (!id) return null;
    const camp = this.campaigns.get(id);
    if (!camp) return null;

    if (!camp.members.some((m) => m.userId === user.id)) {
      camp.members.push({
        userId: user.id,
        username: user.username,
        displayName: user.displayName,
        role: "player",
        permissions: { ...PLAYER_DEFAULT_PERMISSIONS },
        joinedAt: new Date().toISOString(),
      });
      this.flush();
    }
    return camp;
  }

  patch(
    campaignId: string,
    requesterUserId: string,
    input: PatchCampaignInput,
  ): { campaign: Campaign } | { error: "not_found" | "forbidden" } {
    const camp = this.campaigns.get(campaignId);
    if (!camp) return { error: "not_found" };
    if (!this.isGm(campaignId, requesterUserId)) return { error: "forbidden" };

    if (input.name?.trim()) {
      camp.name = input.name.trim();
    }
    if (input.description !== undefined) {
      camp.description = input.description.trim() || undefined;
    }
    if (input.settings) {
      camp.settings = {
        ...camp.settings,
        ...input.settings,
      };
      const extraFromSettings = (
        input.settings as {
          extraSkills?: Array<{
            id: string;
            name?: string;
            defaultAttribute?: string;
            ability?: string;
          }>;
        }
      ).extraSkills;
      if (Array.isArray(extraFromSettings)) {
        for (const sk of extraFromSettings) {
          if (sk?.id && !camp.ruleset.skills.some((s) => s.id === sk.id)) {
            camp.ruleset.skills.push({
              id: sk.id,
              name: sk.name || sk.id,
              defaultAttribute: (sk.defaultAttribute ?? sk.ability ?? "cha").toLowerCase(),
            });
          }
        }
        (camp.settings as { extraSkills?: unknown }).extraSkills = undefined;
      }
      if (input.settings.proficiencyMode) {
        camp.ruleset.proficiencyBonusFormula =
          input.settings.proficiencyMode === "highest_class"
            ? "ceil(@maxClassLevel / 4) + 1"
            : DND5E_BASE_RULESET.proficiencyBonusFormula;
      }
    }
    if (input.addSkill) {
      const normalizedSkill = {
        ...input.addSkill,
        defaultAttribute: input.addSkill.defaultAttribute.toLowerCase(),
      };
      const exists = camp.ruleset.skills.some((s) => s.id === normalizedSkill.id);
      if (!exists) {
        camp.ruleset.skills.push(normalizedSkill);
      }
    }
    if (input.removeSkillId) {
      camp.ruleset.skills = camp.ruleset.skills.filter((s) => s.id !== input.removeSkillId);
      const settingsAny = camp.settings as { extraSkills?: Array<{ id?: string }> };
      if (Array.isArray(settingsAny.extraSkills)) {
        settingsAny.extraSkills = settingsAny.extraSkills.filter(
          (s) => s?.id !== input.removeSkillId,
        );
      }
    }
    if (input.addDamageType?.trim()) {
      const dt = input.addDamageType.trim().toLowerCase();
      if (!camp.ruleset.damageTypes.includes(dt)) {
        camp.ruleset.damageTypes.push(dt);
      }
    }
    if (input.upsertClass) {
      camp.classCatalog[input.upsertClass.id] = input.upsertClass;
    }

    if (input.updateMember) {
      if (!this.canManageMembers(campaignId, requesterUserId)) {
        return { error: "forbidden" };
      }
      const target = camp.members.find((m) => m.userId === input.updateMember?.userId);
      if (target && target.userId !== camp.ownerUserId) {
        if (input.updateMember.role) {
          target.role = input.updateMember.role;
          if (!input.updateMember.permissions) {
            target.permissions =
              input.updateMember.role === "gm"
                ? { ...GM_DEFAULT_PERMISSIONS }
                : { ...PLAYER_DEFAULT_PERMISSIONS };
          }
        }
        if (input.updateMember.permissions) {
          const basePerms =
            target.permissions ??
            (target.role === "gm" ? GM_DEFAULT_PERMISSIONS : PLAYER_DEFAULT_PERMISSIONS);
          target.permissions = {
            ...basePerms,
            ...input.updateMember.permissions,
          };
        }
      }
    }

    if (input.removeMemberUserId) {
      if (!this.canManageMembers(campaignId, requesterUserId)) {
        return { error: "forbidden" };
      }
      if (input.removeMemberUserId !== camp.ownerUserId) {
        camp.members = camp.members.filter((m) => m.userId !== input.removeMemberUserId);
      }
    }

    if (input.transferOwnerToUserId) {
      if (camp.ownerUserId !== requesterUserId) {
        return { error: "forbidden" };
      }
      const nextOwner = camp.members.find((m) => m.userId === input.transferOwnerToUserId);
      const prevOwner = camp.members.find((m) => m.userId === requesterUserId);
      if (nextOwner && nextOwner.userId !== camp.ownerUserId) {
        camp.ownerUserId = nextOwner.userId;
        nextOwner.role = "gm";
        nextOwner.permissions = { ...GM_DEFAULT_PERMISSIONS };
        if (prevOwner) {
          prevOwner.role = "player";
          prevOwner.permissions = {
            ...PLAYER_DEFAULT_PERMISSIONS,
            manageRules: Boolean(input.keepManageRules),
          };
        }
      }
    }

    // Keep linked session room ruleset & classCatalog in sync
    const room = this.roomStore.getRoom(camp.sessionRoomCode);
    if (room) {
      room.name = camp.name;
      room.ruleset = camp.ruleset;
      room.classCatalog = camp.classCatalog;
      this.roomStore.save();
    }

    this.flush();
    return { campaign: camp };
  }
}
