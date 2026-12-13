import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cables, connections } from "@/db/schema";
import { getActiveScenarioId } from "@/lib/active-scenario";
import {
  handleRouteError,
  jsonError,
  requireCurrentUser,
} from "@/lib/api-helpers";
import { suggestCableName } from "@/lib/naming";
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

    // Connecting two Ethernet ports automatically creates an intra-site Ethernet cable (ep-N)
    if (
      body.kind === "port" &&
      portA.portType === "ethernet" &&
      portB?.portType === "ethernet"
    ) {
      const existingNamesAtSiteA = Array.from(ctx.cablesById.values())
        .filter((c) => c.siteAId === body.siteId)
        .map((c) => c.name);
      const cableName = suggestCableName({
        category: "ethernet",
        siteAId: body.siteId,
        siteAName: "",
        siteBId: body.siteId,
        siteBName: null,
        existingNamesAtSiteA,
        existingNamesInCluster: [],
      });

      if (scenarioId !== null) {
        const result = await db.transaction(async (tx) => {
          const { virtualId: cableId } = await insertScenarioChange(
            {
              scenarioId,
              opType: "add_cable",
              payload: {
                name: cableName,
                category: "ethernet",
                siteAId: body.siteId,
                siteBId: body.siteId,
                notes: null,
              },
              userId: current.user.id,
            },
            tx
          );
          const connPayloadA = {
            siteId: body.siteId,
            portAId: body.portAId,
            kind: "cable" as const,
            strandId: null,
            cableId,
            portBId: null,
            externalText: null,
            label: body.label || null,
          };
          const connPayloadB = {
            siteId: body.siteId,
            portAId: portB.id,
            kind: "cable" as const,
            strandId: null,
            cableId,
            portBId: null,
            externalText: null,
            label: body.label || null,
          };
          const { virtualId: connAId } = await insertScenarioChange(
            {
              scenarioId,
              opType: "add_connection",
              payload: connPayloadA,
              userId: current.user.id,
            },
            tx
          );
          await insertScenarioChange(
            {
              scenarioId,
              opType: "add_connection",
              payload: connPayloadB,
              userId: current.user.id,
            },
            tx
          );
          return {
            connection: { id: connAId, ...connPayloadA, changeStatus: "added" },
            autoCreatedCable: {
              id: cableId,
              name: cableName,
              category: "ethernet",
              siteAId: body.siteId,
              siteBId: body.siteId,
              changeStatus: "added",
            },
          };
        });
        return NextResponse.json(result, { status: 201 });
      }

      const result = await db.transaction(async (tx) => {
        const [cableRes] = await tx.insert(cables).values({
          name: cableName,
          category: "ethernet",
          siteAId: body.siteId,
          siteBId: body.siteId,
          notes: null,
        });
        const cableId = cableRes.insertId;
        const [connARes] = await tx.insert(connections).values({
          siteId: body.siteId,
          portAId: body.portAId,
          kind: "cable",
          cableId,
          label: body.label || null,
        });
        await tx.insert(connections).values({
          siteId: body.siteId,
          portAId: portB.id,
          kind: "cable",
          cableId,
          label: body.label || null,
        });
        const [createdCable] = await tx
          .select()
          .from(cables)
          .where(eq(cables.id, cableId));
        const [createdConn] = await tx
          .select()
          .from(connections)
          .where(eq(connections.id, connARes.insertId));
        return { connection: createdConn, autoCreatedCable: createdCable };
      });
      return NextResponse.json(result, { status: 201 });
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
