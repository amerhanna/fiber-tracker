import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { equipment, sites, wirelessLinks } from "@/db/schema";
import { getActiveScenarioId } from "@/lib/active-scenario";
import {
  handleRouteError,
  jsonError,
  requireApiSession,
  requireCurrentUser,
} from "@/lib/api-helpers";
import { insertScenarioChange, loadProjectedContext } from "@/lib/scenario-db";
import { validateWirelessLinkPlacement } from "@/lib/topology-rules";

const nonZeroInt = z.number().int().refine((n) => n !== 0);

const createWirelessLinkSchema = z.object({
  name: z.string().trim().min(1).max(128),
  apEquipmentId: nonZeroInt,
  stationEquipmentId: nonZeroInt,
  notes: z.string().trim().max(2000).optional().nullable(),
});

export async function GET(req: NextRequest) {
  const auth = await requireApiSession();
  if ("error" in auth) return auth.error;

  const scenarioId = await getActiveScenarioId(req);
  const siteIdParam = req.nextUrl.searchParams.get("siteId");
  const filterSiteId =
    siteIdParam &&
    Number.isInteger(Number(siteIdParam)) &&
    Number(siteIdParam) !== 0
      ? Number(siteIdParam)
      : undefined;

  const { projected } = await loadProjectedContext(scenarioId);
  const eqMap = new Map(projected.equipment.map((e) => [e.id, e]));
  const siteMap = new Map(projected.sites.map((s) => [s.id, s]));

  const links = (projected.wirelessLinks ?? [])
    .filter((wl) => {
      if (!filterSiteId) return true;
      const ap = eqMap.get(wl.apEquipmentId);
      const st = eqMap.get(wl.stationEquipmentId);
      return ap?.siteId === filterSiteId || st?.siteId === filterSiteId;
    })
    .map((wl) => {
      const ap = eqMap.get(wl.apEquipmentId);
      const st = eqMap.get(wl.stationEquipmentId);
      return {
        ...wl,
        apEquipmentName: ap?.name ?? `#${wl.apEquipmentId}`,
        apSiteId: ap?.siteId ?? null,
        apSiteName: ap ? siteMap.get(ap.siteId)?.name ?? "Unknown" : "Unknown",
        stationEquipmentName: st?.name ?? `#${wl.stationEquipmentId}`,
        stationSiteId: st?.siteId ?? null,
        stationSiteName: st
          ? siteMap.get(st.siteId)?.name ?? "Unknown"
          : "Unknown",
        ssid: ap?.ssid || st?.ssid || null,
        frequency: ap?.frequency || st?.frequency || null,
        channelWidth: ap?.channelWidth || st?.channelWidth || null,
        changeStatus: projected.addedIds.wirelessLinks.has(wl.id)
          ? ("added" as const)
          : undefined,
      };
    });

  return NextResponse.json({ wirelessLinks: links });
}

export async function POST(req: NextRequest) {
  const current = await requireCurrentUser();
  if ("error" in current) return current.error;

  try {
    const scenarioId = await getActiveScenarioId(req);
    const body = createWirelessLinkSchema.parse(await req.json());

    if (scenarioId !== null) {
      const { projected } = await loadProjectedContext(scenarioId);
      const apEq = projected.equipment.find((e) => e.id === body.apEquipmentId);
      const stEq = projected.equipment.find(
        (e) => e.id === body.stationEquipmentId
      );
      if (!apEq || !stEq) {
        return jsonError("AP or Station radio not found", 404);
      }

      const siteMap = new Map(
        projected.sites.map((s) => [
          s.id,
          { id: s.id, name: s.name, clusterId: s.clusterId },
        ])
      );
      const err = validateWirelessLinkPlacement(
        apEq,
        stEq,
        siteMap,
        projected.wirelessLinks ?? []
      );
      if (err) return jsonError(err, 409);

      const { virtualId } = await insertScenarioChange({
        scenarioId,
        opType: "add_wireless_link",
        payload: {
          name: body.name,
          apEquipmentId: body.apEquipmentId,
          stationEquipmentId: body.stationEquipmentId,
          notes: body.notes || null,
        },
        userId: current.user.id,
      });

      return NextResponse.json(
        {
          wirelessLink: {
            id: virtualId,
            name: body.name,
            apEquipmentId: body.apEquipmentId,
            stationEquipmentId: body.stationEquipmentId,
            notes: body.notes || null,
            changeStatus: "added",
          },
        },
        { status: 201 }
      );
    }

    if (body.apEquipmentId < 0 || body.stationEquipmentId < 0) {
      return jsonError("Invalid equipment id", 400);
    }

    const [apEq] = await db
      .select()
      .from(equipment)
      .where(eq(equipment.id, body.apEquipmentId))
      .limit(1);
    const [stEq] = await db
      .select()
      .from(equipment)
      .where(eq(equipment.id, body.stationEquipmentId))
      .limit(1);

    if (!apEq || !stEq) {
      return jsonError("AP or Station radio not found", 404);
    }

    const [allSites, existingLinks] = await Promise.all([
      db.select().from(sites).orderBy(asc(sites.id)),
      db.select().from(wirelessLinks),
    ]);
    const siteMap = new Map(
      allSites.map((s) => [s.id, { id: s.id, name: s.name, clusterId: s.clusterId }])
    );

    const err = validateWirelessLinkPlacement(apEq, stEq, siteMap, existingLinks);
    if (err) return jsonError(err, 409);

    const [res] = await db.insert(wirelessLinks).values({
      name: body.name,
      apEquipmentId: body.apEquipmentId,
      stationEquipmentId: body.stationEquipmentId,
      notes: body.notes || null,
    });
    const [created] = await db
      .select()
      .from(wirelessLinks)
      .where(eq(wirelessLinks.id, res.insertId));

    return NextResponse.json({ wirelessLink: created }, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
