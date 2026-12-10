import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPassword } from "@/lib/auth";
import {
  attachSessionCookie,
  handleRouteError,
  jsonError,
  parseId,
  requireAdminSession,
} from "@/lib/api-helpers";
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  validateAdminUserUpdate,
  validateUserDeletion,
} from "@/lib/user-rules";

const updateUserSchema = z.object({
  username: z.string().trim().min(2).max(64).optional(),
  displayName: z.string().trim().max(128).optional().nullable(),
  password: z.string().min(MIN_PASSWORD_LENGTH).max(MAX_PASSWORD_LENGTH).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid user id", 400);

  try {
    const [target] = await db
      .select({
        id: users.id,
        username: users.username,
      })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    if (!target) return jsonError("User not found", 404);

    const body = updateUserSchema.parse(await req.json());
    const updateError = validateAdminUserUpdate({
      actorUsername: auth.user.username,
      targetUsername: target.username,
      nextUsername: body.username,
    });
    if (updateError) {
      return jsonError(updateError, 400);
    }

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

    const res = NextResponse.json({ user: updated });
    if (auth.user.id === updated.id) {
      await attachSessionCookie(res, req, {
        userId: updated.id,
        username: updated.username,
        displayName: updated.displayName,
      });
    }
    return res;
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid user id", 400);

  const [target] = await db
    .select({
      id: users.id,
      username: users.username,
    })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);

  if (!target) return jsonError("User not found", 404);

  const [{ total }] = await db
    .select({ total: sql<number>`count(*)` })
    .from(users);

  const deleteError = validateUserDeletion({
    actorUserId: auth.user.id,
    actorUsername: auth.user.username,
    targetUserId: target.id,
    targetUsername: target.username,
    totalUsers: Number(total),
  });
  if (deleteError) {
    return jsonError(deleteError, 400);
  }

  try {
    await db.delete(users).where(eq(users.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
