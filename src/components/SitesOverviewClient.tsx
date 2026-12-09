"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Cable,
  Check,
  Cpu,
  FolderKanban,
  GitFork,
  MapPin,
  Move,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
} from "lucide-react";
import { ModalDialog } from "./ModalDialog";

interface ClusterSummary {
  id: number;
  name: string;
  notes: string | null;
  siteCount: number;
}

interface SiteSummary {
  id: number;
  clusterId: number;
  clusterName: string;
  name: string;
  address: string | null;
  notes: string | null;
  mapX: number | null;
  mapY: number | null;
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

interface NetworkOverviewData {
  clusters: ClusterSummary[];
  sites: SiteSummary[];
  cables: CableSummary[];
}

const SVG_WIDTH = 800;
const SVG_HEIGHT = 380;
const NODE_W = 124;
const NODE_H = 46;
const MIN_X = NODE_W / 2 + 12;
const MAX_X = SVG_WIDTH - NODE_W / 2 - 12;
const MIN_Y = NODE_H / 2 + 12;
const MAX_Y = SVG_HEIGHT - NODE_H / 2 - 12;

function clampX(x: number): number {
  return Math.round(Math.max(MIN_X, Math.min(MAX_X, x)));
}

function clampY(y: number): number {
  return Math.round(Math.max(MIN_Y, Math.min(MAX_Y, y)));
}

function defaultCircularPos(idx: number, count: number) {
  const safeCount = Math.max(count, 1);
  if (safeCount === 1) {
    return { x: SVG_WIDTH / 2, y: SVG_HEIGHT / 2 };
  }
  const angle = (idx / safeCount) * Math.PI * 2 - Math.PI / 2;
  return {
    x: clampX(SVG_WIDTH / 2 + Math.cos(angle) * 255),
    y: clampY(SVG_HEIGHT / 2 + Math.sin(angle) * 122),
  };
}

export function SitesOverviewClient({
  initialData,
  initialClusterId = null,
}: {
  initialData: NetworkOverviewData;
  initialClusterId?: number | null;
}) {
  const router = useRouter();
  const [data, setData] = useState(initialData);
  const [selectedClusterId, setSelectedClusterId] = useState<number | null>(
    () => {
      if (
        initialClusterId &&
        initialData.clusters.some((c) => c.id === initialClusterId)
      ) {
        return initialClusterId;
      }
      return initialData.clusters[0]?.id ?? null;
    }
  );

  const [query, setQuery] = useState("");

  // Site create/edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SiteSummary | null>(null);
  const [siteClusterId, setSiteClusterId] = useState<string>("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Cluster create/edit modal state
  const [clusterModalOpen, setClusterModalOpen] = useState(false);
  const [editingCluster, setEditingCluster] = useState<ClusterSummary | null>(
    null
  );
  const [clusterName, setClusterName] = useState("");
  const [clusterNotes, setClusterNotes] = useState("");
  const [clusterError, setClusterError] = useState<string | null>(null);
  const [savingCluster, setSavingCluster] = useState(false);

  // Topology drag & saved positions state
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draftPositions, setDraftPositions] = useState<
    Record<number, { x: number; y: number }>
  >({});
  const draftPositionsRef = useRef<Record<number, { x: number; y: number }>>(
    {}
  );
  const [draggingSiteId, setDraggingSiteId] = useState<number | null>(null);
  const [dirtyPositions, setDirtyPositions] = useState(false);
  const [savingPositions, setSavingPositions] = useState(false);
  const [positionStatus, setPositionStatus] = useState<string | null>(null);
  const dragRef = useRef<{
    siteId: number;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startSvgX: number;
    startSvgY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  const activeCluster =
    data.clusters.find((c) => c.id === selectedClusterId) ??
    data.clusters[0] ??
    null;

  function selectCluster(clusterId: number) {
    setSelectedClusterId(clusterId);
    setDraftPositions({});
    draftPositionsRef.current = {};
    setDirtyPositions(false);
    setPositionStatus(null);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `/?cluster=${clusterId}`);
    }
  }

  async function refresh(preferClusterId?: number | null) {
    const res = await fetch("/api/sites");
    if (res.ok) {
      const next: NetworkOverviewData = await res.json();
      setData(next);
      setSelectedClusterId((prev) => {
        const candidate = preferClusterId ?? prev;
        if (candidate && next.clusters.some((c) => c.id === candidate)) {
          return candidate;
        }
        return next.clusters[0]?.id ?? null;
      });
      router.refresh();
    }
  }

  function openCreateSite() {
    setEditing(null);
    setSiteClusterId(
      String(activeCluster?.id ?? data.clusters[0]?.id ?? "")
    );
    setName("");
    setAddress("");
    setNotes("");
    setError(null);
    setModalOpen(true);
  }

  function openEditSite(site: SiteSummary) {
    setEditing(site);
    setSiteClusterId(String(site.clusterId));
    setName(site.name);
    setAddress(site.address ?? "");
    setNotes(site.notes ?? "");
    setError(null);
    setModalOpen(true);
  }

  async function handleSaveSite(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const url = editing ? `/api/sites/${editing.id}` : "/api/sites";
      const method = editing ? "PATCH" : "POST";
      const parsedClusterId = siteClusterId ? Number(siteClusterId) : undefined;
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clusterId: parsedClusterId,
          name,
          address,
          notes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to save site");
        return;
      }
      setModalOpen(false);
      await refresh(parsedClusterId);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSite(site: SiteSummary) {
    if (
      !confirm(
        `Delete site "${site.name}"? This will also delete its equipment, splice boxes, cables to/from this site, and all related splices and connections.`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/sites/${site.id}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok) {
      alert(json.error || "Failed to delete site");
      return;
    }
    await refresh();
  }

  function openCreateCluster() {
    setEditingCluster(null);
    setClusterName("");
    setClusterNotes("");
    setClusterError(null);
    setClusterModalOpen(true);
  }

  function openEditCluster(cluster: ClusterSummary) {
    setEditingCluster(cluster);
    setClusterName(cluster.name);
    setClusterNotes(cluster.notes ?? "");
    setClusterError(null);
    setClusterModalOpen(true);
  }

  async function handleSaveCluster(e: React.FormEvent) {
    e.preventDefault();
    setSavingCluster(true);
    setClusterError(null);
    try {
      const url = editingCluster
        ? `/api/clusters/${editingCluster.id}`
        : "/api/clusters";
      const method = editingCluster ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: clusterName,
          notes: clusterNotes || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setClusterError(json.error || "Failed to save cluster");
        return;
      }
      setClusterModalOpen(false);
      const nextId = json.cluster?.id ?? activeCluster?.id ?? null;
      if (nextId && typeof window !== "undefined") {
        window.history.replaceState(null, "", `/?cluster=${nextId}`);
      }
      await refresh(nextId);
    } finally {
      setSavingCluster(false);
    }
  }

  async function handleDeleteCluster(cluster: ClusterSummary) {
    if (
      !confirm(
        `Delete cluster "${cluster.name}"? (Clusters can only be deleted when empty.)`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/clusters/${cluster.id}`, {
      method: "DELETE",
    });
    const json = await res.json();
    if (!res.ok) {
      alert(json.error || "Failed to delete cluster");
      return;
    }
    await refresh(null);
  }

  // Filter sites to the active cluster only
  const clusterSites = useMemo(() => {
    if (!activeCluster) return [];
    return data.sites.filter((s) => s.clusterId === activeCluster.id);
  }, [data.sites, activeCluster]);

  const filteredSites = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return clusterSites;
    return clusterSites.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.address ?? "").toLowerCase().includes(q)
    );
  }, [clusterSites, query]);

  const clusterSiteIds = useMemo(
    () => new Set(clusterSites.map((s) => s.id)),
    [clusterSites]
  );

  const interSiteCables = useMemo(
    () =>
      data.cables.filter(
        (c) =>
          !c.isIntraSite &&
          c.siteBId &&
          clusterSiteIds.has(c.siteAId) &&
          clusterSiteIds.has(c.siteBId)
      ),
    [data.cables, clusterSiteIds]
  );

  // Merge saved DB coordinates, circular fallback, and active drag drafts
  const sitePos = useMemo(() => {
    const map = new Map<number, { x: number; y: number }>();
    clusterSites.forEach((site, idx) => {
      const draft = draftPositions[site.id];
      if (draft) {
        map.set(site.id, draft);
      } else if (site.mapX !== null && site.mapY !== null) {
        map.set(site.id, {
          x: clampX(site.mapX),
          y: clampY(site.mapY),
        });
      } else {
        map.set(site.id, defaultCircularPos(idx, clusterSites.length));
      }
    });
    return map;
  }, [clusterSites, draftPositions]);

  // Group cables sharing identical endpoint pairs so multiple trunks fan out cleanly
  const cableCurves = useMemo(() => {
    const pairBuckets = new Map<string, number[]>();
    for (const cable of interSiteCables) {
      if (!cable.siteBId) continue;
      const key =
        cable.siteAId < cable.siteBId
          ? `${cable.siteAId}-${cable.siteBId}`
          : `${cable.siteBId}-${cable.siteAId}`;
      const list = pairBuckets.get(key) ?? [];
      list.push(cable.id);
      pairBuckets.set(key, list);
    }

    const result = new Map<
      number,
      { path: string; labelX: number; labelY: number }
    >();
    for (const cable of interSiteCables) {
      if (!cable.siteBId) continue;
      const a = sitePos.get(cable.siteAId);
      const b = sitePos.get(cable.siteBId);
      if (!a || !b) continue;

      const key =
        cable.siteAId < cable.siteBId
          ? `${cable.siteAId}-${cable.siteBId}`
          : `${cable.siteBId}-${cable.siteAId}`;
      const siblings = pairBuckets.get(key) ?? [cable.id];
      const idx = siblings.indexOf(cable.id);
      const offsetIndex = idx - (siblings.length - 1) / 2;

      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;

      if (offsetIndex === 0) {
        result.set(cable.id, {
          path: `M ${a.x} ${a.y} L ${b.x} ${b.y}`,
          labelX: mx,
          labelY: my,
        });
      } else {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.max(Math.hypot(dx, dy), 1);
        const nx = -dy / len;
        const ny = dx / len;
        const spread = offsetIndex * 34;
        const cx = mx + nx * spread;
        const cy = my + ny * spread;
        // Quadratic curve midpoint at t=0.5 is 0.25*a + 0.5*c + 0.25*b
        const lx = 0.25 * a.x + 0.5 * cx + 0.25 * b.x;
        const ly = 0.25 * a.y + 0.5 * cy + 0.25 * b.y;
        result.set(cable.id, {
          path: `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`,
          labelX: lx,
          labelY: ly,
        });
      }
    }
    return result;
  }, [interSiteCables, sitePos]);

  function clientToSvg(clientX: number, clientY: number) {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const ctm = svg.getScreenCTM();
    if (ctm) {
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const transformed = pt.matrixTransform(ctm.inverse());
      return { x: transformed.x, y: transformed.y };
    }
    const rect = svg.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / Math.max(rect.width, 1)) * SVG_WIDTH,
      y: ((clientY - rect.top) / Math.max(rect.height, 1)) * SVG_HEIGHT,
    };
  }

  async function persistPositions(
    positionsMap: Record<number, { x: number; y: number }>,
    resetAll = false
  ) {
    if (!activeCluster || clusterSites.length === 0) return;
    setSavingPositions(true);
    setPositionStatus(null);
    try {
      const payload = clusterSites.map((site) => {
        if (resetAll) {
          return { siteId: site.id, mapX: null, mapY: null };
        }
        const pos = positionsMap[site.id] ?? sitePos.get(site.id);
        return {
          siteId: site.id,
          mapX: pos ? clampX(pos.x) : null,
          mapY: pos ? clampY(pos.y) : null,
        };
      });

      const res = await fetch(
        `/api/clusters/${activeCluster.id}/positions`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ positions: payload }),
        }
      );
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setPositionStatus(json.error || "Failed to save positions");
        setDirtyPositions(true);
        return;
      }

      // Sync persisted coordinates into local sites state
      const byId = new Map(payload.map((p) => [p.siteId, p]));
      setData((prev) => ({
        ...prev,
        sites: prev.sites.map((s) => {
          const updated = byId.get(s.id);
          return updated
            ? { ...s, mapX: updated.mapX, mapY: updated.mapY }
            : s;
        }),
      }));
      setDraftPositions({});
      draftPositionsRef.current = {};
      setDirtyPositions(false);
      setPositionStatus(resetAll ? "Layout reset" : "Positions saved");
    } finally {
      setSavingPositions(false);
    }
  }

  function handleNodePointerDown(
    e: React.PointerEvent<SVGGElement>,
    siteId: number
  ) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.stopPropagation();
    const pos = sitePos.get(siteId);
    if (!pos) return;
    const svgPt = clientToSvg(e.clientX, e.clientY);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    dragRef.current = {
      siteId,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startSvgX: svgPt.x,
      startSvgY: svgPt.y,
      origX: pos.x,
      origY: pos.y,
      moved: false,
    };
    setDraggingSiteId(siteId);
    setPositionStatus(null);
  }

  function handleNodePointerMove(e: React.PointerEvent<SVGGElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const screenDist = Math.hypot(
      e.clientX - drag.startClientX,
      e.clientY - drag.startClientY
    );
    if (!drag.moved && screenDist >= 5) {
      drag.moved = true;
    }
    if (!drag.moved) return;

    const svgPt = clientToSvg(e.clientX, e.clientY);
    const nx = clampX(drag.origX + (svgPt.x - drag.startSvgX));
    const ny = clampY(drag.origY + (svgPt.y - drag.startSvgY));
    const nextDraft = {
      ...draftPositionsRef.current,
      [drag.siteId]: { x: nx, y: ny },
    };
    draftPositionsRef.current = nextDraft;
    setDraftPositions(nextDraft);
    setDirtyPositions(true);
  }

  function handleNodePointerEnd(
    e: React.PointerEvent<SVGGElement>,
    siteId: number
  ) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDraggingSiteId(null);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if already released
    }

    if (!drag.moved) {
      router.push(`/sites/${siteId}`);
      return;
    }

    // Auto-save new site position after drag ends
    void persistPositions(draftPositionsRef.current, false);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Clusters &amp; Network Map
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Organize sites into clusters. Inter-site cables only connect sites within the same cluster; drag nodes in the topology to arrange and save positions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreateCluster}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FolderKanban className="h-4 w-4 text-indigo-600" />
            <span>New Cluster</span>
          </button>
          <button
            type="button"
            onClick={openCreateSite}
            disabled={data.clusters.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>New Site</span>
          </button>
        </div>
      </div>

      {/* Cluster Switcher Bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Network clusters"
            className="flex flex-wrap items-center gap-2"
          >
            {data.clusters.map((cluster) => {
              const active = activeCluster?.id === cluster.id;
              return (
                <button
                  key={cluster.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectCluster(cluster.id)}
                  className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? "border-indigo-600 bg-indigo-50 text-indigo-800 shadow-2xs"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <FolderKanban
                    className={`h-3.5 w-3.5 ${
                      active ? "text-indigo-600" : "text-slate-400"
                    }`}
                  />
                  <span>{cluster.name}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                      active
                        ? "bg-indigo-100 text-indigo-800"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {cluster.siteCount}
                  </span>
                </button>
              );
            })}
          </div>

          {activeCluster ? (
            <div className="flex items-center gap-1.5 text-xs">
              {activeCluster.notes ? (
                <span className="hidden sm:inline text-slate-500 mr-2">
                  {activeCluster.notes}
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => openEditCluster(activeCluster)}
                aria-label={`Edit cluster ${activeCluster.name}`}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              >
                <Pencil className="h-3 w-3" />
                <span>Rename</span>
              </button>
              <button
                type="button"
                onClick={() => handleDeleteCluster(activeCluster)}
                aria-label={`Delete cluster ${activeCluster.name}`}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-3 w-3" />
                <span>Delete</span>
              </button>
            </div>
          ) : null}
        </div>
      </section>

      {/* Interactive Cluster Topology Map */}
      {clusterSites.length > 0 && activeCluster ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-800">
                {activeCluster.name} Topology
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                <Move className="h-3 w-3" /> Drag sites to move · Click to inspect
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 mr-1">
                {clusterSites.length} sites · {interSiteCables.length} inter-site cables
              </span>
              {savingPositions ? (
                <span className="text-xs font-medium text-blue-600">
                  Saving positions...
                </span>
              ) : positionStatus ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                  <Check className="h-3.5 w-3.5" />
                  {positionStatus}
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => persistPositions(draftPositionsRef.current, false)}
                disabled={savingPositions}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  dirtyPositions
                    ? "bg-blue-600 text-white hover:bg-blue-700"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Save className="h-3 w-3" />
                <span>Save Positions</span>
              </button>
              <button
                type="button"
                onClick={() => persistPositions({}, true)}
                disabled={savingPositions}
                title="Reset sites to automatic circular layout"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <svg
              ref={svgRef}
              role="img"
              aria-label={`${activeCluster.name} topology map linking sites and cables`}
              viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
              className="w-full min-w-[540px] max-h-96 select-none rounded-lg bg-slate-50 border border-slate-100 touch-none"
            >
              {interSiteCables.map((cable) => {
                const curve = cableCurves.get(cable.id);
                if (!curve) return null;
                const labelText = `${cable.name}${
                  cable.strandCount > 0 ? ` (${cable.strandCount}f)` : ` (${cable.category})`
                }`;
                const pillWidth = Math.max(58, labelText.length * 6.5 + 14);
                return (
                  <g key={cable.id}>
                    <path
                      d={curve.path}
                      fill="none"
                      stroke={cable.category === "ethernet" ? "#0d9488" : "#2563eb"}
                      strokeWidth={2.5}
                      strokeOpacity={0.65}
                    />
                    <rect
                      x={curve.labelX - pillWidth / 2}
                      y={curve.labelY - 11}
                      width={pillWidth}
                      height={22}
                      rx={6}
                      fill="#ffffff"
                      stroke="#cbd5e1"
                    />
                    <text
                      x={curve.labelX}
                      y={curve.labelY + 4}
                      textAnchor="middle"
                      fontSize={11}
                      fontWeight={600}
                      fill="#1e293b"
                    >
                      {labelText}
                    </text>
                  </g>
                );
              })}

              {clusterSites.map((site) => {
                const pos = sitePos.get(site.id);
                if (!pos) return null;
                const isDragging = draggingSiteId === site.id;
                return (
                  <g
                    key={site.id}
                    onPointerDown={(e) => handleNodePointerDown(e, site.id)}
                    onPointerMove={handleNodePointerMove}
                    onPointerUp={(e) => handleNodePointerEnd(e, site.id)}
                    onPointerCancel={(e) => handleNodePointerEnd(e, site.id)}
                    className={isDragging ? "cursor-grabbing" : "cursor-grab"}
                  >
                    <rect
                      x={pos.x - NODE_W / 2}
                      y={pos.y - NODE_H / 2}
                      width={NODE_W}
                      height={NODE_H}
                      rx={10}
                      fill={isDragging ? "#eff6ff" : "#ffffff"}
                      stroke={isDragging ? "#2563eb" : "#0f172a"}
                      strokeWidth={isDragging ? 2.2 : 1.5}
                    />
                    <text
                      x={pos.x}
                      y={pos.y - 2}
                      textAnchor="middle"
                      fontSize={12}
                      fontWeight={700}
                      fill="#0f172a"
                      pointerEvents="none"
                    >
                      {site.name}
                    </text>
                    <text
                      x={pos.x}
                      y={pos.y + 13}
                      textAnchor="middle"
                      fontSize={10}
                      fill="#64748b"
                      pointerEvents="none"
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

      {/* Search & Sites Grid (only sites in active cluster) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <label htmlFor="site-search" className="sr-only">
            Filter sites in cluster
          </label>
          <input
            id="site-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              activeCluster
                ? `Filter sites in ${activeCluster.name}...`
                : "Filter sites..."
            }
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm"
          />
        </div>
        {activeCluster ? (
          <span className="text-xs text-slate-500">
            Showing {filteredSites.length} of {clusterSites.length} site(s) in{" "}
            <strong className="text-slate-700">{activeCluster.name}</strong>
          </span>
        ) : null}
      </div>

      {filteredSites.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          {clusterSites.length === 0
            ? activeCluster
              ? `No sites in "${activeCluster.name}" yet. Click "New Site" to add one.`
              : 'No clusters yet. Click "New Cluster" to create one.'
            : "No sites match your search in this cluster."}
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
                      onClick={() => openEditSite(site)}
                      aria-label={`Edit site ${site.name}`}
                      className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSite(site)}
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

      {/* Site Create / Edit Modal */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Site: ${editing.name}` : "Create New Site"}
      >
        <form onSubmit={handleSaveSite} className="space-y-4">
          {error ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
              {error}
            </p>
          ) : null}
          <div>
            <label
              htmlFor="site-cluster"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Cluster
            </label>
            <select
              id="site-cluster"
              required
              value={siteClusterId}
              onChange={(e) => setSiteClusterId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {data.clusters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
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

      {/* Cluster Create / Edit Modal */}
      <ModalDialog
        open={clusterModalOpen}
        onClose={() => setClusterModalOpen(false)}
        title={
          editingCluster
            ? `Edit Cluster: ${editingCluster.name}`
            : "Create New Cluster"
        }
      >
        <form onSubmit={handleSaveCluster} className="space-y-4">
          {clusterError ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
              {clusterError}
            </p>
          ) : null}
          <div>
            <label
              htmlFor="cluster-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Cluster Name
            </label>
            <input
              id="cluster-name"
              type="text"
              required
              autoFocus
              value={clusterName}
              onChange={(e) => setClusterName(e.target.value)}
              placeholder="e.g. North Sector"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="cluster-notes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Notes (optional)
            </label>
            <textarea
              id="cluster-notes"
              rows={2}
              value={clusterNotes}
              onChange={(e) => setClusterNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setClusterModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingCluster}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {savingCluster
                ? "Saving..."
                : editingCluster
                ? "Save Changes"
                : "Create Cluster"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
