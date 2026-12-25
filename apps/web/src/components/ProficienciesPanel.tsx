import {
  type ArmorType,
  type CharacterProficiencies,
  type EffectiveCharacter,
  type ProficiencyLevel,
  type Ruleset,
  STANDARD_LANGUAGES,
  STANDARD_SENSES,
  STANDARD_TOOLS,
  type ToolProficiencyEntry,
  createEmptyProficiencies,
} from "@vellum/core";
import { useState } from "react";
import { formatSigned } from "../types.js";
import { Tooltip } from "./Tooltip.js";
import { D20Icon, InfoIcon } from "./VellumIcons.js";

interface ProficienciesPanelProps {
  ruleset: Ruleset;
  effective: EffectiveCharacter;
  proficiencies?: CharacterProficiencies;
  onUpdateProficiencies: (next: CharacterProficiencies) => void;
  onRollTool: (tool: ToolProficiencyEntry, attributeOverride?: string) => void;
}

const PROF_CYCLE: ProficiencyLevel[] = ["proficient", "expertise", "half", "none"];

const PROF_META: Record<ProficiencyLevel, { symbol: string; label: string; cls: string }> = {
  none: { symbol: "○", label: "Sem prof.", cls: "text-stone-500" },
  half: { symbol: "◐", label: "Meia", cls: "text-sky-400" },
  proficient: { symbol: "●", label: "Proficiente", cls: "text-amber-400" },
  expertise: { symbol: "★", label: "Especializ. (2×)", cls: "text-emerald-400" },
};

const ARMOR_OPTIONS: Array<{ id: ArmorType; label: string }> = [
  { id: "light", label: "Armaduras Leves" },
  { id: "medium", label: "Armaduras Médias" },
  { id: "heavy", label: "Armaduras Pesadas" },
  { id: "shield", label: "Escudos" },
];

export function ProficienciesPanel({
  ruleset,
  effective,
  proficiencies,
  onUpdateProficiencies,
  onRollTool,
}: ProficienciesPanelProps) {
  const empty = createEmptyProficiencies();
  const profs: CharacterProficiencies = {
    armors: Array.isArray(proficiencies?.armors) ? proficiencies.armors : empty.armors,
    weapons: Array.isArray(proficiencies?.weapons) ? proficiencies.weapons : empty.weapons,
    tools: Array.isArray(proficiencies?.tools) ? proficiencies.tools : empty.tools,
    languages: Array.isArray(proficiencies?.languages) ? proficiencies.languages : empty.languages,
    senses: Array.isArray(proficiencies?.senses) ? proficiencies.senses : empty.senses,
  };

  const [customWeapon, setCustomWeapon] = useState("");
  const [selectedStdTool, setSelectedStdTool] = useState(STANDARD_TOOLS[0]?.id ?? "thieves_tools");
  const [customToolName, setCustomToolName] = useState("");
  const [customToolAttr, setCustomToolAttr] = useState("dex");
  const [toolAttrOverrides, setToolAttrOverrides] = useState<Record<string, string>>({});
  const [customLang, setCustomLang] = useState("");
  const [customSense, setCustomSense] = useState("");

  const toggleArmor = (armorType: ArmorType) => {
    const exists = profs.armors.includes(armorType);
    onUpdateProficiencies({
      ...profs,
      armors: exists ? profs.armors.filter((a) => a !== armorType) : [...profs.armors, armorType],
    });
  };

  const toggleWeaponEntry = (key: string) => {
    const norm = key.trim();
    if (!norm) return;
    const exists = profs.weapons.some((w) => w.toLowerCase() === norm.toLowerCase());
    onUpdateProficiencies({
      ...profs,
      weapons: exists
        ? profs.weapons.filter((w) => w.toLowerCase() !== norm.toLowerCase())
        : [...profs.weapons, norm],
    });
  };

  const handleAddStandardTool = () => {
    const preset = STANDARD_TOOLS.find((t) => t.id === selectedStdTool);
    if (!preset) return;
    if (profs.tools.some((t) => t.id === preset.id)) return;
    onUpdateProficiencies({
      ...profs,
      tools: [
        ...profs.tools,
        {
          id: preset.id,
          name: preset.name,
          defaultAttribute: preset.defaultAttribute,
          proficiency: "proficient",
        },
      ],
    });
  };

  const handleAddCustomTool = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customToolName.trim();
    if (!trimmed) return;
    const id = trimmed
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[^a-z0-9]+/g, "_");
    if (profs.tools.some((t) => t.id === id)) return;
    onUpdateProficiencies({
      ...profs,
      tools: [
        ...profs.tools,
        {
          id,
          name: trimmed,
          defaultAttribute: customToolAttr,
          proficiency: "proficient",
        },
      ],
    });
    setCustomToolName("");
  };

  const cycleToolProf = (toolId: string) => {
    onUpdateProficiencies({
      ...profs,
      tools: profs.tools.map((t) => {
        if (t.id !== toolId) return t;
        const next =
          PROF_CYCLE[(PROF_CYCLE.indexOf(t.proficiency) + 1) % PROF_CYCLE.length] ?? "proficient";
        return { ...t, proficiency: next };
      }),
    });
  };

  const removeTool = (toolId: string) => {
    onUpdateProficiencies({
      ...profs,
      tools: profs.tools.filter((t) => t.id !== toolId),
    });
  };

  const toggleLanguage = (lang: string) => {
    const exists = profs.languages.some((l) => l.toLowerCase() === lang.toLowerCase());
    onUpdateProficiencies({
      ...profs,
      languages: exists
        ? profs.languages.filter((l) => l.toLowerCase() !== lang.toLowerCase())
        : [...profs.languages, lang],
    });
  };

  const toggleSense = (sense: string) => {
    const current = profs.senses ?? [];
    const exists = current.some((s) => s.toLowerCase() === sense.toLowerCase());
    onUpdateProficiencies({
      ...profs,
      senses: exists
        ? current.filter((s) => s.toLowerCase() !== sense.toLowerCase())
        : [...current, sense],
    });
  };

  const previewToolBonus = (tool: ToolProficiencyEntry, attrId: string): number => {
    const attrMod = effective.attributes[attrId]?.mod ?? 0;
    const pb = effective.proficiencyBonus;
    const profVal =
      tool.proficiency === "expertise"
        ? pb * 2
        : tool.proficiency === "proficient"
          ? pb
          : tool.proficiency === "half"
            ? Math.floor(pb / 2)
            : 0;
    return attrMod + profVal;
  };

  const specificWeapons = profs.weapons.filter(
    (w) => w.toLowerCase() !== "simple" && w.toLowerCase() !== "martial",
  );

  return (
    <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* LEFT (6 cols): Armor & Weapon Proficiencies + Languages & Senses */}
      <div className="flex flex-col gap-4 lg:col-span-6">
        {/* Armors & Shields */}
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
          <div className="flex items-center gap-1.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
              Proficiências com Armaduras & Escudos
            </h2>
            <Tooltip content="Define quais armaduras seu personagem domina. Armaduras equipadas sem proficiência exibem alerta na aba Equipamentos.">
              <span className="cursor-help text-stone-500">
                <InfoIcon />
              </span>
            </Tooltip>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {ARMOR_OPTIONS.map((opt) => {
              const active = profs.armors.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleArmor(opt.id)}
                  className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                    active
                      ? "border-amber-500/50 bg-amber-500/15 text-amber-200"
                      : "border-stone-800 bg-stone-950 text-stone-400 hover:text-stone-200"
                  }`}
                >
                  {active ? "✓ " : ""}
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Weapons */}
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
          <div className="flex items-center gap-1.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
              Proficiências com Armas
            </h2>
            <Tooltip content="Integra direto com o Módulo de Armas: armas com proficiência somam automaticamente seu Bônus de Proficiência (+PB) no ataque.">
              <span className="cursor-help text-stone-500">
                <InfoIcon />
              </span>
            </Tooltip>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            {[
              { id: "simple", label: "Armas Simples" },
              { id: "martial", label: "Armas Marciais" },
            ].map((opt) => {
              const active = profs.weapons.some((w) => w.toLowerCase() === opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleWeaponEntry(opt.id)}
                  className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                    active
                      ? "border-amber-500/50 bg-amber-500/15 text-amber-200"
                      : "border-stone-800 bg-stone-950 text-stone-400 hover:text-stone-200"
                  }`}
                >
                  {active ? "✓ " : ""}
                  {opt.label}
                </button>
              );
            })}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!customWeapon.trim()) return;
              toggleWeaponEntry(customWeapon.trim());
              setCustomWeapon("");
            }}
            className="mt-3 flex gap-2"
          >
            <input
              type="text"
              value={customWeapon}
              onChange={(e) => setCustomWeapon(e.target.value)}
              placeholder="Arma específica (ex.: Rapieira, Espada Longa, Arco Longo)"
              className="flex-1 rounded-xl border border-stone-800 bg-stone-950 px-3 py-1.5 text-xs text-stone-100 placeholder:text-stone-500"
            />
            <button
              type="submit"
              className="rounded-xl bg-stone-800 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-stone-700"
            >
              + Arma
            </button>
          </form>

          {specificWeapons.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {specificWeapons.map((w) => (
                <span
                  key={w}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1 text-xs text-stone-200"
                >
                  {w}
                  <button
                    type="button"
                    onClick={() => toggleWeaponEntry(w)}
                    className="text-stone-500 hover:text-rose-400"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Languages & Senses */}
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
            Idiomas ({profs.languages.length}) & Sentidos
          </h2>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {STANDARD_LANGUAGES.map((lang) => {
              const active = profs.languages.some((l) => l.toLowerCase() === lang.toLowerCase());
              return (
                <button
                  key={lang}
                  type="button"
                  onClick={() => toggleLanguage(lang)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                      : "bg-stone-950 text-stone-500 hover:text-stone-300"
                  }`}
                >
                  {lang}
                </button>
              );
            })}
            {profs.languages
              .filter(
                (l) => !STANDARD_LANGUAGES.some((std) => std.toLowerCase() === l.toLowerCase()),
              )
              .map((extra) => (
                <button
                  key={extra}
                  type="button"
                  onClick={() => toggleLanguage(extra)}
                  className="rounded-lg bg-purple-500/20 px-2.5 py-1 text-[11px] font-semibold text-purple-200 ring-1 ring-purple-500/40"
                >
                  {extra} ×
                </button>
              ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!customLang.trim()) return;
              toggleLanguage(customLang.trim());
              setCustomLang("");
            }}
            className="mt-2.5 flex gap-2"
          >
            <input
              type="text"
              value={customLang}
              onChange={(e) => setCustomLang(e.target.value)}
              placeholder="Idioma extra da campanha..."
              className="flex-1 rounded-xl border border-stone-800 bg-stone-950 px-3 py-1.5 text-xs text-stone-100"
            />
            <button
              type="submit"
              className="rounded-xl bg-stone-800 px-3 py-1.5 text-xs font-bold text-stone-200 hover:bg-stone-700"
            >
              + Idioma
            </button>
          </form>

          {/* Senses */}
          <div className="mt-4 border-t border-stone-800 pt-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
              Sentidos Especiais
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {STANDARD_SENSES.map((sense) => {
                const active = (profs.senses ?? []).some(
                  (s) => s.toLowerCase() === sense.toLowerCase(),
                );
                return (
                  <button
                    key={sense}
                    type="button"
                    onClick={() => toggleSense(sense)}
                    className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                      active
                        ? "bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40"
                        : "bg-stone-950 text-stone-500 hover:text-stone-300"
                    }`}
                  >
                    {sense}
                  </button>
                );
              })}
              {(profs.senses ?? [])
                .filter(
                  (s) => !STANDARD_SENSES.some((std) => std.toLowerCase() === s.toLowerCase()),
                )
                .map((extra) => (
                  <button
                    key={extra}
                    type="button"
                    onClick={() => toggleSense(extra)}
                    className="rounded-lg bg-sky-500/20 px-2 py-1 text-[11px] font-semibold text-sky-200 ring-1 ring-sky-500/40"
                  >
                    {extra} ×
                  </button>
                ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!customSense.trim()) return;
                toggleSense(customSense.trim());
                setCustomSense("");
              }}
              className="mt-2 flex gap-2"
            >
              <input
                type="text"
                value={customSense}
                onChange={(e) => setCustomSense(e.target.value)}
                placeholder="Sentido personalizado (ex.: Telepatia 9m)"
                className="flex-1 rounded-xl border border-stone-800 bg-stone-950 px-3 py-1.5 text-xs text-stone-100"
              />
              <button
                type="submit"
                className="rounded-xl bg-stone-800 px-3 py-1.5 text-xs font-bold text-stone-200 hover:bg-stone-700"
              >
                + Sentido
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* RIGHT (6 cols): Tools & Kits with 1-click Roll */}
      <div className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-6">
        <div className="flex items-center gap-1.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
            Ferramentas & Kits ({profs.tools.length})
          </h2>
          <Tooltip content="Clique no símbolo (●/★) para alternar entre Proficiente e Especialização (2×PB). Você pode trocar o atributo antes de rolar o teste.">
            <span className="cursor-help text-stone-500">
              <InfoIcon />
            </span>
          </Tooltip>
        </div>

        {/* Add standard tool */}
        <div className="flex gap-2">
          <select
            value={selectedStdTool}
            onChange={(e) => setSelectedStdTool(e.target.value)}
            className="flex-1 rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-200"
          >
            {STANDARD_TOOLS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.defaultAttribute.toUpperCase()})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleAddStandardTool}
            className="rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400"
          >
            + Adicionar
          </button>
        </div>

        {/* Add custom tool */}
        <form onSubmit={handleAddCustomTool} className="flex gap-2">
          <input
            type="text"
            value={customToolName}
            onChange={(e) => setCustomToolName(e.target.value)}
            placeholder="Ou crie ferramenta customizada (ex.: Kit de Runas)"
            className="flex-1 rounded-xl border border-stone-800 bg-stone-950 px-3 py-1.5 text-xs text-stone-100"
          />
          <select
            value={customToolAttr}
            onChange={(e) => setCustomToolAttr(e.target.value)}
            className="rounded-xl border border-stone-800 bg-stone-950 px-2 py-1.5 text-xs text-stone-200"
          >
            {ruleset.attributes.map((a) => (
              <option key={a.id} value={a.id}>
                {a.shortName}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="rounded-xl bg-stone-800 px-3 py-1.5 text-xs font-bold text-stone-200 hover:bg-stone-700"
          >
            + Criar
          </button>
        </form>

        {/* Tool list */}
        {profs.tools.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-800 p-6 text-center text-xs text-stone-500">
            Nenhuma ferramenta adicionada ainda. Selecione um kit acima para rolar testes com
            proficiência ou especialização.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {profs.tools.map((tool) => {
              const attrId = toolAttrOverrides[tool.id] ?? tool.defaultAttribute;
              const bonus = previewToolBonus(tool, attrId);
              const meta = PROF_META[tool.proficiency];
              return (
                <div
                  key={tool.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-800 bg-stone-950/90 px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => cycleToolProf(tool.id)}
                      title={`Nível: ${meta.label} (clique para alternar)`}
                      className={`text-sm font-bold ${meta.cls}`}
                    >
                      {meta.symbol}
                    </button>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-stone-100">{tool.name}</div>
                      <div className="text-[10px] text-stone-500">{meta.label}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <select
                      value={attrId}
                      onChange={(e) =>
                        setToolAttrOverrides((prev) => ({ ...prev, [tool.id]: e.target.value }))
                      }
                      aria-label="Atributo do teste"
                      className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 font-mono text-[11px] text-stone-300"
                    >
                      {ruleset.attributes.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.shortName}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => onRollTool(tool, attrId)}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1 font-mono text-xs font-bold text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-500/25"
                    >
                      <D20Icon className="h-3.5 w-3.5" />
                      {formatSigned(bonus)}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeTool(tool.id)}
                      title="Remover ferramenta"
                      className="rounded-lg bg-stone-900 px-1.5 py-1 text-xs text-stone-500 hover:text-rose-400"
                    >
                      ×
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
