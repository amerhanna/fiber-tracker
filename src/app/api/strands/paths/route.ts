import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-helpers";
import { loadTopologyGraph } from "@/lib/topology-db";
import { buildAllStrandPaths } from "@/lib/topology-rules";

export async function GET() {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const graph = await loadTopologyGraph();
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
