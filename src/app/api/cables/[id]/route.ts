import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cableCategories, cables, cableStrands, sites } from "@/db/schema";
import { getActiveScenarioId } from "@/lib/active-scenario";
import {
  handleRouteError,
  jsonError,
  parseEntityId,
  requireApiSession,
  requireCurrentUser,
} from "@/lib/api-helpers";
import {
  deletePlannedChangeCascade,
  loadProjectedContext,
  recordScenarioRemoval,
  updatePlannedChangePayload,
} from "@/lib/scenario-db";
import { isIntraSiteCable, validateCableSameCluster } from "@/lib/topology-rules";

const nonZeroInt = z.number().int().refine((n) => n !== 0);

const updateCableSchema = z.object({
  name: z.string().trim().min(1).max(128).optional(),
  category: z.enum(cableCategories).optional(),
  siteAId: nonZeroInt.optional(),
  siteBId: nonZeroInt.nullable().optional(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const scenarioId = await getActiveScenarioId(req);
  const id = parseEntityId((await context.params).id, scenarioId !== null);
  if (!id) return jsonError("Invalid cable id", 400);

  if (scenarioId !== null) {
    const { projected } = await loadProjectedContext(scenarioId);
    const cable = projected.cables.find((c) => c.id === id);
    if (!cable) return jsonError("Cable not found", 404);
    const strands = projected.strands
      .filter((s) => s.cableId === id)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    return NextResponse.json({ cable: { ...cable, strands } });
  }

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
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  const scenarioId = await getActiveScenarioId(req);
  const id = parseEntityId((await context.params).id, scenarioId !== null);
  if (!id) return jsonError("Invalid cable id", 400);

  try {
    const body = updateCableSchema.parse(await req.json());

    if (scenarioId !== null) {
      if (id > 0) {
        return jsonError(
          "Existing live cables cannot be edited in Planning Mode. Switch to Current (Live) to edit live details, or plan a removal.",
          409
        );
      }

      const { projected, changes } = await loadProjectedContext(scenarioId);
      const existing = projected.cables.find((c) => c.id === id);
      if (!existing) return jsonError("Planned cable not found", 404);

      const nextSiteAId = body.siteAId ?? existing.siteAId;
      const nextSiteBId =
        body.siteBId !== undefined ? body.siteBId : existing.siteBId;

      const siteA = projected.sites.find((s) => s.id === nextSiteAId);
      if (!siteA) return jsonError("Site A not found", 404);

      let siteB: typeof siteA | null = null;
      if (nextSiteBId) {
        siteB = projected.sites.find((s) => s.id === nextSiteBId) ?? null;
        if (!siteB) return jsonError("Site B not found", 404);
      }

      const clusterErr = validateCableSameCluster(siteA, siteB);
      if (clusterErr) return jsonError(clusterErr, 409);

      const nextName = body.name ?? existing.name;
      const nextCategory = body.category ?? existing.category;

      if (
        projected.cables.some(
          (c) =>
            c.id !== id &&
            c.siteAId === nextSiteAId &&
            c.name.toLowerCase() === nextName.toLowerCase()
        )
      ) {
        return jsonError(
          `A pigtail or cable named "${nextName}" already exists at this site.`,
          409
        );
      }

      if (
        !isIntraSiteCable({
          category: nextCategory,
          siteAId: nextSiteAId,
          siteBId: nextSiteBId,
        })
      ) {
        const siteClusterById = new Map(
          projected.sites.map((s) => [s.id, s.clusterId])
        );
        if (
          projected.cables.some(
            (c) =>
              c.id !== id &&
              !isIntraSiteCable(c) &&
              siteClusterById.get(c.siteAId) === siteA.clusterId &&
              c.name.toLowerCase() === nextName.toLowerCase()
          )
        ) {
          return jsonError(
            `An inter-site cable named "${nextName}" already exists in this cluster.`,
            409
          );
        }
      }

      const updated = await updatePlannedChangePayload(
        scenarioId,
        id,
        "add_cable",
        (prev) => ({
          ...prev,
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.category !== undefined ? { category: body.category } : {}),
          ...(body.siteAId !== undefined ? { siteAId: body.siteAId } : {}),
          ...(body.siteBId !== undefined ? { siteBId: body.siteBId } : {}),
          ...(body.notes !== undefined ? { notes: body.notes || null } : {}),
        }),
        current.user.id
      );
      if (!updated) return jsonError("Planned cable not found", 404);

      const plannedStrands = changes.filter(
        (c) => c.opType === "add_strand" && Number(c.payload?.cableId) === id
      );
      if (body.category === "ethernet" || body.category === "fiber_patch") {
        for (const st of plannedStrands) {
          await deletePlannedChangeCascade(scenarioId, st.id);
        }
      } else if (nextCategory === "pigtail" && body.name !== undefined) {
        for (const st of plannedStrands) {
          await updatePlannedChangePayload(
            scenarioId,
            -st.id,
            "add_strand",
            (prev) => ({ ...prev, label: body.name }),
            current.user.id
          );
        }
      }

      return NextResponse.json({ cable: { id, ...updated.payload } });
    }

    if (
      (body.siteAId && body.siteAId < 0) ||
      (body.siteBId && body.siteBId < 0)
    ) {
      return jsonError("Invalid site id", 400);
    }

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

    if (
      !isIntraSiteCable({
        category: nextCategory,
        siteAId: nextSiteAId,
        siteBId: nextSiteBId,
      })
    ) {
      const clusterCables = await db
        .select({
          id: cables.id,
          name: cables.name,
          category: cables.category,
          siteAId: cables.siteAId,
          siteBId: cables.siteBId,
        })
        .from(cables)
        .innerJoin(sites, eq(cables.siteAId, sites.id))
        .where(eq(sites.clusterId, siteA.clusterId));
      if (
        clusterCables.some(
          (c) =>
            c.id !== id &&
            !isIntraSiteCable(c) &&
            c.name.toLowerCase() === nextName.toLowerCase()
        )
      ) {
        return jsonError(
          `An inter-site cable named "${nextName}" already exists in this cluster.`,
          409
        );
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
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  const scenarioId = await getActiveScenarioId(req);
  const id = parseEntityId((await context.params).id, scenarioId !== null);
  if (!id) return jsonError("Invalid cable id", 400);

  try {
    if (scenarioId !== null) {
      if (id < 0) {
        const deleted = await deletePlannedChangeCascade(scenarioId, id);
        if (deleted.length === 0) return jsonError("Planned cable not found", 404);
        return NextResponse.json({ ok: true });
      }
      const [existing] = await db
        .select({ id: cables.id })
        .from(cables)
        .where(eq(cables.id, id))
        .limit(1);
      if (!existing) return jsonError("Cable not found", 404);
      await recordScenarioRemoval(scenarioId, "remove_cable", id, current.user.id);
      return NextResponse.json({ ok: true });
    }

    await db.delete(cables).where(eq(cables.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
