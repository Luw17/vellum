import type {
  BaseCharacter,
  ClassDefinition,
  CombatState,
  Effect,
  RollResult,
  Ruleset,
} from "@vellum/core";
import { z } from "zod";

export type ParticipantRole = "player" | "gm";

export interface RoomParticipant {
  clientId: string;
  name: string;
  role: ParticipantRole;
  characterId?: string;
  online: boolean;
}

export interface RoomFeedEvent {
  id: string;
  timestamp: string;
  kind: "roll" | "chat" | "system";
  senderName: string;
  senderRole: ParticipantRole;
  hidden?: boolean;
  title?: string;
  subtitle?: string;
  message?: string;
  result?: RollResult;
}

export interface RoomState {
  code: string;
  name: string;
  createdAt: string;
  characters: Record<string, BaseCharacter>;
  npcIds: string[];
  ruleset?: Ruleset;
  classCatalog: Record<string, ClassDefinition>;
  combat: CombatState;
  feed: RoomFeedEvent[];
}

const situationalSchema = z
  .object({
    formula: z.string().max(100).optional(),
    advantage: z.enum(["normal", "advantage", "disadvantage"]).optional(),
  })
  .optional();

export const clientMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("sync_character"),
    character: z.record(z.unknown()),
  }),
  z.object({
    type: z.literal("update_hp"),
    characterId: z.string().min(1),
    current: z.number().int().min(0),
    temp: z.number().int().min(0),
  }),
  z.object({
    type: z.literal("chat_message"),
    message: z.string().trim().min(1).max(500),
  }),
  z.object({
    type: z.literal("roll_request"),
    characterId: z.string().optional(),
    kind: z.enum([
      "action_attack",
      "action_damage",
      "spell_attack",
      "spell_damage",
      "tool",
      "skill",
      "save",
      "attribute",
      "initiative",
      "formula",
    ]),
    targetId: z.string().optional(),
    expression: z.string().max(200).optional(),
    castLevel: z.number().int().min(0).max(9).optional(),
    useProficiency: z.boolean().optional(),
    addProficiencyToDamage: z.boolean().optional(),
    attributeOverride: z.string().max(20).optional(),
    title: z.string().max(80).optional(),
    subtitle: z.string().max(80).optional(),
    isCritical: z.boolean().optional(),
    criticalDiceMultiplier: z.number().int().min(1).max(5).optional(),
    maximizeDice: z.boolean().optional(),
    hidden: z.boolean().optional(),
    damageTypeOverride: z.string().max(40).optional(),
    extraDamageParts: z
      .array(
        z.object({
          formula: z.string().max(100),
          damageType: z.string().max(40),
          label: z.string().max(60).optional(),
        }),
      )
      .optional(),
    situational: situationalSchema,
  }),
  z.object({
    type: z.literal("gm_toggle_effect"),
    characterId: z.string().min(1),
    effectId: z.string().min(1),
  }),
  z.object({
    type: z.literal("gm_add_effect"),
    characterId: z.string().min(1),
    effect: z.record(z.unknown()),
  }),
  z.object({
    type: z.literal("gm_remove_effect"),
    characterId: z.string().min(1),
    effectId: z.string().min(1),
  }),
  z.object({
    type: z.literal("gm_start_combat"),
  }),
  z.object({
    type: z.literal("gm_end_combat"),
  }),
  z.object({
    type: z.literal("gm_next_turn"),
  }),
  z.object({
    type: z.literal("gm_set_initiative"),
    characterId: z.string().min(1),
    initiative: z.number().int(),
  }),
  z.object({
    type: z.literal("gm_roll_initiative_for"),
    characterId: z.string().min(1),
  }),
  z.object({
    type: z.literal("gm_spawn_npc"),
    templateId: z.string().optional(),
    name: z.string().trim().min(1).max(60).optional(),
    hp: z.number().int().min(1).max(9999).optional(),
    ac: z.number().int().min(1).max(50).optional(),
    initiativeBonus: z.number().int().min(-10).max(30).optional(),
    manualInitiative: z.number().int().min(-20).max(100).optional(),
    resistances: z.array(z.string()).optional(),
    immunities: z.array(z.string()).optional(),
    vulnerabilities: z.array(z.string()).optional(),
    attacks: z
      .array(
        z.object({
          id: z.string().optional(),
          name: z.string().min(1).max(80),
          attackBonus: z.number().int(),
          damageFormula: z.string().min(1).max(100),
          damageType: z.string().min(1).max(40),
        }),
      )
      .optional(),
  }),
  z.object({
    type: z.literal("gm_remove_npc"),
    characterId: z.string().min(1),
  }),
  z.object({
    type: z.literal("gm_remove_character"),
    characterId: z.string().min(1),
  }),
  z.object({
    type: z.literal("gm_prune_inactive_characters"),
  }),
  z.object({
    type: z.literal("ping"),
  }),
  z.object({
    type: z.literal("gm_apply_damage"),
    characterId: z.string().min(1),
    amount: z.number().int().min(0).max(9999),
    damageType: z.string().trim().min(1).max(40),
  }),
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;

export type InvalidateScope =
  | "notes"
  | "campaign"
  | "characters"
  | "items"
  | "spells"
  | "classes"
  | "races"
  | "feats"
  | "monsters";

export type ServerMessage =
  | {
      type: "room_snapshot";
      room: {
        code: string;
        name: string;
        characters: Record<string, BaseCharacter>;
        npcIds: string[];
        classCatalog: Record<string, ClassDefinition>;
        combat: CombatState;
        feed: RoomFeedEvent[];
      };
      participants: RoomParticipant[];
    }
  | {
      type: "combat_updated";
      combat: CombatState;
    }
  | {
      type: "character_removed";
      characterId: string;
    }
  | {
      type: "presence_update";
      participants: RoomParticipant[];
    }
  | {
      type: "character_updated";
      character: BaseCharacter;
    }
  | {
      type: "character_hp_delta";
      characterId: string;
      current: number;
      temp: number;
    }
  | {
      type: "feed_event";
      event: RoomFeedEvent;
    }
  | {
      type: "invalidate";
      scope: InvalidateScope;
    }
  | {
      type: "pong";
    }
  | {
      type: "error";
      message: string;
    };

export type EffectPayload = Effect;
