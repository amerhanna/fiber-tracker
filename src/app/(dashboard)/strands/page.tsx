import { getActiveScenarioId } from "@/lib/active-scenario";
import { loadTopologyGraph } from "@/lib/topology-db";
import { buildAllStrandPaths } from "@/lib/topology-rules";
import { StrandViewClient } from "@/components/StrandViewClient";

export const dynamic = "force-dynamic";

export default async function StrandViewPage({
  searchParams,
}: {
  searchParams: Promise<{ scenario?: string }>;
}) {
  const sp = await searchParams;
  const scenarioId = await getActiveScenarioId(sp.scenario ?? null);
  const graph = await loadTopologyGraph(scenarioId);
  const paths = buildAllStrandPaths(graph);

  const sites = Array.from(graph.sites.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const cables = Array.from(graph.cables.values())
    .filter((c) => c.category === "fiber" || c.category === "pigtail")
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({ id: c.id, name: c.name, category: c.category }));

  return <StrandViewClient initialPaths={paths} sites={sites} cables={cables} />;
}
