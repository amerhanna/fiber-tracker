import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cableStrands } from "@/db/schema";
import { getActiveScenarioId } from "@/lib/active-scenario";
import {
  handleRouteError,
  jsonError,
  parseEntityId,
  requireCurrentUser,
} from "@/lib/api-helpers";
import {
  deletePlannedChangeCascade,
  loadProjectedContext,
  recordScenarioRemoval,
  updatePlannedChangePayload,
} from "@/lib/scenario-db";

const updateStrandSchema = z.object({
  label: z.string().trim().min(1).max(64).optional(),
  colorHex: z.string().trim().max(16).optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  const scenarioId = await getActiveScenarioId(req);
  const id = parseEntityId((await context.params).id, scenarioId !== null);
  if (!id) return jsonError("Invalid strand id", 400);

  try {
    const body = updateStrandSchema.parse(await req.json());

    if (scenarioId !== null) {
      if (id > 0) {
        return jsonError(
          "Existing live strands cannot be edited in Planning Mode. Switch to Current (Live) to edit live details.",
          409
        );
      }

      const { projected } = await loadProjectedContext(scenarioId);
      const existing = projected.strands.find((s) => s.id === id);
      if (!existing) return jsonError("Planned strand not found", 404);

      if (
        body.label !== undefined &&
        projected.strands.some(
          (s) =>
            s.id !== id &&
            s.cableId === existing.cableId &&
            s.label.toLowerCase() === body.label!.toLowerCase()
        )
      ) {
        return jsonError("A strand with that label already exists on this cable.", 409);
      }

      const updated = await updatePlannedChangePayload(
        scenarioId,
        id,
        "add_strand",
        (prev) => ({
          ...prev,
          ...(body.label !== undefined ? { label: body.label } : {}),
          ...(body.colorHex !== undefined ? { colorHex: body.colorHex } : {}),
          ...(body.notes !== undefined ? { notes: body.notes || null } : {}),
        }),
        current.user.id
      );
      if (!updated) return jsonError("Planned strand not found", 404);
      return NextResponse.json({ strand: { id, ...updated.payload } });
    }

    const updates: Partial<typeof cableStrands.$inferInsert> = {};
    if (body.label !== undefined) updates.label = body.label;
    if (body.colorHex !== undefined) updates.colorHex = body.colorHex;
    if (body.notes !== undefined) updates.notes = body.notes || null;

    if (Object.keys(updates).length === 0) {
      return jsonError("No fields to update", 400);
    }

    await db.update(cableStrands).set(updates).where(eq(cableStrands.id, id));
    const [strand] = await db
      .select()
      .from(cableStrands)
      .where(eq(cableStrands.id, id));
    if (!strand) return jsonError("Strand not found", 404);
    return NextResponse.json({ strand });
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
  if (!id) return jsonError("Invalid strand id", 400);

  try {
    if (scenarioId !== null) {
      if (id < 0) {
        const deleted = await deletePlannedChangeCascade(scenarioId, id);
        if (deleted.length === 0) return jsonError("Planned strand not found", 404);
        return NextResponse.json({ ok: true });
      }
      const [existing] = await db
        .select({ id: cableStrands.id })
        .from(cableStrands)
        .where(eq(cableStrands.id, id))
        .limit(1);
      if (!existing) return jsonError("Strand not found", 404);
      await recordScenarioRemoval(scenarioId, "remove_strand", id, current.user.id);
      return NextResponse.json({ ok: true });
    }

    await db.delete(cableStrands).where(eq(cableStrands.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
