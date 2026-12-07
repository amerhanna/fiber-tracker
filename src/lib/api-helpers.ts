import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getSession, SessionPayload } from "./auth";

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
