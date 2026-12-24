import type { Campaign } from "@vellum/core";
import { useState } from "react";
import type { AuthUser } from "../hooks/useAuth.js";
import { CrownIcon, ShieldIcon } from "./VellumIcons.js";
import { VellumLogo } from "./VellumLogo.js";

interface CampaignHubProps {
  user: AuthUser;
  campaigns: Campaign[];
  loading: boolean;
  onSelectCampaign: (campaignId: string) => void;
  onCreateCampaign: (input: {
    name: string;
    description?: string;
    settings?: { defaultMaxAttunements?: number; useXp?: boolean };
  }) => Promise<Campaign>;
  onJoinCampaign: (code: string) => Promise<Campaign>;
  onLogout: () => Promise<void>;
}

export function CampaignHub({
  user,
  campaigns,
  loading,
  onSelectCampaign,
  onCreateCampaign,
  onJoinCampaign,
  onLogout,
}: CampaignHubProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [maxAttunements, setMaxAttunements] = useState("3");
  const [useXp, setUseXp] = useState(true);
  const [joinCode, setJoinCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onCreateCampaign({
        name: name.trim(),
        description: description.trim() || undefined,
        settings: {
          defaultMaxAttunements: Math.max(0, Number.parseInt(maxAttunements, 10) || 3),
          useXp,
        },
      });
      setName("");
      setDescription("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar campanha.");
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onJoinCampaign(joinCode);
      setJoinCode("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Campanha não encontrada.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-stone-950 text-stone-100">
      <header className="border-b border-stone-800 bg-stone-950/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <VellumLogo size="sm" />
          <div className="flex items-center gap-3">
            <span className="text-xs text-stone-400">
              Logado como <strong className="text-amber-300">@{user.username}</strong>
            </span>
            <button
              type="button"
              onClick={() => void onLogout()}
              className="rounded-lg border border-stone-800 bg-stone-900 px-3 py-1.5 text-xs text-stone-300 hover:border-rose-500/40 hover:text-rose-300"
            >
              Sair
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:py-8">
        <div>
          <h1 className="font-display text-2xl font-bold text-stone-50 sm:text-3xl">
            Suas Campanhas
          </h1>
          <p className="mt-1 text-sm text-stone-400">
            Cada campanha guarda suas próprias regras da mesa (sintonização, perícias extras, XP e
            classes), suas fichas vinculadas e sua sala de sessão ao vivo.
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left (7 cols): Campaign list */}
          <div className="flex flex-col gap-3 lg:col-span-7">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
              Minhas Mesas ({campaigns.length})
            </h2>

            {loading ? (
              <div className="rounded-2xl border border-stone-800 bg-stone-900/50 p-6 text-center text-xs text-stone-500">
                Carregando campanhas...
              </div>
            ) : campaigns.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-800 bg-stone-900/30 p-8 text-center">
                <p className="text-sm font-semibold text-stone-300">
                  Você ainda não participa de nenhuma campanha.
                </p>
                <p className="mt-1 text-xs text-stone-500">
                  Crie uma nova campanha como Mestre ou entre com o código de convite da sua mesa ao
                  lado.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {campaigns.map((camp) => {
                  const myMember = camp.members.find((m) => m.userId === user.id);
                  const isGm = myMember?.role === "gm";
                  return (
                    <article
                      key={camp.id}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-stone-800 bg-stone-900/70 p-4 transition hover:border-amber-500/40"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-display text-base font-bold text-stone-100">
                            {camp.name}
                          </h3>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              isGm
                                ? "bg-amber-500/15 text-amber-300"
                                : "bg-stone-800 text-stone-300"
                            }`}
                          >
                            {isGm ? (
                              <CrownIcon className="h-3 w-3" />
                            ) : (
                              <ShieldIcon className="h-3 w-3" />
                            )}
                            {isGm ? "Mestre" : "Jogador"}
                          </span>
                        </div>

                        {camp.description && (
                          <p className="mt-1 line-clamp-2 text-xs text-stone-400">
                            {camp.description}
                          </p>
                        )}

                        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-400">
                          <span className="rounded bg-stone-950 px-2 py-0.5 font-mono text-amber-300">
                            Convite: {camp.joinCode}
                          </span>
                          <span className="rounded bg-stone-950 px-2 py-0.5">
                            {camp.members.length} membro{camp.members.length === 1 ? "" : "s"}
                          </span>
                          <span className="rounded bg-stone-950 px-2 py-0.5">
                            Sint. máx {camp.settings.defaultMaxAttunements}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectCampaign(camp.id)}
                        className="w-full rounded-xl bg-amber-500 py-2 text-xs font-bold text-stone-950 transition hover:bg-amber-400"
                      >
                        Abrir Campanha →
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right (5 cols): Join + Create Campaign */}
          <div className="flex flex-col gap-4 lg:col-span-5">
            {/* Join by code */}
            <form
              onSubmit={handleJoin}
              className="rounded-2xl border border-stone-800 bg-stone-900/70 p-4"
            >
              <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
                Entrar em Campanha
              </h2>
              <p className="mt-1 text-xs text-stone-400">
                Peça o código de 6 letras ao Mestre da sua mesa.
              </p>
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="EX: K7M9P2"
                  maxLength={8}
                  className="flex-1 rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 font-mono text-xs uppercase text-stone-100"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-stone-800 px-4 py-2 text-xs font-bold text-amber-300 hover:bg-stone-700 disabled:opacity-50"
                >
                  Entrar
                </button>
              </div>
            </form>

            {/* Create new campaign */}
            <form
              onSubmit={handleCreate}
              className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900/70 p-4"
            >
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  + Criar Nova Campanha (Mestre)
                </h2>
                <p className="mt-0.5 text-xs text-stone-400">
                  Defina as regras iniciais da mesa — você poderá adicionar perícias e classes
                  depois.
                </p>
              </div>

              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nome da campanha (ex.: Crônicas de Valoria)"
                required
                className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
              />

              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Descrição ou sinopse (opcional)"
                className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="camp-attunement"
                    className="mb-1 block text-[10px] font-semibold uppercase text-stone-400"
                  >
                    Limite de Sintonização
                  </label>
                  <input
                    id="camp-attunement"
                    type="number"
                    min={0}
                    max={10}
                    value={maxAttunements}
                    onChange={(e) => setMaxAttunements(e.target.value)}
                    className="w-full rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 font-mono text-xs text-stone-100"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-xs text-stone-300">
                    <input
                      type="checkbox"
                      checked={useXp}
                      onChange={(e) => setUseXp(e.target.checked)}
                      className="accent-amber-500"
                    />
                    Usar XP nas fichas
                  </label>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {busy ? "Criando..." : "Criar Campanha"}
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
