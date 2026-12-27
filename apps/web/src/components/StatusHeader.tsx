import type { ClassDefinition, EffectiveCharacter } from "@vellum/core";
import { useRef, useState } from "react";
import { compressImageFileToDataUrl, normalizeImageUrl } from "../utils/image.js";
import { Tooltip } from "./Tooltip.js";
import { D20Icon } from "./VellumIcons.js";

interface StatusHeaderProps {
  effective: EffectiveCharacter;
  avatarUrl?: string;
  raceName?: string;
  xp?: number;
  showXp?: boolean;
  classCatalog: Record<string, ClassDefinition>;
  activeBuffCount: number;
  feedCount: number;
  lastRollTotal?: number;
  onAdjustHp: (delta: number) => void;
  onAdjustTempHp: (value: number) => void;
  onOpenHpManager: () => void;
  onUpdateXp: (nextXp: number) => void;
  onUpdateAvatarUrl?: (nextUrl: string | undefined) => void;
  onRest: (type: "short_rest" | "long_rest") => void;
  onOpenFeedDrawer: () => void;
}

export function StatusHeader({
  effective,
  avatarUrl,
  raceName,
  xp,
  showXp = true,
  classCatalog,
  activeBuffCount,
  feedCount,
  lastRollTotal,
  onAdjustHp,
  onAdjustTempHp,
  onOpenHpManager,
  onUpdateXp,
  onUpdateAvatarUrl,
  onRest,
  onOpenFeedDrawer,
}: StatusHeaderProps) {
  const [hpMenuOpen, setHpMenuOpen] = useState(false);
  const [quickHpInput, setQuickHpInput] = useState("");
  const [xpMenuOpen, setXpMenuOpen] = useState(false);
  const [xpDeltaInput, setXpDeltaInput] = useState("");
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [avatarDraft, setAvatarDraft] = useState(avatarUrl ?? "");
  const [avatarError, setAvatarError] = useState(false);
  const [avatarUploadError, setAvatarUploadError] = useState<string | null>(null);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);

  const classSummary =
    effective.classes.length > 0
      ? effective.classes
          .map((entry) => {
            const def = classCatalog[entry.classId];
            return `${def?.name ?? entry.classId} ${entry.level}`;
          })
          .join(" / ")
      : "Sem classe (escolha em Ficha → Classes)";

  const hpPct =
    effective.hp.max > 0
      ? Math.max(0, Math.min(100, Math.round((effective.hp.current / effective.hp.max) * 100)))
      : 0;

  const acBreakdown = effective.combat.acSteps
    .filter((s) => s.applied)
    .map((s) => `${s.label}: ${s.value}`)
    .join(" | ");

  const currentXp = xp ?? 0;

  return (
    <header className="sticky top-0 z-20 border-b border-stone-800 bg-stone-950/95 backdrop-blur">
      <div className="mx-auto max-w-7xl px-3 py-2.5 sm:px-5">
        <div className="flex items-center justify-between gap-3">
          {/* Identity & Character */}
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              title="Alterar foto/avatar do personagem"
              onClick={() => {
                setAvatarDraft(avatarUrl ?? "");
                setAvatarMenuOpen((prev) => !prev);
              }}
              className="group relative h-9 w-9 shrink-0 overflow-hidden rounded-xl border border-stone-800 bg-stone-900 transition hover:border-amber-500/50"
            >
              <img
                src={avatarUrl && !avatarError ? avatarUrl : "/icon.svg"}
                alt={effective.name}
                onError={() => setAvatarError(true)}
                className="h-full w-full object-cover"
              />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display truncate text-base font-bold text-stone-100 sm:text-lg">
                  {effective.name}
                </h1>
                <span className="rounded-md border border-stone-800 bg-stone-900 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
                  Nv {effective.level}
                </span>
                {showXp && (
                  <Tooltip content="Pontos de Experiência (opcional). Clique para editar ou somar XP ganho na sessão.">
                    <button
                      type="button"
                      onClick={() => setXpMenuOpen((prev) => !prev)}
                      className="hidden rounded-md border border-stone-800 bg-stone-900 px-1.5 py-0.5 font-mono text-[11px] text-stone-300 transition hover:border-amber-500/40 hover:text-amber-200 sm:inline-flex"
                    >
                      XP {currentXp.toLocaleString("pt-BR")}
                    </button>
                  </Tooltip>
                )}
              </div>
              <p className="truncate text-xs text-stone-400">
                {raceName ? `${raceName} • ` : ""}
                {classSummary}
              </p>
            </div>
          </div>

          {/* Core Stats + Feed Drawer Button */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Tooltip
              align="right"
              content={`Classe de Armadura (CA). Composição atual: ${acBreakdown || effective.combat.ac}`}
            >
              <div className="rounded-xl border border-stone-800 bg-stone-900 px-2.5 py-1 text-center">
                <div className="text-[10px] uppercase tracking-wider text-stone-400">CA</div>
                <div className="font-mono text-sm font-bold text-stone-100">
                  {effective.combat.ac}
                </div>
              </div>
            </Tooltip>

            <Tooltip
              align="right"
              content="Bônus de Proficiência (PB): somado automaticamente em perícias, salvaguardas e ataques proficientes."
            >
              <div className="hidden rounded-xl border border-stone-800 bg-stone-900 px-2.5 py-1 text-center sm:block">
                <div className="text-[10px] uppercase tracking-wider text-stone-400">PB</div>
                <div className="font-mono text-sm font-bold text-amber-400">
                  +{effective.proficiencyBonus}
                </div>
              </div>
            </Tooltip>

            <Tooltip
              align="right"
              content="Deslocamento por turno em metros. Armaduras pesadas reduzem -3m se você não atingir a Força mínima."
            >
              <div className="hidden rounded-xl border border-stone-800 bg-stone-900 px-2.5 py-1 text-center md:block">
                <div className="text-[10px] uppercase tracking-wider text-stone-400">Desl.</div>
                <div className="font-mono text-sm font-bold text-stone-100">
                  {effective.combat.speed}m
                </div>
              </div>
            </Tooltip>

            <Tooltip align="right" content="Recupera recursos de Descanso Curto.">
              <button
                type="button"
                onClick={() => onRest("short_rest")}
                className="hidden rounded-xl border border-stone-800 bg-stone-900 px-2.5 py-2 text-xs font-medium text-stone-300 transition hover:border-stone-700 hover:bg-stone-800 md:inline-flex"
              >
                Desc. Curto
              </button>
            </Tooltip>

            <Tooltip align="right" content="Recupera HP máximo e todos os recursos de descanso.">
              <button
                type="button"
                onClick={() => onRest("long_rest")}
                className="hidden rounded-xl border border-stone-800 bg-stone-900 px-2.5 py-2 text-xs font-medium text-stone-300 transition hover:border-stone-700 hover:bg-stone-800 md:inline-flex"
              >
                Desc. Longo
              </button>
            </Tooltip>

            {/* Slide-over Roll Feed / Chat Drawer toggle */}
            <button
              type="button"
              onClick={onOpenFeedDrawer}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
            >
              <D20Icon className="h-4 w-4 text-amber-300" />
              <span className="hidden sm:inline">Rolagens & Chat</span>
              {lastRollTotal !== undefined ? (
                <span className="rounded-md bg-stone-950 px-1.5 py-0.5 font-mono text-[11px] text-amber-300">
                  {lastRollTotal}
                </span>
              ) : (
                <span className="rounded-md bg-stone-950 px-1.5 py-0.5 font-mono text-[11px] text-stone-400">
                  {feedCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {avatarMenuOpen && onUpdateAvatarUrl && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setAvatarError(false);
              setAvatarUploadError(null);
              const normalized = normalizeImageUrl(avatarDraft);
              onUpdateAvatarUrl(normalized || undefined);
              setAvatarMenuOpen(false);
            }}
            className="mt-2 flex flex-col gap-2 rounded-xl border border-stone-800 bg-stone-900 p-2.5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-stone-400">Avatar:</span>
              <input
                type="text"
                value={avatarDraft.startsWith("data:") ? "" : avatarDraft}
                onChange={(e) => setAvatarDraft(e.target.value)}
                placeholder="Cole link direto ou do Google Drive (qualquer pessoa com o link)"
                className="min-w-[12rem] flex-1 rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1 text-xs text-stone-100 placeholder:text-stone-500 focus:border-amber-500/60 focus:outline-none"
              />
              <input
                ref={avatarFileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  try {
                    setAvatarUploadError(null);
                    const dataUrl = await compressImageFileToDataUrl(file, 384);
                    setAvatarError(false);
                    setAvatarDraft(dataUrl);
                    onUpdateAvatarUrl(dataUrl);
                    setAvatarMenuOpen(false);
                  } catch (err) {
                    setAvatarUploadError(
                      err instanceof Error ? err.message : "Erro ao processar imagem.",
                    );
                  }
                }}
              />
              <button
                type="button"
                onClick={() => avatarFileInputRef.current?.click()}
                className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
              >
                Enviar imagem
              </button>
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-bold text-stone-950 hover:bg-amber-400"
              >
                Salvar link
              </button>
              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setAvatarError(false);
                    setAvatarUploadError(null);
                    setAvatarDraft("");
                    onUpdateAvatarUrl(undefined);
                    setAvatarMenuOpen(false);
                  }}
                  className="rounded-lg bg-stone-800 px-2.5 py-1 text-xs text-stone-300 hover:bg-rose-500/20 hover:text-rose-200"
                >
                  Remover
                </button>
              )}
            </div>
            {avatarUploadError && <p className="text-[11px] text-rose-400">{avatarUploadError}</p>}
          </form>
        )}

        {/* Compact HP bar - tap to open quick HP controls */}
        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setHpMenuOpen((prev) => !prev)}
            className="group flex flex-1 items-center gap-2.5 rounded-xl border border-stone-800 bg-stone-900/90 px-3 py-1.5 text-left transition hover:border-stone-700"
          >
            <span className="text-xs font-bold text-rose-400">HP</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-stone-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-rose-600 to-emerald-500 transition-all duration-200"
                style={{ width: `${hpPct}%` }}
              />
            </div>
            <span className="font-mono text-xs font-semibold text-stone-100">
              {effective.hp.max === 0 && effective.classes.length === 0 ? (
                <span className="font-sans text-[11px] font-normal text-stone-400">
                  Aguardando classe
                </span>
              ) : (
                <>
                  {effective.hp.current}/{effective.hp.max}
                  {effective.hp.temp > 0 && (
                    <span className="ml-1 text-sky-400">(+{effective.hp.temp} temp)</span>
                  )}
                </>
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenHpManager}
            className="shrink-0 rounded-xl border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-[11px] font-semibold text-stone-300 transition hover:border-amber-500/40 hover:text-amber-200"
          >
            HP Máx
          </button>

          {activeBuffCount > 0 && (
            <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-300">
              {activeBuffCount} buff{activeBuffCount > 1 ? "s" : ""} ativo
              {activeBuffCount > 1 ? "s" : ""}
            </span>
          )}
        </div>

        {hpMenuOpen && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-800 bg-stone-900 p-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {[-10, -5, -1, 1, 5, 10].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() => onAdjustHp(delta)}
                  className={`rounded-lg px-2.5 py-1.5 font-mono text-xs font-bold transition ${
                    delta < 0
                      ? "bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                      : "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                  }`}
                >
                  {delta > 0 ? `+${delta}` : delta}
                </button>
              ))}
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={1}
                  value={quickHpInput}
                  onChange={(e) => setQuickHpInput(e.target.value)}
                  placeholder="Valor"
                  className="w-16 rounded-lg border border-stone-700 bg-stone-950 px-2 py-1 font-mono text-xs text-stone-100"
                />
                <button
                  type="button"
                  onClick={() => {
                    const n = Number.parseInt(quickHpInput, 10);
                    if (n > 0) {
                      onAdjustHp(-n);
                      setQuickHpInput("");
                    }
                  }}
                  className="rounded-lg bg-rose-500/20 px-2 py-1 text-xs font-bold text-rose-200 hover:bg-rose-500/30"
                >
                  Dano
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const n = Number.parseInt(quickHpInput, 10);
                    if (n > 0) {
                      onAdjustHp(n);
                      setQuickHpInput("");
                    }
                  }}
                  className="rounded-lg bg-emerald-500/20 px-2 py-1 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30"
                >
                  Cura
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Tooltip content="HP Temporário absorve dano antes do HP real e não acumula com outra fonte.">
                <div className="flex items-center gap-1.5 text-xs text-stone-300">
                  <span>Temp:</span>
                  <button
                    type="button"
                    onClick={() => onAdjustTempHp(Math.max(0, effective.hp.temp - 1))}
                    className="rounded bg-stone-800 px-2 py-1 font-mono hover:bg-stone-700"
                  >
                    -
                  </button>
                  <span className="w-6 text-center font-mono text-sky-400">
                    {effective.hp.temp}
                  </span>
                  <button
                    type="button"
                    onClick={() => onAdjustTempHp(effective.hp.temp + 1)}
                    className="rounded bg-stone-800 px-2 py-1 font-mono hover:bg-stone-700"
                  >
                    +
                  </button>
                </div>
              </Tooltip>
              <button
                type="button"
                onClick={() => {
                  setHpMenuOpen(false);
                  onOpenHpManager();
                }}
                className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-500/25"
              >
                Configurar HP / Níveis
              </button>
            </div>
            <div className="flex items-center gap-1.5 md:hidden">
              <button
                type="button"
                onClick={() => onRest("short_rest")}
                className="rounded bg-stone-800 px-2 py-1 text-xs text-stone-200"
              >
                Desc. Curto
              </button>
              <button
                type="button"
                onClick={() => onRest("long_rest")}
                className="rounded bg-stone-800 px-2 py-1 text-xs text-stone-200"
              >
                Desc. Longo
              </button>
            </div>
          </div>
        )}

        {xpMenuOpen && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-800 bg-stone-900 p-2.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-stone-300">XP atual (opcional):</span>
              <input
                type="number"
                min={0}
                value={currentXp}
                onChange={(e) => onUpdateXp(Math.max(0, Number.parseInt(e.target.value, 10) || 0))}
                className="w-28 rounded-lg border border-stone-700 bg-stone-950 px-2 py-1 font-mono text-xs text-amber-300"
              />
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const delta = Number.parseInt(xpDeltaInput, 10);
                if (!Number.isNaN(delta)) {
                  onUpdateXp(Math.max(0, currentXp + delta));
                  setXpDeltaInput("");
                }
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="number"
                value={xpDeltaInput}
                onChange={(e) => setXpDeltaInput(e.target.value)}
                placeholder="+300"
                className="w-20 rounded-lg border border-stone-700 bg-stone-950 px-2 py-1 font-mono text-xs text-stone-100"
              />
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-bold text-stone-950 hover:bg-amber-400"
              >
                Somar XP
              </button>
            </form>
          </div>
        )}
      </div>
    </header>
  );
}
