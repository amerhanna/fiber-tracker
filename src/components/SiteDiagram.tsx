"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Cable, Cpu, GitFork, GripVertical, Plug, RotateCcw } from "lucide-react";
import { formatCableCategory, formatEquipmentType, isLightHex } from "@/lib/colors";
import type { EquipmentTemplateRow } from "./DeviceTypesClient";
import { FiberBadge } from "./FiberBadge";
import { PortIcon } from "./PortIcon";

export interface SiteDetailData {
  activeScenario?: {
    id: number;
    name: string;
    description: string | null;
  } | null;
  plannedRemovals?: Array<{
    changeId: number;
    entityType: string;
    label: string;
    direct: boolean;
  }>;
  site: {
    id: number;
    clusterId: number;
    clusterName: string;
    name: string;
    address: string | null;
    notes: string | null;
    changeStatus?: "added";
  };
  allSites: Array<{ id: number; name: string; clusterId: number }>;
  cables: Array<{
    id: number;
    name: string;
    category: string;
    siteAId: number;
    siteBId: number | null;
    notes: string | null;
    isIntraSite: boolean;
    remoteSite: { id: number; name: string } | null;
    cableTerminationsHere: Array<{ refId: number; label: string }>;
    availableAsCableHere: boolean;
    changeStatus?: "added";
    strands: Array<{
      id: number;
      cableId: number;
      label: string;
      colorHex: string;
      splicedToLabel?: string | null;
      splicedToColorHex?: string | null;
      sortOrder: number;
      changeStatus?: "added";
      terminationsHere: Array<{
        kind: "splice" | "port";
        label: string;
        refId: number;
      }>;
      availableHere: boolean;
    }>;
  }>;
  spliceBoxes: Array<{
    id: number;
    siteId: number;
    name: string;
    notes: string | null;
    changeStatus?: "added";
    splices: Array<{
      id: number;
      tray: string | null;
      notes: string | null;
      colorMismatch: boolean;
      changeStatus?: "added";
      strandA: {
        id: number;
        label: string;
        colorHex: string;
        cableId: number;
        cableName: string;
        cableCategory: string;
        splicedToLabel?: string | null;
        splicedToColorHex?: string | null;
      } | null;
      strandB: {
        id: number;
        label: string;
        colorHex: string;
        cableId: number;
        cableName: string;
        cableCategory: string;
        splicedToLabel?: string | null;
        splicedToColorHex?: string | null;
      } | null;
    }>;
  }>;
  equipment: Array<{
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
    changeStatus?: "added";
    ports: Array<{
      id: number;
      equipmentId: number;
      name: string;
      portType: string;
      colorHex?: string | null;
      sortOrder: number;
      changeStatus?: "added";
      connection: null | {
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
      };
    }>;
  }>;
  equipmentTemplates: EquipmentTemplateRow[];
  wirelessLinks?: Array<{
    id: number;
    name: string;
    apEquipmentId: number;
    stationEquipmentId: number;
    apEquipmentName: string;
    apSiteId: number | null;
    apSiteName: string;
    stationEquipmentName: string;
    stationSiteId: number | null;
    stationSiteName: string;
    ssid: string | null;
    frequency: string | null;
    channelWidth: string | null;
    notes: string | null;
    changeStatus?: "added";
  }>;
  clusterWirelessRadios?: Array<{
    id: number;
    name: string;
    model: string | null;
    siteId: number;
    siteName: string;
    ssid: string | null;
    frequency: string | null;
    wirelessMode: string | null;
  }>;
}

interface DiagramEdge {
  key: string;
  d: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: string;
  dashed?: boolean;
  strandIds: number[];
  portIds: number[];
  cableId?: number;
  label?: { x: number; y: number; text: string };
}

function readableLineColor(hex?: string | null): string {
  if (!hex) return "#64748b";
  if (isLightHex(hex)) {
    const lower = hex.toLowerCase();
    if (lower.startsWith("#ff") || lower.startsWith("#facc") || lower.startsWith("#eab")) {
      return "#ca8a04";
    }
    return "#64748b";
  }
  return hex;
}

function isHiddenPatchCable(cable: SiteDetailData["cables"][number]): boolean {
  return (
    cable.isIntraSite &&
    (cable.category === "ethernet" || cable.category === "fiber_patch")
  );
}

function groupSplicesByTray(
  splices: SiteDetailData["spliceBoxes"][number]["splices"]
) {
  const map = new Map<string, typeof splices>();
  for (const sp of splices) {
    const key = sp.tray?.trim() || "Default Tray";
    const list = map.get(key) ?? [];
    list.push(sp);
    map.set(key, list);
  }
  return Array.from(map.entries()).sort(([a], [b]) => {
    if (a === "Default Tray") return 1;
    if (b === "Default Tray") return -1;
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  });
}

function verticalCurve(x1: number, y1: number, x2: number, y2: number): string {
  const dy = Math.max(24, Math.abs(y2 - y1) * 0.5);
  const dir = y2 >= y1 ? 1 : -1;
  return `M ${x1} ${y1} C ${x1} ${y1 + dir * dy}, ${x2} ${y2 - dir * dy}, ${x2} ${y2}`;
}

export function SiteDiagram({
  detail,
  hoveredStrandIds,
  hoveredCableId = null,
  hoveredPortIds,
  onHoverStrand,
  onHoverCable,
  onHoverPort,
  onClearHover,
  onTracePort,
  onTraceStrand,
  onTraceCable,
}: {
  detail: SiteDetailData;
  hoveredStrandIds: Set<number>;
  hoveredCableId?: number | null;
  hoveredPortIds?: Set<number>;
  onHoverStrand: (strandId: number) => void;
  onHoverCable?: (cableId: number) => void;
  onHoverPort?: (port: SiteDetailData["equipment"][number]["ports"][number]) => void;
  onClearHover: () => void;
  onTracePort: (id: number, label: string) => void;
  onTraceStrand: (id: number, label: string) => void;
  onTraceCable: (id: number, label: string) => void;
}) {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const anchorRefs = useRef<Map<string, HTMLElement>>(new Map());
  const [edges, setEdges] = useState<DiagramEdge[]>([]);
  const [svgSize, setSvgSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [hoveredPortId, setHoveredPortId] = useState<number | null>(null);
  const [showAllLines, setShowAllLines] = useState(true);
  const [draggedEqId, setDraggedEqId] = useState<number | null>(null);
  const [dragOverEqId, setDragOverEqId] = useState<number | null>(null);
  const storageKey = `ft_site_diagram_eq_order_${detail.site.id}`;
  const rawEquipmentOrder = useSyncExternalStore(
    useCallback(
      (onStoreChange) => {
        const handler = () => onStoreChange();
        window.addEventListener("storage", handler);
        window.addEventListener("ft-eq-order", handler);
        return () => {
          window.removeEventListener("storage", handler);
          window.removeEventListener("ft-eq-order", handler);
        };
      },
      []
    ),
    () => {
      try {
        return window.localStorage.getItem(storageKey);
      } catch {
        return null;
      }
    },
    () => null
  );

  const equipmentOrder = useMemo<number[] | null>(() => {
    if (!rawEquipmentOrder) return null;
    try {
      const parsed = JSON.parse(rawEquipmentOrder);
      if (Array.isArray(parsed) && parsed.every((x) => typeof x === "number")) {
        return parsed;
      }
    } catch {
      // ignore parse errors
    }
    return null;
  }, [rawEquipmentOrder]);

  const orderedEquipment = useMemo(() => {
    if (!equipmentOrder || equipmentOrder.length === 0) return detail.equipment;
    const rank = new Map(equipmentOrder.map((id, idx) => [id, idx]));
    return [...detail.equipment].sort((a, b) => {
      const ra = rank.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const rb = rank.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      return ra - rb;
    });
  }, [detail.equipment, equipmentOrder]);

  function handleDropEquipment(targetEqId: number) {
    if (draggedEqId === null || draggedEqId === targetEqId) {
      setDraggedEqId(null);
      setDragOverEqId(null);
      return;
    }
    const currentIds = orderedEquipment.map((e) => e.id);
    const fromIdx = currentIds.indexOf(draggedEqId);
    const toIdx = currentIds.indexOf(targetEqId);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = [...currentIds];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
      window.dispatchEvent(new Event("ft-eq-order"));
    } catch {
      // ignore storage errors
    }
    setDraggedEqId(null);
    setDragOverEqId(null);
  }

  function resetEquipmentOrder() {
    try {
      window.localStorage.removeItem(storageKey);
      window.dispatchEvent(new Event("ft-eq-order"));
    } catch {
      // ignore storage errors
    }
  }

  const registerAnchor = useCallback(
    (key: string) => (el: HTMLElement | null) => {
      if (el) anchorRefs.current.set(key, el);
      else anchorRefs.current.delete(key);
    },
    []
  );

  const { topCables, pigtailCables, pigtailStrandIds, portArcCount } = useMemo(() => {
    const top = detail.cables.filter(
      (c) => c.category !== "pigtail" && !isHiddenPatchCable(c)
    );
    const pigtails = detail.cables.filter((c) => c.category === "pigtail");
    const pgIds = new Set<number>();
    for (const pg of pigtails) {
      for (const st of pg.strands) pgIds.add(st.id);
    }

    const seenPairs = new Set<string>();
    let arcs = 0;
    const portsByCable = new Map<number, number[]>();
    for (const eq of detail.equipment) {
      for (const p of eq.ports) {
        if (p.connection?.kind === "port" && p.connection.peerPort) {
          const a = Math.min(p.id, p.connection.peerPort.id);
          const b = Math.max(p.id, p.connection.peerPort.id);
          const key = `port:${a}-${b}`;
          if (!seenPairs.has(key)) {
            seenPairs.add(key);
            arcs += 1;
          }
        } else if (p.connection?.kind === "cable" && p.connection.cable) {
          const list = portsByCable.get(p.connection.cable.id) ?? [];
          list.push(p.id);
          portsByCable.set(p.connection.cable.id, list);
        }
      }
    }
    for (const list of portsByCable.values()) {
      if (list.length >= 2) arcs += 1;
    }

    return {
      topCables: top,
      pigtailCables: pigtails,
      pigtailStrandIds: pgIds,
      portArcCount: arcs,
    };
  }, [detail]);

  const recomputeEdges = useCallback(() => {
    const container = canvasRef.current;
    if (!container) return;

    const cRect = container.getBoundingClientRect();
    const width = container.scrollWidth;
    const height = container.scrollHeight;
    setSvgSize({ width, height });

    const getBox = (key: string) => {
      const el = anchorRefs.current.get(key);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        cx: r.left - cRect.left + container.scrollLeft + r.width / 2,
        top: r.top - cRect.top + container.scrollTop,
        bottom: r.bottom - cRect.top + container.scrollTop,
      };
    };

    const nextEdges: DiagramEdge[] = [];

    // 1. Splice lines: Tier 1 strands (down into splice) & Tier 3 pigtails (up into splice)
    for (const box of detail.spliceBoxes) {
      for (const sp of box.splices) {
        const sides = [
          { side: "a", strand: sp.strandA },
          { side: "b", strand: sp.strandB },
        ] as const;

        for (const { side, strand } of sides) {
          if (!strand) continue;
          const spliceBox = getBox(`splice-${sp.id}-${side}`);
          const strandBox = getBox(`strand-${strand.id}`);
          if (!spliceBox || !strandBox) continue;

          const isPigtail = pigtailStrandIds.has(strand.id);
          const x1 = strandBox.cx;
          const y1 = isPigtail ? strandBox.top : strandBox.bottom;
          const x2 = spliceBox.cx;
          const y2 = isPigtail ? spliceBox.bottom : spliceBox.top;

          nextEdges.push({
            key: `sp-${sp.id}-${side}-${strand.id}`,
            d: verticalCurve(x1, y1, x2, y2),
            x1,
            y1,
            x2,
            y2,
            stroke: readableLineColor(strand.colorHex),
            strandIds: [strand.id],
            portIds: [],
          });
        }
      }
    }

    // 2. Port connections to strands (Tier 1 or Tier 3 -> Tier 4) and Tier 1 cables -> Tier 4
    const cablePortsMap = new Map<
      number,
      Array<{ portId: number; name: string; category: string }>
    >();
    const seenDirectPortPairs = new Set<string>();
    const portArcs: Array<{
      key: string;
      portAId: number;
      portBId: number;
      cableId?: number;
      label: string;
      stroke: string;
      dashed?: boolean;
    }> = [];

    for (const eq of detail.equipment) {
      for (const port of eq.ports) {
        const conn = port.connection;
        if (!conn) continue;

        const portBox = getBox(`port-${port.id}`);
        if (!portBox) continue;

        if (conn.kind === "strand" && conn.strand) {
          const strandBox = getBox(`strand-${conn.strand.id}`);
          if (strandBox) {
            nextEdges.push({
              key: `port-strand-${port.id}-${conn.strand.id}`,
              d: verticalCurve(strandBox.cx, strandBox.bottom, portBox.cx, portBox.top),
              x1: strandBox.cx,
              y1: strandBox.bottom,
              x2: portBox.cx,
              y2: portBox.top,
              stroke: readableLineColor(
                conn.strand.splicedToColorHex ?? conn.strand.colorHex
              ),
              strandIds: [conn.strand.id],
              portIds: [port.id],
            });
          }
        } else if (conn.kind === "cable" && conn.cable) {
          const cableBox = getBox(`cable-${conn.cable.id}`);
          if (cableBox) {
            nextEdges.push({
              key: `port-cable-${port.id}-${conn.cable.id}`,
              d: verticalCurve(cableBox.cx, cableBox.bottom, portBox.cx, portBox.top),
              x1: cableBox.cx,
              y1: cableBox.bottom,
              x2: portBox.cx,
              y2: portBox.top,
              stroke: conn.cable.category === "ethernet" ? "#2563eb" : "#64748b",
              strandIds: [],
              portIds: [port.id],
              cableId: conn.cable.id,
            });
          } else {
            const list = cablePortsMap.get(conn.cable.id) ?? [];
            list.push({
              portId: port.id,
              name: conn.cable.name,
              category: conn.cable.category,
            });
            cablePortsMap.set(conn.cable.id, list);
          }
        } else if (conn.kind === "port" && conn.peerPort) {
          const a = Math.min(port.id, conn.peerPort.id);
          const b = Math.max(port.id, conn.peerPort.id);
          const pairKey = `port-${a}-${b}`;
          if (!seenDirectPortPairs.has(pairKey)) {
            seenDirectPortPairs.add(pairKey);
            portArcs.push({
              key: pairKey,
              portAId: a,
              portBId: b,
              label: conn.label || "Direct",
              stroke: "#475569",
              dashed: true,
            });
          }
        }
      }
    }

    for (const [cableId, entries] of cablePortsMap.entries()) {
      if (entries.length < 2) continue;
      const [first, second] = entries;
      portArcs.push({
        key: `cable-arc-${cableId}`,
        portAId: first.portId,
        portBId: second.portId,
        cableId,
        label: first.name,
        stroke:
          first.category === "ethernet"
            ? "#2563eb"
            : first.category === "fiber_patch"
            ? "#059669"
            : "#64748b",
      });
    }

    // 3. Port-to-port downward U-arcs below Tier 4 equipment row
    portArcs.forEach((arc, idx) => {
      const boxA = getBox(`port-${arc.portAId}`);
      const boxB = getBox(`port-${arc.portBId}`);
      if (!boxA || !boxB) return;

      const x1 = boxA.cx;
      const y1 = boxA.bottom;
      const x2 = boxB.cx;
      const y2 = boxB.bottom;
      const baseY = Math.max(y1, y2);
      const drop = 28 + idx * 24;
      const ctrlY = baseY + drop;
      const d = `M ${x1} ${y1} C ${x1} ${ctrlY}, ${x2} ${ctrlY}, ${x2} ${y2}`;
      const labelX = (x1 + x2) / 2;
      const labelY = (y1 + y2) / 2 + drop * 0.72;

      nextEdges.push({
        key: arc.key,
        d,
        x1,
        y1,
        x2,
        y2,
        stroke: arc.stroke,
        dashed: arc.dashed,
        strandIds: [],
        portIds: [arc.portAId, arc.portBId],
        cableId: arc.cableId,
        label: { x: labelX, y: labelY, text: arc.label },
      });
    });

    setEdges(nextEdges);
  }, [detail, pigtailStrandIds]);

  useLayoutEffect(() => {
    const raf = requestAnimationFrame(() => recomputeEdges());
    const container = canvasRef.current;
    if (!container) return () => cancelAnimationFrame(raf);

    const observer = new ResizeObserver(() => recomputeEdges());
    observer.observe(container);
    window.addEventListener("resize", recomputeEdges);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("resize", recomputeEdges);
    };
  }, [recomputeEdges, orderedEquipment]);

  const anyHovered =
    hoveredStrandIds.size > 0 ||
    hoveredCableId !== null ||
    (hoveredPortIds?.size ?? 0) > 0 ||
    hoveredPortId !== null;
  const bottomPad = Math.max(20, portArcCount * 26 + 24);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Site Wiring Diagram — {detail.site.name}
          </h2>
          <p className="text-xs text-slate-500">
            Cables &rarr; Splice Boxes &rarr; Pigtails &rarr; Equipment. Drag equipment cards to reorder; hover any node to highlight its path.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {equipmentOrder ? (
            <button
              type="button"
              onClick={resetEquipmentOrder}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3 w-3" /> Reset Order
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setShowAllLines((v) => !v)}
            className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            {showAllLines ? "Lines: All" : "Lines: Hover Only"}
          </button>
        </div>
      </div>

      <div
        ref={canvasRef}
        className="relative overflow-x-auto rounded-lg border border-slate-100 bg-slate-50/40 p-4"
        style={{ paddingBottom: `${bottomPad}px` }}
      >
        {/* Background SVG Connection Layer (unhighlighted lines behind boxes) */}
        <svg
          aria-hidden="true"
          width={svgSize.width}
          height={svgSize.height}
          className="pointer-events-none absolute left-0 top-0 z-0"
        >
          {edges.map((edge) => {
            const isHighlighted =
              edge.strandIds.some((id) => hoveredStrandIds.has(id)) ||
              (hoveredCableId !== null && edge.cableId === hoveredCableId) ||
              (hoveredPortIds !== undefined &&
                edge.portIds.some((id) => hoveredPortIds.has(id))) ||
              (hoveredPortId !== null && edge.portIds.includes(hoveredPortId));

            if (isHighlighted || !showAllLines) return null;

            const opacity = anyHovered ? 0.14 : 0.58;

            return (
              <g key={edge.key}>
                <path
                  d={edge.d}
                  fill="none"
                  stroke={edge.stroke}
                  strokeWidth={1.75}
                  strokeOpacity={opacity}
                  strokeDasharray={edge.dashed ? "5 4" : undefined}
                  strokeLinecap="round"
                />
                {edge.label ? (
                  <g
                    transform={`translate(${edge.label.x}, ${edge.label.y})`}
                    opacity={anyHovered ? 0.25 : 0.95}
                  >
                    <rect
                      x={-(edge.label.text.length * 3.8 + 10)}
                      y={-10}
                      width={edge.label.text.length * 7.6 + 20}
                      height={18}
                      rx={9}
                      fill="#ffffff"
                      stroke={edge.stroke}
                      strokeWidth={1}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      y={-1}
                      fontSize={10}
                      fontWeight={600}
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      fill="#0f172a"
                    >
                      {edge.label.text}
                    </text>
                  </g>
                ) : null}
              </g>
            );
          })}
        </svg>

        {/* Foreground SVG Connection Layer (highlighted lines above boxes) */}
        <svg
          aria-hidden="true"
          width={svgSize.width}
          height={svgSize.height}
          className="pointer-events-none absolute left-0 top-0 z-20"
        >
          {edges.map((edge) => {
            const isHighlighted =
              edge.strandIds.some((id) => hoveredStrandIds.has(id)) ||
              (hoveredCableId !== null && edge.cableId === hoveredCableId) ||
              (hoveredPortIds !== undefined &&
                edge.portIds.some((id) => hoveredPortIds.has(id))) ||
              (hoveredPortId !== null && edge.portIds.includes(hoveredPortId));

            if (!isHighlighted) return null;

            return (
              <g key={`fg-${edge.key}`}>
                <path
                  d={edge.d}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={5}
                  strokeOpacity={0.85}
                  strokeLinecap="round"
                />
                <path
                  d={edge.d}
                  fill="none"
                  stroke={edge.stroke}
                  strokeWidth={2.75}
                  strokeOpacity={0.98}
                  strokeDasharray={edge.dashed ? "5 4" : undefined}
                  strokeLinecap="round"
                />
                <circle
                  cx={edge.x1}
                  cy={edge.y1}
                  r={3.5}
                  fill={edge.stroke}
                  stroke="#ffffff"
                  strokeWidth={1.25}
                />
                <circle
                  cx={edge.x2}
                  cy={edge.y2}
                  r={3.5}
                  fill={edge.stroke}
                  stroke="#ffffff"
                  strokeWidth={1.25}
                />
                {edge.label ? (
                  <g transform={`translate(${edge.label.x}, ${edge.label.y})`}>
                    <rect
                      x={-(edge.label.text.length * 3.8 + 10)}
                      y={-10}
                      width={edge.label.text.length * 7.6 + 20}
                      height={18}
                      rx={9}
                      fill="#ffffff"
                      stroke={edge.stroke}
                      strokeWidth={1.6}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      y={-1}
                      fontSize={10}
                      fontWeight={700}
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      fill="#0f172a"
                    >
                      {edge.label.text}
                    </text>
                  </g>
                ) : null}
              </g>
            );
          })}
        </svg>

        <div className="relative z-10 flex min-w-max flex-col gap-12">
          {/* Tier 1: Cables & Strands */}
          <section className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              1. Cables &amp; Strands
            </div>
            {topCables.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 bg-white/80 p-3 text-xs text-slate-500">
                No trunk, drop, or inter-site cables at this site.
              </p>
            ) : (
              <div className="flex flex-wrap items-start gap-3">
                {topCables.map((cable) => (
                  <div
                    key={cable.id}
                    className={`rounded-lg border p-2.5 shadow-2xs ${
                      cable.changeStatus === "added"
                        ? "border-emerald-300 bg-emerald-50/90"
                        : "border-slate-200 bg-white/95"
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900">
                        {cable.changeStatus === "added" ? "+ " : ""}
                        {cable.name}
                      </span>
                      {cable.remoteSite ? (
                        <Link
                          href={`/sites/${cable.remoteSite.id}`}
                          className="inline-flex items-center gap-1 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 hover:bg-blue-100"
                        >
                          <ArrowRight className="h-2.5 w-2.5" />
                          {cable.remoteSite.name}
                        </Link>
                      ) : (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          {formatCableCategory(cable.category)}
                        </span>
                      )}
                    </div>
                    {cable.category === "fiber" ? (
                      <div className="flex flex-wrap gap-1.5">
                        {cable.strands.map((st) => {
                          const highlighted = hoveredStrandIds.has(st.id);
                          return (
                            <button
                              key={st.id}
                              ref={registerAnchor(`strand-${st.id}`)}
                              type="button"
                              onMouseEnter={() => onHoverStrand(st.id)}
                              onMouseLeave={onClearHover}
                              onFocus={() => onHoverStrand(st.id)}
                              onBlur={onClearHover}
                              onClick={() =>
                                onTraceStrand(
                                  st.id,
                                  st.splicedToLabel
                                    ? `${cable.name} (${st.splicedToLabel})`
                                    : `${cable.name}-${st.label}`
                                )
                              }
                              className={`rounded-full p-0.5 transition ${
                                highlighted
                                  ? "ring-2 ring-blue-500 shadow-xs"
                                  : "hover:ring-2 hover:ring-blue-400"
                              }`}
                              title={
                                st.splicedToLabel
                                  ? `${cable.name} - ${st.label} (spliced: ${st.splicedToLabel})`
                                  : `${cable.name} - ${st.label}`
                              }
                              aria-label={`${cable.name} - ${st.label}`}
                            >
                              <span
                                className={`block h-4 w-4 rounded-full ${
                                  isLightHex(st.colorHex)
                                    ? "border border-slate-400"
                                    : "border border-black/20"
                                }`}
                                style={{ backgroundColor: st.colorHex }}
                              />
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <button
                        ref={registerAnchor(`cable-${cable.id}`)}
                        type="button"
                        onMouseEnter={() => onHoverCable?.(cable.id)}
                        onMouseLeave={onClearHover}
                        onFocus={() => onHoverCable?.(cable.id)}
                        onBlur={onClearHover}
                        onClick={() =>
                          onTraceCable(cable.id, `Cable ${cable.name}`)
                        }
                        className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium text-slate-700 transition ${
                          hoveredCableId === cable.id
                            ? "border-blue-500 bg-blue-50 ring-2 ring-blue-400"
                            : "border-slate-200 bg-slate-50 hover:border-blue-400"
                        }`}
                      >
                        <Cable className="h-3.5 w-3.5 text-blue-600" />
                        <span>{formatCableCategory(cable.category)}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Tier 2: Splice Boxes */}
          <section className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              2. Splice Boxes
            </div>
            {detail.spliceBoxes.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 bg-white/80 p-3 text-xs text-slate-500">
                No splice boxes in this site.
              </p>
            ) : (
              <div className="flex flex-wrap items-start gap-3">
                {detail.spliceBoxes.map((box) => {
                  const trays = groupSplicesByTray(box.splices);
                  return (
                    <div
                      key={box.id}
                      className="rounded-lg border border-amber-200 bg-amber-50/90 p-3 shadow-2xs"
                    >
                      <div className="mb-2 flex items-center gap-2">
                        <GitFork className="h-4 w-4 text-amber-600" />
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {box.name}
                        </span>
                      </div>
                      {trays.length === 0 ? (
                        <p className="text-[11px] text-slate-500">No splices</p>
                      ) : (
                        <div className="space-y-2">
                          {trays.map(([trayName, traySplices]) => (
                            <div
                              key={trayName}
                              className="rounded-md border border-amber-200/80 bg-white/95 p-2"
                            >
                              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-amber-800">
                                {trayName}
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {traySplices.map((sp) => {
                                  const rowHighlighted =
                                    (sp.strandA && hoveredStrandIds.has(sp.strandA.id)) ||
                                    (sp.strandB && hoveredStrandIds.has(sp.strandB.id));
                                  return (
                                    <div
                                      key={sp.id}
                                      onMouseEnter={() => {
                                        if (sp.strandA) onHoverStrand(sp.strandA.id);
                                        else if (sp.strandB) onHoverStrand(sp.strandB.id);
                                      }}
                                      onMouseLeave={onClearHover}
                                      className={`flex items-center gap-1 rounded-md border px-1.5 py-1 transition ${
                                        rowHighlighted
                                          ? "border-blue-500 bg-blue-50 ring-2 ring-blue-400"
                                          : "border-slate-200 bg-slate-50"
                                      }`}
                                    >
                                      {sp.strandA ? (
                                        <button
                                          ref={registerAnchor(`splice-${sp.id}-a`)}
                                          type="button"
                                          title={`${sp.strandA.cableName} - ${sp.strandA.label}`}
                                          onFocus={() => onHoverStrand(sp.strandA!.id)}
                                          onBlur={onClearHover}
                                          onClick={() =>
                                            onTraceStrand(
                                              sp.strandA!.id,
                                              `${sp.strandA!.cableName}-${sp.strandA!.label}`
                                            )
                                          }
                                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-800"
                                        >
                                          <span
                                            aria-hidden="true"
                                            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                              isLightHex(sp.strandA.colorHex)
                                                ? "border border-slate-400"
                                                : "border border-black/15"
                                            }`}
                                            style={{ backgroundColor: sp.strandA.colorHex }}
                                          />
                                          <span>{sp.strandA.cableName}</span>
                                        </button>
                                      ) : null}
                                      <span className="px-0.5 text-slate-400">
                                        {sp.colorMismatch ? (
                                          <AlertTriangle
                                            className="h-3 w-3 text-amber-600"
                                            aria-label="Cross-color splice"
                                          />
                                        ) : (
                                          <span className="text-[9px] font-bold">●</span>
                                        )}
                                      </span>
                                      {sp.strandB ? (
                                        <button
                                          ref={registerAnchor(`splice-${sp.id}-b`)}
                                          type="button"
                                          title={`${sp.strandB.cableName} - ${sp.strandB.label}`}
                                          onFocus={() => onHoverStrand(sp.strandB!.id)}
                                          onBlur={onClearHover}
                                          onClick={() =>
                                            onTraceStrand(
                                              sp.strandB!.id,
                                              `${sp.strandB!.cableName}-${sp.strandB!.label}`
                                            )
                                          }
                                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-800"
                                        >
                                          <span
                                            aria-hidden="true"
                                            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                              isLightHex(sp.strandB.colorHex)
                                                ? "border border-slate-400"
                                                : "border border-black/15"
                                            }`}
                                            style={{ backgroundColor: sp.strandB.colorHex }}
                                          />
                                          <span>{sp.strandB.cableName}</span>
                                        </button>
                                      ) : null}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Tier 3: Pigtails */}
          <section className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              3. Pigtails ({pigtailCables.length})
            </div>
            {pigtailCables.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 bg-white/80 p-3 text-xs text-slate-500">
                No pigtails in this site.
              </p>
            ) : (
              <div className="flex flex-wrap items-start gap-2.5 rounded-lg border border-slate-200 bg-white/95 p-3">
                {pigtailCables.map((cable) => {
                  const st = cable.strands[0];
                  if (!st) return null;
                  const highlighted = hoveredStrandIds.has(st.id);
                  return (
                    <div key={cable.id} className="flex flex-col items-center gap-0.5">
                      <button
                        ref={registerAnchor(`strand-${st.id}`)}
                        type="button"
                        onMouseEnter={() => onHoverStrand(st.id)}
                        onMouseLeave={onClearHover}
                        onFocus={() => onHoverStrand(st.id)}
                        onBlur={onClearHover}
                        onClick={() =>
                          onTraceStrand(
                            st.id,
                            st.splicedToLabel
                              ? `${cable.name} (${st.splicedToLabel})`
                              : `${cable.name}-${st.label}`
                          )
                        }
                        title={cable.notes ?? undefined}
                        className={`rounded transition ${
                          highlighted
                            ? "ring-2 ring-blue-500 shadow-xs"
                            : "hover:ring-2 hover:ring-blue-400"
                        }`}
                      >
                        <FiberBadge
                          cableName={cable.name}
                          strandLabel={st.label}
                          colorHex={st.colorHex}
                          splicedToLabel={st.splicedToLabel}
                          splicedToColorHex={st.splicedToColorHex}
                          compact
                        />
                      </button>
                      {cable.notes ? (
                        <span className="max-w-[120px] truncate text-[10px] text-slate-500">
                          {cable.notes}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Tier 4: Equipment & Ports */}
          <section className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              4. Equipment &amp; Ports
            </div>
            {detail.equipment.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 bg-white/80 p-3 text-xs text-slate-500">
                No equipment in this site.
              </p>
            ) : (
              <div className="flex flex-wrap items-start gap-4">
                {orderedEquipment.map((eq) => (
                  <div
                    key={eq.id}
                    draggable
                    onDragStart={(e) => {
                      setDraggedEqId(eq.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverEqId !== eq.id) setDragOverEqId(eq.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverEqId === eq.id) setDragOverEqId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropEquipment(eq.id);
                    }}
                    onDragEnd={() => {
                      setDraggedEqId(null);
                      setDragOverEqId(null);
                    }}
                    className={`rounded-lg border p-3 shadow-2xs transition ${
                      dragOverEqId === eq.id && draggedEqId !== eq.id
                        ? "border-blue-500 ring-2 ring-blue-300"
                        : eq.changeStatus === "added"
                        ? "border-emerald-300 bg-emerald-50/90"
                        : "border-slate-200 bg-white/95"
                    } ${draggedEqId === eq.id ? "opacity-60" : ""}`}
                  >
                    <div className="mb-2.5 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing">
                      <div className="flex items-center gap-1.5">
                        <GripVertical className="h-3.5 w-3.5 text-slate-400" />
                        <Cpu className="h-4 w-4 text-blue-600" />
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {eq.name}
                        </span>
                      </div>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-700">
                        {formatEquipmentType(eq.type)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {eq.ports.map((port) => {
                        const strandId = port.connection?.strand?.id;
                        const cableId = port.connection?.cable?.id;
                        const portHighlighted =
                          (strandId !== undefined && hoveredStrandIds.has(strandId)) ||
                          (cableId !== undefined && hoveredCableId === cableId) ||
                          Boolean(hoveredPortIds?.has(port.id)) ||
                          hoveredPortId === port.id;
                        const dotColor =
                          port.connection?.strand?.splicedToColorHex ??
                          port.connection?.strand?.colorHex;
                        return (
                          <button
                            key={port.id}
                            ref={registerAnchor(`port-${port.id}`)}
                            type="button"
                            onMouseEnter={() => {
                              setHoveredPortId(port.id);
                              onHoverPort?.(port);
                              if (!onHoverPort && strandId !== undefined) {
                                onHoverStrand(strandId);
                              }
                            }}
                            onMouseLeave={() => {
                              setHoveredPortId(null);
                              onClearHover();
                            }}
                            onFocus={() => {
                              setHoveredPortId(port.id);
                              onHoverPort?.(port);
                              if (!onHoverPort && strandId !== undefined) {
                                onHoverStrand(strandId);
                              }
                            }}
                            onBlur={() => {
                              setHoveredPortId(null);
                              onClearHover();
                            }}
                            onClick={() =>
                              onTracePort(port.id, `${eq.name} : ${port.name}`)
                            }
                            className={`flex min-w-[84px] flex-col items-center gap-1 rounded-lg border px-2 py-1.5 text-center text-xs transition ${
                              portHighlighted
                                ? "border-blue-500 bg-blue-50 ring-2 ring-blue-400"
                                : "border-slate-200 bg-slate-50/80 hover:border-blue-400"
                            }`}
                          >
                            <PortIcon
                              portType={port.portType}
                              colorHex={port.colorHex}
                              connected={Boolean(port.connection)}
                              size="sm"
                            />
                            <span className="font-mono font-bold text-slate-800">
                              {port.name}
                            </span>
                            {port.connection ? (
                              <span className="inline-flex max-w-[110px] items-center gap-1 truncate text-[10px] font-medium text-emerald-700">
                                {dotColor ? (
                                  <span
                                    className="h-2 w-2 shrink-0 rounded-full border border-slate-400"
                                    style={{ backgroundColor: dotColor }}
                                  />
                                ) : (
                                  <Plug className="h-2.5 w-2.5 shrink-0" />
                                )}
                                <span className="truncate">
                                  {port.connection.summary}
                                </span>
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-400">Free</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
