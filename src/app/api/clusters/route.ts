import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { clusters, sites } from "@/db/schema";
import { handleRouteError, requireApiSession } from "@/lib/api-helpers";

const createClusterSchema = z.object({
  name: z.string().trim().min(1).max(128),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export async function GET() {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const [allClusters, allSites] = await Promise.all([
    db.select().from(clusters).orderBy(asc(clusters.name)),
    db.select({ id: sites.id, clusterId: sites.clusterId }).from(sites),
  ]);

  const counts = new Map<number, number>();
  for (const s of allSites) {
    counts.set(s.clusterId, (counts.get(s.clusterId) ?? 0) + 1);
  }

  return NextResponse.json({
    clusters: allClusters.map((c) => ({
      ...c,
      siteCount: counts.get(c.id) ?? 0,
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  try {
    const body = createClusterSchema.parse(await req.json());
    const [res] = await db.insert(clusters).values({
      name: body.name,
      notes: body.notes || null,
    });
    const [cluster] = await db
      .select()
      .from(clusters)
      .where(eq(clusters.id, res.insertId));
    return NextResponse.json({ cluster }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
