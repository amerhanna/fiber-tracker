import "dotenv/config";
import { and, eq, inArray } from "drizzle-orm";
import mysql from "mysql2/promise";
import { db, pool } from "./index";
import {
  cables,
  cableStrands,
  clusters,
  connections,
  equipment,
  equipmentPorts,
  sites,
  spliceBoxes,
  splices,
} from "./schema";
import { guessFiberColorHex } from "../lib/colors";
import { ensureDefaultTemplates } from "./default-templates";

async function ensureSplitterTestCluster() {
  let [cluster] = await db
    .select()
    .from(clusters)
    .where(eq(clusters.name, "Splitter Test Cluster"))
    .limit(1);
  if (!cluster) {
    const [res] = await db.insert(clusters).values({
      name: "Splitter Test Cluster",
      notes: "Test cluster with cascaded optical splitters, patch cords, and splices",
    });
    [cluster] = await db
      .select()
      .from(clusters)
      .where(eq(clusters.id, res.insertId));
  }

  async function ensureSiteRow(
    name: string,
    address: string,
    notes: string,
    mapX: number,
    mapY: number
  ) {
    const [existing] = await db
      .select()
      .from(sites)
      .where(eq(sites.name, name))
      .limit(1);
    if (existing) return existing;
    const [res] = await db
      .insert(sites)
      .values({ clusterId: cluster.id, name, address, notes, mapX, mapY });
    const [created] = await db
      .select()
      .from(sites)
      .where(eq(sites.id, res.insertId));
    return created;
  }

  async function ensureCableRow(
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
      const [res] = await db
        .insert(cables)
        .values({ name, category, siteAId, siteBId, notes });
      [cable] = await db
        .select()
        .from(cables)
        .where(eq(cables.id, res.insertId));
    }

    const strandMap: Record<string, typeof cableStrands.$inferSelect> = {};
    if (category === "pigtail") {
      // Pigtails have 1 strand whose label may later be synced to its spliced peer
      let [existingStrand] = await db
        .select()
        .from(cableStrands)
        .where(eq(cableStrands.cableId, cable.id))
        .limit(1);
      if (!existingStrand) {
        const label = strandLabels[0] ?? name;
        const [res] = await db.insert(cableStrands).values({
          cableId: cable.id,
          label,
          colorHex: "#e2e8f0",
          sortOrder: 1,
        });
        [existingStrand] = await db
          .select()
          .from(cableStrands)
          .where(eq(cableStrands.id, res.insertId));
      }
      strandMap[strandLabels[0] ?? name] = existingStrand;
    } else {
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
    }

    return { cable, strands: strandMap };
  }

  async function ensureEquipmentRow(
    siteId: number,
    name: string,
    type:
      | "switch"
      | "media_converter"
      | "router"
      | "olt"
      | "ont"
      | "splitter"
      | "patch_panel"
      | "consumer_device"
      | "other",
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
      const [res] = await db
        .insert(equipment)
        .values({ siteId, name, type, model, notes });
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
          colorHex: p.colorHex ?? null,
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

  async function ensureSpliceBoxRow(siteId: number, name: string, notes?: string) {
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

  async function ensureSpliceAndSync(
    spliceBoxId: number,
    pigtailStrand: typeof cableStrands.$inferSelect,
    trunkCableName: string,
    trunkStrand: typeof cableStrands.$inferSelect,
    tray: string
  ) {
    const existing = await db
      .select()
      .from(splices)
      .where(eq(splices.spliceBoxId, spliceBoxId));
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

  // Sites in Splitter Test Cluster
  const hubSite = await ensureSiteRow(
    "splitter-hub",
    "Test Lab Rack A",
    "Primary distribution hub with cascaded 1x4 splitters",
    240,
    180
  );
  const feederSite = await ensureSiteRow(
    "splitter-olt-pop",
    "Test Lab OLT POP",
    "Upstream OLT POP feeding splitter-hub",
    80,
    180
  );
  const edgeSite = await ensureSiteRow(
    "splitter-edge-b",
    "Test Lab Building B",
    "Downstream building fed via spliced splitter outputs",
    440,
    180
  );

  // Inter-site fiber trunks
  const trunkFeeder = await ensureCableRow(
    "SPL-FEED-1",
    "fiber",
    feederSite.id,
    hubSite.id,
    ["blue", "orange", "green", "brown"],
    "Feeder trunk from OLT POP to splitter-hub"
  );
  const trunkEdge = await ensureCableRow(
    "SPL-DROP-1",
    "fiber",
    hubSite.id,
    edgeSite.id,
    ["blue", "orange", "green", "brown"],
    "Distribution trunk from splitter-hub to splitter-edge-b"
  );

  // Upstream OLT POP setup
  const olt = await ensureEquipmentRow(
    feederSite.id,
    "test-olt-1",
    "olt",
    "GPON OLT 4-Port",
    [
      { name: "pon1", portType: "sfp", colorHex: "#2563eb" },
      { name: "uplink1", portType: "sfp", colorHex: "#64748b" },
    ],
    "Test GPON OLT"
  );
  const ptOlt = await ensureCableRow(
    "pt-olt-1",
    "pigtail",
    feederSite.id,
    feederSite.id,
    ["pt-olt-1"],
    "OLT PON1 pigtail"
  );
  const oltBox = await ensureSpliceBoxRow(
    feederSite.id,
    "olt-splicebox",
    "OLT POP splice enclosure"
  );
  await ensureSpliceAndSync(
    oltBox.id,
    ptOlt.strands["pt-olt-1"],
    "SPL-FEED-1",
    trunkFeeder.strands.blue,
    "1"
  );

  // Splitter-hub: pigtail -> splitter-1 -> outputs (patch->equipment, pigtail->splice, patch->splitter-2 -> outputs)
  const hubBox = await ensureSpliceBoxRow(
    hubSite.id,
    "hub-splicebox",
    "Hub splitter enclosure"
  );
  const ptSplitter1In = await ensureCableRow(
    "pt-spl1-in",
    "pigtail",
    hubSite.id,
    hubSite.id,
    ["pt-spl1-in"],
    "Feeder pigtail into splitter-1 input"
  );
  await ensureSpliceAndSync(
    hubBox.id,
    ptSplitter1In.strands["pt-spl1-in"],
    "SPL-FEED-1",
    trunkFeeder.strands.blue,
    "1"
  );

  const splitterPortDefs = [
    { name: "in", portType: "direct_fiber" as const, colorHex: "#2563eb" },
    { name: "out1", portType: "direct_fiber" as const, colorHex: "#16a34a" },
    { name: "out2", portType: "direct_fiber" as const, colorHex: "#16a34a" },
    { name: "out3", portType: "direct_fiber" as const, colorHex: "#16a34a" },
    { name: "out4", portType: "direct_fiber" as const, colorHex: "#16a34a" },
  ];

  const splitter1 = await ensureEquipmentRow(
    hubSite.id,
    "splitter-1",
    "splitter",
    "1x4 PLC",
    splitterPortDefs,
    "Primary 1:4 optical splitter"
  );
  const splitter2 = await ensureEquipmentRow(
    hubSite.id,
    "splitter-2",
    "splitter",
    "1x4 PLC",
    splitterPortDefs,
    "Secondary cascaded 1:4 optical splitter"
  );

  // Patch cords & local equipment at splitter-hub
  const patchS1Out1 = await ensureCableRow(
    "patch-s1-ont1",
    "fiber_patch",
    hubSite.id,
    hubSite.id,
    [],
    "Patch cord from splitter-1 out1 to hub-ont-1"
  );
  const hubOnt1 = await ensureEquipmentRow(
    hubSite.id,
    "hub-ont-1",
    "ont",
    "D-Link ONU",
    [
      { name: "fiber1", portType: "direct_fiber", colorHex: "#16a34a" },
      { name: "eth1", portType: "ethernet", colorHex: "#eab308" },
    ],
    "Local hub test ONU"
  );

  const ptS1Out2 = await ensureCableRow(
    "pt-spl1-out2",
    "pigtail",
    hubSite.id,
    hubSite.id,
    ["pt-spl1-out2"],
    "Splitter-1 out2 pigtail spliced to SPL-DROP-1 orange"
  );
  await ensureSpliceAndSync(
    hubBox.id,
    ptS1Out2.strands["pt-spl1-out2"],
    "SPL-DROP-1",
    trunkEdge.strands.orange,
    "1"
  );

  const patchS1ToS2 = await ensureCableRow(
    "patch-s1-to-s2",
    "fiber_patch",
    hubSite.id,
    hubSite.id,
    [],
    "Cascade patch cord from splitter-1 out3 to splitter-2 in"
  );

  const patchS2Out1 = await ensureCableRow(
    "patch-s2-mc1",
    "fiber_patch",
    hubSite.id,
    hubSite.id,
    [],
    "Patch cord from splitter-2 out1 to hub-mc-1"
  );
  const hubMc1 = await ensureEquipmentRow(
    hubSite.id,
    "hub-mc-1",
    "media_converter",
    "1G BiDi MC",
    [
      { name: "fiber1", portType: "fiber", colorHex: "#2563eb" },
      { name: "eth1", portType: "ethernet", colorHex: "#eab308" },
    ],
    "Hub media converter on cascaded splitter"
  );
  const hubSw1 = await ensureEquipmentRow(
    hubSite.id,
    "hub-sw-1",
    "switch",
    "8-Port Access Switch",
    [
      { name: "uplink", portType: "ethernet", colorHex: "#eab308" },
      { name: "port1", portType: "ethernet" },
    ],
    "Access switch fed by hub-mc-1"
  );

  const ptS2Out2 = await ensureCableRow(
    "pt-spl2-out2",
    "pigtail",
    hubSite.id,
    hubSite.id,
    ["pt-spl2-out2"],
    "Splitter-2 out2 pigtail spliced to SPL-DROP-1 green"
  );
  await ensureSpliceAndSync(
    hubBox.id,
    ptS2Out2.strands["pt-spl2-out2"],
    "SPL-DROP-1",
    trunkEdge.strands.green,
    "2"
  );

  // Downstream Building B (splitter-edge-b)
  const edgeBox = await ensureSpliceBoxRow(
    edgeSite.id,
    "edge-b-splicebox",
    "Building B splice box"
  );
  const ptEdge1 = await ensureCableRow(
    "pt-edge-b1",
    "pigtail",
    edgeSite.id,
    edgeSite.id,
    ["pt-edge-b1"],
    "Drop pigtail to edge-ont-1"
  );
  const ptEdge2 = await ensureCableRow(
    "pt-edge-b2",
    "pigtail",
    edgeSite.id,
    edgeSite.id,
    ["pt-edge-b2"],
    "Drop pigtail to edge-ont-2"
  );
  await ensureSpliceAndSync(
    edgeBox.id,
    ptEdge1.strands["pt-edge-b1"],
    "SPL-DROP-1",
    trunkEdge.strands.orange,
    "1"
  );
  await ensureSpliceAndSync(
    edgeBox.id,
    ptEdge2.strands["pt-edge-b2"],
    "SPL-DROP-1",
    trunkEdge.strands.green,
    "1"
  );

  const edgeOnt1 = await ensureEquipmentRow(
    edgeSite.id,
    "edge-ont-1",
    "ont",
    "D-Link ONU",
    [
      { name: "fiber1", portType: "direct_fiber", colorHex: "#16a34a" },
      { name: "eth1", portType: "ethernet", colorHex: "#eab308" },
    ]
  );
  const edgeOnt2 = await ensureEquipmentRow(
    edgeSite.id,
    "edge-ont-2",
    "ont",
    "D-Link ONU",
    [
      { name: "fiber1", portType: "direct_fiber", colorHex: "#16a34a" },
      { name: "eth1", portType: "ethernet", colorHex: "#eab308" },
    ]
  );

  // Idempotent port connection helper
  const allSiteIds = [feederSite.id, hubSite.id, edgeSite.id];
  const existingConns = await db
    .select()
    .from(connections)
    .where(inArray(connections.siteId, allSiteIds));
  const hasPortConn = (portId: number) =>
    existingConns.some((c) => c.portAId === portId || c.portBId === portId);

  async function ensureConn(values: typeof connections.$inferInsert) {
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

  // OLT -> pigtail
  await ensureConn({
    siteId: feederSite.id,
    portAId: olt.ports.pon1.id,
    kind: "strand",
    strandId: ptOlt.strands["pt-olt-1"].id,
    label: "PON1 feeder",
  });

  // Hub: pigtail -> splitter-1 in
  await ensureConn({
    siteId: hubSite.id,
    portAId: splitter1.ports.in.id,
    kind: "strand",
    strandId: ptSplitter1In.strands["pt-spl1-in"].id,
    label: "Feeder input",
  });

  // Splitter-1 out1 -> patch cord -> hub-ont-1
  await ensureConn({
    siteId: hubSite.id,
    portAId: splitter1.ports.out1.id,
    kind: "cable",
    cableId: patchS1Out1.cable.id,
    label: "To hub-ont-1",
  });
  await ensureConn({
    siteId: hubSite.id,
    portAId: hubOnt1.ports.fiber1.id,
    kind: "cable",
    cableId: patchS1Out1.cable.id,
    label: "From splitter-1 out1",
  });

  // Splitter-1 out2 -> pigtail (spliced to SPL-DROP-1 orange)
  await ensureConn({
    siteId: hubSite.id,
    portAId: splitter1.ports.out2.id,
    kind: "strand",
    strandId: ptS1Out2.strands["pt-spl1-out2"].id,
    label: "Spliced drop 1",
  });

  // Splitter-1 out3 -> patch cord -> splitter-2 in
  await ensureConn({
    siteId: hubSite.id,
    portAId: splitter1.ports.out3.id,
    kind: "cable",
    cableId: patchS1ToS2.cable.id,
    label: "Cascade to splitter-2",
  });
  await ensureConn({
    siteId: hubSite.id,
    portAId: splitter2.ports.in.id,
    kind: "cable",
    cableId: patchS1ToS2.cable.id,
    label: "From splitter-1 out3",
  });

  // Splitter-2 out1 -> patch cord -> hub-mc-1 -> hub-sw-1
  await ensureConn({
    siteId: hubSite.id,
    portAId: splitter2.ports.out1.id,
    kind: "cable",
    cableId: patchS2Out1.cable.id,
    label: "To hub-mc-1",
  });
  await ensureConn({
    siteId: hubSite.id,
    portAId: hubMc1.ports.fiber1.id,
    kind: "cable",
    cableId: patchS2Out1.cable.id,
    label: "From splitter-2 out1",
  });
  await ensureConn({
    siteId: hubSite.id,
    portAId: hubMc1.ports.eth1.id,
    kind: "port",
    portBId: hubSw1.ports.uplink.id,
    label: "Ethernet uplink",
  });

  // Splitter-2 out2 -> pigtail (spliced to SPL-DROP-1 green)
  await ensureConn({
    siteId: hubSite.id,
    portAId: splitter2.ports.out2.id,
    kind: "strand",
    strandId: ptS2Out2.strands["pt-spl2-out2"].id,
    label: "Spliced drop 2",
  });

  // Edge Building B connections
  await ensureConn({
    siteId: edgeSite.id,
    portAId: edgeOnt1.ports.fiber1.id,
    kind: "strand",
    strandId: ptEdge1.strands["pt-edge-b1"].id,
    label: "Drop from splitter-1",
  });
  await ensureConn({
    siteId: edgeSite.id,
    portAId: edgeOnt2.ports.fiber1.id,
    kind: "strand",
    strandId: ptEdge2.strands["pt-edge-b2"].id,
    label: "Drop from splitter-2",
  });
}

async function main() {
  const urlStr =
    process.env.DATABASE_URL ??
    "mysql://root:root@localhost:3306/fiber_tracker?allowPublicKeyRetrieval=true";

  const conn = await mysql.createConnection({
    uri: urlStr,
    allowPublicKeyRetrieval: true,
  } as mysql.ConnectionOptions);

  try {
    // 1. Non-destructive ENUM expansions
    await conn.query(
      "ALTER TABLE `cables` MODIFY COLUMN `category` enum('fiber','fiber_patch','pigtail','ethernet','other') NOT NULL DEFAULT 'fiber'"
    );
    await conn.query(
      "ALTER TABLE `equipment` MODIFY COLUMN `type` enum('switch','media_converter','router','olt','ont','splitter','patch_panel','consumer_device','other') NOT NULL DEFAULT 'other'"
    );
    await conn.query(
      "ALTER TABLE `equipment_ports` MODIFY COLUMN `port_type` enum('fiber','direct_fiber','fiber_pair','ethernet','sfp','other') NOT NULL DEFAULT 'ethernet'"
    );
    await conn.query(
      "ALTER TABLE `connections` MODIFY COLUMN `kind` enum('strand','cable','port','external') NOT NULL"
    );

    // 2. Create equipment_templates table if missing
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`equipment_templates\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`name\` varchar(128) NOT NULL,
        \`type\` enum('switch','media_converter','router','olt','ont','splitter','patch_panel','consumer_device','other') NOT NULL DEFAULT 'other',
        \`model\` varchar(128) NULL,
        \`default_ports\` json NOT NULL,
        \`notes\` text NULL,
        \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`equipment_templates_name_idx\` (\`name\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // 3. Add connections.cable_id column + FK if missing
    const [cols] = await conn.query<mysql.RowDataPacket[]>(
      "SHOW COLUMNS FROM `connections` LIKE 'cable_id'"
    );
    if (cols.length === 0) {
      await conn.query(
        "ALTER TABLE `connections` ADD COLUMN `cable_id` int NULL AFTER `strand_id`"
      );
      await conn.query(
        "ALTER TABLE `connections` ADD CONSTRAINT `connections_cable_id_cables_id_fk` FOREIGN KEY (`cable_id`) REFERENCES `cables`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION"
      );
    }

    // 4. Create clusters table & add sites.cluster_id / map_x / map_y if missing
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`clusters\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`name\` varchar(128) NOT NULL,
        \`notes\` text NULL,
        \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`clusters_name_idx\` (\`name\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const [clusterRows] = await conn.query<mysql.RowDataPacket[]>(
      "SELECT `id` FROM `clusters` ORDER BY `id` ASC LIMIT 1"
    );
    let defaultClusterId: number;
    if (clusterRows.length > 0) {
      defaultClusterId = Number(clusterRows[0].id);
    } else {
      const [ins] = await conn.query<mysql.ResultSetHeader>(
        "INSERT INTO `clusters` (`name`, `notes`) VALUES ('Default Cluster', 'Initial network cluster')"
      );
      defaultClusterId = ins.insertId;
    }

    const [siteClusterCols] = await conn.query<mysql.RowDataPacket[]>(
      "SHOW COLUMNS FROM `sites` LIKE 'cluster_id'"
    );
    if (siteClusterCols.length === 0) {
      await conn.query(
        "ALTER TABLE `sites` ADD COLUMN `cluster_id` int NULL AFTER `id`"
      );
      await conn.query(
        "UPDATE `sites` SET `cluster_id` = ? WHERE `cluster_id` IS NULL",
        [defaultClusterId]
      );
      await conn.query(
        "ALTER TABLE `sites` MODIFY COLUMN `cluster_id` int NOT NULL"
      );
      await conn.query(
        "ALTER TABLE `sites` ADD CONSTRAINT `sites_cluster_id_clusters_id_fk` FOREIGN KEY (`cluster_id`) REFERENCES `clusters`(`id`) ON DELETE RESTRICT ON UPDATE NO ACTION"
      );
    } else {
      await conn.query(
        "UPDATE `sites` SET `cluster_id` = ? WHERE `cluster_id` IS NULL",
        [defaultClusterId]
      );
    }

    const [mapXCols] = await conn.query<mysql.RowDataPacket[]>(
      "SHOW COLUMNS FROM `sites` LIKE 'map_x'"
    );
    if (mapXCols.length === 0) {
      await conn.query(
        "ALTER TABLE `sites` ADD COLUMN `map_x` int NULL AFTER `notes`"
      );
    }
    const [mapYCols] = await conn.query<mysql.RowDataPacket[]>(
      "SHOW COLUMNS FROM `sites` LIKE 'map_y'"
    );
    if (mapYCols.length === 0) {
      await conn.query(
        "ALTER TABLE `sites` ADD COLUMN `map_y` int NULL AFTER `map_x`"
      );
    }

    // 5. Scope cable name unique index to (site_a_id, name) so pigtail names can repeat across sites
    const [cableSiteNameIdx] = await conn.query<mysql.RowDataPacket[]>(
      "SHOW INDEX FROM `cables` WHERE Key_name = 'cables_site_a_name_idx'"
    );
    if (cableSiteNameIdx.length === 0) {
      await conn.query(
        "ALTER TABLE `cables` ADD UNIQUE KEY `cables_site_a_name_idx` (`site_a_id`, `name`)"
      );
    }
    const [oldCableNameIdx] = await conn.query<mysql.RowDataPacket[]>(
      "SHOW INDEX FROM `cables` WHERE Key_name = 'cables_name_idx'"
    );
    if (oldCableNameIdx.length > 0) {
      await conn.query("ALTER TABLE `cables` DROP INDEX `cables_name_idx`");
    }

    // 5b. Add optional color_hex column to equipment_ports
    const [portColorCols] = await conn.query<mysql.RowDataPacket[]>(
      "SHOW COLUMNS FROM `equipment_ports` LIKE 'color_hex'"
    );
    if (portColorCols.length === 0) {
      await conn.query(
        "ALTER TABLE `equipment_ports` ADD COLUMN `color_hex` varchar(16) NULL AFTER `port_type`"
      );
    }

    // 6. Remove stray fiber strands from non-fiber cables
    const nonFiberCables = await db
      .select()
      .from(cables)
      .where(inArray(cables.category, ["ethernet", "fiber_patch"]));

    if (nonFiberCables.length > 0) {
      const ids = nonFiberCables.map((c) => c.id);
      await db.delete(cableStrands).where(inArray(cableStrands.cableId, ids));
    }

    // 5. Seed starter device templates if missing
    await ensureDefaultTemplates();

    // 7. Seed idempotent splitter test cluster & cascaded splitter topology
    await ensureSplitterTestCluster();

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
