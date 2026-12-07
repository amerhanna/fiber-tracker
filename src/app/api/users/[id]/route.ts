import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPassword } from "@/lib/auth";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";

const updateUserSchema = z.object({
  username: z.string().trim().min(2).max(64).optional(),
  displayName: z.string().trim().max(128).optional().nullable(),
  password: z.string().min(4).max(128).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid user id", 400);

  try {
    const body = updateUserSchema.parse(await req.json());
    const updates: Partial<typeof users.$inferInsert> = {};
    if (body.username !== undefined) updates.username = body.username;
    if (body.displayName !== undefined) updates.displayName = body.displayName || null;
    if (body.password !== undefined) {
      updates.passwordHash = hashPassword(body.password);
    }

    if (Object.keys(updates).length === 0) {
      return jsonError("No fields to update", 400);
    }

    await db.update(users).set(updates).where(eq(users.id, id));
    const [updated] = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, id));

    if (!updated) return jsonError("User not found", 404);
    return NextResponse.json({ user: updated });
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
  if (!id) return jsonError("Invalid user id", 400);

  if (auth.session.userId === id) {
    return jsonError("You cannot delete your own active account.", 400);
  }

  const [{ total }] = await db
    .select({ total: sql<number>`count(*)` })
    .from(users);
  if (Number(total) <= 1) {
    return jsonError("Cannot delete the last remaining user.", 400);
  }

  try {
    await db.delete(users).where(eq(users.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
