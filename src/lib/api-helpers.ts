import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ZodError } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  getSession,
  SESSION_COOKIE_NAME,
  SessionPayload,
  signSessionToken,
} from "./auth";
import { isAdminUsername } from "./user-rules";

export const SESSION_COOKIE_MAX_AGE = 60 * 60 * 24 * 7;

export interface AuthenticatedDbUser {
  id: number;
  username: string;
  displayName: string | null;
  passwordHash: string;
}

export async function requireApiSession(): Promise<
  { session: SessionPayload } | { error: NextResponse }
> {
  const session = await getSession();
  if (!session) {
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  return { session };
}

export async function requireCurrentUser(): Promise<
  { user: AuthenticatedDbUser } | { error: NextResponse }
> {
  const auth = await requireApiSession();
  if ("error" in auth) return auth;

  const [user] = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(eq(users.id, auth.session.userId))
    .limit(1);

  if (!user) {
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  return { user };
}

export async function requireAdminSession(): Promise<
  { user: AuthenticatedDbUser } | { error: NextResponse }
> {
  const current = await requireCurrentUser();
  if ("error" in current) return current;

  if (!isAdminUsername(current.user.username)) {
    return {
      error: jsonError("Only the admin user can perform this action.", 403),
    };
  }
  return current;
}

export async function attachSessionCookie(
  res: NextResponse,
  req: NextRequest,
  payload: SessionPayload
): Promise<void> {
  const token = await signSessionToken(payload);
  const isHttps =
    req.nextUrl.protocol === "https:" ||
    req.headers.get("x-forwarded-proto") === "https";

  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: SESSION_COOKIE_MAX_AGE,
  });
}

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export function handleRouteError(err: unknown) {
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return jsonError(
      first ? `${first.path.join(".") || "input"}: ${first.message}` : "Invalid input",
      400
    );
  }

  const mysqlErr = err as { code?: string; errno?: number; message?: string };
  if (mysqlErr?.code === "ER_DUP_ENTRY" || mysqlErr?.errno === 1062) {
    return jsonError("A record with that name already exists.", 409);
  }
  if (
    mysqlErr?.code === "ER_ROW_IS_REFERENCED_2" ||
    mysqlErr?.errno === 1451
  ) {
    return jsonError(
      "Cannot delete this item because other records reference it.",
      409
    );
  }

  console.error("API error:", err);
  return jsonError("Internal server error", 500);
}

export function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function parseEntityId(raw: string, allowNegative = false): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n === 0) return null;
  if (!allowNegative && n < 0) return null;
  return n;
}
