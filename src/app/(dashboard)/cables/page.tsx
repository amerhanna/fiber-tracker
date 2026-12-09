import { asc } from "drizzle-orm";
import { db } from "@/db";
import { cables, cableStrands, clusters, sites, splices } from "@/db/schema";
import { buildPigtailPeerMap } from "@/lib/topology-rules";
import { CablesClient } from "@/components/CablesClient";

export const dynamic = "force-dynamic";

export default async function CablesPage({
  searchParams,
}: {
  searchParams: Promise<{ cable?: string }>;
}) {
  const sp = await searchParams;
  const parsedCable = sp.cable ? Number(sp.cable) : null;
  const initialHighlightCableId =
    parsedCable && Number.isInteger(parsedCable) && parsedCable > 0
      ? parsedCable
      : null;

  const [allClusters, allSites, allCables, allStrands, allSplices] =
    await Promise.all([
      db.select().from(clusters).orderBy(asc(clusters.name)),
      db.select().from(sites).orderBy(asc(sites.name)),
      db.select().from(cables).orderBy(asc(cables.name)),
      db
        .select()
        .from(cableStrands)
        .orderBy(asc(cableStrands.sortOrder), asc(cableStrands.id)),
      db.select().from(splices),
    ]);

  const clusterMap = new Map(allClusters.map((c) => [c.id, c.name]));
  const siteMap = new Map(allSites.map((s) => [s.id, s.name]));
  const cableMap = new Map(allCables.map((c) => [c.id, c]));
  const strandMap = new Map(allStrands.map((s) => [s.id, s]));
  const pigtailPeerMap = buildPigtailPeerMap(allSplices, strandMap, cableMap);

  const rows = allCables.map((c) => ({
    ...c,
    siteAName: siteMap.get(c.siteAId) ?? "?",
    siteBName: c.siteBId ? siteMap.get(c.siteBId) ?? "?" : null,
    strands:
      c.category === "fiber" || c.category === "pigtail"
        ? allStrands
            .filter((s) => s.cableId === c.id)
            .map((s) => {
              const peer =
                c.category === "pigtail" ? pigtailPeerMap.get(s.id) : undefined;
              return {
                ...s,
                splicedToLabel: peer?.label ?? null,
                splicedToColorHex: peer?.colorHex ?? null,
              };
            })
        : [],
  }));

  return (
    <CablesClient
      initialCables={rows}
      sites={allSites.map((s) => ({
        id: s.id,
        name: s.name,
        clusterId: s.clusterId,
        clusterName: clusterMap.get(s.clusterId) ?? "Unassigned",
      }))}
      initialHighlightCableId={initialHighlightCableId}
    />
  );
}
