import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { cables, cableStrands, splices } from "@/db/schema";
import { getActiveScenarioId } from "@/lib/active-scenario";
import {
  handleRouteError,
  jsonError,
  parseEntityId,
  requireCurrentUser,
} from "@/lib/api-helpers";
import {
  deletePlannedChangeCascade,
  recordScenarioRemoval,
} from "@/lib/scenario-db";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  const scenarioId = await getActiveScenarioId(req);
  const id = parseEntityId((await context.params).id, scenarioId !== null);
  if (!id) return jsonError("Invalid splice id", 400);

  try {
    if (scenarioId !== null) {
      if (id < 0) {
        const deleted = await deletePlannedChangeCascade(scenarioId, id);
        if (deleted.length === 0) return jsonError("Planned splice not found", 404);
        return NextResponse.json({ ok: true });
      }
      const [existing] = await db
        .select({ id: splices.id })
        .from(splices)
        .where(eq(splices.id, id))
        .limit(1);
      if (!existing) return jsonError("Splice not found", 404);
      await recordScenarioRemoval(scenarioId, "remove_splice", id, current.user.id);
      return NextResponse.json({ ok: true });
    }

    const [existing] = await db
      .select()
      .from(splices)
      .where(eq(splices.id, id))
      .limit(1);

    await db.delete(splices).where(eq(splices.id, id));

    // Reset pigtail strand label/color if it was unspliced
    if (existing) {
      for (const strandId of [existing.strandAId, existing.strandBId]) {
        const [st] = await db
          .select()
          .from(cableStrands)
          .where(eq(cableStrands.id, strandId))
          .limit(1);
        if (!st) continue;
        const [c] = await db
          .select()
          .from(cables)
          .where(eq(cables.id, st.cableId))
          .limit(1);
        if (c?.category === "pigtail") {
          await db
            .update(cableStrands)
            .set({ label: c.name, colorHex: "#e2e8f0" })
            .where(eq(cableStrands.id, st.id));
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
