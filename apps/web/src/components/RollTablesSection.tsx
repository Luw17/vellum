import {
  type AvailableRollTable,
  type CompositeTableRollResult,
  type EffectiveCharacter,
  type InventoryItem,
  rollCompositeTable,
  rollSubTable,
} from "@vellum/core";
import { useState } from "react";
import { D20Icon } from "./VellumIcons.js";

interface RollTablesSectionProps {
  tables: AvailableRollTable[];
  effective: EffectiveCharacter;
  onSendResultToFeed: (title: string, summaryText: string) => void;
  onRollEffectFormula?: (title: string, formula: string, subtitle: string) => void;
  onSaveToInventory: (item: InventoryItem) => void;
}

function extractFirstDiceFormula(text?: string): string | null {
  if (!text) return null;
  const match = /\b\d+d\d+(?:\s*[+-]\s*(?:\d+d\d+|\d+))?/i.exec(text);
  return match ? match[0] : null;
}

export function RollTablesSection({
  tables,
  effective,
  onSendResultToFeed,
  onRollEffectFormula,
  onSaveToInventory,
}: RollTablesSectionProps) {
  const [selectedId, setSelectedId] = useState<string>(tables[0]?.table.id ?? "");
  const [bonusBySubtable, setBonusBySubtable] = useState<Record<string, string>>({});
  const [effectBonusFormula, setEffectBonusFormula] = useState("");
  const [latestResult, setLatestResult] = useState<CompositeTableRollResult | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (tables.length === 0) return null;

  const current = tables.find((t) => t.table.id === selectedId) ?? tables[0];
  if (!current) return null;

  const { table, sourceName } = current;

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 3500);
  };

  const handleRollAll = () => {
    const res = rollCompositeTable(table, {
      bonusBySubtableId: bonusBySubtable,
      context: effective.variables,
      diceVars: effective.diceVars,
    });
    setLatestResult(res);
  };

  const handleRerollOne = (subtableId: string) => {
    const sub = table.subtables.find((s) => s.id === subtableId);
    if (!sub || !latestResult || latestResult.tableId !== table.id) return;
    const single = rollSubTable(sub, {
      bonusFormula: bonusBySubtable[sub.id],
      context: effective.variables,
      diceVars: effective.diceVars,
    });
    const nextResults = latestResult.results.map((r) => (r.subtableId === subtableId ? single : r));
    const lines = nextResults.map((r) => {
      const title = r.entry ? r.entry.title : `Resultado ${r.total}`;
      const desc = r.entry?.description ? ` — ${r.entry.description}` : "";
      return `${r.subtableName} (${r.total}): ${title}${desc}`;
    });
    setLatestResult({
      ...latestResult,
      results: nextResults,
      summaryText: `${table.name}\n${lines.join("\n")}`,
    });
  };

  const handleSavePotion = () => {
    if (!latestResult) return;
    const titles = latestResult.results
      .map((r) => r.entry?.title ?? `#${r.total}`)
      .filter(Boolean)
      .join(" + ");
    onSaveToInventory({
      id: `inv-tbl-${Date.now().toString(36)}`,
      name: `${table.name}: ${titles}`,
      quantity: 1,
      category: "potion",
      description: latestResult.summaryText,
      tags: ["tabela-rolavel", table.id],
    });
    flashNotice("Resultado salvo na Mochila!");
  };

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-purple-500/35 bg-stone-900/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {tables.map((item) => {
            const active = item.table.id === table.id;
            return (
              <button
                key={item.table.id}
                type="button"
                onClick={() => {
                  setSelectedId(item.table.id);
                  setLatestResult(null);
                }}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? "bg-purple-500/25 text-purple-200 ring-1 ring-purple-400/50"
                    : "bg-stone-950 text-stone-400 hover:text-stone-200"
                }`}
              >
                🎲 {item.table.name}
                <span className="ml-1 text-[10px] font-normal text-stone-400">
                  ({item.sourceName})
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleRollAll}
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-stone-950 shadow transition hover:bg-amber-400 active:scale-95"
        >
          <D20Icon className="h-4 w-4" />
          Rolar & Montar Efeito
        </button>
      </div>

      {table.description && <p className="text-xs text-stone-400">{table.description}</p>}

      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      {/* Subtables overview + optional per-subtable bonus */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {table.subtables.map((sub) => (
          <div
            key={sub.id}
            className="flex items-center justify-between gap-2 rounded-xl border border-stone-800 bg-stone-950 px-3 py-2"
          >
            <div className="min-w-0">
              <div className="text-xs font-bold text-stone-100">{sub.name}</div>
              <div className="font-mono text-[10px] text-amber-300">
                {sub.formula} ({sub.entries.length} opções)
              </div>
            </div>
            <input
              type="text"
              value={bonusBySubtable[sub.id] ?? sub.defaultBonusFormula ?? ""}
              onChange={(e) =>
                setBonusBySubtable((prev) => ({ ...prev, [sub.id]: e.target.value }))
              }
              placeholder="Bônus (ex.: +2d10)"
              className="w-28 rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 font-mono text-[11px] text-stone-100 placeholder:text-stone-500"
            />
          </div>
        ))}
      </div>

      {/* Assembled Effect Result Card */}
      {latestResult &&
        latestResult.tableId === table.id &&
        (() => {
          const primaryEffectEntry = latestResult.results.find(
            (r) => r.entry?.effectFormula,
          )?.entry;
          const fallbackFormula =
            primaryEffectEntry?.effectFormula ??
            latestResult.results
              .map((r) => extractFirstDiceFormula(r.entry?.description))
              .find((f): f is string => Boolean(f)) ??
            null;
          const entryMods = latestResult.results
            .map((r) => r.entry?.effectModifierFormula?.trim())
            .filter((m): m is string => Boolean(m));
          const extraMod = effectBonusFormula.trim();
          const combinedEffectFormula = fallbackFormula
            ? [
                fallbackFormula,
                ...entryMods.map((m) => (m.startsWith("+") || m.startsWith("-") ? m : `+ ${m}`)),
                ...(extraMod
                  ? [
                      extraMod.startsWith("+") || extraMod.startsWith("-")
                        ? extraMod
                        : `+ ${extraMod}`,
                    ]
                  : []),
              ].join(" ")
            : null;
          const effectType = primaryEffectEntry?.effectDamageType;

          return (
            <div className="flex flex-col gap-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display text-sm font-bold text-amber-200">
                  ✦ {table.name} — Efeito Montado ({sourceName})
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {combinedEffectFormula && onRollEffectFormula && (
                    <button
                      type="button"
                      onClick={() => {
                        onRollEffectFormula(
                          `${table.name} — Efeito`,
                          combinedEffectFormula,
                          effectType ? `Efeito (${effectType})` : "Efeito da Tabela",
                        );
                        flashNotice(`Rolado: ${combinedEffectFormula}`);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 py-1 font-mono text-[11px] font-bold text-rose-200 ring-1 ring-rose-500/40 hover:bg-rose-500/30"
                    >
                      <D20Icon className="h-3.5 w-3.5" />
                      Rolar Efeito ({combinedEffectFormula})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onSendResultToFeed(table.name, latestResult.summaryText);
                      flashNotice("Enviado para o Feed / Sala!");
                    }}
                    className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25"
                  >
                    Enviar no Feed
                  </button>
                  <button
                    type="button"
                    onClick={handleSavePotion}
                    className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                  >
                    + Salvar na Mochila
                  </button>
                </div>
              </div>

              {/* Optional Effect Dice Modifier (e.g. +2d10 Trouble Brewing) */}
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone-400">
                <span>Mod. nos dados do efeito (ex.: +2d10 Trouble Brewing):</span>
                <input
                  type="text"
                  value={effectBonusFormula}
                  onChange={(e) => setEffectBonusFormula(e.target.value)}
                  placeholder="+2d10 ou -1d10"
                  className="w-32 rounded-lg border border-stone-800 bg-stone-950 px-2 py-1 font-mono text-[11px] text-stone-100 placeholder:text-stone-500"
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {latestResult.results.map((r) => (
                  <div
                    key={r.subtableId}
                    className="flex flex-col gap-1 rounded-xl border border-stone-800 bg-stone-950/90 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-purple-300">
                        {r.subtableName}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-xs font-black text-amber-300">
                          {r.total}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRerollOne(r.subtableId)}
                          title={`Rerolar apenas ${r.subtableName}`}
                          className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] font-semibold text-stone-300 hover:bg-stone-700 hover:text-amber-200"
                        >
                          ↻ Rerolar
                        </button>
                      </div>
                    </div>
                    <div className="text-sm font-bold text-stone-100">
                      {r.entry ? r.entry.title : `Resultado ${r.total}`}
                    </div>
                    {r.entry?.description && (
                      <p className="whitespace-pre-line text-[11px] leading-relaxed text-stone-300">
                        {r.entry.description}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
    </div>
  );
}
