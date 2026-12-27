import { useState } from "react";
import { type TagOption, formatTagPt } from "../i18n.js";

interface MultiSelectChipsProps {
  options: TagOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  allowCustom?: boolean;
  customPlaceholder?: string;
  accent?: "amber" | "rose" | "emerald";
}

export function MultiSelectChips({
  options,
  selected,
  onChange,
  allowCustom = false,
  customPlaceholder = "Outra (opcional)...",
  accent = "amber",
}: MultiSelectChipsProps) {
  const [customInput, setCustomInput] = useState("");
  const safeSelected = (Array.isArray(selected) ? selected : []).filter(
    (s): s is string => typeof s === "string" && s.trim().length > 0,
  );
  const selectedSet = new Set(safeSelected.map((s) => s.trim().toLowerCase()));
  const optionValues = new Set(options.map((o) => o.value.toLowerCase()));
  const customSelected = safeSelected.filter((s) => !optionValues.has(s.trim().toLowerCase()));

  const activeClass =
    accent === "rose"
      ? "border-rose-500/50 bg-rose-500/20 text-rose-200"
      : accent === "emerald"
        ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-200"
        : "border-amber-500/50 bg-amber-500/20 text-amber-200";

  const toggle = (val: string) => {
    const key = val.trim().toLowerCase();
    if (selectedSet.has(key)) {
      onChange(safeSelected.filter((s) => s.trim().toLowerCase() !== key));
    } else {
      onChange([...safeSelected, key]);
    }
  };

  const addCustom = () => {
    const clean = customInput.trim().toLowerCase();
    if (!clean) return;
    if (!selectedSet.has(clean)) {
      onChange([...safeSelected, clean]);
    }
    setCustomInput("");
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-1">
        {options.map((opt) => {
          const isActive = selectedSet.has(opt.value.toLowerCase());
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => toggle(opt.value)}
              className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                isActive
                  ? activeClass
                  : "border-stone-800 bg-stone-950 text-stone-400 hover:border-stone-600 hover:text-stone-200"
              }`}
            >
              {isActive ? "✓ " : ""}
              {opt.label}
            </button>
          );
        })}

        {customSelected.map((tag) => (
          <button
            key={tag}
            type="button"
            onClick={() => toggle(tag)}
            className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${activeClass}`}
            title="Clique para remover"
          >
            ✓ {formatTagPt(tag)} ×
          </button>
        ))}
      </div>

      {allowCustom && (
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addCustom();
              }
            }}
            placeholder={customPlaceholder}
            className="flex-1 rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1 text-xs text-stone-100 placeholder:text-stone-600"
          />
          <button
            type="button"
            onClick={addCustom}
            className="rounded-lg bg-stone-800 px-2.5 py-1 text-[11px] font-bold text-stone-200 hover:bg-stone-700"
          >
            + Adicionar
          </button>
        </div>
      )}
    </div>
  );
}
