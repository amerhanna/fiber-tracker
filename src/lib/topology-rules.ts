export interface StrandWithCable {
  id: number;
  cableId: number;
  cableName: string;
  label: string;
  colorHex: string;
  siteAId: number;
  siteBId: number | null;
}

export interface ExistingSpliceRef {
  id: number;
  spliceBoxId: number;
  siteId: number;
  strandAId: number;
  strandBId: number;
}

export interface ExistingConnectionRef {
  id: number;
  siteId: number;
  portAId: number;
  kind: "strand" | "port" | "external";
  strandId: number | null;
  portBId: number | null;
  externalText: string | null;
}

export function cableTouchesSite(
  cable: { siteAId: number; siteBId: number | null },
  siteId: number
): boolean {
  return cable.siteAId === siteId || cable.siteBId === siteId;
}

export function isIntraSiteCable(cable: {
  siteAId: number;
  siteBId: number | null;
}): boolean {
  return cable.siteBId === null || cable.siteBId === cable.siteAId;
}

export function countStrandTerminationsAtSite(
  strandId: number,
  siteId: number,
  splices: ExistingSpliceRef[],
  connections: ExistingConnectionRef[]
): number {
  let count = 0;
  for (const sp of splices) {
    if (sp.siteId !== siteId) continue;
    if (sp.strandAId === strandId) count += 1;
    if (sp.strandBId === strandId) count += 1;
  }
  for (const conn of connections) {
    if (conn.siteId !== siteId) continue;
    if (conn.kind === "strand" && conn.strandId === strandId) {
      count += 1;
    }
  }
  return count;
}

export function validateStrandAvailabilityAtSite(
  strand: StrandWithCable,
  siteId: number,
  splices: ExistingSpliceRef[],
  connections: ExistingConnectionRef[]
): string | null {
  if (!cableTouchesSite(strand, siteId)) {
    return `Cable "${strand.cableName}" does not terminate at this site.`;
  }

  const usedAtSite = countStrandTerminationsAtSite(
    strand.id,
    siteId,
    splices,
    connections
  );

  // Inter-site cables have one end at siteA and one end at siteB (1 termination per site).
  // Intra-site cables (e.g. pigtails) have both ends inside the same site (max 2 terminations).
  const maxAtSite = isIntraSiteCable(strand) ? 2 : 1;

  if (usedAtSite >= maxAtSite) {
    return `Strand "${strand.cableName} - ${strand.label}" already has all available terminations used at this site.`;
  }

  return null;
}

export function validateSplicePlacement(input: {
  siteId: number;
  strandA: StrandWithCable;
  strandB: StrandWithCable;
  splices: ExistingSpliceRef[];
  connections: ExistingConnectionRef[];
}): string | null {
  const { siteId, strandA, strandB, splices, connections } = input;

  if (strandA.id === strandB.id) {
    return "Cannot splice a fiber strand to itself.";
  }

  const errA = validateStrandAvailabilityAtSite(
    strandA,
    siteId,
    splices,
    connections
  );
  if (errA) return errA;

  const errB = validateStrandAvailabilityAtSite(
    strandB,
    siteId,
    splices,
    connections
  );
  if (errB) return errB;

  return null;
}

export function validateConnectionPlacement(input: {
  siteId: number;
  portA: { id: number; siteId: number; label: string };
  kind: "strand" | "port" | "external";
  strand?: StrandWithCable;
  portB?: { id: number; siteId: number; label: string };
  externalText?: string;
  splices: ExistingSpliceRef[];
  connections: ExistingConnectionRef[];
}): string | null {
  const {
    siteId,
    portA,
    kind,
    strand,
    portB,
    externalText,
    splices,
    connections,
  } = input;

  if (portA.siteId !== siteId) {
    return `Port "${portA.label}" does not belong to this site.`;
  }

  const portAInUse = connections.some(
    (c) => c.portAId === portA.id || (c.kind === "port" && c.portBId === portA.id)
  );
  if (portAInUse) {
    return `Port "${portA.label}" is already connected.`;
  }

  if (kind === "strand") {
    if (!strand) return "Target fiber strand is required.";
    return validateStrandAvailabilityAtSite(strand, siteId, splices, connections);
  }

  if (kind === "port") {
    if (!portB) return "Target equipment port is required.";
    if (portB.id === portA.id) {
      return "Cannot connect a port to itself.";
    }
    if (portB.siteId !== siteId) {
      return `Target port "${portB.label}" must be in the same site for direct port-to-port connection.`;
    }
    const portBInUse = connections.some(
      (c) => c.portAId === portB.id || (c.kind === "port" && c.portBId === portB.id)
    );
    if (portBInUse) {
      return `Target port "${portB.label}" is already connected.`;
    }
    return null;
  }

  if (!externalText || externalText.trim().length === 0) {
    return "External connection label is required.";
  }

  return null;
}

export interface TopologyGraph {
  sites: Map<number, { id: number; name: string }>;
  cables: Map<
    number,
    { id: number; name: string; category: string; siteAId: number; siteBId: number | null }
  >;
  strands: Map<
    number,
    { id: number; cableId: number; label: string; colorHex: string }
  >;
  spliceBoxes: Map<number, { id: number; siteId: number; name: string }>;
  splices: Array<{
    id: number;
    spliceBoxId: number;
    strandAId: number;
    strandBId: number;
    tray: string | null;
  }>;
  equipment: Map<
    number,
    { id: number; siteId: number; name: string; type: string }
  >;
  ports: Map<
    number,
    { id: number; equipmentId: number; name: string; portType: string }
  >;
  connections: Array<{
    id: number;
    siteId: number;
    portAId: number;
    kind: "strand" | "port" | "external";
    strandId: number | null;
    portBId: number | null;
    externalText: string | null;
    label: string | null;
  }>;
}

export interface TraceHop {
  kind:
    | "port"
    | "device_bridge"
    | "cable_strand"
    | "splice"
    | "external"
    | "site_destination";
  siteId: number;
  siteName: string;
  title: string;
  subtitle?: string;
  colorHex?: string;
  mismatchWarning?: boolean;
}

export function traceFromStart(
  graph: TopologyGraph,
  start: { type: "port"; id: number } | { type: "strand"; id: number }
): TraceHop[] {
  const hops: TraceHop[] = [];
  const visitedPorts = new Set<number>();
  const visitedSplices = new Set<number>();
  const visitedStrandSites = new Set<string>();

  function getSiteName(siteId: number): string {
    return graph.sites.get(siteId)?.name ?? `Site #${siteId}`;
  }

  function walkPort(portId: number, arrivedViaConnectionId?: number) {
    if (visitedPorts.has(portId)) return;
    visitedPorts.add(portId);

    const port = graph.ports.get(portId);
    if (!port) return;
    const eq = graph.equipment.get(port.equipmentId);
    if (!eq) return;

    hops.push({
      kind: "port",
      siteId: eq.siteId,
      siteName: getSiteName(eq.siteId),
      title: `${eq.name} : ${port.name}`,
      subtitle: `${eq.type.replace("_", " ")} (${port.portType})`,
    });

    // Follow active connection on this port (other than the one we just came from)
    const conn = graph.connections.find(
      (c) =>
        c.id !== arrivedViaConnectionId &&
        (c.portAId === portId || (c.kind === "port" && c.portBId === portId))
    );

    if (conn) {
      if (conn.kind === "external") {
        hops.push({
          kind: "external",
          siteId: conn.siteId,
          siteName: getSiteName(conn.siteId),
          title: conn.externalText ?? "External device",
          subtitle: "Consumer / External connection",
        });
      } else if (conn.kind === "port" && conn.portBId) {
        const nextPortId = conn.portAId === portId ? conn.portBId : conn.portAId;
        walkPort(nextPortId, conn.id);
      } else if (conn.kind === "strand" && conn.strandId) {
        walkStrand(conn.strandId, conn.siteId, undefined);
      }
    }

    // Bridge through media converter devices (2-port pass-through converters)
    if (eq.type === "media_converter") {
      const siblingPorts = Array.from(graph.ports.values()).filter(
        (p) => p.equipmentId === eq.id && p.id !== portId && !visitedPorts.has(p.id)
      );
      if (siblingPorts.length === 1) {
        hops.push({
          kind: "device_bridge",
          siteId: eq.siteId,
          siteName: getSiteName(eq.siteId),
          title: `Media Conversion (${eq.name})`,
          subtitle: `${port.name} → ${siblingPorts[0].name}`,
        });
        walkPort(siblingPorts[0].id);
      }
    }
  }

  function walkStrand(
    strandId: number,
    enteredAtSiteId: number,
    arrivedViaSpliceId?: number
  ) {
    const visitKey = `${strandId}:${enteredAtSiteId}`;
    if (visitedStrandSites.has(visitKey)) return;
    visitedStrandSites.add(visitKey);

    const strand = graph.strands.get(strandId);
    if (!strand) return;
    const cable = graph.cables.get(strand.cableId);
    if (!cable) return;

    const isIntra = isIntraSiteCable(cable);
    const farSiteId = isIntra
      ? enteredAtSiteId
      : cable.siteAId === enteredAtSiteId
      ? (cable.siteBId ?? enteredAtSiteId)
      : cable.siteAId;

    hops.push({
      kind: "cable_strand",
      siteId: enteredAtSiteId,
      siteName: getSiteName(enteredAtSiteId),
      title: `${cable.name} — ${strand.label}`,
      subtitle: isIntra
        ? `${cable.category} @ ${getSiteName(enteredAtSiteId)}`
        : `${getSiteName(enteredAtSiteId)} ↔ ${getSiteName(farSiteId)}`,
      colorHex: strand.colorHex,
    });

    // Determine which site the other end of this strand emerges at
    const emergeSiteId = isIntra ? enteredAtSiteId : farSiteId;

    // Look for a splice at emergeSiteId (or enteredAtSiteId if intra-site and not arrivedViaSpliceId)
    const candidateSplices = graph.splices.filter((sp) => {
      if (sp.id === arrivedViaSpliceId || visitedSplices.has(sp.id)) return false;
      const sb = graph.spliceBoxes.get(sp.spliceBoxId);
      if (!sb || sb.siteId !== emergeSiteId) return false;
      return sp.strandAId === strandId || sp.strandBId === strandId;
    });

    if (candidateSplices.length > 0) {
      const sp = candidateSplices[0];
      visitedSplices.add(sp.id);
      const sb = graph.spliceBoxes.get(sp.spliceBoxId)!;
      const nextStrandId = sp.strandAId === strandId ? sp.strandBId : sp.strandAId;
      const nextStrand = graph.strands.get(nextStrandId);
      const mismatch =
        nextStrand !== undefined &&
        nextStrand.label.toLowerCase() !== strand.label.toLowerCase() &&
        cable.category === "fiber" &&
        graph.cables.get(nextStrand.cableId)?.category === "fiber";

      hops.push({
        kind: "splice",
        siteId: sb.siteId,
        siteName: getSiteName(sb.siteId),
        title: `Splice in ${sb.name}`,
        subtitle: nextStrand
          ? `${strand.label} ↔ ${nextStrand.label}${sp.tray ? ` (Tray ${sp.tray})` : ""}`
          : undefined,
        mismatchWarning: mismatch,
      });
      walkStrand(nextStrandId, sb.siteId, sp.id);
      return;
    }

    // Look for a port connection at emergeSiteId
    const portConn = graph.connections.find(
      (c) =>
        c.kind === "strand" &&
        c.strandId === strandId &&
        c.siteId === emergeSiteId &&
        !visitedPorts.has(c.portAId)
    );
    if (portConn) {
      walkPort(portConn.portAId, portConn.id);
      return;
    }

    // If inter-site cable reached a remote site with no termination there yet, show destination
    if (!isIntra && emergeSiteId !== enteredAtSiteId) {
      hops.push({
        kind: "site_destination",
        siteId: emergeSiteId,
        siteName: getSiteName(emergeSiteId),
        title: `Terminates at ${getSiteName(emergeSiteId)}`,
        subtitle: "Unterminated strand end",
      });
    }
  }

  if (start.type === "port") {
    walkPort(start.id);
  } else {
    const strand = graph.strands.get(start.id);
    if (strand) {
      const cable = graph.cables.get(strand.cableId);
      if (cable) {
        // Start walking from siteAId toward siteBId; if spliced at siteAId without leaving, also check siteAId
        const spliceAtA = graph.splices.find((sp) => {
          const sb = graph.spliceBoxes.get(sp.spliceBoxId);
          return (
            sb?.siteId === cable.siteAId &&
            (sp.strandAId === strand.id || sp.strandBId === strand.id)
          );
        });
        if (spliceAtA && cable.siteBId && cable.siteBId !== cable.siteAId) {
          walkStrand(start.id, cable.siteBId);
        } else {
          walkStrand(start.id, cable.siteAId);
        }
      }
    }
  }

  return hops;
}
