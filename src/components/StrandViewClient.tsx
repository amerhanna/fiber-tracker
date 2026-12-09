"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Cpu,
  GitFork,
  MapPin,
  Route,
  Search,
} from "lucide-react";
import type { StrandPathChain } from "@/lib/topology-rules";
import { FiberBadge } from "./FiberBadge";
import { TraceModal } from "./TraceModal";

export function StrandViewClient({
  initialPaths,
  sites,
  cables,
}: {
  initialPaths: StrandPathChain[];
  sites: Array<{ id: number; name: string }>;
  cables: Array<{ id: number; name: string; category: string }>;
}) {
  const [siteFilter, setSiteFilter] = useState<string>("all");
  const [cableFilter, setCableFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "spliced" | "mismatch" | "terminated" | "spare"
  >("all");
  const [query, setQuery] = useState("");
  const [traceTarget, setTraceTarget] = useState<
    | { type: "port"; id: number; label: string }
    | { type: "strand"; id: number; label: string }
    | null
  >(null);

  const filtered = initialPaths.filter((chain) => {
    if (siteFilter !== "all" && !chain.siteIds.includes(Number(siteFilter))) {
      return false;
    }
    if (cableFilter !== "all" && !chain.cableIds.includes(Number(cableFilter))) {
      return false;
    }
    if (statusFilter === "spliced" && chain.spliceCount === 0) return false;
    if (statusFilter === "mismatch" && !chain.hasMismatch) return false;
    if (
      statusFilter === "terminated" &&
      !chain.startEndpoint.portLabel &&
      !chain.endEndpoint.portLabel
    ) {
      return false;
    }
    if (
      statusFilter === "spare" &&
      (chain.spliceCount > 0 ||
        chain.startEndpoint.portLabel !== null ||
        chain.endEndpoint.portLabel !== null)
    ) {
      return false;
    }

    const q = query.trim().toLowerCase();
    if (!q) return true;
    const textParts = [
      chain.startEndpoint.siteName,
      chain.startEndpoint.portLabel ?? "",
      chain.endEndpoint.siteName,
      chain.endEndpoint.portLabel ?? "",
      ...chain.nodes.flatMap((n) => [
        n.cableName ?? "",
        n.strandLabel ?? "",
        n.spliceBoxName ?? "",
        n.siteName ?? "",
        n.entrySiteName ?? "",
        n.exitSiteName ?? "",
      ]),
    ];
    return textParts.some((t) => t.toLowerCase().includes(q));
  });

  const splicedCount = initialPaths.filter((p) => p.spliceCount > 0).length;
  const mismatchCount = initialPaths.filter((p) => p.hasMismatch).length;
  const spareCount = initialPaths.filter(
    (p) =>
      p.spliceCount === 0 &&
      !p.startEndpoint.portLabel &&
      !p.endEndpoint.portLabel
  ).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Strand View
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Complete end-to-end fiber paths showing every cable, strand color, splice box, and equipment termination across sites.
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="text-xs text-slate-500">Total Optical Paths</div>
          <div className="mt-1 text-xl font-bold text-slate-900">
            {initialPaths.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="text-xs text-slate-500">Spliced Chains</div>
          <div className="mt-1 text-xl font-bold text-blue-700">
            {splicedCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="text-xs text-slate-500">Cross-Color Splices</div>
          <div className="mt-1 text-xl font-bold text-amber-700">
            {mismatchCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="text-xs text-slate-500">Spare / Unterminated</div>
          <div className="mt-1 text-xl font-bold text-slate-600">
            {spareCount}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="sv-site"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Site
            </label>
            <select
              id="sv-site"
              value={siteFilter}
              onChange={(e) => setSiteFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            >
              <option value="all">All sites</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="sv-cable"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Cable / Pigtail
            </label>
            <select
              id="sv-cable"
              value={cableFilter}
              onChange={(e) => setCableFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            >
              <option value="all">All cables</option>
              {cables.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.category})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="sv-status"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Path Type
            </label>
            <select
              id="sv-status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as typeof statusFilter)
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            >
              <option value="all">All paths</option>
              <option value="spliced">Spliced chains only</option>
              <option value="mismatch">Cross-color splices only</option>
              <option value="terminated">Equipment-terminated</option>
              <option value="spare">Spare / unterminated</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="sv-search"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Search
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2 h-4 w-4 text-slate-400" />
              <input
                id="sv-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cable, color, site, box..."
                className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-sm"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Strand Paths List */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          No fiber strand paths match the current filters.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((chain) => {
            const firstSeg = chain.nodes.find((n) => n.kind === "segment");
            return (
              <article
                key={chain.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Link
                      href={`/sites/${chain.startEndpoint.siteId}`}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-800 hover:bg-slate-200"
                    >
                      <MapPin className="h-3 w-3 text-blue-600" />
                      {chain.startEndpoint.siteName}
                    </Link>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                    <Link
                      href={`/sites/${chain.endEndpoint.siteId}`}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-800 hover:bg-slate-200"
                    >
                      <MapPin className="h-3 w-3 text-blue-600" />
                      {chain.endEndpoint.siteName}
                    </Link>

                    <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                      {chain.spliceCount === 0
                        ? "Unspliced"
                        : `${chain.spliceCount} splice${
                            chain.spliceCount === 1 ? "" : "s"
                          }`}
                    </span>

                    {chain.hasMismatch ? (
                      <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        <AlertTriangle className="h-3 w-3" />
                        Cross-color
                      </span>
                    ) : null}
                  </div>

                  {firstSeg?.strandId ? (
                    <button
                      type="button"
                      onClick={() =>
                        setTraceTarget(
                          chain.startEndpoint.portId
                            ? {
                                type: "port",
                                id: chain.startEndpoint.portId,
                                label: chain.startEndpoint.portLabel!,
                              }
                            : chain.endEndpoint.portId
                            ? {
                                type: "port",
                                id: chain.endEndpoint.portId,
                                label: chain.endEndpoint.portLabel!,
                              }
                            : {
                                type: "strand",
                                id: firstSeg.strandId!,
                                label: `${firstSeg.cableName}-${firstSeg.strandLabel}`,
                              }
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-300 hover:text-blue-700"
                    >
                      <Route className="h-3.5 w-3.5" />
                      Full Trace
                    </button>
                  ) : null}
                </div>

                {/* Horizontal Optical Pipeline */}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {/* Start Endpoint */}
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
                    {chain.startEndpoint.portLabel ? (
                      <div className="flex items-center gap-1.5 font-mono font-semibold text-emerald-700">
                        <Cpu className="h-3.5 w-3.5 shrink-0" />
                        <span>{chain.startEndpoint.portLabel}</span>
                      </div>
                    ) : (
                      <span className="text-slate-500">
                        {chain.startEndpoint.siteName} (open)
                      </span>
                    )}
                  </div>

                  {chain.nodes.map((node, idx) =>
                    node.kind === "segment" ? (
                      <div
                        key={`seg-${node.strandId}-${idx}`}
                        className="flex items-center gap-2"
                      >
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <div className="flex flex-col items-start rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                          <FiberBadge
                            cableName={node.cableName!}
                            strandLabel={node.strandLabel!}
                            colorHex={node.colorHex!}
                            splicedToLabel={node.splicedToLabel}
                            splicedToColorHex={node.splicedToColorHex}
                            compact
                          />
                          <span className="mt-1 text-[10px] text-slate-500">
                            {node.isIntraSite
                              ? `${node.cableCategory} @ ${node.entrySiteName}`
                              : `${node.entrySiteName} → ${node.exitSiteName}`}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div
                        key={`sp-${node.spliceId}-${idx}`}
                        className="flex items-center gap-2"
                      >
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <div
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                            node.colorMismatch
                              ? "border-amber-300 bg-amber-50 text-amber-900"
                              : "border-slate-200 bg-slate-100 text-slate-700"
                          }`}
                        >
                          <GitFork className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                          <span>
                            {node.spliceBoxName} @ {node.siteName}
                          </span>
                        </div>
                      </div>
                    )
                  )}

                  <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />

                  {/* End Endpoint */}
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
                    {chain.endEndpoint.portLabel ? (
                      <div className="flex items-center gap-1.5 font-mono font-semibold text-emerald-700">
                        <Cpu className="h-3.5 w-3.5 shrink-0" />
                        <span>{chain.endEndpoint.portLabel}</span>
                      </div>
                    ) : (
                      <span className="text-slate-500">
                        {chain.endEndpoint.siteName} (open)
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <TraceModal target={traceTarget} onClose={() => setTraceTarget(null)} />
    </div>
  );
}
