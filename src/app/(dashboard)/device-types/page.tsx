import { asc } from "drizzle-orm";
import { db } from "@/db";
import { equipmentTemplates } from "@/db/schema";
import { DeviceTypesClient } from "@/components/DeviceTypesClient";

export const dynamic = "force-dynamic";

export default async function DeviceTypesPage() {
  const templates = await db
    .select()
    .from(equipmentTemplates)
    .orderBy(asc(equipmentTemplates.name));

  return <DeviceTypesClient initialTemplates={templates} />;
}
