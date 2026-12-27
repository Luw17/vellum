import { useEffect, useRef, useState } from "react";
import type { RollFeedEntry } from "../types.js";
import { RollFeedPanel } from "./RollFeedPanel.js";
import { D20Icon } from "./VellumIcons.js";

const STORAGE_KEY = "vellum:v1:rollFeedLayout";

interface StoredLayout {
  mode: "drawer" | "floating";
  pos: { x: number; y: number } | null;
  size: { width: number; height: number };
}

const DEFAULT_SIZE = { width: 400, height: 540 };
const MIN_WIDTH = 300;
const MIN_HEIGHT = 320;
const MAX_WIDTH = 760;

function loadLayout(): StoredLayout {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { mode: "drawer", pos: null, size: DEFAULT_SIZE };
    const parsed = JSON.parse(raw) as Partial<StoredLayout>;
    return {
      mode: parsed.mode === "floating" ? "floating" : "drawer",
      pos:
        parsed.pos && typeof parsed.pos.x === "number" && typeof parsed.pos.y === "number"
          ? parsed.pos
          : null,
      size:
        parsed.size &&
        typeof parsed.size.width === "number" &&
        typeof parsed.size.height === "number"
          ? {
              width: Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, parsed.size.width)),
              height: Math.max(MIN_HEIGHT, Math.min(900, parsed.size.height)),
            }
          : DEFAULT_SIZE,
    };
  } catch {
    return { mode: "drawer", pos: null, size: DEFAULT_SIZE };
  }
}

function clampPosition(
  x: number,
  y: number,
  width: number,
  height: number,
): { x: number; y: number } {
  if (typeof window === "undefined") return { x, y };
  const maxX = Math.max(8, window.innerWidth - Math.min(width, window.innerWidth - 16) - 8);
  const maxY = Math.max(8, window.innerHeight - Math.min(height, window.innerHeight - 16) - 8);
  return {
    x: Math.max(8, Math.min(maxX, x)),
    y: Math.max(8, Math.min(maxY, y)),
  };
}

interface RollFeedContainerProps {
  open: boolean;
  onClose: () => void;
  entries: RollFeedEntry[];
  isRoomConnected: boolean;
  isGmInSession: boolean;
  hiddenRollMode: boolean;
  onToggleHiddenRoll: () => void;
  onRollFormula: (expression: string) => void;
  onSendChat: (message: string) => void;
  onClearFeed: () => void;
}

export function RollFeedContainer({
  open,
  onClose,
  entries,
  isRoomConnected,
  isGmInSession,
  hiddenRollMode,
  onToggleHiddenRoll,
  onRollFormula,
  onSendChat,
  onClearFeed,
}: RollFeedContainerProps) {
  const [layout, setLayout] = useState<StoredLayout>(() => loadLayout());
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 640 : false,
  );

  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const resizeRef = useRef<{
    startX: number;
    startY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const windowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onResize = () => {
      setIsMobile(window.innerWidth < 640);
      setLayout((prev) => {
        if (!prev.pos) return prev;
        const clamped = clampPosition(prev.pos.x, prev.pos.y, prev.size.width, prev.size.height);
        return clamped.x === prev.pos.x && clamped.y === prev.pos.y
          ? prev
          : { ...prev, pos: clamped };
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
    } catch {
      // ignore storage quota errors
    }
  }, [layout]);

  if (!open) return null;

  const effectiveFloating = layout.mode === "floating" && !isMobile;

  const feedBody = (
    <RollFeedPanel
      entries={entries}
      isRoomConnected={isRoomConnected}
      isGmInSession={isGmInSession}
      hiddenRollMode={hiddenRollMode}
      onToggleHiddenRoll={onToggleHiddenRoll}
      onRollFormula={onRollFormula}
      onSendChat={onSendChat}
      onClearFeed={onClearFeed}
    />
  );

  const toggleMode = () => {
    setLayout((prev) => {
      const nextMode = prev.mode === "floating" ? "drawer" : "floating";
      if (nextMode === "floating" && !prev.pos && typeof window !== "undefined") {
        const defaultPos = clampPosition(
          window.innerWidth - prev.size.width - 20,
          Math.max(72, window.innerHeight - prev.size.height - 24),
          prev.size.width,
          prev.size.height,
        );
        return { ...prev, mode: nextMode, pos: defaultPos };
      }
      return { ...prev, mode: nextMode };
    });
  };

  if (!effectiveFloating) {
    return (
      <div className="fixed inset-0 z-40 flex justify-end">
        <button
          type="button"
          aria-label="Fechar painel de rolagens"
          onClick={onClose}
          className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
        />
        <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-stone-800 bg-stone-950 p-4 shadow-2xl">
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-stone-800 pb-3">
            <div className="flex min-w-0 items-center gap-2">
              <D20Icon className="h-5 w-5 shrink-0 text-amber-400" />
              <h2 className="font-display truncate text-sm font-bold uppercase tracking-wider text-stone-100">
                {isRoomConnected ? "Sessão & Rolagens" : "Histórico de Rolagens"}
              </h2>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {!isMobile && (
                <button
                  type="button"
                  onClick={toggleMode}
                  title="Destacar como janela flutuante arrastável e redimensionável"
                  className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
                >
                  ⧉ Flutuante
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1 text-xs font-semibold text-stone-300 hover:bg-stone-800"
              >
                Fechar (Esc)
              </button>
            </div>
          </div>
          <div className="min-h-0 flex-1">{feedBody}</div>
        </aside>
      </div>
    );
  }

  // Floating draggable & resizable window (does not block interaction with the sheet behind it!)
  const maxH = typeof window !== "undefined" ? Math.max(MIN_HEIGHT, window.innerHeight - 32) : 820;
  const maxW =
    typeof window !== "undefined" ? Math.min(MAX_WIDTH, window.innerWidth - 24) : MAX_WIDTH;
  const width = Math.max(MIN_WIDTH, Math.min(maxW, layout.size.width));
  const height = Math.max(MIN_HEIGHT, Math.min(maxH, layout.size.height));

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const rect = windowRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const nextPos = clampPosition(
      dragRef.current.origX + dx,
      dragRef.current.origY + dy,
      width,
      height,
    );
    setLayout((prev) => ({ ...prev, pos: nextPos }));
  };

  const handleDragEnd = () => {
    dragRef.current = null;
  };

  const handleResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    resizeRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origW: width,
      origH: height,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeRef.current) return;
    const dx = e.clientX - resizeRef.current.startX;
    const dy = e.clientY - resizeRef.current.startY;
    const nextW = Math.max(MIN_WIDTH, Math.min(maxW, Math.round(resizeRef.current.origW + dx)));
    const nextH = Math.max(MIN_HEIGHT, Math.min(maxH, Math.round(resizeRef.current.origH + dy)));
    setLayout((prev) => ({
      ...prev,
      size: { width: nextW, height: nextH },
    }));
  };

  const handleResizeEnd = () => {
    resizeRef.current = null;
  };

  const style: React.CSSProperties = layout.pos
    ? { left: layout.pos.x, top: layout.pos.y, width, height }
    : { right: 16, bottom: 20, width, height };

  return (
    <div
      ref={windowRef}
      style={style}
      className="fixed z-40 flex flex-col overflow-hidden rounded-2xl border border-amber-500/35 bg-stone-950/95 shadow-2xl shadow-black/70 backdrop-blur-md"
    >
      {/* Draggable Header */}
      <div
        onPointerDown={handleDragStart}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
        className="flex cursor-grab select-none items-center justify-between gap-2 border-b border-stone-800 bg-stone-900/90 px-3.5 py-2.5 active:cursor-grabbing"
      >
        <div className="flex min-w-0 items-center gap-2">
          <D20Icon className="h-4 w-4 shrink-0 text-amber-400" />
          <h2 className="font-display truncate text-xs font-bold uppercase tracking-wider text-stone-100">
            {isRoomConnected ? "Sessão & Rolagens" : "Histórico de Rolagens"}
          </h2>
          <span className="hidden text-[10px] text-stone-500 md:inline">• arraste</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={toggleMode}
            title="Fixar na lateral da tela"
            className="rounded-lg border border-stone-700 bg-stone-950 px-2 py-1 text-[11px] font-semibold text-stone-300 hover:border-amber-500/40 hover:text-amber-200"
          >
            ◧ Lateral
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar chat de rolagens"
            className="rounded-lg border border-stone-800 bg-stone-950 px-2 py-1 text-xs font-bold text-stone-400 hover:bg-stone-800 hover:text-stone-100"
          >
            ×
          </button>
        </div>
      </div>

      {/* Scrollable Feed Body */}
      <div className="min-h-0 flex-1 p-3.5">{feedBody}</div>

      {/* Bottom-right Resize Handle */}
      <div
        onPointerDown={handleResizeStart}
        onPointerMove={handleResizeMove}
        onPointerUp={handleResizeEnd}
        title="Arraste para redimensionar"
        className="absolute right-0 bottom-0 flex h-5 w-5 cursor-nwse-resize select-none items-end justify-end p-1 text-stone-500 hover:text-amber-300"
      >
        <svg viewBox="0 0 10 10" className="h-3 w-3" aria-hidden="true">
          <path
            d="M9 1L1 9M9 5L5 9M9 8.5L8.5 9"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </div>
  );
}
