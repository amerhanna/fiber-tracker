import { getActiveClusterId } from "@/lib/active-cluster";
import { getActiveScenarioId } from "@/lib/active-scenario";
import { loadProjectedContext } from "@/lib/scenario-db";
import { buildTopologyGraphFromSnapshot } from "@/lib/scenario-rules";
import { buildAllStrandPaths } from "@/lib/topology-rules";
import { StrandViewClient } from "@/components/StrandViewClient";

export const dynamic = "force-dynamic";

export default async function StrandViewPage({
  searchParams,
}: {
  searchParams: Promise<{ scenario?: string; cluster?: string }>;
}) {
  const sp = await searchParams;
  const [scenarioId, clusterId] = await Promise.all([
    getActiveScenarioId(sp.scenario ?? null),
    getActiveClusterId(sp.cluster ?? null),
  ]);
  const { projected } = await loadProjectedContext(scenarioId);
  const graph = buildTopologyGraphFromSnapshot(projected);
  const allPaths = buildAllStrandPaths(graph);

  const sites = projected.sites
    .filter((s) => clusterId === null || s.clusterId === clusterId)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => ({ id: s.id, name: s.name }));
  const clusterSiteIds = new Set(sites.map((s) => s.id));

  const cables = Array.from(graph.cables.values())
    .filter(
      (c) =>
        (c.category === "fiber" || c.category === "pigtail") &&
        (clusterId === null || clusterSiteIds.has(c.siteAId))
    )
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({ id: c.id, name: c.name, category: c.category }));

  const paths =
    clusterId === null
      ? allPaths
      : allPaths.filter((chain) =>
          chain.siteIds.some((sid) => clusterSiteIds.has(sid))
        );

  return (
    <StrandViewClient
      key={`${scenarioId ?? "live"}:${clusterId ?? "all"}`}
      initialPaths={paths}
      sites={sites}
      cables={cables}
    />
  );
}
