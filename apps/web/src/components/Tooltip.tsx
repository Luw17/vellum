import type { ReactNode } from "react";

interface TooltipProps {
  content: string;
  children: ReactNode;
  align?: "center" | "left" | "right";
}

export function Tooltip({ content, children, align = "center" }: TooltipProps) {
  const posClass =
    align === "left" ? "left-0" : align === "right" ? "right-0" : "left-1/2 -translate-x-1/2";

  return (
    <span className="group/tip relative inline-flex items-center">
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute bottom-full z-50 mb-2 w-56 rounded-xl border border-stone-700 bg-stone-950/95 px-2.5 py-2 text-[11px] font-normal leading-snug text-stone-200 opacity-0 shadow-xl transition-opacity duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100 ${posClass}`}
      >
        {content}
      </span>
    </span>
  );
}
