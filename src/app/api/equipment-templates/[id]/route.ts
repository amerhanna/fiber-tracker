import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { equipmentTemplates, equipmentTypes, portTypes } from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";

const updateTemplateSchema = z.object({
  name: z.string().trim().min(1).max(128).optional(),
  type: z.enum(equipmentTypes).optional(),
  model: z.string().trim().max(128).optional().nullable(),
  addressable: z.boolean().optional(),
  notes: z.string().trim().max(2000).optional().nullable(),
  defaultPorts: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(64),
        portType: z.enum(portTypes).default("ethernet"),
        colorHex: z.string().trim().max(16).optional().nullable(),
      })
    )
    .min(1)
    .max(128)
    .optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid template id", 400);

  try {
    const body = updateTemplateSchema.parse(await req.json());
    const updates: Partial<typeof equipmentTemplates.$inferInsert> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.type !== undefined) updates.type = body.type;
    if (body.model !== undefined) updates.model = body.model || null;
    if (body.addressable !== undefined) updates.addressable = body.addressable;
    if (body.notes !== undefined) updates.notes = body.notes || null;
    if (body.defaultPorts !== undefined) updates.defaultPorts = body.defaultPorts;

    if (Object.keys(updates).length === 0) {
      return jsonError("No fields to update", 400);
    }

    await db
      .update(equipmentTemplates)
      .set(updates)
      .where(eq(equipmentTemplates.id, id));
    const [updated] = await db
      .select()
      .from(equipmentTemplates)
      .where(eq(equipmentTemplates.id, id));
    if (!updated) return jsonError("Device type not found", 404);
    return NextResponse.json({ template: updated });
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
  if (!id) return jsonError("Invalid template id", 400);

  try {
    await db.delete(equipmentTemplates).where(eq(equipmentTemplates.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
