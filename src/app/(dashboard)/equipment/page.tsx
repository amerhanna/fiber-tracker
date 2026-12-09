import { asc } from "drizzle-orm";
import { db } from "@/db";
import { equipmentTemplates, sites } from "@/db/schema";
import { loadEquipmentInventory } from "@/lib/topology-db";
import { EquipmentClient } from "@/components/EquipmentClient";

export const dynamic = "force-dynamic";

export default async function EquipmentPage({
  searchParams,
}: {
  searchParams: Promise<{ eq?: string }>;
}) {
  const sp = await searchParams;
  const parsedEq = sp.eq ? Number(sp.eq) : null;
  const initialHighlightEqId =
    parsedEq && Number.isInteger(parsedEq) && parsedEq > 0 ? parsedEq : null;

  const [allSites, rows, allTemplates] = await Promise.all([
    db.select().from(sites).orderBy(asc(sites.name)),
    loadEquipmentInventory(),
    db.select().from(equipmentTemplates).orderBy(asc(equipmentTemplates.name)),
  ]);

  return (
    <EquipmentClient
      initialEquipment={rows}
      sites={allSites.map((s) => ({ id: s.id, name: s.name }))}
      templates={allTemplates}
      initialHighlightEqId={initialHighlightEqId}
    />
  );
}
