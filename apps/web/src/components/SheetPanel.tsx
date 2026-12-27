import type {
  BaseCharacter,
  ClassDefinition,
  EffectiveCharacter,
  ProficiencyLevel,
  Ruleset,
} from "@vellum/core";
import { useState } from "react";
import { formatSigned } from "../types.js";
import { Tooltip } from "./Tooltip.js";
import { InfoIcon } from "./VellumIcons.js";

interface SheetPanelProps {
  ruleset: Ruleset;
  base: BaseCharacter;
  effective: EffectiveCharacter;
  showXp?: boolean;
  classCatalog: Record<string, ClassDefinition>;
  onRollAttribute: (attributeId: string) => void;
  onRollSave: (attributeId: string) => void;
  onRollSkill: (skillId: string) => void;
  onUpdateAttributeBase: (attributeId: string, value: number) => void;
  onUpdateXp: (nextXp: number) => void;
  onCycleSkillProficiency: (skillId: string) => void;
  onChangeClassLevel: (classId: string, delta: number) => void;
  onOpenClassesTab: () => void;
}

const PROF_BADGE: Record<ProficiencyLevel, { symbol: string; title: string; cls: string }> = {
  none: { symbol: "○", title: "Sem proficiência", cls: "text-stone-600" },
  half: { symbol: "◐", title: "Meia proficiência", cls: "text-sky-400" },
  proficient: { symbol: "●", title: "Proficiente", cls: "text-amber-400" },
  expertise: { symbol: "★", title: "Especialização (2×)", cls: "text-emerald-400" },
};

export function SheetPanel({
  ruleset,
  base,
  effective,
  showXp = true,
  classCatalog,
  onRollAttribute,
  onRollSave,
  onRollSkill,
  onUpdateAttributeBase,
  onUpdateXp,
  onCycleSkillProficiency,
  onChangeClassLevel,
  onOpenClassesTab,
}: SheetPanelProps) {
  const [skillQuery, setSkillQuery] = useState("");
  const [editScores, setEditScores] = useState(false);

  const filteredSkills = ruleset.skills.filter((skill) =>
    skill.name.toLowerCase().includes(skillQuery.trim().toLowerCase()),
  );

  return (
    <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left column: Attributes + Multiclass + Optional XP */}
      <div className="flex flex-col gap-5 lg:col-span-5">
        {/* Attributes Grid */}
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
                Atributos & Salvaguardas
              </h2>
              <Tooltip content="Toque no modificador para rolar teste de atributo, ou em Salv. para rolar salvaguarda. Use 'Editar base' para alterar os valores permanentes.">
                <span className="cursor-help text-stone-500 hover:text-stone-300">
                  <InfoIcon />
                </span>
              </Tooltip>
            </div>
            <button
              type="button"
              onClick={() => setEditScores((prev) => !prev)}
              className="text-xs font-medium text-amber-400 hover:text-amber-300"
            >
              {editScores ? "Concluir" : "Editar base"}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {ruleset.attributes.map((attrDef) => {
              const eff = effective.attributes[attrDef.id];
              const save = effective.savingThrows[attrDef.id];
              const baseVal = base.attributes[attrDef.id] ?? 10;
              const changedByEffects = eff && eff.score !== baseVal;

              return (
                <div
                  key={attrDef.id}
                  className="flex flex-col rounded-2xl border border-stone-800 bg-stone-900/80 p-2"
                >
                  <button
                    type="button"
                    onClick={() => onRollAttribute(attrDef.id)}
                    className="flex flex-col items-center rounded-xl py-1 transition hover:bg-stone-800/80"
                  >
                    <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                      {attrDef.shortName}
                    </span>
                    <span className="font-mono text-xl font-black text-stone-50">
                      {formatSigned(eff?.mod ?? 0)}
                    </span>
                    <span
                      className={`font-mono text-[11px] ${
                        changedByEffects ? "font-semibold text-amber-300" : "text-stone-400"
                      }`}
                    >
                      {eff?.score ?? baseVal}
                      {changedByEffects ? ` (${baseVal})` : ""}
                    </span>
                  </button>

                  {editScores ? (
                    <div className="mt-1 flex items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateAttributeBase(attrDef.id, Math.max(1, baseVal - 1))}
                        className="h-6 w-6 rounded bg-stone-800 font-mono text-xs hover:bg-stone-700"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateAttributeBase(attrDef.id, Math.min(30, baseVal + 1))}
                        className="h-6 w-6 rounded bg-stone-800 font-mono text-xs hover:bg-stone-700"
                      >
                        +
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRollSave(attrDef.id)}
                      className="mt-1 rounded-lg bg-stone-950/90 px-1.5 py-1 text-[10px] text-stone-400 transition hover:bg-stone-800 hover:text-stone-200"
                    >
                      Salv.{" "}
                      <span className="font-mono font-semibold">
                        {formatSigned(save?.bonus ?? 0)}
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Optional XP Card (controlled by Campaign settings) */}
        {showXp && (
          <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
                  Experiência (XP)
                </h2>
                <Tooltip content="Campo opcional para acompanhar o XP da campanha. O Mestre pode ativar ou ocultar nas regras da campanha.">
                  <span className="cursor-help text-stone-500 hover:text-stone-300">
                    <InfoIcon />
                  </span>
                </Tooltip>
              </div>
              <span className="text-[10px] uppercase tracking-wider text-stone-500">Opcional</span>
            </div>
            <div className="mt-2.5 flex items-center gap-2">
              <input
                type="number"
                min={0}
                value={base.xp ?? 0}
                onChange={(e) => onUpdateXp(Math.max(0, Number.parseInt(e.target.value, 10) || 0))}
                className="flex-1 rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 font-mono text-sm font-bold text-amber-300 focus:border-amber-500/60 focus:outline-none"
              />
              {[100, 300, 500].map((inc) => (
                <button
                  key={inc}
                  type="button"
                  onClick={() => onUpdateXp((base.xp ?? 0) + inc)}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-300 hover:border-amber-500/40 hover:text-amber-200"
                >
                  +{inc}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Multiclass & Class Catalog */}
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
              Classes (Multiclasse)
            </h2>
            <button
              type="button"
              onClick={onOpenClassesTab}
              className="text-xs font-semibold text-amber-400 hover:text-amber-300"
            >
              Gerenciar Classes →
            </button>
          </div>

          <div className="mt-2 flex flex-col gap-1.5">
            {base.classes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-stone-800 bg-stone-950/60 p-3 text-center">
                <p className="text-xs text-stone-400">
                  Nenhuma classe selecionada ainda. Escolha uma classe padrão ou crie sua classe
                  personalizada para definir HP inicial, salvaguardas e habilidades.
                </p>
                <button
                  type="button"
                  onClick={onOpenClassesTab}
                  className="mt-2.5 rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-stone-950 hover:bg-amber-400"
                >
                  Escolher ou Criar Classe →
                </button>
              </div>
            ) : (
              base.classes.map((entry) => {
                const def = classCatalog[entry.classId];
                const subName = def?.subclasses?.find((s) => s.id === entry.subclassId)?.name;
                return (
                  <div
                    key={entry.classId}
                    className="flex items-center justify-between rounded-xl bg-stone-950/80 px-2.5 py-2"
                  >
                    <div>
                      <div className="text-xs font-bold text-stone-100">
                        {def?.name ?? entry.classId}
                        {entry.subclassId && (
                          <span className="ml-1.5 font-normal text-stone-400">
                            ({subName ?? entry.subclassId})
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-stone-500">
                        d{def?.hitDie ?? 8} •{" "}
                        {def?.features.filter((f) => {
                          const reqSub = f.requiredSubclassId ?? f.subclassId;
                          return (
                            entry.level >= f.minLevel && (!reqSub || reqSub === entry.subclassId)
                          );
                        }).length ?? 0}{" "}
                        habilidade(s) ativa(s)
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onChangeClassLevel(entry.classId, -1)}
                        className="h-6 w-6 rounded bg-stone-800 font-mono text-xs hover:bg-stone-700"
                      >
                        -
                      </button>
                      <span className="w-6 text-center font-mono text-xs font-bold text-amber-300">
                        {entry.level}
                      </span>
                      <button
                        type="button"
                        onClick={() => onChangeClassLevel(entry.classId, 1)}
                        className="h-6 w-6 rounded bg-stone-800 font-mono text-xs hover:bg-stone-700"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Right column: Skills in spacious 2-column grid on desktop */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-7">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">Perícias</h2>
            <Tooltip content="Toque no símbolo à esquerda para alternar proficiência: ○ Nenhuma, ◐ Meia, ● Proficiente, ★ Especialização (2× PB).">
              <span className="cursor-help text-stone-500 hover:text-stone-300">
                <InfoIcon />
              </span>
            </Tooltip>
          </div>
          <span className="text-[11px] text-stone-500">
            Percepção Passiva:{" "}
            <strong className="font-mono text-stone-200">
              {effective.combat.passivePerception}
            </strong>
          </span>
        </div>

        <input
          type="text"
          value={skillQuery}
          onChange={(e) => setSkillQuery(e.target.value)}
          placeholder="Pesquisar perícia..."
          className="mt-2.5 w-full rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100 placeholder:text-stone-500 focus:border-amber-500/60 focus:outline-none"
        />

        <div className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
          {filteredSkills.map((skillDef) => {
            const eff = effective.skills[skillDef.id];
            const prof = eff?.proficiency ?? "none";
            const badge = PROF_BADGE[prof];
            return (
              <div key={skillDef.id} className="flex items-center justify-between py-1.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onCycleSkillProficiency(skillDef.id)}
                    title={badge.title}
                    className={`w-5 text-center text-sm ${badge.cls} hover:scale-110`}
                  >
                    {badge.symbol}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRollSkill(skillDef.id)}
                    className="text-left text-xs text-stone-200 hover:text-amber-300"
                  >
                    {skillDef.name}
                    <span className="ml-1.5 text-[10px] uppercase text-stone-500">
                      {skillDef.defaultAttribute}
                    </span>
                    {effective.disadvantageTags.includes(`skill:${skillDef.id}`) && (
                      <span className="ml-1.5 rounded bg-rose-500/15 px-1 py-0.5 text-[9px] font-bold text-rose-300">
                        Desv.
                      </span>
                    )}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onRollSkill(skillDef.id)}
                  className="rounded-lg bg-stone-950 px-2 py-0.5 font-mono text-xs font-semibold text-stone-100 hover:bg-stone-800"
                >
                  {formatSigned(eff?.bonus ?? 0)}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
