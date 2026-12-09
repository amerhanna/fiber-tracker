import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { equipment, equipmentPorts, portTypes } from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  parseId,
  requireApiSession,
} from "@/lib/api-helpers";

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
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const equipmentId = parseId((await context.params).id);
  if (!equipmentId) return jsonError("Invalid equipment id", 400);

  try {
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

    const body = addPortsSchema.parse(await req.json());
    if ("ports" in body) {
      await db.insert(equipmentPorts).values(
        body.ports.map((p, idx) => ({
          equipmentId,
          name: p.name,
          portType: p.portType,
          colorHex: p.colorHex || null,
          sortOrder: nextOrder + idx,
          notes: p.notes || null,
        }))
      );
    } else if ("bulk" in body) {
      const { prefix, start, end, portType, colorHex } = body.bulk;
      if (end < start || end - start > 128) {
        return jsonError("Bulk port range must be between 0 and 128 ports.", 400);
      }
      const rows: Array<typeof equipmentPorts.$inferInsert> = [];
      for (let n = start; n <= end; n++) {
        rows.push({
          equipmentId,
          name: `${prefix}${n}`,
          portType,
          colorHex: colorHex || null,
          sortOrder: nextOrder + (n - start),
        });
      }
      await db.insert(equipmentPorts).values(rows);
    } else {
      await db.insert(equipmentPorts).values({
        equipmentId,
        name: body.name,
        portType: body.portType,
        colorHex: body.colorHex || null,
        sortOrder: nextOrder,
        notes: body.notes || null,
      });
    }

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
