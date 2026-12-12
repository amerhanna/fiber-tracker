import { getActiveClusterId } from "@/lib/active-cluster";
import { getActiveScenarioId } from "@/lib/active-scenario";
import { loadSpliceBoxesList } from "@/lib/topology-db";
import { SpliceBoxesClient } from "@/components/SpliceBoxesClient";

export const dynamic = "force-dynamic";

export default async function SpliceBoxesPage({
  searchParams,
}: {
  searchParams: Promise<{ scenario?: string; cluster?: string }>;
}) {
  const sp = await searchParams;
  const [scenarioId, clusterId] = await Promise.all([
    getActiveScenarioId(sp.scenario ?? null),
    getActiveClusterId(sp.cluster ?? null),
  ]);
  const data = await loadSpliceBoxesList(undefined, scenarioId, clusterId);

  return (
    <SpliceBoxesClient
      key={`${scenarioId ?? "live"}:${clusterId ?? "all"}`}
      initialBoxes={data.spliceBoxes}
      sites={data.sites}
      isPlanningMode={Boolean(data.activeScenario)}
    />
  );
}
