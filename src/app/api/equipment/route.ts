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
import { getActiveClusterId } from "@/lib/active-cluster";
import { getActiveScenarioId } from "@/lib/active-scenario";
import {
  handleRouteError,
  jsonError,
  requireApiSession,
  requireCurrentUser,
} from "@/lib/api-helpers";
import { insertScenarioChange, loadProjectedContext } from "@/lib/scenario-db";
import { loadEquipmentInventory } from "@/lib/topology-db";

const nonZeroInt = z.number().int().refine((n) => n !== 0);

const createEquipmentSchema = z.object({
  siteId: nonZeroInt,
  name: z.string().trim().min(1).max(128),
  type: z.enum(equipmentTypes).default("other"),
  model: z.string().trim().max(128).optional().nullable(),
  addressable: z.boolean().default(false),
  ipAddress: z.string().trim().max(64).optional().nullable(),
  subnetMask: z.string().trim().max(64).optional().nullable(),
  gateway: z.string().trim().max(64).optional().nullable(),
  macAddress: z.string().trim().max(32).optional().nullable(),
  antennaPower: z.string().trim().max(32).optional().nullable(),
  wirelessMode: z.string().trim().max(64).optional().nullable(),
  ssid: z.string().trim().max(128).optional().nullable(),
  encryption: z.string().trim().max(64).optional().nullable(),
  frequency: z.string().trim().max(32).optional().nullable(),
  channelWidth: z.string().trim().max(32).optional().nullable(),
  countryCode: z.string().trim().max(32).optional().nullable(),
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

function buildPortDefs(body: z.infer<typeof createEquipmentSchema>):
  | {
      ports: Array<{
        name: string;
        portType: (typeof portTypes)[number];
        colorHex: string | null;
        sortOrder: number;
        notes: string | null;
      }>;
    }
  | { error: string } {
  const portRows: Array<{
    name: string;
    portType: (typeof portTypes)[number];
    colorHex: string | null;
    sortOrder: number;
    notes: string | null;
  }> = [];
  if (body.ports && body.ports.length > 0) {
    body.ports.forEach((p, idx) => {
      portRows.push({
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
      return { error: "Bulk port range must be between 0 and 128 ports." };
    }
    for (let n = start; n <= end; n++) {
      portRows.push({
        name: `${prefix}${n}`,
        portType,
        colorHex: colorHex || null,
        sortOrder: n - start + 1,
        notes: null,
      });
    }
  }
  return { ports: portRows };
}

export async function GET(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const [scenarioId, clusterId] = await Promise.all([
    getActiveScenarioId(req),
    getActiveClusterId(req),
  ]);
  const siteIdParam = req.nextUrl.searchParams.get("siteId");
  const filterSiteId =
    siteIdParam &&
    Number.isInteger(Number(siteIdParam)) &&
    Number(siteIdParam) !== 0
      ? Number(siteIdParam)
      : undefined;

  const equipmentList = await loadEquipmentInventory(
    filterSiteId,
    scenarioId,
    clusterId
  );
  return NextResponse.json({ equipment: equipmentList });
}

export async function POST(req: NextRequest) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  try {
    const scenarioId = await getActiveScenarioId(req);
    const body = createEquipmentSchema.parse(await req.json());
    const portBuilt = buildPortDefs(body);
    if ("error" in portBuilt) return jsonError(portBuilt.error, 400);

    if (scenarioId !== null) {
      const { projected } = await loadProjectedContext(scenarioId);
      const site = projected.sites.find((s) => s.id === body.siteId);
      if (!site) return jsonError("Site not found", 404);

      if (
        projected.equipment.some(
          (e) =>
            e.siteId === body.siteId &&
            e.name.toLowerCase() === body.name.toLowerCase()
        )
      ) {
        return jsonError(
          `Equipment named "${body.name}" already exists at this site.`,
          409
        );
      }

      const seenPortNames = new Set<string>();
      for (const p of portBuilt.ports) {
        const key = p.name.toLowerCase();
        if (seenPortNames.has(key)) {
          return jsonError(`Duplicate port name "${p.name}".`, 409);
        }
        seenPortNames.add(key);
      }

      const hasNet = body.addressable || body.type === "wireless_radio";
      const isWireless = body.type === "wireless_radio";
      const created = await db.transaction(async (tx) => {
        const { virtualId: eqId } = await insertScenarioChange(
          {
            scenarioId,
            opType: "add_equipment",
            payload: {
              siteId: body.siteId,
              name: body.name,
              type: body.type,
              model: body.model || null,
              addressable: hasNet,
              ipAddress: hasNet ? body.ipAddress || null : null,
              subnetMask: hasNet ? body.subnetMask || null : null,
              gateway: hasNet ? body.gateway || null : null,
              macAddress: hasNet ? body.macAddress || null : null,
              antennaPower: isWireless ? body.antennaPower || null : null,
              wirelessMode: isWireless ? body.wirelessMode || null : null,
              ssid: isWireless ? body.ssid || null : null,
              encryption: isWireless ? body.encryption || null : null,
              frequency: isWireless ? body.frequency || null : null,
              channelWidth: isWireless ? body.channelWidth || null : null,
              countryCode: isWireless ? body.countryCode || null : null,
              notes: body.notes || null,
            },
            userId: current.user.id,
          },
          tx
        );

        const createdPorts = [];
        for (const p of portBuilt.ports) {
          const { virtualId: portId } = await insertScenarioChange(
            {
              scenarioId,
              opType: "add_port",
              payload: {
                equipmentId: eqId,
                name: p.name,
                portType: p.portType,
                colorHex: p.colorHex,
                sortOrder: p.sortOrder,
                notes: p.notes,
              },
              userId: current.user.id,
            },
            tx
          );
          createdPorts.push({
            id: portId,
            equipmentId: eqId,
            name: p.name,
            portType: p.portType,
            colorHex: p.colorHex,
            sortOrder: p.sortOrder,
            notes: p.notes,
          });
        }

        return {
          id: eqId,
          siteId: body.siteId,
          name: body.name,
          type: body.type,
          model: body.model || null,
          addressable: hasNet,
          ipAddress: hasNet ? body.ipAddress || null : null,
          subnetMask: hasNet ? body.subnetMask || null : null,
          gateway: hasNet ? body.gateway || null : null,
          macAddress: hasNet ? body.macAddress || null : null,
          antennaPower: isWireless ? body.antennaPower || null : null,
          wirelessMode: isWireless ? body.wirelessMode || null : null,
          ssid: isWireless ? body.ssid || null : null,
          encryption: isWireless ? body.encryption || null : null,
          frequency: isWireless ? body.frequency || null : null,
          channelWidth: isWireless ? body.channelWidth || null : null,
          countryCode: isWireless ? body.countryCode || null : null,
          notes: body.notes || null,
          changeStatus: "added" as const,
          ports: createdPorts,
        };
      });

      return NextResponse.json({ equipment: created }, { status: 201 });
    }

    if (body.siteId < 0) return jsonError("Invalid site id", 400);

    const [site] = await db
      .select()
      .from(sites)
      .where(eq(sites.id, body.siteId))
      .limit(1);
    if (!site) return jsonError("Site not found", 404);

    const hasNet = body.addressable || body.type === "wireless_radio";
    const isWireless = body.type === "wireless_radio";
    const [res] = await db.insert(equipment).values({
      siteId: body.siteId,
      name: body.name,
      type: body.type,
      model: body.model || null,
      addressable: hasNet,
      ipAddress: hasNet ? body.ipAddress || null : null,
      subnetMask: hasNet ? body.subnetMask || null : null,
      gateway: hasNet ? body.gateway || null : null,
      macAddress: hasNet ? body.macAddress || null : null,
      antennaPower: isWireless ? body.antennaPower || null : null,
      wirelessMode: isWireless ? body.wirelessMode || null : null,
      ssid: isWireless ? body.ssid || null : null,
      encryption: isWireless ? body.encryption || null : null,
      frequency: isWireless ? body.frequency || null : null,
      channelWidth: isWireless ? body.channelWidth || null : null,
      countryCode: isWireless ? body.countryCode || null : null,
      notes: body.notes || null,
    });
    const eqId = res.insertId;

    if (portBuilt.ports.length > 0) {
      await db.insert(equipmentPorts).values(
        portBuilt.ports.map((p) => ({
          equipmentId: eqId,
          name: p.name,
          portType: p.portType,
          colorHex: p.colorHex,
          sortOrder: p.sortOrder,
          notes: p.notes,
        }))
      );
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
