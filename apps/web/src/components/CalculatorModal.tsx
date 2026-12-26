import { useRef, useState } from "react";

interface CalculatorModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Safe arithmetic expression evaluator (supports +, -, *, /, parentheses, decimals).
 * No eval/Function used.
 */
function safeEvaluateMath(expr: string): number | null {
  const cleaned = expr.replace(/×/g, "*").replace(/÷/g, "/").replace(/,/g, ".").replace(/\s+/g, "");
  if (!cleaned || !/^[0-9+\-*/().]+$/.test(cleaned)) return null;

  let pos = 0;
  const peek = () => cleaned[pos];
  const consume = () => cleaned[pos++];

  const parseExpr = (): number => {
    let val = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = consume();
      const right = parseTerm();
      val = op === "+" ? val + right : val - right;
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parseFactor();
    while (peek() === "*" || peek() === "/") {
      const op = consume();
      const right = parseFactor();
      if (op === "/" && right === 0) return Number.NaN;
      val = op === "*" ? val * right : val / right;
    }
    return val;
  };

  const parseFactor = (): number => {
    if (peek() === "+") {
      consume();
      return parseFactor();
    }
    if (peek() === "-") {
      consume();
      return -parseFactor();
    }
    if (peek() === "(") {
      consume();
      const val = parseExpr();
      if (peek() === ")") consume();
      return val;
    }
    const start = pos;
    while (pos < cleaned.length && /[0-9.]/.test(cleaned[pos] ?? "")) {
      pos++;
    }
    const numStr = cleaned.slice(start, pos);
    if (!numStr) return Number.NaN;
    return Number.parseFloat(numStr);
  };

  const result = parseExpr();
  if (pos !== cleaned.length || !Number.isFinite(result)) return null;
  return Math.round(result * 1000) / 1000;
}

export function CalculatorModal({ open, onClose }: CalculatorModalProps) {
  const [expr, setExpr] = useState("");
  const [result, setResult] = useState<string>("0");
  const [history, setHistory] = useState<Array<{ expr: string; res: string }>>([]);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null,
  );

  if (!open) return null;

  const append = (token: string) => {
    setExpr((prev) => prev + token);
  };

  const computeNow = (customExpr?: string) => {
    const target = (customExpr ?? expr).trim();
    if (!target) return;
    const val = safeEvaluateMath(target);
    if (val === null) {
      setResult("Erro");
      return;
    }
    const formatted = String(val);
    setResult(formatted);
    setHistory((prev) => [{ expr: target, res: formatted }, ...prev.slice(0, 4)]);
    setExpr(formatted);
  };

  const applyQuickOp = (op: "half" | "double" | "triple") => {
    const base = safeEvaluateMath(expr || result);
    if (base === null) return;
    const next = op === "half" ? Math.floor(base / 2) : op === "double" ? base * 2 : base * 3;
    const label = op === "half" ? `⌊${base} ÷ 2⌋` : op === "double" ? `${base} × 2` : `${base} × 3`;
    const formatted = String(next);
    setResult(formatted);
    setExpr(formatted);
    setHistory((prev) => [{ expr: label, res: formatted }, ...prev.slice(0, 4)]);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const el = e.currentTarget.parentElement;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pos ? pos.x : rect.left,
      origY: pos ? pos.y : rect.top,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPos({
      x: Math.max(8, Math.min(window.innerWidth - 290, dragRef.current.origX + dx)),
      y: Math.max(8, Math.min(window.innerHeight - 120, dragRef.current.origY + dy)),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const keys = [
    ["7", "8", "9", "÷"],
    ["4", "5", "6", "×"],
    ["1", "2", "3", "-"],
    ["0", ".", "=", "+"],
  ];

  return (
    <div
      style={pos ? { left: pos.x, top: pos.y } : undefined}
      className={`fixed z-50 w-72 rounded-2xl border border-amber-500/40 bg-stone-950/95 shadow-2xl backdrop-blur ${
        pos ? "" : "bottom-20 right-4 lg:bottom-6 lg:right-6"
      }`}
    >
      {/* Draggable header */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="flex cursor-grab items-center justify-between border-b border-stone-800 px-3 py-2 active:cursor-grabbing"
      >
        <span className="select-none text-xs font-bold uppercase tracking-wider text-amber-300">
          🧮 Calculadora
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => {
              setExpr("");
              setResult("0");
            }}
            className="rounded px-1.5 py-0.5 text-[10px] font-bold text-stone-400 hover:bg-stone-800 hover:text-stone-100"
          >
            Limpar
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onClose}
            aria-label="Fechar calculadora"
            className="rounded px-1.5 py-0.5 text-xs font-bold text-stone-400 hover:bg-stone-800 hover:text-stone-100"
          >
            ×
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2 p-3">
        {/* Input / Display */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            computeNow();
          }}
        >
          <input
            type="text"
            value={expr}
            onChange={(e) => setExpr(e.target.value)}
            placeholder="Ex.: (42 + 18) / 2"
            className="w-full rounded-xl border border-stone-800 bg-stone-900 px-3 py-2 text-right font-mono text-sm font-bold text-stone-100 placeholder:text-stone-600 focus:border-amber-500/60 focus:outline-none"
          />
        </form>

        <div className="flex items-center justify-between px-1">
          <span className="text-[10px] uppercase tracking-wider text-stone-500">Resultado</span>
          <span className="font-mono text-lg font-black text-amber-300">{result}</span>
        </div>

        {/* RPG Quick Shortcuts */}
        <div className="grid grid-cols-4 gap-1">
          <button
            type="button"
            onClick={() => applyQuickOp("half")}
            title="Metade arredondada para baixo (Resistência)"
            className="rounded-lg border border-stone-800 bg-stone-900 py-1 text-[10px] font-bold text-sky-300 hover:border-sky-500/40"
          >
            ÷2 Res.
          </button>
          <button
            type="button"
            onClick={() => applyQuickOp("double")}
            title="Dobro (Vulnerabilidade)"
            className="rounded-lg border border-stone-800 bg-stone-900 py-1 text-[10px] font-bold text-rose-300 hover:border-rose-500/40"
          >
            ×2 Vuln.
          </button>
          <button
            type="button"
            onClick={() => applyQuickOp("triple")}
            title="Triplo (ex.: Crítico x3)"
            className="rounded-lg border border-stone-800 bg-stone-900 py-1 text-[10px] font-bold text-amber-300 hover:border-amber-500/40"
          >
            ×3 Crit
          </button>
          <button
            type="button"
            onClick={() => setExpr((prev) => prev.slice(0, -1))}
            className="rounded-lg border border-stone-800 bg-stone-900 py-1 text-[11px] font-bold text-stone-300 hover:bg-stone-800"
          >
            ⌫
          </button>
        </div>

        {/* Keypad */}
        <div className="grid grid-cols-4 gap-1.5">
          {keys.flat().map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => (k === "=" ? computeNow() : append(k))}
              className={`rounded-xl py-2 font-mono text-sm font-bold transition active:scale-95 ${
                k === "="
                  ? "bg-amber-500 text-stone-950 hover:bg-amber-400"
                  : ["+", "-", "×", "÷"].includes(k)
                    ? "bg-stone-800 text-amber-300 hover:bg-stone-700"
                    : "bg-stone-900 text-stone-100 hover:bg-stone-800"
              }`}
            >
              {k}
            </button>
          ))}
        </div>

        {/* Mini history */}
        {history.length > 0 && (
          <div className="mt-1 flex flex-col gap-0.5 border-t border-stone-800 pt-1.5">
            {history.map((h, i) => (
              <button
                key={`${h.expr}-${i}`}
                type="button"
                onClick={() => setExpr(h.res)}
                className="flex items-center justify-between rounded px-1.5 py-0.5 text-[10px] text-stone-400 hover:bg-stone-900 hover:text-stone-200"
              >
                <span className="truncate">{h.expr}</span>
                <span className="font-mono font-bold text-amber-300">= {h.res}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
