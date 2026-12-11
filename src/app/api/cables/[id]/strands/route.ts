import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cables, cableStrands } from "@/db/schema";
import { getActiveScenarioId } from "@/lib/active-scenario";
import { guessFiberColorHex } from "@/lib/colors";
import {
  handleRouteError,
  jsonError,
  parseEntityId,
  requireCurrentUser,
} from "@/lib/api-helpers";
import { insertScenarioChange, loadProjectedContext } from "@/lib/scenario-db";

const addStrandSchema = z.object({
  label: z.string().trim().min(1).max(64),
  colorHex: z.string().trim().max(16).optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  const scenarioId = await getActiveScenarioId(req);
  const cableId = parseEntityId((await context.params).id, scenarioId !== null);
  if (!cableId) return jsonError("Invalid cable id", 400);

  try {
    const body = addStrandSchema.parse(await req.json());

    if (scenarioId !== null) {
      const { projected } = await loadProjectedContext(scenarioId);
      const cable = projected.cables.find((c) => c.id === cableId);
      if (!cable) return jsonError("Cable not found", 404);
      if (cable.category !== "fiber" && cable.category !== "pigtail") {
        return jsonError(
          `Cannot add fiber strands to a "${cable.category}" cable.`,
          400
        );
      }

      const existing = projected.strands.filter((s) => s.cableId === cableId);
      if (
        existing.some(
          (s) => s.label.toLowerCase() === body.label.toLowerCase()
        )
      ) {
        return jsonError("A strand with that label already exists on this cable.", 409);
      }

      const colorHex = body.colorHex || guessFiberColorHex(body.label);
      const sortOrder = existing.length + 1;
      const { virtualId } = await insertScenarioChange({
        scenarioId,
        opType: "add_strand",
        payload: {
          cableId,
          label: body.label,
          colorHex,
          sortOrder,
          notes: body.notes || null,
        },
        userId: current.user.id,
      });

      const strands = [
        ...existing,
        {
          id: virtualId,
          cableId,
          label: body.label,
          colorHex,
          sortOrder,
          notes: body.notes || null,
        },
      ];
      return NextResponse.json({ strands }, { status: 201 });
    }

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
