"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Cable,
  Cpu,
  GitFork,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { ModalDialog } from "./ModalDialog";

interface SiteSummary {
  id: number;
  name: string;
  address: string | null;
  notes: string | null;
  cableCount: number;
  pigtailCount: number;
  spliceBoxCount: number;
  equipmentCount: number;
  connectionCount: number;
}

interface CableSummary {
  id: number;
  name: string;
  category: string;
  siteAId: number;
  siteBId: number | null;
  strandCount: number;
  isIntraSite: boolean;
}

export function SitesOverviewClient({
  initialData,
}: {
  initialData: { sites: SiteSummary[]; cables: CableSummary[] };
}) {
  const router = useRouter();
  const [data, setData] = useState(initialData);
  const [query, setQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SiteSummary | null>(null);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function refresh() {
    const res = await fetch("/api/sites");
    if (res.ok) {
      setData(await res.json());
      router.refresh();
    }
  }

  function openCreate() {
    setEditing(null);
    setName("");
    setAddress("");
    setNotes("");
    setError(null);
    setModalOpen(true);
  }

  function openEdit(site: SiteSummary) {
    setEditing(site);
    setName(site.name);
    setAddress(site.address ?? "");
    setNotes(site.notes ?? "");
    setError(null);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const url = editing ? `/api/sites/${editing.id}` : "/api/sites";
      const method = editing ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, address, notes }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to save site");
        return;
      }
      setModalOpen(false);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(site: SiteSummary) {
    if (!confirm(`Delete site "${site.name}"?`)) return;
    const res = await fetch(`/api/sites/${site.id}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok) {
      alert(json.error || "Failed to delete site");
      return;
    }
    await refresh();
  }

  const filteredSites = data.sites.filter((s) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      (s.address ?? "").toLowerCase().includes(q)
    );
  });

  // Compute circular layout positions for network map SVG
  const interSiteCables = data.cables.filter((c) => !c.isIntraSite && c.siteBId);
  const svgWidth = 760;
  const svgHeight = 290;
  const cx = svgWidth / 2;
  const cy = svgHeight / 2;
  const rx = 250;
  const ry = 98;
  const sitePos = new Map<number, { x: number; y: number }>();
  data.sites.forEach((site, idx) => {
    const count = Math.max(data.sites.length, 1);
    const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
    sitePos.set(site.id, {
      x: cx + (count === 1 ? 0 : Math.cos(angle) * rx),
      y: cy + (count === 1 ? 0 : Math.sin(angle) * ry),
    });
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Sites &amp; Network Map
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Click any site to inspect its fiber cables, splice boxes, equipment ports, and signal paths.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          <span>New Site</span>
        </button>
      </div>

      {/* Interactive Network Topology Map */}
      {data.sites.length > 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-800">
              Site-to-Site Fiber Topology
            </h2>
            <span className="text-xs text-slate-500">
              {data.sites.length} sites · {interSiteCables.length} inter-site cables
            </span>
          </div>
          <div className="overflow-x-auto">
            <svg
              role="img"
              aria-label="Network topology map linking ISP sites and cables"
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full min-w-[540px] max-h-72 rounded-lg bg-slate-50 border border-slate-100"
            >
              {interSiteCables.map((cable) => {
                const a = sitePos.get(cable.siteAId);
                const b = cable.siteBId ? sitePos.get(cable.siteBId) : null;
                if (!a || !b) return null;
                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2;
                return (
                  <g key={cable.id}>
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke="#2563eb"
                      strokeWidth={2.5}
                      strokeOpacity={0.65}
                    />
                    <rect
                      x={mx - 30}
                      y={my - 11}
                      width={60}
                      height={22}
                      rx={6}
                      fill="#ffffff"
                      stroke="#cbd5e1"
                    />
                    <text
                      x={mx}
                      y={my + 4}
                      textAnchor="middle"
                      fontSize={11}
                      fontWeight={600}
                      fill="#1e293b"
                    >
                      {cable.name} ({cable.strandCount}f)
                    </text>
                  </g>
                );
              })}

              {data.sites.map((site) => {
                const pos = sitePos.get(site.id);
                if (!pos) return null;
                return (
                  <g
                    key={site.id}
                    className="cursor-pointer"
                    onClick={() => router.push(`/sites/${site.id}`)}
                  >
                    <rect
                      x={pos.x - 58}
                      y={pos.y - 22}
                      width={116}
                      height={44}
                      rx={10}
                      fill="#ffffff"
                      stroke="#0f172a"
                      strokeWidth={1.5}
                    />
                    <text
                      x={pos.x}
                      y={pos.y - 2}
                      textAnchor="middle"
                      fontSize={12}
                      fontWeight={700}
                      fill="#0f172a"
                    >
                      {site.name}
                    </text>
                    <text
                      x={pos.x}
                      y={pos.y + 13}
                      textAnchor="middle"
                      fontSize={10}
                      fill="#64748b"
                    >
                      {site.spliceBoxCount} box · {site.equipmentCount} eq
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>
      ) : null}

      {/* Search & Sites Grid */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <label htmlFor="site-search" className="sr-only">
            Filter sites
          </label>
          <input
            id="site-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter sites by name or address..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm"
          />
        </div>
      </div>

      {filteredSites.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No sites found. Create a site to start mapping your ISP network.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredSites.map((site) => (
            <div
              key={site.id}
              className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-blue-300 hover:shadow-sm"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Link
                    href={`/sites/${site.id}`}
                    className="flex items-center gap-2 text-lg font-bold text-slate-900 hover:text-blue-700"
                  >
                    <MapPin className="h-4 w-4 text-blue-600 shrink-0" />
                    <span>{site.name}</span>
                  </Link>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(site)}
                      aria-label={`Edit site ${site.name}`}
                      className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(site)}
                      aria-label={`Delete site ${site.name}`}
                      className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                {site.address ? (
                  <p className="mt-1 text-xs text-slate-500">{site.address}</p>
                ) : null}
                {site.notes ? (
                  <p className="mt-2 line-clamp-2 text-xs text-slate-600">
                    {site.notes}
                  </p>
                ) : null}

                <dl className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-center">
                  <div>
                    <dt className="flex items-center justify-center gap-1 text-[11px] text-slate-500">
                      <Cable className="h-3 w-3" /> Cables
                    </dt>
                    <dd className="text-sm font-semibold text-slate-900">
                      {site.cableCount}
                    </dd>
                  </div>
                  <div>
                    <dt className="flex items-center justify-center gap-1 text-[11px] text-slate-500">
                      <GitFork className="h-3 w-3" /> Boxes
                    </dt>
                    <dd className="text-sm font-semibold text-slate-900">
                      {site.spliceBoxCount}
                    </dd>
                  </div>
                  <div>
                    <dt className="flex items-center justify-center gap-1 text-[11px] text-slate-500">
                      <Cpu className="h-3 w-3" /> Equip.
                    </dt>
                    <dd className="text-sm font-semibold text-slate-900">
                      {site.equipmentCount}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  {site.connectionCount} port connections
                </span>
                <Link
                  href={`/sites/${site.id}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
                >
                  <span>Inspect site</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Site: ${editing.name}` : "Create New Site"}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {error ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
              {error}
            </p>
          ) : null}
          <div>
            <label
              htmlFor="site-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Site Name
            </label>
            <input
              id="site-name"
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. 3-root"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="site-address"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Address / Location (optional)
            </label>
            <input
              id="site-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Building 3 Rooftop"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="site-notes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Notes (optional)
            </label>
            <textarea
              id="site-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? "Saving..." : editing ? "Save Changes" : "Create Site"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
