import { asc, eq, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import {
  cables,
  cableStrands,
  clusters,
  connections,
  equipment,
  equipmentPorts,
  equipmentTemplates,
  sites,
  spliceBoxes,
  splices,
} from "@/db/schema";
import {
  buildPigtailPeerMap,
  CableRef,
  ExistingConnectionRef,
  ExistingSpliceRef,
  isIntraSiteCable,
  StrandWithCable,
  TopologyGraph,
} from "./topology-rules";

export async function loadValidationContext(): Promise<{
  strandsById: Map<number, StrandWithCable>;
  cablesById: Map<number, CableRef>;
  splices: ExistingSpliceRef[];
  connections: ExistingConnectionRef[];
  portsById: Map<number, { id: number; siteId: number; label: string }>;
}> {
  const [allCables, allStrands, allBoxes, allSplices, allConns, allEq, allPorts] =
    await Promise.all([
      db.select().from(cables),
      db.select().from(cableStrands),
      db.select().from(spliceBoxes),
      db.select().from(splices),
      db.select().from(connections),
      db.select().from(equipment),
      db.select().from(equipmentPorts),
    ]);

  const cableMap = new Map(allCables.map((c) => [c.id, c]));
  const boxMap = new Map(allBoxes.map((b) => [b.id, b]));
  const eqMap = new Map(allEq.map((e) => [e.id, e]));

  const strandsById = new Map<number, StrandWithCable>();
  const cablesById = new Map<number, CableRef>();
  for (const c of allCables) {
    cablesById.set(c.id, {
      id: c.id,
      name: c.name,
      category: c.category,
      siteAId: c.siteAId,
      siteBId: c.siteBId,
    });
  }
  for (const s of allStrands) {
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
  for (const sp of allSplices) {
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

  const connRefs: ExistingConnectionRef[] = allConns.map((c) => ({
    id: c.id,
    siteId: c.siteId,
    portAId: c.portAId,
    kind: c.kind,
    strandId: c.strandId,
    cableId: c.cableId,
    portBId: c.portBId,
    externalText: c.externalText,
  }));

  const portsById = new Map<number, { id: number; siteId: number; label: string }>();
  for (const p of allPorts) {
    const eqRow = eqMap.get(p.equipmentId);
    if (!eqRow) continue;
    portsById.set(p.id, {
      id: p.id,
      siteId: eqRow.siteId,
      label: `${eqRow.name} : ${p.name}`,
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

export async function loadTopologyGraph(): Promise<TopologyGraph> {
  const [
    allSites,
    allCables,
    allStrands,
    allBoxes,
    allSplices,
    allEq,
    allPorts,
    allConns,
  ] = await Promise.all([
    db.select().from(sites),
    db.select().from(cables),
    db.select().from(cableStrands),
    db.select().from(spliceBoxes),
    db.select().from(splices),
    db.select().from(equipment),
    db.select().from(equipmentPorts),
    db.select().from(connections),
  ]);

  return {
    sites: new Map(allSites.map((s) => [s.id, { id: s.id, name: s.name }])),
    cables: new Map(
      allCables.map((c) => [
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
      allStrands.map((s) => [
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
      allBoxes.map((b) => [b.id, { id: b.id, siteId: b.siteId, name: b.name }])
    ),
    splices: allSplices.map((sp) => ({
      id: sp.id,
      spliceBoxId: sp.spliceBoxId,
      strandAId: sp.strandAId,
      strandBId: sp.strandBId,
      tray: sp.tray,
    })),
    equipment: new Map(
      allEq.map((e) => [
        e.id,
        { id: e.id, siteId: e.siteId, name: e.name, type: e.type },
      ])
    ),
    ports: new Map(
      allPorts.map((p) => [
        p.id,
        {
          id: p.id,
          equipmentId: p.equipmentId,
          name: p.name,
          portType: p.portType,
        },
      ])
    ),
    connections: allConns.map((c) => ({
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
  };
}

export async function loadNetworkOverview() {
  const [
    allClusters,
    allSites,
    allCables,
    allStrands,
    allBoxes,
    allEq,
    allConns,
  ] = await Promise.all([
    db.select().from(clusters).orderBy(asc(clusters.name)),
    db.select().from(sites).orderBy(asc(sites.name)),
    db.select().from(cables).orderBy(asc(cables.name)),
    db.select().from(cableStrands),
    db.select().from(spliceBoxes),
    db.select().from(equipment),
    db.select().from(connections),
  ]);

  const clusterNameMap = new Map(allClusters.map((c) => [c.id, c.name]));

  const strandCountByCable = new Map<number, number>();
  for (const s of allStrands) {
    strandCountByCable.set(
      s.cableId,
      (strandCountByCable.get(s.cableId) ?? 0) + 1
    );
  }

  const siteSummaries = allSites.map((site) => {
    const siteCables = allCables.filter(
      (c) => c.siteAId === site.id || c.siteBId === site.id
    );
    const interSiteCables = siteCables.filter((c) => !isIntraSiteCable(c));
    return {
      ...site,
      clusterName: clusterNameMap.get(site.clusterId) ?? "Unassigned",
      cableCount: interSiteCables.length,
      pigtailCount: siteCables.length - interSiteCables.length,
      spliceBoxCount: allBoxes.filter((b) => b.siteId === site.id).length,
      equipmentCount: allEq.filter((e) => e.siteId === site.id).length,
      connectionCount: allConns.filter((c) => c.siteId === site.id).length,
    };
  });

  const siteCountByCluster = new Map<number, number>();
  for (const s of allSites) {
    siteCountByCluster.set(
      s.clusterId,
      (siteCountByCluster.get(s.clusterId) ?? 0) + 1
    );
  }

  return {
    clusters: allClusters.map((c) => ({
      ...c,
      siteCount: siteCountByCluster.get(c.id) ?? 0,
    })),
    sites: siteSummaries,
    cables: allCables.map((c) => ({
      ...c,
      strandCount: strandCountByCable.get(c.id) ?? 0,
      isIntraSite: isIntraSiteCable(c),
    })),
  };
}

export interface PortConnectionDetail {
  id: number;
  kind: "strand" | "cable" | "port" | "external";
  label: string | null;
  summary: string;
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
  allConns: Array<{
    id: number;
    siteId: number;
    portAId: number;
    kind: "strand" | "cable" | "port" | "external";
    strandId: number | null;
    cableId: number | null;
    portBId: number | null;
    externalText: string | null;
    label: string | null;
  }>;
  strandMap: Map<number, typeof cableStrands.$inferSelect>;
  cableMap: Map<number, typeof cables.$inferSelect>;
  siteMap: Map<number, typeof sites.$inferSelect>;
  eqMap: Map<number, typeof equipment.$inferSelect>;
  portMap: Map<number, typeof equipmentPorts.$inferSelect>;
  pigtailPeerMap: Map<number, { label: string; colorHex: string }>;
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
  } = params;

  const conn = allConns.find(
    (c) => c.portAId === portId || (c.kind === "port" && c.portBId === portId)
  );
  if (!conn) return null;

  if (conn.kind === "strand" && conn.strandId) {
    const s = strandMap.get(conn.strandId);
    const c = s ? cableMap.get(s.cableId) : null;
    const peer =
      s && c?.category === "pigtail" ? pigtailPeerMap.get(s.id) : undefined;
    return {
      id: conn.id,
      kind: "strand",
      label: conn.label,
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
      summary: conn.externalText ?? "External device",
      externalText: conn.externalText ?? "",
    };
  }

  return null;
}

export async function loadSiteDetail(siteId: number) {
  const [siteRow] = await db
    .select()
    .from(sites)
    .where(eq(sites.id, siteId))
    .limit(1);
  if (!siteRow) return null;

  const [
    allClusters,
    allSites,
    siteCables,
    allStrands,
    siteBoxes,
    allSplices,
    allEq,
    allPorts,
    allConns,
    allTemplates,
  ] = await Promise.all([
    db.select().from(clusters),
    db.select().from(sites).orderBy(asc(sites.name)),
    db
      .select()
      .from(cables)
      .where(or(eq(cables.siteAId, siteId), eq(cables.siteBId, siteId)))
      .orderBy(asc(cables.name)),
    db.select().from(cableStrands).orderBy(asc(cableStrands.sortOrder), asc(cableStrands.id)),
    db
      .select()
      .from(spliceBoxes)
      .where(eq(spliceBoxes.siteId, siteId))
      .orderBy(asc(spliceBoxes.name)),
    db.select().from(splices).orderBy(asc(splices.id)),
    db.select().from(equipment).orderBy(asc(equipment.name)),
    db
      .select()
      .from(equipmentPorts)
      .orderBy(asc(equipmentPorts.sortOrder), asc(equipmentPorts.id)),
    db.select().from(connections).orderBy(asc(connections.id)),
    db.select().from(equipmentTemplates).orderBy(asc(equipmentTemplates.name)),
  ]);

  const clusterNameMap = new Map(allClusters.map((c) => [c.id, c.name]));
  const siteMap = new Map(allSites.map((s) => [s.id, s]));
  const cableMap = new Map(siteCables.map((c) => [c.id, c]));
  const strandMap = new Map(allStrands.map((s) => [s.id, s]));
  const boxMap = new Map(siteBoxes.map((b) => [b.id, b]));
  const siteEq = allEq.filter((e) => e.siteId === siteId);
  const eqMap = new Map(allEq.map((e) => [e.id, e]));
  const portMap = new Map(allPorts.map((p) => [p.id, p]));

  // All splices that occur at THIS site
  const siteSplices = allSplices.filter((sp) => boxMap.has(sp.spliceBoxId));
  // All connections at THIS site
  const siteConns = allConns.filter((c) => c.siteId === siteId);

  // Map pigtail strandId -> spliced fiber peer label & color
  const pigtailPeerMap = buildPigtailPeerMap(siteSplices, strandMap, cableMap);

  // Need cable info for all cables referenced by strands in splices (all belong to siteCables)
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
        const otherCable = otherStrand ? cableMap.get(otherStrand.cableId) : null;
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
        ? allStrands
            .filter((s) => s.cableId === c.id)
            .map((s) => {
              const terminationsHere = describeStrandHere(s.id);
              const maxHere = intra ? 2 : 1;
              const peer = c.category === "pigtail" ? pigtailPeerMap.get(s.id) : undefined;
              return {
                ...s,
                splicedToLabel: peer?.label ?? null,
                splicedToColorHex: peer?.colorHex ?? null,
                terminationsHere,
                availableHere: terminationsHere.length < maxHere,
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
    };
  });

  const equipmentDetailed = siteEq.map((eqRow) => {
    const ports = allPorts
      .filter((p) => p.equipmentId === eqRow.id)
      .map((p) => ({
        ...p,
        connection: buildPortConnectionDetail({
          portId: p.id,
          siteId,
          allConns,
          strandMap,
          cableMap,
          siteMap,
          eqMap,
          portMap,
          pigtailPeerMap,
        }),
      }));

    return {
      ...eqRow,
      ports,
    };
  });

  return {
    site: {
      ...siteRow,
      clusterName: clusterNameMap.get(siteRow.clusterId) ?? "Unassigned",
    },
    allSites: allSites.map((s) => ({
      id: s.id,
      name: s.name,
      clusterId: s.clusterId,
    })),
    cables: cablesDetailed,
    spliceBoxes: spliceBoxesDetailed,
    equipment: equipmentDetailed,
    equipmentTemplates: allTemplates,
  };
}

export async function loadEquipmentInventory(filterSiteId?: number) {
  const [allSites, allEq, allPorts, allCables, allStrands, allSplices, allConns] =
    await Promise.all([
      db.select().from(sites).orderBy(asc(sites.name)),
      db.select().from(equipment).orderBy(asc(equipment.name)),
      db
        .select()
        .from(equipmentPorts)
        .orderBy(asc(equipmentPorts.sortOrder), asc(equipmentPorts.id)),
      db.select().from(cables),
      db.select().from(cableStrands),
      db.select().from(splices),
      db.select().from(connections),
    ]);

  const siteMap = new Map(allSites.map((s) => [s.id, s]));
  const cableMap = new Map(allCables.map((c) => [c.id, c]));
  const strandMap = new Map(allStrands.map((s) => [s.id, s]));
  const eqMap = new Map(allEq.map((e) => [e.id, e]));
  const portMap = new Map(allPorts.map((p) => [p.id, p]));
  const pigtailPeerMap = buildPigtailPeerMap(allSplices, strandMap, cableMap);

  const filteredEq = filterSiteId
    ? allEq.filter((e) => e.siteId === filterSiteId)
    : allEq;

  return filteredEq.map((eqRow) => ({
    ...eqRow,
    siteName: siteMap.get(eqRow.siteId)?.name ?? "Unknown",
    ports: allPorts
      .filter((p) => p.equipmentId === eqRow.id)
      .map((p) => ({
        ...p,
        connection: buildPortConnectionDetail({
          portId: p.id,
          siteId: eqRow.siteId,
          allConns,
          strandMap,
          cableMap,
          siteMap,
          eqMap,
          portMap,
          pigtailPeerMap,
        }),
      })),
  }));
}

/**
 * Deletes a site along with all dependent equipment, ports, splice boxes,
 * cables to/from the site, strands, splices, and connections inside one transaction.
 */
export async function deleteSiteWithDependencies(
  siteId: number
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: sites.id })
      .from(sites)
      .where(eq(sites.id, siteId));
    if (!existing) return false;

    const siteCables = await tx
      .select({ id: cables.id })
      .from(cables)
      .where(or(eq(cables.siteAId, siteId), eq(cables.siteBId, siteId)));
    const cableIds = siteCables.map((c) => c.id);

    const strandIds =
      cableIds.length > 0
        ? (
            await tx
              .select({ id: cableStrands.id })
              .from(cableStrands)
              .where(inArray(cableStrands.cableId, cableIds))
          ).map((s) => s.id)
        : [];

    const boxIds = (
      await tx
        .select({ id: spliceBoxes.id })
        .from(spliceBoxes)
        .where(eq(spliceBoxes.siteId, siteId))
    ).map((b) => b.id);

    const eqIds = (
      await tx
        .select({ id: equipment.id })
        .from(equipment)
        .where(eq(equipment.siteId, siteId))
    ).map((e) => e.id);

    const portIds =
      eqIds.length > 0
        ? (
            await tx
              .select({ id: equipmentPorts.id })
              .from(equipmentPorts)
              .where(inArray(equipmentPorts.equipmentId, eqIds))
          ).map((p) => p.id)
        : [];

    const connPredicates = [eq(connections.siteId, siteId)];
    if (portIds.length > 0) {
      connPredicates.push(
        inArray(connections.portAId, portIds),
        inArray(connections.portBId, portIds)
      );
    }
    if (cableIds.length > 0) {
      connPredicates.push(inArray(connections.cableId, cableIds));
    }
    if (strandIds.length > 0) {
      connPredicates.push(inArray(connections.strandId, strandIds));
    }
    await tx.delete(connections).where(or(...connPredicates));

    const splicePredicates = [];
    if (boxIds.length > 0) {
      splicePredicates.push(inArray(splices.spliceBoxId, boxIds));
    }
    if (strandIds.length > 0) {
      splicePredicates.push(
        inArray(splices.strandAId, strandIds),
        inArray(splices.strandBId, strandIds)
      );
    }
    if (splicePredicates.length > 0) {
      await tx.delete(splices).where(or(...splicePredicates));
    }

    if (cableIds.length > 0) {
      await tx.delete(cableStrands).where(inArray(cableStrands.cableId, cableIds));
      await tx.delete(cables).where(inArray(cables.id, cableIds));
    }

    await tx.delete(spliceBoxes).where(eq(spliceBoxes.siteId, siteId));

    if (eqIds.length > 0) {
      await tx
        .delete(equipmentPorts)
        .where(inArray(equipmentPorts.equipmentId, eqIds));
    }

    await tx.delete(equipment).where(eq(equipment.siteId, siteId));
    await tx.delete(sites).where(eq(sites.id, siteId));

    return true;
  });
}
