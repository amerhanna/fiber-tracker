"use client";

import { formatPortType } from "@/lib/colors";

export const PORT_COLOR_PRESETS = [
  { label: "Default", hex: "" },
  { label: "Blue", hex: "#2563eb" },
  { label: "Green", hex: "#16a34a" },
  { label: "Yellow", hex: "#eab308" },
  { label: "Orange", hex: "#f97316" },
  { label: "Red", hex: "#dc2626" },
  { label: "Aqua", hex: "#06b6d4" },
  { label: "Purple", hex: "#9333ea" },
  { label: "Gray", hex: "#64748b" },
  { label: "Black", hex: "#18181b" },
] as const;

interface PortIconProps {
  portType: string;
  colorHex?: string | null;
  connected?: boolean;
  size?: "sm" | "md";
}

export function PortIcon({
  portType,
  colorHex,
  connected = false,
  size = "md",
}: PortIconProps) {
  const accent = colorHex || undefined;
  const label = formatPortType(portType);
  const dimClass = size === "sm" ? "h-6 w-8" : "h-8 w-11";
  const frameStyle = accent
    ? { borderColor: accent, boxShadow: `inset 0 -3px 0 0 ${accent}` }
    : undefined;

  return (
    <span
      title={label}
      aria-label={label}
      style={frameStyle}
      className={`relative inline-flex shrink-0 items-center justify-center rounded-md border bg-white ${dimClass} ${
        accent ? "" : "border-slate-300"
      }`}
    >
      {portType === "ethernet" ? (
        <svg
          viewBox="0 0 36 24"
          className="h-full w-full p-0.5 text-slate-700"
          aria-hidden="true"
        >
          {/* Keyed RJ45 jack outline */}
          <path
            d="M4 5 H12 V2 H24 V5 H32 V21 H4 Z"
            fill={connected ? "#ecfdf5" : "#f8fafc"}
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          {/* 8 contact pin ticks */}
          {[7.5, 10.5, 13.5, 16.5, 19.5, 22.5, 25.5, 28.5].map((x) => (
            <line
              key={x}
              x1={x}
              y1="15.5"
              x2={x}
              y2="19.5"
              stroke={connected ? "#059669" : "#d97706"}
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          ))}
        </svg>
      ) : portType === "fiber_pair" ? (
        <svg
          viewBox="0 0 36 24"
          className="h-full w-full p-0.5 text-slate-700"
          aria-hidden="true"
        >
          <rect
            x="3"
            y="4"
            width="30"
            height="16"
            rx="2.5"
            fill={connected ? "#eff6ff" : "#f8fafc"}
            stroke={accent || "currentColor"}
            strokeWidth="1.7"
          />
          <circle
            cx="12"
            cy="12"
            r="3.8"
            fill="#ffffff"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <circle cx="12" cy="12" r="1.4" fill={accent || "#2563eb"} />
          <circle
            cx="24"
            cy="12"
            r="3.8"
            fill="#ffffff"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <circle cx="24" cy="12" r="1.4" fill={accent || "#2563eb"} />
        </svg>
      ) : portType === "sfp" ? (
        <svg
          viewBox="0 0 36 24"
          className="h-full w-full p-0.5 text-slate-700"
          aria-hidden="true"
        >
          {/* SFP cage housing */}
          <rect
            x="3"
            y="4"
            width="30"
            height="16"
            rx="2"
            fill={connected ? "#eef2ff" : "#f8fafc"}
            stroke={accent || "currentColor"}
            strokeWidth="1.8"
          />
          <rect
            x="7"
            y="8"
            width="22"
            height="7"
            rx="1"
            fill="#e2e8f0"
            stroke="currentColor"
            strokeWidth="1.2"
          />
          <line
            x1="10"
            y1="18"
            x2="26"
            y2="18"
            stroke={accent || "#4f46e5"}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      ) : portType === "fiber" || portType === "direct_fiber" ? (
        <svg
          viewBox="0 0 36 24"
          className="h-full w-full p-0.5 text-slate-700"
          aria-hidden="true"
        >
          {/* Single SC/LC optical port housing with center ferrule [  o  ] */}
          <rect
            x="6"
            y="3"
            width="24"
            height="18"
            rx="2.5"
            fill={connected ? "#eff6ff" : "#f8fafc"}
            stroke={accent || "currentColor"}
            strokeWidth="1.8"
          />
          <circle
            cx="18"
            cy="12"
            r="4.5"
            fill="#ffffff"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <circle cx="18" cy="12" r="1.7" fill={accent || "#2563eb"} />
        </svg>
      ) : (
        <svg
          viewBox="0 0 36 24"
          className="h-full w-full p-0.5 text-slate-700"
          aria-hidden="true"
        >
          <rect
            x="5"
            y="4"
            width="26"
            height="16"
            rx="3"
            fill="#f8fafc"
            stroke={accent || "currentColor"}
            strokeWidth="1.6"
          />
          <circle cx="18" cy="12" r="3.2" fill={accent || "#64748b"} />
        </svg>
      )}
      {connected ? (
        <span
          className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border border-white bg-emerald-500 shadow-2xs"
          aria-hidden="true"
        />
      ) : null}
    </span>
  );
}
