import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { scenarios } from "@/db/schema";
import { getActiveScenarioId } from "@/lib/active-scenario";
import {
  handleRouteError,
  jsonError,
  requireApiSession,
  requireCurrentUser,
} from "@/lib/api-helpers";
import {
  cloneScenarioChanges,
  loadAllScenariosSummary,
  loadScenarioRow,
} from "@/lib/scenario-db";

const createScenarioSchema = z.object({
  name: z.string().trim().min(1).max(128),
  description: z.string().trim().max(2000).optional().nullable(),
  cloneFromScenarioId: z.number().int().positive().optional().nullable(),
});

export async function GET() {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const [list, activeScenarioId] = await Promise.all([
    loadAllScenariosSummary(),
    getActiveScenarioId(),
  ]);

  return NextResponse.json({ scenarios: list, activeScenarioId });
}

export async function POST(req: NextRequest) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  try {
    const body = createScenarioSchema.parse(await req.json());

    if (body.cloneFromScenarioId) {
      const source = await loadScenarioRow(body.cloneFromScenarioId);
      if (!source) {
        return jsonError("Source scenario to clone was not found.", 404);
      }
    }

    const newId = await db.transaction(async (tx) => {
      const [res] = await tx.insert(scenarios).values({
        name: body.name,
        description: body.description || null,
        createdByUserId: current.user.id,
      });
      const createdId = res.insertId;

      if (body.cloneFromScenarioId) {
        await cloneScenarioChanges(
          body.cloneFromScenarioId,
          createdId,
          current.user.id,
          tx
        );
      }

      return createdId;
    });

    const created = await loadScenarioRow(newId);
    return NextResponse.json({ scenario: created }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
