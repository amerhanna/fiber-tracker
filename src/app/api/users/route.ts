import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPassword } from "@/lib/auth";
import {
  handleRouteError,
  requireApiSession,
} from "@/lib/api-helpers";

const createUserSchema = z.object({
  username: z.string().trim().min(2).max(64),
  password: z.string().min(4).max(128),
  displayName: z.string().trim().max(128).optional().nullable(),
});

export async function GET() {
  const auth = await requireApiSession();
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
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  try {
    const body = createUserSchema.parse(await req.json());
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
