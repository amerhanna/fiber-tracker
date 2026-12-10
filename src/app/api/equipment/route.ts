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
import { loadEquipmentInventory } from "@/lib/topology-db";

const createEquipmentSchema = z.object({
  siteId: z.number().int().positive(),
  name: z.string().trim().min(1).max(128),
  type: z.enum(equipmentTypes).default("other"),
  model: z.string().trim().max(128).optional().nullable(),
  addressable: z.boolean().default(false),
  ipAddress: z.string().trim().max(64).optional().nullable(),
  macAddress: z.string().trim().max(32).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  ports: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(64),
        portType: z.enum(portTypes).default("ethernet"),
        colorHex: z.string().trim().max(16).optional().nullable(),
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
      colorHex: z.string().trim().max(16).optional().nullable(),
    })
    .optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const siteIdParam = req.nextUrl.searchParams.get("siteId");
  const filterSiteId =
    siteIdParam && Number.isInteger(Number(siteIdParam))
      ? Number(siteIdParam)
      : undefined;

  const equipmentList = await loadEquipmentInventory(filterSiteId);
  return NextResponse.json({ equipment: equipmentList });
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
      addressable: body.addressable,
      ipAddress: body.addressable ? body.ipAddress || null : null,
      macAddress: body.addressable ? body.macAddress || null : null,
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
          colorHex: p.colorHex || null,
          sortOrder: idx + 1,
          notes: p.notes || null,
        });
      });
    } else if (body.bulkPorts) {
      const { prefix, start, end, portType, colorHex } = body.bulkPorts;
      if (end < start || end - start > 128) {
        return jsonError("Bulk port range must be between 0 and 128 ports.", 400);
      }
      for (let n = start; n <= end; n++) {
        portRows.push({
          equipmentId: eqId,
          name: `${prefix}${n}`,
          portType,
          colorHex: colorHex || null,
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
