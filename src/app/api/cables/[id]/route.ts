import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cableCategories, cables, cableStrands, sites } from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";
import { validateCableSameCluster } from "@/lib/topology-rules";

const updateCableSchema = z.object({
  name: z.string().trim().min(1).max(128).optional(),
  category: z.enum(cableCategories).optional(),
  siteAId: z.number().int().positive().optional(),
  siteBId: z.number().int().positive().nullable().optional(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid cable id", 400);

  const [cable] = await db.select().from(cables).where(eq(cables.id, id));
  if (!cable) return jsonError("Cable not found", 404);

  const strands = await db
    .select()
    .from(cableStrands)
    .where(eq(cableStrands.cableId, id))
    .orderBy(asc(cableStrands.sortOrder), asc(cableStrands.id));

  return NextResponse.json({ cable: { ...cable, strands } });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid cable id", 400);

  try {
    const body = updateCableSchema.parse(await req.json());
    const [existing] = await db
      .select()
      .from(cables)
      .where(eq(cables.id, id))
      .limit(1);
    if (!existing) return jsonError("Cable not found", 404);

    const updates: Partial<typeof cables.$inferInsert> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.category !== undefined) updates.category = body.category;
    if (body.siteAId !== undefined) updates.siteAId = body.siteAId;
    if (body.siteBId !== undefined) updates.siteBId = body.siteBId;
    if (body.notes !== undefined) updates.notes = body.notes || null;

    if (Object.keys(updates).length === 0) {
      return jsonError("No fields to update", 400);
    }

    const nextSiteAId = body.siteAId ?? existing.siteAId;
    const nextSiteBId =
      body.siteBId !== undefined ? body.siteBId : existing.siteBId;

    const [siteA] = await db
      .select()
      .from(sites)
      .where(eq(sites.id, nextSiteAId))
      .limit(1);
    if (!siteA) return jsonError("Site A not found", 404);

    let siteB: typeof siteA | null = null;
    if (nextSiteBId) {
      const [foundB] = await db
        .select()
        .from(sites)
        .where(eq(sites.id, nextSiteBId))
        .limit(1);
      if (!foundB) return jsonError("Site B not found", 404);
      siteB = foundB;
    }

    const clusterErr = validateCableSameCluster(siteA, siteB);
    if (clusterErr) return jsonError(clusterErr, 409);

    const nextName = body.name ?? existing.name;
    const nextCategory = body.category ?? existing.category;

    const sameSiteOthers = await db
      .select({ id: cables.id, name: cables.name })
      .from(cables)
      .where(and(eq(cables.siteAId, nextSiteAId), ne(cables.id, id)));
    if (
      sameSiteOthers.some(
        (c) => c.name.toLowerCase() === nextName.toLowerCase()
      )
    ) {
      return jsonError(
        `A pigtail or cable named "${nextName}" already exists at this site.`,
        409
      );
    }

    if (nextCategory !== "pigtail") {
      const otherCables = await db
        .select({ id: cables.id, name: cables.name, category: cables.category })
        .from(cables)
        .where(ne(cables.id, id));
      if (
        otherCables.some(
          (c) =>
            c.category !== "pigtail" &&
            c.name.toLowerCase() === nextName.toLowerCase()
        )
      ) {
        return jsonError(`A cable named "${nextName}" already exists.`, 409);
      }
    }

    await db.update(cables).set(updates).where(eq(cables.id, id));
    if (body.category === "ethernet" || body.category === "fiber_patch") {
      await db.delete(cableStrands).where(eq(cableStrands.cableId, id));
    } else if (nextCategory === "pigtail" && body.name !== undefined) {
      await db
        .update(cableStrands)
        .set({ label: body.name })
        .where(eq(cableStrands.cableId, id));
    }
    const [cable] = await db.select().from(cables).where(eq(cables.id, id));
    return NextResponse.json({ cable });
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
  if (!id) return jsonError("Invalid cable id", 400);

  try {
    await db.delete(cables).where(eq(cables.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
