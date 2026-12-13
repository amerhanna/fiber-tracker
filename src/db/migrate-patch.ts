import "dotenv/config";
import { and, eq, inArray } from "drizzle-orm";
import mysql from "mysql2/promise";
import { db, pool } from "./index";
import { cables, cableStrands, connections, equipment, equipmentPorts, sites, spliceBoxes, splices } from "./schema";
import { guessFiberColorHex } from "../lib/colors";
import { ensureDefaultTemplates } from "./default-templates";

export async function ensureSiteRow(clusterId: number, name: string, address: string, notes: string, mapX: number, mapY: number) {
  const [existing] = await db
    .select()
    .from(sites)
    .where(and(eq(sites.clusterId, clusterId), eq(sites.name, name)))
    .limit(1);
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

export async function ensureConn(values: typeof connections.$inferInsert, existingConns: Array<typeof connections.$inferSelect>) {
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
    // 1. Non-destructive ENUM expansions
    await conn.query(
      "ALTER TABLE `cables` MODIFY COLUMN `category` enum('fiber','fiber_patch','pigtail','ethernet','other') NOT NULL DEFAULT 'fiber'"
    );
    await conn.query(
      "ALTER TABLE `equipment` MODIFY COLUMN `type` enum('switch','media_converter','router','olt','ont','splitter','patch_panel','wireless_radio','consumer_device','other') NOT NULL DEFAULT 'other'"
    );
    await conn.query(
      "ALTER TABLE `equipment_templates` MODIFY COLUMN `type` enum('switch','media_converter','router','olt','ont','splitter','patch_panel','wireless_radio','consumer_device','other') NOT NULL DEFAULT 'other'"
    );
    await conn.query(
      "ALTER TABLE `equipment_ports` MODIFY COLUMN `port_type` enum('fiber','direct_fiber','fiber_pair','ethernet','sfp','other') NOT NULL DEFAULT 'ethernet'"
    );
    await conn.query("ALTER TABLE `connections` MODIFY COLUMN `kind` enum('strand','cable','port','external') NOT NULL");

    // 2. Create equipment_templates table if missing
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`equipment_templates\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`name\` varchar(128) NOT NULL,
        \`type\` enum('switch','media_converter','router','olt','ont','splitter','patch_panel','consumer_device','other') NOT NULL DEFAULT 'other',
        \`model\` varchar(128) NULL,
        \`addressable\` tinyint(1) NOT NULL DEFAULT 0,
        \`default_ports\` json NOT NULL,
        \`notes\` text NULL,
        \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`equipment_templates_name_idx\` (\`name\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // 3. Add connections.cable_id column + FK if missing
    const [cols] = await conn.query<mysql.RowDataPacket[]>("SHOW COLUMNS FROM `connections` LIKE 'cable_id'");
    if (cols.length === 0) {
      await conn.query("ALTER TABLE `connections` ADD COLUMN `cable_id` int NULL AFTER `strand_id`");
      await conn.query(
        "ALTER TABLE `connections` ADD CONSTRAINT `connections_cable_id_cables_id_fk` FOREIGN KEY (`cable_id`) REFERENCES `cables`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION"
      );
    }

    // 3b. Add wireless & network columns to equipment if missing
    const eqWirelessCols: Array<[string, string]> = [
      ["subnet_mask", "varchar(64) NULL AFTER `ip_address`"],
      ["gateway", "varchar(64) NULL AFTER `subnet_mask`"],
      ["antenna_power", "varchar(32) NULL AFTER `mac_address`"],
      ["wireless_mode", "varchar(64) NULL AFTER `antenna_power`"],
      ["ssid", "varchar(128) NULL AFTER `wireless_mode`"],
      ["encryption", "varchar(64) NULL AFTER `ssid`"],
      ["frequency", "varchar(32) NULL AFTER `encryption`"],
      ["channel_width", "varchar(32) NULL AFTER `frequency`"],
      ["country_code", "varchar(32) NULL AFTER `channel_width`"],
    ];
    for (const [colName, colDef] of eqWirelessCols) {
      const [foundCol] = await conn.query<mysql.RowDataPacket[]>(
        "SHOW COLUMNS FROM `equipment` LIKE ?",
        [colName]
      );
      if (foundCol.length === 0) {
        await conn.query(`ALTER TABLE \`equipment\` ADD COLUMN \`${colName}\` ${colDef}`);
      }
    }

    // 3c. Create wireless_links table if missing
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`wireless_links\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`name\` varchar(128) NOT NULL,
        \`ap_equipment_id\` int NOT NULL,
        \`station_equipment_id\` int NOT NULL,
        \`notes\` text NULL,
        \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`wireless_links_pair_idx\` (\`ap_equipment_id\`, \`station_equipment_id\`),
        CONSTRAINT \`wireless_links_ap_fk\` FOREIGN KEY (\`ap_equipment_id\`) REFERENCES \`equipment\`(\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`wireless_links_station_fk\` FOREIGN KEY (\`station_equipment_id\`) REFERENCES \`equipment\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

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

    const [clusterRows] = await conn.query<mysql.RowDataPacket[]>("SELECT `id` FROM `clusters` ORDER BY `id` ASC LIMIT 1");
    let defaultClusterId: number;
    if (clusterRows.length > 0) {
      defaultClusterId = Number(clusterRows[0].id);
    } else {
      const [ins] = await conn.query<mysql.ResultSetHeader>(
        "INSERT INTO `clusters` (`name`, `notes`) VALUES ('Default Cluster', 'Initial network cluster')"
      );
      defaultClusterId = ins.insertId;
    }

    const [siteClusterCols] = await conn.query<mysql.RowDataPacket[]>("SHOW COLUMNS FROM `sites` LIKE 'cluster_id'");
    if (siteClusterCols.length === 0) {
      await conn.query("ALTER TABLE `sites` ADD COLUMN `cluster_id` int NULL AFTER `id`");
      await conn.query("UPDATE `sites` SET `cluster_id` = ? WHERE `cluster_id` IS NULL", [defaultClusterId]);
      await conn.query("ALTER TABLE `sites` MODIFY COLUMN `cluster_id` int NOT NULL");
      await conn.query(
        "ALTER TABLE `sites` ADD CONSTRAINT `sites_cluster_id_clusters_id_fk` FOREIGN KEY (`cluster_id`) REFERENCES `clusters`(`id`) ON DELETE RESTRICT ON UPDATE NO ACTION"
      );
    } else {
      await conn.query("UPDATE `sites` SET `cluster_id` = ? WHERE `cluster_id` IS NULL", [defaultClusterId]);
    }

    const [mapXCols] = await conn.query<mysql.RowDataPacket[]>("SHOW COLUMNS FROM `sites` LIKE 'map_x'");
    if (mapXCols.length === 0) {
      await conn.query("ALTER TABLE `sites` ADD COLUMN `map_x` int NULL AFTER `notes`");
    }
    const [mapYCols] = await conn.query<mysql.RowDataPacket[]>("SHOW COLUMNS FROM `sites` LIKE 'map_y'");
    if (mapYCols.length === 0) {
      await conn.query("ALTER TABLE `sites` ADD COLUMN `map_y` int NULL AFTER `map_x`");
    }

    // 5. Scope cable name unique index to (site_a_id, name) so pigtail names can repeat across sites
    const [cableSiteNameIdx] = await conn.query<mysql.RowDataPacket[]>(
      "SHOW INDEX FROM `cables` WHERE Key_name = 'cables_site_a_name_idx'"
    );
    if (cableSiteNameIdx.length === 0) {
      await conn.query("ALTER TABLE `cables` ADD UNIQUE KEY `cables_site_a_name_idx` (`site_a_id`, `name`)");
    }
    const [oldCableNameIdx] = await conn.query<mysql.RowDataPacket[]>("SHOW INDEX FROM `cables` WHERE Key_name = 'cables_name_idx'");
    if (oldCableNameIdx.length > 0) {
      await conn.query("ALTER TABLE `cables` DROP INDEX `cables_name_idx`");
    }

    // 5b. Add optional color_hex column to equipment_ports
    const [portColorCols] = await conn.query<mysql.RowDataPacket[]>("SHOW COLUMNS FROM `equipment_ports` LIKE 'color_hex'");
    if (portColorCols.length === 0) {
      await conn.query("ALTER TABLE `equipment_ports` ADD COLUMN `color_hex` varchar(16) NULL AFTER `port_type`");
    }

    // 5c. Add addressable to equipment_templates and addressable, ip_address, mac_address to equipment
    const [tplAddrCols] = await conn.query<mysql.RowDataPacket[]>("SHOW COLUMNS FROM `equipment_templates` LIKE 'addressable'");
    if (tplAddrCols.length === 0) {
      await conn.query("ALTER TABLE `equipment_templates` ADD COLUMN `addressable` tinyint(1) NOT NULL DEFAULT 0 AFTER `model`");
      await conn.query(
        "UPDATE `equipment_templates` SET `addressable` = 1 WHERE `type` IN ('switch', 'router', 'olt', 'ont', 'consumer_device')"
      );
    }

    const [eqAddrCols] = await conn.query<mysql.RowDataPacket[]>("SHOW COLUMNS FROM `equipment` LIKE 'addressable'");
    if (eqAddrCols.length === 0) {
      await conn.query("ALTER TABLE `equipment` ADD COLUMN `addressable` tinyint(1) NOT NULL DEFAULT 0 AFTER `model`");
      await conn.query("UPDATE `equipment` SET `addressable` = 1 WHERE `type` IN ('switch', 'router', 'olt', 'ont', 'consumer_device')");
    }

    const [eqIpCols] = await conn.query<mysql.RowDataPacket[]>("SHOW COLUMNS FROM `equipment` LIKE 'ip_address'");
    if (eqIpCols.length === 0) {
      await conn.query("ALTER TABLE `equipment` ADD COLUMN `ip_address` varchar(64) NULL AFTER `addressable`");
    }

    const [eqMacCols] = await conn.query<mysql.RowDataPacket[]>("SHOW COLUMNS FROM `equipment` LIKE 'mac_address'");
    if (eqMacCols.length === 0) {
      await conn.query("ALTER TABLE `equipment` ADD COLUMN `mac_address` varchar(32) NULL AFTER `ip_address`");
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

    // 7. Create scenarios and scenario_changes tables if missing
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`scenarios\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`name\` varchar(128) NOT NULL,
        \`description\` text NULL,
        \`created_by_user_id\` int NULL,
        \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`scenarios_name_idx\` (\`name\`),
        CONSTRAINT \`scenarios_created_by_user_id_users_id_fk\` FOREIGN KEY (\`created_by_user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE SET NULL ON UPDATE NO ACTION
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const [scUserCols] = await conn.query<mysql.RowDataPacket[]>(
      "SHOW COLUMNS FROM `scenarios` LIKE 'created_by_user_id'"
    );
    if (scUserCols.length === 0) {
      await conn.query("ALTER TABLE `scenarios` ADD COLUMN `created_by_user_id` int NULL AFTER `description`");
      await conn.query(
        "ALTER TABLE `scenarios` ADD CONSTRAINT `scenarios_created_by_user_id_users_id_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION"
      );
    }

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`scenario_changes\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`scenario_id\` int NOT NULL,
        \`op_type\` enum('add_site','add_equipment','add_port','add_cable','add_strand','add_splice_box','add_splice','add_connection','remove_site','remove_equipment','remove_port','remove_cable','remove_strand','remove_splice_box','remove_splice','remove_connection') NOT NULL,
        \`target_id\` int NULL,
        \`payload\` json NULL,
        \`created_by_user_id\` int NULL,
        \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        KEY \`scenario_changes_scenario_idx\` (\`scenario_id\`),
        CONSTRAINT \`scenario_changes_scenario_id_scenarios_id_fk\` FOREIGN KEY (\`scenario_id\`) REFERENCES \`scenarios\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT \`scenario_changes_created_by_user_id_users_id_fk\` FOREIGN KEY (\`created_by_user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE SET NULL ON UPDATE NO ACTION
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const [chUserCols] = await conn.query<mysql.RowDataPacket[]>(
      "SHOW COLUMNS FROM `scenario_changes` LIKE 'created_by_user_id'"
    );
    if (chUserCols.length === 0) {
      await conn.query("ALTER TABLE `scenario_changes` ADD COLUMN `created_by_user_id` int NULL AFTER `payload`");
      await conn.query(
        "ALTER TABLE `scenario_changes` ADD CONSTRAINT `scenario_changes_created_by_user_id_users_id_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE NO ACTION"
      );
    }

    // 8. Scope site name uniqueness to (cluster_id, name)
    const [oldSiteIdx] = await conn.query<mysql.RowDataPacket[]>(
      "SHOW INDEX FROM `sites` WHERE Key_name = 'sites_name_idx'"
    );
    if (oldSiteIdx.length > 0) {
      await conn.query("ALTER TABLE `sites` DROP INDEX `sites_name_idx`");
    }
    const [newSiteIdx] = await conn.query<mysql.RowDataPacket[]>(
      "SHOW INDEX FROM `sites` WHERE Key_name = 'sites_cluster_name_idx'"
    );
    if (newSiteIdx.length === 0) {
      await conn.query(
        "ALTER TABLE `sites` ADD UNIQUE INDEX `sites_cluster_name_idx` (`cluster_id`, `name`)"
      );
    }

    // 9. Seed starter device templates if missing
    await ensureDefaultTemplates();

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
