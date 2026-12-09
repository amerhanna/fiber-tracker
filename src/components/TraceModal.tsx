"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDown,
  Cable,
  Cpu,
  GitMerge,
  MapPin,
  Plug,
} from "lucide-react";
import type { TraceHop } from "@/lib/topology-rules";
import { ModalDialog } from "./ModalDialog";

interface TraceModalProps {
  target:
    | { type: "port"; id: number; label: string }
    | { type: "strand"; id: number; label: string }
    | { type: "cable"; id: number; label: string }
    | null;
  onClose: () => void;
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
    fetch(`/api/trace?${param}`)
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

  function renderHopTitle(hop: TraceHop) {
    if (hop.kind === "port" && hop.equipmentId && hop.equipmentName) {
      return (
        <span className="text-sm font-semibold text-slate-900">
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

    if (hop.kind === "device_bridge" && hop.equipmentId && hop.equipmentName) {
      const idx = hop.title.indexOf(hop.equipmentName);
      if (idx >= 0) {
        const before = hop.title.slice(0, idx);
        const after = hop.title.slice(idx + hop.equipmentName.length);
        return (
          <span className="text-sm font-semibold text-slate-900">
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
          <span className="text-sm font-semibold text-slate-900">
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
          className="text-sm font-semibold text-blue-700 hover:underline"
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
          className="text-sm font-semibold text-blue-700 hover:underline"
        >
          {hop.title}
        </Link>
      );
    }

    return <span className="text-sm font-semibold text-slate-900">{hop.title}</span>;
  }

  return (
    <ModalDialog
      open={Boolean(target)}
      onClose={onClose}
      title={target ? `Signal Path Trace: ${target.label}` : "Signal Path Trace"}
      subtitle="Click any site, equipment, or cable name in the trace to open its view."
      maxWidthClass="max-w-xl"
    >
      {loading ? (
        <p className="py-6 text-center text-sm text-slate-500">Tracing path...</p>
      ) : error ? (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>
      ) : hops.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">
          No active connections found from this endpoint.
        </p>
      ) : (
        <ol className="space-y-2">
          {hops.map((hop, idx) => (
            <li key={`${hop.kind}-${idx}`} className="flex flex-col items-stretch">
              <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white border border-slate-200 text-slate-700">
                  {hop.kind === "port" && <Cpu className="h-4 w-4 text-blue-600" />}
                  {hop.kind === "device_bridge" && (
                    <GitMerge className="h-4 w-4 text-indigo-600" />
                  )}
                  {hop.kind === "cable_strand" && (
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-slate-400"
                      style={{ backgroundColor: hop.colorHex || "#64748b" }}
                    />
                  )}
                  {(hop.kind === "splice" || hop.kind === "cable") && (
                    <Cable className="h-4 w-4 text-amber-600" />
                  )}
                  {hop.kind === "external" && (
                    <Plug className="h-4 w-4 text-emerald-600" />
                  )}
                  {hop.kind === "site_destination" && (
                    <MapPin className="h-4 w-4 text-slate-600" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {renderHopTitle(hop)}
                    <Link
                      href={`/sites/${hop.siteId}`}
                      onClick={onClose}
                      className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[11px] text-slate-700 hover:bg-blue-100 hover:text-blue-800 transition-colors"
                    >
                      {hop.siteName}
                    </Link>
                  </div>
                  {hop.subtitle ? (
                    <p className="mt-0.5 text-xs text-slate-600">{hop.subtitle}</p>
                  ) : null}
                  {hop.mismatchWarning ? (
                    <p className="mt-1 inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 border border-amber-200">
                      <AlertTriangle className="h-3 w-3" />
                      Cross-color splice
                    </p>
                  ) : null}
                </div>
              </div>
              {idx < hops.length - 1 ? (
                <div className="flex justify-center py-0.5 text-slate-400">
                  <ArrowDown className="h-3.5 w-3.5" />
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </ModalDialog>
  );
}
