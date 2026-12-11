import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { scenarios } from "@/db/schema";
import { attachScenarioCookie } from "@/lib/active-scenario";
import { handleRouteError, jsonError, requireApiSession } from "@/lib/api-helpers";

const setActiveSchema = z.object({
  scenarioId: z.number().int().positive().nullable(),
});

export async function POST(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  try {
    const body = setActiveSchema.parse(await req.json());
    if (body.scenarioId !== null) {
      const [found] = await db
        .select({ id: scenarios.id })
        .from(scenarios)
        .where(eq(scenarios.id, body.scenarioId))
        .limit(1);
      if (!found) {
        return jsonError("Scenario not found", 404);
      }
    }

    const res = NextResponse.json({ activeScenarioId: body.scenarioId });
    attachScenarioCookie(res, req, body.scenarioId);
    return res;
  } catch (err) {
    return handleRouteError(err);
  }
}
