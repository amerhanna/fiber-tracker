import { getActiveScenarioId } from "@/lib/active-scenario";
import { loadNetworkOverview } from "@/lib/topology-db";
import { SitesOverviewClient } from "@/components/SitesOverviewClient";

export const dynamic = "force-dynamic";

export default async function SitesHomePage({
  searchParams,
}: {
  searchParams: Promise<{ cluster?: string; scenario?: string }>;
}) {
  const sp = await searchParams;
  const scenarioId = await getActiveScenarioId(sp.scenario ?? null);
  const overview = await loadNetworkOverview(scenarioId);
  const parsedCluster = sp.cluster ? Number(sp.cluster) : null;
  const initialClusterId =
    parsedCluster && Number.isInteger(parsedCluster) && parsedCluster > 0
      ? parsedCluster
      : null;

  return (
    <SitesOverviewClient
      key={scenarioId ?? "live"}
      initialData={overview}
      initialClusterId={initialClusterId}
      scenarioOverrideId={sp.scenario ? scenarioId : null}
    />
  );
}
