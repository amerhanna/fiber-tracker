import { NextRequest, NextResponse } from "next/server";
import { jsonError, parseId, requireApiSession } from "@/lib/api-helpers";
import { loadTopologyGraph } from "@/lib/topology-db";
import { traceGraphFromStart } from "@/lib/topology-rules";

export async function GET(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const portIdRaw = req.nextUrl.searchParams.get("portId");
  const strandIdRaw = req.nextUrl.searchParams.get("strandId");
  const cableIdRaw = req.nextUrl.searchParams.get("cableId");

  const portId = portIdRaw ? parseId(portIdRaw) : null;
  const strandId = strandIdRaw ? parseId(strandIdRaw) : null;
  const cableId = cableIdRaw ? parseId(cableIdRaw) : null;

  if (!portId && !strandId && !cableId) {
    return jsonError(
      "Provide portId, strandId, or cableId query parameter.",
      400
    );
  }

  const graph = await loadTopologyGraph();
  const result = traceGraphFromStart(
    graph,
    portId
      ? { type: "port", id: portId }
      : strandId
      ? { type: "strand", id: strandId }
      : { type: "cable", id: cableId! }
  );

  return NextResponse.json(result);
}
