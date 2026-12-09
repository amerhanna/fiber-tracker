import { eq } from "drizzle-orm";
import { db } from "./index";
import { equipmentTemplates, TemplatePortDef } from "./schema";

export const DEFAULT_EQUIPMENT_TEMPLATES: Array<{
  name: string;
  type:
    | "switch"
    | "media_converter"
    | "router"
    | "olt"
    | "ont"
    | "splitter"
    | "patch_panel"
    | "consumer_device"
    | "other";
  model: string;
  defaultPorts: TemplatePortDef[];
  notes: string;
}> = [
  {
    name: "D-Link ONU",
    type: "ont",
    model: "dlink-onu",
    defaultPorts: [
      { name: "fiber1", portType: "direct_fiber" },
      { name: "eth1", portType: "ethernet" },
    ],
    notes: "Single-port GPON/EPON ONU with 1 direct fiber + 1 Ethernet",
  },
  {
    name: "TP-Link TL-WR841N",
    type: "router",
    model: "TL-WR841N",
    defaultPorts: [
      { name: "wan", portType: "ethernet" },
      { name: "lan1", portType: "ethernet" },
      { name: "lan2", portType: "ethernet" },
      { name: "lan3", portType: "ethernet" },
      { name: "lan4", portType: "ethernet" },
    ],
    notes: "TP-Link N300 router with 1 WAN + 4 LAN Ethernet ports",
  },
  {
    name: "1x4 PLC Splitter",
    type: "splitter",
    model: "1x4 PLC",
    defaultPorts: [
      { name: "in", portType: "direct_fiber" },
      { name: "out1", portType: "direct_fiber" },
      { name: "out2", portType: "direct_fiber" },
      { name: "out3", portType: "direct_fiber" },
      { name: "out4", portType: "direct_fiber" },
    ],
    notes: "1:4 passive optical splitter",
  },
  {
    name: "1x8 PLC Splitter",
    type: "splitter",
    model: "1x8 PLC",
    defaultPorts: [
      { name: "in", portType: "direct_fiber" },
      ...Array.from({ length: 8 }, (_, i) => ({
        name: `out${i + 1}`,
        portType: "direct_fiber" as const,
      })),
    ],
    notes: "1:8 passive optical splitter",
  },
  {
    name: "1x16 PLC Splitter",
    type: "splitter",
    model: "1x16 PLC",
    defaultPorts: [
      { name: "in", portType: "direct_fiber" },
      ...Array.from({ length: 16 }, (_, i) => ({
        name: `out${i + 1}`,
        portType: "direct_fiber" as const,
      })),
    ],
    notes: "1:16 passive optical splitter",
  },
];

export async function ensureDefaultTemplates() {
  for (const tpl of DEFAULT_EQUIPMENT_TEMPLATES) {
    const existing = await db
      .select()
      .from(equipmentTemplates)
      .where(eq(equipmentTemplates.name, tpl.name))
      .limit(1);
    if (existing.length === 0) {
      await db.insert(equipmentTemplates).values(tpl);
    }
  }
}
