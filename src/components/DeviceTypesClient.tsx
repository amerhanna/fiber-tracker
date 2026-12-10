"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Layers, Pencil, Plus, Trash2 } from "lucide-react";
import { equipmentTypes, TemplatePortDef } from "@/db/schema";
import { formatEquipmentType } from "@/lib/colors";
import { PortIcon } from "./PortIcon";
import { ModalDialog } from "./ModalDialog";
import {
  createDefaultPortGroups,
  expandPortGroups,
  PortBuilder,
  portDefsToGroups,
  PortGroupRow,
} from "./PortBuilder";

export interface EquipmentTemplateRow {
  id: number;
  name: string;
  type: string;
  model: string | null;
  addressable: boolean;
  defaultPorts: TemplatePortDef[];
  notes: string | null;
}

export function DeviceTypesClient({
  initialTemplates,
}: {
  initialTemplates: EquipmentTemplateRow[];
}) {
  const router = useRouter();
  const [templates, setTemplates] = useState(initialTemplates);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EquipmentTemplateRow | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<(typeof equipmentTypes)[number]>("ont");
  const [model, setModel] = useState("");
  const [addressable, setAddressable] = useState(true);
  const [notes, setNotes] = useState("");
  const [portGroups, setPortGroups] = useState<PortGroupRow[]>(() =>
    createDefaultPortGroups()
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function refresh() {
    const res = await fetch("/api/equipment-templates");
    if (res.ok) {
      const json = await res.json();
      setTemplates(json.templates);
      router.refresh();
    }
  }

  function openCreate() {
    setEditing(null);
    setName("");
    setType("ont");
    setModel("");
    setAddressable(true);
    setNotes("");
    setPortGroups([
      {
        id: `dt-${Date.now()}`,
        mode: "names",
        prefix: "port",
        start: "1",
        end: "1",
        names: "fiber1",
        portType: "direct_fiber",
        colorHex: "#16a34a",
      },
      {
        id: `dt2-${Date.now()}`,
        mode: "names",
        prefix: "port",
        start: "1",
        end: "1",
        names: "eth1",
        portType: "ethernet",
        colorHex: "#eab308",
      },
    ]);
    setError(null);
    setModalOpen(true);
  }

  function openEdit(tpl: EquipmentTemplateRow) {
    setEditing(tpl);
    setName(tpl.name);
    setType(tpl.type as (typeof equipmentTypes)[number]);
    setModel(tpl.model ?? "");
    setAddressable(tpl.addressable);
    setNotes(tpl.notes ?? "");
    setPortGroups(portDefsToGroups(tpl.defaultPorts));
    setError(null);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const defaultPorts = expandPortGroups(portGroups);
    if (defaultPorts.length === 0) {
      setError("Define at least one default port for this device type.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const url = editing
        ? `/api/equipment-templates/${editing.id}`
        : "/api/equipment-templates";
      const method = editing ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          type,
          model: model || null,
          addressable,
          notes: notes || null,
          defaultPorts,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save device type");
        return;
      }
      setModalOpen(false);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(tpl: EquipmentTemplateRow) {
    if (!confirm(`Delete device type "${tpl.name}"?`)) return;
    const res = await fetch(`/api/equipment-templates/${tpl.id}`, {
      method: "DELETE",
    });
    if (res.ok) await refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Device Types &amp; Templates
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Define reusable device models (ONU, TP-Link routers, splitters, switches) with preset ports so adding equipment takes one click.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" /> New Device Type
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {templates.map((tpl) => (
          <div
            key={tpl.id}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Layers className="h-4 w-4 text-blue-600" />
                  <h2 className="text-sm font-bold text-slate-900">{tpl.name}</h2>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    {formatEquipmentType(tpl.type)}
                  </span>
                  {tpl.model ? (
                    <span className="font-mono text-xs text-slate-500">
                      {tpl.model}
                    </span>
                  ) : null}
                  {tpl.addressable ? (
                    <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                      Addressable
                    </span>
                  ) : (
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                      Non-addressable
                    </span>
                  )}
                </div>
                {tpl.notes ? (
                  <p className="mt-1 text-xs text-slate-500">{tpl.notes}</p>
                ) : null}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => openEdit(tpl)}
                  aria-label={`Edit device type ${tpl.name}`}
                  className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(tpl)}
                  aria-label={`Delete device type ${tpl.name}`}
                  className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {tpl.defaultPorts.map((p) => (
                <div
                  key={p.name}
                  className="flex min-w-[74px] flex-col items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-center font-mono text-[11px] font-semibold text-slate-800"
                >
                  <PortIcon
                    portType={p.portType}
                    colorHex={p.colorHex}
                    size="sm"
                  />
                  <span>{p.name}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing ? `Edit Device Type: ${editing.name}` : "New Device Type"
        }
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {error ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
              {error}
            </p>
          ) : null}
          <div>
            <label
              htmlFor="dt-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Device Type Name
            </label>
            <input
              id="dt-name"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. D-Link ONU or TP-Link TL-WR841N"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="dt-type"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Category / Role
              </label>
              <select
                id="dt-type"
                value={type}
                onChange={(e) =>
                  setType(e.target.value as (typeof equipmentTypes)[number])
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {equipmentTypes.map((t) => (
                  <option key={t} value={t}>
                    {formatEquipmentType(t)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="dt-model"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Model (optional)
              </label>
              <input
                id="dt-model"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="dlink-onu / TL-WR841N"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <label
            htmlFor="dt-addressable"
            className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 cursor-pointer"
          >
            <input
              id="dt-addressable"
              type="checkbox"
              checked={addressable}
              onChange={(e) => setAddressable(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span className="text-xs">
              <span className="block font-medium text-slate-800">
                Addressable device (IP &amp; MAC address)
              </span>
              <span className="block text-slate-500">
                Enable for managed devices (switches, routers, ONUs, OLTs). Leave unchecked for passive or blind devices (splitters, unmanaged media converters).
              </span>
            </span>
          </label>

          <div>
            <label
              htmlFor="dt-notes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Notes (optional)
            </label>
            <input
              id="dt-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <PortBuilder groups={portGroups} onChange={setPortGroups} />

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
              {saving
                ? "Saving..."
                : editing
                ? "Save Changes"
                : "Create Device Type"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
