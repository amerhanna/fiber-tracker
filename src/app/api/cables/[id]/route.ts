import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cableCategories, cables, cableStrands } from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";

const updateCableSchema = z.object({
  name: z.string().trim().min(1).max(128).optional(),
  category: z.enum(cableCategories).optional(),
  siteAId: z.number().int().positive().optional(),
  siteBId: z.number().int().positive().nullable().optional(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid cable id", 400);

  const [cable] = await db.select().from(cables).where(eq(cables.id, id));
  if (!cable) return jsonError("Cable not found", 404);

  const strands = await db
    .select()
    .from(cableStrands)
    .where(eq(cableStrands.cableId, id))
    .orderBy(asc(cableStrands.sortOrder), asc(cableStrands.id));

  return NextResponse.json({ cable: { ...cable, strands } });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid cable id", 400);

  try {
    const body = updateCableSchema.parse(await req.json());
    const updates: Partial<typeof cables.$inferInsert> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.category !== undefined) updates.category = body.category;
    if (body.siteAId !== undefined) updates.siteAId = body.siteAId;
    if (body.siteBId !== undefined) updates.siteBId = body.siteBId;
    if (body.notes !== undefined) updates.notes = body.notes || null;

    if (Object.keys(updates).length === 0) {
      return jsonError("No fields to update", 400);
    }

    await db.update(cables).set(updates).where(eq(cables.id, id));
    if (body.category === "ethernet" || body.category === "fiber_patch") {
      await db.delete(cableStrands).where(eq(cableStrands.cableId, id));
    }
    const [cable] = await db.select().from(cables).where(eq(cables.id, id));
    if (!cable) return jsonError("Cable not found", 404);
    return NextResponse.json({ cable });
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
  if (!id) return jsonError("Invalid cable id", 400);

  try {
    await db.delete(cables).where(eq(cables.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
