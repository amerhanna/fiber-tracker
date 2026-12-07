import { NextRequest, NextResponse } from "next/server";
import { jsonError, parseId, requireApiSession } from "@/lib/api-helpers";
import { loadTopologyGraph } from "@/lib/topology-db";
import { traceFromStart } from "@/lib/topology-rules";

export async function GET(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const portIdRaw = req.nextUrl.searchParams.get("portId");
  const strandIdRaw = req.nextUrl.searchParams.get("strandId");

  const portId = portIdRaw ? parseId(portIdRaw) : null;
  const strandId = strandIdRaw ? parseId(strandIdRaw) : null;

  if (!portId && !strandId) {
    return jsonError("Provide either portId or strandId query parameter.", 400);
  }

  const graph = await loadTopologyGraph();
  const hops = traceFromStart(
    graph,
    portId ? { type: "port", id: portId } : { type: "strand", id: strandId! }
  );

  return NextResponse.json({ hops });
}
