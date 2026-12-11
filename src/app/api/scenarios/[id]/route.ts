import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { scenarios } from "@/db/schema";
import {
  attachScenarioCookie,
  SCENARIO_COOKIE_NAME,
} from "@/lib/active-scenario";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";
import {
  loadLiveNetworkSnapshot,
  loadScenarioChanges,
  loadScenarioRow,
} from "@/lib/scenario-db";
import {
  buildScenarioDiffSummary,
  projectNetworkSnapshot,
  validateScenarioConflicts,
} from "@/lib/scenario-rules";

const updateScenarioSchema = z.object({
  name: z.string().trim().min(1).max(128).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid scenario id", 400);

  const [scenario, live, changes] = await Promise.all([
    loadScenarioRow(id),
    loadLiveNetworkSnapshot(),
    loadScenarioChanges(id),
  ]);
  if (!scenario) return jsonError("Scenario not found", 404);

  const projected = projectNetworkSnapshot(live, changes);
  const diff = buildScenarioDiffSummary(live, projected, changes);
  const conflicts = validateScenarioConflicts(live, changes);

  return NextResponse.json({
    scenario,
    diff,
    conflicts,
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid scenario id", 400);

  try {
    const body = updateScenarioSchema.parse(await req.json());
    const updates: Partial<typeof scenarios.$inferInsert> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.description !== undefined) {
      updates.description = body.description || null;
    }

    if (Object.keys(updates).length === 0) {
      return jsonError("No fields to update", 400);
    }

    await db.update(scenarios).set(updates).where(eq(scenarios.id, id));
    const updated = await loadScenarioRow(id);
    if (!updated) return jsonError("Scenario not found", 404);
    return NextResponse.json({ scenario: updated });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid scenario id", 400);

  try {
    const [existing] = await db
      .select({ id: scenarios.id })
      .from(scenarios)
      .where(eq(scenarios.id, id))
      .limit(1);
    if (!existing) return jsonError("Scenario not found", 404);

    await db.delete(scenarios).where(eq(scenarios.id, id));

    const res = NextResponse.json({ ok: true });
    if (req.cookies.get(SCENARIO_COOKIE_NAME)?.value === String(id)) {
      attachScenarioCookie(res, req, null);
    }
    return res;
  } catch (err) {
    return handleRouteError(err);
  }
}
