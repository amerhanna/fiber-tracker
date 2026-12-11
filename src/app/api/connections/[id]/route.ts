import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { connections } from "@/db/schema";
import { getActiveScenarioId } from "@/lib/active-scenario";
import {
  handleRouteError,
  jsonError,
  parseEntityId,
  requireCurrentUser,
} from "@/lib/api-helpers";
import {
  deletePlannedChangeCascade,
  recordScenarioRemoval,
  updatePlannedChangePayload,
} from "@/lib/scenario-db";

const updateConnSchema = z.object({
  externalText: z.string().trim().min(1).max(255).optional(),
  label: z.string().trim().max(128).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  const scenarioId = await getActiveScenarioId(req);
  const id = parseEntityId((await context.params).id, scenarioId !== null);
  if (!id) return jsonError("Invalid connection id", 400);

  try {
    const body = updateConnSchema.parse(await req.json());

    if (scenarioId !== null) {
      if (id > 0) {
        return jsonError(
          "Existing live connections cannot be edited in Planning Mode. Disconnect and reconnect in this scenario instead.",
          409
        );
      }
      const updated = await updatePlannedChangePayload(
        scenarioId,
        id,
        "add_connection",
        (prev) => ({
          ...prev,
          ...(body.externalText !== undefined
            ? { externalText: body.externalText }
            : {}),
          ...(body.label !== undefined ? { label: body.label || null } : {}),
        }),
        current.user.id
      );
      if (!updated) return jsonError("Planned connection not found", 404);
      return NextResponse.json({ connection: { id, ...updated.payload } });
    }

    const updates: Partial<typeof connections.$inferInsert> = {};
    if (body.externalText !== undefined) updates.externalText = body.externalText;
    if (body.label !== undefined) updates.label = body.label || null;

    if (Object.keys(updates).length === 0) {
      return jsonError("No fields to update", 400);
    }

    await db.update(connections).set(updates).where(eq(connections.id, id));
    const [updated] = await db
      .select()
      .from(connections)
      .where(eq(connections.id, id));
    if (!updated) return jsonError("Connection not found", 404);
    return NextResponse.json({ connection: updated });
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
  if (!id) return jsonError("Invalid connection id", 400);

  try {
    if (scenarioId !== null) {
      if (id < 0) {
        const deleted = await deletePlannedChangeCascade(scenarioId, id);
        if (deleted.length === 0) {
          return jsonError("Planned connection not found", 404);
        }
        return NextResponse.json({ ok: true });
      }
      const [existing] = await db
        .select({ id: connections.id })
        .from(connections)
        .where(eq(connections.id, id))
        .limit(1);
      if (!existing) return jsonError("Connection not found", 404);
      await recordScenarioRemoval(
        scenarioId,
        "remove_connection",
        id,
        current.user.id
      );
      return NextResponse.json({ ok: true });
    }

    await db.delete(connections).where(eq(connections.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
