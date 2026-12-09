import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { equipmentPorts, portTypes } from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";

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
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid port id", 400);

  try {
    const body = updatePortSchema.parse(await req.json());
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
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid port id", 400);

  try {
    await db.delete(equipmentPorts).where(eq(equipmentPorts.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
