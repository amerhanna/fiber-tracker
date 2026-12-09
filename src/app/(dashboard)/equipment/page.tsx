import { asc } from "drizzle-orm";
import { db } from "@/db";
import {
  equipment,
  equipmentPorts,
  equipmentTemplates,
  sites,
} from "@/db/schema";
import { EquipmentClient } from "@/components/EquipmentClient";

export const dynamic = "force-dynamic";

export default async function EquipmentPage() {
  const [allSites, allEq, allPorts, allTemplates] = await Promise.all([
    db.select().from(sites).orderBy(asc(sites.name)),
    db.select().from(equipment).orderBy(asc(equipment.name)),
    db
      .select()
      .from(equipmentPorts)
      .orderBy(asc(equipmentPorts.sortOrder), asc(equipmentPorts.id)),
    db.select().from(equipmentTemplates).orderBy(asc(equipmentTemplates.name)),
  ]);

  const siteMap = new Map(allSites.map((s) => [s.id, s.name]));
  const rows = allEq.map((e) => ({
    ...e,
    siteName: siteMap.get(e.siteId) ?? "?",
    ports: allPorts.filter((p) => p.equipmentId === e.id),
  }));

  return (
    <EquipmentClient
      initialEquipment={rows}
      sites={allSites.map((s) => ({ id: s.id, name: s.name }))}
      templates={allTemplates}
    />
  );
}
