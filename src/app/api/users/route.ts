import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPassword } from "@/lib/auth";
import {
  handleRouteError,
  jsonError,
  requireAdminSession,
  requireCurrentUser,
} from "@/lib/api-helpers";
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  validateUserCreation,
} from "@/lib/user-rules";

const createUserSchema = z.object({
  username: z.string().trim().min(2).max(64),
  password: z.string().min(MIN_PASSWORD_LENGTH).max(MAX_PASSWORD_LENGTH),
  displayName: z.string().trim().max(128).optional().nullable(),
});

export async function GET() {
  const auth = await requireCurrentUser();
  if ("error" in auth) return auth.error;

  const list = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
    })
    .from(users)
    .orderBy(asc(users.username));

  return NextResponse.json({ users: list });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminSession();
  if ("error" in auth) return auth.error;

  try {
    const body = createUserSchema.parse(await req.json());
    const creationError = validateUserCreation({
      actorUsername: auth.user.username,
      targetUsername: body.username,
    });
    if (creationError) {
      return jsonError(creationError, 409);
    }

    const [res] = await db.insert(users).values({
      username: body.username,
      passwordHash: hashPassword(body.password),
      displayName: body.displayName || null,
    });
    const [created] = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, res.insertId));

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
