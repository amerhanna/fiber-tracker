import { getActiveClusterId } from "@/lib/active-cluster";
import { getActiveScenarioId } from "@/lib/active-scenario";
import { loadCablesList } from "@/lib/topology-db";
import { CablesClient } from "@/components/CablesClient";

export const dynamic = "force-dynamic";

export default async function CablesPage({
  searchParams,
}: {
  searchParams: Promise<{ cable?: string; scenario?: string; cluster?: string }>;
}) {
  const sp = await searchParams;
  const parsedCable = sp.cable ? Number(sp.cable) : null;
  const initialHighlightCableId =
    parsedCable && Number.isInteger(parsedCable) && parsedCable !== 0
      ? parsedCable
      : null;

  const [scenarioId, clusterId] = await Promise.all([
    getActiveScenarioId(sp.scenario ?? null),
    getActiveClusterId(sp.cluster ?? null),
  ]);
  const data = await loadCablesList(scenarioId, clusterId);

  return (
    <CablesClient
      key={`${scenarioId ?? "live"}:${clusterId ?? "all"}`}
      initialCables={data.cables}
      sites={data.sites}
      initialHighlightCableId={initialHighlightCableId}
      isPlanningMode={Boolean(data.activeScenario)}
    />
  );
}
