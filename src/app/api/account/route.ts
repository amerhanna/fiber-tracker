import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPassword, verifyPassword } from "@/lib/auth";
import {
  attachSessionCookie,
  handleRouteError,
  jsonError,
  requireCurrentUser,
} from "@/lib/api-helpers";
import {
  isAdminUsername,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
} from "@/lib/user-rules";

const updateAccountSchema = z
  .object({
    displayName: z.string().trim().max(128).nullable().optional(),
    currentPassword: z.string().min(1, "Current password is required.").optional(),
    newPassword: z
      .string()
      .min(
        MIN_PASSWORD_LENGTH,
        `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`
      )
      .max(MAX_PASSWORD_LENGTH)
      .optional(),
  })
  .refine(
    (data) =>
      (data.currentPassword === undefined && data.newPassword === undefined) ||
      (data.currentPassword !== undefined && data.newPassword !== undefined),
    {
      message:
        "Both current password and new password are required to change your password.",
    }
  );

export async function GET() {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  const { user } = current;
  return NextResponse.json({
    user: {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      isAdmin: isAdminUsername(user.username),
    },
  });
}

export async function PATCH(req: NextRequest) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  try {
    const body = updateAccountSchema.parse(await req.json());
    const updates: Partial<typeof users.$inferInsert> = {};

    if (body.displayName !== undefined) {
      updates.displayName = body.displayName || null;
    }

    if (body.currentPassword !== undefined && body.newPassword !== undefined) {
      if (!verifyPassword(body.currentPassword, current.user.passwordHash)) {
        return jsonError("Current password is incorrect.", 400);
      }
      updates.passwordHash = hashPassword(body.newPassword);
    }

    if (Object.keys(updates).length === 0) {
      return jsonError("No changes provided.", 400);
    }

    await db.update(users).set(updates).where(eq(users.id, current.user.id));

    const [updated] = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
      })
      .from(users)
      .where(eq(users.id, current.user.id))
      .limit(1);

    if (!updated) return jsonError("User not found.", 404);

    const res = NextResponse.json({
      user: {
        id: updated.id,
        username: updated.username,
        displayName: updated.displayName,
        isAdmin: isAdminUsername(updated.username),
      },
    });

    await attachSessionCookie(res, req, {
      userId: updated.id,
      username: updated.username,
      displayName: updated.displayName,
    });

    return res;
  } catch (err) {
    return handleRouteError(err);
  }
}
