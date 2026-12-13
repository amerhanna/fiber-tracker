export interface StrandWithCable {
  id: number;
  cableId: number;
  cableName: string;
  cableCategory?: string;
  label: string;
  colorHex: string;
  siteAId: number;
  siteBId: number | null;
}

export interface CableRef {
  id: number;
  name: string;
  category: string;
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
  kind: "strand" | "cable" | "port" | "external";
  strandId: number | null;
  cableId: number | null;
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
  category?: string;
  siteAId: number;
  siteBId: number | null;
}): boolean {
  return (
    cable.category === "pigtail" ||
    cable.category === "fiber_patch" ||
    cable.siteBId === null ||
    cable.siteBId === cable.siteAId
  );
}

export interface SiteClusterRef {
  id: number;
  name: string;
  clusterId: number;
}

/**
 * Validates that a cable only links sites belonging to the same cluster.
 */
export function validateCableSameCluster(
  siteA: SiteClusterRef,
  siteB: SiteClusterRef | null
): string | null {
  if (!siteB || siteB.id === siteA.id) return null;
  if (siteA.clusterId !== siteB.clusterId) {
    return `Sites "${siteA.name}" and "${siteB.name}" belong to different clusters. Cables can only connect sites within the same cluster.`;
  }
  return null;
}

/**
 * Validates that moving a site to a different cluster won't orphan an inter-site
 * cable across cluster boundaries.
 */
export function validateSiteClusterMove(
  siteId: number,
  targetClusterId: number,
  siteCables: Array<{ name: string; siteAId: number; siteBId: number | null }>,
  sitesById: Map<number, SiteClusterRef>
): string | null {
  for (const cable of siteCables) {
    if (isIntraSiteCable(cable)) continue;
    const peerId = cable.siteAId === siteId ? cable.siteBId : cable.siteAId;
    if (!peerId) continue;
    const peer = sitesById.get(peerId);
    if (peer && peer.clusterId !== targetClusterId) {
      return `Cannot move site to another cluster while cable "${cable.name}" connects it to "${peer.name}" in another cluster. Delete or reassign that cable first.`;
    }
  }
  return null;
}

/**
 * Validates that all pigtail names in a bulk batch are non-empty, unique
 * within the batch (case-insensitive), and not already used at the target site.
 */
export function validateBulkPigtailNames(
  items: Array<{ name: string }>,
  existingNamesAtSite: Iterable<string>
): string | null {
  if (items.length === 0) {
    return "Add at least one pigtail.";
  }

  const existingLower = new Set<string>();
  for (const name of existingNamesAtSite) {
    existingLower.add(name.trim().toLowerCase());
  }

  const seenInBatch = new Set<string>();
  for (const item of items) {
    const trimmed = item.name.trim();
    if (!trimmed) {
      return "Every pigtail must have a name.";
    }
    const key = trimmed.toLowerCase();
    if (seenInBatch.has(key)) {
      return `Duplicate pigtail name "${trimmed}" in batch. Names must be unique within a site.`;
    }
    if (existingLower.has(key)) {
      return `A pigtail or cable named "${trimmed}" already exists at this site.`;
    }
    seenInBatch.add(key);
  }

  return null;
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

export function countCableTerminationsAtSite(
  cableId: number,
  siteId: number,
  connections: ExistingConnectionRef[]
): number {
  let count = 0;
  for (const conn of connections) {
    if (conn.siteId !== siteId) continue;
    if (conn.kind === "cable" && conn.cableId === cableId) {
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

export function validateCableAvailabilityAtSite(
  cable: CableRef,
  siteId: number,
  connections: ExistingConnectionRef[]
): string | null {
  if (!cableTouchesSite(cable, siteId)) {
    return `Cable "${cable.name}" does not terminate at this site.`;
  }

  const usedAtSite = countCableTerminationsAtSite(cable.id, siteId, connections);
  const maxAtSite = isIntraSiteCable(cable) ? 2 : 1;

  if (usedAtSite >= maxAtSite) {
    return `Cable "${cable.name}" is already connected at this site.`;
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

  if (
    strandA.cableCategory === "ethernet" ||
    strandB.cableCategory === "ethernet"
  ) {
    return "Ethernet cables cannot be fusion-spliced in a fiber splice box.";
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
  kind: "strand" | "cable" | "port" | "external";
  strand?: StrandWithCable;
  cable?: CableRef;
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
    cable,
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

  if (kind === "cable") {
    if (!cable) return "Target cable is required.";
    return validateCableAvailabilityAtSite(cable, siteId, connections);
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

export interface WirelessLinkRef {
  id: number;
  name: string;
  apEquipmentId: number;
  stationEquipmentId: number;
  notes?: string | null;
}

export interface WirelessEndpointRef {
  id: number;
  name: string;
  type: string;
  siteId: number;
}

/**
 * Validates that a wireless link connects two distinct wireless_radio devices
 * belonging to sites within the same cluster, without duplicating an existing AP→Station pair.
 */
export function validateWirelessLinkPlacement(
  apEq: WirelessEndpointRef,
  stationEq: WirelessEndpointRef,
  sitesById: Map<number, SiteClusterRef>,
  existingLinks: Array<{ id?: number; apEquipmentId: number; stationEquipmentId: number }>
): string | null {
  if (apEq.id === stationEq.id) {
    return "A wireless device cannot link to itself.";
  }
  if (apEq.type !== "wireless_radio" || stationEq.type !== "wireless_radio") {
    return "Both endpoints of a wireless link must be Wireless Radio devices.";
  }
  const apSite = sitesById.get(apEq.siteId);
  const stSite = sitesById.get(stationEq.siteId);
  if (apSite && stSite && apSite.clusterId !== stSite.clusterId) {
    return `Sites "${apSite.name}" and "${stSite.name}" belong to different clusters. Wireless links can only connect sites within the same cluster.`;
  }
  if (
    existingLinks.some(
      (l) =>
        (l.apEquipmentId === apEq.id && l.stationEquipmentId === stationEq.id) ||
        (l.apEquipmentId === stationEq.id && l.stationEquipmentId === apEq.id)
    )
  ) {
    return `A wireless link already exists between "${apEq.name}" and "${stationEq.name}".`;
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
    {
      id: number;
      siteId: number;
      name: string;
      type: string;
      ssid?: string | null;
      frequency?: string | null;
      channelWidth?: string | null;
    }
  >;
  ports: Map<
    number,
    { id: number; equipmentId: number; name: string; portType: string }
  >;
  connections: Array<{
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
  wirelessLinks?: WirelessLinkRef[];
}

export interface SplitterPortSummary {
  portId: number;
  portName: string;
  role: "input" | "output";
  connected: boolean;
  endpointTitle?: string;
  endpointKind?: TraceHop["kind"];
  endpointSiteId?: number;
  endpointSiteName?: string;
  endpointEquipmentId?: number;
  endpointEquipmentName?: string;
  endpointPortId?: number;
  endpointPortName?: string;
  endpointCableId?: number;
  endpointCableName?: string;
  colorHex?: string;
}

export interface WirelessStationSummary {
  linkId: number;
  linkName: string;
  stationEquipmentId: number;
  stationEquipmentName: string;
  stationSiteId: number;
  stationSiteName: string;
  connected: boolean;
  endpointTitle?: string;
  endpointKind?: TraceHop["kind"];
  endpointSiteId?: number;
  endpointSiteName?: string;
  endpointEquipmentId?: number;
  endpointEquipmentName?: string;
  endpointPortId?: number;
  endpointPortName?: string;
}

export interface TraceHop {
  kind:
    | "port"
    | "device_bridge"
    | "splitter"
    | "wireless_link"
    | "wireless_ap"
    | "cable_strand"
    | "cable"
    | "splice"
    | "external"
    | "site_destination";
  siteId: number;
  siteName: string;
  isInterSite?: boolean;
  farSiteId?: number;
  farSiteName?: string;
  title: string;
  subtitle?: string;
  colorHex?: string;
  mismatchWarning?: boolean;
  equipmentId?: number;
  equipmentName?: string;
  portId?: number;
  portName?: string;
  cableId?: number;
  cableName?: string;
  strandId?: number;
  strandLabel?: string;
  spliceBoxId?: number;
  spliceBoxName?: string;
  splitterPorts?: SplitterPortSummary[];
  wirelessStations?: WirelessStationSummary[];
}

export function traceFromStart(
  graph: TopologyGraph,
  start:
    | { type: "port"; id: number }
    | { type: "strand"; id: number }
    | { type: "cable"; id: number }
): TraceHop[] {
  function getSiteName(siteId: number): string {
    return graph.sites.get(siteId)?.name ?? `Site #${siteId}`;
  }

  function buildStrandHop(
    strand: { id: number; cableId: number; label: string; colorHex: string },
    cable: { id: number; name: string; category: string; siteAId: number; siteBId: number | null },
    enteredAtSiteId: number,
    farSiteId: number
  ): TraceHop {
    const isIntra = isIntraSiteCable(cable);
    const isInterSite = !isIntra && farSiteId !== enteredAtSiteId;
    const isPigtail = cable.category === "pigtail";
    let splicedPeerLabel: string | null = null;
    let splicedPeerColorHex: string | null = null;
    if (isPigtail) {
      const sp = graph.splices.find(
        (s) => s.strandAId === strand.id || s.strandBId === strand.id
      );
      if (sp) {
        const peerId = sp.strandAId === strand.id ? sp.strandBId : sp.strandAId;
        const peerStrand = graph.strands.get(peerId);
        const peerCable = peerStrand ? graph.cables.get(peerStrand.cableId) : null;
        if (peerStrand && peerCable && peerCable.category !== "pigtail") {
          splicedPeerLabel = `${peerCable.name}-${peerStrand.label}`;
          splicedPeerColorHex = peerStrand.colorHex;
        }
      }
    }

    return {
      kind: "cable_strand",
      siteId: enteredAtSiteId,
      siteName: getSiteName(enteredAtSiteId),
      isInterSite,
      farSiteId: isInterSite ? farSiteId : undefined,
      farSiteName: isInterSite ? getSiteName(farSiteId) : undefined,
      title: splicedPeerLabel
        ? `${cable.name} (${splicedPeerLabel})`
        : `${cable.name} — ${strand.label}`,
      subtitle: isIntra
        ? `${cable.category} @ ${getSiteName(enteredAtSiteId)}`
        : `${getSiteName(enteredAtSiteId)} ↔ ${getSiteName(farSiteId)}`,
      colorHex: splicedPeerColorHex ?? strand.colorHex,
      cableId: cable.id,
      cableName: cable.name,
      strandId: strand.id,
      strandLabel: strand.label,
    };
  }

  function runLinearWalk(options: {
    stopOnSplitter: boolean;
    preVisitedPorts?: Iterable<number>;
  }) {
    const outHops: TraceHop[] = [];
    const visitedPorts = new Set<number>(options.preVisitedPorts);
    const visitedSplices = new Set<number>();
    const visitedStrandSites = new Set<string>();
    const visitedCableSites = new Set<string>();
    const visitedWirelessLinks = new Set<number>();

    function walkConnectionFromPort(portId: number, arrivedViaConnectionId?: number) {
      const conn = graph.connections.find(
        (c) =>
          c.id !== arrivedViaConnectionId &&
          (c.portAId === portId || (c.kind === "port" && c.portBId === portId))
      );
      if (!conn) return;

      if (conn.kind === "external") {
        outHops.push({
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
      } else if (conn.kind === "cable" && conn.cableId) {
        walkCable(conn.cableId, conn.siteId, conn.id);
      }
    }

    function walkPort(
      portId: number,
      arrivedViaConnectionId?: number,
      isDirectStart = false
    ) {
      if (visitedPorts.has(portId)) return;
      visitedPorts.add(portId);

      const port = graph.ports.get(portId);
      if (!port) return;
      const eq = graph.equipment.get(port.equipmentId);
      if (!eq) return;

      if (eq.type === "splitter") {
        if (options.stopOnSplitter) {
          // Stop at another splitter without expanding its internal ports
          outHops.push({
            kind: "port",
            siteId: eq.siteId,
            siteName: getSiteName(eq.siteId),
            title: `${eq.name} : ${port.name}`,
            subtitle: `${eq.type.replace("_", " ")} (${port.portType})`,
            equipmentId: eq.id,
            equipmentName: eq.name,
            portId: port.id,
            portName: port.name,
          });
          return;
        }

        // If the user started the trace directly on a splitter port, trace its attached path first (reversed) so it leads into the splitter box
        if (isDirectStart) {
          const entrySub = runLinearWalk({
            stopOnSplitter: true,
            preVisitedPorts: [portId],
          });
          entrySub.walkConnectionFromPort(portId);
          if (entrySub.hops.length > 0) {
            outHops.push(...reverseChain(entrySub.hops));
          }
        }

        const eqPorts = Array.from(graph.ports.values())
          .filter((p) => p.equipmentId === eq.id)
          .sort((a, b) => a.id - b.id);
        const inputPort =
          eqPorts.find((p) => /^(in|input|com)\b/i.test(p.name)) ?? eqPorts[0];
        const allSplitterPortIds = eqPorts.map((p) => p.id);

        const targetPorts =
          inputPort && port.id === inputPort.id
            ? eqPorts.filter((p) => p.id !== inputPort.id)
            : inputPort
            ? [inputPort]
            : [];

        const splitterPorts: SplitterPortSummary[] = targetPorts.map((tp) => {
          const role: "input" | "output" =
            inputPort && tp.id === inputPort.id ? "input" : "output";
          const sub = runLinearWalk({
            stopOnSplitter: true,
            preVisitedPorts: allSplitterPortIds,
          });
          sub.walkConnectionFromPort(tp.id);
          if (sub.hops.length === 0) {
            return {
              portId: tp.id,
              portName: tp.name,
              role,
              connected: false,
            };
          }
          const endHop = sub.hops[sub.hops.length - 1];
          const lastColor = [...sub.hops]
            .reverse()
            .find((h) => h.colorHex)?.colorHex;
          return {
            portId: tp.id,
            portName: tp.name,
            role,
            connected: true,
            endpointTitle: endHop.title,
            endpointKind: endHop.kind,
            endpointSiteId: endHop.siteId,
            endpointSiteName: endHop.siteName,
            endpointEquipmentId: endHop.equipmentId,
            endpointEquipmentName: endHop.equipmentName,
            endpointPortId: endHop.portId,
            endpointPortName: endHop.portName,
            endpointCableId: endHop.cableId,
            endpointCableName: endHop.cableName,
            colorHex: lastColor,
          };
        });

        outHops.push({
          kind: "splitter",
          siteId: eq.siteId,
          siteName: getSiteName(eq.siteId),
          title: eq.name,
          subtitle:
            inputPort && port.id === inputPort.id
              ? `Input: ${port.name}`
              : `Output: ${port.name}`,
          equipmentId: eq.id,
          equipmentName: eq.name,
          portId: port.id,
          portName: port.name,
          splitterPorts,
        });
        return;
      }

      outHops.push({
        kind: "port",
        siteId: eq.siteId,
        siteName: getSiteName(eq.siteId),
        title: `${eq.name} : ${port.name}`,
        subtitle: `${eq.type.replace("_", " ")} (${port.portType})`,
        equipmentId: eq.id,
        equipmentName: eq.name,
        portId: port.id,
        portName: port.name,
      });

      walkConnectionFromPort(portId, arrivedViaConnectionId);

      if (eq.type === "media_converter") {
        const siblingPorts = Array.from(graph.ports.values()).filter(
          (p) => p.equipmentId === eq.id && p.id !== portId && !visitedPorts.has(p.id)
        );
        if (siblingPorts.length === 1) {
          outHops.push({
            kind: "device_bridge",
            siteId: eq.siteId,
            siteName: getSiteName(eq.siteId),
            title: `Media Conversion (${eq.name})`,
            subtitle: `${port.name} → ${siblingPorts[0].name}`,
            equipmentId: eq.id,
            equipmentName: eq.name,
          });
          walkPort(siblingPorts[0].id);
        }
      }

      if (eq.type === "wireless_radio" && graph.wirelessLinks?.length) {
        const activeLinks = graph.wirelessLinks.filter(
          (wl) =>
            !visitedWirelessLinks.has(wl.id) &&
            (wl.apEquipmentId === eq.id || wl.stationEquipmentId === eq.id)
        );

        const formatRadioMeta = (
          a: typeof eq,
          b: { ssid?: string | null; frequency?: string | null; channelWidth?: string | null }
        ) => {
          const ssid = a.ssid || b.ssid;
          const freq = a.frequency || b.frequency;
          const cw = a.channelWidth || b.channelWidth;
          return [ssid ? `SSID: ${ssid}` : null, freq, cw]
            .filter(Boolean)
            .join(" · ");
        };

        if (activeLinks.length === 1) {
          const wl = activeLinks[0];
          visitedWirelessLinks.add(wl.id);
          const peerId =
            wl.apEquipmentId === eq.id ? wl.stationEquipmentId : wl.apEquipmentId;
          const peerEq = graph.equipment.get(peerId);
          if (peerEq) {
            const isInterSite = peerEq.siteId !== eq.siteId;
            const meta = formatRadioMeta(eq, peerEq);
            outHops.push({
              kind: "wireless_link",
              siteId: eq.siteId,
              siteName: getSiteName(eq.siteId),
              isInterSite,
              farSiteId: isInterSite ? peerEq.siteId : undefined,
              farSiteName: isInterSite ? getSiteName(peerEq.siteId) : undefined,
              title: wl.name,
              subtitle: meta
                ? `${meta}`
                : isInterSite
                ? `${getSiteName(eq.siteId)} ↔ ${getSiteName(peerEq.siteId)}`
                : `Wireless link @ ${getSiteName(eq.siteId)}`,
              equipmentId: eq.id,
              equipmentName: eq.name,
            });

            const peerPorts = Array.from(graph.ports.values())
              .filter((p) => p.equipmentId === peerEq.id && !visitedPorts.has(p.id))
              .sort((a, b) => a.id - b.id);
            if (peerPorts.length > 0) {
              walkPort(peerPorts[0].id);
            } else {
              outHops.push({
                kind: "site_destination",
                siteId: peerEq.siteId,
                siteName: getSiteName(peerEq.siteId),
                title: `${peerEq.name}`,
                subtitle: "Wireless endpoint (no wired port)",
                equipmentId: peerEq.id,
                equipmentName: peerEq.name,
              });
            }
          }
        } else if (activeLinks.length > 1) {
          // PtMP AP: summarize all connected stations without exponential branching
          const wirelessStations: WirelessStationSummary[] = [];
          for (const wl of activeLinks) {
            visitedWirelessLinks.add(wl.id);
            const stId =
              wl.apEquipmentId === eq.id ? wl.stationEquipmentId : wl.apEquipmentId;
            const stEq = graph.equipment.get(stId);
            if (!stEq) continue;
            const stPorts = Array.from(graph.ports.values())
              .filter((p) => p.equipmentId === stEq.id)
              .sort((a, b) => a.id - b.id);
            if (stPorts.length === 0) {
              wirelessStations.push({
                linkId: wl.id,
                linkName: wl.name,
                stationEquipmentId: stEq.id,
                stationEquipmentName: stEq.name,
                stationSiteId: stEq.siteId,
                stationSiteName: getSiteName(stEq.siteId),
                connected: false,
              });
              continue;
            }
            const sub = runLinearWalk({
              stopOnSplitter: true,
              preVisitedPorts: [portId],
            });
            sub.walkConnectionFromPort(stPorts[0].id);
            const endHop = sub.hops[sub.hops.length - 1];
            wirelessStations.push({
              linkId: wl.id,
              linkName: wl.name,
              stationEquipmentId: stEq.id,
              stationEquipmentName: stEq.name,
              stationSiteId: stEq.siteId,
              stationSiteName: getSiteName(stEq.siteId),
              connected: Boolean(endHop),
              endpointTitle: endHop?.title,
              endpointKind: endHop?.kind,
              endpointSiteId: endHop?.siteId,
              endpointSiteName: endHop?.siteName,
              endpointEquipmentId: endHop?.equipmentId,
              endpointEquipmentName: endHop?.equipmentName,
              endpointPortId: endHop?.portId,
              endpointPortName: endHop?.portName,
            });
          }
          outHops.push({
            kind: "wireless_ap",
            siteId: eq.siteId,
            siteName: getSiteName(eq.siteId),
            title: `${eq.name} (PtMP AP)`,
            subtitle: `${wirelessStations.length} connected stations`,
            equipmentId: eq.id,
            equipmentName: eq.name,
            wirelessStations,
          });
        }
      }
    }

    function walkCable(
      cableId: number,
      enteredAtSiteId: number,
      arrivedViaConnectionId?: number
    ) {
      const visitKey = `${cableId}:${enteredAtSiteId}`;
      if (visitedCableSites.has(visitKey)) return;
      visitedCableSites.add(visitKey);

      const cable = graph.cables.get(cableId);
      if (!cable) return;

      const isIntra = isIntraSiteCable(cable);
      const emergeSiteId = isIntra
        ? enteredAtSiteId
        : cable.siteAId === enteredAtSiteId
        ? (cable.siteBId ?? enteredAtSiteId)
        : cable.siteAId;
      const isInterSite = !isIntra && emergeSiteId !== enteredAtSiteId;

      outHops.push({
        kind: "cable",
        siteId: enteredAtSiteId,
        siteName: getSiteName(enteredAtSiteId),
        isInterSite,
        farSiteId: isInterSite ? emergeSiteId : undefined,
        farSiteName: isInterSite ? getSiteName(emergeSiteId) : undefined,
        title: `Cable ${cable.name} (${cable.category})`,
        subtitle: isIntra
          ? `Intra-site @ ${getSiteName(enteredAtSiteId)}`
          : `${getSiteName(enteredAtSiteId)} ↔ ${getSiteName(emergeSiteId)}`,
        cableId: cable.id,
        cableName: cable.name,
      });

      const farConn = graph.connections.find(
        (c) =>
          c.id !== arrivedViaConnectionId &&
          c.kind === "cable" &&
          c.cableId === cableId &&
          c.siteId === emergeSiteId &&
          !visitedPorts.has(c.portAId)
      );
      if (farConn) {
        walkPort(farConn.portAId, farConn.id);
        return;
      }

      if (!isIntra && emergeSiteId !== enteredAtSiteId) {
        outHops.push({
          kind: "site_destination",
          siteId: emergeSiteId,
          siteName: getSiteName(emergeSiteId),
          title: `Terminates at ${getSiteName(emergeSiteId)}`,
          subtitle: "Unterminated cable end",
        });
      }
    }

    function walkStrandExit(
      strand: { id: number; cableId: number; label: string; colorHex: string },
      cable: { id: number; name: string; category: string; siteAId: number; siteBId: number | null },
      emergeSiteId: number,
      arrivedViaSpliceId: number | undefined,
      emitDestinationIfOpen: boolean
    ) {
      const isIntra = isIntraSiteCable(cable);
      const candidateSplices = graph.splices.filter((sp) => {
        if (sp.id === arrivedViaSpliceId || visitedSplices.has(sp.id)) return false;
        const sb = graph.spliceBoxes.get(sp.spliceBoxId);
        if (!sb || sb.siteId !== emergeSiteId) return false;
        return sp.strandAId === strand.id || sp.strandBId === strand.id;
      });

      if (candidateSplices.length > 0) {
        const sp = candidateSplices[0];
        visitedSplices.add(sp.id);
        const sb = graph.spliceBoxes.get(sp.spliceBoxId)!;
        const nextStrandId = sp.strandAId === strand.id ? sp.strandBId : sp.strandAId;
        const nextStrand = graph.strands.get(nextStrandId);
        const mismatch =
          nextStrand !== undefined &&
          nextStrand.label.toLowerCase() !== strand.label.toLowerCase() &&
          cable.category === "fiber" &&
          graph.cables.get(nextStrand.cableId)?.category === "fiber";

        outHops.push({
          kind: "splice",
          siteId: sb.siteId,
          siteName: getSiteName(sb.siteId),
          title: `Splice in ${sb.name}`,
          subtitle: nextStrand
            ? `${strand.label} ↔ ${nextStrand.label}${sp.tray ? ` (Tray ${sp.tray})` : ""}`
            : undefined,
          mismatchWarning: mismatch,
          spliceBoxId: sb.id,
          spliceBoxName: sb.name,
        });
        walkStrand(nextStrandId, sb.siteId, sp.id);
        return;
      }

      const portConn = graph.connections.find(
        (c) =>
          c.kind === "strand" &&
          c.strandId === strand.id &&
          c.siteId === emergeSiteId &&
          !visitedPorts.has(c.portAId)
      );
      if (portConn) {
        walkPort(portConn.portAId, portConn.id);
        return;
      }

      if (emitDestinationIfOpen && !isIntra) {
        outHops.push({
          kind: "site_destination",
          siteId: emergeSiteId,
          siteName: getSiteName(emergeSiteId),
          title: `Terminates at ${getSiteName(emergeSiteId)}`,
          subtitle: "Unterminated strand end",
        });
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

      outHops.push(buildStrandHop(strand, cable, enteredAtSiteId, farSiteId));

      const emergeSiteId = isIntra ? enteredAtSiteId : farSiteId;
      walkStrandExit(
        strand,
        cable,
        emergeSiteId,
        arrivedViaSpliceId,
        !isIntra && emergeSiteId !== enteredAtSiteId
      );
    }

    return {
      hops: outHops,
      visitedStrandSites,
      walkPort,
      walkCable,
      walkStrandExit,
      walkConnectionFromPort,
    };
  }

  function reverseHop(h: TraceHop): TraceHop {
    let next = h;
    if (next.subtitle && next.subtitle.includes(" → ")) {
      const parts = next.subtitle.split(" → ");
      if (parts.length === 2) {
        next = { ...next, subtitle: `${parts[1]} → ${parts[0]}` };
      }
    }
    if (next.isInterSite && next.farSiteId && next.farSiteName) {
      next = {
        ...next,
        siteId: next.farSiteId,
        siteName: next.farSiteName,
        farSiteId: next.siteId,
        farSiteName: next.siteName,
        subtitle: `${next.farSiteName} ↔ ${next.siteName}`,
      };
    }
    return next;
  }

  function reverseChain(chain: TraceHop[]): TraceHop[] {
    return [...chain].reverse().map(reverseHop);
  }

  if (start.type === "port") {
    const walker = runLinearWalk({ stopOnSplitter: false });
    walker.walkPort(start.id, undefined, true);
    return walker.hops;
  }

  if (start.type === "cable") {
    const cable = graph.cables.get(start.id);
    if (!cable) return [];

    const conns = graph.connections.filter(
      (c) => c.kind === "cable" && c.cableId === cable.id
    );
    if (conns.length === 0) {
      const walker = runLinearWalk({ stopOnSplitter: false });
      walker.walkCable(cable.id, cable.siteAId);
      return walker.hops;
    }

    const isIntra = isIntraSiteCable(cable);
    const siteAId = cable.siteAId;
    const siteBId = cable.siteBId ?? cable.siteAId;
    const isInterSite = !isIntra && siteBId !== siteAId;
    const cableHop: TraceHop = {
      kind: "cable",
      siteId: siteAId,
      siteName: getSiteName(siteAId),
      isInterSite,
      farSiteId: isInterSite ? siteBId : undefined,
      farSiteName: isInterSite ? getSiteName(siteBId) : undefined,
      title: `Cable ${cable.name} (${cable.category})`,
      subtitle: isIntra
        ? `Intra-site @ ${getSiteName(siteAId)}`
        : `${getSiteName(siteAId)} ↔ ${getSiteName(siteBId)}`,
      cableId: cable.id,
      cableName: cable.name,
    };

    const conn1 = conns[0];
    const conn2 = conns[1];

    const side1 = runLinearWalk({ stopOnSplitter: false });
    side1.walkPort(conn1.portAId, conn1.id);

    const side2 = runLinearWalk({ stopOnSplitter: false });
    if (conn2) {
      side2.walkPort(conn2.portAId, conn2.id);
    } else if (isInterSite) {
      const openSiteId = conn1.siteId === siteAId ? siteBId : siteAId;
      side2.hops.push({
        kind: "site_destination",
        siteId: openSiteId,
        siteName: getSiteName(openSiteId),
        title: `Terminates at ${getSiteName(openSiteId)}`,
        subtitle: "Unterminated cable end",
      });
    }

    return [...reverseChain(side1.hops), cableHop, ...side2.hops];
  }

  const strand = graph.strands.get(start.id);
  if (!strand) return [];
  const cable = graph.cables.get(strand.cableId);
  if (!cable) return [];

  const intra = isIntraSiteCable(cable);
  const siteAId = cable.siteAId;
  const siteBId = cable.siteBId ?? cable.siteAId;
  const startHop = buildStrandHop(strand, cable, siteAId, siteBId);

  const side1 = runLinearWalk({ stopOnSplitter: false });
  side1.visitedStrandSites.add(`${strand.id}:${siteAId}`);
  side1.visitedStrandSites.add(`${strand.id}:${siteBId}`);
  side1.walkStrandExit(strand, cable, siteAId, undefined, !intra);

  const side2 = runLinearWalk({ stopOnSplitter: false });
  side2.visitedStrandSites.add(`${strand.id}:${siteAId}`);
  side2.visitedStrandSites.add(`${strand.id}:${siteBId}`);
  // Avoid double-walking the same splice if an intra-site pigtail has only one splice
  side2.walkStrandExit(
    strand,
    cable,
    intra ? siteAId : siteBId,
    undefined,
    !intra
  );

  // If intra-site (e.g. pigtail), side1 picked the splice and side2 might pick the same splice unless excluded;
  // check if side1 walked a splice so side2 takes the port side cleanly
  if (intra) {
    const firstSplice = graph.splices.find(
      (sp) =>
        (sp.strandAId === strand.id || sp.strandBId === strand.id) &&
        graph.spliceBoxes.get(sp.spliceBoxId)?.siteId === siteAId
    );
    if (firstSplice) {
      const side2PortOnly = runLinearWalk({ stopOnSplitter: false });
      side2PortOnly.visitedStrandSites.add(`${strand.id}:${siteAId}`);
      side2PortOnly.visitedStrandSites.add(`${strand.id}:${siteBId}`);
      side2PortOnly.walkStrandExit(strand, cable, siteAId, firstSplice.id, false);
      return [...reverseChain(side1.hops), startHop, ...side2PortOnly.hops];
    }
  }

  return [...reverseChain(side1.hops), startHop, ...side2.hops];
}

export interface StrandPathNode {
  kind: "segment" | "splice";
  // For kind === "segment":
  strandId?: number;
  cableId?: number;
  cableName?: string;
  cableCategory?: string;
  strandLabel?: string;
  colorHex?: string;
  splicedToLabel?: string | null;
  splicedToColorHex?: string | null;
  entrySiteId?: number;
  entrySiteName?: string;
  exitSiteId?: number;
  exitSiteName?: string;
  isIntraSite?: boolean;
  // For kind === "splice":
  spliceId?: number;
  spliceBoxId?: number;
  spliceBoxName?: string;
  siteId?: number;
  siteName?: string;
  tray?: string | null;
  colorMismatch?: boolean;
}

export interface StrandPathEndpoint {
  siteId: number;
  siteName: string;
  portLabel: string | null;
  portId: number | null;
}

export interface StrandPathChain {
  id: string;
  nodes: StrandPathNode[];
  startEndpoint: StrandPathEndpoint;
  endEndpoint: StrandPathEndpoint;
  siteIds: number[];
  cableIds: number[];
  spliceCount: number;
  hasMismatch: boolean;
}

export function buildPigtailPeerMap(
  spliceRows: Array<{ strandAId: number; strandBId: number }>,
  strandMap: Map<number, { id: number; cableId: number; label: string; colorHex: string }>,
  cableMap: Map<number, { id: number; name: string; category: string }>
): Map<number, { label: string; colorHex: string }> {
  const map = new Map<number, { label: string; colorHex: string }>();
  for (const sp of spliceRows) {
    const sA = strandMap.get(sp.strandAId);
    const sB = strandMap.get(sp.strandBId);
    const cA = sA ? cableMap.get(sA.cableId) : null;
    const cB = sB ? cableMap.get(sB.cableId) : null;
    if (sA && sB && cA?.category === "pigtail" && cB && cB.category !== "pigtail") {
      map.set(sA.id, {
        label: `${cB.name}-${sB.label}`,
        colorHex: sB.colorHex,
      });
    }
    if (sA && sB && cB?.category === "pigtail" && cA && cA.category !== "pigtail") {
      map.set(sB.id, {
        label: `${cA.name}-${sA.label}`,
        colorHex: sA.colorHex,
      });
    }
  }
  return map;
}

export function buildAllStrandPaths(graph: TopologyGraph): StrandPathChain[] {
  const fiberStrands = Array.from(graph.strands.values()).filter((s) => {
    const c = graph.cables.get(s.cableId);
    return c && (c.category === "fiber" || c.category === "pigtail");
  });

  const getSiteName = (siteId: number) =>
    graph.sites.get(siteId)?.name ?? `Site #${siteId}`;

  interface AdjEdge {
    spliceId: number;
    spliceBoxId: number;
    spliceBoxName: string;
    siteId: number;
    tray: string | null;
    peerStrandId: number;
  }

  const adj = new Map<number, AdjEdge[]>();
  for (const s of fiberStrands) {
    adj.set(s.id, []);
  }

  for (const sp of graph.splices) {
    const box = graph.spliceBoxes.get(sp.spliceBoxId);
    if (!box) continue;
    if (!adj.has(sp.strandAId) || !adj.has(sp.strandBId)) continue;
    adj.get(sp.strandAId)!.push({
      spliceId: sp.id,
      spliceBoxId: box.id,
      spliceBoxName: box.name,
      siteId: box.siteId,
      tray: sp.tray,
      peerStrandId: sp.strandBId,
    });
    adj.get(sp.strandBId)!.push({
      spliceId: sp.id,
      spliceBoxId: box.id,
      spliceBoxName: box.name,
      siteId: box.siteId,
      tray: sp.tray,
      peerStrandId: sp.strandAId,
    });
  }

  const findPortAt = (
    strandId: number,
    siteId: number,
    excludePortId?: number | null
  ): { portId: number; label: string } | null => {
    for (const conn of graph.connections) {
      if (conn.kind !== "strand" || conn.strandId !== strandId) continue;
      if (conn.siteId !== siteId) continue;
      if (excludePortId && conn.portAId === excludePortId) continue;
      const port = graph.ports.get(conn.portAId);
      const eq = port ? graph.equipment.get(port.equipmentId) : null;
      if (port && eq) {
        return { portId: port.id, label: `${eq.name} : ${port.name}` };
      }
    }
    return null;
  };

  const visited = new Set<number>();
  const chains: StrandPathChain[] = [];

  for (const seed of fiberStrands) {
    if (visited.has(seed.id)) continue;

    // Collect connected component
    const component: number[] = [];
    const queue = [seed.id];
    visited.add(seed.id);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      component.push(curr);
      for (const edge of adj.get(curr) ?? []) {
        if (!visited.has(edge.peerStrandId)) {
          visited.add(edge.peerStrandId);
          queue.push(edge.peerStrandId);
        }
      }
    }

    // Pick deterministic starting endpoint (prefer degree <= 1, non-pigtail, alphabetical site/cable)
    const endpoints = component.filter((id) => (adj.get(id)?.length ?? 0) <= 1);
    const candidates = endpoints.length > 0 ? endpoints : component;

    const scoreStrand = (id: number) => {
      const s = graph.strands.get(id)!;
      const c = graph.cables.get(s.cableId)!;
      const edges = adj.get(id) ?? [];
      const freeSiteId =
        edges.length === 1 && !isIntraSiteCable(c)
          ? c.siteAId === edges[0].siteId
            ? (c.siteBId ?? c.siteAId)
            : c.siteAId
          : c.siteAId;
      return `${getSiteName(freeSiteId)}|${c.name}|${s.label}|${id}`;
    };

    candidates.sort((a, b) => scoreStrand(a).localeCompare(scoreStrand(b)));
    const startId = candidates[0];

    const nodes: StrandPathNode[] = [];
    const siteSet = new Set<number>();
    const cableSet = new Set<number>();
    let spliceCount = 0;
    let hasMismatch = false;

    const walkedStrands = new Set<number>([startId]);
    let currId: number | null = startId;
    let prevSiteId: number | null = null;
    let firstEntrySiteId = graph.cables.get(graph.strands.get(startId)!.cableId)!.siteAId;
    let lastExitSiteId = firstEntrySiteId;
    let lastStrandId = startId;

    while (currId !== null) {
      const strand = graph.strands.get(currId)!;
      const cable = graph.cables.get(strand.cableId)!;
      const intra = isIntraSiteCable(cable);
      const nextEdge: AdjEdge | undefined = (adj.get(currId) ?? []).find(
        (e) => !walkedStrands.has(e.peerStrandId)
      );

      let entrySiteId: number;
      let exitSiteId: number;

      if (prevSiteId === null) {
        if (nextEdge) {
          exitSiteId = nextEdge.siteId;
          entrySiteId = intra
            ? exitSiteId
            : cable.siteAId === exitSiteId
            ? (cable.siteBId ?? exitSiteId)
            : cable.siteAId;
        } else {
          entrySiteId = cable.siteAId;
          exitSiteId = intra ? cable.siteAId : (cable.siteBId ?? cable.siteAId);
        }
        firstEntrySiteId = entrySiteId;
      } else {
        entrySiteId = prevSiteId;
        exitSiteId = nextEdge
          ? nextEdge.siteId
          : intra
          ? entrySiteId
          : cable.siteAId === entrySiteId
          ? (cable.siteBId ?? entrySiteId)
          : cable.siteAId;
      }

      lastExitSiteId = exitSiteId;
      lastStrandId = currId;
      siteSet.add(entrySiteId);
      siteSet.add(exitSiteId);
      cableSet.add(cable.id);

      const pigtailPeerEdge =
        cable.category === "pigtail"
          ? (adj.get(strand.id) ?? []).find((e) => {
              const peerS = graph.strands.get(e.peerStrandId);
              const peerC = peerS ? graph.cables.get(peerS.cableId) : null;
              return peerC && peerC.category !== "pigtail";
            })
          : undefined;
      const pigtailPeerStrand = pigtailPeerEdge
        ? graph.strands.get(pigtailPeerEdge.peerStrandId)
        : undefined;
      const pigtailPeerCable = pigtailPeerStrand
        ? graph.cables.get(pigtailPeerStrand.cableId)
        : undefined;

      nodes.push({
        kind: "segment",
        strandId: strand.id,
        cableId: cable.id,
        cableName: cable.name,
        cableCategory: cable.category,
        strandLabel: strand.label,
        colorHex: strand.colorHex,
        splicedToLabel:
          pigtailPeerStrand && pigtailPeerCable
            ? `${pigtailPeerCable.name}-${pigtailPeerStrand.label}`
            : null,
        splicedToColorHex: pigtailPeerStrand?.colorHex ?? null,
        entrySiteId,
        entrySiteName: getSiteName(entrySiteId),
        exitSiteId,
        exitSiteName: getSiteName(exitSiteId),
        isIntraSite: intra,
      });

      if (nextEdge) {
        const peerStrand = graph.strands.get(nextEdge.peerStrandId)!;
        const peerCable = graph.cables.get(peerStrand.cableId)!;
        const mismatch =
          cable.category === "fiber" &&
          peerCable.category === "fiber" &&
          strand.label.toLowerCase() !== peerStrand.label.toLowerCase();
        if (mismatch) hasMismatch = true;
        spliceCount += 1;
        siteSet.add(nextEdge.siteId);

        nodes.push({
          kind: "splice",
          spliceId: nextEdge.spliceId,
          spliceBoxId: nextEdge.spliceBoxId,
          spliceBoxName: nextEdge.spliceBoxName,
          siteId: nextEdge.siteId,
          siteName: getSiteName(nextEdge.siteId),
          tray: nextEdge.tray,
          colorMismatch: mismatch,
        });

        walkedStrands.add(nextEdge.peerStrandId);
        prevSiteId = nextEdge.siteId;
        currId = nextEdge.peerStrandId;
      } else {
        currId = null;
      }
    }

    const startPort = findPortAt(startId, firstEntrySiteId);
    const endPort = findPortAt(
      lastStrandId,
      lastExitSiteId,
      startId === lastStrandId ? startPort?.portId : null
    );

    chains.push({
      id: `path-${component.slice().sort((a, b) => a - b).join("-")}`,
      nodes,
      startEndpoint: {
        siteId: firstEntrySiteId,
        siteName: getSiteName(firstEntrySiteId),
        portLabel: startPort?.label ?? null,
        portId: startPort?.portId ?? null,
      },
      endEndpoint: {
        siteId: lastExitSiteId,
        siteName: getSiteName(lastExitSiteId),
        portLabel: endPort?.label ?? null,
        portId: endPort?.portId ?? null,
      },
      siteIds: Array.from(siteSet),
      cableIds: Array.from(cableSet),
      spliceCount,
      hasMismatch,
    });
  }

  chains.sort((a, b) => {
    if (b.spliceCount !== a.spliceCount) return b.spliceCount - a.spliceCount;
    return a.startEndpoint.siteName.localeCompare(b.startEndpoint.siteName);
  });

  return chains;
}
