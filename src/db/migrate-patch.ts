import "dotenv/config";
import { and, eq } from "drizzle-orm";
import mysql from "mysql2/promise";
import { db, pool } from "./index";
import { cables, cableStrands, connections, equipment, equipmentPorts, sites, spliceBoxes, splices } from "./schema";
import { guessFiberColorHex } from "../lib/colors";

export async function ensureSiteRow(
  clusterId: number,
  name: string,
  address: string,
  notes: string,
  mapX: number,
  mapY: number
) {
  const [existing] = await db.select().from(sites).where(eq(sites.name, name)).limit(1);
  if (existing) return existing;
  const [res] = await db.insert(sites).values({ clusterId, name, address, notes, mapX, mapY });
  const [created] = await db.select().from(sites).where(eq(sites.id, res.insertId));
  return created;
}

export async function ensureCableRow(
  name: string,
  category: "fiber" | "fiber_patch" | "pigtail" | "ethernet" | "other",
  siteAId: number,
  siteBId: number | null,
  strandLabels: string[],
  notes?: string
) {
  let [cable] = await db
    .select()
    .from(cables)
    .where(and(eq(cables.siteAId, siteAId), eq(cables.name, name)))
    .limit(1);
  if (!cable) {
    const [res] = await db.insert(cables).values({ name, category, siteAId, siteBId, notes });
    [cable] = await db.select().from(cables).where(eq(cables.id, res.insertId));
  }

  const strandMap: Record<string, typeof cableStrands.$inferSelect> = {};
  if (category === "pigtail") {
    // Pigtails have 1 strand whose label may later be synced to its spliced peer
    let [existingStrand] = await db.select().from(cableStrands).where(eq(cableStrands.cableId, cable.id)).limit(1);
    if (!existingStrand) {
      const label = strandLabels[0] ?? name;
      const [res] = await db.insert(cableStrands).values({
        cableId: cable.id,
        label,
        colorHex: "#e2e8f0",
        sortOrder: 1,
      });
      [existingStrand] = await db.select().from(cableStrands).where(eq(cableStrands.id, res.insertId));
    }
    strandMap[strandLabels[0] ?? name] = existingStrand;
  } else {
    for (let i = 0; i < strandLabels.length; i++) {
      const label = strandLabels[i];
      let [strand] = await db
        .select()
        .from(cableStrands)
        .where(and(eq(cableStrands.cableId, cable.id), eq(cableStrands.label, label)))
        .limit(1);
      if (!strand) {
        const [res] = await db.insert(cableStrands).values({
          cableId: cable.id,
          label,
          colorHex: guessFiberColorHex(label),
          sortOrder: i + 1,
        });
        [strand] = await db.select().from(cableStrands).where(eq(cableStrands.id, res.insertId));
      }
      strandMap[label] = strand;
    }
  }

  return { cable, strands: strandMap };
}

export async function ensureEquipmentRow(
  siteId: number,
  name: string,
  type: "switch" | "media_converter" | "router" | "olt" | "ont" | "splitter" | "patch_panel" | "consumer_device" | "other",
  model: string | null,
  portDefs: Array<{
    name: string;
    portType: "fiber" | "direct_fiber" | "fiber_pair" | "ethernet" | "sfp" | "other";
    colorHex?: string;
  }>,
  notes?: string
) {
  let [eqRow] = await db
    .select()
    .from(equipment)
    .where(and(eq(equipment.siteId, siteId), eq(equipment.name, name)))
    .limit(1);
  if (!eqRow) {
    const [res] = await db.insert(equipment).values({ siteId, name, type, model, notes });
    [eqRow] = await db.select().from(equipment).where(eq(equipment.id, res.insertId));
  }

  const portMap: Record<string, typeof equipmentPorts.$inferSelect> = {};
  for (let i = 0; i < portDefs.length; i++) {
    const p = portDefs[i];
    let [port] = await db
      .select()
      .from(equipmentPorts)
      .where(and(eq(equipmentPorts.equipmentId, eqRow.id), eq(equipmentPorts.name, p.name)))
      .limit(1);
    if (!port) {
      const [res] = await db.insert(equipmentPorts).values({
        equipmentId: eqRow.id,
        name: p.name,
        portType: p.portType,
        colorHex: p.colorHex ?? null,
        sortOrder: i + 1,
      });
      [port] = await db.select().from(equipmentPorts).where(eq(equipmentPorts.id, res.insertId));
    }
    portMap[p.name] = port;
  }

  return { equipment: eqRow, ports: portMap };
}

export async function ensureSpliceBoxRow(siteId: number, name: string, notes?: string) {
  const [existing] = await db
    .select()
    .from(spliceBoxes)
    .where(and(eq(spliceBoxes.siteId, siteId), eq(spliceBoxes.name, name)))
    .limit(1);
  if (existing) return existing;
  const [res] = await db.insert(spliceBoxes).values({ siteId, name, notes });
  const [created] = await db.select().from(spliceBoxes).where(eq(spliceBoxes.id, res.insertId));
  return created;
}

export async function ensureSpliceAndSync(
  spliceBoxId: number,
  pigtailStrand: typeof cableStrands.$inferSelect,
  trunkCableName: string,
  trunkStrand: typeof cableStrands.$inferSelect,
  tray: string
) {
  const existing = await db.select().from(splices).where(eq(splices.spliceBoxId, spliceBoxId));
  const found = existing.find(
    (s) =>
      (s.strandAId === pigtailStrand.id && s.strandBId === trunkStrand.id) ||
      (s.strandAId === trunkStrand.id && s.strandBId === pigtailStrand.id)
  );
  if (!found) {
    await db.insert(splices).values({
      spliceBoxId,
      strandAId: pigtailStrand.id,
      strandBId: trunkStrand.id,
      tray,
    });
  }
  await db
    .update(cableStrands)
    .set({
      label: `${trunkCableName}-${trunkStrand.label}`,
      colorHex: trunkStrand.colorHex,
    })
    .where(eq(cableStrands.id, pigtailStrand.id));
}

export async function ensureConn(
  values: typeof connections.$inferInsert,
  existingConns: Array<typeof connections.$inferSelect>
) {
  const hasPortConn = (portId: number) =>
    existingConns.some((connection) => connection.portAId === portId || connection.portBId === portId);

  if (hasPortConn(values.portAId)) return;
  if (values.kind === "port" && values.portBId && hasPortConn(values.portBId)) {
    return;
  }
  await db.insert(connections).values(values);
  existingConns.push({
    id: -1,
    siteId: values.siteId,
    portAId: values.portAId,
    kind: values.kind,
    strandId: values.strandId ?? null,
    cableId: values.cableId ?? null,
    portBId: values.portBId ?? null,
    externalText: values.externalText ?? null,
    label: values.label ?? null,
    createdAt: new Date(),
  });
}

async function main() {
  const urlStr = process.env.DATABASE_URL ?? "mysql://root:root@localhost:3306/fiber_tracker?allowPublicKeyRetrieval=true";

  const conn = await mysql.createConnection({
    uri: urlStr,
    allowPublicKeyRetrieval: true,
  } as mysql.ConnectionOptions);

  try {
    console.log("Starting non-destructive schema migration & template seeding...");

    // make checks for the changes in the schema and apply them if necessary
    // This is a placeholder for actual migration logic, which would typically involve checking the current schema version and applying any necessary migrations.

    // conn.query("SHOW TABLES LIKE 'sites'"); // Example query to check for a table
    // conn.query("SHOW COLUMNS FROM `sites` LIKE 'mapX'"); // Example query to check for a column

    console.log("Non-destructive schema migration & template seeding completed.");
  } finally {
    await conn.end();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
