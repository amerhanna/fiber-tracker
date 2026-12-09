import { NextRequest, NextResponse } from "next/server";
import { eq, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cables, clusters, sites } from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";
import { deleteSiteWithDependencies, loadSiteDetail } from "@/lib/topology-db";
import { validateSiteClusterMove } from "@/lib/topology-rules";

const updateSiteSchema = z.object({
  clusterId: z.number().int().positive().optional(),
  name: z.string().trim().min(1).max(128).optional(),
  address: z.string().trim().max(255).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  mapX: z.number().int().min(0).max(2000).nullable().optional(),
  mapY: z.number().int().min(0).max(2000).nullable().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid site id", 400);

  const detail = await loadSiteDetail(id);
  if (!detail) return jsonError("Site not found", 404);

  return NextResponse.json(detail);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid site id", 400);

  try {
    const body = updateSiteSchema.parse(await req.json());
    const [existingSite] = await db
      .select()
      .from(sites)
      .where(eq(sites.id, id))
      .limit(1);
    if (!existingSite) return jsonError("Site not found", 404);

    const updates: Partial<typeof sites.$inferInsert> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.address !== undefined) updates.address = body.address || null;
    if (body.notes !== undefined) updates.notes = body.notes || null;
    if (body.mapX !== undefined) updates.mapX = body.mapX;
    if (body.mapY !== undefined) updates.mapY = body.mapY;

    if (
      body.clusterId !== undefined &&
      body.clusterId !== existingSite.clusterId
    ) {
      const [targetCluster] = await db
        .select({ id: clusters.id })
        .from(clusters)
        .where(eq(clusters.id, body.clusterId))
        .limit(1);
      if (!targetCluster) return jsonError("Cluster not found", 404);

      const [touchingCables, allSites] = await Promise.all([
        db
          .select({
            name: cables.name,
            siteAId: cables.siteAId,
            siteBId: cables.siteBId,
          })
          .from(cables)
          .where(or(eq(cables.siteAId, id), eq(cables.siteBId, id))),
        db
          .select({
            id: sites.id,
            name: sites.name,
            clusterId: sites.clusterId,
          })
          .from(sites),
      ]);
      const sitesById = new Map(allSites.map((s) => [s.id, s]));
      const moveErr = validateSiteClusterMove(
        id,
        body.clusterId,
        touchingCables,
        sitesById
      );
      if (moveErr) return jsonError(moveErr, 409);

      updates.clusterId = body.clusterId;
      if (body.mapX === undefined) updates.mapX = null;
      if (body.mapY === undefined) updates.mapY = null;
    }

    if (Object.keys(updates).length === 0) {
      return jsonError("No fields to update", 400);
    }

    await db.update(sites).set(updates).where(eq(sites.id, id));
    const [site] = await db.select().from(sites).where(eq(sites.id, id));
    return NextResponse.json({ site });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid site id", 400);

  try {
    const deleted = await deleteSiteWithDependencies(id);
    if (!deleted) return jsonError("Site not found", 404);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
