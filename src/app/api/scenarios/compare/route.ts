import { NextRequest, NextResponse } from "next/server";
import { jsonError, parseId, requireApiSession } from "@/lib/api-helpers";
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

export async function GET(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const idsParam = req.nextUrl.searchParams.get("ids") ?? "";
  const ids = Array.from(
    new Set(
      idsParam
        .split(",")
        .map((s) => parseId(s.trim()))
        .filter((n): n is number => n !== null)
    )
  );

  if (ids.length === 0) {
    return jsonError("Provide at least one scenario id via ?ids=1,2", 400);
  }

  const live = await loadLiveNetworkSnapshot();
  const entries = await Promise.all(
    ids.map(async (id) => {
      const [scenario, changes] = await Promise.all([
        loadScenarioRow(id),
        loadScenarioChanges(id),
      ]);
      if (!scenario) return null;
      const projected = projectNetworkSnapshot(live, changes);
      const diff = buildScenarioDiffSummary(live, projected, changes);
      const conflicts = validateScenarioConflicts(live, changes);
      return {
        scenario,
        diff,
        conflicts,
      };
    })
  );

  return NextResponse.json({
    comparisons: entries.filter((e): e is NonNullable<typeof e> => e !== null),
  });
}
