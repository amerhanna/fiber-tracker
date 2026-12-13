import { isIntraSiteCable } from "./topology-rules";

export type CableCategory =
  | "fiber"
  | "fiber_patch"
  | "pigtail"
  | "ethernet"
  | "other";

const SITE_NAME_PARTS_RE = /^(\d+)(.*)$/;

/**
 * Natural sort for site names: leading integer first, then suffix alphabetically.
 * Examples: "3" < "3b" < "3o", "2" < "10".
 */
export function compareSiteNames(a: string, b: string): number {
  const ta = a.trim();
  const tb = b.trim();
  const ma = SITE_NAME_PARTS_RE.exec(ta);
  const mb = SITE_NAME_PARTS_RE.exec(tb);

  if (ma && mb) {
    const numDiff = Number(ma[1]) - Number(mb[1]);
    if (numDiff !== 0) return numDiff;
    return ma[2].localeCompare(mb[2], undefined, { sensitivity: "base" });
  }
  if (ma && !mb) return -1;
  if (!ma && mb) return 1;
  return ta.localeCompare(tb, undefined, { sensitivity: "base" });
}

/**
 * Suggests the next unused positive integer site name in a cluster ("1", "2", "3", ...).
 */
export function suggestNextSiteName(existingSiteNames: string[]): string {
  const used = new Set(existingSiteNames.map((n) => n.trim().toLowerCase()));
  let n = 1;
  while (used.has(String(n))) {
    n += 1;
  }
  return String(n);
}

/**
 * Suggests the next unused splice box name at a site ("sb1", "sb2", ...).
 */
export function suggestNextSpliceBoxName(existingNames: string[]): string {
  const used = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  let n = 1;
  while (used.has(`sb${n}`)) {
    n += 1;
  }
  return `sb${n}`;
}

const INTRA_PREFIX: Record<CableCategory, string> = {
  pigtail: "pg",
  fiber_patch: "fp",
  ethernet: "ep",
  other: "c",
  fiber: "f",
};

const INTER_PREFIX: Record<CableCategory, string> = {
  fiber: "f",
  ethernet: "e",
  other: "c",
  fiber_patch: "fp",
  pigtail: "pg",
};

export interface SuggestCableNameInput {
  category: CableCategory;
  siteAId: number;
  siteAName: string;
  siteBId: number | null;
  siteBName: string | null;
  existingNamesAtSiteA: string[];
  existingNamesInCluster: string[];
}

/**
 * Suggests a standardized default cable name:
 * - Intra-site: pg-1, fp-1, ep-1, c-1, f-1 (first unused at siteA)
 * - Inter-site: f2-3, e3b-3o, c2-3 (lower site first via natural sort; appends -2, -3 if taken in cluster)
 */
export function suggestCableName(input: SuggestCableNameInput): string {
  const intra = isIntraSiteCable({
    category: input.category,
    siteAId: input.siteAId,
    siteBId: input.siteBId,
  });

  if (intra || !input.siteBName) {
    const prefix = INTRA_PREFIX[input.category];
    const usedAtSite = new Set(
      input.existingNamesAtSiteA.map((n) => n.trim().toLowerCase())
    );
    let n = 1;
    while (usedAtSite.has(`${prefix}-${n}`.toLowerCase())) {
      n += 1;
    }
    return `${prefix}-${n}`;
  }

  const [low, high] = [input.siteAName.trim(), input.siteBName.trim()].sort(
    compareSiteNames
  );
  const prefix = INTER_PREFIX[input.category];
  const base = `${prefix}${low}-${high}`;
  const usedInCluster = new Set(
    input.existingNamesInCluster.map((n) => n.trim().toLowerCase())
  );
  if (!usedInCluster.has(base.toLowerCase())) {
    return base;
  }
  let suffix = 2;
  while (usedInCluster.has(`${base}-${suffix}`.toLowerCase())) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

const EQUIPMENT_PREFIX: Record<string, string> = {
  switch: "sw",
  media_converter: "mc",
  router: "rtr",
  olt: "olt",
  ont: "ont",
  splitter: "sp",
  patch_panel: "pp",
  wireless_radio: "wr",
  consumer_device: "dev",
  other: "eq",
};

/**
 * Suggests the next unused default equipment name at a site for a given role/type
 * (e.g. "sw1", "mc1", "wr1", "sp1", ...).
 */
export function suggestNextEquipmentName(
  type: string,
  existingNamesAtSite: string[]
): string {
  const prefix = EQUIPMENT_PREFIX[type] ?? "eq";
  const used = new Set(existingNamesAtSite.map((n) => n.trim().toLowerCase()));
  let n = 1;
  while (used.has(`${prefix}${n}`)) {
    n += 1;
  }
  return `${prefix}${n}`;
}
