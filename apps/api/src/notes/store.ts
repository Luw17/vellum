import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { CampaignNote, CampaignNoteCategory, CampaignNoteVisibility } from "@vellum/core";

export interface CreateCampaignNoteInput {
  campaignId: string;
  authorUserId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorRole: "gm" | "player";
  title: string;
  category?: CampaignNoteCategory;
  content: string;
  visibility?: CampaignNoteVisibility;
}

export interface UpdateCampaignNotePatch {
  title?: string;
  category?: CampaignNoteCategory;
  content?: string;
  visibility?: CampaignNoteVisibility;
}

export class CampaignNoteStore {
  private notes = new Map<string, CampaignNote>();
  private persistPath: string | null;

  constructor(persistPath: string | null = null) {
    this.persistPath = persistPath;
    if (persistPath) {
      this.loadFromDisk(persistPath);
    }
  }

  private loadFromDisk(path: string): void {
    try {
      const raw = readFileSync(path, "utf-8");
      const parsed = JSON.parse(raw) as Record<string, CampaignNote>;
      for (const note of Object.values(parsed)) {
        if (note && typeof note.id === "string") {
          this.notes.set(note.id, note);
        }
      }
    } catch {
      // First run: no campaign notes persisted yet
    }
  }

  private flush(): void {
    if (!this.persistPath) return;
    try {
      mkdirSync(dirname(this.persistPath), { recursive: true });
      const data = Object.fromEntries(this.notes.entries());
      const tmp = `${this.persistPath}.tmp`;
      writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
      renameSync(tmp, this.persistPath);
    } catch (err) {
      console.error("[CampaignNoteStore] Failed to persist campaign notes:", err);
    }
  }

  /**
   * Lists notes visible to `requesterUserId` inside `campaignId`:
   * - All notes authored by `requesterUserId` (private or public)
   * - All notes marked `visibility: "public"` by any campaign member
   * Private notes of other members (including players' private notes from GMs) are strictly hidden.
   */
  listVisible(campaignId: string, requesterUserId: string): CampaignNote[] {
    return Array.from(this.notes.values())
      .filter(
        (note) =>
          note.campaignId === campaignId &&
          (note.authorUserId === requesterUserId || note.visibility === "public"),
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  get(noteId: string): CampaignNote | undefined {
    return this.notes.get(noteId);
  }

  create(input: CreateCampaignNoteInput): CampaignNote {
    const now = new Date().toISOString();
    const note: CampaignNote = {
      id: `cnote-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`,
      campaignId: input.campaignId,
      authorUserId: input.authorUserId,
      authorUsername: input.authorUsername,
      authorDisplayName: input.authorDisplayName,
      authorRole: input.authorRole,
      title: input.title.trim() || "Anotação sem título",
      category: input.category ?? "general",
      content: input.content,
      visibility: input.visibility ?? "private",
      createdAt: now,
      updatedAt: now,
    };
    this.notes.set(note.id, note);
    this.flush();
    return note;
  }

  update(
    campaignId: string,
    noteId: string,
    authorUserId: string,
    patch: UpdateCampaignNotePatch,
  ): { note: CampaignNote } | { error: "not_found" | "forbidden" } {
    const existing = this.notes.get(noteId);
    if (!existing || existing.campaignId !== campaignId) {
      return { error: "not_found" };
    }
    if (existing.authorUserId !== authorUserId) {
      return { error: "forbidden" };
    }

    const updated: CampaignNote = {
      ...existing,
      title: patch.title !== undefined ? patch.title.trim() || existing.title : existing.title,
      category: patch.category ?? existing.category,
      content: patch.content !== undefined ? patch.content : existing.content,
      visibility: patch.visibility ?? existing.visibility,
      updatedAt: new Date().toISOString(),
    };
    this.notes.set(noteId, updated);
    this.flush();
    return { note: updated };
  }

  delete(
    campaignId: string,
    noteId: string,
    authorUserId: string,
  ): "deleted" | "not_found" | "forbidden" {
    const existing = this.notes.get(noteId);
    if (!existing || existing.campaignId !== campaignId) {
      return "not_found";
    }
    if (existing.authorUserId !== authorUserId) {
      return "forbidden";
    }
    this.notes.delete(noteId);
    this.flush();
    return "deleted";
  }
}
