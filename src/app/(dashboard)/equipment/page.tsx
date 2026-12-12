import { asc } from "drizzle-orm";
import { db } from "@/db";
import { equipmentTemplates } from "@/db/schema";
import { getActiveClusterId } from "@/lib/active-cluster";
import { getActiveScenarioId } from "@/lib/active-scenario";
import { loadProjectedContext } from "@/lib/scenario-db";
import { loadEquipmentInventory } from "@/lib/topology-db";
import { EquipmentClient } from "@/components/EquipmentClient";

export const dynamic = "force-dynamic";

export default async function EquipmentPage({
  searchParams,
}: {
  searchParams: Promise<{ eq?: string; scenario?: string; cluster?: string }>;
}) {
  const sp = await searchParams;
  const parsedEq = sp.eq ? Number(sp.eq) : null;
  const initialHighlightEqId =
    parsedEq && Number.isInteger(parsedEq) && parsedEq !== 0 ? parsedEq : null;

  const [scenarioId, clusterId] = await Promise.all([
    getActiveScenarioId(sp.scenario ?? null),
    getActiveClusterId(sp.cluster ?? null),
  ]);
  const [{ projected, scenario }, rows, allTemplates] = await Promise.all([
    loadProjectedContext(scenarioId),
    loadEquipmentInventory(undefined, scenarioId, clusterId),
    db.select().from(equipmentTemplates).orderBy(asc(equipmentTemplates.name)),
  ]);

  const sortedSites = projected.sites
    .filter((s) => clusterId === null || s.clusterId === clusterId)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => ({ id: s.id, name: s.name }));

  return (
    <EquipmentClient
      key={`${scenarioId ?? "live"}:${clusterId ?? "all"}`}
      initialEquipment={rows}
      sites={sortedSites}
      templates={allTemplates}
      initialHighlightEqId={initialHighlightEqId}
      isPlanningMode={Boolean(scenario)}
    />
  );
}
