"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  Cable,
  CheckCircle2,
  Cpu,
  GitBranch,
  GitFork,
  Layers,
  LogOut,
  MapPin,
  Network,
  Plus,
  Route,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { ModalDialog } from "./ModalDialog";

export interface ShellScenarioSummary {
  id: number;
  name: string;
  description: string | null;
  additionCount: number;
  removalCount: number;
  conflictCount: number;
}

export interface ShellClusterSummary {
  id: number;
  name: string;
  siteCount: number;
}

interface AppShellProps {
  user: {
    userId: number;
    username: string;
    displayName: string | null;
    isAdmin: boolean;
  };
  clusters: ShellClusterSummary[];
  activeClusterId: number | null;
  scenarios: ShellScenarioSummary[];
  activeScenarioId: number | null;
  children: React.ReactNode;
}

const NETWORK_NAV_ITEMS = [
  { href: "/", label: "Sites & Map", icon: MapPin },
  { href: "/scenarios", label: "Expansion Plans", icon: GitBranch },
  { href: "/strands", label: "Strand View", icon: Route },
  { href: "/cables", label: "Cables & Fibers", icon: Cable },
  { href: "/splice-boxes", label: "Splice Boxes", icon: GitFork },
  { href: "/equipment", label: "Equipment & Ports", icon: Cpu },
];

const MANAGEMENT_NAV_ITEMS = [
  { href: "/device-types", label: "Device Types", icon: Layers },
  { href: "/users", label: "Users", icon: Users },
  { href: "/account", label: "My Account", icon: UserCog },
];

export function AppShell({
  user,
  clusters,
  activeClusterId,
  scenarios,
  activeScenarioId,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  const [switching, setSwitching] = useState(false);
  const [newPlanOpen, setNewPlanOpen] = useState(false);
  const [newPlanName, setNewPlanName] = useState("");
  const [newPlanDesc, setNewPlanDesc] = useState("");
  const [cloneFromId, setCloneFromId] = useState("");
  const [planError, setPlanError] = useState<string | null>(null);
  const [savingPlan, setSavingPlan] = useState(false);

  const [applyOpen, setApplyOpen] = useState(false);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  const activeCluster =
    clusters.find((c) => c.id === activeClusterId) ?? null;
  const activeScenario =
    scenarios.find((s) => s.id === activeScenarioId) ?? null;

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  async function switchCluster(nextId: number | null) {
    setSwitching(true);
    try {
      const res = await fetch("/api/clusters/active", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clusterId: nextId }),
      });
      if (res.ok) {
        router.refresh();
      }
    } finally {
      setSwitching(false);
    }
  }

  async function switchScenario(nextId: number | null) {
    setSwitching(true);
    try {
      const res = await fetch("/api/scenarios/active", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenarioId: nextId }),
      });
      if (res.ok) {
        if (nextId === null && pathname.startsWith("/sites/-")) {
          router.push("/");
        } else {
          router.refresh();
        }
      }
    } finally {
      setSwitching(false);
    }
  }

  async function handleCreatePlan(e: React.FormEvent) {
    e.preventDefault();
    setSavingPlan(true);
    setPlanError(null);
    try {
      const res = await fetch("/api/scenarios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newPlanName,
          description: newPlanDesc || null,
          cloneFromScenarioId: cloneFromId ? Number(cloneFromId) : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setPlanError(json.error || "Failed to create scenario");
        return;
      }
      const createdId = json.scenario?.id;
      setNewPlanOpen(false);
      setNewPlanName("");
      setNewPlanDesc("");
      setCloneFromId("");
      if (createdId) {
        await switchScenario(createdId);
      } else {
        router.refresh();
      }
    } finally {
      setSavingPlan(false);
    }
  }

  async function handleApplyActiveScenario() {
    if (!activeScenario) return;
    setApplying(true);
    setApplyError(null);
    try {
      const res = await fetch(`/api/scenarios/${activeScenario.id}/apply`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        const conflictText = Array.isArray(json.conflicts)
          ? json.conflicts.map((c: { message: string }) => c.message).join(" ")
          : "";
        setApplyError(
          conflictText
            ? `${json.error}: ${conflictText}`
            : json.error || "Failed to effectuate scenario"
        );
        return;
      }
      setApplyOpen(false);
      if (pathname.startsWith("/sites/-")) {
        router.push("/");
      } else {
        router.refresh();
      }
    } finally {
      setApplying(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50">
      <aside className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 bg-white flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm">
              <Network className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-slate-900">
                Fiber Tracker
              </div>
              <div className="text-[11px] text-slate-500">
                ISP Topology &amp; Splices
              </div>
            </div>
          </Link>
        </div>

        {/* Cluster & Workspace Mode Switchers */}
        <div className="border-b border-slate-200 bg-slate-50/70 px-3 py-3 space-y-3">
          <div className="space-y-1.5">
            <label
              htmlFor="workspace-cluster-select"
              className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500"
            >
              Cluster
            </label>
            <select
              id="workspace-cluster-select"
              disabled={switching}
              value={activeCluster ? String(activeCluster.id) : "all"}
              onChange={(e) => {
                const val = e.target.value;
                void switchCluster(val === "all" ? null : Number(val));
              }}
              className={`w-full rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                activeCluster
                  ? "border-indigo-400 bg-indigo-50 text-indigo-900"
                  : "border-slate-300 bg-white text-slate-800"
              }`}
            >
              <option value="all">All Clusters</option>
              {clusters.map((cl) => (
                <option key={cl.id} value={String(cl.id)}>
                  {cl.name} ({cl.siteCount})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="workspace-scenario-select"
                className="text-[11px] font-semibold uppercase tracking-wider text-slate-500"
              >
                Network State
              </label>
              <button
                type="button"
                onClick={() => {
                  setPlanError(null);
                  setNewPlanOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
              >
                <Plus className="h-3 w-3" />
                New Plan
              </button>
            </div>
            <select
              id="workspace-scenario-select"
              disabled={switching}
              value={activeScenario ? String(activeScenario.id) : "live"}
              onChange={(e) => {
                const val = e.target.value;
                void switchScenario(val === "live" ? null : Number(val));
              }}
              className={`w-full rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                activeScenario
                  ? "border-amber-400 bg-amber-50 text-amber-900"
                  : "border-slate-300 bg-white text-slate-800"
              }`}
            >
              <option value="live">Current Network (Live)</option>
              {scenarios.map((sc) => (
                <option key={sc.id} value={String(sc.id)}>
                  Plan: {sc.name} (+{sc.additionCount} / -{sc.removalCount})
                </option>
              ))}
            </select>
          </div>
        </div>

        <nav
          aria-label="Primary"
          className="flex md:flex-col gap-3 overflow-x-auto p-3 flex-1"
        >
          {[
            { label: "Network", items: NETWORK_NAV_ITEMS },
            { label: "Management", items: MANAGEMENT_NAV_ITEMS },
          ].map((group) => (
            <div key={group.label} className="flex md:flex-col gap-1 shrink-0">
              <div className="hidden md:block px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {group.label}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/"
                    ? pathname === "/" || pathname.startsWith("/sites/")
                    : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? "bg-blue-50 text-blue-700 border border-blue-200"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                    {item.href === "/scenarios" && scenarios.length > 0 ? (
                      <span className="ml-auto rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                        {scenarios.length}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-200 p-3 flex items-center justify-between gap-2">
          <Link
            href="/account"
            aria-label={`My Account (${user.displayName || user.username})`}
            className="min-w-0 flex-1 rounded-lg px-2 py-1 -mx-1 hover:bg-slate-100 transition-colors"
          >
            <div className="truncate text-xs font-semibold text-slate-900">
              {user.displayName || user.username}
            </div>
            <div className="truncate font-mono text-[11px] text-slate-500">
              @{user.username}
              {user.isAdmin ? " · admin" : ""}
            </div>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        {activeScenario ? (
          <div className="border-b border-amber-300 bg-amber-50 px-4 py-2.5 md:px-7">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-200/80 px-2.5 py-0.5 font-bold text-amber-950">
                  <GitBranch className="h-3.5 w-3.5" />
                  Planning Mode
                </span>
                <span className="font-semibold text-slate-900">
                  {activeScenario.name}
                </span>
                <span className="rounded bg-white/80 px-2 py-0.5 font-mono text-[11px] text-slate-700 border border-amber-200">
                  +{activeScenario.additionCount} added · -
                  {activeScenario.removalCount} removed
                </span>
                {activeScenario.conflictCount > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                    <AlertTriangle className="h-3 w-3" />
                    {activeScenario.conflictCount} conflict(s)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                    <CheckCircle2 className="h-3 w-3" />
                    Ready
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/scenarios?id=${activeScenario.id}`}
                  className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-amber-100/60"
                >
                  Inspect &amp; Compare
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setApplyError(null);
                    setApplyOpen(true);
                  }}
                  disabled={activeScenario.conflictCount > 0}
                  className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  Effectuate Plan
                </button>
                <button
                  type="button"
                  disabled={switching}
                  onClick={() => void switchScenario(null)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <X className="h-3 w-3" />
                  Exit to Live
                </button>
              </div>
            </div>
          </div>
        ) : null}

        <main className="flex-1 min-w-0 p-4 md:p-7 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Quick Create Scenario Modal */}
      <ModalDialog
        open={newPlanOpen}
        onClose={() => setNewPlanOpen(false)}
        title="Create Expansion Plan / Scenario"
        subtitle="Changes inside a scenario stay isolated from Current (Live) until you effectuate them."
      >
        <form onSubmit={handleCreatePlan} className="space-y-4">
          {planError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {planError}
            </div>
          ) : null}
          <div>
            <label
              htmlFor="shell-plan-name"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Scenario Name
            </label>
            <input
              id="shell-plan-name"
              type="text"
              required
              value={newPlanName}
              onChange={(e) => setNewPlanName(e.target.value)}
              placeholder="e.g., Swap Site 1-2 to Fiber (Media Converters)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="shell-plan-desc"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Description (optional)
            </label>
            <textarea
              id="shell-plan-desc"
              rows={2}
              value={newPlanDesc}
              onChange={(e) => setNewPlanDesc(e.target.value)}
              placeholder="Notes on equipment, fiber route, or cutover plan..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          {scenarios.length > 0 ? (
            <div>
              <label
                htmlFor="shell-plan-clone"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Start From (optional)
              </label>
              <select
                id="shell-plan-clone"
                value={cloneFromId}
                onChange={(e) => setCloneFromId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Empty plan (Current Live baseline)</option>
                {scenarios.map((sc) => (
                  <option key={sc.id} value={String(sc.id)}>
                    Clone: {sc.name} (+{sc.additionCount} / -{sc.removalCount})
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewPlanOpen(false)}
              className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingPlan}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {savingPlan ? "Creating..." : "Create & Activate"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Quick Effectuate Modal */}
      <ModalDialog
        open={applyOpen}
        onClose={() => setApplyOpen(false)}
        title={`Effectuate "${activeScenario?.name ?? ""}"?`}
        subtitle="This applies all planned removals and additions to Current (Live) in one atomic transaction and removes the scenario."
      >
        <div className="space-y-4">
          {applyError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {applyError}
            </div>
          ) : null}
          {activeScenario ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
              <div>
                Planned additions:{" "}
                <strong className="text-emerald-700">
                  +{activeScenario.additionCount}
                </strong>
              </div>
              <div>
                Planned removals:{" "}
                <strong className="text-red-700">
                  -{activeScenario.removalCount}
                </strong>
              </div>
              <div className="pt-1 text-slate-500">
                Review the full diff on the{" "}
                <Link
                  href={`/scenarios?id=${activeScenario.id}`}
                  onClick={() => setApplyOpen(false)}
                  className="font-semibold text-indigo-700 hover:underline"
                >
                  Expansion Plans
                </Link>{" "}
                page before applying if needed.
              </div>
            </div>
          ) : null}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setApplyOpen(false)}
              className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={applying}
              onClick={() => void handleApplyActiveScenario()}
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
