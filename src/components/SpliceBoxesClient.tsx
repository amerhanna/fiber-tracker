"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GitFork, Pencil, Plus, Trash2 } from "lucide-react";
import { suggestNextSpliceBoxName } from "@/lib/naming";
import { FiberBadge } from "./FiberBadge";
import { ModalDialog } from "./ModalDialog";

interface BoxRow {
  id: number;
  siteId: number;
  siteName: string;
  name: string;
  notes: string | null;
  changeStatus?: "added";
  splices: Array<{
    id: number;
    tray: string | null;
    strandA: {
      label: string;
      colorHex: string;
      cableName: string;
      splicedToLabel?: string | null;
      splicedToColorHex?: string | null;
    } | null;
    strandB: {
      label: string;
      colorHex: string;
      cableName: string;
      splicedToLabel?: string | null;
      splicedToColorHex?: string | null;
    } | null;
  }>;
}

export function SpliceBoxesClient({
  initialBoxes,
  sites,
  isPlanningMode = false,
}: {
  initialBoxes: BoxRow[];
  sites: Array<{ id: number; name: string }>;
  isPlanningMode?: boolean;
}) {
  const router = useRouter();
  const [boxes, setBoxes] = useState(initialBoxes);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BoxRow | null>(null);
  const [siteId, setSiteId] = useState(String(sites[0]?.id ?? ""));
  const [name, setName] = useState("");
  const [nameEdited, setNameEdited] = useState(false);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function refresh() {
    const res = await fetch("/api/splice-boxes");
    if (res.ok) {
      const json = await res.json();
      setBoxes(json.spliceBoxes);
      router.refresh();
    }
  }

  function suggestBoxNameForSite(siteIdStr: string): string {
    const sid = Number(siteIdStr);
    const existing = boxes
      .filter((b) => b.siteId === sid)
      .map((b) => b.name);
    return suggestNextSpliceBoxName(existing);
  }

  function openCreate() {
    setEditing(null);
    const initialSiteId = String(sites[0]?.id ?? "");
    setSiteId(initialSiteId);
    setName(suggestBoxNameForSite(initialSiteId));
    setNameEdited(false);
    setNotes("");
    setError(null);
    setModalOpen(true);
  }

  function openEdit(box: BoxRow) {
    setEditing(box);
    setSiteId(String(box.siteId));
    setName(box.name);
    setNotes(box.notes ?? "");
    setError(null);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const url = editing
        ? `/api/splice-boxes/${editing.id}`
        : "/api/splice-boxes";
      const method = editing ? "PATCH" : "POST";
      const payload = editing
        ? { name, notes }
        : { siteId: Number(siteId), name, notes };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save splice box");
        return;
      }
      setModalOpen(false);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(box: BoxRow) {
    if (!confirm(`Delete splice box "${box.name}" and all its splices?`)) return;
    const res = await fetch(`/api/splice-boxes/${box.id}`, {
      method: "DELETE",
    });
    if (res.ok) await refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Splice Boxes
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage fiber splice enclosures across all sites. Open a site to splice strands inside a box.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" /> New Splice Box
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {boxes.map((box) => (
          <div
            key={box.id}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-2">
                  <GitFork className="h-4 w-4 text-amber-600" />
                  <h2 className="font-mono text-sm font-bold text-slate-900">
                    {box.name}
                  </h2>
                  {box.changeStatus === "added" ? (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                      Planned
                    </span>
                  ) : null}
                  <Link
                    href={`/sites/${box.siteId}`}
                    className="rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                  >
                    {box.siteName}
                  </Link>
                </div>
                {box.notes ? (
                  <p className="mt-1 text-xs text-slate-500">{box.notes}</p>
                ) : null}
              </div>
              <div className="flex items-center gap-1">
                {!isPlanningMode || box.id < 0 ? (
                  <button
                    type="button"
                    onClick={() => openEdit(box)}
                    aria-label={`Edit ${box.name}`}
                    className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => handleDelete(box)}
                  aria-label={`Delete ${box.name}`}
                  className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-3 space-y-1.5">
              {box.splices.length === 0 ? (
                <p className="text-xs text-slate-400">No splices yet.</p>
              ) : (
                box.splices.map((sp) => (
                  <div
                    key={sp.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs"
                  >
                    {sp.strandA ? (
                      <FiberBadge
                        cableName={sp.strandA.cableName}
                        strandLabel={sp.strandA.label}
                        colorHex={sp.strandA.colorHex}
                        splicedToLabel={sp.strandA.splicedToLabel}
                        splicedToColorHex={sp.strandA.splicedToColorHex}
                        compact
                      />
                    ) : (
                      "?"
                    )}
                    <span className="font-mono text-slate-400">↔</span>
                    {sp.strandB ? (
                      <FiberBadge
                        cableName={sp.strandB.cableName}
                        strandLabel={sp.strandB.label}
                        colorHex={sp.strandB.colorHex}
                        splicedToLabel={sp.strandB.splicedToLabel}
                        splicedToColorHex={sp.strandB.splicedToColorHex}
                        compact
                      />
                    ) : (
                      "?"
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        ))}
      </div>

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Splice Box: ${editing.name}` : "New Splice Box"}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {error ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
              {error}
            </p>
          ) : null}
          {!editing ? (
            <div>
              <label
                htmlFor="gsb-site"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Site
              </label>
              <select
                id="gsb-site"
                value={siteId}
                onChange={(e) => {
                  const nextSiteId = e.target.value;
                  setSiteId(nextSiteId);
                  if (!editing && !nameEdited) {
                    setName(suggestBoxNameForSite(nextSiteId));
                  }
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div>
            <label
              htmlFor="gsb-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Splice Box Name
            </label>
            <input
              id="gsb-name"
              required
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameEdited(true);
              }}
              placeholder="e.g. sb1"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="gsb-notes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Notes (optional)
            </label>
            <input
              id="gsb-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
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
              {saving ? "Saving..." : editing ? "Save Changes" : "Create Splice Box"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
