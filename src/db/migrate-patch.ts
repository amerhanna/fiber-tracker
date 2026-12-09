import "dotenv/config";
import { inArray } from "drizzle-orm";
import mysql from "mysql2/promise";
import { db, pool } from "./index";
import { cables, cableStrands } from "./schema";
import { ensureDefaultTemplates } from "./default-templates";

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
