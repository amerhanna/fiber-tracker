import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { spliceBoxes } from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";

const updateBoxSchema = z.object({
  name: z.string().trim().min(1).max(128).optional(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid splice box id", 400);

  try {
    const body = updateBoxSchema.parse(await req.json());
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
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid splice box id", 400);

  try {
    await db.delete(spliceBoxes).where(eq(spliceBoxes.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
