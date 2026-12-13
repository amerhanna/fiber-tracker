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
    | "wireless_radio"
    | "consumer_device"
    | "other";
  model: string;
  addressable: boolean;
  defaultPorts: TemplatePortDef[];
  notes: string;
}> = [
  {
    name: "D-Link ONU",
    type: "ont",
    model: "dlink-onu",
    addressable: true,
    defaultPorts: [
      { name: "fiber1", portType: "direct_fiber", colorHex: "#16a34a" },
      { name: "eth1", portType: "ethernet", colorHex: "#eab308" },
    ],
    notes: "Single-port GPON/EPON ONU with 1 direct fiber + 1 Ethernet",
  },
  {
    name: "TP-Link TL-WR841N",
    type: "router",
    model: "TL-WR841N",
    addressable: true,
    defaultPorts: [
      { name: "wan", portType: "ethernet", colorHex: "#2563eb" },
      { name: "lan1", portType: "ethernet", colorHex: "#eab308" },
      { name: "lan2", portType: "ethernet", colorHex: "#eab308" },
      { name: "lan3", portType: "ethernet", colorHex: "#eab308" },
      { name: "lan4", portType: "ethernet", colorHex: "#eab308" },
    ],
    notes: "TP-Link N300 router with 1 WAN + 4 LAN Ethernet ports",
  },
  {
    name: "1x4 PLC Splitter",
    type: "splitter",
    model: "1x4 PLC",
    addressable: false,
    defaultPorts: [
      { name: "in", portType: "direct_fiber", colorHex: "#2563eb" },
      { name: "out1", portType: "direct_fiber", colorHex: "#16a34a" },
      { name: "out2", portType: "direct_fiber", colorHex: "#16a34a" },
      { name: "out3", portType: "direct_fiber", colorHex: "#16a34a" },
      { name: "out4", portType: "direct_fiber", colorHex: "#16a34a" },
    ],
    notes: "1:4 passive optical splitter",
  },
  {
    name: "1x8 PLC Splitter",
    type: "splitter",
    model: "1x8 PLC",
    addressable: false,
    defaultPorts: [
      { name: "in", portType: "direct_fiber", colorHex: "#2563eb" },
      ...Array.from({ length: 8 }, (_, i) => ({
        name: `out${i + 1}`,
        portType: "direct_fiber" as const,
        colorHex: "#16a34a",
      })),
    ],
    notes: "1:8 passive optical splitter",
  },
  {
    name: "1x16 PLC Splitter",
    type: "splitter",
    model: "1x16 PLC",
    addressable: false,
    defaultPorts: [
      { name: "in", portType: "direct_fiber", colorHex: "#2563eb" },
      ...Array.from({ length: 16 }, (_, i) => ({
        name: `out${i + 1}`,
        portType: "direct_fiber" as const,
        colorHex: "#16a34a",
      })),
    ],
    notes: "1:16 passive optical splitter",
  },
  {
    name: "Ubiquiti PowerBeam 5AC",
    type: "wireless_radio",
    model: "PBE-5AC-Gen2",
    addressable: true,
    defaultPorts: [
      { name: "eth0", portType: "ethernet", colorHex: "#eab308" },
    ],
    notes: "Ubiquiti airMAX PowerBeam 5AC Gen2 PtP/PtMP bridge",
  },
  {
    name: "Ubiquiti NanoStation 5AC",
    type: "wireless_radio",
    model: "NS-5AC",
    addressable: true,
    defaultPorts: [
      { name: "eth0", portType: "ethernet", colorHex: "#eab308" },
      { name: "eth1", portType: "ethernet", colorHex: "#eab308" },
    ],
    notes: "Ubiquiti airMAX NanoStation 5AC with dual Ethernet ports",
  },
  {
    name: "MikroTik LHG 5 ac",
    type: "wireless_radio",
    model: "RBLHGG-5acD",
    addressable: true,
    defaultPorts: [
      { name: "ether1", portType: "ethernet", colorHex: "#eab308" },
    ],
    notes: "MikroTik LHG 5 ac 5GHz grid antenna bridge",
  },
  {
    name: "MikroTik SXTsq 5 ac",
    type: "wireless_radio",
    model: "RBSXTsqG-5acD",
    addressable: true,
    defaultPorts: [
      { name: "ether1", portType: "ethernet", colorHex: "#eab308" },
    ],
    notes: "MikroTik SXTsq 5 ac compact 5GHz wireless bridge",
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
    } else if (!existing[0].defaultPorts.some((p) => Boolean(p.colorHex))) {
      await db
        .update(equipmentTemplates)
        .set({ defaultPorts: tpl.defaultPorts })
        .where(eq(equipmentTemplates.id, existing[0].id));
    }
  }
}
