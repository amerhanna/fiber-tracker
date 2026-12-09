import "dotenv/config";
import { eq, and } from "drizzle-orm";
import { db, pool } from "./index";
import {
  users,
  clusters,
  sites,
  equipment,
  equipmentPorts,
  cables,
  cableStrands,
  spliceBoxes,
  splices,
  connections,
} from "./schema";
import { hashPassword } from "../lib/auth";
import { guessFiberColorHex } from "../lib/colors";
import { ensureDefaultTemplates } from "./default-templates";

async function ensureUser(username: string, password: string, displayName: string) {
  const existing = await db
    .select()
    .from(users)
    .where(eq(users.username, username))
    .limit(1);
  if (existing.length > 0) return existing[0];
  const [res] = await db.insert(users).values({
    username,
    passwordHash: hashPassword(password),
    displayName,
  });
  const [created] = await db
    .select()
    .from(users)
    .where(eq(users.id, res.insertId));
  return created;
}

async function ensureCluster(name: string, notes?: string) {
  const existing = await db
    .select()
    .from(clusters)
    .where(eq(clusters.name, name))
    .limit(1);
  if (existing.length > 0) return existing[0];
  const [res] = await db.insert(clusters).values({ name, notes });
  const [created] = await db
    .select()
    .from(clusters)
    .where(eq(clusters.id, res.insertId));
  return created;
}

async function ensureSite(
  clusterId: number,
  name: string,
  address?: string,
  notes?: string
) {
  const existing = await db
    .select()
    .from(sites)
    .where(eq(sites.name, name))
    .limit(1);
  if (existing.length > 0) return existing[0];
  const [res] = await db
    .insert(sites)
    .values({ clusterId, name, address, notes });
  const [created] = await db
    .select()
    .from(sites)
    .where(eq(sites.id, res.insertId));
  return created;
}

async function ensureCable(
  name: string,
  category: "fiber" | "pigtail" | "ethernet" | "other",
  siteAId: number,
  siteBId: number | null,
  strandLabels: string[],
  notes?: string
) {
  let [cable] = await db
    .select()
    .from(cables)
    .where(eq(cables.name, name))
    .limit(1);

  if (!cable) {
    const [res] = await db.insert(cables).values({
      name,
      category,
      siteAId,
      siteBId,
      notes,
    });
    [cable] = await db
      .select()
      .from(cables)
      .where(eq(cables.id, res.insertId));
  }

  const strandMap: Record<string, typeof cableStrands.$inferSelect> = {};
  for (let i = 0; i < strandLabels.length; i++) {
    const label = strandLabels[i];
    let [strand] = await db
      .select()
      .from(cableStrands)
      .where(
        and(eq(cableStrands.cableId, cable.id), eq(cableStrands.label, label))
      )
      .limit(1);
    if (!strand) {
      const [res] = await db.insert(cableStrands).values({
        cableId: cable.id,
        label,
        colorHex: guessFiberColorHex(label),
        sortOrder: i + 1,
      });
      [strand] = await db
        .select()
        .from(cableStrands)
        .where(eq(cableStrands.id, res.insertId));
    }
    strandMap[label] = strand;
  }

  return { cable, strands: strandMap };
}

async function ensureEquipment(
  siteId: number,
  name: string,
  type:
    | "switch"
    | "media_converter"
    | "router"
    | "olt"
    | "ont"
    | "patch_panel"
    | "consumer_device"
    | "other",
  portDefs: Array<{ name: string; portType: "fiber" | "ethernet" | "sfp" | "other" }>,
  notes?: string
) {
  let [eqRow] = await db
    .select()
    .from(equipment)
    .where(and(eq(equipment.siteId, siteId), eq(equipment.name, name)))
    .limit(1);
  if (!eqRow) {
    const [res] = await db.insert(equipment).values({
      siteId,
      name,
      type,
      notes,
    });
    [eqRow] = await db
      .select()
      .from(equipment)
      .where(eq(equipment.id, res.insertId));
  }

  const portMap: Record<string, typeof equipmentPorts.$inferSelect> = {};
  for (let i = 0; i < portDefs.length; i++) {
    const p = portDefs[i];
    let [port] = await db
      .select()
      .from(equipmentPorts)
      .where(
        and(
          eq(equipmentPorts.equipmentId, eqRow.id),
          eq(equipmentPorts.name, p.name)
        )
      )
      .limit(1);
    if (!port) {
      const [res] = await db.insert(equipmentPorts).values({
        equipmentId: eqRow.id,
        name: p.name,
        portType: p.portType,
        sortOrder: i + 1,
      });
      [port] = await db
        .select()
        .from(equipmentPorts)
        .where(eq(equipmentPorts.id, res.insertId));
    }
    portMap[p.name] = port;
  }

  return { equipment: eqRow, ports: portMap };
}

async function ensureSpliceBox(siteId: number, name: string, notes?: string) {
  const [existing] = await db
    .select()
    .from(spliceBoxes)
    .where(and(eq(spliceBoxes.siteId, siteId), eq(spliceBoxes.name, name)))
    .limit(1);
  if (existing) return existing;
  const [res] = await db.insert(spliceBoxes).values({ siteId, name, notes });
  const [created] = await db
    .select()
    .from(spliceBoxes)
    .where(eq(spliceBoxes.id, res.insertId));
  return created;
}

async function ensureSplice(
  spliceBoxId: number,
  strandAId: number,
  strandBId: number,
  tray?: string
) {
  const existing = await db
    .select()
    .from(splices)
    .where(eq(splices.spliceBoxId, spliceBoxId));
  const found = existing.find(
    (s) =>
      (s.strandAId === strandAId && s.strandBId === strandBId) ||
      (s.strandAId === strandBId && s.strandBId === strandAId)
  );
  if (found) return found;
  await db.insert(splices).values({ spliceBoxId, strandAId, strandBId, tray });
}

async function main() {
  await ensureUser("admin", "admin123", "Network Operator");
  await ensureDefaultTemplates();

  const defaultCluster = await ensureCluster(
    "Default Cluster",
    "Initial network cluster"
  );

  const site3Root = await ensureSite(
    defaultCluster.id,
    "3-root",
    "Building 3 Rooftop",
    "Main distribution hub"
  );
  const site2Roof = await ensureSite(
    defaultCluster.id,
    "2-roof",
    "Building 2 Rooftop"
  );
  const site5Roof = await ensureSite(
    defaultCluster.id,
    "5-roof",
    "Building 5 Rooftop"
  );
  const site3Office = await ensureSite(
    defaultCluster.id,
    "3-office",
    "Building 3 Ground Office"
  );

  const cableA = await ensureCable(
    "A",
    "fiber",
    site3Root.id,
    site2Roof.id,
    ["red", "yellow", "blue", "green", "white"],
    "Trunk to 2-roof"
  );
  const cableB = await ensureCable(
    "B",
    "fiber",
    site3Root.id,
    site5Roof.id,
    ["red", "black", "blue", "yellow"],
    "Trunk to 5-roof"
  );
  const cableC = await ensureCable(
    "C",
    "fiber",
    site3Root.id,
    site3Office.id,
    ["yellow", "blue", "red", "green"],
    "Drop to 3-office"
  );
  const pigtail1 = await ensureCable(
    "pigtail",
    "pigtail",
    site3Root.id,
    site3Root.id,
    ["pigtail"],
    "SC/APC pigtail inside 3-root"
  );

  const sb1 = await ensureSpliceBox(
    site3Root.id,
    "splicebox1",
    "Main outdoor closure on 3-root"
  );

  await ensureSplice(sb1.id, cableA.strands.red.id, cableB.strands.red.id, "1");
  await ensureSplice(
    sb1.id,
    cableA.strands.yellow.id,
    cableC.strands.yellow.id,
    "1"
  );
  await ensureSplice(
    sb1.id,
    cableA.strands.blue.id,
    cableC.strands.blue.id,
    "1"
  );
  await ensureSplice(
    sb1.id,
    cableA.strands.green.id,
    cableB.strands.black.id,
    "1"
  );
  await ensureSplice(
    sb1.id,
    cableA.strands.white.id,
    pigtail1.strands.pigtail.id,
    "1"
  );

  const fmc = await ensureEquipment(
    site3Root.id,
    "fiber media converter",
    "media_converter",
    [
      { name: "fiber1", portType: "fiber" },
      { name: "eth1", portType: "ethernet" },
    ],
    "1G BiDi media converter"
  );

  const sw1 = await ensureEquipment(
    site3Root.id,
    "switch1",
    "switch",
    [
      { name: "port1", portType: "ethernet" },
      { name: "port2", portType: "ethernet" },
      { name: "port3", portType: "ethernet" },
      { name: "port4", portType: "ethernet" },
      { name: "port5", portType: "ethernet" },
    ],
    "5-port distribution switch"
  );

  const existingConns = await db
    .select()
    .from(connections)
    .where(eq(connections.siteId, site3Root.id));

  const hasPortConn = (portId: number) =>
    existingConns.some((c) => c.portAId === portId || c.portBId === portId);

  if (!hasPortConn(fmc.ports.fiber1.id)) {
    await db.insert(connections).values({
      siteId: site3Root.id,
      portAId: fmc.ports.fiber1.id,
      kind: "strand",
      strandId: pigtail1.strands.pigtail.id,
      label: "Pigtail to splicebox1",
    });
  }

  if (!hasPortConn(fmc.ports.eth1.id) && !hasPortConn(sw1.ports.port5.id)) {
    await db.insert(connections).values({
      siteId: site3Root.id,
      portAId: fmc.ports.eth1.id,
      kind: "port",
      portBId: sw1.ports.port5.id,
      label: "Cat6 uplink patch",
    });
  }

  for (const pname of ["port1", "port2", "port3", "port4"]) {
    const port = sw1.ports[pname];
    if (!hasPortConn(port.id)) {
      await db.insert(connections).values({
        siteId: site3Root.id,
        portAId: port.id,
        kind: "external",
        externalText: "to consumer devices",
      });
    }
  }

  console.log("Seed completed successfully (3-root topology + admin user).");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
