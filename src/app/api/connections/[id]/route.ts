import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { connections } from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";

const updateConnSchema = z.object({
  externalText: z.string().trim().min(1).max(255).optional(),
  label: z.string().trim().max(128).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid connection id", 400);

  try {
    const body = updateConnSchema.parse(await req.json());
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
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid connection id", 400);

  try {
    await db.delete(connections).where(eq(connections.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
