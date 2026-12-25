import type { ResolvedClassDie } from "@vellum/core";
import { useState } from "react";
import { D20Icon } from "./VellumIcons.js";

interface ClassDiceModalProps {
  open: boolean;
  classDice: ResolvedClassDie[];
  overrides: Record<string, string>;
  onClose: () => void;
  onUpdateOverrides: (next: Record<string, string>) => void;
  onRollDie: (name: string, die: string) => void;
}

export function ClassDiceModal({
  open,
  classDice,
  overrides,
  onClose,
  onUpdateOverrides,
  onRollDie,
}: ClassDiceModalProps) {
  const [newId, setNewId] = useState("");
  const [newDie, setNewDie] = useState("1d6");

  if (!open) return null;

  const setDieOverride = (id: string, value: string) => {
    const next = { ...overrides };
    const trimmed = value.trim();
    if (!trimmed) {
      delete next[id];
    } else {
      next[id] = trimmed;
    }
    onUpdateOverrides(next);
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const slug = newId
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    if (!slug || !newDie.trim()) return;
    setDieOverride(slug, newDie.trim());
    setNewId("");
    setNewDie("1d6");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-stone-700 bg-stone-950 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-stone-800 px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-stone-100">
              Dados Progressivos de Classe
            </h2>
            <p className="mt-0.5 text-xs text-stone-400">
              Use em qualquer fórmula como{" "}
              <code className="rounded bg-stone-900 px-1 py-0.5 font-mono text-amber-300">
                @die.&lt;id&gt;
              </code>
              . Você pode sobrescrever qualquer dado caso o Mestre melhore a habilidade antes do
              nível padrão.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-stone-900 px-2.5 py-1 text-sm text-stone-400 hover:text-stone-100"
          >
            ×
          </button>
        </div>

        <div className="flex flex-col gap-3 overflow-y-auto px-5 py-4">
          {classDice.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-800 p-4 text-center text-xs text-stone-500">
              Nenhum dado progressivo ativo ainda. Crie um dado personalizado abaixo (ex.:{" "}
              <code>hemolise</code> = <code>1d6</code>) para usar em fórmulas.
            </div>
          ) : (
            classDice.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-800 bg-stone-900/70 p-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-stone-100">{entry.name}</span>
                    <code className="rounded bg-stone-950 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                      @die.{entry.id}
                    </code>
                  </div>
                  <div className="mt-0.5 text-[10px] text-stone-500">
                    {entry.sourceClassName
                      ? `${entry.sourceClassName} (padrão do nível: ${entry.baseDie})`
                      : "Dado personalizado na ficha"}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={overrides[entry.id] ?? entry.die}
                    onChange={(e) => setDieOverride(entry.id, e.target.value)}
                    aria-label={`Dado de ${entry.name}`}
                    className="w-20 rounded-lg border border-stone-700 bg-stone-950 px-2 py-1 text-center font-mono text-xs font-bold text-amber-300"
                  />
                  <button
                    type="button"
                    onClick={() => onRollDie(entry.name, entry.die)}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1 text-xs font-bold text-amber-300 hover:bg-amber-500/30"
                  >
                    <D20Icon className="h-3.5 w-3.5" />
                    Rolar
                  </button>
                  {entry.isOverridden && (
                    <button
                      type="button"
                      onClick={() => setDieOverride(entry.id, "")}
                      title={
                        entry.sourceClassId ? "Voltar ao padrão da classe" : "Remover dado custom"
                      }
                      className="rounded-lg bg-stone-800 px-2 py-1 text-[10px] text-stone-300 hover:text-rose-300"
                    >
                      {entry.sourceClassId ? "Padrão" : "×"}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}

          <form
            onSubmit={handleAddCustom}
            className="mt-1 flex flex-wrap items-center gap-2 rounded-xl border border-stone-800 bg-stone-950 p-3"
          >
            <input
              type="text"
              value={newId}
              onChange={(e) => setNewId(e.target.value)}
              placeholder="ID do dado (ex.: hemolise)"
              className="min-w-[9rem] flex-1 rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
            />
            <input
              type="text"
              value={newDie}
              onChange={(e) => setNewDie(e.target.value)}
              placeholder="1d6"
              className="w-20 rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-center font-mono text-xs text-amber-300"
            />
            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-stone-950 hover:bg-amber-400"
            >
              + Dado
            </button>
          </form>
        </div>

        <div className="flex justify-end border-t border-stone-800 bg-stone-900/50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-stone-800 px-4 py-1.5 text-xs font-bold text-stone-100 hover:bg-stone-700"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
}
