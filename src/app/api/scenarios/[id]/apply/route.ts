import { NextRequest, NextResponse } from "next/server";
import {
  attachScenarioCookie,
  SCENARIO_COOKIE_NAME,
} from "@/lib/active-scenario";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireCurrentUser,
} from "@/lib/api-helpers";
import {
  effectuateScenario,
  ScenarioConflictError,
  ScenarioNotFoundError,
} from "@/lib/scenario-db";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  const id = parseId((await context.params).id);
  if (!id) return jsonError("Invalid scenario id", 400);

  try {
    const result = await effectuateScenario(id);
    const res = NextResponse.json(result);
    if (req.cookies.get(SCENARIO_COOKIE_NAME)?.value === String(id)) {
      attachScenarioCookie(res, req, null);
    }
    return res;
  } catch (err) {
    if (err instanceof ScenarioNotFoundError) {
      return jsonError(err.message, 404);
    }
    if (err instanceof ScenarioConflictError) {
      return NextResponse.json(
        { error: err.message, conflicts: err.conflicts },
        { status: 409 }
      );
    }
    return handleRouteError(err);
  }
}
