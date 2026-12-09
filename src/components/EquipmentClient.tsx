"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { equipmentTypes, portTypes } from "@/db/schema";
import { formatEquipmentType, formatPortType } from "@/lib/colors";
import type { EquipmentTemplateRow } from "./DeviceTypesClient";
import { ModalDialog } from "./ModalDialog";
import {
  createDefaultPortGroups,
  expandPortGroups,
  PortBuilder,
  portDefsToGroups,
  PortGroupRow,
} from "./PortBuilder";

interface EquipmentRow {
  id: number;
  siteId: number;
  siteName: string;
  name: string;
  type: string;
  model: string | null;
  notes?: string | null;
  ports: Array<{ id: number; name: string; portType: string }>;
}

export function EquipmentClient({
  initialEquipment,
  sites,
  templates,
}: {
  initialEquipment: EquipmentRow[];
  sites: Array<{ id: number; name: string }>;
  templates: EquipmentTemplateRow[];
}) {
  const router = useRouter();
  const [items, setItems] = useState(initialEquipment);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EquipmentRow | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [siteId, setSiteId] = useState(String(sites[0]?.id ?? ""));
  const [name, setName] = useState("");
  const [type, setType] = useState<(typeof equipmentTypes)[number]>("switch");
  const [model, setModel] = useState("");
  const [notes, setNotes] = useState("");
  const [portGroups, setPortGroups] = useState<PortGroupRow[]>(() =>
    createDefaultPortGroups()
  );
  const [addPortName, setAddPortName] = useState("");
  const [addPortType, setAddPortType] =
    useState<(typeof portTypes)[number]>("ethernet");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function refresh(keepEditingId?: number) {
    const res = await fetch("/api/equipment");
    if (res.ok) {
      const json = await res.json();
      setItems(json.equipment);
      if (keepEditingId) {
        const found = (json.equipment as EquipmentRow[]).find(
          (e) => e.id === keepEditingId
        );
        if (found) setEditing(found);
      }
      router.refresh();
    }
  }

  function openCreate() {
    setEditing(null);
    setSelectedTemplateId("");
    setSiteId(String(sites[0]?.id ?? ""));
    setName("");
    setType("switch");
    setModel("");
    setNotes("");
    setPortGroups(createDefaultPortGroups());
    setError(null);
    setModalOpen(true);
  }

  function applyTemplate(tplIdStr: string) {
    setSelectedTemplateId(tplIdStr);
    const tpl = templates.find((t) => String(t.id) === tplIdStr);
    if (!tpl) return;
    setType(tpl.type as (typeof equipmentTypes)[number]);
    setModel(tpl.model ?? "");
    setPortGroups(portDefsToGroups(tpl.defaultPorts));
  }

  function openEdit(eq: EquipmentRow) {
    setEditing(eq);
    setSiteId(String(eq.siteId));
    setName(eq.name);
    setType(eq.type as (typeof equipmentTypes)[number]);
    setModel(eq.model ?? "");
    setNotes(eq.notes ?? "");
    setAddPortName("");
    setAddPortType("ethernet");
    setError(null);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        const res = await fetch(`/api/equipment/${editing.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            siteId: Number(siteId),
            name,
            type,
            model: model || null,
            notes: notes || null,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Failed to update equipment");
          return;
        }
        setModalOpen(false);
        setEditing(null);
        await refresh();
        return;
      }

      const ports = expandPortGroups(portGroups);
      const res = await fetch("/api/equipment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteId: Number(siteId),
          name,
          type,
          model: model || null,
          notes: notes || null,
          ports,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to create equipment");
        return;
      }
      setModalOpen(false);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleAddPortToEditing() {
    if (!editing || !addPortName.trim()) return;
    setError(null);
    const portsToCreate =
      addPortType === "fiber_pair"
        ? [
            { name: `${addPortName.trim()} (RX)`, portType: "direct_fiber" },
            { name: `${addPortName.trim()} (TX)`, portType: "direct_fiber" },
          ]
        : [{ name: addPortName.trim(), portType: addPortType }];

    const res = await fetch(`/api/equipment/${editing.id}/ports`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ports: portsToCreate }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to add port");
      return;
    }
    setAddPortName("");
    await refresh(editing.id);
  }

  async function handleUpdatePort(
    portId: number,
    patch: { name?: string; portType?: string }
  ) {
    if (!editing) return;
    setError(null);
    const res = await fetch(`/api/ports/${portId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to update port");
      return;
    }
    await refresh(editing.id);
  }

  async function handleDeletePort(portId: number) {
    if (!editing) return;
    const res = await fetch(`/api/ports/${portId}`, { method: "DELETE" });
    if (res.ok) await refresh(editing.id);
  }

  async function handleDelete(item: EquipmentRow) {
    if (!confirm(`Delete "${item.name}" and all its ports?`)) return;
    const res = await fetch(`/api/equipment/${item.id}`, { method: "DELETE" });
    if (res.ok) await refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Equipment &amp; Ports
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            All switches, media converters, routers, OLTs, and consumer devices across sites.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" /> New Equipment
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Network equipment inventory</caption>
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">
                Name
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Site
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Type
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Ports
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((eq) => (
              <tr key={eq.id}>
                <th scope="row" className="px-4 py-3 font-mono font-bold text-slate-900">
                  {eq.name}
                  {eq.model ? (
                    <div className="text-[11px] font-sans font-normal text-slate-500">
                      {eq.model}
                    </div>
                  ) : null}
                </th>
                <td className="px-4 py-3 text-xs">
                  <Link
                    href={`/sites/${eq.siteId}`}
                    className="font-medium text-blue-600 hover:underline"
                  >
                    {eq.siteName}
                  </Link>
                </td>
                <td className="px-4 py-3 text-xs uppercase text-slate-600">
                  {formatEquipmentType(eq.type)}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    {eq.ports.map((p) => (
                      <span
                        key={p.id}
                        className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700"
                      >
                        {p.name}{" "}
                        <span className="text-slate-400">
                          ({formatPortType(p.portType)})
                        </span>
                      </span>
                    ))}
                  </div>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(eq)}
                      aria-label={`Edit ${eq.name}`}
                      className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(eq)}
                      aria-label={`Delete ${eq.name}`}
                      className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Equipment: ${editing.name}` : "Add Equipment"}
        maxWidthClass="max-w-xl"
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
                htmlFor="geq-template"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Device Type / Template (optional)
              </label>
              <select
                id="geq-template"
                value={selectedTemplateId}
                onChange={(e) => applyTemplate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
              >
                <option value="">-- Custom ports --</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({formatEquipmentType(t.type)}
                    {t.model ? ` · ${t.model}` : ""} · {t.defaultPorts.length}{" "}
                    ports)
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div>
            <label
              htmlFor="geq-site"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Site
            </label>
            <select
              id="geq-site"
              value={siteId}
              onChange={(e) => setSiteId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="geq-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Name
              </label>
              <input
                id="geq-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="geq-type"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Type
              </label>
              <select
                id="geq-type"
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
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="geq-model"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Model (optional)
              </label>
              <input
                id="geq-model"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="geq-notes"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Notes (optional)
              </label>
              <input
                id="geq-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {!editing ? (
            <PortBuilder groups={portGroups} onChange={setPortGroups} />
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2.5">
              <div className="text-xs font-semibold text-slate-800">
                Existing Ports ({editing.ports.length})
              </div>
              <div className="max-h-48 overflow-y-auto space-y-1.5">
                {editing.ports.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center gap-2 rounded border border-slate-200 bg-white px-2 py-1.5"
                  >
                    <input
                      aria-label={`Port name ${p.name}`}
                      defaultValue={p.name}
                      onBlur={(e) => {
                        const val = e.target.value.trim();
                        if (val && val !== p.name) {
                          handleUpdatePort(p.id, { name: val });
                        }
                      }}
                      className="flex-1 rounded border border-slate-200 px-2 py-1 font-mono text-xs"
                    />
                    <select
                      aria-label={`Port type for ${p.name}`}
                      value={p.portType}
                      onChange={(e) =>
                        handleUpdatePort(p.id, { portType: e.target.value })
                      }
                      className="rounded border border-slate-200 px-2 py-1 text-xs"
                    >
                      {portTypes.map((pt) => (
                        <option key={pt} value={pt}>
                          {formatPortType(pt)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleDeletePort(p.id)}
                      aria-label={`Delete port ${p.name}`}
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 pt-1 border-t border-slate-200">
                <input
                  type="text"
                  value={addPortName}
                  onChange={(e) => setAddPortName(e.target.value)}
                  placeholder="Add port (e.g. wan, sfp1)"
                  className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                />
                <select
                  value={addPortType}
                  onChange={(e) =>
                    setAddPortType(e.target.value as (typeof portTypes)[number])
                  }
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                >
                  {portTypes.map((pt) => (
                    <option key={pt} value={pt}>
                      {formatPortType(pt)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddPortToEditing}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  + Add
                </button>
              </div>
            </div>
          )}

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
              {saving ? "Saving..." : editing ? "Save Changes" : "Create Equipment"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
