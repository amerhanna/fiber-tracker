import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { wirelessLinks } from "@/db/schema";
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

const updateWirelessLinkSchema = z.object({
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
  if (!id) return jsonError("Invalid wireless link id", 400);

  try {
    const body = updateWirelessLinkSchema.parse(await req.json());

    if (scenarioId !== null) {
      if (id > 0) {
        return jsonError(
          "Existing live wireless links cannot be edited in Planning Mode. Switch to Current (Live) to edit, or plan a removal.",
          409
        );
      }

      const updated = await updatePlannedChangePayload(
        scenarioId,
        id,
        "add_wireless_link",
        (prev) => ({
          ...prev,
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.notes !== undefined ? { notes: body.notes || null } : {}),
        }),
        current.user.id
      );
      if (!updated) return jsonError("Planned wireless link not found", 404);
      return NextResponse.json({ wirelessLink: { id, ...updated.payload } });
    }

    const [existing] = await db
      .select()
      .from(wirelessLinks)
      .where(eq(wirelessLinks.id, id))
      .limit(1);
    if (!existing) return jsonError("Wireless link not found", 404);

    const updates: Partial<typeof wirelessLinks.$inferInsert> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.notes !== undefined) updates.notes = body.notes || null;
    if (Object.keys(updates).length === 0) {
      return jsonError("No fields to update", 400);
    }

    await db.update(wirelessLinks).set(updates).where(eq(wirelessLinks.id, id));
    const [updated] = await db
      .select()
      .from(wirelessLinks)
      .where(eq(wirelessLinks.id, id));
    return NextResponse.json({ wirelessLink: updated });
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
  if (!id) return jsonError("Invalid wireless link id", 400);

  try {
    if (scenarioId !== null) {
      if (id < 0) {
        const deletedIds = await deletePlannedChangeCascade(scenarioId, -id);
        if (deletedIds.length === 0) {
          return jsonError("Planned wireless link not found", 404);
        }
        return NextResponse.json({ ok: true, deletedChangeIds: deletedIds });
      }

      const { projected } = await loadProjectedContext(scenarioId);
      const exists = (projected.wirelessLinks ?? []).some((wl) => wl.id === id);
      if (!exists) return jsonError("Wireless link not found", 404);

      await recordScenarioRemoval(
        scenarioId,
        "remove_wireless_link",
        id,
        current.user.id
      );
      return NextResponse.json({ ok: true, plannedRemoval: true });
    }

    const [existing] = await db
      .select()
      .from(wirelessLinks)
      .where(eq(wirelessLinks.id, id))
      .limit(1);
    if (!existing) return jsonError("Wireless link not found", 404);

    await db.delete(wirelessLinks).where(eq(wirelessLinks.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
