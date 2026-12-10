import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { equipment, equipmentTypes } from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";

const updateEquipmentSchema = z.object({
  name: z.string().trim().min(1).max(128).optional(),
  type: z.enum(equipmentTypes).optional(),
  model: z.string().trim().max(128).optional().nullable(),
  addressable: z.boolean().optional(),
  ipAddress: z.string().trim().max(64).optional().nullable(),
  macAddress: z.string().trim().max(32).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  siteId: z.number().int().positive().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid equipment id", 400);

  try {
    const body = updateEquipmentSchema.parse(await req.json());
    const updates: Partial<typeof equipment.$inferInsert> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.type !== undefined) updates.type = body.type;
    if (body.model !== undefined) updates.model = body.model || null;
    if (body.addressable !== undefined) {
      updates.addressable = body.addressable;
      if (!body.addressable) {
        updates.ipAddress = null;
        updates.macAddress = null;
      }
    }
    if (body.ipAddress !== undefined && body.addressable !== false) {
      updates.ipAddress = body.ipAddress || null;
    }
    if (body.macAddress !== undefined && body.addressable !== false) {
      updates.macAddress = body.macAddress || null;
    }
    if (body.notes !== undefined) updates.notes = body.notes || null;
    if (body.siteId !== undefined) updates.siteId = body.siteId;

    if (Object.keys(updates).length === 0) {
      return jsonError("No fields to update", 400);
    }

    await db.update(equipment).set(updates).where(eq(equipment.id, id));
    const [updated] = await db
      .select()
      .from(equipment)
      .where(eq(equipment.id, id));
    if (!updated) return jsonError("Equipment not found", 404);
    return NextResponse.json({ equipment: updated });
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
  if (!id) return jsonError("Invalid equipment id", 400);

  try {
    await db.delete(equipment).where(eq(equipment.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
