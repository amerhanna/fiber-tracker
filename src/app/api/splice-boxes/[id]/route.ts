import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { spliceBoxes } from "@/db/schema";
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

const updateBoxSchema = z.object({
  name: z.string().trim().min(1).max(128).optional(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  const scenarioId = await getActiveScenarioId(req);
  const id = parseEntityId((await context.params).id, scenarioId !== null);
  if (!id) return jsonError("Invalid splice box id", 400);

  try {
    const body = updateBoxSchema.parse(await req.json());

    if (scenarioId !== null) {
      if (id > 0) {
        return jsonError(
          "Existing live splice boxes cannot be edited in Planning Mode. Switch to Current (Live) to edit live details, or plan a removal.",
          409
        );
      }

      const { projected } = await loadProjectedContext(scenarioId);
      const existing = projected.spliceBoxes.find((b) => b.id === id);
      if (!existing) return jsonError("Planned splice box not found", 404);

      if (
        body.name !== undefined &&
        projected.spliceBoxes.some(
          (b) =>
            b.id !== id &&
            b.siteId === existing.siteId &&
            b.name.toLowerCase() === body.name!.toLowerCase()
        )
      ) {
        return jsonError("A splice box with that name already exists at this site.", 409);
      }

      const updated = await updatePlannedChangePayload(
        scenarioId,
        id,
        "add_splice_box",
        (prev) => ({
          ...prev,
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.notes !== undefined ? { notes: body.notes || null } : {}),
        }),
        current.user.id
      );
      if (!updated) return jsonError("Planned splice box not found", 404);
      return NextResponse.json({ spliceBox: { id, ...updated.payload } });
    }

    const updates: Partial<typeof spliceBoxes.$inferInsert> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.notes !== undefined) updates.notes = body.notes || null;

    if (Object.keys(updates).length === 0) {
      return jsonError("No fields to update", 400);
    }

    await db.update(spliceBoxes).set(updates).where(eq(spliceBoxes.id, id));
    const [box] = await db
      .select()
      .from(spliceBoxes)
      .where(eq(spliceBoxes.id, id));
    if (!box) return jsonError("Splice box not found", 404);
    return NextResponse.json({ spliceBox: box });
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
  if (!id) return jsonError("Invalid splice box id", 400);

  try {
    if (scenarioId !== null) {
      if (id < 0) {
        const deleted = await deletePlannedChangeCascade(scenarioId, id);
        if (deleted.length === 0) return jsonError("Planned splice box not found", 404);
        return NextResponse.json({ ok: true });
      }
      const [existing] = await db
        .select({ id: spliceBoxes.id })
        .from(spliceBoxes)
        .where(eq(spliceBoxes.id, id))
        .limit(1);
      if (!existing) return jsonError("Splice box not found", 404);
      await recordScenarioRemoval(
        scenarioId,
        "remove_splice_box",
        id,
        current.user.id
      );
      return NextResponse.json({ ok: true });
    }

    await db.delete(spliceBoxes).where(eq(spliceBoxes.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
