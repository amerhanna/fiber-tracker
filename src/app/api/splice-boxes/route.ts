import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { sites, spliceBoxes } from "@/db/schema";
import { getActiveClusterId } from "@/lib/active-cluster";
import { getActiveScenarioId } from "@/lib/active-scenario";
import {
  handleRouteError,
  jsonError,
  requireApiSession,
  requireCurrentUser,
} from "@/lib/api-helpers";
import { insertScenarioChange, loadProjectedContext } from "@/lib/scenario-db";
import { loadSpliceBoxesList } from "@/lib/topology-db";

const createBoxSchema = z.object({
  siteId: z.number().int().refine((n) => n !== 0),
  name: z.string().trim().min(1).max(128),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export async function GET(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const [scenarioId, clusterId] = await Promise.all([
    getActiveScenarioId(req),
    getActiveClusterId(req),
  ]);
  const siteIdParam = req.nextUrl.searchParams.get("siteId");
  const filterSiteId =
    siteIdParam && Number.isInteger(Number(siteIdParam)) && Number(siteIdParam) !== 0
      ? Number(siteIdParam)
      : undefined;

  const data = await loadSpliceBoxesList(filterSiteId, scenarioId, clusterId);
  return NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  try {
    const scenarioId = await getActiveScenarioId(req);
    const body = createBoxSchema.parse(await req.json());

    if (scenarioId !== null) {
      const { projected } = await loadProjectedContext(scenarioId);
      const site = projected.sites.find((s) => s.id === body.siteId);
      if (!site) return jsonError("Site not found", 404);

      if (
        projected.spliceBoxes.some(
          (b) =>
            b.siteId === body.siteId &&
            b.name.toLowerCase() === body.name.toLowerCase()
        )
      ) {
        return jsonError("A splice box with that name already exists at this site.", 409);
      }

      const { virtualId } = await insertScenarioChange({
        scenarioId,
        opType: "add_splice_box",
        payload: {
          siteId: body.siteId,
          name: body.name,
          notes: body.notes || null,
        },
        userId: current.user.id,
      });

      return NextResponse.json(
        {
          spliceBox: {
            id: virtualId,
            siteId: body.siteId,
            name: body.name,
            notes: body.notes || null,
            changeStatus: "added",
          },
        },
        { status: 201 }
      );
    }

    if (body.siteId < 0) return jsonError("Invalid site id", 400);

    const [site] = await db
      .select()
      .from(sites)
      .where(eq(sites.id, body.siteId))
      .limit(1);
    if (!site) return jsonError("Site not found", 404);

    const [res] = await db.insert(spliceBoxes).values({
      siteId: body.siteId,
      name: body.name,
      notes: body.notes || null,
    });
    const [box] = await db
      .select()
      .from(spliceBoxes)
      .where(eq(spliceBoxes.id, res.insertId));

    return NextResponse.json({ spliceBox: box }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
