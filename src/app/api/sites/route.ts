import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { clusters, sites } from "@/db/schema";
import { getActiveScenarioId } from "@/lib/active-scenario";
import {
  handleRouteError,
  jsonError,
  requireApiSession,
  requireCurrentUser,
} from "@/lib/api-helpers";
import { insertScenarioChange, loadProjectedContext } from "@/lib/scenario-db";
import { loadNetworkOverview } from "@/lib/topology-db";

const createSiteSchema = z.object({
  clusterId: z.number().int().positive().optional(),
  name: z.string().trim().min(1).max(128),
  address: z.string().trim().max(255).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export async function GET(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const scenarioId = await getActiveScenarioId(req);
  const overview = await loadNetworkOverview(scenarioId);
  return NextResponse.json(overview);
}

export async function POST(req: NextRequest) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  try {
    const scenarioId = await getActiveScenarioId(req);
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

    if (scenarioId !== null) {
      const { projected } = await loadProjectedContext(scenarioId);
      if (
        projected.sites.some(
          (s) =>
            s.clusterId === targetClusterId &&
            s.name.toLowerCase() === body.name.toLowerCase()
        )
      ) {
        return jsonError(
          "A site with that name already exists in this cluster.",
          409
        );
      }

      const { virtualId } = await insertScenarioChange({
        scenarioId,
        opType: "add_site",
        payload: {
          clusterId: targetClusterId,
          name: body.name,
          address: body.address || null,
          notes: body.notes || null,
          mapX: null,
          mapY: null,
        },
        userId: current.user.id,
      });

      return NextResponse.json(
        {
          site: {
            id: virtualId,
            clusterId: targetClusterId,
            name: body.name,
            address: body.address || null,
            notes: body.notes || null,
            mapX: null,
            mapY: null,
            changeStatus: "added",
          },
        },
        { status: 201 }
      );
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
