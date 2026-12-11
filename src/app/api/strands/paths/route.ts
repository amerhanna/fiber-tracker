import { NextRequest, NextResponse } from "next/server";
import { getActiveScenarioId } from "@/lib/active-scenario";
import { requireApiSession } from "@/lib/api-helpers";
import { loadTopologyGraph } from "@/lib/topology-db";
import { buildAllStrandPaths } from "@/lib/topology-rules";

export async function GET(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const scenarioId = await getActiveScenarioId(req);
  const graph = await loadTopologyGraph(scenarioId);
  const paths = buildAllStrandPaths(graph);

  const sites = Array.from(graph.sites.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const cables = Array.from(graph.cables.values())
    .filter((c) => c.category === "fiber" || c.category === "pigtail")
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({ id: c.id, name: c.name, category: c.category }));

  return NextResponse.json({ paths, sites, cables });
}
