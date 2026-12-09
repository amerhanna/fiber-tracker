import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { clusters, sites } from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";

const positionsSchema = z.object({
  positions: z
    .array(
      z.object({
        siteId: z.number().int().positive(),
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
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const clusterId = parseId((await context.params).id);
  if (!clusterId) return jsonError("Invalid cluster id", 400);

  try {
    const [cluster] = await db
      .select({ id: clusters.id })
      .from(clusters)
      .where(eq(clusters.id, clusterId))
      .limit(1);
    if (!cluster) return jsonError("Cluster not found", 404);

    const body = positionsSchema.parse(await req.json());

    await db.transaction(async (tx) => {
      for (const pos of body.positions) {
        await tx
          .update(sites)
          .set({ mapX: pos.mapX, mapY: pos.mapY })
          .where(and(eq(sites.id, pos.siteId), eq(sites.clusterId, clusterId)));
      }
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
