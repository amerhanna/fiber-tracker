import { describe, expect, it } from "vitest";
import {
  buildScenarioDiffSummary,
  buildTopologyGraphFromSnapshot,
  findDependentChangeIds,
  findPlannedDependentsOfLiveRemoval,
  LiveNetworkSnapshot,
  projectNetworkSnapshot,
  ScenarioChangeRecord,
  validateScenarioConflicts,
} from "../scenario-rules";
import { traceFromStart } from "../topology-rules";

function makeBaseLiveNetwork(): LiveNetworkSnapshot {
  return {
    clusters: [{ id: 1, name: "Metro", notes: null }],
    sites: [
      { id: 1, clusterId: 1, name: "Site 1", address: null, notes: null, mapX: 100, mapY: 100 },
      { id: 2, clusterId: 1, name: "Site 2", address: null, notes: null, mapX: 300, mapY: 100 },
    ],
    cables: [
      {
        id: 10,
        name: "ETH-1-2",
        category: "ethernet",
        siteAId: 1,
        siteBId: 2,
        notes: "Existing copper uplink",
      },
    ],
    strands: [],
    spliceBoxes: [],
    splices: [],
    equipment: [
      {
        id: 20,
        siteId: 1,
        name: "Switch 1",
        type: "switch",
        model: "SW-24",
        addressable: true,
        ipAddress: "10.0.0.1",
        macAddress: null,
        notes: null,
      },
      {
        id: 21,
        siteId: 2,
        name: "Switch 2",
        type: "switch",
        model: "SW-24",
        addressable: true,
        ipAddress: "10.0.0.2",
        macAddress: null,
        notes: null,
      },
    ],
    ports: [
      { id: 101, equipmentId: 20, name: "eth1", portType: "ethernet", colorHex: null, sortOrder: 1, notes: null },
      { id: 102, equipmentId: 20, name: "sfp1", portType: "sfp", colorHex: null, sortOrder: 2, notes: null },
      { id: 201, equipmentId: 21, name: "eth1", portType: "ethernet", colorHex: null, sortOrder: 1, notes: null },
      { id: 202, equipmentId: 21, name: "sfp1", portType: "sfp", colorHex: null, sortOrder: 2, notes: null },
    ],
    connections: [
      { id: 301, siteId: 1, portAId: 101, kind: "cable", strandId: null, cableId: 10, portBId: null, externalText: null, label: null },
      { id: 302, siteId: 2, portAId: 201, kind: "cable", strandId: null, cableId: 10, portBId: null, externalText: null, label: null },
    ],
  };
}

function ch(
  id: number,
  opType: ScenarioChangeRecord["opType"],
  targetId: number | null,
  payload: Record<string, unknown> | null
): ScenarioChangeRecord {
  return {
    id,
    scenarioId: 1,
    opType,
    targetId,
    payload,
    createdByUserId: 1,
    createdByName: "Operator",
    createdByUsername: "admin",
    createdAt: "2026-12-11T00:00:00.000Z",
  };
}

describe("scenario-rules", () => {
  it("models Ethernet -> Media Converters + Pigtails + Splice Boxes + Fiber Drop swap and traces end-to-end", () => {
    const live = makeBaseLiveNetwork();
    const changes: ScenarioChangeRecord[] = [
      // Remove existing ethernet cable (frees port 101 & port 201)
      ch(1, "remove_cable", 10, null),
      // Media Converter 1 at Site 1
      ch(2, "add_equipment", null, { siteId: 1, name: "MC-1", type: "media_converter", model: "MC-1G", addressable: false }),
      ch(3, "add_port", null, { equipmentId: -2, name: "eth1", portType: "ethernet", sortOrder: 1 }),
      ch(4, "add_port", null, { equipmentId: -2, name: "fiber1", portType: "fiber", sortOrder: 2 }),
      // Media Converter 2 at Site 2
      ch(5, "add_equipment", null, { siteId: 2, name: "MC-2", type: "media_converter", model: "MC-1G", addressable: false }),
      ch(6, "add_port", null, { equipmentId: -5, name: "eth1", portType: "ethernet", sortOrder: 1 }),
      ch(7, "add_port", null, { equipmentId: -5, name: "fiber1", portType: "fiber", sortOrder: 2 }),
      // 2 Patch cables
      ch(8, "add_cable", null, { name: "Patch-1", category: "ethernet", siteAId: 1, siteBId: 1 }),
      ch(9, "add_cable", null, { name: "Patch-2", category: "ethernet", siteAId: 2, siteBId: 2 }),
      // 2 Splice boxes
      ch(10, "add_splice_box", null, { siteId: 1, name: "Box-1" }),
      ch(11, "add_splice_box", null, { siteId: 2, name: "Box-2" }),
      // 2 Pigtails + 1 Strand each
      ch(12, "add_cable", null, { name: "Pigtail-1", category: "pigtail", siteAId: 1, siteBId: 1 }),
      ch(13, "add_strand", null, { cableId: -12, label: "Pigtail-1", colorHex: "#e2e8f0", sortOrder: 1 }),
      ch(14, "add_cable", null, { name: "Pigtail-2", category: "pigtail", siteAId: 2, siteBId: 2 }),
      ch(15, "add_strand", null, { cableId: -14, label: "Pigtail-2", colorHex: "#e2e8f0", sortOrder: 1 }),
      // 1 Fiber drop cable between Site 1 and Site 2 + 1 strand
      ch(16, "add_cable", null, { name: "Fiber-1-2", category: "fiber", siteAId: 1, siteBId: 2 }),
      ch(17, "add_strand", null, { cableId: -16, label: "blue", colorHex: "#2563eb", sortOrder: 1 }),
      // 2 Splices
      ch(18, "add_splice", null, { spliceBoxId: -10, strandAId: -13, strandBId: -17, tray: "1" }),
      ch(19, "add_splice", null, { spliceBoxId: -11, strandAId: -15, strandBId: -17, tray: "1" }),
      // Connections: Switch 1 -> Patch-1 -> MC-1 -> Pigtail-1 ... Pigtail-2 -> MC-2 -> Patch-2 -> Switch 2
      ch(20, "add_connection", null, { siteId: 1, portAId: 101, kind: "cable", cableId: -8 }),
      ch(21, "add_connection", null, { siteId: 1, portAId: -3, kind: "cable", cableId: -8 }),
      ch(22, "add_connection", null, { siteId: 1, portAId: -4, kind: "strand", strandId: -13 }),
      ch(23, "add_connection", null, { siteId: 2, portAId: -7, kind: "strand", strandId: -15 }),
      ch(24, "add_connection", null, { siteId: 2, portAId: -6, kind: "cable", cableId: -9 }),
      ch(25, "add_connection", null, { siteId: 2, portAId: 201, kind: "cable", cableId: -9 }),
    ];

    const conflicts = validateScenarioConflicts(live, changes);
    expect(conflicts).toEqual([]);

    const projected = projectNetworkSnapshot(live, changes);
    expect(projected.cables.some((c) => c.id === 10)).toBe(false);
    expect(projected.removedLiveRows.cables.map((c) => c.id)).toEqual([10]);
    expect(projected.removedLiveRows.connections.map((c) => c.id)).toEqual([301, 302]);

    const graph = buildTopologyGraphFromSnapshot(projected);
    const hops = traceFromStart(graph, { type: "port", id: 101 });

    // Trace should walk Switch 1:eth1 -> Patch-1 -> MC-1 (bridge) -> Pigtail-1 -> Box-1 -> Fiber-1-2 -> Box-2 -> Pigtail-2 -> MC-2 (bridge) -> Patch-2 -> Switch 2:eth1
    expect(hops.some((h) => h.cableName === "Fiber-1-2" && h.isInterSite)).toBe(true);
    expect(hops.some((h) => h.equipmentName === "MC-1" && h.kind === "device_bridge")).toBe(true);
    expect(hops.some((h) => h.equipmentName === "MC-2" && h.kind === "device_bridge")).toBe(true);
    expect(hops.some((h) => h.equipmentName === "Switch 2" && h.portName === "eth1")).toBe(true);

    const diff = buildScenarioDiffSummary(live, projected, changes);
    expect(diff.bom.equipmentAddedByType).toEqual({ media_converter: 2 });
    expect(diff.bom.cablesRemovedByCategory).toEqual({ ethernet: 1 });
    expect(diff.bom.cablesAddedByCategory).toEqual({ ethernet: 2, pigtail: 2, fiber: 1 });
    expect(diff.bom.spliceBoxesAdded).toBe(2);
    expect(diff.bom.splicesAdded).toBe(2);
    expect(diff.items[0].createdByUsername).toBe("admin");
  });

  it("supports planning a brand-new site and connecting it via fiber", () => {
    const live = makeBaseLiveNetwork();
    const changes: ScenarioChangeRecord[] = [
      ch(1, "add_site", null, { clusterId: 1, name: "Site 3", address: "Oak St", mapX: 200, mapY: 250 }),
      ch(2, "add_equipment", null, { siteId: -1, name: "ONT-3", type: "ont", addressable: true, ipAddress: "10.0.0.3" }),
      ch(3, "add_port", null, { equipmentId: -2, name: "sfp1", portType: "sfp", sortOrder: 1 }),
      ch(4, "add_cable", null, { name: "Trunk-1-3", category: "fiber", siteAId: 1, siteBId: -1 }),
      ch(5, "add_strand", null, { cableId: -4, label: "blue", colorHex: "#2563eb", sortOrder: 1 }),
      ch(6, "add_connection", null, { siteId: 1, portAId: 102, kind: "strand", strandId: -5 }),
      ch(7, "add_connection", null, { siteId: -1, portAId: -3, kind: "strand", strandId: -5 }),
    ];

    const conflicts = validateScenarioConflicts(live, changes);
    expect(conflicts).toEqual([]);

    const projected = projectNetworkSnapshot(live, changes);
    const graph = buildTopologyGraphFromSnapshot(projected);
    const hops = traceFromStart(graph, { type: "port", id: 102 });
    expect(hops.some((h) => h.siteName === "Site 3" && h.equipmentName === "ONT-3")).toBe(true);
  });

  it("detects conflicts when Live changes underneath a scenario", () => {
    const live = makeBaseLiveNetwork();
    // Scenario planned removing cable 10 and connecting port 101 to a new cable
    const changes: ScenarioChangeRecord[] = [
      ch(1, "remove_cable", 10, null),
      ch(2, "add_cable", null, { name: "Direct-Fiber", category: "fiber", siteAId: 1, siteBId: 2 }),
      ch(3, "add_strand", null, { cableId: -2, label: "blue", colorHex: "#2563eb", sortOrder: 1 }),
      ch(4, "add_connection", null, { siteId: 1, portAId: 101, kind: "strand", strandId: -3 }),
    ];

    // Simulate another scenario already applied: cable 10 removed and port 101 connected to something else in Live
    const mutatedLive: LiveNetworkSnapshot = {
      ...live,
      cables: [
        { id: 99, name: "Other-Fiber", category: "fiber", siteAId: 1, siteBId: 2, notes: null },
      ],
      strands: [
        { id: 991, cableId: 99, label: "blue", colorHex: "#2563eb", sortOrder: 1, notes: null },
      ],
      connections: [
        { id: 999, siteId: 1, portAId: 101, kind: "strand", strandId: 991, cableId: null, portBId: null, externalText: null, label: null },
      ],
    };

    const conflicts = validateScenarioConflicts(mutatedLive, changes);
    expect(conflicts.some((c) => c.code === "MISSING_LIVE_TARGET")).toBe(true);
    expect(conflicts.some((c) => c.code === "CONNECTION_CONFLICT")).toBe(true);
  });

  it("resolves transitive dependent change IDs for cascade undo and live removals", () => {
    const live = makeBaseLiveNetwork();
    const changes: ScenarioChangeRecord[] = [
      ch(1, "add_equipment", null, { siteId: 1, name: "MC-1", type: "media_converter" }),
      ch(2, "add_port", null, { equipmentId: -1, name: "eth1", portType: "ethernet" }),
      ch(3, "add_connection", null, { siteId: 1, portAId: -2, kind: "external", externalText: "test" }),
      ch(4, "add_connection", null, { siteId: 1, portAId: 102, kind: "cable", cableId: 10 }),
    ];

    const eqDeps = findDependentChangeIds(changes, 1);
    expect(Array.from(eqDeps).sort((a, b) => a - b)).toEqual([1, 2, 3]);

    const liveCableRemovalDeps = findPlannedDependentsOfLiveRemoval(
      live,
      changes,
      "remove_cable",
      10
    );
    expect(Array.from(liveCableRemovalDeps)).toEqual([4]);
  });

  it("projects wireless_radio equipment and PtP wireless_links with cluster validation", () => {
    const live = makeBaseLiveNetwork();
    const changes: ScenarioChangeRecord[] = [
      ch(1, "add_equipment", null, {
        siteId: 1,
        name: "PBE-A",
        type: "wireless_radio",
        model: "PBE-5AC-Gen2",
        addressable: true,
        ipAddress: "10.10.0.1",
        subnetMask: "255.255.255.0",
        gateway: "10.10.0.254",
        ssid: "PtP-Backhaul",
        frequency: "5800 MHz",
        channelWidth: "40 MHz",
        wirelessMode: "bridge",
      }),
      ch(2, "add_equipment", null, {
        siteId: 2,
        name: "PBE-B",
        type: "wireless_radio",
        model: "PBE-5AC-Gen2",
        addressable: true,
        ipAddress: "10.10.0.2",
        ssid: "PtP-Backhaul",
      }),
      ch(3, "add_wireless_link", null, {
        name: "Link-A-B",
        apEquipmentId: -1,
        stationEquipmentId: -2,
      }),
    ];

    const projected = projectNetworkSnapshot(live, changes);
    expect(projected.wirelessLinks).toHaveLength(1);
    expect(projected.equipment.find((e) => e.id === -1)).toMatchObject({
      subnetMask: "255.255.255.0",
      gateway: "10.10.0.254",
      ssid: "PtP-Backhaul",
      frequency: "5800 MHz",
      channelWidth: "40 MHz",
      wirelessMode: "bridge",
    });

    const conflicts = validateScenarioConflicts(live, changes);
    expect(conflicts).toHaveLength(0);

    const diff = buildScenarioDiffSummary(live, projected, changes);
    expect(diff.bom.wirelessLinksAdded).toBe(1);
    expect(diff.bom.equipmentAddedByType.wireless_radio).toBe(2);
  });
});
