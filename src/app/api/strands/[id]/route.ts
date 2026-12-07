import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cableStrands } from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";

const updateStrandSchema = z.object({
  label: z.string().trim().min(1).max(64).optional(),
  colorHex: z.string().trim().max(16).optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid strand id", 400);

  try {
    const body = updateStrandSchema.parse(await req.json());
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
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid strand id", 400);

  try {
    await db.delete(cableStrands).where(eq(cableStrands.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
