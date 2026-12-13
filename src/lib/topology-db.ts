import { asc } from "drizzle-orm";
import { db } from "@/db";
import { equipmentTemplates } from "@/db/schema";
import {
  deleteSiteWithDependenciesInTx,
  loadProjectedContext,
} from "./scenario-db";
import {
  buildTopologyGraphFromSnapshot,
  buildValidationContextFromSnapshot,
  LiveCableRow,
  LiveConnectionRow,
  LiveEquipmentRow,
  LivePortRow,
  LiveSiteRow,
  LiveStrandRow,
} from "./scenario-rules";
import {
  buildPigtailPeerMap,
  CableRef,
  ExistingConnectionRef,
  ExistingSpliceRef,
  isIntraSiteCable,
  StrandWithCable,
  TopologyGraph,
} from "./topology-rules";

export async function loadValidationContext(
  scenarioId: number | null = null
): Promise<{
  strandsById: Map<number, StrandWithCable>;
  cablesById: Map<number, CableRef>;
  splices: ExistingSpliceRef[];
  connections: ExistingConnectionRef[];
  portsById: Map<
    number,
    { id: number; siteId: number; label: string; portType: string }
  >;
}> {
  const { projected } = await loadProjectedContext(scenarioId);
  return buildValidationContextFromSnapshot(projected);
}

export async function loadTopologyGraph(
  scenarioId: number | null = null
): Promise<TopologyGraph> {
  const { projected } = await loadProjectedContext(scenarioId);
  return buildTopologyGraphFromSnapshot(projected);
}

export async function loadNetworkOverview(scenarioId: number | null = null) {
  const { projected, scenario } = await loadProjectedContext(scenarioId);

  const clusterNameMap = new Map(projected.clusters.map((c) => [c.id, c.name]));

  const strandCountByCable = new Map<number, number>();
  for (const s of projected.strands) {
    strandCountByCable.set(
      s.cableId,
      (strandCountByCable.get(s.cableId) ?? 0) + 1
    );
  }

  const removedStrandCountByCable = new Map<number, number>();
  for (const s of projected.removedLiveRows.strands) {
    removedStrandCountByCable.set(
      s.cableId,
      (removedStrandCountByCable.get(s.cableId) ?? 0) + 1
    );
  }

  const siteSummaries = projected.sites
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((site) => {
      const siteCables = projected.cables.filter(
        (c) => c.siteAId === site.id || c.siteBId === site.id
      );
      const interSiteCables = siteCables.filter((c) => !isIntraSiteCable(c));
      return {
        ...site,
        clusterName: clusterNameMap.get(site.clusterId) ?? "Unassigned",
        cableCount: interSiteCables.length,
        pigtailCount: siteCables.length - interSiteCables.length,
        spliceBoxCount: projected.spliceBoxes.filter((b) => b.siteId === site.id).length,
        equipmentCount: projected.equipment.filter((e) => e.siteId === site.id).length,
        connectionCount: projected.connections.filter((c) => c.siteId === site.id).length,
        changeStatus: projected.addedIds.sites.has(site.id)
          ? ("added" as const)
          : undefined,
      };
    });

  const siteCountByCluster = new Map<number, number>();
  for (const s of projected.sites) {
    siteCountByCluster.set(
      s.clusterId,
      (siteCountByCluster.get(s.clusterId) ?? 0) + 1
    );
  }

  return {
    activeScenario: scenario
      ? { id: scenario.id, name: scenario.name, description: scenario.description }
      : null,
    clusters: projected.clusters.map((c) => ({
      ...c,
      siteCount: siteCountByCluster.get(c.id) ?? 0,
    })),
    sites: siteSummaries,
    cables: projected.cables
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => ({
        ...c,
        strandCount: strandCountByCable.get(c.id) ?? 0,
        isIntraSite: isIntraSiteCable(c),
        changeStatus: projected.addedIds.cables.has(c.id)
          ? ("added" as const)
          : undefined,
      })),
    removedSites: projected.removedLiveRows.sites.map((s) => ({
      ...s,
      clusterName: clusterNameMap.get(s.clusterId) ?? "Unassigned",
    })),
    removedCables: projected.removedLiveRows.cables.map((c) => ({
      ...c,
      strandCount: removedStrandCountByCable.get(c.id) ?? 0,
      isIntraSite: isIntraSiteCable(c),
    })),
    wirelessLinks: (projected.wirelessLinks ?? []).map((wl) => {
      const apEq = projected.equipment.find((e) => e.id === wl.apEquipmentId);
      const stEq = projected.equipment.find((e) => e.id === wl.stationEquipmentId);
      return {
        ...wl,
        apSiteId: apEq?.siteId ?? null,
        stationSiteId: stEq?.siteId ?? null,
        apEquipmentName: apEq?.name ?? `#${wl.apEquipmentId}`,
        stationEquipmentName: stEq?.name ?? `#${wl.stationEquipmentId}`,
        ssid: apEq?.ssid || stEq?.ssid || null,
        frequency: apEq?.frequency || stEq?.frequency || null,
        channelWidth: apEq?.channelWidth || stEq?.channelWidth || null,
        changeStatus: projected.addedIds.wirelessLinks.has(wl.id)
          ? ("added" as const)
          : undefined,
      };
    }),
    removedWirelessLinks: projected.removedLiveRows.wirelessLinks.map((wl) => {
      const apEq =
        projected.equipment.find((e) => e.id === wl.apEquipmentId) ??
        projected.removedLiveRows.equipment.find((e) => e.id === wl.apEquipmentId);
      const stEq =
        projected.equipment.find((e) => e.id === wl.stationEquipmentId) ??
        projected.removedLiveRows.equipment.find((e) => e.id === wl.stationEquipmentId);
      return {
        ...wl,
        apSiteId: apEq?.siteId ?? null,
        stationSiteId: stEq?.siteId ?? null,
        apEquipmentName: apEq?.name ?? `#${wl.apEquipmentId}`,
        stationEquipmentName: stEq?.name ?? `#${wl.stationEquipmentId}`,
      };
    }),
  };
}

export interface PortConnectionDetail {
  id: number;
  kind: "strand" | "cable" | "port" | "external";
  label: string | null;
  summary: string;
  changeStatus?: "added";
  strand?: {
    id: number;
    label: string;
    colorHex: string;
    cableId: number;
    cableName: string;
    splicedToLabel?: string | null;
    splicedToColorHex?: string | null;
  };
  cable?: {
    id: number;
    name: string;
    category: string;
    remoteSiteName: string | null;
    farPortSummary?: string | null;
  };
  peerPort?: {
    id: number;
    name: string;
    equipmentId: number;
    equipmentName: string;
  };
  externalText?: string;
}

function buildPortConnectionDetail(params: {
  portId: number;
  siteId: number;
  allConns: LiveConnectionRow[];
  strandMap: Map<number, LiveStrandRow>;
  cableMap: Map<number, LiveCableRow>;
  siteMap: Map<number, LiveSiteRow>;
  eqMap: Map<number, LiveEquipmentRow>;
  portMap: Map<number, LivePortRow>;
  pigtailPeerMap: Map<number, { label: string; colorHex: string }>;
  addedConnIds: Set<number>;
}): PortConnectionDetail | null {
  const {
    portId,
    siteId,
    allConns,
    strandMap,
    cableMap,
    siteMap,
    eqMap,
    portMap,
    pigtailPeerMap,
    addedConnIds,
  } = params;

  const conn = allConns.find(
    (c) => c.portAId === portId || (c.kind === "port" && c.portBId === portId)
  );
  if (!conn) return null;

  const changeStatus = addedConnIds.has(conn.id) ? ("added" as const) : undefined;

  if (conn.kind === "strand" && conn.strandId) {
    const s = strandMap.get(conn.strandId);
    const c = s ? cableMap.get(s.cableId) : null;
    const peer =
      s && c?.category === "pigtail" ? pigtailPeerMap.get(s.id) : undefined;
    return {
      id: conn.id,
      kind: "strand",
      label: conn.label,
      changeStatus,
      summary: peer
        ? `${c?.name ?? "pigtail"} (${peer.label})`
        : c
        ? c.category === "pigtail" && c.name === s?.label
          ? c.name
          : `${c.name}-${s?.label ?? "?"}`
        : "Strand",
      strand: s
        ? {
            id: s.id,
            label: s.label,
            colorHex: s.colorHex,
            cableId: s.cableId,
            cableName: c?.name ?? "?",
            splicedToLabel: peer?.label ?? null,
            splicedToColorHex: peer?.colorHex ?? null,
          }
        : undefined,
    };
  }

  if (conn.kind === "cable" && conn.cableId) {
    const c = cableMap.get(conn.cableId);
    const intra = c ? isIntraSiteCable(c) : true;
    const remoteId =
      c && !intra ? (c.siteAId === siteId ? c.siteBId : c.siteAId) : null;
    const remoteSiteName = remoteId ? siteMap.get(remoteId)?.name ?? null : null;

    const farConn = allConns.find(
      (oc) =>
        oc.id !== conn.id && oc.kind === "cable" && oc.cableId === conn.cableId
    );
    const farPort = farConn ? portMap.get(farConn.portAId) : null;
    const farEq = farPort ? eqMap.get(farPort.equipmentId) : null;
    const farPortSummary =
      farPort && farEq ? `${farEq.name} ${farPort.name}` : null;

    return {
      id: conn.id,
      kind: "cable",
      label: conn.label,
      changeStatus,
      summary: c
        ? farPortSummary
          ? `${c.name} (${farPortSummary})`
          : remoteSiteName
          ? `${c.name} (${remoteSiteName})`
          : c.name
        : "Cable",
      cable: c
        ? {
            id: c.id,
            name: c.name,
            category: c.category,
            remoteSiteName,
            farPortSummary,
          }
        : undefined,
    };
  }

  if (conn.kind === "port" && conn.portBId) {
    const peerId = conn.portAId === portId ? conn.portBId : conn.portAId;
    const peerPort = portMap.get(peerId);
    const peerEq = peerPort ? eqMap.get(peerPort.equipmentId) : null;
    return {
      id: conn.id,
      kind: "port",
      label: conn.label,
      changeStatus,
      summary: `${peerEq?.name ?? "?"} : ${peerPort?.name ?? "?"}`,
      peerPort: peerPort
        ? {
            id: peerPort.id,
            name: peerPort.name,
            equipmentId: peerPort.equipmentId,
            equipmentName: peerEq?.name ?? "?",
          }
        : undefined,
    };
  }

  if (conn.kind === "external") {
    return {
      id: conn.id,
      kind: "external",
      label: conn.label,
      changeStatus,
      summary: conn.externalText ?? "External device",
      externalText: conn.externalText ?? "",
    };
  }

  return null;
}

export async function loadSiteDetail(
  siteId: number,
  scenarioId: number | null = null
) {
  const [{ projected, scenario }, allTemplates] = await Promise.all([
    loadProjectedContext(scenarioId),
    db.select().from(equipmentTemplates).orderBy(asc(equipmentTemplates.name)),
  ]);

  const siteRow = projected.sites.find((s) => s.id === siteId);
  if (!siteRow) return null;

  const clusterNameMap = new Map(projected.clusters.map((c) => [c.id, c.name]));
  const siteMap = new Map(projected.sites.map((s) => [s.id, s]));
  const siteCables = projected.cables
    .filter((c) => c.siteAId === siteId || c.siteBId === siteId)
    .sort((a, b) => a.name.localeCompare(b.name));
  const cableMap = new Map(projected.cables.map((c) => [c.id, c]));
  const strandMap = new Map(projected.strands.map((s) => [s.id, s]));
  const siteBoxes = projected.spliceBoxes
    .filter((b) => b.siteId === siteId)
    .sort((a, b) => a.name.localeCompare(b.name));
  const boxMap = new Map(siteBoxes.map((b) => [b.id, b]));
  const siteEq = projected.equipment
    .filter((e) => e.siteId === siteId)
    .sort((a, b) => a.name.localeCompare(b.name));
  const eqMap = new Map(projected.equipment.map((e) => [e.id, e]));
  const portMap = new Map(projected.ports.map((p) => [p.id, p]));

  const siteSplices = projected.splices.filter((sp) =>
    boxMap.has(sp.spliceBoxId)
  );
  const siteConns = projected.connections.filter((c) => c.siteId === siteId);

  const pigtailPeerMap = buildPigtailPeerMap(
    siteSplices,
    strandMap,
    cableMap
  );

  const describeStrandHere = (strandId: number) => {
    const terminations: Array<{
      kind: "splice" | "port";
      label: string;
      refId: number;
    }> = [];

    for (const sp of siteSplices) {
      if (sp.strandAId === strandId || sp.strandBId === strandId) {
        const box = boxMap.get(sp.spliceBoxId)!;
        const otherId = sp.strandAId === strandId ? sp.strandBId : sp.strandAId;
        const otherStrand = strandMap.get(otherId);
        const otherCable = otherStrand
          ? cableMap.get(otherStrand.cableId)
          : null;
        terminations.push({
          kind: "splice",
          label: `${box.name}: ${otherCable?.name ?? "?"}-${otherStrand?.label ?? "?"}`,
          refId: sp.id,
        });
      }
    }

    for (const conn of siteConns) {
      if (conn.kind === "strand" && conn.strandId === strandId) {
        const port = portMap.get(conn.portAId);
        const eqRow = port ? eqMap.get(port.equipmentId) : null;
        terminations.push({
          kind: "port",
          label: `${eqRow?.name ?? "?"} : ${port?.name ?? "?"}`,
          refId: conn.id,
        });
      }
    }

    return terminations;
  };

  const cablesDetailed = siteCables.map((c) => {
    const intra = isIntraSiteCable(c);
    const remoteSiteId = intra
      ? null
      : c.siteAId === siteId
      ? c.siteBId
      : c.siteAId;
    const remoteSite = remoteSiteId ? siteMap.get(remoteSiteId) ?? null : null;
    const cableTerminationsHere = siteConns
      .filter((conn) => conn.kind === "cable" && conn.cableId === c.id)
      .map((conn) => {
        const port = portMap.get(conn.portAId);
        const eqRow = port ? eqMap.get(port.equipmentId) : null;
        return {
          refId: conn.id,
          label: `${eqRow?.name ?? "?"} : ${port?.name ?? "?"}`,
        };
      });

    const strands =
      c.category === "fiber" || c.category === "pigtail"
        ? projected.strands
            .filter((s) => s.cableId === c.id)
            .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
            .map((s) => {
              const terminationsHere = describeStrandHere(s.id);
              const maxHere = intra ? 2 : 1;
              const peer =
                c.category === "pigtail" ? pigtailPeerMap.get(s.id) : undefined;
              return {
                ...s,
                splicedToLabel: peer?.label ?? null,
                splicedToColorHex: peer?.colorHex ?? null,
                terminationsHere,
                availableHere: terminationsHere.length < maxHere,
                changeStatus: projected.addedIds.strands.has(s.id)
                  ? ("added" as const)
                  : undefined,
              };
            })
        : [];

    const maxCableHere = intra ? 2 : 1;

    return {
      ...c,
      isIntraSite: intra,
      remoteSite: remoteSite
        ? { id: remoteSite.id, name: remoteSite.name }
        : null,
      strands,
      cableTerminationsHere,
      availableAsCableHere: cableTerminationsHere.length < maxCableHere,
      changeStatus: projected.addedIds.cables.has(c.id)
        ? ("added" as const)
        : undefined,
    };
  });

  const spliceBoxesDetailed = siteBoxes.map((box) => {
    const boxSplices = siteSplices
      .filter((sp) => sp.spliceBoxId === box.id)
      .map((sp) => {
        const sA = strandMap.get(sp.strandAId);
        const sB = strandMap.get(sp.strandBId);
        const cA = sA ? cableMap.get(sA.cableId) : null;
        const cB = sB ? cableMap.get(sB.cableId) : null;
        const colorMismatch =
          sA &&
          sB &&
          cA?.category === "fiber" &&
          cB?.category === "fiber" &&
          sA.label.toLowerCase() !== sB.label.toLowerCase();

        return {
          ...sp,
          colorMismatch: Boolean(colorMismatch),
          changeStatus: projected.addedIds.splices.has(sp.id)
            ? ("added" as const)
            : undefined,
          strandA: sA
            ? {
                id: sA.id,
                label: sA.label,
                colorHex: sA.colorHex,
                cableId: sA.cableId,
                cableName: cA?.name ?? "?",
                cableCategory: cA?.category ?? "fiber",
                splicedToLabel:
                  cA?.category === "pigtail"
                    ? pigtailPeerMap.get(sA.id)?.label ?? null
                    : null,
                splicedToColorHex:
                  cA?.category === "pigtail"
                    ? pigtailPeerMap.get(sA.id)?.colorHex ?? null
                    : null,
              }
            : null,
          strandB: sB
            ? {
                id: sB.id,
                label: sB.label,
                colorHex: sB.colorHex,
                cableId: sB.cableId,
                cableName: cB?.name ?? "?",
                cableCategory: cB?.category ?? "fiber",
                splicedToLabel:
                  cB?.category === "pigtail"
                    ? pigtailPeerMap.get(sB.id)?.label ?? null
                    : null,
                splicedToColorHex:
                  cB?.category === "pigtail"
                    ? pigtailPeerMap.get(sB.id)?.colorHex ?? null
                    : null,
              }
            : null,
        };
      });

    return {
      ...box,
      splices: boxSplices,
      changeStatus: projected.addedIds.spliceBoxes.has(box.id)
        ? ("added" as const)
        : undefined,
    };
  });

  const equipmentDetailed = siteEq.map((eqRow) => {
    const ports = projected.ports
      .filter((p) => p.equipmentId === eqRow.id)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
      .map((p) => ({
        ...p,
        changeStatus: projected.addedIds.ports.has(p.id)
          ? ("added" as const)
          : undefined,
        connection: buildPortConnectionDetail({
          portId: p.id,
          siteId,
          allConns: projected.connections,
          strandMap,
          cableMap,
          siteMap,
          eqMap,
          portMap,
          pigtailPeerMap,
          addedConnIds: projected.addedIds.connections,
        }),
      }));

    return {
      ...eqRow,
      ports,
      changeStatus: projected.addedIds.equipment.has(eqRow.id)
        ? ("added" as const)
        : undefined,
    };
  });

  // Collect direct planned removals relevant to this site so the user can see & undo them
  const removedEqMap = new Map(
    [...projected.equipment, ...projected.removedLiveRows.equipment].map((e) => [
      e.id,
      e,
    ])
  );
  const removedPortMap = new Map(
    [...projected.ports, ...projected.removedLiveRows.ports].map((p) => [
      p.id,
      p,
    ])
  );
  const removedCableMap = new Map(
    [...projected.cables, ...projected.removedLiveRows.cables].map((c) => [
      c.id,
      c,
    ])
  );
  const removedBoxMap = new Map(
    [...projected.spliceBoxes, ...projected.removedLiveRows.spliceBoxes].map(
      (b) => [b.id, b]
    )
  );
  const removedStrandMap = new Map(
    [...projected.strands, ...projected.removedLiveRows.strands].map((s) => [
      s.id,
      s,
    ])
  );

  const plannedRemovals: Array<{
    changeId: number;
    entityType: string;
    label: string;
    direct: boolean;
  }> = [];

  for (const c of projected.removedLiveRows.cables) {
    if (c.direct && (c.siteAId === siteId || c.siteBId === siteId)) {
      plannedRemovals.push({
        changeId: c.changeId,
        entityType: "Cable",
        label: `${c.name} (${c.category})`,
        direct: true,
      });
    }
  }
  for (const eq of projected.removedLiveRows.equipment) {
    if (eq.direct && eq.siteId === siteId) {
      plannedRemovals.push({
        changeId: eq.changeId,
        entityType: "Equipment",
        label: `${eq.name} (${eq.type})`,
        direct: true,
      });
    }
  }
  for (const port of projected.removedLiveRows.ports) {
    if (!port.direct) continue;
    const eq = removedEqMap.get(port.equipmentId);
    if (eq?.siteId === siteId) {
      plannedRemovals.push({
        changeId: port.changeId,
        entityType: "Port",
        label: `${eq.name} : ${port.name}`,
        direct: true,
      });
    }
  }
  for (const box of projected.removedLiveRows.spliceBoxes) {
    if (box.direct && box.siteId === siteId) {
      plannedRemovals.push({
        changeId: box.changeId,
        entityType: "Splice Box",
        label: box.name,
        direct: true,
      });
    }
  }
  for (const sp of projected.removedLiveRows.splices) {
    if (!sp.direct) continue;
    const box = removedBoxMap.get(sp.spliceBoxId);
    if (box?.siteId === siteId) {
      const sA = removedStrandMap.get(sp.strandAId);
      const sB = removedStrandMap.get(sp.strandBId);
      const cA = sA ? removedCableMap.get(sA.cableId) : null;
      const cB = sB ? removedCableMap.get(sB.cableId) : null;
      plannedRemovals.push({
        changeId: sp.changeId,
        entityType: "Splice",
        label: `${box.name}: ${cA?.name ?? "?"}-${sA?.label ?? "?"} ↔ ${cB?.name ?? "?"}-${sB?.label ?? "?"}`,
        direct: true,
      });
    }
  }
  for (const conn of projected.removedLiveRows.connections) {
    if (conn.direct && conn.siteId === siteId) {
      const port = removedPortMap.get(conn.portAId);
      const eq = port ? removedEqMap.get(port.equipmentId) : null;
      plannedRemovals.push({
        changeId: conn.changeId,
        entityType: "Connection",
        label: `${eq?.name ?? "?"} : ${port?.name ?? "?"}`,
        direct: true,
      });
    }
  }
  for (const wl of projected.removedLiveRows.wirelessLinks) {
    if (!wl.direct) continue;
    const apEq = eqMap.get(wl.apEquipmentId) ?? removedEqMap.get(wl.apEquipmentId);
    const stEq =
      eqMap.get(wl.stationEquipmentId) ?? removedEqMap.get(wl.stationEquipmentId);
    if (apEq?.siteId === siteId || stEq?.siteId === siteId) {
      plannedRemovals.push({
        changeId: wl.changeId,
        entityType: "Wireless Link",
        label: `${wl.name} (${apEq?.name ?? "?"} ↔ ${stEq?.name ?? "?"})`,
        direct: true,
      });
    }
  }

  const clusterSiteIds = new Set(
    projected.sites
      .filter((s) => s.clusterId === siteRow.clusterId)
      .map((s) => s.id)
  );
  const clusterWirelessRadios = projected.equipment
    .filter((e) => e.type === "wireless_radio" && clusterSiteIds.has(e.siteId))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((e) => ({
      id: e.id,
      name: e.name,
      model: e.model,
      siteId: e.siteId,
      siteName: siteMap.get(e.siteId)?.name ?? "Unknown",
      ssid: e.ssid ?? null,
      frequency: e.frequency ?? null,
      wirelessMode: e.wirelessMode ?? null,
    }));

  const siteWirelessLinks = (projected.wirelessLinks ?? [])
    .filter((wl) => {
      const apEq = eqMap.get(wl.apEquipmentId);
      const stEq = eqMap.get(wl.stationEquipmentId);
      return apEq?.siteId === siteId || stEq?.siteId === siteId;
    })
    .map((wl) => {
      const apEq = eqMap.get(wl.apEquipmentId);
      const stEq = eqMap.get(wl.stationEquipmentId);
      return {
        ...wl,
        apEquipmentName: apEq?.name ?? `#${wl.apEquipmentId}`,
        apSiteId: apEq?.siteId ?? null,
        apSiteName: apEq ? siteMap.get(apEq.siteId)?.name ?? "Unknown" : "Unknown",
        stationEquipmentName: stEq?.name ?? `#${wl.stationEquipmentId}`,
        stationSiteId: stEq?.siteId ?? null,
        stationSiteName: stEq
          ? siteMap.get(stEq.siteId)?.name ?? "Unknown"
          : "Unknown",
        ssid: apEq?.ssid || stEq?.ssid || null,
        frequency: apEq?.frequency || stEq?.frequency || null,
        channelWidth: apEq?.channelWidth || stEq?.channelWidth || null,
        changeStatus: projected.addedIds.wirelessLinks.has(wl.id)
          ? ("added" as const)
          : undefined,
      };
    });

  return {
    activeScenario: scenario
      ? { id: scenario.id, name: scenario.name, description: scenario.description }
      : null,
    site: {
      ...siteRow,
      clusterName: clusterNameMap.get(siteRow.clusterId) ?? "Unassigned",
      changeStatus: projected.addedIds.sites.has(siteRow.id)
        ? ("added" as const)
        : undefined,
    },
    allSites: projected.sites
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((s) => ({
        id: s.id,
        name: s.name,
        clusterId: s.clusterId,
      })),
    cables: cablesDetailed,
    spliceBoxes: spliceBoxesDetailed,
    equipment: equipmentDetailed,
    wirelessLinks: siteWirelessLinks,
    clusterWirelessRadios,
    equipmentTemplates: allTemplates,
    plannedRemovals,
  };
}

export async function loadEquipmentInventory(
  filterSiteId?: number,
  scenarioId: number | null = null,
  filterClusterId: number | null = null
) {
  const { projected } = await loadProjectedContext(scenarioId);

  const siteMap = new Map(projected.sites.map((s) => [s.id, s]));
  const clusterSiteIds =
    filterClusterId !== null
      ? new Set(
          projected.sites
            .filter((s) => s.clusterId === filterClusterId)
            .map((s) => s.id)
        )
      : null;
  const cableMap = new Map(projected.cables.map((c) => [c.id, c]));
  const strandMap = new Map(projected.strands.map((s) => [s.id, s]));
  const eqMap = new Map(projected.equipment.map((e) => [e.id, e]));
  const portMap = new Map(projected.ports.map((p) => [p.id, p]));
  const pigtailPeerMap = buildPigtailPeerMap(
    projected.splices,
    strandMap,
    cableMap
  );

  const filteredEq = projected.equipment
    .filter(
      (e) =>
        (!filterSiteId || e.siteId === filterSiteId) &&
        (!clusterSiteIds || clusterSiteIds.has(e.siteId))
    )
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name));

  return filteredEq.map((eqRow) => ({
    ...eqRow,
    siteName: siteMap.get(eqRow.siteId)?.name ?? "Unknown",
    changeStatus: projected.addedIds.equipment.has(eqRow.id)
      ? ("added" as const)
      : undefined,
    ports: projected.ports
      .filter((p) => p.equipmentId === eqRow.id)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
      .map((p) => ({
        ...p,
        changeStatus: projected.addedIds.ports.has(p.id)
          ? ("added" as const)
          : undefined,
        connection: buildPortConnectionDetail({
          portId: p.id,
          siteId: eqRow.siteId,
          allConns: projected.connections,
          strandMap,
          cableMap,
          siteMap,
          eqMap,
          portMap,
          pigtailPeerMap,
          addedConnIds: projected.addedIds.connections,
        }),
      })),
  }));
}

export async function loadCablesList(
  scenarioId: number | null = null,
  filterClusterId: number | null = null
) {
  const { projected, scenario } = await loadProjectedContext(scenarioId);

  const clusterMap = new Map(projected.clusters.map((c) => [c.id, c.name]));
  const siteMap = new Map(projected.sites.map((s) => [s.id, s.name]));
  const clusterSiteIds =
    filterClusterId !== null
      ? new Set(
          projected.sites
            .filter((s) => s.clusterId === filterClusterId)
            .map((s) => s.id)
        )
      : null;
  const cableMap = new Map(projected.cables.map((c) => [c.id, c]));
  const strandMap = new Map(projected.strands.map((s) => [s.id, s]));
  const pigtailPeerMap = buildPigtailPeerMap(
    projected.splices,
    strandMap,
    cableMap
  );

  const rows = projected.cables
    .filter((c) => !clusterSiteIds || clusterSiteIds.has(c.siteAId))
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({
      ...c,
      siteAName: siteMap.get(c.siteAId) ?? "?",
      siteBName: c.siteBId ? siteMap.get(c.siteBId) ?? "?" : null,
      changeStatus: projected.addedIds.cables.has(c.id)
        ? ("added" as const)
        : undefined,
      strands:
        c.category === "fiber" || c.category === "pigtail"
          ? projected.strands
              .filter((s) => s.cableId === c.id)
              .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
              .map((s) => {
                const peer =
                  c.category === "pigtail" ? pigtailPeerMap.get(s.id) : undefined;
                return {
                  ...s,
                  splicedToLabel: peer?.label ?? null,
                  splicedToColorHex: peer?.colorHex ?? null,
                };
              })
          : [],
    }));

  const sites = projected.sites
    .filter((s) => filterClusterId === null || s.clusterId === filterClusterId)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => ({
      id: s.id,
      name: s.name,
      clusterId: s.clusterId,
      clusterName: clusterMap.get(s.clusterId) ?? "Unassigned",
    }));

  const removedCables = projected.removedLiveRows.cables
    .filter((c) => c.direct && (!clusterSiteIds || clusterSiteIds.has(c.siteAId)))
    .map((c) => ({
      id: c.id,
      changeId: c.changeId,
      name: c.name,
      category: c.category,
      siteAName: siteMap.get(c.siteAId) ?? "?",
      siteBName: c.siteBId ? siteMap.get(c.siteBId) ?? "?" : null,
    }));

  return {
    activeScenario: scenario
      ? { id: scenario.id, name: scenario.name }
      : null,
    cables: rows,
    sites,
    removedCables,
  };
}

export async function loadSpliceBoxesList(
  filterSiteId?: number,
  scenarioId: number | null = null,
  filterClusterId: number | null = null
) {
  const { projected, scenario } = await loadProjectedContext(scenarioId);

  const siteMap = new Map(projected.sites.map((s) => [s.id, s.name]));
  const clusterSiteIds =
    filterClusterId !== null
      ? new Set(
          projected.sites
            .filter((s) => s.clusterId === filterClusterId)
            .map((s) => s.id)
        )
      : null;
  const strandMap = new Map(projected.strands.map((s) => [s.id, s]));
  const cableMap = new Map(projected.cables.map((c) => [c.id, c]));
  const pigtailPeerMap = buildPigtailPeerMap(
    projected.splices,
    strandMap,
    cableMap
  );

  const boxes = projected.spliceBoxes
    .filter(
      (b) =>
        (!filterSiteId || b.siteId === filterSiteId) &&
        (!clusterSiteIds || clusterSiteIds.has(b.siteId))
    )
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name));

  const spliceBoxes = boxes.map((b) => ({
    ...b,
    siteName: siteMap.get(b.siteId) ?? "?",
    changeStatus: projected.addedIds.spliceBoxes.has(b.id)
      ? ("added" as const)
      : undefined,
    splices: projected.splices
      .filter((sp) => sp.spliceBoxId === b.id)
      .sort((a, b) => a.id - b.id)
      .map((sp) => {
        const sA = strandMap.get(sp.strandAId);
        const sB = strandMap.get(sp.strandBId);
        const cA = sA ? cableMap.get(sA.cableId) : null;
        const cB = sB ? cableMap.get(sB.cableId) : null;
        return {
          id: sp.id,
          tray: sp.tray,
          changeStatus: projected.addedIds.splices.has(sp.id)
            ? ("added" as const)
            : undefined,
          strandA: sA
            ? {
                label: sA.label,
                colorHex: sA.colorHex,
                cableName: cA?.name ?? "?",
                splicedToLabel:
                  cA?.category === "pigtail"
                    ? pigtailPeerMap.get(sA.id)?.label ?? null
                    : null,
                splicedToColorHex:
                  cA?.category === "pigtail"
                    ? pigtailPeerMap.get(sA.id)?.colorHex ?? null
                    : null,
              }
            : null,
          strandB: sB
            ? {
                label: sB.label,
                colorHex: sB.colorHex,
                cableName: cB?.name ?? "?",
                splicedToLabel:
                  cB?.category === "pigtail"
                    ? pigtailPeerMap.get(sB.id)?.label ?? null
                    : null,
                splicedToColorHex:
                  cB?.category === "pigtail"
                    ? pigtailPeerMap.get(sB.id)?.colorHex ?? null
                    : null,
              }
            : null,
        };
      }),
  }));

  const sites = projected.sites
    .filter((s) => filterClusterId === null || s.clusterId === filterClusterId)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => ({ id: s.id, name: s.name }));

  const removedBoxes = projected.removedLiveRows.spliceBoxes
    .filter((b) => b.direct && (!clusterSiteIds || clusterSiteIds.has(b.siteId)))
    .map((b) => ({
      id: b.id,
      changeId: b.changeId,
      name: b.name,
      siteName: siteMap.get(b.siteId) ?? "?",
    }));

  return {
    activeScenario: scenario
      ? { id: scenario.id, name: scenario.name }
      : null,
    spliceBoxes,
    sites,
    removedBoxes,
  };
}

/**
 * Deletes a site along with all dependent equipment, ports, splice boxes,
 * cables to/from the site, strands, splices, and connections inside one transaction.
 */
export async function deleteSiteWithDependencies(
  siteId: number
): Promise<boolean> {
  return db.transaction((tx) => deleteSiteWithDependenciesInTx(tx, siteId));
}
