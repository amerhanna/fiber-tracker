export interface FiberColorPreset {
  label: string;
  colorHex: string;
}

export const TIA_598_COLORS: FiberColorPreset[] = [
  { label: "blue", colorHex: "#2563eb" },
  { label: "orange", colorHex: "#f97316" },
  { label: "green", colorHex: "#16a34a" },
  { label: "brown", colorHex: "#854d0e" },
  { label: "slate", colorHex: "#64748b" },
  { label: "white", colorHex: "#f8fafc" },
  { label: "red", colorHex: "#dc2626" },
  { label: "black", colorHex: "#18181b" },
  { label: "yellow", colorHex: "#eab308" },
  { label: "violet", colorHex: "#9333ea" },
  { label: "rose", colorHex: "#ec4899" },
  { label: "aqua", colorHex: "#06b6d4" },
];

const COLOR_MAP: Record<string, string> = {
  blue: "#2563eb",
  orange: "#f97316",
  green: "#16a34a",
  brown: "#854d0e",
  slate: "#64748b",
  gray: "#64748b",
  grey: "#64748b",
  white: "#f8fafc",
  red: "#dc2626",
  black: "#18181b",
  yellow: "#eab308",
  violet: "#9333ea",
  purple: "#9333ea",
  rose: "#ec4899",
  pink: "#ec4899",
  aqua: "#06b6d4",
  cyan: "#06b6d4",
  pigtail: "#e2e8f0",
};

export function guessFiberColorHex(label: string): string {
  const normalized = label.trim().toLowerCase();
  if (COLOR_MAP[normalized]) return COLOR_MAP[normalized];
  for (const [key, hex] of Object.entries(COLOR_MAP)) {
    if (normalized.includes(key)) return hex;
  }
  return "#64748b";
}

export function formatCableCategory(category: string): string {
  switch (category) {
    case "fiber":
      return "Fiber";
    case "fiber_patch":
      return "Fiber patch cable";
    case "pigtail":
      return "Pigtail";
    case "ethernet":
      return "Ethernet";
    default:
      return "Other";
  }
}

export function formatPortType(portType: string): string {
  switch (portType) {
    case "fiber":
      return "Fiber";
    case "direct_fiber":
      return "Direct fiber";
    case "fiber_pair":
      return "Fiber pair (RX/TX)";
    case "ethernet":
      return "Ethernet";
    case "sfp":
      return "SFP";
    default:
      return "Other";
  }
}

export function formatEquipmentType(type: string): string {
  switch (type) {
    case "switch":
      return "Switch";
    case "media_converter":
      return "Media converter";
    case "router":
      return "Router";
    case "olt":
      return "OLT";
    case "ont":
      return "ONT / ONU";
    case "splitter":
      return "Optical splitter";
    case "patch_panel":
      return "Patch panel";
    case "wireless_radio":
      return "Wireless radio";
    case "consumer_device":
      return "Consumer device";
    default:
      return "Other";
  }
}

export function isLightHex(hex: string): boolean {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.72;
}
