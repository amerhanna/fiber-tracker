import { NextRequest, NextResponse } from "next/server";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";
import {
  deletePlannedChangeCascade,
  loadScenarioRow,
} from "@/lib/scenario-db";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string; changeId: string }> }
) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const { id: rawId, changeId: rawChangeId } = await context.params;
  const scenarioId = parseId(rawId);
  const changeId = parseId(rawChangeId);
  if (!scenarioId || !changeId) {
    return jsonError("Invalid scenario or change id", 400);
  }

  try {
    const scenario = await loadScenarioRow(scenarioId);
    if (!scenario) return jsonError("Scenario not found", 404);

    const deletedIds = await deletePlannedChangeCascade(scenarioId, changeId);
    if (deletedIds.length === 0) {
      return jsonError("Scenario change not found", 404);
    }

    return NextResponse.json({ ok: true, deletedChangeIds: deletedIds });
  } catch (err) {
    return handleRouteError(err);
  }
}
