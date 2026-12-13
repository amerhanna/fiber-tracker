"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Cable,
  Cpu,
  GitMerge,
  MapPin,
  Plug,
  Radio,
} from "lucide-react";
import type { SplitterPortSummary, TraceHop } from "@/lib/topology-rules";
import { isLightHex } from "@/lib/colors";
import { ModalDialog } from "./ModalDialog";

interface TraceModalProps {
  target:
    | { type: "port"; id: number; label: string }
    | { type: "strand"; id: number; label: string }
    | { type: "cable"; id: number; label: string }
    | null;
  onClose: () => void;
}

function getKindMeta(kind: TraceHop["kind"], isInterSite?: boolean) {
  if (isInterSite) {
    return {
      label: "Link",
      badgeClass: "bg-sky-100 text-sky-800",
    };
  }
  switch (kind) {
    case "port":
      return { label: "Port", badgeClass: "bg-blue-100 text-blue-800" };
    case "device_bridge":
      return { label: "Bridge", badgeClass: "bg-indigo-100 text-indigo-800" };
    case "splitter":
      return { label: "Splitter", badgeClass: "bg-purple-100 text-purple-800" };
    case "wireless_link":
      return { label: "Wireless", badgeClass: "bg-violet-100 text-violet-800" };
    case "wireless_ap":
      return { label: "PtMP AP", badgeClass: "bg-violet-100 text-violet-800" };
    case "cable_strand":
      return { label: "Fiber", badgeClass: "bg-slate-200 text-slate-700" };
    case "cable":
      return { label: "Patch", badgeClass: "bg-cyan-100 text-cyan-800" };
    case "splice":
      return { label: "Splice", badgeClass: "bg-amber-100 text-amber-800" };
    case "external":
      return { label: "External", badgeClass: "bg-emerald-100 text-emerald-800" };
    case "site_destination":
      return { label: "End", badgeClass: "bg-slate-200 text-slate-700" };
  }
}

type RowGroup =
  | { type: "site"; siteId: number; siteName: string; hops: TraceHop[] }
  | { type: "bridge"; hop: TraceHop };

/**
 * Groups consecutive intra-site hops in visual row order into joined site boxes,
 * leaving inter-site cables/strands outside as bridge cards between sites.
 */
function groupRowItems(visualHops: TraceHop[]): RowGroup[] {
  const groups: RowGroup[] = [];
  for (const hop of visualHops) {
    if (hop.isInterSite) {
      groups.push({ type: "bridge", hop });
      continue;
    }
    const last = groups[groups.length - 1];
    if (last && last.type === "site" && last.siteId === hop.siteId) {
      last.hops.push(hop);
    } else {
      groups.push({
        type: "site",
        siteId: hop.siteId,
        siteName: hop.siteName,
        hops: [hop],
      });
    }
  }
  return groups;
}

function useContainerColumns(ref: React.RefObject<HTMLDivElement | null>): number {
  const [cols, setCols] = useState(4);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const compute = (width: number) => {
      if (width < 430) return 1;
      if (width < 660) return 2;
      if (width < 880) return 3;
      return 4;
    };
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setCols(compute(entry.contentRect.width));
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return cols;
}

function HopIcon({ hop }: { hop: TraceHop }) {
  if (hop.kind === "port") {
    return <Cpu className="h-3.5 w-3.5 text-blue-600" />;
  }
  if (hop.kind === "device_bridge" || hop.kind === "splitter") {
    return <GitMerge className="h-3.5 w-3.5 text-purple-600" />;
  }
  if (hop.kind === "wireless_link" || hop.kind === "wireless_ap") {
    return <Radio className="h-3.5 w-3.5 text-violet-600" />;
  }
  if (hop.kind === "cable_strand") {
    const hex = hop.colorHex || "#64748b";
    const light = isLightHex(hex);
    return (
      <span
        className={`h-3 w-3 rounded-full ${
          light ? "border border-slate-400" : "border border-black/20"
        }`}
        style={{ backgroundColor: hex }}
      />
    );
  }
  if (hop.kind === "splice" || hop.kind === "cable") {
    return <Cable className="h-3.5 w-3.5 text-amber-600" />;
  }
  if (hop.kind === "external") {
    return <Plug className="h-3.5 w-3.5 text-emerald-600" />;
  }
  return <MapPin className="h-3.5 w-3.5 text-slate-600" />;
}

function HopTitle({ hop, onClose }: { hop: TraceHop; onClose: () => void }) {
  if (hop.kind === "port" && hop.equipmentId && hop.equipmentName) {
    return (
      <span className="text-xs font-semibold leading-snug text-slate-900 break-words">
        <Link
          href={`/equipment?eq=${hop.equipmentId}`}
          onClick={onClose}
          className="text-blue-700 hover:underline"
        >
          {hop.equipmentName}
        </Link>
        {hop.portName ? ` : ${hop.portName}` : ""}
      </span>
    );
  }

  if (hop.kind === "splitter" && hop.equipmentId && hop.equipmentName) {
    return (
      <Link
        href={`/equipment?eq=${hop.equipmentId}`}
        onClick={onClose}
        className="text-xs font-semibold leading-snug text-blue-700 hover:underline break-words"
      >
        {hop.equipmentName}
      </Link>
    );
  }

  if (hop.kind === "device_bridge" && hop.equipmentId && hop.equipmentName) {
    const idx = hop.title.indexOf(hop.equipmentName);
    if (idx >= 0) {
      const before = hop.title.slice(0, idx);
      const after = hop.title.slice(idx + hop.equipmentName.length);
      return (
        <span className="text-xs font-semibold leading-snug text-slate-900 break-words">
          {before}
          <Link
            href={`/equipment?eq=${hop.equipmentId}`}
            onClick={onClose}
            className="text-blue-700 hover:underline"
          >
            {hop.equipmentName}
          </Link>
          {after}
        </span>
      );
    }
  }

  if (
    (hop.kind === "cable" || hop.kind === "cable_strand") &&
    hop.cableId &&
    hop.cableName
  ) {
    const idx = hop.title.indexOf(hop.cableName);
    if (idx >= 0) {
      const before = hop.title.slice(0, idx);
      const after = hop.title.slice(idx + hop.cableName.length);
      return (
        <span className="text-xs font-semibold leading-snug text-slate-900 break-words">
          {before}
          <Link
            href={`/cables?cable=${hop.cableId}`}
            onClick={onClose}
            className="text-blue-700 hover:underline"
          >
            {hop.cableName}
          </Link>
          {after}
        </span>
      );
    }
    return (
      <Link
        href={`/cables?cable=${hop.cableId}`}
        onClick={onClose}
        className="text-xs font-semibold leading-snug text-blue-700 hover:underline break-words"
      >
        {hop.title}
      </Link>
    );
  }

  if (hop.kind === "site_destination") {
    return (
      <Link
        href={`/sites/${hop.siteId}`}
        onClick={onClose}
        className="text-xs font-semibold leading-snug text-blue-700 hover:underline break-words"
      >
        {hop.title}
      </Link>
    );
  }

  return (
    <span className="text-xs font-semibold leading-snug text-slate-900 break-words">
      {hop.title}
    </span>
  );
}

function SplitterEndpointLabel({
  entry,
  localSiteId,
  onClose,
}: {
  entry: SplitterPortSummary;
  localSiteId: number;
  onClose: () => void;
}) {
  if (!entry.connected) {
    return <span className="italic text-slate-400">unconnected</span>;
  }

  const remoteTag =
    entry.endpointSiteId &&
    entry.endpointSiteId !== localSiteId &&
    entry.endpointSiteName ? (
      <Link
        href={`/sites/${entry.endpointSiteId}`}
        onClick={onClose}
        className="ml-1 rounded bg-slate-200/80 px-1 py-px font-mono text-[10px] text-slate-600 hover:bg-blue-100 hover:text-blue-800"
      >
        @{entry.endpointSiteName}
      </Link>
    ) : null;

  const colorDot = entry.colorHex ? (
    <span
      aria-hidden="true"
      className={`mr-1 inline-block h-2 w-2 shrink-0 rounded-full align-middle ${
        isLightHex(entry.colorHex)
          ? "border border-slate-400"
          : "border border-black/15"
      }`}
      style={{ backgroundColor: entry.colorHex }}
    />
  ) : null;

  if (entry.endpointEquipmentId && entry.endpointEquipmentName) {
    return (
      <span className="min-w-0 break-words text-slate-800">
        {colorDot}
        <Link
          href={`/equipment?eq=${entry.endpointEquipmentId}`}
          onClick={onClose}
          className="font-medium text-blue-700 hover:underline"
        >
          {entry.endpointEquipmentName}
        </Link>
        {entry.endpointPortName ? (
          <span className="text-slate-600"> : {entry.endpointPortName}</span>
        ) : null}
        {remoteTag}
      </span>
    );
  }

  if (entry.endpointCableId && entry.endpointCableName) {
    return (
      <span className="min-w-0 break-words text-slate-800">
        {colorDot}
        <Link
          href={`/cables?cable=${entry.endpointCableId}`}
          onClick={onClose}
          className="font-medium text-blue-700 hover:underline"
        >
          {entry.endpointTitle ?? entry.endpointCableName}
        </Link>
        {remoteTag}
      </span>
    );
  }

  if (entry.endpointKind === "site_destination" && entry.endpointSiteId) {
    return (
      <span className="min-w-0 break-words">
        {colorDot}
        <Link
          href={`/sites/${entry.endpointSiteId}`}
          onClick={onClose}
          className="font-medium text-blue-700 hover:underline"
        >
          {entry.endpointTitle}
        </Link>
      </span>
    );
  }

  return (
    <span className="min-w-0 break-words text-slate-800">
      {colorDot}
      <span className="font-medium">{entry.endpointTitle ?? "Connected"}</span>
      {remoteTag}
    </span>
  );
}

function SplitterCard({
  hop,
  onClose,
  compactWidth,
}: {
  hop: TraceHop;
  onClose: () => void;
  compactWidth: boolean;
}) {
  const ports = hop.splitterPorts ?? [];
  return (
    <div
      className={`flex flex-col gap-1.5 rounded-lg border border-purple-200 bg-white p-2.5 shadow-2xs ${
        compactWidth ? "w-[252px] shrink-0" : "w-full"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-purple-200 bg-purple-50">
            <HopIcon hop={hop} />
          </span>
          <HopTitle hop={hop} onClose={onClose} />
        </div>
        {hop.portName ? (
          <span className="shrink-0 rounded bg-purple-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-purple-800">
            {hop.portName}
          </span>
        ) : null}
      </div>

      {ports.length > 0 ? (
        <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-slate-50/70">
          {ports.map((entry) => (
            <li
              key={entry.portId}
              className="flex items-baseline gap-1.5 px-2 py-1 text-[11px] leading-tight"
            >
              <span
                className={`shrink-0 rounded px-1 py-px font-mono text-[10px] font-semibold ${
                  entry.role === "input"
                    ? "bg-blue-100 text-blue-800"
                    : entry.connected
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-200 text-slate-500"
                }`}
              >
                {entry.portName}
              </span>
              <span className="shrink-0 text-slate-400" aria-hidden="true">
                →
              </span>
              <SplitterEndpointLabel
                entry={entry}
                localSiteId={hop.siteId}
                onClose={onClose}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[11px] text-slate-400">No peer ports configured</p>
      )}
    </div>
  );
}

function WirelessApCard({
  hop,
  onClose,
  compactWidth,
}: {
  hop: TraceHop;
  onClose: () => void;
  compactWidth: boolean;
}) {
  const stations = hop.wirelessStations ?? [];
  return (
    <div
      className={`flex flex-col gap-1.5 rounded-lg border border-violet-200 bg-white p-2.5 shadow-2xs ${
        compactWidth ? "w-[260px] shrink-0" : "w-full"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-violet-200 bg-violet-50">
            <Radio className="h-3.5 w-3.5 text-violet-600" />
          </span>
          <Link
            href={hop.equipmentId ? `/equipment?eq=${hop.equipmentId}` : "#"}
            onClick={onClose}
            className="text-xs font-semibold text-blue-700 hover:underline truncate"
          >
            {hop.title}
          </Link>
        </div>
        <span className="shrink-0 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-800">
          PtMP AP
        </span>
      </div>
      {stations.length > 0 ? (
        <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-slate-50/70">
          {stations.map((st) => (
            <li
              key={st.linkId}
              className="flex flex-col gap-0.5 px-2 py-1 text-[11px] leading-tight"
            >
              <div className="flex items-center justify-between gap-1">
                <Link
                  href={`/equipment?eq=${st.stationEquipmentId}`}
                  onClick={onClose}
                  className="font-mono font-semibold text-violet-800 hover:underline truncate"
                >
                  {st.stationEquipmentName}
                </Link>
                <span className="text-[10px] text-slate-500 shrink-0">
                  @ {st.stationSiteName}
                </span>
              </div>
              <div className="text-slate-600">
                →{" "}
                {st.connected
                  ? st.endpointTitle ?? "Connected"
                  : "No wired endpoint"}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function HopCard({
  hop,
  onClose,
  compactWidth,
}: {
  hop: TraceHop;
  onClose: () => void;
  compactWidth: boolean;
}) {
  if (hop.kind === "splitter") {
    return (
      <SplitterCard
        hop={hop}
        onClose={onClose}
        compactWidth={compactWidth}
      />
    );
  }
  if (hop.kind === "wireless_ap") {
    return (
      <WirelessApCard
        hop={hop}
        onClose={onClose}
        compactWidth={compactWidth}
      />
    );
  }

  const meta = getKindMeta(hop.kind, hop.isInterSite);
  const displaySubtitle =
    hop.subtitle && !hop.isInterSite
      ? hop.subtitle.replace(` @ ${hop.siteName}`, "")
      : hop.subtitle;

  return (
    <div
      className={`flex flex-col justify-between gap-1 rounded-lg border p-2.5 shadow-2xs ${
        compactWidth ? "w-[172px] shrink-0" : "w-full"
      } ${
        hop.isInterSite
          ? "border-dashed border-sky-300 bg-sky-50/80"
          : "border-slate-200 bg-white"
      }`}
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-50">
          <HopIcon hop={hop} />
        </span>
        <span
          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${meta.badgeClass}`}
        >
          {meta.label}
        </span>
      </div>

      <div className="min-w-0">
        <HopTitle hop={hop} onClose={onClose} />
        {displaySubtitle ? (
          <p className="mt-0.5 text-[11px] leading-tight text-slate-500 break-words">
            {displaySubtitle}
          </p>
        ) : null}
      </div>

      {hop.mismatchWarning ? (
        <div className="mt-0.5 inline-flex w-fit items-center gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
          <AlertTriangle className="h-3 w-3 shrink-0" />
          Cross-color
        </div>
      ) : null}
    </div>
  );
}

interface ConnectorCoords {
  startX: number;
  endX: number;
  startGap: number;
  endGap: number;
}

function SnakeHopSequence({
  hops,
  onClose,
}: {
  hops: TraceHop[];
  onClose: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [connectors, setConnectors] = useState<ConnectorCoords[]>([]);
  const cols = useContainerColumns(containerRef);

  const rowCount = cols > 1 ? Math.ceil(hops.length / cols) : 0;

  useLayoutEffect(() => {
    if (cols <= 1 || rowCount <= 1) {
      return;
    }
    const container = containerRef.current;
    if (!container) return;

    const measure = () => {
      const cRect = container.getBoundingClientRect();
      const next: ConnectorCoords[] = [];
      for (let i = 0; i < rowCount - 1; i++) {
        const rowA = rowRefs.current[i];
        const rowB = rowRefs.current[i + 1];
        if (!rowA || !rowB) continue;

        const rowARect = rowA.getBoundingClientRect();
        const rowBRect = rowB.getBoundingClientRect();
        const lastHop = rowA.querySelector<HTMLElement>('[data-last-hop="true"]');
        const lastGroup = rowA.querySelector<HTMLElement>('[data-last-group="true"]');
        const firstHop = rowB.querySelector<HTMLElement>('[data-first-hop="true"]');
        const firstGroup = rowB.querySelector<HTMLElement>('[data-first-group="true"]');

        if (!lastHop || !firstHop) continue;

        const lastHopRect = lastHop.getBoundingClientRect();
        const firstHopRect = firstHop.getBoundingClientRect();
        const lastGroupRect = lastGroup?.getBoundingClientRect() ?? lastHopRect;
        const firstGroupRect = firstGroup?.getBoundingClientRect() ?? firstHopRect;

        next.push({
          startX: lastHopRect.left + lastHopRect.width / 2 - cRect.left,
          endX: firstHopRect.left + firstHopRect.width / 2 - cRect.left,
          startGap: Math.max(0, rowARect.bottom - lastGroupRect.bottom),
          endGap: Math.max(0, firstGroupRect.top - rowBRect.top),
        });
      }
      setConnectors(next);
    };

    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [cols, rowCount, hops]);

  if (hops.length === 0) return null;

  // Single-column fallback for narrow screens: vertical stack with joined site frames
  if (cols === 1) {
    const groups = groupRowItems(hops);
    return (
      <div ref={containerRef} className="flex flex-col gap-1.5">
        {groups.map((group, gIdx) => (
          <div key={gIdx} className="flex flex-col gap-1.5">
            {group.type === "bridge" ? (
              <HopCard hop={group.hop} onClose={onClose} compactWidth={false} />
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-2">
                <div className="mb-1.5 flex items-center gap-1.5">
                  <Link
                    href={`/sites/${group.siteId}`}
                    onClick={onClose}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700"
                  >
                    <MapPin className="h-3 w-3 text-slate-500" />
                    {group.siteName}
                  </Link>
                </div>
                <div className="flex flex-col gap-1">
                  {group.hops.map((hop, hIdx) => (
                    <div key={hIdx} className="flex flex-col items-stretch">
                      <HopCard hop={hop} onClose={onClose} compactWidth={false} />
                      {hIdx < group.hops.length - 1 ? (
                        <div className="flex justify-center py-0.5 text-slate-400">
                          <ArrowDown className="h-3.5 w-3.5" />
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {gIdx < groups.length - 1 ? (
              <div className="flex justify-center text-slate-400">
                <ArrowDown className="h-3.5 w-3.5" />
              </div>
            ) : null}
          </div>
        ))}
      </div>
    );
  }

  // Chunk hops into fixed-capacity rows, all flowing left-to-right with wrap-back connectors
  const rows: TraceHop[][] = [];
  for (let i = 0; i < hops.length; i += cols) {
    rows.push(hops.slice(i, i + cols));
  }

  return (
    <div ref={containerRef} className="space-y-1">
      {rows.map((rowHops, rowIdx) => {
        const groups = groupRowItems(rowHops);
        const firstHopInRow = rowHops[0];
        const lastHopInRow = rowHops[rowHops.length - 1];
        const prevRowLastHop =
          rowIdx > 0 ? rows[rowIdx - 1][rows[rowIdx - 1].length - 1] : null;
        const nextRowFirstHop =
          rowIdx < rows.length - 1 ? rows[rowIdx + 1][0] : null;

        const continuesFromPrev = Boolean(
          prevRowLastHop &&
            !prevRowLastHop.isInterSite &&
            !firstHopInRow.isInterSite &&
            prevRowLastHop.siteId === firstHopInRow.siteId
        );
        const continuesToNext = Boolean(
          nextRowFirstHop &&
            !lastHopInRow.isInterSite &&
            !nextRowFirstHop.isInterSite &&
            lastHopInRow.siteId === nextRowFirstHop.siteId
        );
        const conn = connectors[rowIdx];

        return (
          <div key={rowIdx} className="flex flex-col">
            <div
              ref={(el) => {
                rowRefs.current[rowIdx] = el;
              }}
              className="flex flex-nowrap items-stretch justify-start gap-1.5"
            >
              {groups.map((group, gIdx) => {
                const isFirstGroup = gIdx === 0;
                const isLastGroup = gIdx === groups.length - 1;
                const showContBadge =
                  group.type === "site" && isFirstGroup && continuesFromPrev;

                return (
                  <div key={gIdx} className="flex items-center gap-1.5">
                    {group.type === "bridge" ? (
                      <div
                        data-first-group={isFirstGroup ? "true" : undefined}
                        data-last-group={isLastGroup ? "true" : undefined}
                        data-first-hop={isFirstGroup ? "true" : undefined}
                        data-last-hop={isLastGroup ? "true" : undefined}
                        className="flex flex-col justify-center"
                      >
                        <HopCard hop={group.hop} onClose={onClose} compactWidth />
                      </div>
                    ) : (
                      <div
                        data-first-group={isFirstGroup ? "true" : undefined}
                        data-last-group={isLastGroup ? "true" : undefined}
                        className="flex flex-col rounded-xl border border-slate-200/90 bg-slate-100/75 px-2.5 pb-2.5 pt-2"
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <Link
                            href={`/sites/${group.siteId}`}
                            onClick={onClose}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700 transition-colors"
                          >
                            <MapPin className="h-3 w-3 text-blue-600" />
                            <span>{group.siteName}</span>
                          </Link>
                          {showContBadge ? (
                            <span className="text-[10px] font-medium text-slate-400">
                              cont.
                            </span>
                          ) : null}
                          {isLastGroup && continuesToNext && !showContBadge ? (
                            <span className="text-[10px] font-medium text-slate-400">
                              cont. ↴
                            </span>
                          ) : null}
                        </div>
                        <div className="flex flex-nowrap items-center gap-1.5">
                          {group.hops.map((hop, hIdx) => {
                            const isFirstHop = isFirstGroup && hIdx === 0;
                            const isLastHop =
                              isLastGroup && hIdx === group.hops.length - 1;
                            return (
                              <div key={hIdx} className="flex items-center gap-1.5">
                                <div
                                  data-first-hop={isFirstHop ? "true" : undefined}
                                  data-last-hop={isLastHop ? "true" : undefined}
                                >
                                  <HopCard
                                    hop={hop}
                                    onClose={onClose}
                                    compactWidth
                                  />
                                </div>
                                {hIdx < group.hops.length - 1 ? (
                                  <ArrowRight
                                    className="h-4 w-4 shrink-0 text-slate-400"
                                    aria-hidden="true"
                                  />
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {gIdx < groups.length - 1 ? (
                      <ArrowRight
                        className="h-4 w-4 shrink-0 text-slate-400"
                        aria-hidden="true"
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>

            {rowIdx < rows.length - 1 ? (
              <div className="relative h-8 w-full" aria-hidden="true">
                {conn && conn.startX > conn.endX + 24 ? (
                  <>
                    <svg className="block h-8 w-full overflow-visible">
                      <path
                        d={`M ${conn.startX} ${-conn.startGap} L ${conn.startX} 6 Q ${conn.startX} 15 ${
                          conn.startX - 9
                        } 15 L ${conn.endX + 9} 15 Q ${conn.endX} 15 ${
                          conn.endX
                        } 24 L ${conn.endX} ${29 + conn.endGap}`}
                        fill="none"
                        stroke="#93c5fd"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                      <path
                        d={`M ${conn.endX - 4.5} ${24.5 + conn.endGap} L ${
                          conn.endX
                        } ${30 + conn.endGap} L ${conn.endX + 4.5} ${
                          24.5 + conn.endGap
                        }`}
                        fill="none"
                        stroke="#3b82f6"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span
                      style={{ left: `${(conn.startX + conn.endX) / 2}px` }}
                      className="absolute top-[15px] inline-flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-blue-200 bg-white px-1.5 py-0.5 text-blue-500 shadow-2xs"
                    >
                      <ArrowLeft className="h-3 w-3" />
                    </span>
                  </>
                ) : (
                  <div className="flex h-full items-center justify-center text-blue-500">
                    <ArrowDown className="h-4 w-4" />
                  </div>
                )}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function TraceModal({ target, onClose }: TraceModalProps) {
  const targetKey = target ? `${target.type}:${target.id}` : null;
  const [result, setResult] = useState<{
    key: string;
    hops: TraceHop[];
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (!target || !targetKey) return;
    let active = true;
    const param =
      target.type === "port"
        ? `portId=${target.id}`
        : target.type === "strand"
        ? `strandId=${target.id}`
        : `cableId=${target.id}`;
    const scenarioParam =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("scenario")
        : null;
    const scenarioSuffix = scenarioParam
      ? `&scenario=${encodeURIComponent(scenarioParam)}`
      : "";
    fetch(`/api/trace?${param}${scenarioSuffix}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to trace path");
        if (active) {
          setResult({ key: targetKey, hops: data.hops ?? [], error: null });
        }
      })
      .catch((err) => {
        if (active) {
          setResult({
            key: targetKey,
            hops: [],
            error: err instanceof Error ? err.message : "Trace error",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [target, targetKey]);

  const loading = Boolean(targetKey) && result?.key !== targetKey;
  const error = result?.key === targetKey ? result.error : null;
  const hops = result?.key === targetKey ? result.hops : [];

  return (
    <ModalDialog
      open={Boolean(target)}
      onClose={onClose}
      title={target ? `Signal Path Trace: ${target.label}` : "Signal Path Trace"}
      subtitle="Flows left-to-right across rows with same-site hops grouped. Splitters stop the trace and summarize each port's furthest endpoint."
      maxWidthClass="max-w-5xl"
    >
      {loading ? (
        <p className="py-8 text-center text-sm text-slate-500">Tracing path...</p>
      ) : error ? (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>
      ) : hops.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">
          No active connections found from this endpoint.
        </p>
      ) : (
        <SnakeHopSequence hops={hops} onClose={onClose} />
      )}
    </ModalDialog>
  );
}
