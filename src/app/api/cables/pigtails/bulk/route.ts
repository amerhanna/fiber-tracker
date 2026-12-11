import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cables, cableStrands, sites } from "@/db/schema";
import { getActiveScenarioId } from "@/lib/active-scenario";
import {
  handleRouteError,
  jsonError,
  requireCurrentUser,
} from "@/lib/api-helpers";
import { insertScenarioChange, loadProjectedContext } from "@/lib/scenario-db";
import { validateBulkPigtailNames } from "@/lib/topology-rules";

const bulkPigtailsSchema = z.object({
  siteId: z.number().int().refine((n) => n !== 0),
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(128),
        notes: z.string().trim().max(2000).optional().nullable(),
      })
    )
    .min(1)
    .max(64),
});

export async function POST(req: NextRequest) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  try {
    const scenarioId = await getActiveScenarioId(req);
    const body = bulkPigtailsSchema.parse(await req.json());

    if (scenarioId !== null) {
      const { projected } = await loadProjectedContext(scenarioId);
      const site = projected.sites.find((s) => s.id === body.siteId);
      if (!site) return jsonError("Site not found", 404);

      const existingAtSite = projected.cables.filter(
        (c) => c.siteAId === body.siteId
      );
      const dupErr = validateBulkPigtailNames(
        body.items,
        existingAtSite.map((c) => c.name)
      );
      if (dupErr) return jsonError(dupErr, 409);

      const created = await db.transaction(async (tx) => {
        const results = [];
        for (const item of body.items) {
          const { virtualId: cableId } = await insertScenarioChange(
            {
              scenarioId,
              opType: "add_cable",
              payload: {
                name: item.name,
                category: "pigtail",
                siteAId: body.siteId,
                siteBId: body.siteId,
                notes: item.notes || null,
              },
              userId: current.user.id,
            },
            tx
          );
          await insertScenarioChange(
            {
              scenarioId,
              opType: "add_strand",
              payload: {
                cableId,
                label: item.name,
                colorHex: "#e2e8f0",
                sortOrder: 1,
                notes: null,
              },
              userId: current.user.id,
            },
            tx
          );
          results.push({ id: cableId, name: item.name, notes: item.notes || null });
        }
        return results;
      });

      return NextResponse.json({ pigtails: created }, { status: 201 });
    }

    if (body.siteId < 0) return jsonError("Invalid site id", 400);

    const [site] = await db
      .select({ id: sites.id })
      .from(sites)
      .where(eq(sites.id, body.siteId))
      .limit(1);
    if (!site) return jsonError("Site not found", 404);

    const existingAtSite = await db
      .select({ name: cables.name })
      .from(cables)
      .where(eq(cables.siteAId, body.siteId));

    const dupErr = validateBulkPigtailNames(
      body.items,
      existingAtSite.map((c) => c.name)
    );
    if (dupErr) return jsonError(dupErr, 409);

    const created = await db.transaction(async (tx) => {
      const results = [];
      for (const item of body.items) {
        const [ins] = await tx.insert(cables).values({
          name: item.name,
          category: "pigtail",
          siteAId: body.siteId,
          siteBId: body.siteId,
          notes: item.notes || null,
        });
        const cableId = ins.insertId;
        await tx.insert(cableStrands).values({
          cableId,
          label: item.name,
          colorHex: "#e2e8f0",
          sortOrder: 1,
        });
        results.push({ id: cableId, name: item.name, notes: item.notes || null });
      }
      return results;
    });

    return NextResponse.json({ pigtails: created }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
