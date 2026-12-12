import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { clusters } from "@/db/schema";
import { attachClusterCookie } from "@/lib/active-cluster";
import { handleRouteError, jsonError, requireApiSession } from "@/lib/api-helpers";

const setActiveClusterSchema = z.object({
  clusterId: z.number().int().positive().nullable(),
});

export async function POST(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  try {
    const body = setActiveClusterSchema.parse(await req.json());
    if (body.clusterId !== null) {
      const [found] = await db
        .select({ id: clusters.id })
        .from(clusters)
        .where(eq(clusters.id, body.clusterId))
        .limit(1);
      if (!found) {
        return jsonError("Cluster not found", 404);
      }
    }

    const res = NextResponse.json({ activeClusterId: body.clusterId });
    attachClusterCookie(res, req, body.clusterId);
    return res;
  } catch (err) {
    return handleRouteError(err);
  }
}
