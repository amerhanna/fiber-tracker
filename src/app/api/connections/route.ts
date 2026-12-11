import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { connections } from "@/db/schema";
import { getActiveScenarioId } from "@/lib/active-scenario";
import {
  handleRouteError,
  jsonError,
  requireCurrentUser,
} from "@/lib/api-helpers";
import { insertScenarioChange } from "@/lib/scenario-db";
import { loadValidationContext } from "@/lib/topology-db";
import { validateConnectionPlacement } from "@/lib/topology-rules";

const nonZeroInt = z.number().int().refine((n) => n !== 0);

const singleConnectionSchema = z.object({
  siteId: nonZeroInt,
  portAId: nonZeroInt,
  kind: z.enum(["strand", "cable", "port", "external"]),
  strandId: nonZeroInt.nullable().optional(),
  cableId: nonZeroInt.nullable().optional(),
  portBId: nonZeroInt.nullable().optional(),
  externalText: z.string().trim().max(255).nullable().optional(),
  label: z.string().trim().max(128).nullable().optional(),
});

const bulkExternalSchema = z.object({
  siteId: nonZeroInt,
  portIds: z.array(nonZeroInt).min(1).max(64),
  kind: z.literal("external"),
  externalText: z.string().trim().min(1).max(255),
  label: z.string().trim().max(128).nullable().optional(),
});

const createConnectionSchema = z.union([
  bulkExternalSchema,
  singleConnectionSchema,
]);

export async function POST(req: NextRequest) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  try {
    const scenarioId = await getActiveScenarioId(req);
    const body = createConnectionSchema.parse(await req.json());
    const ctx = await loadValidationContext(scenarioId);

    if ("portIds" in body) {
      if (scenarioId === null && (body.siteId < 0 || body.portIds.some((id) => id < 0))) {
        return jsonError("Invalid port or site id", 400);
      }

      for (const pid of body.portIds) {
        const portA = ctx.portsById.get(pid);
        if (!portA) return jsonError(`Port #${pid} not found`, 404);
        const err = validateConnectionPlacement({
          siteId: body.siteId,
          portA,
          kind: "external",
          externalText: body.externalText,
          splices: ctx.splices,
          connections: ctx.connections,
        });
        if (err) return jsonError(err, 409);
      }

      if (scenarioId !== null) {
        await db.transaction(async (tx) => {
          for (const pid of body.portIds) {
            await insertScenarioChange(
              {
                scenarioId,
                opType: "add_connection",
                payload: {
                  siteId: body.siteId,
                  portAId: pid,
                  kind: "external",
                  externalText: body.externalText.trim(),
                  label: body.label || null,
                },
                userId: current.user.id,
              },
              tx
            );
          }
        });
        return NextResponse.json(
          { ok: true, count: body.portIds.length },
          { status: 201 }
        );
      }

      await db.insert(connections).values(
        body.portIds.map((pid) => ({
          siteId: body.siteId,
          portAId: pid,
          kind: "external" as const,
          externalText: body.externalText.trim(),
          label: body.label || null,
        }))
      );
      return NextResponse.json({ ok: true, count: body.portIds.length }, { status: 201 });
    }

    if (
      scenarioId === null &&
      (body.siteId < 0 ||
        body.portAId < 0 ||
        (body.strandId && body.strandId < 0) ||
        (body.cableId && body.cableId < 0) ||
        (body.portBId && body.portBId < 0))
    ) {
      return jsonError("Invalid id", 400);
    }

    const portA = ctx.portsById.get(body.portAId);
    if (!portA) return jsonError("Source equipment port not found", 404);

    const strand = body.strandId
      ? ctx.strandsById.get(body.strandId)
      : undefined;
    if (body.kind === "strand" && !strand) {
      return jsonError("Fiber strand not found", 404);
    }

    const cable = body.cableId ? ctx.cablesById.get(body.cableId) : undefined;
    if (body.kind === "cable" && !cable) {
      return jsonError("Cable not found", 404);
    }

    const portB = body.portBId ? ctx.portsById.get(body.portBId) : undefined;
    if (body.kind === "port" && !portB) {
      return jsonError("Target equipment port not found", 404);
    }

    const validationError = validateConnectionPlacement({
      siteId: body.siteId,
      portA,
      kind: body.kind,
      strand,
      cable,
      portB,
      externalText: body.externalText ?? undefined,
      splices: ctx.splices,
      connections: ctx.connections,
    });
    if (validationError) {
      return jsonError(validationError, 409);
    }

    if (scenarioId !== null) {
      const payload = {
        siteId: body.siteId,
        portAId: body.portAId,
        kind: body.kind,
        strandId: body.kind === "strand" ? body.strandId! : null,
        cableId: body.kind === "cable" ? body.cableId! : null,
        portBId: body.kind === "port" ? body.portBId! : null,
        externalText:
          body.kind === "external" ? body.externalText!.trim() : null,
        label: body.label || null,
      };
      const { virtualId } = await insertScenarioChange({
        scenarioId,
        opType: "add_connection",
        payload,
        userId: current.user.id,
      });
      return NextResponse.json(
        { connection: { id: virtualId, ...payload, changeStatus: "added" } },
        { status: 201 }
      );
    }

    const [res] = await db.insert(connections).values({
      siteId: body.siteId,
      portAId: body.portAId,
      kind: body.kind,
      strandId: body.kind === "strand" ? body.strandId! : null,
      cableId: body.kind === "cable" ? body.cableId! : null,
      portBId: body.kind === "port" ? body.portBId! : null,
      externalText:
        body.kind === "external" ? body.externalText!.trim() : null,
      label: body.label || null,
    });

    const [created] = await db
      .select()
      .from(connections)
      .where(eq(connections.id, res.insertId));
    return NextResponse.json({ connection: created }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
