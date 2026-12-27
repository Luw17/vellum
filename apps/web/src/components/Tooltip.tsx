import { type ReactNode, useRef, useState } from "react";

interface TooltipProps {
  content: string;
  children: ReactNode;
  align?: "center" | "left" | "right";
}

interface TooltipCoords {
  left: number;
  top: number;
  placeBelow: boolean;
}

const TOOLTIP_WIDTH = 224; // w-56 = 14rem = 224px
const VIEWPORT_PADDING = 8;

export function Tooltip({ content, children, align = "center" }: TooltipProps) {
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const [coords, setCoords] = useState<TooltipCoords | null>(null);

  const show = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();

    let left =
      align === "left"
        ? rect.left
        : align === "right"
          ? rect.right - TOOLTIP_WIDTH
          : rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2;

    const maxLeft = Math.max(
      VIEWPORT_PADDING,
      window.innerWidth - TOOLTIP_WIDTH - VIEWPORT_PADDING,
    );
    left = Math.max(VIEWPORT_PADDING, Math.min(maxLeft, left));

    // Flip below if too close to the top of the viewport
    const placeBelow = rect.top < 96;
    const top = placeBelow ? rect.bottom + 8 : rect.top - 8;

    setCoords({ left, top, placeBelow });
  };

  const hide = () => setCoords(null);

  return (
    <span
      ref={triggerRef}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      className="relative inline-flex items-center"
    >
      {children}
      {coords && (
        <span
          role="tooltip"
          style={{
            left: coords.left,
            top: coords.top,
            transform: coords.placeBelow ? "translateY(0)" : "translateY(-100%)",
          }}
          className="pointer-events-none fixed z-[70] w-56 rounded-xl border border-stone-700 bg-stone-950/95 px-2.5 py-2 text-[11px] font-normal leading-snug text-stone-200 shadow-2xl"
        >
          {content}
        </span>
      )}
    </span>
  );
}
