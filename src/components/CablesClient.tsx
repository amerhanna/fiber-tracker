"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { cableCategories } from "@/db/schema";
import { formatCableCategory } from "@/lib/colors";
import { suggestCableName } from "@/lib/naming";
import { FiberBadge } from "./FiberBadge";
import { ModalDialog } from "./ModalDialog";

interface CableRow {
  id: number;
  name: string;
  category: string;
  siteAId: number;
  siteBId: number | null;
  siteAName: string;
  siteBName: string | null;
  notes: string | null;
  changeStatus?: "added";
  strands: Array<{
    id: number;
    label: string;
    colorHex: string;
    splicedToLabel?: string | null;
    splicedToColorHex?: string | null;
  }>;
}

type CategoryFilter = "all" | (typeof cableCategories)[number];

interface SiteOption {
  id: number;
  name: string;
  clusterId: number;
  clusterName: string;
}

export function CablesClient({
  initialCables,
  sites,
  initialHighlightCableId = null,
  isPlanningMode = false,
}: {
  initialCables: CableRow[];
  sites: SiteOption[];
  initialHighlightCableId?: number | null;
  isPlanningMode?: boolean;
}) {
  const router = useRouter();
  const [cables, setCables] = useState(initialCables);

  useEffect(() => {
    if (!initialHighlightCableId) return;
    const el = document.getElementById(`cable-row-${initialHighlightCableId}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [initialHighlightCableId]);
  const [typeFilter, setTypeFilter] = useState<CategoryFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CableRow | null>(null);
  const [name, setName] = useState("");
  const [nameEdited, setNameEdited] = useState(false);
  const [category, setCategory] =
    useState<(typeof cableCategories)[number]>("fiber");
  const [siteAId, setSiteAId] = useState(String(sites[0]?.id ?? ""));
  const [siteBId, setSiteBId] = useState(() => {
    const first = sites[0];
    if (!first) return "";
    const sameClusterOther = sites.find(
      (s) => s.clusterId === first.clusterId && s.id !== first.id
    );
    return sameClusterOther ? String(sameClusterOther.id) : "";
  });
  const [preset, setPreset] = useState<
    "custom" | "pigtail" | "4-fiber" | "6-fiber" | "12-fiber"
  >("custom");
  const [customStrands, setCustomStrands] = useState(
    "red, yellow, blue, green, white"
  );
  const [notes, setNotes] = useState("");
  const [newStrandLabel, setNewStrandLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function refresh() {
    const res = await fetch("/api/cables");
    if (res.ok) {
      const json = await res.json();
      setCables(json.cables);
      if (editing) {
        const updated = (json.cables as CableRow[]).find(
          (c) => c.id === editing.id
        );
        if (updated) setEditing(updated);
      }
      router.refresh();
    }
  }

  function computeSuggestedName(
    cat: (typeof cableCategories)[number],
    sAIdStr: string,
    sBIdStr: string
  ): string {
    const sA = sites.find((s) => String(s.id) === sAIdStr);
    if (!sA) return "";
    const sB = sBIdStr ? sites.find((s) => String(s.id) === sBIdStr) ?? null : null;
    const clusterSiteIds = new Set(
      sites.filter((s) => s.clusterId === sA.clusterId).map((s) => s.id)
    );
    return suggestCableName({
      category: cat,
      siteAId: sA.id,
      siteAName: sA.name,
      siteBId: sB ? sB.id : null,
      siteBName: sB ? sB.name : null,
      existingNamesAtSiteA: cables
        .filter((c) => c.siteAId === sA.id)
        .map((c) => c.name),
      existingNamesInCluster: cables
        .filter((c) => clusterSiteIds.has(c.siteAId))
        .map((c) => c.name),
    });
  }

  function openCreate() {
    setEditing(null);
    const first = sites[0];
    const initialA = String(first?.id ?? "");
    const sameClusterOther = first
      ? sites.find((s) => s.clusterId === first.clusterId && s.id !== first.id)
      : undefined;
    const initialB = sameClusterOther ? String(sameClusterOther.id) : "";
    setCategory("fiber");
    setSiteAId(initialA);
    setSiteBId(initialB);
    setName(computeSuggestedName("fiber", initialA, initialB));
    setNameEdited(false);
    setPreset("custom");
    setCustomStrands("red, yellow, blue, green, white");
    setNotes("");
    setError(null);
    setModalOpen(true);
  }

  function openEdit(cable: CableRow) {
    setEditing(cable);
    setName(cable.name);
    setCategory(cable.category as (typeof cableCategories)[number]);
    setSiteAId(String(cable.siteAId));
    setSiteBId(cable.siteBId ? String(cable.siteBId) : "");
    setNotes(cable.notes ?? "");
    setNewStrandLabel("");
    setError(null);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        const res = await fetch(`/api/cables/${editing.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            category,
            siteAId: Number(siteAId),
            siteBId:
              category === "pigtail"
                ? Number(siteAId)
                : siteBId
                ? Number(siteBId)
                : null,
            notes: notes || null,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Failed to update cable");
          return;
        }
        setModalOpen(false);
        setEditing(null);
        await refresh();
        return;
      }

      const strands =
        category === "fiber" && preset === "custom"
          ? customStrands
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
              .map((label) => ({ label }))
          : undefined;

      const res = await fetch("/api/cables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          category,
          siteAId: Number(siteAId),
          siteBId:
            category === "pigtail"
              ? Number(siteAId)
              : siteBId
              ? Number(siteBId)
              : null,
          preset:
            category === "pigtail"
              ? "pigtail"
              : category === "fiber"
              ? preset
              : undefined,
          strands,
          notes: notes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to create cable");
        return;
      }
      setModalOpen(false);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleAddStrandToEditing() {
    if (!editing || !newStrandLabel.trim()) return;
    setError(null);
    const res = await fetch(`/api/cables/${editing.id}/strands`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: newStrandLabel.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to add strand");
      return;
    }
    setNewStrandLabel("");
    await refresh();
  }

  async function handleDeleteStrand(strandId: number) {
    setError(null);
    const res = await fetch(`/api/strands/${strandId}`, { method: "DELETE" });
    if (res.ok) await refresh();
  }

  async function handleDelete(cable: CableRow) {
    if (
      !confirm(
        `Delete cable "${cable.name}" and all its strands, splices, and connections?`
      )
    )
      return;
    const res = await fetch(`/api/cables/${cable.id}`, { method: "DELETE" });
    if (res.ok) await refresh();
  }

  function handleSiteAChange(nextIdStr: string) {
    setSiteAId(nextIdStr);
    const nextSiteA = sites.find((s) => String(s.id) === nextIdStr);
    if (!nextSiteA) return;
    const currentSiteB = sites.find((s) => String(s.id) === siteBId);
    let nextSiteBId = siteBId;
    if (currentSiteB && currentSiteB.clusterId !== nextSiteA.clusterId) {
      const sameClusterOther = sites.find(
        (s) => s.clusterId === nextSiteA.clusterId && s.id !== nextSiteA.id
      );
      nextSiteBId = sameClusterOther ? String(sameClusterOther.id) : "";
      setSiteBId(nextSiteBId);
    }
    if (!editing && !nameEdited) {
      setName(computeSuggestedName(category, nextIdStr, nextSiteBId));
    }
  }

  const selectedSiteA = sites.find((s) => String(s.id) === siteAId) ?? null;
  const siteBChoices = selectedSiteA
    ? sites.filter((s) => s.clusterId === selectedSiteA.clusterId)
    : sites;

  const countsByType = cables.reduce<Record<string, number>>((acc, c) => {
    acc[c.category] = (acc[c.category] ?? 0) + 1;
    return acc;
  }, {});

  const filteredCables = cables.filter((c) => {
    if (typeFilter !== "all" && c.category !== typeFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.siteAName.toLowerCase().includes(q) ||
      (c.siteBName ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Cables &amp; Singular Fibers
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage fiber trunks, fiber patch cables, pigtails, and Ethernet links across sites.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" /> New Cable
        </button>
      </div>

      {/* Type Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter cables by type"
          className="flex flex-wrap items-center gap-1.5"
        >
          {(["all", ...cableCategories] as const).map((cat) => {
            const count =
              cat === "all" ? cables.length : countsByType[cat] ?? 0;
            const active = typeFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => setTypeFilter(cat)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-blue-600 bg-blue-50 text-blue-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <span>
                  {cat === "all" ? "All types" : formatCableCategory(cat)}
                </span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                    active
                      ? "bg-blue-100 text-blue-800"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <label htmlFor="cable-search" className="sr-only">
            Search cables
          </label>
          <input
            id="cable-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by name or site..."
            className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-sm"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Network cables and fiber strands</caption>
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">
                Cable
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Type
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Route
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Strands / Medium
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredCables.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-8 text-center text-sm text-slate-500"
                >
                  No cables match the current filter.
                </td>
              </tr>
            ) : (
              filteredCables.map((cable) => (
                <tr
                  key={cable.id}
                  id={`cable-row-${cable.id}`}
                  className={
                    initialHighlightCableId === cable.id
                      ? "bg-blue-50/80 ring-2 ring-inset ring-blue-400"
                      : undefined
                  }
                >
                  <th
                    scope="row"
                    className="px-4 py-3 font-mono font-bold text-slate-900"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span>{cable.name}</span>
                      {cable.changeStatus === "added" ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-sans text-[10px] font-bold text-emerald-800">
                          Planned
                        </span>
                      ) : null}
                    </span>
                  </th>
                  <td className="px-4 py-3">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                      {formatCableCategory(cable.category)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div className="inline-flex items-center gap-1.5 font-medium">
                      <Link
                        href={`/sites/${cable.siteAId}`}
                        className="text-blue-600 hover:underline"
                      >
                        {cable.siteAName}
                      </Link>
                      {cable.siteBId && cable.siteBId !== cable.siteAId ? (
                        <>
                          <ArrowRight className="h-3 w-3 text-slate-400" />
                          <Link
                            href={`/sites/${cable.siteBId}`}
                            className="text-blue-600 hover:underline"
                          >
                            {cable.siteBName}
                          </Link>
                        </>
                      ) : (
                        <span className="text-slate-400">(intra-site)</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {cable.category === "fiber" || cable.category === "pigtail" ? (
                      <div className="flex flex-wrap gap-1.5">
                        {cable.strands.map((st) => (
                          <FiberBadge
                            key={st.id}
                            cableName={cable.name}
                            strandLabel={st.label}
                            colorHex={st.colorHex}
                            splicedToLabel={st.splicedToLabel}
                            splicedToColorHex={st.splicedToColorHex}
                            compact
                          />
                        ))}
                      </div>
                    ) : (
                      <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">
                        {cable.category === "ethernet"
                          ? "Ethernet copper link (no fiber strands)"
                          : cable.category === "fiber_patch"
                          ? "Fiber patch cord (no splice strands)"
                          : "Single link"}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      {!isPlanningMode || cable.id < 0 ? (
                        <button
                          type="button"
                          onClick={() => openEdit(cable)}
                          aria-label={`Edit cable ${cable.name}`}
                          className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => handleDelete(cable)}
                        aria-label={`Delete cable ${cable.name}`}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Cable: ${editing.name}` : "Create Cable"}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {error ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
              {error}
            </p>
          ) : null}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="c-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Cable Name
              </label>
              <input
                id="c-name"
                required
                autoFocus
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setNameEdited(true);
                }}
                placeholder={
                  category === "pigtail"
                    ? "pg-1"
                    : category === "fiber_patch"
                    ? "fp-1"
                    : category === "ethernet"
                    ? "e3b-3o or ep-1"
                    : category === "other"
                    ? "c2-3 or c-1"
                    : "f2-3"
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="c-cat"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Category
              </label>
              <select
                id="c-cat"
                value={category}
                onChange={(e) => {
                  const nextCat = e.target.value as (typeof cableCategories)[number];
                  setCategory(nextCat);
                  if (!editing && !nameEdited) {
                    setName(computeSuggestedName(nextCat, siteAId, siteBId));
                  }
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {cableCategories.map((c) => (
                  <option key={c} value={c}>
                    {formatCableCategory(c)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="c-sitea"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Site A
              </label>
              <select
                id="c-sitea"
                value={siteAId}
                onChange={(e) => handleSiteAChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.clusterName})
                  </option>
                ))}
              </select>
            </div>
            {category !== "pigtail" ? (
              <div>
                <label
                  htmlFor="c-siteb"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Site B (same cluster)
                </label>
                <select
                  id="c-siteb"
                  value={siteBId}
                  onChange={(e) => {
                    const nextB = e.target.value;
                    setSiteBId(nextB);
                    if (!editing && !nameEdited) {
                      setName(computeSuggestedName(category, siteAId, nextB));
                    }
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Intra-site</option>
                  {siteBChoices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="c-notes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Notes (optional)
            </label>
            <input
              id="c-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          {!editing ? (
            category === "fiber" ? (
              <>
                <div>
                  <label
                    htmlFor="c-preset"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Strand Preset
                  </label>
                  <select
                    id="c-preset"
                    value={preset}
                    onChange={(e) => setPreset(e.target.value as typeof preset)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="custom">Custom comma-separated list</option>
                    <option value="4-fiber">4-fiber (TIA-598)</option>
                    <option value="6-fiber">6-fiber (TIA-598)</option>
                    <option value="12-fiber">12-fiber (TIA-598)</option>
                  </select>
                </div>
                {preset === "custom" ? (
                  <div>
                    <label
                      htmlFor="c-strands"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Singular Fiber Colors / Labels
                    </label>
                    <input
                      id="c-strands"
                      value={customStrands}
                      onChange={(e) => setCustomStrands(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                ) : null}
              </>
            ) : category === "ethernet" || category === "fiber_patch" ? (
              <p className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600">
                {category === "ethernet"
                  ? "Ethernet cables represent a single copper link between sites and do not have fiber strand colors."
                  : "Fiber patch cables are pre-terminated patch cords connecting ports directly without splice strands."}
              </p>
            ) : null
          ) : editing.category === "fiber" ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="text-xs font-semibold text-slate-800">
                Singular Fibers ({editing.strands.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {editing.strands.map((st) => (
                  <span
                    key={st.id}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white pr-1"
                  >
                    <FiberBadge
                      cableName={editing.name}
                      strandLabel={st.label}
                      colorHex={st.colorHex}
                      compact
                    />
                    <button
                      type="button"
                      onClick={() => handleDeleteStrand(st.id)}
                      aria-label={`Remove strand ${st.label}`}
                      className="rounded p-0.5 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={newStrandLabel}
                  onChange={(e) => setNewStrandLabel(e.target.value)}
                  placeholder="Add strand (e.g. orange)"
                  className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddStrandToEditing}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  + Add
                </button>
              </div>
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
            >
              {saving ? "Saving..." : editing ? "Save Changes" : "Create Cable"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
