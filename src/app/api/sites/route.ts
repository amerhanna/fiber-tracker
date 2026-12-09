import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { clusters, sites } from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  requireApiSession,
} from "@/lib/api-helpers";
import { loadNetworkOverview } from "@/lib/topology-db";

const createSiteSchema = z.object({
  clusterId: z.number().int().positive().optional(),
  name: z.string().trim().min(1).max(128),
  address: z.string().trim().max(255).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export async function GET() {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const overview = await loadNetworkOverview();
  return NextResponse.json(overview);
}

export async function POST(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  try {
    const body = createSiteSchema.parse(await req.json());
    let targetClusterId = body.clusterId;
    if (targetClusterId !== undefined) {
      const [cluster] = await db
        .select({ id: clusters.id })
        .from(clusters)
        .where(eq(clusters.id, targetClusterId))
        .limit(1);
      if (!cluster) return jsonError("Cluster not found", 404);
    } else {
      const [firstCluster] = await db
        .select({ id: clusters.id })
        .from(clusters)
        .orderBy(asc(clusters.id))
        .limit(1);
      if (firstCluster) {
        targetClusterId = firstCluster.id;
      } else {
        const [ins] = await db.insert(clusters).values({
          name: "Default Cluster",
          notes: "Initial network cluster",
        });
        targetClusterId = ins.insertId;
      }
    }

    const [res] = await db.insert(sites).values({
      clusterId: targetClusterId,
      name: body.name,
      address: body.address || null,
      notes: body.notes || null,
    });
    const [site] = await db
      .select()
      .from(sites)
      .where(eq(sites.id, res.insertId));
    return NextResponse.json({ site }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
