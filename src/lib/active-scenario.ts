import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { scenarios } from "@/db/schema";

export const SCENARIO_COOKIE_NAME = "ft_scenario";

export async function getActiveScenarioId(
  reqOrOverride?: NextRequest | string | null
): Promise<number | null> {
  let raw: string | null = null;

  if (typeof reqOrOverride === "string") {
    raw = reqOrOverride;
  } else if (reqOrOverride && "nextUrl" in reqOrOverride) {
    raw =
      reqOrOverride.nextUrl.searchParams.get("scenario") ??
      reqOrOverride.headers.get("x-ft-scenario") ??
      null;
  }

  if (raw === null) {
    const cookieStore = await cookies();
    raw = cookieStore.get(SCENARIO_COOKIE_NAME)?.value ?? null;
  }

  if (!raw || raw === "live" || raw === "0") {
    return null;
  }

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return null;
  }

  const [existing] = await db
    .select({ id: scenarios.id })
    .from(scenarios)
    .where(eq(scenarios.id, parsed))
    .limit(1);

  return existing ? existing.id : null;
}

export function attachScenarioCookie(
  res: NextResponse,
  req: NextRequest,
  scenarioId: number | null
): void {
  const isHttps =
    req.nextUrl.protocol === "https:" ||
    req.headers.get("x-forwarded-proto") === "https";

  if (scenarioId === null) {
    res.cookies.set(SCENARIO_COOKIE_NAME, "", {
      httpOnly: false,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 0,
    });
    return;
  }

  res.cookies.set(SCENARIO_COOKIE_NAME, String(scenarioId), {
    httpOnly: false,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}
