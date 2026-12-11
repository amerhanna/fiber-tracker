import { NextRequest, NextResponse } from "next/server";
import { getActiveScenarioId } from "@/lib/active-scenario";
import { jsonError, parseEntityId, requireApiSession } from "@/lib/api-helpers";
import { loadTopologyGraph } from "@/lib/topology-db";
import { traceFromStart } from "@/lib/topology-rules";

export async function GET(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const scenarioId = await getActiveScenarioId(req);
  const allowNegative = scenarioId !== null;

  const portIdRaw = req.nextUrl.searchParams.get("portId");
  const strandIdRaw = req.nextUrl.searchParams.get("strandId");
  const cableIdRaw = req.nextUrl.searchParams.get("cableId");

  const portId = portIdRaw ? parseEntityId(portIdRaw, allowNegative) : null;
  const strandId = strandIdRaw ? parseEntityId(strandIdRaw, allowNegative) : null;
  const cableId = cableIdRaw ? parseEntityId(cableIdRaw, allowNegative) : null;

  if (!portId && !strandId && !cableId) {
    return jsonError(
      "Provide portId, strandId, or cableId query parameter.",
      400
    );
  }

  const graph = await loadTopologyGraph(scenarioId);
  const hops = traceFromStart(
    graph,
    portId
      ? { type: "port", id: portId }
      : strandId
      ? { type: "strand", id: strandId }
      : { type: "cable", id: cableId! }
  );

  return NextResponse.json({ hops });
}
