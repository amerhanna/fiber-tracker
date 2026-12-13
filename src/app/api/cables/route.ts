import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cableCategories, cables, cableStrands, sites } from "@/db/schema";
import { getActiveClusterId } from "@/lib/active-cluster";
import { getActiveScenarioId } from "@/lib/active-scenario";
import { guessFiberColorHex, TIA_598_COLORS } from "@/lib/colors";
import {
  handleRouteError,
  jsonError,
  requireApiSession,
  requireCurrentUser,
} from "@/lib/api-helpers";
import { insertScenarioChange, loadProjectedContext } from "@/lib/scenario-db";
import { loadCablesList } from "@/lib/topology-db";
import { validateCableSameCluster, isIntraSiteCable } from "@/lib/topology-rules";

const nonZeroInt = z.number().int().refine((n) => n !== 0);

const createCableSchema = z.object({
  name: z.string().trim().min(1).max(128),
  category: z.enum(cableCategories).default("fiber"),
  siteAId: nonZeroInt,
  siteBId: nonZeroInt.nullable().optional(),
  notes: z.string().trim().max(2000).optional().nullable(),
  preset: z
    .enum(["pigtail", "4-fiber", "6-fiber", "12-fiber", "custom"])
    .optional(),
  strands: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(64),
        colorHex: z.string().trim().max(16).optional(),
      })
    )
    .optional(),
});

function resolveCableStrandDefs(body: z.infer<typeof createCableSchema>) {
  let strandDefs: Array<{ label: string; colorHex: string }> = [];
  if (body.category === "pigtail") {
    strandDefs = [{ label: body.name, colorHex: "#e2e8f0" }];
  } else if (body.category === "fiber") {
    if (body.strands && body.strands.length > 0) {
      strandDefs = body.strands.map((s) => ({
        label: s.label,
        colorHex: s.colorHex || guessFiberColorHex(s.label),
      }));
    } else if (body.preset === "4-fiber") {
      strandDefs = TIA_598_COLORS.slice(0, 4);
    } else if (body.preset === "6-fiber") {
      strandDefs = TIA_598_COLORS.slice(0, 6);
    } else if (body.preset === "12-fiber") {
      strandDefs = TIA_598_COLORS.slice(0, 12);
    }
  }
  return strandDefs;
}

export async function GET(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const [scenarioId, clusterId] = await Promise.all([
    getActiveScenarioId(req),
    getActiveClusterId(req),
  ]);
  const data = await loadCablesList(scenarioId, clusterId);
  return NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  try {
    const scenarioId = await getActiveScenarioId(req);
    const body = createCableSchema.parse(await req.json());
    const resolvedSiteBId =
      body.siteBId ??
      (body.category === "pigtail" || body.category === "fiber_patch"
        ? body.siteAId
        : null);
    const strandDefs = resolveCableStrandDefs(body);

    if (scenarioId !== null) {
      const { projected } = await loadProjectedContext(scenarioId);
      const siteA = projected.sites.find((s) => s.id === body.siteAId);
      if (!siteA) return jsonError("Site A not found", 404);

      if (resolvedSiteBId) {
        const siteB = projected.sites.find((s) => s.id === resolvedSiteBId);
        if (!siteB) return jsonError("Site B not found", 404);
        const clusterErr = validateCableSameCluster(siteA, siteB);
        if (clusterErr) return jsonError(clusterErr, 409);
      }

      if (
        projected.cables.some(
          (c) =>
            c.siteAId === body.siteAId &&
            c.name.toLowerCase() === body.name.toLowerCase()
        )
      ) {
        return jsonError(
          `A pigtail or cable named "${body.name}" already exists at this site.`,
          409
        );
      }

      if (
        !isIntraSiteCable({
          category: body.category,
          siteAId: body.siteAId,
          siteBId: resolvedSiteBId,
        })
      ) {
        const siteClusterById = new Map(
          projected.sites.map((s) => [s.id, s.clusterId])
        );
        if (
          projected.cables.some(
            (c) =>
              !isIntraSiteCable(c) &&
              siteClusterById.get(c.siteAId) === siteA.clusterId &&
              c.name.toLowerCase() === body.name.toLowerCase()
          )
        ) {
          return jsonError(
            `An inter-site cable named "${body.name}" already exists in this cluster.`,
            409
          );
        }
      }

      const result = await db.transaction(async (tx) => {
        const { virtualId: cableId } = await insertScenarioChange(
          {
            scenarioId,
            opType: "add_cable",
            payload: {
              name: body.name,
              category: body.category,
              siteAId: body.siteAId,
              siteBId: resolvedSiteBId,
              notes: body.notes || null,
            },
            userId: current.user.id,
          },
          tx
        );

        const strands = [];
        for (let idx = 0; idx < strandDefs.length; idx++) {
          const s = strandDefs[idx];
          const { virtualId: strandId } = await insertScenarioChange(
            {
              scenarioId,
              opType: "add_strand",
              payload: {
                cableId,
                label: s.label,
                colorHex: s.colorHex,
                sortOrder: idx + 1,
                notes: null,
              },
              userId: current.user.id,
            },
            tx
          );
          strands.push({
            id: strandId,
            cableId,
            label: s.label,
            colorHex: s.colorHex,
            sortOrder: idx + 1,
            notes: null,
          });
        }

        return {
          id: cableId,
          name: body.name,
          category: body.category,
          siteAId: body.siteAId,
          siteBId: resolvedSiteBId,
          notes: body.notes || null,
          changeStatus: "added" as const,
          strands,
        };
      });

      return NextResponse.json({ cable: result }, { status: 201 });
    }

    if (body.siteAId < 0 || (body.siteBId && body.siteBId < 0)) {
      return jsonError("Invalid site id", 400);
    }

    const [siteA] = await db
      .select()
      .from(sites)
      .where(eq(sites.id, body.siteAId))
      .limit(1);
    if (!siteA) return jsonError("Site A not found", 404);

    if (body.siteBId) {
      const [siteB] = await db
        .select()
        .from(sites)
        .where(eq(sites.id, body.siteBId))
        .limit(1);
      if (!siteB) return jsonError("Site B not found", 404);

      const clusterErr = validateCableSameCluster(siteA, siteB);
      if (clusterErr) return jsonError(clusterErr, 409);
    }

    const existingAtSite = await db
      .select({ id: cables.id, name: cables.name })
      .from(cables)
      .where(eq(cables.siteAId, body.siteAId));
    if (
      existingAtSite.some(
        (c) => c.name.toLowerCase() === body.name.toLowerCase()
      )
    ) {
      return jsonError(
        `A pigtail or cable named "${body.name}" already exists at this site.`,
        409
      );
    }

    if (
      !isIntraSiteCable({
        category: body.category,
        siteAId: body.siteAId,
        siteBId: resolvedSiteBId,
      })
    ) {
      const clusterCables = await db
        .select({
          id: cables.id,
          name: cables.name,
          category: cables.category,
          siteAId: cables.siteAId,
          siteBId: cables.siteBId,
        })
        .from(cables)
        .innerJoin(sites, eq(cables.siteAId, sites.id))
        .where(eq(sites.clusterId, siteA.clusterId));
      if (
        clusterCables.some(
          (c) =>
            !isIntraSiteCable(c) &&
            c.name.toLowerCase() === body.name.toLowerCase()
        )
      ) {
        return jsonError(
          `An inter-site cable named "${body.name}" already exists in this cluster.`,
          409
        );
      }
    }

    const [res] = await db.insert(cables).values({
      name: body.name,
      category: body.category,
      siteAId: body.siteAId,
      siteBId: resolvedSiteBId,
      notes: body.notes || null,
    });
    const cableId = res.insertId;

    if (strandDefs.length > 0) {
      await db.insert(cableStrands).values(
        strandDefs.map((s, idx) => ({
          cableId,
          label: s.label,
          colorHex: s.colorHex,
          sortOrder: idx + 1,
        }))
      );
    }

    const [cable] = await db
      .select()
      .from(cables)
      .where(eq(cables.id, cableId));
    const strands = await db
      .select()
      .from(cableStrands)
      .where(eq(cableStrands.cableId, cableId))
      .orderBy(asc(cableStrands.sortOrder));

    return NextResponse.json({ cable: { ...cable, strands } }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
