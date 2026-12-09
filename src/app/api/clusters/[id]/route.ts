import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { clusters, sites } from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";

const updateClusterSchema = z.object({
  name: z.string().trim().min(1).max(128).optional(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid cluster id", 400);

  try {
    const body = updateClusterSchema.parse(await req.json());
    const updates: Partial<typeof clusters.$inferInsert> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.notes !== undefined) updates.notes = body.notes || null;

    if (Object.keys(updates).length === 0) {
      return jsonError("No fields to update", 400);
    }

    await db.update(clusters).set(updates).where(eq(clusters.id, id));
    const [cluster] = await db
      .select()
      .from(clusters)
      .where(eq(clusters.id, id));
    if (!cluster) return jsonError("Cluster not found", 404);
    return NextResponse.json({ cluster });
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
  if (!id) return jsonError("Invalid cluster id", 400);

  try {
    const clusterSites = await db
      .select({ id: sites.id })
      .from(sites)
      .where(eq(sites.clusterId, id));
    if (clusterSites.length > 0) {
      return jsonError(
        `Cannot delete cluster while it still has ${clusterSites.length} site(s). Move or delete those sites first.`,
        409
      );
    }

    await db.delete(clusters).where(eq(clusters.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
