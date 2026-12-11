"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  GitBranch,
  GitCompare,
  Layers,
  MapPin,
  Pencil,
  Play,
  Plus,
  Route,
  Trash2,
  Undo2,
  User,
} from "lucide-react";
import { formatCableCategory, formatEquipmentType } from "@/lib/colors";
import type {
  ScenarioBomSummary,
  ScenarioConflict,
  ScenarioDiffSummary,
} from "@/lib/scenario-rules";
import { ModalDialog } from "./ModalDialog";

export interface ScenarioListItem {
  id: number;
  name: string;
  description: string | null;
  createdByUserId: number | null;
  createdByName: string | null;
  createdByUsername: string | null;
  createdAt: string;
  updatedAt: string;
  additionCount: number;
  removalCount: number;
  changeCount: number;
  conflictCount: number;
  conflicts: ScenarioConflict[];
  bom: ScenarioBomSummary;
}

export interface ScenarioDetailPayload {
  scenario: {
    id: number;
    name: string;
    description: string | null;
    createdByUserId: number | null;
    createdByName: string | null;
    createdByUsername: string | null;
    createdAt: string;
    updatedAt: string;
  };
  diff: ScenarioDiffSummary;
  conflicts: ScenarioConflict[];
}

function formatDateTime(iso: string) {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function formatCountMap(
  record: Record<string, number>,
  formatter: (k: string) => string,
  prefix: "+" | "-"
): string[] {
  return Object.entries(record)
    .filter(([, count]) => count > 0)
    .map(([key, count]) => `${prefix}${count} ${formatter(key)}`);
}

export function ScenariosClient({
  initialScenarios,
  initialActiveScenarioId,
  initialSelectedDetail,
}: {
  initialScenarios: ScenarioListItem[];
  initialActiveScenarioId: number | null;
  initialSelectedDetail: ScenarioDetailPayload | null;
}) {
  const router = useRouter();
  const [scenarios, setScenarios] = useState(initialScenarios);
  const [activeId, setActiveId] = useState<number | null>(
    initialActiveScenarioId
  );
  const [selectedId, setSelectedId] = useState<number | null>(
    initialSelectedDetail?.scenario.id ?? initialScenarios[0]?.id ?? null
  );
  const [detail, setDetail] = useState<ScenarioDetailPayload | null>(
    initialSelectedDetail
  );
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Compare selection
  const [compareIds, setCompareIds] = useState<number[]>(() =>
    initialScenarios.slice(0, 2).map((s) => s.id)
  );

  // Create / Clone / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ScenarioListItem | null>(null);
  const [cloneFromId, setCloneFromId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Effectuate modal
  const [applyTarget, setApplyTarget] = useState<ScenarioListItem | null>(null);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  async function selectScenario(id: number) {
    setSelectedId(id);
    if (detail?.scenario.id === id) return;
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/scenarios/${id}`);
      if (res.ok) {
        const json = await res.json();
        if (json?.scenario) setDetail(json);
      }
    } finally {
      setLoadingDetail(false);
    }
  }

  async function refreshAll(preferSelectedId?: number | null) {
    const res = await fetch("/api/scenarios");
    if (!res.ok) return;
    const json = await res.json();
    const list: ScenarioListItem[] = json.scenarios ?? [];
    setScenarios(list);
    setActiveId(json.activeScenarioId ?? null);

    const nextSelected =
      preferSelectedId && list.some((s) => s.id === preferSelectedId)
        ? preferSelectedId
        : selectedId && list.some((s) => s.id === selectedId)
        ? selectedId
        : list[0]?.id ?? null;

    setSelectedId(nextSelected);
    setCompareIds((prev) =>
      prev.filter((id) => list.some((s) => s.id === id))
    );

    if (nextSelected) {
      const detRes = await fetch(`/api/scenarios/${nextSelected}`);
      if (detRes.ok) {
        setDetail(await detRes.json());
      } else {
        setDetail(null);
      }
    } else {
      setDetail(null);
    }
    router.refresh();
  }

  async function activateScenario(scenarioId: number | null, goToMap = false) {
    const res = await fetch("/api/scenarios/active", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenarioId }),
    });
    if (res.ok) {
      setActiveId(scenarioId);
      router.refresh();
      if (goToMap) {
        router.push("/");
      }
    }
  }

  function openCreate(cloneSource?: ScenarioListItem) {
    setEditing(null);
    setCloneFromId(cloneSource ? cloneSource.id : null);
    setName(cloneSource ? `${cloneSource.name} (Copy)` : "");
    setDescription(cloneSource?.description ?? "");
    setError(null);
    setModalOpen(true);
  }

  function openEdit(sc: ScenarioListItem) {
    setEditing(sc);
    setCloneFromId(null);
    setName(sc.name);
    setDescription(sc.description ?? "");
    setError(null);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const url = editing ? `/api/scenarios/${editing.id}` : "/api/scenarios";
      const method = editing ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description: description || null,
          ...(editing ? {} : { cloneFromScenarioId: cloneFromId }),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to save scenario");
        return;
      }
      setModalOpen(false);
      const nextId = json.scenario?.id ?? selectedId;
      await refreshAll(nextId);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(sc: ScenarioListItem) {
    if (
      !confirm(
        `Delete expansion scenario "${sc.name}"? All planned changes inside it will be discarded. Current (Live) is unaffected.`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/scenarios/${sc.id}`, { method: "DELETE" });
    if (res.ok) {
      await refreshAll(null);
    }
  }

  async function handleUndoChange(scenarioId: number, changeId: number) {
    const res = await fetch(
      `/api/scenarios/${scenarioId}/changes/${changeId}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      await refreshAll(scenarioId);
    } else {
      const json = await res.json().catch(() => ({}));
      alert(json.error || "Failed to undo change");
    }
  }

  async function handleEffectuate() {
    if (!applyTarget) return;
    setApplying(true);
    setApplyError(null);
    try {
      const res = await fetch(`/api/scenarios/${applyTarget.id}/apply`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        const conflictMsgs = Array.isArray(json.conflicts)
          ? json.conflicts.map((c: { message: string }) => c.message).join(" ")
          : "";
        setApplyError(
          conflictMsgs
            ? `${json.error}: ${conflictMsgs}`
            : json.error || "Failed to effectuate scenario"
        );
        return;
      }
      setApplyTarget(null);
      await refreshAll(null);
    } finally {
      setApplying(false);
    }
  }

  function toggleCompare(id: number) {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  const comparedScenarios = scenarios.filter((s) => compareIds.includes(s.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Expansion Plans &amp; Scenarios
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Design multiple network modification scenarios safely, compare their Bills of Materials and topologies, and effectuate your chosen plan into Current (Live).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {activeId !== null ? (
            <button
              type="button"
              onClick={() => void activateScenario(null)}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Switch to Current (Live)
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => openCreate()}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            <span>New Scenario</span>
          </button>
        </div>
      </div>

      {scenarios.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-3">
          <GitBranch className="mx-auto h-8 w-8 text-indigo-500" />
          <div className="text-sm font-semibold text-slate-900">
            No expansion scenarios yet
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Create a scenario to plan cable swaps, new media converters, splice boxes, or new sites without changing the live network until you are ready to apply.
          </p>
          <button
            type="button"
            onClick={() => openCreate()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Create First Scenario
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Scenario Cards */}
          <div className="lg:col-span-5 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Scenarios ({scenarios.length})
            </h2>
            {scenarios.map((sc) => {
              const isSelected = selectedId === sc.id;
              const isActive = activeId === sc.id;
              const isCompared = compareIds.includes(sc.id);
              return (
                <div
                  key={sc.id}
                  className={`rounded-xl border bg-white p-4 shadow-xs transition ${
                    isSelected
                      ? "border-indigo-500 ring-1 ring-indigo-500"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void selectScenario(sc.id)}
                      className="text-left flex-1 min-w-0"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900 truncate">
                          {sc.name}
                        </span>
                        {isActive ? (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                            Active in Planner
                          </span>
                        ) : null}
                      </div>
                      {sc.description ? (
                        <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                          {sc.description}
                        </p>
                      ) : null}
                    </button>

                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 shrink-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isCompared}
                        onChange={() => toggleCompare(sc.id)}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      Compare
                    </label>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <User className="h-3 w-3" />
                      {sc.createdByName ||
                        (sc.createdByUsername
                          ? `@${sc.createdByUsername}`
                          : "Unknown")}
                    </span>
                    <span>·</span>
                    <span>{formatDateTime(sc.createdAt)}</span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="rounded bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                      +{sc.additionCount} added
                    </span>
                    <span className="rounded bg-red-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-red-700 border border-red-200">
                      -{sc.removalCount} removed
                    </span>
                    {sc.conflictCount > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                        <AlertTriangle className="h-3 w-3" />
                        {sc.conflictCount} conflict(s)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                        Ready
                      </span>
                    )}
                  </div>

                  <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void activateScenario(sc.id, true)}
                      className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      <Play className="h-3 w-3" />
                      {isActive ? "Open Map" : "Activate & Edit"}
                    </button>
                    <button
                      type="button"
                      disabled={sc.conflictCount > 0}
                      onClick={() => {
                        setApplyError(null);
                        setApplyTarget(sc);
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Effectuate
                    </button>
                    <button
                      type="button"
                      onClick={() => openCreate(sc)}
                      title="Clone scenario"
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                    >
                      <Copy className="h-3 w-3" />
                      Clone
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(sc)}
                      aria-label={`Edit scenario ${sc.name}`}
                      className="rounded-md border border-slate-200 p-1 text-slate-500 hover:bg-slate-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(sc)}
                      aria-label={`Delete scenario ${sc.name}`}
                      className="rounded-md border border-slate-200 p-1 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Scenario Inspector */}
          <div className="lg:col-span-7 space-y-4">
            {loadingDetail ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                Loading scenario details...
              </div>
            ) : detail ? (
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Layers className="h-4 w-4 text-indigo-600" />
                      <h2 className="text-lg font-bold text-slate-900">
                        {detail.scenario.name}
                      </h2>
                    </div>
                    {detail.scenario.description ? (
                      <p className="mt-1 text-xs text-slate-600">
                        {detail.scenario.description}
                      </p>
                    ) : null}
                    <p className="mt-1 text-[11px] text-slate-500">
                      Created by{" "}
                      <strong>
                        {detail.scenario.createdByName ||
                          detail.scenario.createdByUsername ||
                          "Unknown"}
                      </strong>{" "}
                      on {formatDateTime(detail.scenario.createdAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/?scenario=${detail.scenario.id}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <MapPin className="h-3.5 w-3.5 text-blue-600" />
                      Preview Map
                    </Link>
                    <Link
                      href={`/strands?scenario=${detail.scenario.id}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Route className="h-3.5 w-3.5 text-indigo-600" />
                      Preview Strands
                    </Link>
                  </div>
                </div>

                {/* Conflicts */}
                {detail.conflicts.length > 0 ? (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-red-900">
                      <AlertTriangle className="h-4 w-4 text-red-600" />
                      Conflicts with Current (Live) Network
                    </div>
                    <ul className="list-disc pl-5 text-xs text-red-800 space-y-1">
                      {detail.conflicts.map((c, idx) => (
                        <li key={idx}>{c.message}</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 flex items-center gap-2 text-xs font-medium text-emerald-900">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    No conflicts detected — ready to effectuate against Current (Live).
                  </div>
                )}

                {/* Bill of Materials Summary */}
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                    Bill of Materials &amp; Net Delta
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                      <div className="text-slate-500">Equipment</div>
                      <div className="mt-1 font-semibold text-slate-900">
                        {[
                          ...formatCountMap(
                            detail.diff.bom.equipmentAddedByType,
                            formatEquipmentType,
                            "+"
                          ),
                          ...formatCountMap(
                            detail.diff.bom.equipmentRemovedByType,
                            formatEquipmentType,
                            "-"
                          ),
                        ].join(", ") || "No change"}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                      <div className="text-slate-500">Cables</div>
                      <div className="mt-1 font-semibold text-slate-900">
                        {[
                          ...formatCountMap(
                            detail.diff.bom.cablesAddedByCategory,
                            formatCableCategory,
                            "+"
                          ),
                          ...formatCountMap(
                            detail.diff.bom.cablesRemovedByCategory,
                            formatCableCategory,
                            "-"
                          ),
                        ].join(", ") || "No change"}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                      <div className="text-slate-500">Splice Boxes / Splices</div>
                      <div className="mt-1 font-semibold text-slate-900">
                        +{detail.diff.bom.spliceBoxesAdded} / -
                        {detail.diff.bom.spliceBoxesRemoved} boxes · +
                        {detail.diff.bom.splicesAdded} / -
                        {detail.diff.bom.splicesRemoved} splices
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                      <div className="text-slate-500">Sites / Connections</div>
                      <div className="mt-1 font-semibold text-slate-900">
                        +{detail.diff.bom.sitesAdded} / -
                        {detail.diff.bom.sitesRemoved} sites · +
                        {detail.diff.bom.connectionsAdded} / -
                        {detail.diff.bom.connectionsRemoved} links
                      </div>
                    </div>
                  </div>
                </div>

                {/* Change List with Author + Undo */}
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                    Planned Changes ({detail.diff.items.length})
                  </h3>
                  {detail.diff.items.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                      No changes recorded in this scenario yet. Click &quot;Activate &amp; Edit&quot; and modify sites, cables, equipment, or splices to build your plan.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 max-h-96 overflow-y-auto">
                      {detail.diff.items.map((item) => (
                        <div
                          key={item.changeId}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                                  item.kind === "add"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-red-100 text-red-800"
                                }`}
                              >
                                {item.kind === "add" ? "+ Add" : "- Remove"}
                              </span>
                              <span className="font-semibold text-slate-900">
                                {item.title}
                              </span>
                              {item.siteName ? (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                                  {item.siteName}
                                </span>
                              ) : null}
                            </div>
                            <div className="mt-0.5 text-slate-600">
                              {item.subtitle}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-400">
                              By{" "}
                              {item.createdByName ||
                                (item.createdByUsername
                                  ? `@${item.createdByUsername}`
                                  : "Unknown")}{" "}
                              · {formatDateTime(item.createdAt)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void handleUndoChange(
                                detail.scenario.id,
                                item.changeId
                              )
                            }
                            title="Undo this planned change"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700 shrink-0"
                          >
                            <Undo2 className="h-3 w-3" />
                            Undo
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Multi-Scenario Side-by-Side Comparison */}
      {comparedScenarios.length >= 2 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <GitCompare className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">
                Side-by-Side Scenario Comparison ({comparedScenarios.length})
              </h2>
            </div>
            <span className="text-xs text-slate-500">
              Toggle the &quot;Compare&quot; checkboxes above to compare scenarios.
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="py-2.5 px-3 font-semibold text-slate-600">
                    Metric
                  </th>
                  {comparedScenarios.map((sc) => (
                    <th
                      key={sc.id}
                      className="py-2.5 px-3 font-bold text-slate-900 min-w-44"
                    >
                      {sc.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-2 px-3 font-medium text-slate-600">
                    Created By
                  </td>
                  {comparedScenarios.map((sc) => (
                    <td key={sc.id} className="py-2 px-3 text-slate-700">
                      {sc.createdByName ||
                        (sc.createdByUsername
                          ? `@${sc.createdByUsername}`
                          : "Unknown")}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium text-slate-600">
                    Readiness
                  </td>
                  {comparedScenarios.map((sc) => (
                    <td key={sc.id} className="py-2 px-3">
                      {sc.conflictCount > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded bg-red-100 px-2 py-0.5 font-semibold text-red-800">
                          <AlertTriangle className="h-3 w-3" />
                          {sc.conflictCount} conflict(s)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          Ready
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium text-slate-600">
                    Sites (+/-)
                  </td>
                  {comparedScenarios.map((sc) => (
                    <td key={sc.id} className="py-2 px-3 font-mono">
                      +{sc.bom.sitesAdded} / -{sc.bom.sitesRemoved}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium text-slate-600">
                    Equipment Delta
                  </td>
                  {comparedScenarios.map((sc) => (
                    <td key={sc.id} className="py-2 px-3">
                      {[
                        ...formatCountMap(
                          sc.bom.equipmentAddedByType,
                          formatEquipmentType,
                          "+"
                        ),
                        ...formatCountMap(
                          sc.bom.equipmentRemovedByType,
                          formatEquipmentType,
                          "-"
                        ),
                      ].join(", ") || "—"}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium text-slate-600">
                    Cables Delta
                  </td>
                  {comparedScenarios.map((sc) => (
                    <td key={sc.id} className="py-2 px-3">
                      {[
                        ...formatCountMap(
                          sc.bom.cablesAddedByCategory,
                          formatCableCategory,
                          "+"
                        ),
                        ...formatCountMap(
                          sc.bom.cablesRemovedByCategory,
                          formatCableCategory,
                          "-"
                        ),
                      ].join(", ") || "—"}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium text-slate-600">
                    Splice Boxes &amp; Splices
                  </td>
                  {comparedScenarios.map((sc) => (
                    <td key={sc.id} className="py-2 px-3 font-mono">
                      +{sc.bom.spliceBoxesAdded}/-{sc.bom.spliceBoxesRemoved} boxes · +
                      {sc.bom.splicesAdded}/-{sc.bom.splicesRemoved} splices
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium text-slate-600">
                    Port Connections (+/-)
                  </td>
                  {comparedScenarios.map((sc) => (
                    <td key={sc.id} className="py-2 px-3 font-mono">
                      +{sc.bom.connectionsAdded} / -{sc.bom.connectionsRemoved}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2 px-3 font-medium text-slate-600">
                    Visualize / Decide
                  </td>
                  {comparedScenarios.map((sc) => (
                    <td key={sc.id} className="py-2 px-3">
                      <div className="flex flex-wrap gap-1.5">
                        <Link
                          href={`/?scenario=${sc.id}`}
                          className="rounded border border-slate-200 px-2 py-1 font-semibold text-blue-700 hover:bg-blue-50"
                        >
                          Map
                        </Link>
                        <Link
                          href={`/strands?scenario=${sc.id}`}
                          className="rounded border border-slate-200 px-2 py-1 font-semibold text-indigo-700 hover:bg-indigo-50"
                        >
                          Strands
                        </Link>
                        <button
                          type="button"
                          disabled={sc.conflictCount > 0}
                          onClick={() => {
                            setApplyError(null);
                            setApplyTarget(sc);
                          }}
                          className="rounded bg-emerald-600 px-2 py-1 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          Effectuate
                        </button>
                      </div>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* Create / Clone / Edit Modal */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? "Edit Scenario"
            : cloneFromId
            ? "Clone Expansion Scenario"
            : "New Expansion Scenario"
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          {error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          ) : null}
          <div>
            <label
              htmlFor="sc-name"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Scenario Name
            </label>
            <input
              id="sc-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Swap Site 1-2 to Fiber (Media Converters)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="sc-desc"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Description
            </label>
            <textarea
              id="sc-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the planned modification or equipment..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? "Saving..." : editing ? "Save Changes" : "Create Scenario"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Effectuate Confirmation Modal */}
      <ModalDialog
        open={Boolean(applyTarget)}
        onClose={() => setApplyTarget(null)}
        title={`Effectuate "${applyTarget?.name ?? ""}"?`}
        subtitle="All planned removals and additions will be committed atomically to Current (Live), and this scenario will be removed."
      >
        <div className="space-y-4">
          {applyError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {applyError}
            </div>
          ) : null}
          {applyTarget ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
              <div>
                Additions to apply:{" "}
                <strong className="text-emerald-700">
                  +{applyTarget.additionCount}
                </strong>
              </div>
              <div>
                Removals to apply:{" "}
                <strong className="text-red-700">
                  -{applyTarget.removalCount}
                </strong>
              </div>
              <div className="text-slate-500 pt-1">
                This runs inside a single database transaction. If any conflict is found, nothing in Live is modified.
              </div>
            </div>
          ) : null}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setApplyTarget(null)}
              className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={applying}
              onClick={() => void handleEffectuate()}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {applying ? "Effectuating..." : "Confirm & Apply to Live"}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
