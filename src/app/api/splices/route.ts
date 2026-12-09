import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cables, cableStrands, spliceBoxes, splices } from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  requireApiSession,
} from "@/lib/api-helpers";
import { loadValidationContext } from "@/lib/topology-db";
import { validateSplicePlacement } from "@/lib/topology-rules";

const createSpliceSchema = z.object({
  spliceBoxId: z.number().int().positive(),
  strandAId: z.number().int().positive(),
  strandBId: z.number().int().positive(),
  tray: z.string().trim().max(32).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export async function POST(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  try {
    const body = createSpliceSchema.parse(await req.json());
    const [box] = await db
      .select()
      .from(spliceBoxes)
      .where(eq(spliceBoxes.id, body.spliceBoxId))
      .limit(1);
    if (!box) return jsonError("Splice box not found", 404);

    const ctx = await loadValidationContext();
    const strandA = ctx.strandsById.get(body.strandAId);
    const strandB = ctx.strandsById.get(body.strandBId);
    if (!strandA || !strandB) {
      return jsonError("One or both fiber strands were not found.", 404);
    }

    const validationError = validateSplicePlacement({
      siteId: box.siteId,
      strandA,
      strandB,
      splices: ctx.splices,
      connections: ctx.connections,
    });
    if (validationError) {
      return jsonError(validationError, 409);
    }

    const [res] = await db.insert(splices).values({
      spliceBoxId: body.spliceBoxId,
      strandAId: body.strandAId,
      strandBId: body.strandBId,
      tray: body.tray || null,
      notes: body.notes || null,
    });

    const [created] = await db
      .select()
      .from(splices)
      .where(eq(splices.id, res.insertId));

    // Sync spliced pigtail strand label & color to match the spliced fiber
    const [cableA] = await db
      .select()
      .from(cables)
      .where(eq(cables.id, strandA.cableId))
      .limit(1);
    const [cableB] = await db
      .select()
      .from(cables)
      .where(eq(cables.id, strandB.cableId))
      .limit(1);

    if (cableA?.category === "pigtail" && cableB && cableB.category !== "pigtail") {
      await db
        .update(cableStrands)
        .set({
          label: `${strandB.cableName}-${strandB.label}`,
          colorHex: strandB.colorHex,
        })
        .where(eq(cableStrands.id, strandA.id));
    } else if (
      cableB?.category === "pigtail" &&
      cableA &&
      cableA.category !== "pigtail"
    ) {
      await db
        .update(cableStrands)
        .set({
          label: `${strandA.cableName}-${strandA.label}`,
          colorHex: strandA.colorHex,
        })
        .where(eq(cableStrands.id, strandB.id));
    }

    return NextResponse.json({ splice: created }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
