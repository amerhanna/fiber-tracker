import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { equipmentPorts, portTypes } from "@/db/schema";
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

const updatePortSchema = z.object({
  name: z.string().trim().min(1).max(64).optional(),
  portType: z.enum(portTypes).optional(),
  colorHex: z.string().trim().max(16).optional().nullable(),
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
  if (!id) return jsonError("Invalid port id", 400);

  try {
    const body = updatePortSchema.parse(await req.json());

    if (scenarioId !== null) {
      if (id > 0) {
        return jsonError(
          "Existing live ports cannot be edited in Planning Mode. Switch to Current (Live) to edit live details.",
          409
        );
      }

      const { projected } = await loadProjectedContext(scenarioId);
      const existing = projected.ports.find((p) => p.id === id);
      if (!existing) return jsonError("Planned port not found", 404);

      if (
        body.name !== undefined &&
        projected.ports.some(
          (p) =>
            p.id !== id &&
            p.equipmentId === existing.equipmentId &&
            p.name.toLowerCase() === body.name!.toLowerCase()
        )
      ) {
        return jsonError("A port with that name already exists on this equipment.", 409);
      }

      const updated = await updatePlannedChangePayload(
        scenarioId,
        id,
        "add_port",
        (prev) => ({
          ...prev,
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.portType !== undefined ? { portType: body.portType } : {}),
          ...(body.colorHex !== undefined ? { colorHex: body.colorHex || null } : {}),
          ...(body.notes !== undefined ? { notes: body.notes || null } : {}),
        }),
        current.user.id
      );
      if (!updated) return jsonError("Planned port not found", 404);
      return NextResponse.json({ port: { id, ...updated.payload } });
    }

    const updates: Partial<typeof equipmentPorts.$inferInsert> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.portType !== undefined) updates.portType = body.portType;
    if (body.colorHex !== undefined) updates.colorHex = body.colorHex || null;
    if (body.notes !== undefined) updates.notes = body.notes || null;

    if (Object.keys(updates).length === 0) {
      return jsonError("No fields to update", 400);
    }

    await db
      .update(equipmentPorts)
      .set(updates)
      .where(eq(equipmentPorts.id, id));
    const [port] = await db
      .select()
      .from(equipmentPorts)
      .where(eq(equipmentPorts.id, id));
    if (!port) return jsonError("Port not found", 404);
    return NextResponse.json({ port });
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
  if (!id) return jsonError("Invalid port id", 400);

  try {
    if (scenarioId !== null) {
      if (id < 0) {
        const deleted = await deletePlannedChangeCascade(scenarioId, id);
        if (deleted.length === 0) return jsonError("Planned port not found", 404);
        return NextResponse.json({ ok: true });
      }
      const [existing] = await db
        .select({ id: equipmentPorts.id })
        .from(equipmentPorts)
        .where(eq(equipmentPorts.id, id))
        .limit(1);
      if (!existing) return jsonError("Port not found", 404);
      await recordScenarioRemoval(scenarioId, "remove_port", id, current.user.id);
      return NextResponse.json({ ok: true });
    }

    await db.delete(equipmentPorts).where(eq(equipmentPorts.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
