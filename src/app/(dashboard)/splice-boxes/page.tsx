import { asc } from "drizzle-orm";
import { db } from "@/db";
import {
  cables,
  cableStrands,
  sites,
  spliceBoxes,
  splices,
} from "@/db/schema";
import { buildPigtailPeerMap } from "@/lib/topology-rules";
import { SpliceBoxesClient } from "@/components/SpliceBoxesClient";

export const dynamic = "force-dynamic";

export default async function SpliceBoxesPage() {
  const [allSites, allBoxes, allSplices, allStrands, allCables] =
    await Promise.all([
      db.select().from(sites).orderBy(asc(sites.name)),
      db.select().from(spliceBoxes).orderBy(asc(spliceBoxes.name)),
      db.select().from(splices).orderBy(asc(splices.id)),
      db.select().from(cableStrands),
      db.select().from(cables),
    ]);

  const siteMap = new Map(allSites.map((s) => [s.id, s.name]));
  const strandMap = new Map(allStrands.map((s) => [s.id, s]));
  const cableMap = new Map(allCables.map((c) => [c.id, c]));
  const pigtailPeerMap = buildPigtailPeerMap(allSplices, strandMap, cableMap);

  const rows = allBoxes.map((b) => ({
    ...b,
    siteName: siteMap.get(b.siteId) ?? "?",
    splices: allSplices
      .filter((sp) => sp.spliceBoxId === b.id)
      .map((sp) => {
        const sA = strandMap.get(sp.strandAId);
        const sB = strandMap.get(sp.strandBId);
        const cA = sA ? cableMap.get(sA.cableId) : null;
        const cB = sB ? cableMap.get(sB.cableId) : null;
        return {
          id: sp.id,
          tray: sp.tray,
          strandA: sA
            ? {
                label: sA.label,
                colorHex: sA.colorHex,
                cableName: cA?.name ?? "?",
                splicedToLabel:
                  cA?.category === "pigtail"
                    ? pigtailPeerMap.get(sA.id)?.label ?? null
                    : null,
                splicedToColorHex:
                  cA?.category === "pigtail"
                    ? pigtailPeerMap.get(sA.id)?.colorHex ?? null
                    : null,
              }
            : null,
          strandB: sB
            ? {
                label: sB.label,
                colorHex: sB.colorHex,
                cableName: cB?.name ?? "?",
                splicedToLabel:
                  cB?.category === "pigtail"
                    ? pigtailPeerMap.get(sB.id)?.label ?? null
                    : null,
                splicedToColorHex:
                  cB?.category === "pigtail"
                    ? pigtailPeerMap.get(sB.id)?.colorHex ?? null
                    : null,
              }
            : null,
        };
      }),
  }));

  return (
    <SpliceBoxesClient
      initialBoxes={rows}
      sites={allSites.map((s) => ({ id: s.id, name: s.name }))}
    />
  );
}
