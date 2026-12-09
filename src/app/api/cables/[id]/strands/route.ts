import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cables, cableStrands } from "@/db/schema";
import { guessFiberColorHex } from "@/lib/colors";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";

const addStrandSchema = z.object({
  label: z.string().trim().min(1).max(64),
  colorHex: z.string().trim().max(16).optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const cableId = parseId((await context.params).id);
  if (!cableId) return jsonError("Invalid cable id", 400);

  try {
    const [cable] = await db
      .select()
      .from(cables)
      .where(eq(cables.id, cableId))
      .limit(1);
    if (!cable) return jsonError("Cable not found", 404);
    if (cable.category !== "fiber" && cable.category !== "pigtail") {
      return jsonError(
        `Cannot add fiber strands to a "${cable.category}" cable.`,
        400
      );
    }

    const existing = await db
      .select()
      .from(cableStrands)
      .where(eq(cableStrands.cableId, cableId));

    const body = addStrandSchema.parse(await req.json());
    await db.insert(cableStrands).values({
      cableId,
      label: body.label,
      colorHex: body.colorHex || guessFiberColorHex(body.label),
      sortOrder: existing.length + 1,
      notes: body.notes || null,
    });

    const strands = await db
      .select()
      .from(cableStrands)
      .where(eq(cableStrands.cableId, cableId))
      .orderBy(asc(cableStrands.sortOrder), asc(cableStrands.id));

    return NextResponse.json({ strands }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
