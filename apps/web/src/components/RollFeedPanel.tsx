import { useState } from "react";
import { formatDamageTypePt } from "../i18n.js";
import type { RollFeedEntry } from "../types.js";

const VAR_LABELS: Record<string, string> = {
  "@str.mod": "FOR",
  "@dex.mod": "DES",
  "@con.mod": "CON",
  "@int.mod": "INT",
  "@wis.mod": "SAB",
  "@cha.mod": "CAR",
  "@pb": "Prof",
  "@spell.mod": "Conj.",
  "@level": "Nível",
};

function stripOuterParens(s: string): string {
  let out = s.trim();
  while (out.startsWith("(") && out.endsWith(")")) {
    let depth = 0;
    let wrapsWhole = true;
    for (let i = 0; i < out.length; i += 1) {
      if (out[i] === "(") depth += 1;
      else if (out[i] === ")") depth -= 1;
      if (depth === 0 && i < out.length - 1) {
        wrapsWhole = false;
        break;
      }
    }
    if (!wrapsWhole) break;
    out = out.slice(1, -1).trim();
  }
  return out;
}

function humanizeFormula(formula: string): string {
  let out = formula.trim();
  out = out.replace(/^(?:\d*d\d+(?:kh\d+|kl\d+|dh\d+|dl\d+)?)\s*\+\s*/i, "");
  out = stripOuterParens(out);
  for (const [token, label] of Object.entries(VAR_LABELS)) {
    out = out.replaceAll(token, label);
  }
  return out;
}

function stripLeadingDiceFromResolved(resolved?: string): string | null {
  if (!resolved) return null;
  let out = resolved.trim();
  // Remove leading dice output like "[7] + " or "1d20[7] + "
  out = out.replace(/^(?:\d*d\d+(?:kh\d+|kl\d+|dh\d+|dl\d+)?)?\[[^\]]+\]\s*\+\s*/i, "");
  out = stripOuterParens(out);
  return out || null;
}

/**
 * Splits a purely additive bonus expression into individual `(label, value)` lines
 * so the breakdown shows 1 line per bonus (e.g. DES +5, Prof +6, Ira de Degurechaff +8).
 */
function splitAdditiveBaseTerms(
  prettyFormula: string,
  resolvedBonus: string | null,
  fallbackLabel: string,
): Array<{ label: string; value: number }> | null {
  if (!prettyFormula || !resolvedBonus) return null;
  if (/[*/]/.test(prettyFormula) || /[a-zA-Z]+\(/.test(prettyFormula)) return null;

  const cleanPretty = prettyFormula.replace(/[()]/g, "");
  const cleanResolved = resolvedBonus.replace(/[()]/g, "");

  const prettyParts = cleanPretty
    .split(/\s*\+\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  const resolvedParts = cleanResolved
    .split(/\s*\+\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (prettyParts.length < 2 || prettyParts.length !== resolvedParts.length) return null;

  const rows: Array<{ label: string; value: number }> = [];
  for (let i = 0; i < prettyParts.length; i += 1) {
    const rawLabel = prettyParts[i] ?? "";
    const num = Number(resolvedParts[i]);
    if (!Number.isFinite(num)) return null;
    const isPlainNumber = /^-?\d+(\.\d+)?$/.test(rawLabel);
    rows.push({
      label: isPlainNumber ? fallbackLabel : rawLabel,
      value: num,
    });
  }
  return rows;
}

function formatStepValue(phase: string, value: number): string {
  if (phase === "mult") return `×${value}`;
  if (phase === "flat" || phase === "situational") {
    return value >= 0 ? `+${value}` : String(value);
  }
  return String(value);
}

interface RollFeedPanelProps {
  entries: RollFeedEntry[];
  isRoomConnected: boolean;
  isGmInSession?: boolean;
  hiddenRollMode: boolean;
  onToggleHiddenRoll?: () => void;
  onRollFormula: (expression: string) => void;
  onSendChat: (message: string) => void;
  onClearFeed: () => void;
}

export function RollFeedPanel({
  entries,
  isRoomConnected,
  isGmInSession = false,
  hiddenRollMode,
  onToggleHiddenRoll,
  onRollFormula,
  onSendChat,
  onClearFeed,
}: RollFeedPanelProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [inputText, setInputText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed) return;

    const isRollCommand = /^\/r\s+/i.test(trimmed) || !isRoomConnected;
    if (isRollCommand) {
      const cleaned = trimmed.replace(/^\/r\s+/i, "");
      if (!cleaned) return;
      try {
        onRollFormula(cleaned);
        setInputText("");
        setErrorMsg(null);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Fórmula inválida");
      }
      return;
    }

    onSendChat(trimmed);
    setInputText("");
    setErrorMsg(null);
  };

  return (
    <section className="flex h-full flex-col gap-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
            {isRoomConnected ? "Sala / Feed" : "Feed Local"} ({entries.length})
          </h2>
          {isGmInSession && isRoomConnected && onToggleHiddenRoll ? (
            <button
              type="button"
              onClick={onToggleHiddenRoll}
              title="Alternar rolagem oculta (visível apenas para Mestres na sala)"
              className={`rounded-lg px-2 py-0.5 text-[10px] font-bold transition ${
                hiddenRollMode
                  ? "bg-purple-500/25 text-purple-200 ring-1 ring-purple-500/50"
                  : "bg-stone-900 text-stone-400 hover:text-stone-200"
              }`}
            >
              {hiddenRollMode ? "🔒 Oculta ON" : "🔓 Pública"}
            </button>
          ) : (
            hiddenRollMode && (
              <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-bold text-purple-200">
                🔒 Oculto
              </span>
            )
          )}
        </div>
        {entries.length > 0 && !isRoomConnected && (
          <button
            type="button"
            onClick={onClearFeed}
            className="text-xs text-stone-500 hover:text-stone-300"
          >
            Limpar
          </button>
        )}
      </div>

      {/* Chat or /r formula input */}
      <form onSubmit={handleSubmit} className="flex flex-col gap-1">
        <div className="flex gap-1.5">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={
              isRoomConnected ? "Mensagem ou /r 2#d20+2, 10#8d8+2d10" : "/r 2#d20+2 ou 10#8d8+2d10"
            }
            className="flex-1 rounded-xl border border-stone-800 bg-stone-900 px-3 py-2 text-xs text-stone-100 placeholder:text-stone-500 focus:border-amber-500/60 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-stone-950 transition hover:bg-amber-400"
          >
            {isRoomConnected ? "Enviar" : "Rolar"}
          </button>
        </div>
        {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}
      </form>

      {/* Feed list */}
      <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
        {entries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-800 p-6 text-center text-xs text-stone-500">
            Toque em qualquer ação, atributo ou perícia para rolar e ver o breakdown completo.
          </div>
        ) : (
          entries.map((entry) => {
            if (entry.kind === "system") {
              return (
                <article
                  key={entry.id}
                  className="rounded-xl border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-xs text-amber-200"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] text-amber-400/80">
                    <span className="font-bold uppercase tracking-wider">
                      {entry.senderName ?? "Sistema"}
                    </span>
                    <span>{entry.timestamp}</span>
                  </div>
                  <p className="mt-0.5 text-stone-200">{entry.message}</p>
                </article>
              );
            }

            if (entry.kind === "chat") {
              return (
                <article
                  key={entry.id}
                  className="rounded-2xl border border-stone-800 bg-stone-900/60 px-3 py-2.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-stone-200">
                      {entry.senderName ?? "Jogador"}
                      {entry.senderRole === "gm" && (
                        <span className="ml-1 text-amber-400">(Mestre)</span>
                      )}
                    </span>
                    <span className="text-stone-500">{entry.timestamp}</span>
                  </div>
                  <p className="mt-1 text-xs text-stone-200">{entry.message}</p>
                </article>
              );
            }

            const result = entry.result;
            if (!result) return null;
            const expanded = Boolean(expandedIds[entry.id]);

            return (
              <article
                key={entry.id}
                className={`rounded-2xl border p-3 ${
                  entry.hidden
                    ? "border-purple-500/50 bg-purple-950/20"
                    : result.isCritical
                      ? "border-amber-500/50 bg-amber-950/20"
                      : result.isFumble
                        ? "border-rose-500/50 bg-rose-950/20"
                        : "border-stone-800 bg-stone-900/80"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {entry.senderName && (
                        <span className="text-[11px] font-semibold text-amber-300">
                          {entry.senderName}
                        </span>
                      )}
                      <span className="text-xs font-bold text-stone-100">
                        {entry.title ?? "Rolagem"}
                      </span>
                      {entry.hidden && (
                        <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-purple-200">
                          🔒 Oculta
                        </span>
                      )}
                      {result.isCritical && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                          Crítico
                        </span>
                      )}
                      {result.isFumble && (
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-rose-300">
                          Falha Crítica
                        </span>
                      )}
                      {result.advantageUsed && result.advantageUsed !== "normal" && (
                        <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-300">
                          {result.advantageUsed === "advantage" ? "Vant." : "Desv."}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-stone-500">
                      {entry.timestamp}
                      {entry.subtitle ? ` • ${entry.subtitle}` : ""}
                    </p>
                  </div>

                  <div className="shrink-0 text-right font-mono">
                    {result.batchResults && result.batchResults.length > 1 ? (
                      <div>
                        <div className="text-[10px] font-semibold uppercase text-stone-500">
                          Soma
                        </div>
                        <div className="text-lg font-black text-amber-300">{result.total}</div>
                      </div>
                    ) : (
                      <div className="text-2xl font-black text-stone-50">{result.total}</div>
                    )}
                  </div>
                </div>

                {/* Rollem-style multi-line batch output (e.g. 10#8d8+2d10, 2#d20+2) */}
                {result.batchResults && result.batchResults.length > 1 ? (
                  <div className="mt-2 flex flex-col gap-1 font-mono text-[11px]">
                    {result.batchResults.map((row, rIdx) => (
                      <div
                        key={`${entry.id}-batch-${rIdx}`}
                        className="flex flex-wrap items-center gap-1.5 text-stone-300"
                      >
                        <span className="inline-block min-w-[2.4rem] rounded border border-stone-700 bg-stone-950 px-1.5 py-0.5 text-center font-black text-stone-100">
                          {row.total}
                        </span>
                        <span className="text-stone-500">←</span>
                        <span className="flex flex-wrap items-center gap-1">
                          {row.dice.length > 0 ? (
                            row.dice.map((group, gIdx) => (
                              <span
                                key={`${entry.id}-b-${rIdx}-g-${gIdx}`}
                                className="inline-flex items-center gap-0.5"
                              >
                                {gIdx > 0 && <span className="mx-0.5 text-stone-500">+</span>}
                                <span className="text-stone-500">[</span>
                                {group.rolls.map((die, dIdx) => (
                                  <span key={`${entry.id}-b-${rIdx}-g-${gIdx}-d-${dIdx}`}>
                                    {dIdx > 0 && <span className="text-stone-600">, </span>}
                                    <span
                                      className={
                                        !die.kept
                                          ? "text-stone-600 line-through"
                                          : die.isCritical
                                            ? "font-bold text-amber-300"
                                            : die.isFumble
                                              ? "font-bold text-rose-400"
                                              : "text-stone-100"
                                      }
                                    >
                                      {die.value}
                                    </span>
                                  </span>
                                ))}
                                <span className="text-stone-500">]</span>
                                <span className="ml-0.5 text-stone-400">{group.notation}</span>
                              </span>
                            ))
                          ) : (
                            <span className="text-stone-300">{row.resolvedExpression}</span>
                          )}
                          {row.dice.length > 0 &&
                            (() => {
                              const diceSum = row.dice.reduce((acc, g) => acc + g.subtotal, 0);
                              const flatMod = row.total - diceSum;
                              if (flatMod === 0) return null;
                              return (
                                <span className="text-stone-400">
                                  {flatMod > 0 ? `+ ${flatMod}` : `- ${Math.abs(flatMod)}`}
                                </span>
                              );
                            })()}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <>
                    {/* Per-damage-type breakdown pills (for resistances/vulnerabilities) */}
                    {result.damageBreakdown && result.damageBreakdown.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {result.damageBreakdown.map((part) => (
                          <span
                            key={`${entry.id}-dmg-${part.damageType}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-rose-200"
                          >
                            <span>{part.total}</span>
                            <span className="text-[10px] font-semibold uppercase text-rose-300/80">
                              {formatDamageTypePt(part.damageType)}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Dice summary */}
                    {result.dice.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {result.dice.map((group, gIdx) => (
                          <span
                            key={`${entry.id}-g-${gIdx}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-stone-950 px-2 py-0.5 font-mono text-[11px] text-stone-300"
                          >
                            <span className="text-stone-500">{group.notation}:</span>
                            {group.rolls.map((die, dIdx) => (
                              <span
                                key={`${entry.id}-g-${gIdx}-d-${dIdx}`}
                                className={
                                  !die.kept
                                    ? "text-stone-600 line-through"
                                    : die.isCritical
                                      ? "font-bold text-amber-300"
                                      : die.isFumble
                                        ? "font-bold text-rose-400"
                                        : "text-stone-100"
                                }
                              >
                                {die.value}
                              </span>
                            ))}
                          </span>
                        ))}
                      </div>
                    )}
                  </>
                )}

                <button
                  type="button"
                  onClick={() => toggleExpand(entry.id)}
                  className="mt-2 text-[11px] font-medium text-amber-400/90 hover:text-amber-300"
                >
                  {expanded ? "▾ ocultar breakdown" : "▸ ver breakdown"}
                </button>

                {expanded && (
                  <div className="mt-2 flex flex-col gap-1 border-t border-stone-800 pt-2">
                    {result.steps.map((step, idx) => {
                      const hasDiceAndBonus =
                        step.phase === "base" &&
                        step.applied &&
                        step.dice &&
                        step.dice.length > 0 &&
                        step.formula.includes("+");

                      if (hasDiceAndBonus && step.dice) {
                        const diceSum = step.dice.reduce((sum, g) => sum + g.subtotal, 0);
                        const bonusSum = Math.floor(step.value - diceSum);
                        const diceLabel = step.dice
                          .map((g) => `${g.notation} [${g.rolls.map((r) => r.value).join(", ")}]`)
                          .join(" + ");
                        const prettyFormula = humanizeFormula(step.formula);
                        const resolvedBonus = stripLeadingDiceFromResolved(step.resolvedFormula);
                        const splitTerms = splitAdditiveBaseTerms(
                          prettyFormula,
                          resolvedBonus,
                          step.label,
                        );

                        return (
                          <div key={`${entry.id}-step-${idx}`} className="flex flex-col gap-1">
                            <div className="flex items-start justify-between gap-2 text-[11px] text-stone-200">
                              <span className="min-w-0 break-words">
                                <span className="mr-1.5 rounded bg-amber-500/20 px-1 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-300">
                                  dado
                                </span>
                                <span className="font-mono">{diceLabel}</span>
                              </span>
                              <span className="shrink-0 font-mono font-bold text-amber-200">
                                {diceSum}
                              </span>
                            </div>

                            {splitTerms ? (
                              splitTerms.map((term, tIdx) => (
                                <div
                                  key={`${entry.id}-step-${idx}-t-${tIdx}`}
                                  className="flex items-start justify-between gap-2 text-[11px] text-stone-300"
                                >
                                  <span className="min-w-0 break-words">
                                    <span className="mr-1.5 rounded bg-stone-800 px-1 py-0.5 font-mono text-[9px] uppercase text-stone-400">
                                      base
                                    </span>
                                    <span>{term.label}</span>
                                  </span>
                                  <span className="shrink-0 font-mono text-stone-200">
                                    {term.value >= 0 ? `+${term.value}` : String(term.value)}
                                  </span>
                                </div>
                              ))
                            ) : (
                              <div className="flex flex-col gap-0.5 text-[11px] text-stone-300">
                                <div className="flex items-start justify-between gap-2">
                                  <span className="min-w-0 break-words">
                                    <span className="mr-1.5 rounded bg-stone-800 px-1 py-0.5 font-mono text-[9px] uppercase text-stone-400">
                                      base
                                    </span>
                                    <span>{step.label}</span>
                                  </span>
                                  <span className="shrink-0 font-mono text-stone-200">
                                    {bonusSum >= 0 ? `+${bonusSum}` : String(bonusSum)}
                                  </span>
                                </div>
                                {prettyFormula && (
                                  <div className="pl-11 font-mono text-[10px] text-stone-400 break-words">
                                    {prettyFormula}
                                    {resolvedBonus && resolvedBonus !== prettyFormula
                                      ? ` = ${resolvedBonus}`
                                      : ""}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      }

                      return (
                        <div
                          key={`${entry.id}-step-${idx}`}
                          className={`flex items-start justify-between gap-2 text-[11px] ${
                            step.applied ? "text-stone-300" : "text-stone-500 line-through"
                          }`}
                        >
                          <span className="min-w-0 break-words">
                            <span className="mr-1.5 rounded bg-stone-800 px-1 py-0.5 font-mono text-[9px] uppercase text-stone-400">
                              {step.phase}
                            </span>
                            {step.label}
                            {step.damageType && (
                              <span className="ml-1 text-[10px] text-rose-300/80">
                                ({formatDamageTypePt(step.damageType)})
                              </span>
                            )}
                            {!step.applied && step.reasonIfIgnored && (
                              <span className="ml-1 text-[10px] text-stone-500 no-underline">
                                ({step.reasonIfIgnored})
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 font-mono">
                            {formatStepValue(step.phase, step.value)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
