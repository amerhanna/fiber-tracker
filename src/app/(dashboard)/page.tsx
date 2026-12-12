import { getActiveClusterId } from "@/lib/active-cluster";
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
  const [scenarioId, clusterId] = await Promise.all([
    getActiveScenarioId(sp.scenario ?? null),
    getActiveClusterId(sp.cluster ?? null),
  ]);
  const overview = await loadNetworkOverview(scenarioId);

  return (
    <SitesOverviewClient
      key={`${scenarioId ?? "live"}:${clusterId ?? "all"}`}
      initialData={overview}
      initialClusterId={clusterId}
      scenarioOverrideId={sp.scenario ? scenarioId : null}
    />
  );
}
