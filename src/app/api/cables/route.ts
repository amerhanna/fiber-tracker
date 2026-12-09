import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cableCategories, cables, cableStrands, sites, splices } from "@/db/schema";
import { guessFiberColorHex, TIA_598_COLORS } from "@/lib/colors";
import { buildPigtailPeerMap, validateCableSameCluster } from "@/lib/topology-rules";
import {
  handleRouteError,
  jsonError,
  requireApiSession,
} from "@/lib/api-helpers";

const createCableSchema = z.object({
  name: z.string().trim().min(1).max(128),
  category: z.enum(cableCategories).default("fiber"),
  siteAId: z.number().int().positive(),
  siteBId: z.number().int().positive().nullable().optional(),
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

export async function GET() {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const [allSites, allCables, allStrands, allSplices] = await Promise.all([
    db.select().from(sites),
    db.select().from(cables).orderBy(asc(cables.name)),
    db
      .select()
      .from(cableStrands)
      .orderBy(asc(cableStrands.sortOrder), asc(cableStrands.id)),
    db.select().from(splices),
  ]);

  const siteMap = new Map(allSites.map((s) => [s.id, s.name]));
  const cableMap = new Map(allCables.map((c) => [c.id, c]));
  const strandMap = new Map(allStrands.map((s) => [s.id, s]));
  const pigtailPeerMap = buildPigtailPeerMap(allSplices, strandMap, cableMap);

  return NextResponse.json({
    cables: allCables.map((c) => ({
      ...c,
      siteAName: siteMap.get(c.siteAId) ?? "?",
      siteBName: c.siteBId ? siteMap.get(c.siteBId) ?? "?" : null,
      strands:
        c.category === "fiber" || c.category === "pigtail"
          ? allStrands
              .filter((s) => s.cableId === c.id)
              .map((s) => {
                const peer =
                  c.category === "pigtail" ? pigtailPeerMap.get(s.id) : undefined;
                return {
                  ...s,
                  splicedToLabel: peer?.label ?? null,
                  splicedToColorHex: peer?.colorHex ?? null,
                };
              })
          : [],
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  try {
    const body = createCableSchema.parse(await req.json());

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

    if (body.category !== "pigtail") {
      const allCables = await db
        .select({ id: cables.id, name: cables.name, category: cables.category })
        .from(cables);
      if (
        allCables.some(
          (c) =>
            c.category !== "pigtail" &&
            c.name.toLowerCase() === body.name.toLowerCase()
        )
      ) {
        return jsonError(
          `A cable named "${body.name}" already exists.`,
          409
        );
      }
    }

    const [res] = await db.insert(cables).values({
      name: body.name,
      category: body.category,
      siteAId: body.siteAId,
      siteBId:
        body.siteBId ??
        (body.category === "pigtail" || body.category === "fiber_patch"
          ? body.siteAId
          : null),
      notes: body.notes || null,
    });
    const cableId = res.insertId;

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
