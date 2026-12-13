import { ScenarioOpType } from "@/db/schema";
import {
  CableRef,
  cableTouchesSite,
  ExistingConnectionRef,
  ExistingSpliceRef,
  isIntraSiteCable,
  SiteClusterRef,
  StrandWithCable,
  TopologyGraph,
  validateCableSameCluster,
  validateConnectionPlacement,
  validateSplicePlacement,
  validateWirelessLinkPlacement,
} from "./topology-rules";

export interface LiveClusterRow {
  id: number;
  name: string;
  notes: string | null;
}

export interface LiveSiteRow {
  id: number;
  clusterId: number;
  name: string;
  address: string | null;
  notes: string | null;
  mapX: number | null;
  mapY: number | null;
}

export interface LiveCableRow {
  id: number;
  name: string;
  category: string;
  siteAId: number;
  siteBId: number | null;
  notes: string | null;
}

export interface LiveStrandRow {
  id: number;
  cableId: number;
  label: string;
  colorHex: string;
  sortOrder: number;
  notes: string | null;
}

export interface LiveSpliceBoxRow {
  id: number;
  siteId: number;
  name: string;
  notes: string | null;
}

export interface LiveSpliceRow {
  id: number;
  spliceBoxId: number;
  strandAId: number;
  strandBId: number;
  tray: string | null;
  notes: string | null;
}

export interface LiveEquipmentRow {
  id: number;
  siteId: number;
  name: string;
  type: string;
  model: string | null;
  addressable: boolean;
  ipAddress: string | null;
  subnetMask?: string | null;
  gateway?: string | null;
  macAddress: string | null;
  antennaPower?: string | null;
  wirelessMode?: string | null;
  ssid?: string | null;
  encryption?: string | null;
  frequency?: string | null;
  channelWidth?: string | null;
  countryCode?: string | null;
  notes: string | null;
}

export interface LivePortRow {
  id: number;
  equipmentId: number;
  name: string;
  portType: string;
  colorHex: string | null;
  sortOrder: number;
  notes: string | null;
}

export interface LiveConnectionRow {
  id: number;
  siteId: number;
  portAId: number;
  kind: "strand" | "cable" | "port" | "external";
  strandId: number | null;
  cableId: number | null;
  portBId: number | null;
  externalText: string | null;
  label: string | null;
}

export interface LiveWirelessLinkRow {
  id: number;
  name: string;
  apEquipmentId: number;
  stationEquipmentId: number;
  notes: string | null;
}

export interface LiveNetworkSnapshot {
  clusters: LiveClusterRow[];
  sites: LiveSiteRow[];
  cables: LiveCableRow[];
  strands: LiveStrandRow[];
  spliceBoxes: LiveSpliceBoxRow[];
  splices: LiveSpliceRow[];
  equipment: LiveEquipmentRow[];
  ports: LivePortRow[];
  connections: LiveConnectionRow[];
  wirelessLinks?: LiveWirelessLinkRow[];
}

export interface ScenarioChangeRecord {
  id: number;
  scenarioId: number;
  opType: ScenarioOpType;
  targetId: number | null;
  payload: Record<string, unknown> | null;
  createdByUserId: number | null;
  createdByName?: string | null;
  createdByUsername?: string | null;
  createdAt: Date | string;
}

export interface AddSitePayload {
  clusterId: number;
  name: string;
  address?: string | null;
  notes?: string | null;
  mapX?: number | null;
  mapY?: number | null;
}

export interface AddEquipmentPayload {
  siteId: number;
  name: string;
  type: string;
  model?: string | null;
  addressable?: boolean;
  ipAddress?: string | null;
  subnetMask?: string | null;
  gateway?: string | null;
  macAddress?: string | null;
  antennaPower?: string | null;
  wirelessMode?: string | null;
  ssid?: string | null;
  encryption?: string | null;
  frequency?: string | null;
  channelWidth?: string | null;
  countryCode?: string | null;
  notes?: string | null;
}

export interface AddWirelessLinkPayload {
  name: string;
  apEquipmentId: number;
  stationEquipmentId: number;
  notes?: string | null;
}

export interface AddPortPayload {
  equipmentId: number;
  name: string;
  portType: string;
  colorHex?: string | null;
  sortOrder?: number;
  notes?: string | null;
}

export interface AddCablePayload {
  name: string;
  category: string;
  siteAId: number;
  siteBId?: number | null;
  notes?: string | null;
}

export interface AddStrandPayload {
  cableId: number;
  label: string;
  colorHex: string;
  sortOrder?: number;
  notes?: string | null;
}

export interface AddSpliceBoxPayload {
  siteId: number;
  name: string;
  notes?: string | null;
}

export interface AddSplicePayload {
  spliceBoxId: number;
  strandAId: number;
  strandBId: number;
  tray?: string | null;
  notes?: string | null;
}

export interface AddConnectionPayload {
  siteId: number;
  portAId: number;
  kind: "strand" | "cable" | "port" | "external";
  strandId?: number | null;
  cableId?: number | null;
  portBId?: number | null;
  externalText?: string | null;
  label?: string | null;
}

export interface RemovalMeta {
  changeId: number;
  direct: boolean;
}

export interface ProjectedNetworkSnapshot extends LiveNetworkSnapshot {
  addedIds: {
    sites: Set<number>;
    equipment: Set<number>;
    ports: Set<number>;
    cables: Set<number>;
    strands: Set<number>;
    spliceBoxes: Set<number>;
    splices: Set<number>;
    connections: Set<number>;
    wirelessLinks: Set<number>;
  };
  removedLiveMeta: {
    sites: Map<number, RemovalMeta>;
    equipment: Map<number, RemovalMeta>;
    ports: Map<number, RemovalMeta>;
    cables: Map<number, RemovalMeta>;
    strands: Map<number, RemovalMeta>;
    spliceBoxes: Map<number, RemovalMeta>;
    splices: Map<number, RemovalMeta>;
    connections: Map<number, RemovalMeta>;
    wirelessLinks: Map<number, RemovalMeta>;
  };
  removedLiveRows: {
    sites: Array<LiveSiteRow & RemovalMeta>;
    equipment: Array<LiveEquipmentRow & RemovalMeta>;
    ports: Array<LivePortRow & RemovalMeta>;
    cables: Array<LiveCableRow & RemovalMeta>;
    strands: Array<LiveStrandRow & RemovalMeta>;
    spliceBoxes: Array<LiveSpliceBoxRow & RemovalMeta>;
    splices: Array<LiveSpliceRow & RemovalMeta>;
    connections: Array<LiveConnectionRow & RemovalMeta>;
    wirelessLinks: Array<LiveWirelessLinkRow & RemovalMeta>;
  };
  danglingChangeIds: number[];
}

export interface ScenarioConflict {
  changeId?: number;
  code: string;
  message: string;
}

export interface ScenarioDiffItem {
  changeId: number;
  kind: "add" | "remove";
  opType: ScenarioOpType;
  entityType:
    | "site"
    | "equipment"
    | "port"
    | "cable"
    | "strand"
    | "splice_box"
    | "splice"
    | "connection"
    | "wireless_link";
  title: string;
  subtitle: string;
  siteId: number | null;
  siteName: string | null;
  createdByUserId: number | null;
  createdByName: string | null;
  createdByUsername: string | null;
  createdAt: string;
}

export interface ScenarioBomSummary {
  sitesAdded: number;
  sitesRemoved: number;
  equipmentAddedByType: Record<string, number>;
  equipmentRemovedByType: Record<string, number>;
  portsAdded: number;
  portsRemoved: number;
  cablesAddedByCategory: Record<string, number>;
  cablesRemovedByCategory: Record<string, number>;
  strandsAdded: number;
  strandsRemoved: number;
  spliceBoxesAdded: number;
  spliceBoxesRemoved: number;
  splicesAdded: number;
  splicesRemoved: number;
  connectionsAdded: number;
  connectionsRemoved: number;
  wirelessLinksAdded: number;
  wirelessLinksRemoved: number;
}

export interface ScenarioDiffSummary {
  totalAdditions: number;
  totalRemovals: number;
  bom: ScenarioBomSummary;
  items: ScenarioDiffItem[];
}

export function isAddOp(opType: ScenarioOpType): boolean {
  return opType.startsWith("add_");
}

export function isRemoveOp(opType: ScenarioOpType): boolean {
  return opType.startsWith("remove_");
}

function asPayload<T>(payload: Record<string, unknown> | null): T {
  return (payload ?? {}) as unknown as T;
}

export function projectNetworkSnapshot(
  live: LiveNetworkSnapshot,
  changes: ScenarioChangeRecord[]
): ProjectedNetworkSnapshot {
  const removedSites = new Map<number, RemovalMeta>();
  const removedEquipment = new Map<number, RemovalMeta>();
  const removedPorts = new Map<number, RemovalMeta>();
  const removedCables = new Map<number, RemovalMeta>();
  const removedStrands = new Map<number, RemovalMeta>();
  const removedSpliceBoxes = new Map<number, RemovalMeta>();
  const removedSplices = new Map<number, RemovalMeta>();
  const removedConnections = new Map<number, RemovalMeta>();
  const removedWirelessLinks = new Map<number, RemovalMeta>();

  for (const ch of changes) {
    if (!ch.targetId) continue;
    switch (ch.opType) {
      case "remove_site":
        removedSites.set(ch.targetId, { changeId: ch.id, direct: true });
        break;
      case "remove_equipment":
        removedEquipment.set(ch.targetId, { changeId: ch.id, direct: true });
        break;
      case "remove_port":
        removedPorts.set(ch.targetId, { changeId: ch.id, direct: true });
        break;
      case "remove_cable":
        removedCables.set(ch.targetId, { changeId: ch.id, direct: true });
        break;
      case "remove_strand":
        removedStrands.set(ch.targetId, { changeId: ch.id, direct: true });
        break;
      case "remove_splice_box":
        removedSpliceBoxes.set(ch.targetId, { changeId: ch.id, direct: true });
        break;
      case "remove_splice":
        removedSplices.set(ch.targetId, { changeId: ch.id, direct: true });
        break;
      case "remove_connection":
        removedConnections.set(ch.targetId, { changeId: ch.id, direct: true });
        break;
      case "remove_wireless_link":
        removedWirelessLinks.set(ch.targetId, { changeId: ch.id, direct: true });
        break;
    }
  }

  // Cascade site removals -> equipment, splice boxes, touching cables
  for (const eq of live.equipment) {
    const siteMeta = removedSites.get(eq.siteId);
    if (siteMeta && !removedEquipment.has(eq.id)) {
      removedEquipment.set(eq.id, { changeId: siteMeta.changeId, direct: false });
    }
  }
  for (const box of live.spliceBoxes) {
    const siteMeta = removedSites.get(box.siteId);
    if (siteMeta && !removedSpliceBoxes.has(box.id)) {
      removedSpliceBoxes.set(box.id, { changeId: siteMeta.changeId, direct: false });
    }
  }
  for (const cable of live.cables) {
    const metaA = removedSites.get(cable.siteAId);
    const metaB = cable.siteBId ? removedSites.get(cable.siteBId) : undefined;
    const siteMeta = metaA ?? metaB;
    if (siteMeta && !removedCables.has(cable.id)) {
      removedCables.set(cable.id, { changeId: siteMeta.changeId, direct: false });
    }
  }

  // Cascade equipment -> ports
  for (const port of live.ports) {
    const eqMeta = removedEquipment.get(port.equipmentId);
    if (eqMeta && !removedPorts.has(port.id)) {
      removedPorts.set(port.id, { changeId: eqMeta.changeId, direct: false });
    }
  }

  // Cascade cables -> strands
  for (const strand of live.strands) {
    const cableMeta = removedCables.get(strand.cableId);
    if (cableMeta && !removedStrands.has(strand.id)) {
      removedStrands.set(strand.id, { changeId: cableMeta.changeId, direct: false });
    }
  }

  // Cascade splice boxes & strands -> splices
  for (const sp of live.splices) {
    const meta =
      removedSpliceBoxes.get(sp.spliceBoxId) ??
      removedStrands.get(sp.strandAId) ??
      removedStrands.get(sp.strandBId);
    if (meta && !removedSplices.has(sp.id)) {
      removedSplices.set(sp.id, { changeId: meta.changeId, direct: false });
    }
  }

  // Cascade sites, ports, cables, strands -> connections
  for (const conn of live.connections) {
    const meta =
      removedSites.get(conn.siteId) ??
      removedPorts.get(conn.portAId) ??
      (conn.portBId ? removedPorts.get(conn.portBId) : undefined) ??
      (conn.cableId ? removedCables.get(conn.cableId) : undefined) ??
      (conn.strandId ? removedStrands.get(conn.strandId) : undefined);
    if (meta && !removedConnections.has(conn.id)) {
      removedConnections.set(conn.id, { changeId: meta.changeId, direct: false });
    }
  }

  // Cascade equipment -> wireless links
  for (const wl of live.wirelessLinks ?? []) {
    const meta =
      removedEquipment.get(wl.apEquipmentId) ??
      removedEquipment.get(wl.stationEquipmentId);
    if (meta && !removedWirelessLinks.has(wl.id)) {
      removedWirelessLinks.set(wl.id, { changeId: meta.changeId, direct: false });
    }
  }

  const sites = live.sites.filter((s) => !removedSites.has(s.id));
  const equipment = live.equipment.filter((e) => !removedEquipment.has(e.id));
  const ports = live.ports.filter((p) => !removedPorts.has(p.id));
  const cables = live.cables.filter((c) => !removedCables.has(c.id));
  const strands = live.strands.filter((s) => !removedStrands.has(s.id));
  const spliceBoxes = live.spliceBoxes.filter((b) => !removedSpliceBoxes.has(b.id));
  const splices = live.splices.filter((sp) => !removedSplices.has(sp.id));
  const connections = live.connections.filter((c) => !removedConnections.has(c.id));
  const wirelessLinks = (live.wirelessLinks ?? []).filter(
    (wl) => !removedWirelessLinks.has(wl.id)
  );

  const addedIds = {
    sites: new Set<number>(),
    equipment: new Set<number>(),
    ports: new Set<number>(),
    cables: new Set<number>(),
    strands: new Set<number>(),
    spliceBoxes: new Set<number>(),
    splices: new Set<number>(),
    connections: new Set<number>(),
    wirelessLinks: new Set<number>(),
  };

  const clusterSet = new Set(live.clusters.map((c) => c.id));
  const siteSet = new Set(sites.map((s) => s.id));
  const eqSet = new Set(equipment.map((e) => e.id));
  const portSet = new Set(ports.map((p) => p.id));
  const cableSet = new Set(cables.map((c) => c.id));
  const strandSet = new Set(strands.map((s) => s.id));
  const boxSet = new Set(spliceBoxes.map((b) => b.id));
  const danglingChangeIds: number[] = [];

  // Apply additions in topological order
  for (const ch of changes) {
    if (ch.opType !== "add_site") continue;
    const p = asPayload<AddSitePayload>(ch.payload);
    if (!clusterSet.has(p.clusterId)) {
      danglingChangeIds.push(ch.id);
      continue;
    }
    const vid = -ch.id;
    sites.push({
      id: vid,
      clusterId: p.clusterId,
      name: p.name,
      address: p.address ?? null,
      notes: p.notes ?? null,
      mapX: p.mapX ?? null,
      mapY: p.mapY ?? null,
    });
    siteSet.add(vid);
    addedIds.sites.add(vid);
  }

  for (const ch of changes) {
    if (ch.opType !== "add_equipment") continue;
    const p = asPayload<AddEquipmentPayload>(ch.payload);
    if (!siteSet.has(p.siteId)) {
      danglingChangeIds.push(ch.id);
      continue;
    }
    const vid = -ch.id;
    const addressable = Boolean(p.addressable);
    const hasNet = addressable || p.type === "wireless_radio";
    equipment.push({
      id: vid,
      siteId: p.siteId,
      name: p.name,
      type: p.type,
      model: p.model ?? null,
      addressable,
      ipAddress: hasNet ? p.ipAddress ?? null : null,
      subnetMask: hasNet ? p.subnetMask ?? null : null,
      gateway: hasNet ? p.gateway ?? null : null,
      macAddress: hasNet ? p.macAddress ?? null : null,
      antennaPower: p.antennaPower ?? null,
      wirelessMode: p.wirelessMode ?? null,
      ssid: p.ssid ?? null,
      encryption: p.encryption ?? null,
      frequency: p.frequency ?? null,
      channelWidth: p.channelWidth ?? null,
      countryCode: p.countryCode ?? null,
      notes: p.notes ?? null,
    });
    eqSet.add(vid);
    addedIds.equipment.add(vid);
  }

  for (const ch of changes) {
    if (ch.opType !== "add_port") continue;
    const p = asPayload<AddPortPayload>(ch.payload);
    if (!eqSet.has(p.equipmentId)) {
      danglingChangeIds.push(ch.id);
      continue;
    }
    const vid = -ch.id;
    ports.push({
      id: vid,
      equipmentId: p.equipmentId,
      name: p.name,
      portType: p.portType,
      colorHex: p.colorHex ?? null,
      sortOrder: p.sortOrder ?? 0,
      notes: p.notes ?? null,
    });
    portSet.add(vid);
    addedIds.ports.add(vid);
  }

  for (const ch of changes) {
    if (ch.opType !== "add_cable") continue;
    const p = asPayload<AddCablePayload>(ch.payload);
    if (!siteSet.has(p.siteAId) || (p.siteBId && !siteSet.has(p.siteBId))) {
      danglingChangeIds.push(ch.id);
      continue;
    }
    const vid = -ch.id;
    cables.push({
      id: vid,
      name: p.name,
      category: p.category,
      siteAId: p.siteAId,
      siteBId: p.siteBId ?? null,
      notes: p.notes ?? null,
    });
    cableSet.add(vid);
    addedIds.cables.add(vid);
  }

  for (const ch of changes) {
    if (ch.opType !== "add_strand") continue;
    const p = asPayload<AddStrandPayload>(ch.payload);
    if (!cableSet.has(p.cableId)) {
      danglingChangeIds.push(ch.id);
      continue;
    }
    const vid = -ch.id;
    strands.push({
      id: vid,
      cableId: p.cableId,
      label: p.label,
      colorHex: p.colorHex || "#64748b",
      sortOrder: p.sortOrder ?? 0,
      notes: p.notes ?? null,
    });
    strandSet.add(vid);
    addedIds.strands.add(vid);
  }

  for (const ch of changes) {
    if (ch.opType !== "add_splice_box") continue;
    const p = asPayload<AddSpliceBoxPayload>(ch.payload);
    if (!siteSet.has(p.siteId)) {
      danglingChangeIds.push(ch.id);
      continue;
    }
    const vid = -ch.id;
    spliceBoxes.push({
      id: vid,
      siteId: p.siteId,
      name: p.name,
      notes: p.notes ?? null,
    });
    boxSet.add(vid);
    addedIds.spliceBoxes.add(vid);
  }

  for (const ch of changes) {
    if (ch.opType !== "add_splice") continue;
    const p = asPayload<AddSplicePayload>(ch.payload);
    if (!boxSet.has(p.spliceBoxId) || !strandSet.has(p.strandAId) || !strandSet.has(p.strandBId)) {
      danglingChangeIds.push(ch.id);
      continue;
    }
    const vid = -ch.id;
    splices.push({
      id: vid,
      spliceBoxId: p.spliceBoxId,
      strandAId: p.strandAId,
      strandBId: p.strandBId,
      tray: p.tray ?? null,
      notes: p.notes ?? null,
    });
    addedIds.splices.add(vid);
  }

  for (const ch of changes) {
    if (ch.opType !== "add_connection") continue;
    const p = asPayload<AddConnectionPayload>(ch.payload);
    const validTarget =
      (p.kind === "strand" && p.strandId && strandSet.has(p.strandId)) ||
      (p.kind === "cable" && p.cableId && cableSet.has(p.cableId)) ||
      (p.kind === "port" && p.portBId && portSet.has(p.portBId)) ||
      (p.kind === "external" && Boolean(p.externalText?.trim()));
    if (!siteSet.has(p.siteId) || !portSet.has(p.portAId) || !validTarget) {
      danglingChangeIds.push(ch.id);
      continue;
    }
    const vid = -ch.id;
    connections.push({
      id: vid,
      siteId: p.siteId,
      portAId: p.portAId,
      kind: p.kind,
      strandId: p.kind === "strand" ? p.strandId ?? null : null,
      cableId: p.kind === "cable" ? p.cableId ?? null : null,
      portBId: p.kind === "port" ? p.portBId ?? null : null,
      externalText: p.kind === "external" ? p.externalText ?? null : null,
      label: p.label ?? null,
    });
    addedIds.connections.add(vid);
  }

  for (const ch of changes) {
    if (ch.opType !== "add_wireless_link") continue;
    const p = asPayload<AddWirelessLinkPayload>(ch.payload);
    if (!eqSet.has(p.apEquipmentId) || !eqSet.has(p.stationEquipmentId)) {
      danglingChangeIds.push(ch.id);
      continue;
    }
    const vid = -ch.id;
    wirelessLinks.push({
      id: vid,
      name: p.name,
      apEquipmentId: p.apEquipmentId,
      stationEquipmentId: p.stationEquipmentId,
      notes: p.notes ?? null,
    });
    addedIds.wirelessLinks.add(vid);
  }

  const removedLiveRows = {
    sites: live.sites
      .filter((s) => removedSites.has(s.id))
      .map((s) => ({ ...s, ...removedSites.get(s.id)! })),
    equipment: live.equipment
      .filter((e) => removedEquipment.has(e.id))
      .map((e) => ({ ...e, ...removedEquipment.get(e.id)! })),
    ports: live.ports
      .filter((p) => removedPorts.has(p.id))
      .map((p) => ({ ...p, ...removedPorts.get(p.id)! })),
    cables: live.cables
      .filter((c) => removedCables.has(c.id))
      .map((c) => ({ ...c, ...removedCables.get(c.id)! })),
    strands: live.strands
      .filter((s) => removedStrands.has(s.id))
      .map((s) => ({ ...s, ...removedStrands.get(s.id)! })),
    spliceBoxes: live.spliceBoxes
      .filter((b) => removedSpliceBoxes.has(b.id))
      .map((b) => ({ ...b, ...removedSpliceBoxes.get(b.id)! })),
    splices: live.splices
      .filter((sp) => removedSplices.has(sp.id))
      .map((sp) => ({ ...sp, ...removedSplices.get(sp.id)! })),
    connections: live.connections
      .filter((c) => removedConnections.has(c.id))
      .map((c) => ({ ...c, ...removedConnections.get(c.id)! })),
    wirelessLinks: (live.wirelessLinks ?? [])
      .filter((wl) => removedWirelessLinks.has(wl.id))
      .map((wl) => ({ ...wl, ...removedWirelessLinks.get(wl.id)! })),
  };

  return {
    clusters: live.clusters,
    sites,
    cables,
    strands,
    spliceBoxes,
    splices,
    equipment,
    ports,
    connections,
    wirelessLinks,
    addedIds,
    removedLiveMeta: {
      sites: removedSites,
      equipment: removedEquipment,
      ports: removedPorts,
      cables: removedCables,
      strands: removedStrands,
      spliceBoxes: removedSpliceBoxes,
      splices: removedSplices,
      connections: removedConnections,
      wirelessLinks: removedWirelessLinks,
    },
    removedLiveRows,
    danglingChangeIds,
  };
}

export function buildTopologyGraphFromSnapshot(
  snapshot: LiveNetworkSnapshot
): TopologyGraph {
  return {
    sites: new Map(snapshot.sites.map((s) => [s.id, { id: s.id, name: s.name }])),
    cables: new Map(
      snapshot.cables.map((c) => [
        c.id,
        {
          id: c.id,
          name: c.name,
          category: c.category,
          siteAId: c.siteAId,
          siteBId: c.siteBId,
        },
      ])
    ),
    strands: new Map(
      snapshot.strands.map((s) => [
        s.id,
        {
          id: s.id,
          cableId: s.cableId,
          label: s.label,
          colorHex: s.colorHex,
        },
      ])
    ),
    spliceBoxes: new Map(
      snapshot.spliceBoxes.map((b) => [
        b.id,
        { id: b.id, siteId: b.siteId, name: b.name },
      ])
    ),
    splices: snapshot.splices.map((sp) => ({
      id: sp.id,
      spliceBoxId: sp.spliceBoxId,
      strandAId: sp.strandAId,
      strandBId: sp.strandBId,
      tray: sp.tray,
    })),
    equipment: new Map(
      snapshot.equipment.map((e) => [
        e.id,
        {
          id: e.id,
          siteId: e.siteId,
          name: e.name,
          type: e.type,
          ssid: e.ssid ?? null,
          frequency: e.frequency ?? null,
          channelWidth: e.channelWidth ?? null,
        },
      ])
    ),
    ports: new Map(
      snapshot.ports.map((p) => [
        p.id,
        {
          id: p.id,
          equipmentId: p.equipmentId,
          name: p.name,
          portType: p.portType,
        },
      ])
    ),
    connections: snapshot.connections.map((c) => ({
      id: c.id,
      siteId: c.siteId,
      portAId: c.portAId,
      kind: c.kind,
      strandId: c.strandId,
      cableId: c.cableId,
      portBId: c.portBId,
      externalText: c.externalText,
      label: c.label,
    })),
    wirelessLinks: (snapshot.wirelessLinks ?? []).map((wl) => ({
      id: wl.id,
      name: wl.name,
      apEquipmentId: wl.apEquipmentId,
      stationEquipmentId: wl.stationEquipmentId,
      notes: wl.notes,
    })),
  };
}

export function buildValidationContextFromSnapshot(
  snapshot: LiveNetworkSnapshot
): {
  strandsById: Map<number, StrandWithCable>;
  cablesById: Map<number, CableRef>;
  splices: ExistingSpliceRef[];
  connections: ExistingConnectionRef[];
  portsById: Map<
    number,
    { id: number; siteId: number; label: string; portType: string }
  >;
} {
  const cableMap = new Map(snapshot.cables.map((c) => [c.id, c]));
  const boxMap = new Map(snapshot.spliceBoxes.map((b) => [b.id, b]));
  const eqMap = new Map(snapshot.equipment.map((e) => [e.id, e]));

  const strandsById = new Map<number, StrandWithCable>();
  const cablesById = new Map<number, CableRef>();

  for (const c of snapshot.cables) {
    cablesById.set(c.id, {
      id: c.id,
      name: c.name,
      category: c.category,
      siteAId: c.siteAId,
      siteBId: c.siteBId,
    });
  }

  for (const s of snapshot.strands) {
    const c = cableMap.get(s.cableId);
    if (!c) continue;
    strandsById.set(s.id, {
      id: s.id,
      cableId: c.id,
      cableName: c.name,
      cableCategory: c.category,
      label: s.label,
      colorHex: s.colorHex,
      siteAId: c.siteAId,
      siteBId: c.siteBId,
    });
  }

  const spliceRefs: ExistingSpliceRef[] = [];
  for (const sp of snapshot.splices) {
    const box = boxMap.get(sp.spliceBoxId);
    if (!box) continue;
    spliceRefs.push({
      id: sp.id,
      spliceBoxId: sp.spliceBoxId,
      siteId: box.siteId,
      strandAId: sp.strandAId,
      strandBId: sp.strandBId,
    });
  }

  const connRefs: ExistingConnectionRef[] = snapshot.connections.map((c) => ({
    id: c.id,
    siteId: c.siteId,
    portAId: c.portAId,
    kind: c.kind,
    strandId: c.strandId,
    cableId: c.cableId,
    portBId: c.portBId,
    externalText: c.externalText,
  }));

  const portsById = new Map<
    number,
    { id: number; siteId: number; label: string; portType: string }
  >();
  for (const p of snapshot.ports) {
    const eqRow = eqMap.get(p.equipmentId);
    if (!eqRow) continue;
    portsById.set(p.id, {
      id: p.id,
      siteId: eqRow.siteId,
      label: `${eqRow.name} : ${p.name}`,
      portType: p.portType,
    });
  }

  return {
    strandsById,
    cablesById,
    splices: spliceRefs,
    connections: connRefs,
    portsById,
  };
}

export function validateScenarioConflicts(
  live: LiveNetworkSnapshot,
  changes: ScenarioChangeRecord[]
): ScenarioConflict[] {
  const conflicts: ScenarioConflict[] = [];

  const liveSiteIds = new Set(live.sites.map((s) => s.id));
  const liveEqIds = new Set(live.equipment.map((e) => e.id));
  const livePortIds = new Set(live.ports.map((p) => p.id));
  const liveCableIds = new Set(live.cables.map((c) => c.id));
  const liveStrandIds = new Set(live.strands.map((s) => s.id));
  const liveBoxIds = new Set(live.spliceBoxes.map((b) => b.id));
  const liveSpliceIds = new Set(live.splices.map((sp) => sp.id));
  const liveConnIds = new Set(live.connections.map((c) => c.id));
  const liveWirelessLinkIds = new Set((live.wirelessLinks ?? []).map((wl) => wl.id));

  for (const ch of changes) {
    if (!isRemoveOp(ch.opType)) continue;
    const tid = ch.targetId;
    if (!tid) {
      conflicts.push({
        changeId: ch.id,
        code: "INVALID_TARGET",
        message: `Removal operation #${ch.id} (${ch.opType}) is missing a target ID.`,
      });
      continue;
    }

    const existsMap: Record<string, boolean> = {
      remove_site: liveSiteIds.has(tid),
      remove_equipment: liveEqIds.has(tid),
      remove_port: livePortIds.has(tid),
      remove_cable: liveCableIds.has(tid),
      remove_strand: liveStrandIds.has(tid),
      remove_splice_box: liveBoxIds.has(tid),
      remove_splice: liveSpliceIds.has(tid),
      remove_connection: liveConnIds.has(tid),
      remove_wireless_link: liveWirelessLinkIds.has(tid),
    };

    if (!existsMap[ch.opType]) {
      conflicts.push({
        changeId: ch.id,
        code: "MISSING_LIVE_TARGET",
        message: `Target #${tid} for "${ch.opType}" no longer exists in the Current (Live) network.`,
      });
    }
  }

  // Project live without additions first (i.e. post-removal base) to validate additions incrementally
  const removalsOnly = changes.filter((c) => isRemoveOp(c.opType));
  const baseProjected = projectNetworkSnapshot(live, removalsOnly);
  const workingSnapshot: LiveNetworkSnapshot = {
    clusters: [...baseProjected.clusters],
    sites: [...baseProjected.sites],
    cables: [...baseProjected.cables],
    strands: [...baseProjected.strands],
    spliceBoxes: [...baseProjected.spliceBoxes],
    splices: [...baseProjected.splices],
    equipment: [...baseProjected.equipment],
    ports: [...baseProjected.ports],
    connections: [...baseProjected.connections],
    wirelessLinks: [...(baseProjected.wirelessLinks ?? [])],
  };

  const clusterSet = new Set(workingSnapshot.clusters.map((c) => c.id));
  const siteMap = new Map<number, SiteClusterRef>(
    workingSnapshot.sites.map((s) => [
      s.id,
      { id: s.id, name: s.name, clusterId: s.clusterId },
    ])
  );
  const siteKeysLower = new Set(
    workingSnapshot.sites.map((s) => `${s.clusterId}:${s.name.toLowerCase()}`)
  );

  for (const ch of changes) {
    if (ch.opType !== "add_site") continue;
    const p = asPayload<AddSitePayload>(ch.payload);
    if (!clusterSet.has(p.clusterId)) {
      conflicts.push({
        changeId: ch.id,
        code: "MISSING_CLUSTER",
        message: `Cluster #${p.clusterId} for planned site "${p.name}" no longer exists.`,
      });
      continue;
    }
    if (siteKeysLower.has(`${p.clusterId}:${p.name.trim().toLowerCase()}`)) {
      conflicts.push({
        changeId: ch.id,
        code: "DUPLICATE_SITE_NAME",
        message: `A site named "${p.name}" already exists in this cluster.`,
      });
      continue;
    }
    const vid = -ch.id;
    const row: LiveSiteRow = {
      id: vid,
      clusterId: p.clusterId,
      name: p.name.trim(),
      address: p.address ?? null,
      notes: p.notes ?? null,
      mapX: p.mapX ?? null,
      mapY: p.mapY ?? null,
    };
    workingSnapshot.sites.push(row);
    siteMap.set(vid, { id: vid, name: row.name, clusterId: row.clusterId });
    siteKeysLower.add(`${row.clusterId}:${row.name.toLowerCase()}`);
  }

  for (const ch of changes) {
    if (ch.opType !== "add_equipment") continue;
    const p = asPayload<AddEquipmentPayload>(ch.payload);
    if (!siteMap.has(p.siteId)) {
      conflicts.push({
        changeId: ch.id,
        code: "MISSING_SITE",
        message: `Site #${p.siteId} for planned equipment "${p.name}" no longer exists or was removed.`,
      });
      continue;
    }
    const dup = workingSnapshot.equipment.some(
      (e) =>
        e.siteId === p.siteId &&
        e.name.toLowerCase() === p.name.trim().toLowerCase()
    );
    if (dup) {
      conflicts.push({
        changeId: ch.id,
        code: "DUPLICATE_EQUIPMENT_NAME",
        message: `Equipment "${p.name}" already exists at site #${p.siteId}.`,
      });
      continue;
    }
    const addressable = Boolean(p.addressable);
    workingSnapshot.equipment.push({
      id: -ch.id,
      siteId: p.siteId,
      name: p.name.trim(),
      type: p.type,
      model: p.model ?? null,
      addressable,
      ipAddress: addressable ? p.ipAddress ?? null : null,
      macAddress: addressable ? p.macAddress ?? null : null,
      notes: p.notes ?? null,
    });
  }

  const eqIds = new Set(workingSnapshot.equipment.map((e) => e.id));
  for (const ch of changes) {
    if (ch.opType !== "add_port") continue;
    const p = asPayload<AddPortPayload>(ch.payload);
    if (!eqIds.has(p.equipmentId)) {
      conflicts.push({
        changeId: ch.id,
        code: "MISSING_EQUIPMENT",
        message: `Equipment #${p.equipmentId} for planned port "${p.name}" no longer exists or was removed.`,
      });
      continue;
    }
    const dup = workingSnapshot.ports.some(
      (port) =>
        port.equipmentId === p.equipmentId &&
        port.name.toLowerCase() === p.name.trim().toLowerCase()
    );
    if (dup) {
      conflicts.push({
        changeId: ch.id,
        code: "DUPLICATE_PORT_NAME",
        message: `Port "${p.name}" already exists on equipment #${p.equipmentId}.`,
      });
      continue;
    }
    workingSnapshot.ports.push({
      id: -ch.id,
      equipmentId: p.equipmentId,
      name: p.name.trim(),
      portType: p.portType,
      colorHex: p.colorHex ?? null,
      sortOrder: p.sortOrder ?? 0,
      notes: p.notes ?? null,
    });
  }

  for (const ch of changes) {
    if (ch.opType !== "add_cable") continue;
    const p = asPayload<AddCablePayload>(ch.payload);
    const siteA = siteMap.get(p.siteAId);
    const siteB = p.siteBId ? siteMap.get(p.siteBId) ?? null : null;
    if (!siteA || (p.siteBId && !siteB)) {
      conflicts.push({
        changeId: ch.id,
        code: "MISSING_CABLE_SITE",
        message: `Endpoint site for planned cable "${p.name}" no longer exists or was removed.`,
      });
      continue;
    }
    const clusterErr = validateCableSameCluster(siteA, siteB);
    if (clusterErr) {
      conflicts.push({ changeId: ch.id, code: "CLUSTER_MISMATCH", message: clusterErr });
      continue;
    }
    const dupAtSite = workingSnapshot.cables.some(
      (c) =>
        c.siteAId === p.siteAId &&
        c.name.toLowerCase() === p.name.trim().toLowerCase()
    );
    if (dupAtSite) {
      conflicts.push({
        changeId: ch.id,
        code: "DUPLICATE_CABLE_NAME",
        message: `A cable or pigtail named "${p.name}" already exists at "${siteA.name}".`,
      });
      continue;
    }
    if (
      !isIntraSiteCable({
        category: p.category,
        siteAId: p.siteAId,
        siteBId: p.siteBId ?? null,
      })
    ) {
      const dupInCluster = workingSnapshot.cables.some(
        (c) =>
          !isIntraSiteCable(c) &&
          siteMap.get(c.siteAId)?.clusterId === siteA.clusterId &&
          c.name.toLowerCase() === p.name.trim().toLowerCase()
      );
      if (dupInCluster) {
        conflicts.push({
          changeId: ch.id,
          code: "DUPLICATE_CABLE_NAME",
          message: `An inter-site cable named "${p.name}" already exists in this cluster.`,
        });
        continue;
      }
    }
    workingSnapshot.cables.push({
      id: -ch.id,
      name: p.name.trim(),
      category: p.category,
      siteAId: p.siteAId,
      siteBId: p.siteBId ?? null,
      notes: p.notes ?? null,
    });
  }

  const cableIds = new Set(workingSnapshot.cables.map((c) => c.id));
  for (const ch of changes) {
    if (ch.opType !== "add_strand") continue;
    const p = asPayload<AddStrandPayload>(ch.payload);
    if (!cableIds.has(p.cableId)) {
      conflicts.push({
        changeId: ch.id,
        code: "MISSING_CABLE",
        message: `Cable #${p.cableId} for planned strand "${p.label}" no longer exists or was removed.`,
      });
      continue;
    }
    const dup = workingSnapshot.strands.some(
      (s) =>
        s.cableId === p.cableId &&
        s.label.toLowerCase() === p.label.trim().toLowerCase()
    );
    if (dup) {
      conflicts.push({
        changeId: ch.id,
        code: "DUPLICATE_STRAND_LABEL",
        message: `Strand "${p.label}" already exists on cable #${p.cableId}.`,
      });
      continue;
    }
    workingSnapshot.strands.push({
      id: -ch.id,
      cableId: p.cableId,
      label: p.label.trim(),
      colorHex: p.colorHex || "#64748b",
      sortOrder: p.sortOrder ?? 0,
      notes: p.notes ?? null,
    });
  }

  for (const ch of changes) {
    if (ch.opType !== "add_splice_box") continue;
    const p = asPayload<AddSpliceBoxPayload>(ch.payload);
    if (!siteMap.has(p.siteId)) {
      conflicts.push({
        changeId: ch.id,
        code: "MISSING_SITE",
        message: `Site #${p.siteId} for planned splice box "${p.name}" no longer exists or was removed.`,
      });
      continue;
    }
    const dup = workingSnapshot.spliceBoxes.some(
      (b) =>
        b.siteId === p.siteId &&
        b.name.toLowerCase() === p.name.trim().toLowerCase()
    );
    if (dup) {
      conflicts.push({
        changeId: ch.id,
        code: "DUPLICATE_SPLICE_BOX_NAME",
        message: `Splice box "${p.name}" already exists at site #${p.siteId}.`,
      });
      continue;
    }
    workingSnapshot.spliceBoxes.push({
      id: -ch.id,
      siteId: p.siteId,
      name: p.name.trim(),
      notes: p.notes ?? null,
    });
  }

  // Build validation context before validating splices & connections incrementally
  const ctx = buildValidationContextFromSnapshot(workingSnapshot);
  const boxSiteMap = new Map(
    workingSnapshot.spliceBoxes.map((b) => [b.id, b.siteId])
  );

  for (const ch of changes) {
    if (ch.opType !== "add_splice") continue;
    const p = asPayload<AddSplicePayload>(ch.payload);
    const boxSiteId = boxSiteMap.get(p.spliceBoxId);
    const strandA = ctx.strandsById.get(p.strandAId);
    const strandB = ctx.strandsById.get(p.strandBId);
    if (!boxSiteId || !strandA || !strandB) {
      conflicts.push({
        changeId: ch.id,
        code: "MISSING_SPLICE_ENDPOINT",
        message: `Splice box or strands for planned splice #${ch.id} no longer exist or were removed.`,
      });
      continue;
    }
    const err = validateSplicePlacement({
      siteId: boxSiteId,
      strandA,
      strandB,
      splices: ctx.splices,
      connections: ctx.connections,
    });
    if (err) {
      conflicts.push({ changeId: ch.id, code: "SPLICE_CONFLICT", message: err });
      continue;
    }
    ctx.splices.push({
      id: -ch.id,
      spliceBoxId: p.spliceBoxId,
      siteId: boxSiteId,
      strandAId: p.strandAId,
      strandBId: p.strandBId,
    });
  }

  for (const ch of changes) {
    if (ch.opType !== "add_connection") continue;
    const p = asPayload<AddConnectionPayload>(ch.payload);
    const portA = ctx.portsById.get(p.portAId);
    const strand = p.strandId ? ctx.strandsById.get(p.strandId) : undefined;
    const cable = p.cableId ? ctx.cablesById.get(p.cableId) : undefined;
    const portB = p.portBId ? ctx.portsById.get(p.portBId) : undefined;
    if (!portA) {
      conflicts.push({
        changeId: ch.id,
        code: "MISSING_CONNECTION_PORT",
        message: `Source port #${p.portAId} for planned connection #${ch.id} no longer exists or was removed.`,
      });
      continue;
    }
    const err = validateConnectionPlacement({
      siteId: p.siteId,
      portA,
      kind: p.kind,
      strand,
      cable,
      portB,
      externalText: p.externalText ?? undefined,
      splices: ctx.splices,
      connections: ctx.connections,
    });
    if (err) {
      conflicts.push({
        changeId: ch.id,
        code: "CONNECTION_CONFLICT",
        message: err,
      });
      continue;
    }
    ctx.connections.push({
      id: -ch.id,
      siteId: p.siteId,
      portAId: p.portAId,
      kind: p.kind,
      strandId: p.kind === "strand" ? p.strandId ?? null : null,
      cableId: p.kind === "cable" ? p.cableId ?? null : null,
      portBId: p.kind === "port" ? p.portBId ?? null : null,
      externalText: p.kind === "external" ? p.externalText ?? null : null,
    });
  }

  for (const ch of changes) {
    if (ch.opType !== "add_wireless_link") continue;
    const p = asPayload<AddWirelessLinkPayload>(ch.payload);
    const apEq = workingSnapshot.equipment.find((e) => e.id === p.apEquipmentId);
    const stEq = workingSnapshot.equipment.find((e) => e.id === p.stationEquipmentId);
    if (!apEq || !stEq) {
      conflicts.push({
        changeId: ch.id,
        code: "MISSING_WIRELESS_ENDPOINT",
        message: `Endpoint radio for planned wireless link "${p.name}" no longer exists or was removed.`,
      });
      continue;
    }
    const siteMap = new Map(
      workingSnapshot.sites.map((s) => [s.id, { id: s.id, name: s.name, clusterId: s.clusterId }])
    );
    const err = validateWirelessLinkPlacement(
      apEq,
      stEq,
      siteMap,
      workingSnapshot.wirelessLinks ?? []
    );
    if (err) {
      conflicts.push({
        changeId: ch.id,
        code: "WIRELESS_LINK_CONFLICT",
        message: err,
      });
      continue;
    }
    workingSnapshot.wirelessLinks!.push({
      id: -ch.id,
      name: p.name,
      apEquipmentId: p.apEquipmentId,
      stationEquipmentId: p.stationEquipmentId,
      notes: p.notes ?? null,
    });
  }

  return conflicts;
}

/**
 * Finds a planned change and all transitive planned changes that depend on its virtual ID (-changeId).
 */
export function findDependentChangeIds(
  changes: ScenarioChangeRecord[],
  rootChangeId: number
): Set<number> {
  const toDelete = new Set<number>([rootChangeId]);
  const root = changes.find((c) => c.id === rootChangeId);
  if (!root || !isAddOp(root.opType)) {
    return toDelete;
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const ch of changes) {
      if (toDelete.has(ch.id) || !isAddOp(ch.opType)) continue;
      const p = ch.payload ?? {};
      let depends = false;
      switch (ch.opType) {
        case "add_equipment":
        case "add_splice_box":
          depends = toDelete.has(-Number(p.siteId));
          break;
        case "add_port":
          depends = toDelete.has(-Number(p.equipmentId));
          break;
        case "add_cable":
          depends =
            toDelete.has(-Number(p.siteAId)) ||
            (p.siteBId ? toDelete.has(-Number(p.siteBId)) : false);
          break;
        case "add_strand":
          depends = toDelete.has(-Number(p.cableId));
          break;
        case "add_splice":
          depends =
            toDelete.has(-Number(p.spliceBoxId)) ||
            toDelete.has(-Number(p.strandAId)) ||
            toDelete.has(-Number(p.strandBId));
          break;
        case "add_connection":
          depends =
            toDelete.has(-Number(p.siteId)) ||
            toDelete.has(-Number(p.portAId)) ||
            (p.strandId ? toDelete.has(-Number(p.strandId)) : false) ||
            (p.cableId ? toDelete.has(-Number(p.cableId)) : false) ||
            (p.portBId ? toDelete.has(-Number(p.portBId)) : false);
          break;
        case "add_wireless_link":
          depends =
            toDelete.has(-Number(p.apEquipmentId)) ||
            toDelete.has(-Number(p.stationEquipmentId));
          break;
      }
      if (depends) {
        toDelete.add(ch.id);
        changed = true;
      }
    }
  }

  return toDelete;
}

/**
 * Finds planned additions in a scenario that reference a live entity (or its live cascaded children)
 * when that live entity is being marked for removal in the scenario.
 */
export function findPlannedDependentsOfLiveRemoval(
  live: LiveNetworkSnapshot,
  changes: ScenarioChangeRecord[],
  opType: ScenarioOpType,
  targetId: number
): Set<number> {
  const syntheticRemoval: ScenarioChangeRecord = {
    id: -999999,
    scenarioId: 0,
    opType,
    targetId,
    payload: null,
    createdByUserId: null,
    createdAt: new Date(0),
  };
  const proj = projectNetworkSnapshot(live, [syntheticRemoval]);
  const removedLiveSets = proj.removedLiveMeta;

  const directRoots = new Set<number>();
  for (const ch of changes) {
    if (!isAddOp(ch.opType)) continue;
    const p = ch.payload ?? {};
    let hitsRemoved = false;
    switch (ch.opType) {
      case "add_equipment":
      case "add_splice_box":
        hitsRemoved = removedLiveSets.sites.has(Number(p.siteId));
        break;
      case "add_port":
        hitsRemoved = removedLiveSets.equipment.has(Number(p.equipmentId));
        break;
      case "add_cable":
        hitsRemoved =
          removedLiveSets.sites.has(Number(p.siteAId)) ||
          (p.siteBId ? removedLiveSets.sites.has(Number(p.siteBId)) : false);
        break;
      case "add_strand":
        hitsRemoved = removedLiveSets.cables.has(Number(p.cableId));
        break;
      case "add_splice":
        hitsRemoved =
          removedLiveSets.spliceBoxes.has(Number(p.spliceBoxId)) ||
          removedLiveSets.strands.has(Number(p.strandAId)) ||
          removedLiveSets.strands.has(Number(p.strandBId));
        break;
      case "add_connection":
        hitsRemoved =
          removedLiveSets.sites.has(Number(p.siteId)) ||
          removedLiveSets.ports.has(Number(p.portAId)) ||
          (p.strandId ? removedLiveSets.strands.has(Number(p.strandId)) : false) ||
          (p.cableId ? removedLiveSets.cables.has(Number(p.cableId)) : false) ||
          (p.portBId ? removedLiveSets.ports.has(Number(p.portBId)) : false);
        break;
    }
    if (hitsRemoved) {
      directRoots.add(ch.id);
    }
  }

  const all = new Set<number>();
  for (const rootId of directRoots) {
    for (const id of findDependentChangeIds(changes, rootId)) {
      all.add(id);
    }
  }
  return all;
}

export function buildScenarioDiffSummary(
  live: LiveNetworkSnapshot,
  projected: ProjectedNetworkSnapshot,
  changes: ScenarioChangeRecord[]
): ScenarioDiffSummary {
  const clusterMap = new Map(live.clusters.map((c) => [c.id, c.name]));
  const siteMap = new Map(
    [...live.sites, ...projected.sites].map((s) => [s.id, s])
  );
  const eqMap = new Map(
    [...live.equipment, ...projected.equipment].map((e) => [e.id, e])
  );
  const portMap = new Map(
    [...live.ports, ...projected.ports].map((p) => [p.id, p])
  );
  const cableMap = new Map(
    [...live.cables, ...projected.cables].map((c) => [c.id, c])
  );
  const strandMap = new Map(
    [...live.strands, ...projected.strands].map((s) => [s.id, s])
  );
  const boxMap = new Map(
    [...live.spliceBoxes, ...projected.spliceBoxes].map((b) => [b.id, b])
  );

  const liveSiteById = new Map(live.sites.map((s) => [s.id, s]));
  const liveEqById = new Map(live.equipment.map((e) => [e.id, e]));
  const livePortById = new Map(live.ports.map((p) => [p.id, p]));
  const liveCableById = new Map(live.cables.map((c) => [c.id, c]));
  const liveStrandById = new Map(live.strands.map((s) => [s.id, s]));
  const liveBoxById = new Map(live.spliceBoxes.map((b) => [b.id, b]));
  const liveSpliceById = new Map(live.splices.map((sp) => [sp.id, sp]));
  const liveConnById = new Map(live.connections.map((c) => [c.id, c]));
  const liveWirelessLinkById = new Map(
    (live.wirelessLinks ?? []).map((wl) => [wl.id, wl])
  );

  const bom: ScenarioBomSummary = {
    sitesAdded: projected.addedIds.sites.size,
    sitesRemoved: projected.removedLiveRows.sites.length,
    equipmentAddedByType: {},
    equipmentRemovedByType: {},
    portsAdded: projected.addedIds.ports.size,
    portsRemoved: projected.removedLiveRows.ports.length,
    cablesAddedByCategory: {},
    cablesRemovedByCategory: {},
    strandsAdded: projected.addedIds.strands.size,
    strandsRemoved: projected.removedLiveRows.strands.length,
    spliceBoxesAdded: projected.addedIds.spliceBoxes.size,
    spliceBoxesRemoved: projected.removedLiveRows.spliceBoxes.length,
    splicesAdded: projected.addedIds.splices.size,
    splicesRemoved: projected.removedLiveRows.splices.length,
    connectionsAdded: projected.addedIds.connections.size,
    connectionsRemoved: projected.removedLiveRows.connections.length,
    wirelessLinksAdded: projected.addedIds.wirelessLinks.size,
    wirelessLinksRemoved: projected.removedLiveRows.wirelessLinks.length,
  };

  for (const eq of projected.equipment) {
    if (projected.addedIds.equipment.has(eq.id)) {
      bom.equipmentAddedByType[eq.type] =
        (bom.equipmentAddedByType[eq.type] ?? 0) + 1;
    }
  }
  for (const eq of projected.removedLiveRows.equipment) {
    bom.equipmentRemovedByType[eq.type] =
      (bom.equipmentRemovedByType[eq.type] ?? 0) + 1;
  }
  for (const c of projected.cables) {
    if (projected.addedIds.cables.has(c.id)) {
      bom.cablesAddedByCategory[c.category] =
        (bom.cablesAddedByCategory[c.category] ?? 0) + 1;
    }
  }
  for (const c of projected.removedLiveRows.cables) {
    bom.cablesRemovedByCategory[c.category] =
      (bom.cablesRemovedByCategory[c.category] ?? 0) + 1;
  }

  const items: ScenarioDiffItem[] = [];
  let totalAdditions = 0;
  let totalRemovals = 0;

  for (const ch of changes) {
    const createdAtIso =
      ch.createdAt instanceof Date ? ch.createdAt.toISOString() : String(ch.createdAt);
    const meta = {
      changeId: ch.id,
      opType: ch.opType,
      createdByUserId: ch.createdByUserId,
      createdByName: ch.createdByName ?? null,
      createdByUsername: ch.createdByUsername ?? null,
      createdAt: createdAtIso,
    };

    if (isAddOp(ch.opType)) {
      totalAdditions += 1;
      const p = ch.payload ?? {};
      switch (ch.opType) {
        case "add_site": {
          const siteName = String(p.name ?? "Site");
          items.push({
            ...meta,
            kind: "add",
            entityType: "site",
            title: `Site: ${siteName}`,
            subtitle: `Cluster: ${clusterMap.get(Number(p.clusterId)) ?? "?"}`,
            siteId: -ch.id,
            siteName,
          });
          break;
        }
        case "add_equipment": {
          const siteId = Number(p.siteId);
          const siteName = siteMap.get(siteId)?.name ?? `Site #${siteId}`;
          items.push({
            ...meta,
            kind: "add",
            entityType: "equipment",
            title: `Equipment: ${String(p.name ?? "Device")}`,
            subtitle: `${String(p.type ?? "other")}${p.model ? ` (${String(p.model)})` : ""}`,
            siteId,
            siteName,
          });
          break;
        }
        case "add_port": {
          const eqId = Number(p.equipmentId);
          const eq = eqMap.get(eqId);
          const siteId = eq?.siteId ?? null;
          const siteName = siteId ? siteMap.get(siteId)?.name ?? null : null;
          items.push({
            ...meta,
            kind: "add",
            entityType: "port",
            title: `Port: ${eq?.name ?? `Eq #${eqId}`} : ${String(p.name ?? "port")}`,
            subtitle: `Type: ${String(p.portType ?? "ethernet")}`,
            siteId,
            siteName,
          });
          break;
        }
        case "add_cable": {
          const siteAId = Number(p.siteAId);
          const siteBId = p.siteBId ? Number(p.siteBId) : null;
          const siteAName = siteMap.get(siteAId)?.name ?? `Site #${siteAId}`;
          const siteBName =
            siteBId && siteBId !== siteAId
              ? siteMap.get(siteBId)?.name ?? `Site #${siteBId}`
              : null;
          items.push({
            ...meta,
            kind: "add",
            entityType: "cable",
            title: `Cable: ${String(p.name ?? "Cable")}`,
            subtitle: `${String(p.category ?? "fiber")}${
              siteBName ? ` (${siteAName} ↔ ${siteBName})` : ` (intra-site @ ${siteAName})`
            }`,
            siteId: siteAId,
            siteName: siteAName,
          });
          break;
        }
        case "add_strand": {
          const cableId = Number(p.cableId);
          const cable = cableMap.get(cableId);
          const siteId = cable?.siteAId ?? null;
          const siteName = siteId ? siteMap.get(siteId)?.name ?? null : null;
          items.push({
            ...meta,
            kind: "add",
            entityType: "strand",
            title: `Strand: ${cable?.name ?? `Cable #${cableId}`} - ${String(p.label ?? "strand")}`,
            subtitle: `Color ${String(p.colorHex ?? "")}`,
            siteId,
            siteName,
          });
          break;
        }
        case "add_splice_box": {
          const siteId = Number(p.siteId);
          const siteName = siteMap.get(siteId)?.name ?? `Site #${siteId}`;
          items.push({
            ...meta,
            kind: "add",
            entityType: "splice_box",
            title: `Splice Box: ${String(p.name ?? "Box")}`,
            subtitle: `At ${siteName}`,
            siteId,
            siteName,
          });
          break;
        }
        case "add_splice": {
          const boxId = Number(p.spliceBoxId);
          const box = boxMap.get(boxId);
          const sA = strandMap.get(Number(p.strandAId));
          const sB = strandMap.get(Number(p.strandBId));
          const cA = sA ? cableMap.get(sA.cableId) : null;
          const cB = sB ? cableMap.get(sB.cableId) : null;
          const siteId = box?.siteId ?? null;
          const siteName = siteId ? siteMap.get(siteId)?.name ?? null : null;
          items.push({
            ...meta,
            kind: "add",
            entityType: "splice",
            title: `Splice in ${box?.name ?? `Box #${boxId}`}`,
            subtitle: `${cA?.name ?? "?"}-${sA?.label ?? "?"} ↔ ${cB?.name ?? "?"}-${sB?.label ?? "?"}`,
            siteId,
            siteName,
          });
          break;
        }
        case "add_connection": {
          const siteId = Number(p.siteId);
          const siteName = siteMap.get(siteId)?.name ?? `Site #${siteId}`;
          const portA = portMap.get(Number(p.portAId));
          const eqA = portA ? eqMap.get(portA.equipmentId) : null;
          let targetDesc = String(p.kind ?? "");
          if (p.kind === "cable" && p.cableId) {
            targetDesc = cableMap.get(Number(p.cableId))?.name ?? `Cable #${p.cableId}`;
          } else if (p.kind === "strand" && p.strandId) {
            const st = strandMap.get(Number(p.strandId));
            const cb = st ? cableMap.get(st.cableId) : null;
            targetDesc = st ? `${cb?.name ?? "?"}-${st.label}` : `Strand #${p.strandId}`;
          } else if (p.kind === "port" && p.portBId) {
            const pb = portMap.get(Number(p.portBId));
            const eb = pb ? eqMap.get(pb.equipmentId) : null;
            targetDesc = pb ? `${eb?.name ?? "?"} : ${pb.name}` : `Port #${p.portBId}`;
          } else if (p.kind === "external") {
            targetDesc = String(p.externalText ?? "external");
          }
          items.push({
            ...meta,
            kind: "add",
            entityType: "connection",
            title: `Connect: ${eqA?.name ?? "?"} : ${portA?.name ?? "?"}`,
            subtitle: `→ ${targetDesc}`,
            siteId,
            siteName,
          });
          break;
        }
        case "add_wireless_link": {
          const apEq = eqMap.get(Number(p.apEquipmentId));
          const stEq = eqMap.get(Number(p.stationEquipmentId));
          const siteId = apEq?.siteId ?? null;
          const siteName = siteId ? siteMap.get(siteId)?.name ?? null : null;
          items.push({
            ...meta,
            kind: "add",
            entityType: "wireless_link",
            title: `Wireless Link: ${String(p.name ?? "")}`,
            subtitle: `${apEq?.name ?? "?"} ↔ ${stEq?.name ?? "?"}`,
            siteId,
            siteName,
          });
          break;
        }
      }
      continue;
    }

    // Removals
    totalRemovals += 1;
    const tid = ch.targetId ?? 0;
    switch (ch.opType) {
      case "remove_site": {
        const s = liveSiteById.get(tid);
        items.push({
          ...meta,
          kind: "remove",
          entityType: "site",
          title: `Remove Site: ${s?.name ?? `#${tid}`}`,
          subtitle: s
            ? `Cluster: ${clusterMap.get(s.clusterId) ?? "?"}`
            : "Missing from live",
          siteId: tid,
          siteName: s?.name ?? null,
        });
        break;
      }
      case "remove_equipment": {
        const eq = liveEqById.get(tid);
        const siteName = eq ? liveSiteById.get(eq.siteId)?.name ?? null : null;
        items.push({
          ...meta,
          kind: "remove",
          entityType: "equipment",
          title: `Remove Equipment: ${eq?.name ?? `#${tid}`}`,
          subtitle: eq ? `${eq.type}${siteName ? ` @ ${siteName}` : ""}` : "Missing from live",
          siteId: eq?.siteId ?? null,
          siteName,
        });
        break;
      }
      case "remove_port": {
        const port = livePortById.get(tid);
        const eq = port ? liveEqById.get(port.equipmentId) : null;
        const siteName = eq ? liveSiteById.get(eq.siteId)?.name ?? null : null;
        items.push({
          ...meta,
          kind: "remove",
          entityType: "port",
          title: `Remove Port: ${eq?.name ?? "?"} : ${port?.name ?? `#${tid}`}`,
          subtitle: port ? port.portType : "Missing from live",
          siteId: eq?.siteId ?? null,
          siteName,
        });
        break;
      }
      case "remove_cable": {
        const c = liveCableById.get(tid);
        const sA = c ? liveSiteById.get(c.siteAId)?.name : null;
        const sB = c?.siteBId ? liveSiteById.get(c.siteBId)?.name : null;
        items.push({
          ...meta,
          kind: "remove",
          entityType: "cable",
          title: `Remove Cable: ${c?.name ?? `#${tid}`}`,
          subtitle: c
            ? `${c.category}${sB && c.siteBId !== c.siteAId ? ` (${sA} ↔ ${sB})` : sA ? ` @ ${sA}` : ""}`
            : "Missing from live",
          siteId: c?.siteAId ?? null,
          siteName: sA ?? null,
        });
        break;
      }
      case "remove_strand": {
        const st = liveStrandById.get(tid);
        const c = st ? liveCableById.get(st.cableId) : null;
        const siteName = c ? liveSiteById.get(c.siteAId)?.name ?? null : null;
        items.push({
          ...meta,
          kind: "remove",
          entityType: "strand",
          title: `Remove Strand: ${c?.name ?? "?"} - ${st?.label ?? `#${tid}`}`,
          subtitle: c ? c.category : "Missing from live",
          siteId: c?.siteAId ?? null,
          siteName,
        });
        break;
      }
      case "remove_splice_box": {
        const box = liveBoxById.get(tid);
        const siteName = box ? liveSiteById.get(box.siteId)?.name ?? null : null;
        items.push({
          ...meta,
          kind: "remove",
          entityType: "splice_box",
          title: `Remove Splice Box: ${box?.name ?? `#${tid}`}`,
          subtitle: siteName ? `At ${siteName}` : "Missing from live",
          siteId: box?.siteId ?? null,
          siteName,
        });
        break;
      }
      case "remove_splice": {
        const sp = liveSpliceById.get(tid);
        const box = sp ? liveBoxById.get(sp.spliceBoxId) : null;
        const sA = sp ? liveStrandById.get(sp.strandAId) : null;
        const sB = sp ? liveStrandById.get(sp.strandBId) : null;
        const cA = sA ? liveCableById.get(sA.cableId) : null;
        const cB = sB ? liveCableById.get(sB.cableId) : null;
        const siteName = box ? liveSiteById.get(box.siteId)?.name ?? null : null;
        items.push({
          ...meta,
          kind: "remove",
          entityType: "splice",
          title: `Remove Splice in ${box?.name ?? `#${tid}`}`,
          subtitle:
            sp && sA && sB
              ? `${cA?.name ?? "?"}-${sA.label} ↔ ${cB?.name ?? "?"}-${sB.label}`
              : "Missing from live",
          siteId: box?.siteId ?? null,
          siteName,
        });
        break;
      }
      case "remove_connection": {
        const conn = liveConnById.get(tid);
        const portA = conn ? livePortById.get(conn.portAId) : null;
        const eqA = portA ? liveEqById.get(portA.equipmentId) : null;
        const siteName = conn ? liveSiteById.get(conn.siteId)?.name ?? null : null;
        items.push({
          ...meta,
          kind: "remove",
          entityType: "connection",
          title: `Disconnect: ${eqA?.name ?? "?"} : ${portA?.name ?? `#${tid}`}`,
          subtitle: conn ? `Kind: ${conn.kind}` : "Missing from live",
          siteId: conn?.siteId ?? null,
          siteName,
        });
        break;
      }
      case "remove_wireless_link": {
        const wl = liveWirelessLinkById.get(tid);
        const apEq = wl ? liveEqById.get(wl.apEquipmentId) : null;
        const stEq = wl ? liveEqById.get(wl.stationEquipmentId) : null;
        const siteId = apEq?.siteId ?? null;
        const siteName = siteId ? liveSiteById.get(siteId)?.name ?? null : null;
        items.push({
          ...meta,
          kind: "remove",
          entityType: "wireless_link",
          title: `Remove Wireless Link: ${wl?.name ?? `#${tid}`}`,
          subtitle: wl ? `${apEq?.name ?? "?"} ↔ ${stEq?.name ?? "?"}` : "Missing from live",
          siteId,
          siteName,
        });
        break;
      }
    }
  }

  return {
    totalAdditions,
    totalRemovals,
    bom,
    items,
  };
}

export function sortChangesForCloneAndApply(
  changes: ScenarioChangeRecord[]
): ScenarioChangeRecord[] {
  const order: Record<ScenarioOpType, number> = {
    remove_wireless_link: 0,
    remove_connection: 1,
    remove_splice: 2,
    remove_strand: 3,
    remove_cable: 4,
    remove_splice_box: 5,
    remove_port: 6,
    remove_equipment: 7,
    remove_site: 8,
    add_site: 9,
    add_equipment: 10,
    add_port: 11,
    add_cable: 12,
    add_strand: 13,
    add_splice_box: 14,
    add_splice: 15,
    add_connection: 16,
    add_wireless_link: 17,
  };
  return [...changes].sort((a, b) => {
    const diff = order[a.opType] - order[b.opType];
    return diff !== 0 ? diff : a.id - b.id;
  });
}

export function remapVirtualPayloadIds(
  opType: ScenarioOpType,
  payload: Record<string, unknown> | null,
  idMap: Map<number, number>
): Record<string, unknown> | null {
  if (!payload) return null;
  const copy: Record<string, unknown> = { ...payload };
  const mapRef = (val: unknown) => {
    if (typeof val === "number" && val < 0) {
      const mapped = idMap.get(val);
      if (mapped !== undefined) return mapped;
    }
    return val;
  };

  switch (opType) {
    case "add_equipment":
    case "add_splice_box":
      copy.siteId = mapRef(copy.siteId);
      break;
    case "add_port":
      copy.equipmentId = mapRef(copy.equipmentId);
      break;
    case "add_cable":
      copy.siteAId = mapRef(copy.siteAId);
      if (copy.siteBId !== undefined && copy.siteBId !== null) {
        copy.siteBId = mapRef(copy.siteBId);
      }
      break;
    case "add_strand":
      copy.cableId = mapRef(copy.cableId);
      break;
    case "add_splice":
      copy.spliceBoxId = mapRef(copy.spliceBoxId);
      copy.strandAId = mapRef(copy.strandAId);
      copy.strandBId = mapRef(copy.strandBId);
      break;
    case "add_connection":
      copy.siteId = mapRef(copy.siteId);
      copy.portAId = mapRef(copy.portAId);
      if (copy.strandId !== undefined && copy.strandId !== null) {
        copy.strandId = mapRef(copy.strandId);
      }
      if (copy.cableId !== undefined && copy.cableId !== null) {
        copy.cableId = mapRef(copy.cableId);
      }
      if (copy.portBId !== undefined && copy.portBId !== null) {
        copy.portBId = mapRef(copy.portBId);
      }
      break;
    case "add_wireless_link":
      copy.apEquipmentId = mapRef(copy.apEquipmentId);
      copy.stationEquipmentId = mapRef(copy.stationEquipmentId);
      break;
  }

  return copy;
}

export { cableTouchesSite, isIntraSiteCable };
