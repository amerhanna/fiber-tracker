import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { equipment, equipmentPorts, portTypes } from "@/db/schema";
import { getActiveScenarioId } from "@/lib/active-scenario";
import {
  handleRouteError,
  jsonError,
  parseEntityId,
  requireCurrentUser,
} from "@/lib/api-helpers";
import { insertScenarioChange, loadProjectedContext } from "@/lib/scenario-db";

const addPortsSchema = z.union([
  z.object({
    ports: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(64),
          portType: z.enum(portTypes).default("ethernet"),
          colorHex: z.string().trim().max(16).optional().nullable(),
          notes: z.string().trim().max(500).optional().nullable(),
        })
      )
      .min(1)
      .max(128),
  }),
  z.object({
    name: z.string().trim().min(1).max(64),
    portType: z.enum(portTypes).default("ethernet"),
    colorHex: z.string().trim().max(16).optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable(),
  }),
  z.object({
    bulk: z.object({
      prefix: z.string().trim().max(32).default("port"),
      start: z.number().int().min(0).max(1000),
      end: z.number().int().min(0).max(1000),
      portType: z.enum(portTypes).default("ethernet"),
      colorHex: z.string().trim().max(16).optional().nullable(),
    }),
  }),
]);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  const scenarioId = await getActiveScenarioId(req);
  const equipmentId = parseEntityId(
    (await context.params).id,
    scenarioId !== null
  );
  if (!equipmentId) return jsonError("Invalid equipment id", 400);

  try {
    const body = addPortsSchema.parse(await req.json());

    let newPortDefs: Array<{
      name: string;
      portType: (typeof portTypes)[number];
      colorHex: string | null;
      notes: string | null;
    }> = [];

    if ("ports" in body) {
      newPortDefs = body.ports.map((p) => ({
        name: p.name,
        portType: p.portType,
        colorHex: p.colorHex || null,
        notes: p.notes || null,
      }));
    } else if ("bulk" in body) {
      const { prefix, start, end, portType, colorHex } = body.bulk;
      if (end < start || end - start > 128) {
        return jsonError("Bulk port range must be between 0 and 128 ports.", 400);
      }
      for (let n = start; n <= end; n++) {
        newPortDefs.push({
          name: `${prefix}${n}`,
          portType,
          colorHex: colorHex || null,
          notes: null,
        });
      }
    } else {
      newPortDefs = [
        {
          name: body.name,
          portType: body.portType,
          colorHex: body.colorHex || null,
          notes: body.notes || null,
        },
      ];
    }

    if (scenarioId !== null) {
      const { projected } = await loadProjectedContext(scenarioId);
      const eqRow = projected.equipment.find((e) => e.id === equipmentId);
      if (!eqRow) return jsonError("Equipment not found", 404);

      const existing = projected.ports.filter((p) => p.equipmentId === equipmentId);
      const existingNames = new Set(existing.map((p) => p.name.toLowerCase()));
      for (const p of newPortDefs) {
        const key = p.name.toLowerCase();
        if (existingNames.has(key)) {
          return jsonError(`Port "${p.name}" already exists on this equipment.`, 409);
        }
        existingNames.add(key);
      }

      const nextOrder = existing.length + 1;
      const createdPorts = await db.transaction(async (tx) => {
        const out = [];
        for (let idx = 0; idx < newPortDefs.length; idx++) {
          const p = newPortDefs[idx];
          const { virtualId } = await insertScenarioChange(
            {
              scenarioId,
              opType: "add_port",
              payload: {
                equipmentId,
                name: p.name,
                portType: p.portType,
                colorHex: p.colorHex,
                sortOrder: nextOrder + idx,
                notes: p.notes,
              },
              userId: current.user.id,
            },
            tx
          );
          out.push({
            id: virtualId,
            equipmentId,
            name: p.name,
            portType: p.portType,
            colorHex: p.colorHex,
            sortOrder: nextOrder + idx,
            notes: p.notes,
          });
        }
        return out;
      });

      return NextResponse.json(
        { ports: [...existing, ...createdPorts] },
        { status: 201 }
      );
    }

    const [eqRow] = await db
      .select()
      .from(equipment)
      .where(eq(equipment.id, equipmentId))
      .limit(1);
    if (!eqRow) return jsonError("Equipment not found", 404);

    const existing = await db
      .select()
      .from(equipmentPorts)
      .where(eq(equipmentPorts.equipmentId, equipmentId));
    const nextOrder = existing.length + 1;

    await db.insert(equipmentPorts).values(
      newPortDefs.map((p, idx) => ({
        equipmentId,
        name: p.name,
        portType: p.portType,
        colorHex: p.colorHex,
        sortOrder: nextOrder + idx,
        notes: p.notes,
      }))
    );

    const ports = await db
      .select()
      .from(equipmentPorts)
      .where(eq(equipmentPorts.equipmentId, equipmentId))
      .orderBy(asc(equipmentPorts.sortOrder), asc(equipmentPorts.id));

    return NextResponse.json({ ports }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
