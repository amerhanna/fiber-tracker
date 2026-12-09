"use client";

import { Plus, Trash2 } from "lucide-react";
import { portTypes } from "@/db/schema";
import { formatPortType } from "@/lib/colors";
import { PORT_COLOR_PRESETS, PortIcon } from "./PortIcon";

export interface PortGroupRow {
  id: string;
  mode: "range" | "names";
  prefix: string;
  start: string;
  end: string;
  names: string;
  portType: (typeof portTypes)[number];
  colorHex?: string;
}

export function createDefaultPortGroups(): PortGroupRow[] {
  return [
    {
      id: "pg-1",
      mode: "range",
      prefix: "port",
      start: "1",
      end: "4",
      names: "",
      portType: "ethernet",
      colorHex: "",
    },
  ];
}

export function portDefsToGroups(
  defs: Array<{
    name: string;
    portType: (typeof portTypes)[number];
    colorHex?: string | null;
  }>
): PortGroupRow[] {
  if (defs.length === 0) return createDefaultPortGroups();
  const byTypeAndColor = new Map<
    string,
    { portType: (typeof portTypes)[number]; colorHex: string; names: string[] }
  >();
  for (const d of defs) {
    const color = d.colorHex ?? "";
    const key = `${d.portType}|${color}`;
    if (!byTypeAndColor.has(key)) {
      byTypeAndColor.set(key, {
        portType: d.portType,
        colorHex: color,
        names: [],
      });
    }
    byTypeAndColor.get(key)!.names.push(d.name);
  }
  return Array.from(byTypeAndColor.values()).map((entry, idx) => ({
    id: `tpl-${idx}-${Date.now()}`,
    mode: "names",
    prefix: "port",
    start: "1",
    end: "1",
    names: entry.names.join(", "),
    portType: entry.portType,
    colorHex: entry.colorHex,
  }));
}

export function expandPortGroups(
  groups: PortGroupRow[]
): Array<{
  name: string;
  portType: (typeof portTypes)[number];
  colorHex?: string | null;
}> {
  const result: Array<{
    name: string;
    portType: (typeof portTypes)[number];
    colorHex?: string | null;
  }> = [];
  const seen = new Set<string>();

  const pushPort = (
    name: string,
    portType: (typeof portTypes)[number],
    colorHex?: string
  ) => {
    const cleanColor = colorHex?.trim() ? colorHex.trim() : null;
    if (portType === "fiber_pair") {
      for (const suffix of ["RX", "TX"]) {
        const pairName = `${name} (${suffix})`;
        if (!seen.has(pairName)) {
          seen.add(pairName);
          result.push({
            name: pairName,
            portType: "direct_fiber",
            colorHex: cleanColor,
          });
        }
      }
      return;
    }
    if (!seen.has(name)) {
      seen.add(name);
      result.push({ name, portType, colorHex: cleanColor });
    }
  };

  for (const g of groups) {
    if (g.mode === "range") {
      const startNum = Number(g.start);
      const endNum = Number(g.end);
      if (
        Number.isInteger(startNum) &&
        Number.isInteger(endNum) &&
        endNum >= startNum &&
        endNum - startNum <= 128
      ) {
        for (let n = startNum; n <= endNum; n++) {
          const name = `${g.prefix.trim()}${n}`;
          if (name) {
            pushPort(name, g.portType, g.colorHex);
          }
        }
      }
    } else {
      const parts = g.names
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
      for (const name of parts) {
        pushPort(name, g.portType, g.colorHex);
      }
    }
  }

  return result;
}

export function PortBuilder({
  groups,
  onChange,
}: {
  groups: PortGroupRow[];
  onChange: (next: PortGroupRow[]) => void;
}) {
  const expanded = expandPortGroups(groups);

  function addGroup(preset?: Partial<PortGroupRow>) {
    onChange([
      ...groups,
      {
        id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        mode: preset?.mode ?? "names",
        prefix: preset?.prefix ?? "sfp",
        start: preset?.start ?? "1",
        end: preset?.end ?? "2",
        names: preset?.names ?? "",
        portType: preset?.portType ?? "sfp",
      },
    ]);
  }

  function updateGroup(id: string, patch: Partial<PortGroupRow>) {
    onChange(groups.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }

  function removeGroup(id: string) {
    if (groups.length <= 1) return;
    onChange(groups.filter((g) => g.id !== id));
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-800">
          Ports ({expanded.length})
        </span>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() =>
              addGroup({
                mode: "range",
                prefix: "port",
                start: "1",
                end: "4",
                portType: "ethernet",
              })
            }
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
          >
            <Plus className="h-3 w-3" /> Eth Range
          </button>
          <button
            type="button"
            onClick={() =>
              addGroup({
                mode: "names",
                names: "wan, trunk",
                portType: "ethernet",
              })
            }
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
          >
            <Plus className="h-3 w-3" /> Named (wan/trunk)
          </button>
          <button
            type="button"
            onClick={() =>
              addGroup({
                mode: "range",
                prefix: "sfp",
                start: "1",
                end: "2",
                portType: "sfp",
              })
            }
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
          >
            <Plus className="h-3 w-3" /> SFP Ports
          </button>
          <button
            type="button"
            onClick={() =>
              addGroup({
                mode: "names",
                names: "fiber1",
                portType: "direct_fiber",
              })
            }
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
          >
            <Plus className="h-3 w-3" /> Direct Fiber
          </button>
          <button
            type="button"
            onClick={() =>
              addGroup({
                mode: "names",
                names: "uplink",
                portType: "fiber_pair",
              })
            }
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
          >
            <Plus className="h-3 w-3" /> Fiber Pair (RX/TX)
          </button>
        </div>
      </div>

      <div className="space-y-2">
        {groups.map((g, idx) => (
          <div
            key={g.id}
            className="rounded-md border border-slate-200 bg-white p-2.5 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3 text-[11px] font-medium text-slate-700">
                <label className="inline-flex items-center gap-1">
                  <input
                    type="radio"
                    name={`pg-mode-${g.id}`}
                    checked={g.mode === "range"}
                    onChange={() => updateGroup(g.id, { mode: "range" })}
                  />
                  Range
                </label>
                <label className="inline-flex items-center gap-1">
                  <input
                    type="radio"
                    name={`pg-mode-${g.id}`}
                    checked={g.mode === "names"}
                    onChange={() => updateGroup(g.id, { mode: "names" })}
                  />
                  Named list
                </label>
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor={`pg-type-${g.id}`} className="sr-only">
                  Port type for group {idx + 1}
                </label>
                <select
                  id={`pg-type-${g.id}`}
                  value={g.portType}
                  onChange={(e) =>
                    updateGroup(g.id, {
                      portType: e.target.value as (typeof portTypes)[number],
                    })
                  }
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                >
                  {portTypes.map((pt) => (
                    <option key={pt} value={pt}>
                      {formatPortType(pt)}
                    </option>
                  ))}
                </select>
                <label htmlFor={`pg-color-${g.id}`} className="sr-only">
                  Port color for group {idx + 1}
                </label>
                <select
                  id={`pg-color-${g.id}`}
                  value={g.colorHex ?? ""}
                  onChange={(e) =>
                    updateGroup(g.id, { colorHex: e.target.value })
                  }
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                >
                  {PORT_COLOR_PRESETS.map((c) => (
                    <option key={c.label} value={c.hex}>
                      {c.hex ? `Color: ${c.label}` : "Color: Default"}
                    </option>
                  ))}
                </select>
                {groups.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => removeGroup(g.id)}
                    aria-label={`Remove port group ${idx + 1}`}
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            </div>

            {g.mode === "range" ? (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label
                    htmlFor={`pg-prefix-${g.id}`}
                    className="block text-[11px] text-slate-500 mb-0.5"
                  >
                    Prefix
                  </label>
                  <input
                    id={`pg-prefix-${g.id}`}
                    value={g.prefix}
                    onChange={(e) =>
                      updateGroup(g.id, { prefix: e.target.value })
                    }
                    placeholder="port"
                    className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`pg-start-${g.id}`}
                    className="block text-[11px] text-slate-500 mb-0.5"
                  >
                    Start
                  </label>
                  <input
                    id={`pg-start-${g.id}`}
                    type="number"
                    value={g.start}
                    onChange={(e) =>
                      updateGroup(g.id, { start: e.target.value })
                    }
                    className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`pg-end-${g.id}`}
                    className="block text-[11px] text-slate-500 mb-0.5"
                  >
                    End
                  </label>
                  <input
                    id={`pg-end-${g.id}`}
                    type="number"
                    value={g.end}
                    onChange={(e) => updateGroup(g.id, { end: e.target.value })}
                    className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label
                  htmlFor={`pg-names-${g.id}`}
                  className="block text-[11px] text-slate-500 mb-0.5"
                >
                  Port names (comma-separated)
                </label>
                <input
                  id={`pg-names-${g.id}`}
                  value={g.names}
                  onChange={(e) => updateGroup(g.id, { names: e.target.value })}
                  placeholder="e.g. wan, trunk, fiber1"
                  className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                />
              </div>
            )}

            {g.portType === "fiber_pair" ? (
              <p className="text-[11px] text-slate-500">
                Each entry expands into two direct fiber ports: <span className="font-mono">(RX)</span> and <span className="font-mono">(TX)</span>.
              </p>
            ) : null}
          </div>
        ))}
      </div>

      {expanded.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {expanded.slice(0, 16).map((p) => (
            <span
              key={p.name}
              className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[10px] text-slate-700"
            >
              <PortIcon portType={p.portType} colorHex={p.colorHex} size="sm" />
              <span>{p.name}</span>
            </span>
          ))}
          {expanded.length > 16 ? (
            <span className="text-[11px] text-slate-500">
              +{expanded.length - 16} more
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
