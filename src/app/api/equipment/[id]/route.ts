import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { equipment, equipmentTypes } from "@/db/schema";
import { getActiveScenarioId } from "@/lib/active-scenario";
import {
  handleRouteError,
  jsonError,
  parseEntityId,
  requireCurrentUser,
} from "@/lib/api-helpers";
import {
  deletePlannedChangeCascade,
  loadProjectedContext,
  recordScenarioRemoval,
  updatePlannedChangePayload,
} from "@/lib/scenario-db";

const nonZeroInt = z.number().int().refine((n) => n !== 0);

const updateEquipmentSchema = z.object({
  name: z.string().trim().min(1).max(128).optional(),
  type: z.enum(equipmentTypes).optional(),
  model: z.string().trim().max(128).optional().nullable(),
  addressable: z.boolean().optional(),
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
  siteId: nonZeroInt.optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  const scenarioId = await getActiveScenarioId(req);
  const id = parseEntityId((await context.params).id, scenarioId !== null);
  if (!id) return jsonError("Invalid equipment id", 400);

  try {
    const body = updateEquipmentSchema.parse(await req.json());

    if (scenarioId !== null) {
      if (id > 0) {
        return jsonError(
          "Existing live equipment cannot be edited in Planning Mode. Switch to Current (Live) to edit live details, or plan a removal.",
          409
        );
      }

      const { projected } = await loadProjectedContext(scenarioId);
      const existing = projected.equipment.find((e) => e.id === id);
      if (!existing) return jsonError("Planned equipment not found", 404);

      const nextSiteId = body.siteId ?? existing.siteId;
      const nextName = body.name ?? existing.name;
      if (!projected.sites.some((s) => s.id === nextSiteId)) {
        return jsonError("Site not found", 404);
      }
      if (
        projected.equipment.some(
          (e) =>
            e.id !== id &&
            e.siteId === nextSiteId &&
            e.name.toLowerCase() === nextName.toLowerCase()
        )
      ) {
        return jsonError(
          `Equipment named "${nextName}" already exists at this site.`,
          409
        );
      }

      const updated = await updatePlannedChangePayload(
        scenarioId,
        id,
        "add_equipment",
        (prev) => {
          const nextAddr = Boolean(prev.addressable);
          return {
            ...prev,
            ...(body.name !== undefined ? { name: body.name } : {}),
            ...(body.type !== undefined ? { type: body.type } : {}),
            ...(body.model !== undefined ? { model: body.model || null } : {}),
            addressable: nextAddr,
            ipAddress: !nextAddr
              ? null
              : body.ipAddress !== undefined
              ? body.ipAddress || null
              : prev.ipAddress ?? null,
            subnetMask: !nextAddr
              ? null
              : body.subnetMask !== undefined
              ? body.subnetMask || null
              : prev.subnetMask ?? null,
            gateway: !nextAddr
              ? null
              : body.gateway !== undefined
              ? body.gateway || null
              : prev.gateway ?? null,
            macAddress: !nextAddr
              ? null
              : body.macAddress !== undefined
              ? body.macAddress || null
              : prev.macAddress ?? null,
            ...(body.antennaPower !== undefined ? { antennaPower: body.antennaPower || null } : {}),
            ...(body.wirelessMode !== undefined ? { wirelessMode: body.wirelessMode || null } : {}),
            ...(body.ssid !== undefined ? { ssid: body.ssid || null } : {}),
            ...(body.encryption !== undefined ? { encryption: body.encryption || null } : {}),
            ...(body.frequency !== undefined ? { frequency: body.frequency || null } : {}),
            ...(body.channelWidth !== undefined ? { channelWidth: body.channelWidth || null } : {}),
            ...(body.countryCode !== undefined ? { countryCode: body.countryCode || null } : {}),
            ...(body.notes !== undefined ? { notes: body.notes || null } : {}),
            ...(body.siteId !== undefined ? { siteId: body.siteId } : {}),
          };
        },
        current.user.id
      );
      if (!updated) return jsonError("Planned equipment not found", 404);
      return NextResponse.json({ equipment: { id, ...updated.payload } });
    }

    if (body.siteId && body.siteId < 0) return jsonError("Invalid site id", 400);

    const [existing] = await db
      .select()
      .from(equipment)
      .where(eq(equipment.id, id))
      .limit(1);
    if (!existing) return jsonError("Equipment not found", 404);

    const updates: Partial<typeof equipment.$inferInsert> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.type !== undefined) updates.type = body.type;
    if (body.model !== undefined) updates.model = body.model || null;
    if (existing.addressable || existing.type === "wireless_radio" || body.type === "wireless_radio") {
      if (body.ipAddress !== undefined) updates.ipAddress = body.ipAddress || null;
      if (body.subnetMask !== undefined) updates.subnetMask = body.subnetMask || null;
      if (body.gateway !== undefined) updates.gateway = body.gateway || null;
      if (body.macAddress !== undefined) updates.macAddress = body.macAddress || null;
    }
    if (existing.type === "wireless_radio" || body.type === "wireless_radio") {
      if (body.antennaPower !== undefined) updates.antennaPower = body.antennaPower || null;
      if (body.wirelessMode !== undefined) updates.wirelessMode = body.wirelessMode || null;
      if (body.ssid !== undefined) updates.ssid = body.ssid || null;
      if (body.encryption !== undefined) updates.encryption = body.encryption || null;
      if (body.frequency !== undefined) updates.frequency = body.frequency || null;
      if (body.channelWidth !== undefined) updates.channelWidth = body.channelWidth || null;
      if (body.countryCode !== undefined) updates.countryCode = body.countryCode || null;
    }
    if (body.notes !== undefined) updates.notes = body.notes || null;
    if (body.siteId !== undefined) updates.siteId = body.siteId;

    if (Object.keys(updates).length === 0) {
      return jsonError("No fields to update", 400);
    }

    await db.update(equipment).set(updates).where(eq(equipment.id, id));
    const [updated] = await db
      .select()
      .from(equipment)
      .where(eq(equipment.id, id));
    return NextResponse.json({ equipment: updated });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  const scenarioId = await getActiveScenarioId(req);
  const id = parseEntityId((await context.params).id, scenarioId !== null);
  if (!id) return jsonError("Invalid equipment id", 400);

  try {
    if (scenarioId !== null) {
      if (id < 0) {
        const deleted = await deletePlannedChangeCascade(scenarioId, id);
        if (deleted.length === 0) return jsonError("Planned equipment not found", 404);
        return NextResponse.json({ ok: true });
      }
      const [existing] = await db
        .select({ id: equipment.id })
        .from(equipment)
        .where(eq(equipment.id, id))
        .limit(1);
      if (!existing) return jsonError("Equipment not found", 404);
      await recordScenarioRemoval(
        scenarioId,
        "remove_equipment",
        id,
        current.user.id
      );
      return NextResponse.json({ ok: true });
    }

    await db.delete(equipment).where(eq(equipment.id, id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
