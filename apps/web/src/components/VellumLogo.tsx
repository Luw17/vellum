import { useId } from "react";

interface VellumMarkProps {
  size?: number;
  className?: string;
}

/**
 * Geometric Vellum Crest: d20 icosahedron frame + burnished gold V / quill-nib emblem.
 */
export function VellumMark({ size = 32, className = "" }: VellumMarkProps) {
  const uid = useId().replace(/:/g, "");

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient
          id={`${uid}-bg`}
          x1="64"
          y1="32"
          x2="448"
          y2="480"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#221e1b" />
          <stop offset="55%" stopColor="#14110f" />
          <stop offset="100%" stopColor="#090807" />
        </linearGradient>
        <linearGradient
          id={`${uid}-gold`}
          x1="150"
          y1="112"
          x2="362"
          y2="404"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="35%" stopColor="#fbbf24" />
          <stop offset="72%" stopColor="#d97706" />
          <stop offset="100%" stopColor="#92400e" />
        </linearGradient>
        <linearGradient
          id={`${uid}-bright`}
          x1="256"
          y1="96"
          x2="256"
          y2="416"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#fef3c7" />
          <stop offset="45%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
      </defs>

      <rect width="512" height="512" rx="112" fill={`url(#${uid}-bg)`} />
      <rect
        x="10"
        y="10"
        width="492"
        height="492"
        rx="102"
        stroke="#fbbf24"
        strokeOpacity="0.28"
        strokeWidth="6"
      />
      <polygon
        points="256,58 428,157 428,355 256,454 84,355 84,157"
        stroke="#fbbf24"
        strokeOpacity="0.42"
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <path
        d="M256 106 L263 131 L288 138 L263 145 L256 170 L249 145 L224 138 L249 131 Z"
        fill={`url(#${uid}-bright)`}
      />
      <path d="M140 162 L196 162 L256 322 L256 394 L140 162 Z" fill={`url(#${uid}-bright)`} />
      <path d="M372 162 L316 162 L256 322 L256 394 L372 162 Z" fill={`url(#${uid}-gold)`} />
      <path
        d="M196 162 L214 162 L256 278 L298 162 L316 162 L256 322 Z"
        fill="#fef3c7"
        fillOpacity="0.34"
      />
      <path d="M256 310 L265 326 L256 342 L247 326 Z" fill="#120f0d" />
      <rect x="254" y="340" width="4" height="54" fill="#120f0d" />
    </svg>
  );
}

interface VellumLogoProps {
  size?: "sm" | "md" | "lg";
  showSubtitle?: boolean;
  className?: string;
}

export function VellumLogo({ size = "md", showSubtitle = false, className = "" }: VellumLogoProps) {
  const iconSize = size === "sm" ? 24 : size === "lg" ? 42 : 34;
  const textClass =
    size === "sm"
      ? "text-sm tracking-[0.16em]"
      : size === "lg"
        ? "text-xl tracking-[0.2em]"
        : "text-base tracking-[0.18em]";

  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <VellumMark size={iconSize} className="shrink-0 shadow-md shadow-amber-500/15" />
      <div className="flex flex-col leading-none">
        <span className={`font-vellum-display font-bold text-stone-100 ${textClass}`}>VELLUM</span>
        {showSubtitle && (
          <span className="mt-1 text-[9px] font-semibold uppercase tracking-[0.22em] text-stone-400">
            Tabletop RPG Engine
          </span>
        )}
      </div>
    </div>
  );
}
