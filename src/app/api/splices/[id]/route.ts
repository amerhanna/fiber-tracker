import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { cables, cableStrands, splices } from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid splice id", 400);

  try {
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
