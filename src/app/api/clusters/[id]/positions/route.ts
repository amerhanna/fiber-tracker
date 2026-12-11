import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { clusters, sites } from "@/db/schema";
import { getActiveScenarioId } from "@/lib/active-scenario";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireCurrentUser,
} from "@/lib/api-helpers";
import { updatePlannedChangePayload } from "@/lib/scenario-db";

const positionsSchema = z.object({
  positions: z
    .array(
      z.object({
        siteId: z.number().int().refine((n) => n !== 0),
        mapX: z.number().int().min(0).max(2000).nullable(),
        mapY: z.number().int().min(0).max(2000).nullable(),
      })
    )
    .min(1)
    .max(500),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  const clusterId = parseId((await context.params).id);
  if (!clusterId) return jsonError("Invalid cluster id", 400);

  try {
    const scenarioId = await getActiveScenarioId(req);
    const [cluster] = await db
      .select({ id: clusters.id })
      .from(clusters)
      .where(eq(clusters.id, clusterId))
      .limit(1);
    if (!cluster) return jsonError("Cluster not found", 404);

    const body = positionsSchema.parse(await req.json());

    for (const pos of body.positions) {
      if (pos.siteId < 0) {
        if (scenarioId !== null) {
          await updatePlannedChangePayload(
            scenarioId,
            pos.siteId,
            "add_site",
            (prev) => ({
              ...prev,
              mapX: pos.mapX,
              mapY: pos.mapY,
            }),
            current.user.id
          );
        }
        continue;
      }
      await db
        .update(sites)
        .set({ mapX: pos.mapX, mapY: pos.mapY })
        .where(and(eq(sites.id, pos.siteId), eq(sites.clusterId, clusterId)));
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
