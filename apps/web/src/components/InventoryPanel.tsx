import {
  type CharacterNote,
  type CharacterNoteCategory,
  type CompanionEntry,
  type CurrencyDenomination,
  type CurrencyWallet,
  type InventoryCategory,
  type InventoryItem,
  applyCurrencyTransaction,
  consolidateCurrency,
  currencyToCopper,
  formatGoldValue,
} from "@vellum/core";
import { useState } from "react";
import { formatDamageTypePt } from "../i18n.js";
import { D20Icon } from "./VellumIcons.js";

interface InventoryPanelProps {
  mode: "bag" | "companions" | "notes";
  inventory: InventoryItem[];
  currency?: CurrencyWallet;
  companions: CompanionEntry[];
  notes: CharacterNote[];
  onUpdateCurrency: (next: CurrencyWallet) => void;
  onAddInventoryItem: (item: InventoryItem) => void;
  onAdjustInventoryQty: (itemId: string, delta: number) => void;
  onRemoveInventoryItem: (itemId: string) => void;
  onUseInventoryItemRoll: (item: InventoryItem) => void;
  onAddCompanion: (comp: CompanionEntry) => void;
  onUpdateCompanionStatus: (id: string, status: CompanionEntry["status"]) => void;
  onRemoveCompanion: (id: string) => void;
  onUpsertNote: (note: CharacterNote) => void;
  onRemoveNote: (id: string) => void;
}

const INV_CAT_LABEL: Record<InventoryCategory, string> = {
  bomb: "Bombas",
  potion: "Poções",
  food: "Comida/Petiscos",
  ammo: "Munição",
  consumable: "Consumível",
  material: "Materiais",
  book: "Livros",
  misc: "Outros",
};

const NOTE_CAT_LABEL: Record<CharacterNoteCategory, string> = {
  combat: "Combate",
  recipes: "Receitas / Crafting",
  legacy: "Legado / Progressão",
  lore: "Lore",
  general: "Geral",
};

const CURRENCY_META: Array<{ key: keyof CurrencyWallet; label: string; color: string }> = [
  { key: "cp", label: "PC (Cobre)", color: "text-orange-300" },
  { key: "sp", label: "PP (Prata)", color: "text-stone-300" },
  { key: "ep", label: "PE (Electro)", color: "text-sky-300" },
  { key: "gp", label: "PO (Ouro)", color: "text-amber-300" },
  { key: "pp", label: "PL (Platina)", color: "text-purple-200" },
];

export function InventoryPanel({
  mode,
  inventory,
  currency,
  companions,
  notes,
  onUpdateCurrency,
  onAddInventoryItem,
  onAdjustInventoryQty,
  onRemoveInventoryItem,
  onUseInventoryItemRoll,
  onAddCompanion,
  onUpdateCompanionStatus,
  onRemoveCompanion,
  onUpsertNote,
  onRemoveNote,
}: InventoryPanelProps) {
  const wallet: CurrencyWallet = currency ?? { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 };

  // Currency calculator state
  const [txKind, setTxKind] = useState<"deposit" | "withdraw">("deposit");
  const [txAmount, setTxAmount] = useState("");
  const [txCoin, setTxCoin] = useState<CurrencyDenomination>("gp");
  const [includePlatinum, setIncludePlatinum] = useState(true);
  const [currencyFeedback, setCurrencyFeedback] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  // Bag state
  const [bagSearch, setBagSearch] = useState("");
  const [bagCategory, setBagCategory] = useState<"all" | InventoryCategory>("all");
  const [newName, setNewName] = useState("");
  const [newQty, setNewQty] = useState("1");
  const [newUnit, setNewUnit] = useState("");
  const [newCat, setNewCat] = useState<InventoryCategory>("material");
  const [newFormula, setNewFormula] = useState("");
  const [newDmgType, setNewDmgType] = useState("");
  const [newDesc, setNewDesc] = useState("");

  // Companion state
  const [compName, setCompName] = useState("");
  const [compKind, setCompKind] = useState("Pet / Montaria");
  const [compHp, setCompHp] = useState("");
  const [compAc, setCompAc] = useState("");
  const [compNotes, setCompNotes] = useState("");

  // Notes state
  const [noteTitle, setNoteTitle] = useState("");
  const [noteCat, setNoteCat] = useState<CharacterNoteCategory>("general");
  const [noteContent, setNoteContent] = useState("");
  const [noteFilter, setNoteFilter] = useState<"all" | CharacterNoteCategory>("all");
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editNoteTitle, setEditNoteTitle] = useState("");
  const [editNoteCat, setEditNoteCat] = useState<CharacterNoteCategory>("general");
  const [editNoteContent, setEditNoteContent] = useState("");

  if (mode === "bag") {
    const filtered = inventory.filter((item) => {
      if (bagCategory !== "all" && item.category !== bagCategory) return false;
      if (bagSearch.trim()) {
        const q = bagSearch.trim().toLowerCase();
        const hay =
          `${item.name} ${item.description ?? ""} ${(item.tags ?? []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const totalUnits = inventory.reduce((sum, i) => sum + Math.max(0, i.quantity), 0);

    const totalCp = currencyToCopper(wallet);

    const handleCurrencySubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const amount = Number.parseInt(txAmount, 10);
      const res = applyCurrencyTransaction(wallet, {
        kind: txKind,
        amount,
        coin: txCoin,
        includePlatinum,
      });
      if (!res.ok) {
        setCurrencyFeedback({ type: "error", text: res.error });
        return;
      }
      onUpdateCurrency(res.wallet);
      const coinLabel = CURRENCY_META.find((c) => c.key === txCoin)?.label.split(" ")[0] ?? txCoin;
      setCurrencyFeedback({
        type: "ok",
        text:
          txKind === "deposit"
            ? `+${amount} ${coinLabel} depositado e convertido automaticamente.`
            : `-${amount} ${coinLabel} sacado (troco convertido automaticamente).`,
      });
      setTxAmount("");
    };

    const handleConsolidateNow = () => {
      const next = consolidateCurrency(wallet, { includePlatinum });
      onUpdateCurrency(next);
      setCurrencyFeedback({
        type: "ok",
        text: "Moedas convertidas para o mínimo possível de moedas menores.",
      });
    };

    return (
      <section className="flex flex-col gap-4">
        {/* Currency Wallet + Auto-Conversion Calculator */}
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
                Carteira de Moedas
              </h2>
              <span className="rounded-md bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                Total: {formatGoldValue(totalCp)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-stone-400">
                <input
                  type="checkbox"
                  checked={includePlatinum}
                  onChange={(e) => setIncludePlatinum(e.target.checked)}
                  className="accent-amber-500"
                />
                Converter até PL (Platina)
              </label>
              <button
                type="button"
                onClick={handleConsolidateNow}
                className="rounded-lg border border-stone-700 bg-stone-950 px-2.5 py-1 text-[11px] font-semibold text-stone-200 transition hover:border-amber-500/40 hover:text-amber-200"
              >
                Consolidar moedas
              </button>
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {CURRENCY_META.map((coin) => (
              <div
                key={coin.key}
                className="flex flex-col rounded-xl border border-stone-800 bg-stone-950 p-2.5"
              >
                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  {coin.label}
                </span>
                <input
                  type="number"
                  min={0}
                  value={wallet[coin.key]}
                  onChange={(e) => {
                    setCurrencyFeedback(null);
                    onUpdateCurrency({
                      ...wallet,
                      [coin.key]: Math.max(0, Number.parseInt(e.target.value, 10) || 0),
                    });
                  }}
                  onBlur={() => {
                    const consolidated = consolidateCurrency(wallet, { includePlatinum });
                    if (
                      consolidated.cp !== wallet.cp ||
                      consolidated.sp !== wallet.sp ||
                      consolidated.ep !== wallet.ep ||
                      consolidated.gp !== wallet.gp ||
                      consolidated.pp !== wallet.pp
                    ) {
                      onUpdateCurrency(consolidated);
                    }
                  }}
                  className={`mt-1 w-full bg-transparent font-mono text-lg font-black focus:outline-none ${coin.color}`}
                />
              </div>
            ))}
          </div>

          {/* Deposit / Withdraw bar */}
          <form
            onSubmit={handleCurrencySubmit}
            className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-stone-800 bg-stone-950/80 p-2.5"
          >
            <div className="grid grid-cols-2 rounded-lg border border-stone-800 bg-stone-900 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => {
                  setTxKind("deposit");
                  setCurrencyFeedback(null);
                }}
                className={`rounded-md px-2.5 py-1 transition ${
                  txKind === "deposit"
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "text-stone-400 hover:text-stone-200"
                }`}
              >
                + Depositar
              </button>
              <button
                type="button"
                onClick={() => {
                  setTxKind("withdraw");
                  setCurrencyFeedback(null);
                }}
                className={`rounded-md px-2.5 py-1 transition ${
                  txKind === "withdraw"
                    ? "bg-rose-500/20 text-rose-300"
                    : "text-stone-400 hover:text-stone-200"
                }`}
              >
                - Sacar
              </button>
            </div>

            <input
              type="number"
              min={1}
              value={txAmount}
              onChange={(e) => {
                setTxAmount(e.target.value);
                setCurrencyFeedback(null);
              }}
              placeholder="Qtd (ex.: 50)"
              className="w-28 rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 font-mono text-xs text-stone-100 placeholder:text-stone-500 focus:border-amber-500/50 focus:outline-none"
            />

            <select
              value={txCoin}
              onChange={(e) => setTxCoin(e.target.value as CurrencyDenomination)}
              className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-200 focus:border-amber-500/50 focus:outline-none"
            >
              {CURRENCY_META.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>

            <button
              type="submit"
              disabled={!txAmount || Number.parseInt(txAmount, 10) <= 0}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
                txKind === "deposit"
                  ? "bg-emerald-500 text-stone-950 hover:bg-emerald-400"
                  : "bg-rose-500 text-stone-950 hover:bg-rose-400"
              }`}
            >
              {txKind === "deposit" ? "Adicionar" : "Retirar"}
            </button>

            <span className="ml-auto hidden text-[10px] text-stone-500 xl:inline">
              10 PC = 1 PP • 10 PP = 1 PO • 10 PO = 1 PL
            </span>
          </form>

          {currencyFeedback && (
            <p
              className={`mt-2 text-xs ${
                currencyFeedback.type === "error" ? "text-rose-300" : "text-emerald-300"
              }`}
            >
              {currencyFeedback.text}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left (7 cols): Bag items */}
          <div className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
                Mochila & Estoque ({inventory.length} tipos • {totalUnits} un.)
              </h2>
            </div>

            <input
              type="text"
              value={bagSearch}
              onChange={(e) => setBagSearch(e.target.value)}
              placeholder="Pesquisar item, bomba, poção, ingrediente..."
              className="w-full rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100 placeholder:text-stone-500"
            />

            <div className="flex flex-wrap gap-1">
              {(
                [
                  "all",
                  "bomb",
                  "potion",
                  "food",
                  "ammo",
                  "consumable",
                  "material",
                  "book",
                  "misc",
                ] as const
              ).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setBagCategory(cat)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                    bagCategory === cat
                      ? "bg-amber-500/20 text-amber-300"
                      : "bg-stone-950 text-stone-400 hover:text-stone-200"
                  }`}
                >
                  {cat === "all" ? "Todos" : INV_CAT_LABEL[cat]}
                </button>
              ))}
            </div>

            {filtered.length === 0 ? (
              <div className="rounded-xl border border-dashed border-stone-800 p-6 text-center text-xs text-stone-500">
                Nenhum item encontrado na mochila. Adicione consumíveis, bombas, munições ou
                materiais ao lado.
              </div>
            ) : (
              <div className="flex max-h-[34rem] flex-col gap-2 overflow-y-auto pr-1">
                {filtered.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-800 bg-stone-950/85 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-stone-100">{item.name}</span>
                        <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-400">
                          {INV_CAT_LABEL[item.category] ?? item.category}
                        </span>
                        {item.rollFormula && (
                          <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] text-rose-200">
                            {item.rollFormula}
                            {item.damageType ? ` ${formatDamageTypePt(item.damageType)}` : ""}
                          </span>
                        )}
                      </div>
                      {item.description && (
                        <p className="mt-1 text-[11px] text-stone-400">{item.description}</p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {item.rollFormula && (
                        <button
                          type="button"
                          disabled={item.quantity <= 0}
                          onClick={() => onUseInventoryItemRoll(item)}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-40"
                        >
                          <D20Icon className="h-3.5 w-3.5" />
                          Usar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onAdjustInventoryQty(item.id, -1)}
                        disabled={item.quantity <= 0}
                        className="h-7 w-7 rounded-lg bg-stone-800 font-mono text-xs hover:bg-stone-700 disabled:opacity-40"
                      >
                        -
                      </button>
                      <span className="min-w-[3.2rem] text-center font-mono text-xs font-bold text-amber-300">
                        {item.quantity}
                        {item.unit ? ` ${item.unit}` : ""}
                      </span>
                      <button
                        type="button"
                        onClick={() => onAdjustInventoryQty(item.id, 1)}
                        className="h-7 w-7 rounded-lg bg-stone-800 font-mono text-xs hover:bg-stone-700"
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveInventoryItem(item.id)}
                        title="Remover item"
                        className="rounded-lg bg-stone-900 px-1.5 py-1 text-xs text-stone-500 hover:text-rose-400"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right (5 cols): Add Inventory Item */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newName.trim()) return;
              onAddInventoryItem({
                id: `inv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
                name: newName.trim(),
                quantity: Math.max(0, Number.parseInt(newQty, 10) || 1),
                unit: newUnit.trim() || undefined,
                category: newCat,
                rollFormula: newFormula.trim() || undefined,
                damageType: newDmgType.trim() || undefined,
                description: newDesc.trim() || undefined,
              });
              setNewName("");
              setNewQty("1");
              setNewUnit("");
              setNewFormula("");
              setNewDmgType("");
              setNewDesc("");
            }}
            className="flex flex-col gap-2.5 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-5"
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
              + Adicionar à Mochila
            </h3>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nome (ex.: Bomba de Fogo, Poção de Cura, Frasco de Sangue)"
              required
              className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                min={0}
                value={newQty}
                onChange={(e) => setNewQty(e.target.value)}
                placeholder="Qtd"
                className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100"
              />
              <input
                type="text"
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                placeholder="Unid. (g, m)"
                className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-100"
              />
              <select
                value={newCat}
                onChange={(e) => setNewCat(e.target.value as InventoryCategory)}
                className="rounded-xl border border-stone-800 bg-stone-950 px-2 py-2 text-xs text-stone-200"
              >
                {(Object.keys(INV_CAT_LABEL) as InventoryCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {INV_CAT_LABEL[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={newFormula}
                onChange={(e) => setNewFormula(e.target.value)}
                placeholder="Fórmula ao usar (ex.: 3d6 + @int.mod)"
                className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 font-mono text-xs text-stone-100"
              />
              <input
                type="text"
                value={newDmgType}
                onChange={(e) => setNewDmgType(e.target.value)}
                placeholder="Tipo (fogo, cura...)"
                className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-100"
              />
            </div>
            <textarea
              rows={2}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Descrição / efeito..."
              className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
            />
            <button
              type="submit"
              className="rounded-xl bg-amber-500 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400"
            >
              Adicionar Item
            </button>
          </form>
        </div>
      </section>
    );
  }

  if (mode === "companions") {
    return (
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-7">
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
            Companheiros, Pets & Montarias ({companions.length})
          </h2>
          {companions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-800 p-6 text-center text-xs text-stone-500">
              Nenhum pet, familiar ou montaria cadastrado ainda.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {companions.map((c) => (
                <div
                  key={c.id}
                  className={`flex flex-col gap-2 rounded-xl border p-3 ${
                    c.status === "deceased"
                      ? "border-stone-800 bg-stone-950/40 opacity-65"
                      : "border-stone-800 bg-stone-950/90"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-stone-100">{c.name}</div>
                      <div className="text-[11px] text-stone-400">{c.kind}</div>
                    </div>
                    <div className="flex items-center gap-1">
                      <select
                        value={c.status}
                        onChange={(e) =>
                          onUpdateCompanionStatus(c.id, e.target.value as CompanionEntry["status"])
                        }
                        className="rounded bg-stone-900 px-1.5 py-0.5 text-[10px] text-amber-300"
                      >
                        <option value="active">Ativo</option>
                        <option value="resting">Descansando</option>
                        <option value="deceased">Falecido</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => onRemoveCompanion(c.id)}
                        className="text-xs text-stone-500 hover:text-rose-400"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                  {(c.hpMax !== undefined || c.ac !== undefined) && (
                    <div className="flex gap-2 font-mono text-[11px] text-stone-300">
                      {c.hpMax !== undefined && (
                        <span className="rounded bg-stone-900 px-2 py-0.5">
                          HP {c.hpCurrent ?? c.hpMax}/{c.hpMax}
                        </span>
                      )}
                      {c.ac !== undefined && (
                        <span className="rounded bg-stone-900 px-2 py-0.5">CA {c.ac}</span>
                      )}
                    </div>
                  )}
                  {c.notes && <p className="text-[11px] text-stone-400">{c.notes}</p>}
                </div>
              ))}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!compName.trim()) return;
            const parsedHp = compHp.trim() ? Number.parseInt(compHp, 10) : undefined;
            const parsedAc = compAc.trim() ? Number.parseInt(compAc, 10) : undefined;
            onAddCompanion({
              id: `pet-${Date.now().toString(36)}`,
              name: compName.trim(),
              kind: compKind.trim() || "Companheiro",
              status: "active",
              hpMax: parsedHp,
              hpCurrent: parsedHp,
              ac: parsedAc,
              notes: compNotes.trim() || undefined,
            });
            setCompName("");
            setCompHp("");
            setCompAc("");
            setCompNotes("");
          }}
          className="flex flex-col gap-2.5 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-5"
        >
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
            + Novo Companheiro / Pet
          </h3>
          <input
            type="text"
            value={compName}
            onChange={(e) => setCompName(e.target.value)}
            placeholder="Nome do pet/montaria"
            required
            className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
          />
          <input
            type="text"
            value={compKind}
            onChange={(e) => setCompKind(e.target.value)}
            placeholder="Tipo (ex.: Montaria, Familiar, Construto)"
            className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min={1}
              value={compHp}
              onChange={(e) => setCompHp(e.target.value)}
              placeholder="HP Máx (opcional)"
              className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 font-mono text-xs text-stone-100"
            />
            <input
              type="number"
              min={1}
              value={compAc}
              onChange={(e) => setCompAc(e.target.value)}
              placeholder="CA (opcional)"
              className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 font-mono text-xs text-stone-100"
            />
          </div>
          <textarea
            rows={3}
            value={compNotes}
            onChange={(e) => setCompNotes(e.target.value)}
            placeholder="Habilidades, itens equipados no pet, observações..."
            className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
          />
          <button
            type="submit"
            className="rounded-xl bg-amber-500 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400"
          >
            Adicionar Companheiro
          </button>
        </form>
      </section>
    );
  }

  // Notes mode
  const filteredNotes = notes.filter((n) => noteFilter === "all" || n.category === noteFilter);

  return (
    <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <div className="flex flex-col gap-3 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-300">
            Caderno, Receitas & Guias ({notes.length})
          </h2>
          <div className="flex flex-wrap gap-1">
            {(["all", "combat", "recipes", "legacy", "lore", "general"] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setNoteFilter(cat)}
                className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold ${
                  noteFilter === cat
                    ? "bg-amber-500/20 text-amber-300"
                    : "bg-stone-950 text-stone-400"
                }`}
              >
                {cat === "all" ? "Todas" : NOTE_CAT_LABEL[cat]}
              </button>
            ))}
          </div>
        </div>

        {filteredNotes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-800 p-6 text-center text-xs text-stone-500">
            Nenhuma anotação ainda. Use para guias de combate, receitas de alquimia/culinária,
            árvore de legado ou lore da personagem.
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {filteredNotes.map((note) => {
              const isEditing = editingNoteId === note.id;
              return (
                <article
                  key={note.id}
                  className="rounded-xl border border-stone-800 bg-stone-950/90 p-3.5"
                >
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!editNoteTitle.trim() || !editNoteContent.trim()) return;
                        onUpsertNote({
                          id: note.id,
                          title: editNoteTitle.trim(),
                          category: editNoteCat,
                          content: editNoteContent.trim(),
                        });
                        setEditingNoteId(null);
                      }}
                      className="flex flex-col gap-2"
                    >
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={editNoteTitle}
                          onChange={(e) => setEditNoteTitle(e.target.value)}
                          required
                          className="min-w-[10rem] flex-1 rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1.5 text-xs font-bold text-stone-100"
                        />
                        <select
                          value={editNoteCat}
                          onChange={(e) => setEditNoteCat(e.target.value as CharacterNoteCategory)}
                          className="rounded-lg border border-stone-700 bg-stone-900 px-2 py-1.5 text-xs text-stone-200"
                        >
                          {(Object.keys(NOTE_CAT_LABEL) as CharacterNoteCategory[]).map((k) => (
                            <option key={k} value={k}>
                              {NOTE_CAT_LABEL[k]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <textarea
                        rows={8}
                        value={editNoteContent}
                        onChange={(e) => setEditNoteContent(e.target.value)}
                        required
                        className="rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-2 text-xs leading-relaxed text-stone-100"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingNoteId(null)}
                          className="rounded-lg border border-stone-700 px-3 py-1 text-xs font-semibold text-stone-300 hover:bg-stone-800"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          className="rounded-lg bg-amber-500 px-3.5 py-1 text-xs font-bold text-stone-950 hover:bg-amber-400"
                        >
                          Salvar Alterações
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-stone-100">{note.title}</h3>
                          <span className="text-[10px] uppercase tracking-wider text-amber-400">
                            {NOTE_CAT_LABEL[note.category]}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(note.id);
                              setEditNoteTitle(note.title);
                              setEditNoteCat(note.category);
                              setEditNoteContent(note.content);
                            }}
                            className="rounded-md bg-stone-800 px-2 py-0.5 text-[11px] font-semibold text-stone-300 hover:bg-stone-700 hover:text-amber-300"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (editingNoteId === note.id) setEditingNoteId(null);
                              onRemoveNote(note.id);
                            }}
                            title="Remover anotação"
                            className="rounded-md px-1.5 py-0.5 text-xs text-stone-500 hover:bg-rose-500/15 hover:text-rose-400"
                          >
                            ×
                          </button>
                        </div>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-stone-300">
                        {note.content}
                      </p>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!noteTitle.trim() || !noteContent.trim()) return;
          onUpsertNote({
            id: `note-${Date.now().toString(36)}`,
            title: noteTitle.trim(),
            category: noteCat,
            content: noteContent.trim(),
          });
          setNoteTitle("");
          setNoteContent("");
        }}
        className="flex flex-col gap-2.5 rounded-2xl border border-stone-800 bg-stone-900/60 p-4 lg:col-span-5"
      >
        <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
          + Nova Anotação / Receita / Guia
        </h3>
        <input
          type="text"
          value={noteTitle}
          onChange={(e) => setNoteTitle(e.target.value)}
          placeholder="Título (ex.: Guia de Combate, Receitas de Poções)"
          required
          className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
        />
        <select
          value={noteCat}
          onChange={(e) => setNoteCat(e.target.value as CharacterNoteCategory)}
          className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
        >
          {(Object.keys(NOTE_CAT_LABEL) as CharacterNoteCategory[]).map((k) => (
            <option key={k} value={k}>
              {NOTE_CAT_LABEL[k]}
            </option>
          ))}
        </select>
        <textarea
          rows={6}
          value={noteContent}
          onChange={(e) => setNoteContent(e.target.value)}
          placeholder="Escreva suas notas, receitas, combos ou história..."
          required
          className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
        />
        <button
          type="submit"
          className="rounded-xl bg-amber-500 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400"
        >
          Salvar Anotação
        </button>
      </form>
    </section>
  );
}
