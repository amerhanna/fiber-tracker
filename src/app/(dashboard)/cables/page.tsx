import { getActiveScenarioId } from "@/lib/active-scenario";
import { loadCablesList } from "@/lib/topology-db";
import { CablesClient } from "@/components/CablesClient";

export const dynamic = "force-dynamic";

export default async function CablesPage({
  searchParams,
}: {
  searchParams: Promise<{ cable?: string; scenario?: string }>;
}) {
  const sp = await searchParams;
  const parsedCable = sp.cable ? Number(sp.cable) : null;
  const initialHighlightCableId =
    parsedCable && Number.isInteger(parsedCable) && parsedCable !== 0
      ? parsedCable
      : null;

  const scenarioId = await getActiveScenarioId(sp.scenario ?? null);
  const data = await loadCablesList(scenarioId);

  return (
    <CablesClient
      key={scenarioId ?? "live"}
      initialCables={data.cables}
      sites={data.sites}
      initialHighlightCableId={initialHighlightCableId}
      isPlanningMode={Boolean(data.activeScenario)}
    />
  );
}
