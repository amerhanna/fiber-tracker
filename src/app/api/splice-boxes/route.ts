import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  cables,
  cableStrands,
  sites,
  spliceBoxes,
  splices,
} from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  requireApiSession,
} from "@/lib/api-helpers";
import { buildPigtailPeerMap } from "@/lib/topology-rules";

const createBoxSchema = z.object({
  siteId: z.number().int().positive(),
  name: z.string().trim().min(1).max(128),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export async function GET(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const siteIdParam = req.nextUrl.searchParams.get("siteId");
  const [allSites, allBoxes, allSplices, allStrands, allCables] =
    await Promise.all([
      db.select().from(sites),
      siteIdParam
        ? db
            .select()
            .from(spliceBoxes)
            .where(eq(spliceBoxes.siteId, Number(siteIdParam)))
            .orderBy(asc(spliceBoxes.name))
        : db.select().from(spliceBoxes).orderBy(asc(spliceBoxes.name)),
      db.select().from(splices).orderBy(asc(splices.id)),
      db.select().from(cableStrands),
      db.select().from(cables),
    ]);

  const siteMap = new Map(allSites.map((s) => [s.id, s.name]));
  const strandMap = new Map(allStrands.map((s) => [s.id, s]));
  const cableMap = new Map(allCables.map((c) => [c.id, c]));
  const pigtailPeerMap = buildPigtailPeerMap(allSplices, strandMap, cableMap);

  return NextResponse.json({
    spliceBoxes: allBoxes.map((b) => ({
      ...b,
      siteName: siteMap.get(b.siteId) ?? "?",
      splices: allSplices
        .filter((sp) => sp.spliceBoxId === b.id)
        .map((sp) => {
          const sA = strandMap.get(sp.strandAId);
          const sB = strandMap.get(sp.strandBId);
          const cA = sA ? cableMap.get(sA.cableId) : null;
          const cB = sB ? cableMap.get(sB.cableId) : null;
          return {
            ...sp,
            strandA: sA
              ? {
                  ...sA,
                  cableName: cA?.name ?? "?",
                  splicedToLabel:
                    cA?.category === "pigtail"
                      ? pigtailPeerMap.get(sA.id)?.label ?? null
                      : null,
                  splicedToColorHex:
                    cA?.category === "pigtail"
                      ? pigtailPeerMap.get(sA.id)?.colorHex ?? null
                      : null,
                }
              : null,
            strandB: sB
              ? {
                  ...sB,
                  cableName: cB?.name ?? "?",
                  splicedToLabel:
                    cB?.category === "pigtail"
                      ? pigtailPeerMap.get(sB.id)?.label ?? null
                      : null,
                  splicedToColorHex:
                    cB?.category === "pigtail"
                      ? pigtailPeerMap.get(sB.id)?.colorHex ?? null
                      : null,
                }
              : null,
          };
        }),
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  try {
    const body = createBoxSchema.parse(await req.json());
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
