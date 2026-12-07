import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { sites } from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";
import { loadSiteDetail } from "@/lib/topology-db";

const updateSiteSchema = z.object({
  name: z.string().trim().min(1).max(128).optional(),
  address: z.string().trim().max(255).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid site id", 400);

  const detail = await loadSiteDetail(id);
  if (!detail) return jsonError("Site not found", 404);

  return NextResponse.json(detail);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid site id", 400);

  try {
    const body = updateSiteSchema.parse(await req.json());
    const updates: Partial<typeof sites.$inferInsert> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.address !== undefined) updates.address = body.address || null;
    if (body.notes !== undefined) updates.notes = body.notes || null;

    if (Object.keys(updates).length === 0) {
      return jsonError("No fields to update", 400);
    }

    await db.update(sites).set(updates).where(eq(sites.id, id));
    const [site] = await db.select().from(sites).where(eq(sites.id, id));
    if (!site) return jsonError("Site not found", 404);
    return NextResponse.json({ site });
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
  if (!id) return jsonError("Invalid site id", 400);

  try {
    await db.delete(sites).where(eq(sites.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
