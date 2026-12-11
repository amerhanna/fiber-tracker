"use client";

import Link from "next/link";
import { AlertTriangle, ArrowRight, Cable, Cpu, GitFork, Plug } from "lucide-react";
import { formatCableCategory, formatEquipmentType } from "@/lib/colors";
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
    macAddress: string | null;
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
}

export function SiteDiagram({
  detail,
  hoveredStrandIds,
  onHoverStrand,
  onClearHover,
  onTracePort,
  onTraceStrand,
  onTraceCable,
}: {
  detail: SiteDetailData;
  hoveredStrandIds: Set<number>;
  onHoverStrand: (strandId: number) => void;
  onClearHover: () => void;
  onTracePort: (id: number, label: string) => void;
  onTraceStrand: (id: number, label: string) => void;
  onTraceCable: (id: number, label: string) => void;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Site Wiring Diagram — {detail.site.name}
          </h2>
          <p className="text-xs text-slate-500">
            Hover a spliced fiber to highlight its matching fiber or pigtail; click any node to trace end-to-end.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Column 1: Cables & Strands */}
        <div className="space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            1. Cables &amp; Pigtails
          </div>
          {detail.cables.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 p-4 text-xs text-slate-500">
              No cables attached to this site.
            </p>
          ) : (
            (() => {
              const regularCables = detail.cables.filter(
                (c) => c.category !== "pigtail"
              );
              const pigtailCables = detail.cables.filter(
                (c) => c.category === "pigtail"
              );
              return (
                <>
                  {regularCables.map((cable) => (
                    <div
                      key={cable.id}
                      className={`rounded-lg border p-3 ${
                        cable.changeStatus === "added"
                          ? "border-emerald-300 bg-emerald-50/50"
                          : "border-slate-200 bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {cable.changeStatus === "added" ? "+ " : ""}
                          {cable.name}
                        </span>
                        {cable.remoteSite ? (
                          <Link
                            href={`/sites/${cable.remoteSite.id}`}
                            className="inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                          >
                            <ArrowRight className="h-3 w-3" />
                            {cable.remoteSite.name}
                          </Link>
                        ) : (
                          <span className="rounded bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700">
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
                            );
                          })}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onTraceCable(cable.id, `Cable ${cable.name}`)
                          }
                          className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-400"
                        >
                          <Cable className="h-3.5 w-3.5 text-blue-600" />
                          <span>{formatCableCategory(cable.category)}</span>
                        </button>
                      )}
                    </div>
                  ))}

                  {pigtailCables.length > 0 ? (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="font-mono text-xs font-bold text-slate-900">
                          Pigtails ({pigtailCables.length})
                        </span>
                        <span className="rounded bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          Pigtails
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {pigtailCables.map((cable) => {
                          const st = cable.strands[0];
                          if (!st) return null;
                          const highlighted = hoveredStrandIds.has(st.id);
                          return (
                            <div key={cable.id} className="space-y-0.5">
                              <button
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
                                <div className="pl-1 text-[11px] text-slate-600">
                                  {cable.notes}
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </>
              );
            })()
          )}
        </div>

        {/* Column 2: Splice Boxes */}
        <div className="space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            2. Splice Boxes
          </div>
          {detail.spliceBoxes.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 p-4 text-xs text-slate-500">
              No splice boxes in this site.
            </p>
          ) : (
            detail.spliceBoxes.map((box) => (
              <div
                key={box.id}
                className="rounded-lg border border-amber-200 bg-amber-50/40 p-3"
              >
                <div className="flex items-center gap-2 mb-2.5">
                  <GitFork className="h-4 w-4 text-amber-600" />
                  <span className="font-mono text-xs font-bold text-slate-900">
                    {box.name}
                  </span>
                </div>
                <div className="space-y-2">
                  {box.splices.map((sp) => {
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
                        className={`flex items-center justify-between gap-1.5 rounded-md border px-2.5 py-1.5 transition ${
                          rowHighlighted
                            ? "border-blue-500 bg-blue-50 ring-2 ring-blue-400"
                            : "border-slate-200 bg-white"
                        }`}
                      >
                        {sp.strandA ? (
                          <button
                            type="button"
                            onFocus={() => onHoverStrand(sp.strandA!.id)}
                            onBlur={onClearHover}
                            onClick={() =>
                              onTraceStrand(
                                sp.strandA!.id,
                                `${sp.strandA!.cableName}-${sp.strandA!.label}`
                              )
                            }
                          >
                            <FiberBadge
                              cableName={sp.strandA.cableName}
                              strandLabel={sp.strandA.label}
                              colorHex={sp.strandA.colorHex}
                              splicedToLabel={sp.strandA.splicedToLabel}
                              splicedToColorHex={sp.strandA.splicedToColorHex}
                              compact
                            />
                          </button>
                        ) : null}
                        <div className="flex items-center gap-1 text-slate-400">
                          <span className="h-px w-3 bg-slate-300" />
                          {sp.colorMismatch ? (
                            <AlertTriangle
                              className="h-3.5 w-3.5 text-amber-600"
                              aria-label="Cross-color splice"
                            />
                          ) : (
                            <span className="text-[10px] font-bold">●</span>
                          )}
                          <span className="h-px w-3 bg-slate-300" />
                        </div>
                        {sp.strandB ? (
                          <button
                            type="button"
                            onFocus={() => onHoverStrand(sp.strandB!.id)}
                            onBlur={onClearHover}
                            onClick={() =>
                              onTraceStrand(
                                sp.strandB!.id,
                                `${sp.strandB!.cableName}-${sp.strandB!.label}`
                              )
                            }
                          >
                            <FiberBadge
                              cableName={sp.strandB.cableName}
                              strandLabel={sp.strandB.label}
                              colorHex={sp.strandB.colorHex}
                              splicedToLabel={sp.strandB.splicedToLabel}
                              splicedToColorHex={sp.strandB.splicedToColorHex}
                              compact
                            />
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Column 3: Equipment & Ports */}
        <div className="space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            3. Equipment &amp; Consumer Drops
          </div>
          {detail.equipment.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 p-4 text-xs text-slate-500">
              No equipment in this site.
            </p>
          ) : (
            detail.equipment.map((eq) => (
              <div
                key={eq.id}
                className="rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5">
                    <Cpu className="h-4 w-4 text-blue-600" />
                    <span className="font-mono text-xs font-bold text-slate-900">
                      {eq.name}
                    </span>
                  </div>
                  <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-700">
                    {formatEquipmentType(eq.type)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {eq.ports.map((port) => {
                    const strandId = port.connection?.strand?.id;
                    const portHighlighted =
                      strandId !== undefined && hoveredStrandIds.has(strandId);
                    const dotColor =
                      port.connection?.strand?.splicedToColorHex ??
                      port.connection?.strand?.colorHex;
                    return (
                      <button
                        key={port.id}
                        type="button"
                        onMouseEnter={() => {
                          if (strandId !== undefined) onHoverStrand(strandId);
                        }}
                        onMouseLeave={onClearHover}
                        onFocus={() => {
                          if (strandId !== undefined) onHoverStrand(strandId);
                        }}
                        onBlur={onClearHover}
                        onClick={() =>
                          onTracePort(port.id, `${eq.name} : ${port.name}`)
                        }
                        className={`flex min-w-[96px] flex-col items-center gap-1 rounded-lg border px-2.5 py-2 text-center text-xs transition ${
                          portHighlighted
                            ? "border-blue-500 bg-blue-50 ring-2 ring-blue-400"
                            : "border-slate-200 bg-white hover:border-blue-400"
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
                          <span className="inline-flex max-w-[130px] items-center gap-1 truncate text-[10px] font-medium text-emerald-700">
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
            ))
          )}
        </div>
      </div>
    </div>
  );
}
