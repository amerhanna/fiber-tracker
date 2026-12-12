import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clusters } from "@/db/schema";

export const CLUSTER_COOKIE_NAME = "ft_cluster";

export async function getActiveClusterId(
  reqOrOverride?: NextRequest | string | null
): Promise<number | null> {
  let raw: string | null = null;

  if (typeof reqOrOverride === "string") {
    raw = reqOrOverride;
  } else if (reqOrOverride && "nextUrl" in reqOrOverride) {
    raw =
      reqOrOverride.nextUrl.searchParams.get("cluster") ??
      reqOrOverride.headers.get("x-ft-cluster") ??
      null;
  }

  if (raw === null) {
    const cookieStore = await cookies();
    raw = cookieStore.get(CLUSTER_COOKIE_NAME)?.value ?? null;
  }

  if (!raw || raw === "all" || raw === "0") {
    return null;
  }

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return null;
  }

  const [existing] = await db
    .select({ id: clusters.id })
    .from(clusters)
    .where(eq(clusters.id, parsed))
    .limit(1);

  return existing ? existing.id : null;
}

export function attachClusterCookie(
  res: NextResponse,
  req: NextRequest,
  clusterId: number | null
): void {
  const isHttps =
    req.nextUrl.protocol === "https:" ||
    req.headers.get("x-forwarded-proto") === "https";

  if (clusterId === null) {
    res.cookies.set(CLUSTER_COOKIE_NAME, "", {
      httpOnly: false,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 0,
    });
    return;
  }

  res.cookies.set(CLUSTER_COOKIE_NAME, String(clusterId), {
    httpOnly: false,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}
