import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { spliceBoxes, splices } from "@/db/schema";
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
    return NextResponse.json({ splice: created }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
