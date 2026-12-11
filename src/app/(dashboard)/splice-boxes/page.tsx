import { getActiveScenarioId } from "@/lib/active-scenario";
import { loadSpliceBoxesList } from "@/lib/topology-db";
import { SpliceBoxesClient } from "@/components/SpliceBoxesClient";

export const dynamic = "force-dynamic";

export default async function SpliceBoxesPage({
  searchParams,
}: {
  searchParams: Promise<{ scenario?: string }>;
}) {
  const sp = await searchParams;
  const scenarioId = await getActiveScenarioId(sp.scenario ?? null);
  const data = await loadSpliceBoxesList(undefined, scenarioId);

  return (
    <SpliceBoxesClient
      key={scenarioId ?? "live"}
      initialBoxes={data.spliceBoxes}
      sites={data.sites}
      isPlanningMode={Boolean(data.activeScenario)}
    />
  );
}
