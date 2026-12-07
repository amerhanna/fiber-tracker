import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  equipment,
  equipmentPorts,
  equipmentTypes,
  portTypes,
  sites,
} from "@/db/schema";
import {
  handleRouteError,
  jsonError,
  requireApiSession,
} from "@/lib/api-helpers";

const createEquipmentSchema = z.object({
  siteId: z.number().int().positive(),
  name: z.string().trim().min(1).max(128),
  type: z.enum(equipmentTypes).default("other"),
  model: z.string().trim().max(128).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  ports: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(64),
        portType: z.enum(portTypes).default("ethernet"),
        notes: z.string().trim().max(500).optional().nullable(),
      })
    )
    .optional(),
  bulkPorts: z
    .object({
      prefix: z.string().trim().max(32).default("port"),
      start: z.number().int().min(0).max(1000),
      end: z.number().int().min(0).max(1000),
      portType: z.enum(portTypes).default("ethernet"),
    })
    .optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const siteIdParam = req.nextUrl.searchParams.get("siteId");
  const allSites = await db.select().from(sites);
  const siteMap = new Map(allSites.map((s) => [s.id, s]));

  const eqRows = siteIdParam
    ? await db
        .select()
        .from(equipment)
        .where(eq(equipment.siteId, Number(siteIdParam)))
        .orderBy(asc(equipment.name))
    : await db.select().from(equipment).orderBy(asc(equipment.name));

  const ports = await db
    .select()
    .from(equipmentPorts)
    .orderBy(asc(equipmentPorts.sortOrder), asc(equipmentPorts.id));

  return NextResponse.json({
    equipment: eqRows.map((e) => ({
      ...e,
      siteName: siteMap.get(e.siteId)?.name ?? "Unknown",
      ports: ports.filter((p) => p.equipmentId === e.id),
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  try {
    const body = createEquipmentSchema.parse(await req.json());

    const [site] = await db
      .select()
      .from(sites)
      .where(eq(sites.id, body.siteId))
      .limit(1);
    if (!site) return jsonError("Site not found", 404);

    const [res] = await db.insert(equipment).values({
      siteId: body.siteId,
      name: body.name,
      type: body.type,
      model: body.model || null,
      notes: body.notes || null,
    });
    const eqId = res.insertId;

    const portRows: Array<typeof equipmentPorts.$inferInsert> = [];
    if (body.ports && body.ports.length > 0) {
      body.ports.forEach((p, idx) => {
        portRows.push({
          equipmentId: eqId,
          name: p.name,
          portType: p.portType,
          sortOrder: idx + 1,
          notes: p.notes || null,
        });
      });
    } else if (body.bulkPorts) {
      const { prefix, start, end, portType } = body.bulkPorts;
      if (end < start || end - start > 128) {
        return jsonError("Bulk port range must be between 0 and 128 ports.", 400);
      }
      for (let n = start; n <= end; n++) {
        portRows.push({
          equipmentId: eqId,
          name: `${prefix}${n}`,
          portType,
          sortOrder: n - start + 1,
        });
      }
    }

    if (portRows.length > 0) {
      await db.insert(equipmentPorts).values(portRows);
    }

    const [created] = await db
      .select()
      .from(equipment)
      .where(eq(equipment.id, eqId));
    const createdPorts = await db
      .select()
      .from(equipmentPorts)
      .where(eq(equipmentPorts.equipmentId, eqId))
      .orderBy(asc(equipmentPorts.sortOrder));

    return NextResponse.json(
      { equipment: { ...created, ports: createdPorts } },
      { status: 201 }
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
