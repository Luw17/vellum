import type { RollResult } from "@vellum/core";

export type MainTab =
  | "combat"
  | "sheet"
  | "equipment"
  | "spells"
  | "collections"
  | "buffs"
  | "table"
  | "gm";

export type ParticipantRole = "player" | "gm";

export interface RoomParticipant {
  clientId: string;
  name: string;
  role: ParticipantRole;
  characterId?: string;
  online: boolean;
}

export interface RollFeedEntry {
  id: string;
  timestamp: string;
  kind: "roll" | "chat" | "system";
  senderName?: string;
  senderRole?: ParticipantRole;
  hidden?: boolean;
  title?: string;
  subtitle?: string;
  message?: string;
  result?: RollResult;
}

export function formatSigned(value: number): string {
  return value >= 0 ? `+${value}` : String(value);
}
