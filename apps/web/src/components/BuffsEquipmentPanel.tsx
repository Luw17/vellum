import type {
  DurationType,
  Effect,
  EquipmentCategory,
  EquipmentItem,
  ModifierPhase,
} from "@vellum/core";
import { useState } from "react";

interface BuffsEquipmentPanelProps {
  effects: Effect[];
  equipment: EquipmentItem[];
  onToggleEffect: (effectId: string) => void;
  onRemoveEffect: (effectId: string) => void;
  onAddEffect: (effect: Effect) => void;
  onToggleEquipment: (itemId: string) => void;
  onAddEquipment: (item: EquipmentItem) => void;
}

const DURATION_LABEL: Record<DurationType, string> = {
  permanent: "Permanente",
  scene: "Cena",
  rounds: "Rodadas",
  turns: "Turnos",
  concentration: "Conc.",
};

export function BuffsEquipmentPanel({
  effects,
  equipment,
  onToggleEffect,
  onRemoveEffect,
  onAddEffect,
  onToggleEquipment,
  onAddEquipment,
}: BuffsEquipmentPanelProps) {
  const [showBuffForm, setShowBuffForm] = useState(false);
  const [buffName, setBuffName] = useState("");
  const [buffTarget, setBuffTarget] = useState("roll:damage");
  const [buffPhase, setBuffPhase] = useState<ModifierPhase>("flat");
  const [buffFormula, setBuffFormula] = useState("1d4");
  const [buffTags, setBuffTags] = useState("");
  const [buffDuration, setBuffDuration] = useState<DurationType>("rounds");

  const [showItemForm, setShowItemForm] = useState(false);
  const [itemName, setItemName] = useState("");
  const [itemCategory, setItemCategory] = useState<EquipmentCategory>("accessory");
  const [itemTarget, setItemTarget] = useState("combat:ac");
  const [itemFormula, setItemFormula] = useState("1");

  const handleCreateBuff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!buffName.trim() || !buffFormula.trim()) return;
    const requireTags = buffTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    onAddEffect({
      id: `buff-${Date.now()}`,
      name: buffName.trim(),
      source: "buff:custom",
      enabled: true,
      duration: {
        type: buffDuration,
        remaining: buffDuration === "rounds" || buffDuration === "turns" ? 3 : undefined,
      },
      modifiers: [
        {
          target: buffTarget,
          phase: buffPhase,
          formula: buffFormula.trim(),
          requireTags: requireTags.length > 0 ? requireTags : undefined,
        },
      ],
    });

    setBuffName("");
    setBuffTags("");
    setShowBuffForm(false);
  };

  const handleCreateItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName.trim() || !itemFormula.trim()) return;
    const id = `eq-${Date.now()}`;
    onAddEquipment({
      id,
      name: itemName.trim(),
      category: itemCategory,
      equipped: true,
      description: `${itemTarget} (${itemFormula.trim()})`,
      effect: {
        id: `eff-${id}`,
        name: itemName.trim(),
        source: `item:${id}`,
        enabled: true,
        duration: { type: "permanent" },
        modifiers: [
          {
            target: itemTarget,
            phase: "flat",
            formula: itemFormula.trim(),
          },
        ],
      },
    });
    setItemName("");
    setShowItemForm(false);
  };

  return (
    <section className="flex flex-col gap-4">
      {/* Buffs / Debuffs */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/70 p-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
            Buffs & Debuffs
          </h2>
          <button
            type="button"
            onClick={() => setShowBuffForm((prev) => !prev)}
            className="text-xs font-medium text-amber-400 hover:text-amber-300"
          >
            {showBuffForm ? "Fechar" : "+ Novo Buff"}
          </button>
        </div>

        {showBuffForm && (
          <form
            onSubmit={handleCreateBuff}
            className="mt-2.5 flex flex-col gap-2 rounded-xl border border-stone-800 bg-stone-950 p-2.5"
          >
            <input
              type="text"
              value={buffName}
              onChange={(e) => setBuffName(e.target.value)}
              placeholder="Nome (ex.: Inspiração Bárdica)"
              className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={buffTarget}
                onChange={(e) => setBuffTarget(e.target.value)}
                className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-200"
              >
                <option value="roll:attack">Ataque</option>
                <option value="roll:damage">Dano</option>
                <option value="combat:ac">CA</option>
                <option value="save">Salvaguardas</option>
                <option value="skill">Perícias</option>
                <option value="attr:str">Força</option>
              </select>
              <select
                value={buffPhase}
                onChange={(e) => setBuffPhase(e.target.value as ModifierPhase)}
                className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-200"
              >
                <option value="flat">Flat (+)</option>
                <option value="mult">Mult (×)</option>
                <option value="base">Base</option>
                <option value="override">Override</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={buffFormula}
                onChange={(e) => setBuffFormula(e.target.value)}
                placeholder="Fórmula (ex.: 1d4 ou 2)"
                className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 font-mono text-xs text-stone-100"
              />
              <select
                value={buffDuration}
                onChange={(e) => setBuffDuration(e.target.value as DurationType)}
                className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-200"
              >
                <option value="rounds">Rodadas</option>
                <option value="turns">Turnos</option>
                <option value="concentration">Concentração</option>
                <option value="scene">Cena</option>
                <option value="permanent">Permanente</option>
              </select>
            </div>
            <input
              type="text"
              value={buffTags}
              onChange={(e) => setBuffTags(e.target.value)}
              placeholder="Tags exigidas (opcional: melee, weapon)"
              className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
            />
            <button
              type="submit"
              className="rounded-lg bg-amber-500 py-1.5 text-xs font-bold text-stone-950 hover:bg-amber-400"
            >
              Adicionar Buff
            </button>
          </form>
        )}

        <div className="mt-2.5 flex flex-col gap-2">
          {effects.map((eff) => (
            <div
              key={eff.id}
              className={`flex items-start justify-between gap-2 rounded-xl border p-2.5 transition ${
                eff.enabled
                  ? "border-amber-500/40 bg-amber-500/5"
                  : "border-stone-800 bg-stone-950/70 opacity-75"
              }`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold text-stone-100">{eff.name}</span>
                  <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-300">
                    {DURATION_LABEL[eff.duration.type]}
                    {eff.duration.remaining ? ` (${eff.duration.remaining})` : ""}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {eff.modifiers.map((mod, idx) => (
                    <span
                      key={`${eff.id}-mod-${idx}`}
                      className="rounded bg-stone-900 px-1.5 py-0.5 font-mono text-[10px] text-stone-400"
                    >
                      {mod.target}: {mod.formula}
                      {mod.requireTags ? ` [${mod.requireTags.join(",")}]` : ""}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onToggleEffect(eff.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    eff.enabled
                      ? "bg-amber-500 text-stone-950"
                      : "bg-stone-800 text-stone-400 hover:text-stone-200"
                  }`}
                >
                  {eff.enabled ? "ON" : "OFF"}
                </button>
                {eff.source === "buff:custom" && (
                  <button
                    type="button"
                    onClick={() => onRemoveEffect(eff.id)}
                    aria-label={`Remover ${eff.name}`}
                    className="rounded-lg bg-stone-900 px-1.5 py-1 text-xs text-stone-500 hover:text-rose-400"
                  >
                    ×
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Equipment */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/70 p-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
            Equipamentos (Preview Instantâneo)
          </h2>
          <button
            type="button"
            onClick={() => setShowItemForm((prev) => !prev)}
            className="text-xs font-medium text-amber-400 hover:text-amber-300"
          >
            {showItemForm ? "Fechar" : "+ Novo Item"}
          </button>
        </div>

        {showItemForm && (
          <form
            onSubmit={handleCreateItem}
            className="mt-2.5 flex flex-col gap-2 rounded-xl border border-stone-800 bg-stone-950 p-2.5"
          >
            <input
              type="text"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="Nome (ex.: Capa de Proteção)"
              className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
            />
            <div className="grid grid-cols-3 gap-1.5">
              <select
                value={itemCategory}
                onChange={(e) => setItemCategory(e.target.value as EquipmentCategory)}
                className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-200"
              >
                <option value="accessory">Acessório</option>
                <option value="armor">Armadura</option>
                <option value="shield">Escudo</option>
                <option value="weapon">Arma</option>
              </select>
              <select
                value={itemTarget}
                onChange={(e) => setItemTarget(e.target.value)}
                className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-200"
              >
                <option value="combat:ac">CA</option>
                <option value="save">Salv.</option>
                <option value="combat:speed">Desl.</option>
                <option value="roll:damage">Dano</option>
              </select>
              <input
                type="text"
                value={itemFormula}
                onChange={(e) => setItemFormula(e.target.value)}
                placeholder="+1"
                className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1.5 font-mono text-xs text-stone-100"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-amber-500 py-1.5 text-xs font-bold text-stone-950 hover:bg-amber-400"
            >
              Adicionar Item
            </button>
          </form>
        )}

        <div className="mt-2.5 flex flex-col gap-2">
          {equipment.map((item) => (
            <div
              key={item.id}
              className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 transition ${
                item.equipped
                  ? "border-emerald-500/40 bg-emerald-500/5"
                  : "border-stone-800 bg-stone-950/70 opacity-75"
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-stone-100">{item.name}</div>
                {item.description && (
                  <p className="mt-0.5 text-[11px] text-stone-400">{item.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onToggleEquipment(item.id)}
                className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                  item.equipped
                    ? "bg-emerald-500 text-stone-950"
                    : "bg-stone-800 text-stone-400 hover:text-stone-200"
                }`}
              >
                {item.equipped ? "Equipado" : "Equipar"}
              </button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
