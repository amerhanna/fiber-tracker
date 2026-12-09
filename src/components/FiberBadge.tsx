"use client";

import { isLightHex } from "@/lib/colors";

interface FiberBadgeProps {
  cableName: string;
  strandLabel: string;
  colorHex: string;
  splicedToLabel?: string | null;
  splicedToColorHex?: string | null;
  compact?: boolean;
}

export function FiberBadge({
  cableName,
  strandLabel,
  colorHex,
  splicedToLabel,
  splicedToColorHex,
  compact = false,
}: FiberBadgeProps) {
  const effectiveHex = splicedToColorHex || colorHex;
  const light = isLightHex(effectiveHex);

  let display: string;
  if (splicedToLabel) {
    display = `${cableName} (${splicedToLabel})`;
  } else if (cableName.toLowerCase() === strandLabel.toLowerCase()) {
    display = cableName;
  } else {
    display = `${cableName}-${strandLabel}`;
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white font-mono text-slate-800 ${
        compact ? "px-1.5 py-0.5 text-xs" : "px-2 py-1 text-xs font-medium"
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-2.5 w-2.5 shrink-0 rounded-full ${
          light ? "border border-slate-400" : "border border-black/15"
        }`}
        style={{ backgroundColor: effectiveHex }}
      />
      <span>{display}</span>
    </span>
  );
}
