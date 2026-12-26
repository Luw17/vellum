import type {
  Campaign,
  CampaignCharacterSummary,
  CampaignNote,
  CampaignNoteCategory,
  CampaignNoteVisibility,
  ClassDefinition,
} from "@vellum/core";
import { useMemo, useState } from "react";

interface CampaignTablePanelProps {
  campaign: Campaign;
  currentUserId: string;
  isGm: boolean;
  classCatalog: Record<string, ClassDefinition>;
  tableCharacters: CampaignCharacterSummary[];
  loadingCharacters: boolean;
  notes: CampaignNote[];
  loadingNotes: boolean;
  activeCharacterId: string | null;
  inspectedCharacterId: string | null;
  onRefreshCharacters: () => Promise<void>;
  onOpenOwnCharacter: (characterId: string) => void;
  onInspectCharacter: (characterId: string) => Promise<void>;
  onToggleCharacterVisibility: (
    characterId: string,
    nextVisibility: "private" | "campaign",
  ) => void;
  onTransferCharacter: (
    characterId: string,
    target: { targetUserId?: string; targetUsername?: string; campaignId?: string },
  ) => Promise<void>;
  onCreateNote: (input: {
    title: string;
    category: CampaignNoteCategory;
    content: string;
    visibility: CampaignNoteVisibility;
  }) => Promise<CampaignNote>;
  onUpdateNote: (
    noteId: string,
    patch: {
      title?: string;
      category?: CampaignNoteCategory;
      content?: string;
      visibility?: CampaignNoteVisibility;
    },
  ) => Promise<CampaignNote>;
  onDeleteNote: (noteId: string) => Promise<void>;
}

const NOTE_CATEGORIES: Array<{ id: CampaignNoteCategory; label: string }> = [
  { id: "session", label: "Sessão" },
  { id: "lore", label: "Lore" },
  { id: "npc", label: "NPCs" },
  { id: "quest", label: "Missões" },
  { id: "rules", label: "Regras" },
  { id: "general", label: "Geral" },
];

export function CampaignTablePanel({
  campaign,
  currentUserId,
  isGm,
  classCatalog,
  tableCharacters,
  loadingCharacters,
  notes,
  loadingNotes,
  activeCharacterId,
  inspectedCharacterId,
  onRefreshCharacters,
  onOpenOwnCharacter,
  onInspectCharacter,
  onToggleCharacterVisibility,
  onTransferCharacter,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
}: CampaignTablePanelProps) {
  const [subTab, setSubTab] = useState<"sheets" | "notes">("sheets");

  // Transfer modal state
  const [transferChar, setTransferChar] = useState<CampaignCharacterSummary | null>(null);
  const [transferTargetUserId, setTransferTargetUserId] = useState("");
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [inspectBusyId, setInspectBusyId] = useState<string | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);

  // Notes state
  const [noteFilter, setNoteFilter] = useState<"all" | "mine" | "public">("all");
  const [noteCategoryFilter, setNoteCategoryFilter] = useState<string>("all");
  const [noteQuery, setNoteQuery] = useState("");
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteCategory, setNoteCategory] = useState<CampaignNoteCategory>("session");
  const [noteContent, setNoteContent] = useState("");
  const [noteVisibility, setNoteVisibility] = useState<CampaignNoteVisibility>("private");
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  const otherMembers = useMemo(
    () => campaign.members.filter((m) => m.userId !== currentUserId),
    [campaign.members, currentUserId],
  );

  const filteredNotes = useMemo(() => {
    const q = noteQuery.trim().toLowerCase();
    return notes.filter((n) => {
      if (noteFilter === "mine" && n.authorUserId !== currentUserId) return false;
      if (noteFilter === "public" && n.visibility !== "public") return false;
      if (noteCategoryFilter !== "all" && n.category !== noteCategoryFilter) return false;
      if (q) {
        const hay =
          `${n.title} ${n.content} ${n.authorDisplayName} ${n.authorUsername}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notes, noteFilter, noteCategoryFilter, noteQuery, currentUserId]);

  const handleConfirmTransfer = async () => {
    if (!transferChar || !transferTargetUserId) return;
    setTransferBusy(true);
    setTransferError(null);
    try {
      await onTransferCharacter(transferChar.id, {
        targetUserId: transferTargetUserId,
        campaignId: campaign.id,
      });
      setTransferChar(null);
      setTransferTargetUserId("");
      await onRefreshCharacters();
    } catch (err) {
      setTransferError(err instanceof Error ? err.message : "Erro ao transferir ficha.");
    } finally {
      setTransferBusy(false);
    }
  };

  const openCreateNote = () => {
    setEditingNoteId(null);
    setNoteTitle("");
    setNoteCategory("session");
    setNoteContent("");
    setNoteVisibility("private");
    setNoteError(null);
    setNoteModalOpen(true);
  };

  const openEditNote = (note: CampaignNote) => {
    setEditingNoteId(note.id);
    setNoteTitle(note.title);
    setNoteCategory(note.category);
    setNoteContent(note.content);
    setNoteVisibility(note.visibility);
    setNoteError(null);
    setNoteModalOpen(true);
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim()) return;
    setNoteBusy(true);
    setNoteError(null);
    try {
      if (editingNoteId) {
        await onUpdateNote(editingNoteId, {
          title: noteTitle.trim(),
          category: noteCategory,
          content: noteContent,
          visibility: noteVisibility,
        });
      } else {
        await onCreateNote({
          title: noteTitle.trim(),
          category: noteCategory,
          content: noteContent,
          visibility: noteVisibility,
        });
      }
      setNoteModalOpen(false);
    } catch (err) {
      setNoteError(err instanceof Error ? err.message : "Erro ao salvar anotação.");
    } finally {
      setNoteBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-800 bg-stone-900/70 p-2">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab("sheets")}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              subTab === "sheets"
                ? "bg-amber-500 text-stone-950"
                : "text-stone-300 hover:bg-stone-800 hover:text-stone-100"
            }`}
          >
            Fichas da Mesa ({tableCharacters.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("notes")}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              subTab === "notes"
                ? "bg-amber-500 text-stone-950"
                : "text-stone-300 hover:bg-stone-800 hover:text-stone-100"
            }`}
          >
            Anotações da Mesa ({notes.length})
          </button>
        </div>

        <div className="px-2 text-[11px] text-stone-400">
          {subTab === "sheets"
            ? isGm
              ? "Como Mestre, você vê todas as fichas da mesa (somente leitura nas que não são suas)."
              : "Você vê suas fichas e as fichas marcadas como públicas na mesa."
            : "Suas anotações começam privadas (só você vê). Libere como públicas para compartilhar com a mesa."}
        </div>
      </div>

      {/* SUBTAB 1: FICHAS DA MESA */}
      {subTab === "sheets" && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
              Personagens na Campanha — {campaign.name}
            </h2>
            <button
              type="button"
              onClick={() => void onRefreshCharacters()}
              className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1 text-[11px] font-semibold text-stone-300 hover:border-amber-500/40 hover:text-amber-200"
            >
              Atualizar
            </button>
          </div>

          {sheetError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
              {sheetError}
            </div>
          )}

          {loadingCharacters ? (
            <div className="rounded-2xl border border-stone-800 bg-stone-900/50 p-6 text-center text-xs text-stone-500">
              Carregando fichas da mesa...
            </div>
          ) : tableCharacters.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-800 bg-stone-900/30 p-8 text-center text-xs text-stone-400">
              Nenhuma ficha visível nesta campanha ainda.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {tableCharacters.map((entry) => {
                const isCurrentOpen = entry.isOwner
                  ? !inspectedCharacterId && activeCharacterId === entry.id
                  : inspectedCharacterId === entry.id;
                const classSummary =
                  entry.classes.length > 0
                    ? entry.classes
                        .map((c) => `${classCatalog[c.classId]?.name ?? c.classId} ${c.level}`)
                        .join(" / ")
                    : "Sem classe";

                return (
                  <article
                    key={entry.id}
                    className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 transition ${
                      isCurrentOpen
                        ? "border-amber-500/60 bg-amber-500/5"
                        : "border-stone-800 bg-stone-900/70 hover:border-stone-700"
                    }`}
                  >
                    <div className="flex flex-col gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          {entry.avatarUrl ? (
                            <img
                              src={entry.avatarUrl}
                              alt={entry.name}
                              className="h-10 w-10 shrink-0 rounded-xl border border-stone-700 object-cover"
                            />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-stone-700 bg-stone-950 font-display text-sm font-bold text-amber-300">
                              {entry.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <h3 className="truncate font-display text-sm font-bold text-stone-100">
                              {entry.name}
                            </h3>
                            <p className="truncate text-[11px] text-stone-400">
                              Nv {entry.level} • {classSummary}
                            </p>
                          </div>
                        </div>

                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            entry.visibility === "campaign"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-stone-800 text-stone-400"
                          }`}
                        >
                          {entry.visibility === "campaign" ? "🌐 Pública" : "🔒 Privada"}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="rounded-lg bg-stone-950 px-2 py-0.5 text-stone-300">
                          Dono: <strong className="text-amber-300">@{entry.ownerUsername}</strong>
                          {entry.ownerRole === "gm" ? " (GM)" : ""}
                        </span>
                        <span className="rounded-lg bg-stone-950 px-2 py-0.5 font-mono text-rose-300">
                          HP {entry.hpCurrent}/{entry.hpMax}
                        </span>
                        <span className="rounded-lg bg-stone-950 px-2 py-0.5 font-mono text-sky-300">
                          CA {entry.ac}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {entry.isOwner ? (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenOwnCharacter(entry.id)}
                            className="flex-1 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-stone-950 hover:bg-amber-400"
                          >
                            {isCurrentOpen ? "Ficha Aberta" : "Abrir Ficha"}
                          </button>
                          <button
                            type="button"
                            title={
                              entry.visibility === "campaign"
                                ? "Tornar privada (só você e Mestres)"
                                : "Tornar pública para todos da mesa verem"
                            }
                            onClick={() =>
                              onToggleCharacterVisibility(
                                entry.id,
                                entry.visibility === "campaign" ? "private" : "campaign",
                              )
                            }
                            className="rounded-xl border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-[11px] font-semibold text-stone-200 hover:border-amber-500/40"
                          >
                            {entry.visibility === "campaign" ? "🔒 Privada" : "🌐 Pública"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setTransferChar(entry);
                              setTransferTargetUserId(otherMembers[0]?.userId ?? "");
                              setTransferError(null);
                            }}
                            disabled={otherMembers.length === 0}
                            title={
                              otherMembers.length === 0
                                ? "Não há outros membros na campanha para transferir"
                                : "Transferir dono desta ficha para outro membro"
                            }
                            className="rounded-xl border border-stone-700 bg-stone-950 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300 hover:border-amber-500/40 disabled:opacity-40"
                          >
                            Transferir
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={inspectBusyId === entry.id}
                          onClick={async () => {
                            setInspectBusyId(entry.id);
                            setSheetError(null);
                            try {
                              await onInspectCharacter(entry.id);
                            } catch (err) {
                              setSheetError(
                                err instanceof Error ? err.message : "Erro ao abrir ficha.",
                              );
                            } finally {
                              setInspectBusyId(null);
                            }
                          }}
                          className="flex-1 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                        >
                          {inspectBusyId === entry.id
                            ? "Carregando..."
                            : isCurrentOpen
                              ? "👁️ Visualizando (Leitura)"
                              : "👁️ Visualizar (Somente Leitura)"}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: ANOTAÇÕES DA MESA */}
      {subTab === "notes" && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "all", label: "Todas visíveis" },
                  { id: "mine", label: "Minhas notas" },
                  { id: "public", label: "Públicas da mesa" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setNoteFilter(f.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    noteFilter === f.id
                      ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                      : "border border-stone-800 bg-stone-900 text-stone-400 hover:text-stone-200"
                  }`}
                >
                  {f.label}
                </button>
              ))}

              <select
                value={noteCategoryFilter}
                onChange={(e) => setNoteCategoryFilter(e.target.value)}
                className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1 text-[11px] text-stone-200"
              >
                <option value="all">Todas categorias</option>
                {NOTE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={noteQuery}
                onChange={(e) => setNoteQuery(e.target.value)}
                placeholder="Buscar anotação..."
                className="w-44 rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1 text-[11px] text-stone-100 placeholder:text-stone-500"
              />
            </div>

            <button
              type="button"
              onClick={openCreateNote}
              className="rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-stone-950 hover:bg-amber-400"
            >
              + Nova Anotação
            </button>
          </div>

          {loadingNotes ? (
            <div className="rounded-2xl border border-stone-800 bg-stone-900/50 p-6 text-center text-xs text-stone-500">
              Carregando anotações...
            </div>
          ) : filteredNotes.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-800 bg-stone-900/30 p-8 text-center">
              <p className="text-xs font-semibold text-stone-300">Nenhuma anotação encontrada.</p>
              <p className="mt-1 text-[11px] text-stone-500">
                Crie suas anotações privadas de sessão, NPCs ou planos — e libere como públicas
                quando quiser compartilhar com o resto da mesa.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredNotes.map((note) => {
                const isMine = note.authorUserId === currentUserId;
                const catLabel =
                  NOTE_CATEGORIES.find((c) => c.id === note.category)?.label ?? note.category;

                return (
                  <article
                    key={note.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-stone-800 bg-stone-900/70 p-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-display text-sm font-bold text-stone-100">
                            {note.title}
                          </h3>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span className="rounded bg-stone-950 px-1.5 py-0.5 font-semibold text-stone-300">
                              {catLabel}
                            </span>
                            <span className="rounded bg-stone-950 px-1.5 py-0.5 text-stone-400">
                              por <strong className="text-amber-300">@{note.authorUsername}</strong>
                              {note.authorRole === "gm" ? " (GM)" : ""}
                            </span>
                          </div>
                        </div>

                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            note.visibility === "public"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-stone-800 text-stone-400"
                          }`}
                        >
                          {note.visibility === "public" ? "🌐 Pública" : "🔒 Privada"}
                        </span>
                      </div>

                      <p className="mt-3 whitespace-pre-wrap text-xs leading-relaxed text-stone-300">
                        {note.content || "(Sem conteúdo)"}
                      </p>
                    </div>

                    {isMine && (
                      <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-stone-800/80 pt-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            void onUpdateNote(note.id, {
                              visibility: note.visibility === "public" ? "private" : "public",
                            })
                          }
                          className="rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1 text-[11px] font-semibold text-stone-200 hover:border-amber-500/40"
                        >
                          {note.visibility === "public" ? "🔒 Tornar Privada" : "🌐 Tornar Pública"}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditNote(note)}
                          className="rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1 text-[11px] font-semibold text-stone-200 hover:border-amber-500/40"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Excluir a anotação "${note.title}"?`)) {
                              void onDeleteNote(note.id);
                            }
                          }}
                          className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20"
                        >
                          Excluir
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal: Transferir Ficha */}
      {transferChar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-stone-700 bg-stone-950 p-5 shadow-2xl">
            <h3 className="font-display text-base font-bold text-stone-100">
              Transferir Ficha — {transferChar.name}
            </h3>
            <p className="mt-1 text-xs text-stone-400">
              Escolha o membro da campanha que passará a ser o <strong>dono</strong> desta ficha.
              Após a transferência, você não poderá mais editá-la
              {isGm ? " (como Mestre, continuará vendo em modo somente leitura)." : "."}
            </p>

            {transferError && (
              <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {transferError}
              </div>
            )}

            <label className="mt-4 block text-xs font-semibold text-stone-300">
              Novo dono (membro da campanha)
              <select
                value={transferTargetUserId}
                onChange={(e) => setTransferTargetUserId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-700 bg-stone-900 px-3 py-2 text-xs text-stone-100"
              >
                {otherMembers.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.displayName} (@{m.username}) — {m.role === "gm" ? "Mestre" : "Jogador"}
                  </option>
                ))}
              </select>
            </label>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTransferChar(null)}
                className="rounded-xl border border-stone-700 bg-stone-900 px-4 py-2 text-xs font-semibold text-stone-300 hover:bg-stone-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={transferBusy || !transferTargetUserId}
                onClick={() => void handleConfirmTransfer()}
                className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {transferBusy ? "Transferindo..." : "Confirmar Transferência"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Criar / Editar Anotação */}
      {noteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleSaveNote}
            className="w-full max-w-lg rounded-2xl border border-stone-700 bg-stone-950 p-5 shadow-2xl"
          >
            <h3 className="font-display text-base font-bold text-stone-100">
              {editingNoteId ? "Editar Anotação" : "Nova Anotação da Mesa"}
            </h3>

            {noteError && (
              <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {noteError}
              </div>
            )}

            <div className="mt-4 flex flex-col gap-3">
              <input
                type="text"
                required
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Título da anotação (ex.: Pistas da Taverna, Plano da Sessão 12)"
                className="w-full rounded-xl border border-stone-700 bg-stone-900 px-3 py-2 text-xs text-stone-100"
              />

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={noteCategory}
                  onChange={(e) => setNoteCategory(e.target.value as CampaignNoteCategory)}
                  className="rounded-xl border border-stone-700 bg-stone-900 px-3 py-2 text-xs text-stone-100"
                >
                  {NOTE_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>

                <select
                  value={noteVisibility}
                  onChange={(e) => setNoteVisibility(e.target.value as CampaignNoteVisibility)}
                  className="rounded-xl border border-stone-700 bg-stone-900 px-3 py-2 text-xs text-stone-100"
                >
                  <option value="private">🔒 Privada (só você vê)</option>
                  <option value="public">🌐 Pública (toda a mesa lê)</option>
                </select>
              </div>

              <textarea
                rows={7}
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                placeholder="Escreva suas anotações aqui..."
                className="w-full rounded-xl border border-stone-700 bg-stone-900 px-3 py-2 text-xs leading-relaxed text-stone-100"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNoteModalOpen(false)}
                className="rounded-xl border border-stone-700 bg-stone-900 px-4 py-2 text-xs font-semibold text-stone-300 hover:bg-stone-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={noteBusy}
                className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {noteBusy ? "Salvando..." : "Salvar Anotação"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
