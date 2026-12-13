import {
  boolean,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

export const users = mysqlTable(
  "users",
  {
    id: int("id").autoincrement().primaryKey(),
    username: varchar("username", { length: 64 }).notNull(),
    passwordHash: varchar("password_hash", { length: 255 }).notNull(),
    displayName: varchar("display_name", { length: 128 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [uniqueIndex("users_username_idx").on(table.username)]
);

export const clusters = mysqlTable(
  "clusters",
  {
    id: int("id").autoincrement().primaryKey(),
    name: varchar("name", { length: 128 }).notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [uniqueIndex("clusters_name_idx").on(table.name)]
);

export const sites = mysqlTable(
  "sites",
  {
    id: int("id").autoincrement().primaryKey(),
    clusterId: int("cluster_id")
      .notNull()
      .references(() => clusters.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 128 }).notNull(),
    address: varchar("address", { length: 255 }),
    notes: text("notes"),
    mapX: int("map_x"),
    mapY: int("map_y"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [uniqueIndex("sites_cluster_name_idx").on(table.clusterId, table.name)]
);

export const equipmentTypes = [
  "switch",
  "media_converter",
  "router",
  "olt",
  "ont",
  "splitter",
  "patch_panel",
  "wireless_radio",
  "consumer_device",
  "other",
] as const;

export const equipment = mysqlTable(
  "equipment",
  {
    id: int("id").autoincrement().primaryKey(),
    siteId: int("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 128 }).notNull(),
    type: mysqlEnum("type", equipmentTypes).default("other").notNull(),
    model: varchar("model", { length: 128 }),
    addressable: boolean("addressable").default(false).notNull(),
    ipAddress: varchar("ip_address", { length: 64 }),
    subnetMask: varchar("subnet_mask", { length: 64 }),
    gateway: varchar("gateway", { length: 64 }),
    macAddress: varchar("mac_address", { length: 32 }),
    antennaPower: varchar("antenna_power", { length: 32 }),
    wirelessMode: varchar("wireless_mode", { length: 64 }),
    ssid: varchar("ssid", { length: 128 }),
    encryption: varchar("encryption", { length: 64 }),
    frequency: varchar("frequency", { length: 32 }),
    channelWidth: varchar("channel_width", { length: 32 }),
    countryCode: varchar("country_code", { length: 32 }),
    notes: text("notes"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [uniqueIndex("equipment_site_name_idx").on(table.siteId, table.name)]
);

export const portTypes = [
  "fiber",
  "direct_fiber",
  "fiber_pair",
  "ethernet",
  "sfp",
  "other",
] as const;

export const equipmentPorts = mysqlTable(
  "equipment_ports",
  {
    id: int("id").autoincrement().primaryKey(),
    equipmentId: int("equipment_id")
      .notNull()
      .references(() => equipment.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 64 }).notNull(),
    portType: mysqlEnum("port_type", portTypes).default("ethernet").notNull(),
    colorHex: varchar("color_hex", { length: 16 }),
    sortOrder: int("sort_order").default(0).notNull(),
    notes: text("notes"),
  },
  (table) => [
    uniqueIndex("ports_equipment_name_idx").on(table.equipmentId, table.name),
  ]
);

export const cableCategories = [
  "fiber",
  "fiber_patch",
  "pigtail",
  "ethernet",
  "other",
] as const;

export const cables = mysqlTable(
  "cables",
  {
    id: int("id").autoincrement().primaryKey(),
    name: varchar("name", { length: 128 }).notNull(),
    category: mysqlEnum("category", cableCategories).default("fiber").notNull(),
    siteAId: int("site_a_id")
      .notNull()
      .references(() => sites.id, { onDelete: "restrict" }),
    siteBId: int("site_b_id").references(() => sites.id, {
      onDelete: "restrict",
    }),
    notes: text("notes"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex("cables_site_a_name_idx").on(table.siteAId, table.name),
  ]
);

export const cableStrands = mysqlTable(
  "cable_strands",
  {
    id: int("id").autoincrement().primaryKey(),
    cableId: int("cable_id")
      .notNull()
      .references(() => cables.id, { onDelete: "cascade" }),
    label: varchar("label", { length: 64 }).notNull(),
    colorHex: varchar("color_hex", { length: 16 }).default("#64748b").notNull(),
    sortOrder: int("sort_order").default(0).notNull(),
    notes: text("notes"),
  },
  (table) => [
    uniqueIndex("strands_cable_label_idx").on(table.cableId, table.label),
  ]
);

export const spliceBoxes = mysqlTable(
  "splice_boxes",
  {
    id: int("id").autoincrement().primaryKey(),
    siteId: int("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 128 }).notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex("splice_boxes_site_name_idx").on(table.siteId, table.name),
  ]
);

export const splices = mysqlTable("splices", {
  id: int("id").autoincrement().primaryKey(),
  spliceBoxId: int("splice_box_id")
    .notNull()
    .references(() => spliceBoxes.id, { onDelete: "cascade" }),
  strandAId: int("strand_a_id")
    .notNull()
    .references(() => cableStrands.id, { onDelete: "cascade" }),
  strandBId: int("strand_b_id")
    .notNull()
    .references(() => cableStrands.id, { onDelete: "cascade" }),
  tray: varchar("tray", { length: 32 }),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const connectionKinds = ["strand", "cable", "port", "external"] as const;

export const connections = mysqlTable("connections", {
  id: int("id").autoincrement().primaryKey(),
  siteId: int("site_id")
    .notNull()
    .references(() => sites.id, { onDelete: "cascade" }),
  portAId: int("port_a_id")
    .notNull()
    .references(() => equipmentPorts.id, { onDelete: "cascade" }),
  kind: mysqlEnum("kind", connectionKinds).notNull(),
  strandId: int("strand_id").references(() => cableStrands.id, {
    onDelete: "cascade",
  }),
  cableId: int("cable_id").references(() => cables.id, {
    onDelete: "cascade",
  }),
  portBId: int("port_b_id").references(() => equipmentPorts.id, {
    onDelete: "cascade",
  }),
  externalText: varchar("external_text", { length: 255 }),
  label: varchar("label", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export interface TemplatePortDef {
  name: string;
  portType: (typeof portTypes)[number];
  colorHex?: string | null;
}

export const equipmentTemplates = mysqlTable(
  "equipment_templates",
  {
    id: int("id").autoincrement().primaryKey(),
    name: varchar("name", { length: 128 }).notNull(),
    type: mysqlEnum("type", equipmentTypes).default("other").notNull(),
    model: varchar("model", { length: 128 }),
    addressable: boolean("addressable").default(false).notNull(),
    defaultPorts: json("default_ports").$type<TemplatePortDef[]>().notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [uniqueIndex("equipment_templates_name_idx").on(table.name)]
);

export const wirelessLinks = mysqlTable(
  "wireless_links",
  {
    id: int("id").autoincrement().primaryKey(),
    name: varchar("name", { length: 128 }).notNull(),
    apEquipmentId: int("ap_equipment_id")
      .notNull()
      .references(() => equipment.id, { onDelete: "cascade" }),
    stationEquipmentId: int("station_equipment_id")
      .notNull()
      .references(() => equipment.id, { onDelete: "cascade" }),
    notes: text("notes"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex("wireless_links_pair_idx").on(
      table.apEquipmentId,
      table.stationEquipmentId
    ),
  ]
);

export const scenarioOpTypes = [
  "add_site",
  "add_equipment",
  "add_port",
  "add_cable",
  "add_strand",
  "add_splice_box",
  "add_splice",
  "add_connection",
  "add_wireless_link",
  "remove_site",
  "remove_equipment",
  "remove_port",
  "remove_cable",
  "remove_strand",
  "remove_splice_box",
  "remove_splice",
  "remove_connection",
  "remove_wireless_link",
] as const;

export type ScenarioOpType = (typeof scenarioOpTypes)[number];

export const scenarios = mysqlTable(
  "scenarios",
  {
    id: int("id").autoincrement().primaryKey(),
    name: varchar("name", { length: 128 }).notNull(),
    description: text("description"),
    createdByUserId: int("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [uniqueIndex("scenarios_name_idx").on(table.name)]
);

export const scenarioChanges = mysqlTable("scenario_changes", {
  id: int("id").autoincrement().primaryKey(),
  scenarioId: int("scenario_id")
    .notNull()
    .references(() => scenarios.id, { onDelete: "cascade" }),
  opType: mysqlEnum("op_type", scenarioOpTypes).notNull(),
  targetId: int("target_id"),
  payload: json("payload").$type<Record<string, unknown> | null>(),
  createdByUserId: int("created_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type Cluster = typeof clusters.$inferSelect;
export type Site = typeof sites.$inferSelect;
export type EquipmentTemplate = typeof equipmentTemplates.$inferSelect;
export type Equipment = typeof equipment.$inferSelect;
export type EquipmentPort = typeof equipmentPorts.$inferSelect;
export type Cable = typeof cables.$inferSelect;
export type CableStrand = typeof cableStrands.$inferSelect;
export type SpliceBox = typeof spliceBoxes.$inferSelect;
export type Splice = typeof splices.$inferSelect;
export type Connection = typeof connections.$inferSelect;
export type WirelessLink = typeof wirelessLinks.$inferSelect;
export type Scenario = typeof scenarios.$inferSelect;
export type ScenarioChange = typeof scenarioChanges.$inferSelect;
