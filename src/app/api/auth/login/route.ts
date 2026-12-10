import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  verifyPassword,
} from "@/lib/auth";
import {
  attachSessionCookie,
  handleRouteError,
  jsonError,
} from "@/lib/api-helpers";

const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

export async function POST(req: NextRequest) {
  try {
    const body = loginSchema.parse(await req.json());
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.username, body.username))
      .limit(1);

    if (!user || !verifyPassword(body.password, user.passwordHash)) {
      return jsonError("Invalid username or password.", 401);
    }

    const res = NextResponse.json({
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
      },
    });

    await attachSessionCookie(res, req, {
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
    });
    return res;
  } catch (err) {
    return handleRouteError(err);
  }
}
