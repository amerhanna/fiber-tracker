"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Cpu, Pencil, Plus, Radio, Route, Search, Trash2 } from "lucide-react";
import { equipmentTypes, portTypes } from "@/db/schema";
import { formatEquipmentType, formatPortType } from "@/lib/colors";
import { suggestNextEquipmentName } from "@/lib/naming";
import type { PortConnectionDetail } from "@/lib/topology-db";
import type { EquipmentTemplateRow } from "./DeviceTypesClient";
import { ModalDialog } from "./ModalDialog";
import {
  createDefaultPortGroups,
  expandPortGroups,
  PortBuilder,
  portDefsToGroups,
  PortGroupRow,
} from "./PortBuilder";
import { PortColorSelect, PortIcon } from "./PortIcon";
import {
  PendingNewDeviceType,
  SaveDeviceTypeModal,
} from "./SaveDeviceTypeModal";
import { TraceModal } from "./TraceModal";
import {
  EMPTY_WIRELESS_CONFIG,
  WirelessConfigFields,
  WirelessConfigValues,
} from "./WirelessConfigFields";

interface EquipmentPortRow {
  id: number;
  name: string;
  portType: string;
  colorHex: string | null;
  changeStatus?: "added";
  connection: PortConnectionDetail | null;
}

interface EquipmentRow {
  id: number;
  siteId: number;
  siteName: string;
  name: string;
  type: string;
  model: string | null;
  addressable: boolean;
  ipAddress: string | null;
  subnetMask?: string | null;
  gateway?: string | null;
  macAddress: string | null;
  antennaPower?: string | null;
  wirelessMode?: string | null;
  ssid?: string | null;
  encryption?: string | null;
  frequency?: string | null;
  channelWidth?: string | null;
  countryCode?: string | null;
  notes?: string | null;
  changeStatus?: "added";
  ports: EquipmentPortRow[];
}

export function EquipmentClient({
  initialEquipment,
  sites,
  templates,
  initialHighlightEqId = null,
  isPlanningMode = false,
}: {
  initialEquipment: EquipmentRow[];
  sites: Array<{ id: number; name: string }>;
  templates: EquipmentTemplateRow[];
  initialHighlightEqId?: number | null;
  isPlanningMode?: boolean;
}) {
  const router = useRouter();
  const [items, setItems] = useState(initialEquipment);
  const [templateList, setTemplateList] = useState(templates);
  const [pendingNewType, setPendingNewType] =
    useState<PendingNewDeviceType | null>(null);
  const [query, setQuery] = useState("");
  const [traceTarget, setTraceTarget] = useState<{
    type: "port";
    id: number;
    label: string;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EquipmentRow | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [siteId, setSiteId] = useState(String(sites[0]?.id ?? ""));
  const [name, setName] = useState("");
  const [nameManuallyEdited, setNameManuallyEdited] = useState(false);
  const [type, setType] = useState<(typeof equipmentTypes)[number]>("switch");
  const [model, setModel] = useState("");
  const [addressable, setAddressable] = useState(false);
  const [netWireless, setNetWireless] = useState<WirelessConfigValues>(
    EMPTY_WIRELESS_CONFIG
  );
  const [notes, setNotes] = useState("");
  const [portGroups, setPortGroups] = useState<PortGroupRow[]>(() =>
    createDefaultPortGroups()
  );
  const [addPortName, setAddPortName] = useState("");
  const [addPortType, setAddPortType] =
    useState<(typeof portTypes)[number]>("ethernet");
  const [addPortColorHex, setAddPortColorHex] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!initialHighlightEqId) return;
    const el = document.getElementById(`equipment-card-${initialHighlightEqId}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [initialHighlightEqId]);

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

  async function refreshTemplates() {
    const res = await fetch("/api/equipment-templates");
    if (res.ok) {
      const json = await res.json();
      setTemplateList(json.templates);
      router.refresh();
    }
  }

  function suggestNameFor(
    eqType: (typeof equipmentTypes)[number],
    targetSiteIdStr: string
  ) {
    const targetSiteId = Number(targetSiteIdStr);
    const existingNames = items
      .filter((e) => e.siteId === targetSiteId)
      .map((e) => e.name);
    return suggestNextEquipmentName(eqType, existingNames);
  }

  function selectFirstForRole(
    nextType: (typeof equipmentTypes)[number],
    targetSiteIdStr: string
  ) {
    const first = templateList.find((t) => t.type === nextType);
    if (first) {
      setSelectedTemplateId(String(first.id));
      setModel(first.model ?? "");
      const nextAddr = first.addressable || nextType === "wireless_radio";
      setAddressable(nextAddr);
      if (!nextAddr) setNetWireless(EMPTY_WIRELESS_CONFIG);
      setPortGroups(portDefsToGroups(first.defaultPorts));
    } else {
      setSelectedTemplateId("");
      setModel("");
      const isWireless = nextType === "wireless_radio";
      setAddressable(isWireless);
      if (!isWireless) setNetWireless(EMPTY_WIRELESS_CONFIG);
      setPortGroups(createDefaultPortGroups());
    }
    setName(suggestNameFor(nextType, targetSiteIdStr));
    setNameManuallyEdited(false);
  }

  function openCreate() {
    const defaultSiteId = String(sites[0]?.id ?? "");
    const defaultType: (typeof equipmentTypes)[number] = "switch";
    setEditing(null);
    setSiteId(defaultSiteId);
    setType(defaultType);
    setNotes("");
    setNetWireless(EMPTY_WIRELESS_CONFIG);
    selectFirstForRole(defaultType, defaultSiteId);
    setError(null);
    setModalOpen(true);
  }

  function handleRoleChange(nextType: (typeof equipmentTypes)[number]) {
    setType(nextType);
    if (!editing) {
      selectFirstForRole(nextType, siteId);
    } else {
      const isWireless = nextType === "wireless_radio";
      setAddressable(isWireless);
      if (!isWireless) setNetWireless(EMPTY_WIRELESS_CONFIG);
    }
  }

  function handleSiteChange(nextSiteIdStr: string) {
    setSiteId(nextSiteIdStr);
    if (!editing && !nameManuallyEdited) {
      setName(suggestNameFor(type, nextSiteIdStr));
    }
  }

  function applyTemplate(tplIdStr: string) {
    setSelectedTemplateId(tplIdStr);
    const tpl = templateList.find((t) => String(t.id) === tplIdStr);
    if (!tpl) {
      // Preserve model, addressable, and portGroups from the previously selected Device
      // so the user can pick the closest Device and then choose "Other" to customize it.
      setName(suggestNameFor(type, siteId));
      setNameManuallyEdited(false);
      return;
    }
    const tplType = tpl.type as (typeof equipmentTypes)[number];
    setType(tplType);
    setName(suggestNameFor(tplType, siteId));
    setNameManuallyEdited(false);
    setModel(tpl.model ?? "");
    const nextAddr = tpl.addressable || tpl.type === "wireless_radio";
    setAddressable(nextAddr);
    if (!nextAddr) {
      setNetWireless(EMPTY_WIRELESS_CONFIG);
    }
    setPortGroups(portDefsToGroups(tpl.defaultPorts));
  }

  function openEdit(eq: EquipmentRow) {
    setEditing(eq);
    setSiteId(String(eq.siteId));
    setName(eq.name);
    setType(eq.type as (typeof equipmentTypes)[number]);
    setModel(eq.model ?? "");
    setAddressable(eq.addressable || eq.type === "wireless_radio");
    setNetWireless({
      ipAddress: eq.ipAddress ?? "",
      subnetMask: eq.subnetMask ?? "",
      gateway: eq.gateway ?? "",
      macAddress: eq.macAddress ?? "",
      antennaPower: eq.antennaPower ?? "",
      wirelessMode: eq.wirelessMode ?? "bridge",
      ssid: eq.ssid ?? "",
      encryption: eq.encryption ?? "WPA2-AES",
      frequency: eq.frequency ?? "",
      channelWidth: eq.channelWidth ?? "40 MHz",
      countryCode: eq.countryCode ?? "",
    });
    setNotes(eq.notes ?? "");
    setAddPortName("");
    setAddPortType("ethernet");
    setAddPortColorHex("");
    setError(null);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const hasNet = addressable || type === "wireless_radio";
      const isWireless = type === "wireless_radio";
      const netPayload = {
        ipAddress: hasNet ? netWireless.ipAddress || null : null,
        subnetMask: hasNet ? netWireless.subnetMask || null : null,
        gateway: hasNet ? netWireless.gateway || null : null,
        macAddress: hasNet ? netWireless.macAddress || null : null,
        antennaPower: isWireless ? netWireless.antennaPower || null : null,
        wirelessMode: isWireless ? netWireless.wirelessMode || null : null,
        ssid: isWireless ? netWireless.ssid || null : null,
        encryption: isWireless ? netWireless.encryption || null : null,
        frequency: isWireless ? netWireless.frequency || null : null,
        channelWidth: isWireless ? netWireless.channelWidth || null : null,
        countryCode: isWireless ? netWireless.countryCode || null : null,
      };
      if (editing) {
        const res = await fetch(`/api/equipment/${editing.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            siteId: Number(siteId),
            name,
            type,
            model: model || null,
            ...netPayload,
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
          addressable: hasNet,
          ...netPayload,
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
      if (selectedTemplateId === "" && ports.length > 0) {
        setPendingNewType({
          suggestedName: model.trim() || name.trim(),
          type,
          model: model.trim() || null,
          addressable: hasNet,
          defaultPorts: ports.map((p) => ({
            name: p.name,
            portType: p.portType,
            colorHex: p.colorHex ?? null,
          })),
          notes: notes.trim() || null,
        });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleAddPortToEditing() {
    if (!editing || !addPortName.trim()) return;
    setError(null);
    const cleanColor = addPortColorHex || null;
    const portsToCreate =
      addPortType === "fiber_pair"
        ? [
            {
              name: `${addPortName.trim()} (RX)`,
              portType: "direct_fiber",
              colorHex: cleanColor,
            },
            {
              name: `${addPortName.trim()} (TX)`,
              portType: "direct_fiber",
              colorHex: cleanColor,
            },
          ]
        : [
            {
              name: addPortName.trim(),
              portType: addPortType,
              colorHex: cleanColor,
            },
          ];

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
    patch: { name?: string; portType?: string; colorHex?: string | null }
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

  const filteredItems = items.filter((eq) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      eq.name.toLowerCase().includes(q) ||
      eq.siteName.toLowerCase().includes(q) ||
      (eq.model ?? "").toLowerCase().includes(q) ||
      (eq.ipAddress ?? "").toLowerCase().includes(q) ||
      (eq.macAddress ?? "").toLowerCase().includes(q) ||
      eq.ports.some(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.connection?.summary ?? "").toLowerCase().includes(q)
      )
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Equipment &amp; Ports
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Visual port faceplates across sites. Click any connected port to trace its end-to-end path.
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

      <div className="flex items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <label htmlFor="eq-search" className="sr-only">
            Filter equipment
          </label>
          <input
            id="eq-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by equipment, site, port, or cable..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <span className="text-xs text-slate-500">
          {filteredItems.length} device{filteredItems.length === 1 ? "" : "s"}
        </span>
      </div>

      {filteredItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No equipment matches your filter.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredItems.map((eq) => {
            const isHighlighted = initialHighlightEqId === eq.id;
            return (
              <div
                key={eq.id}
                id={`equipment-card-${eq.id}`}
                className={`rounded-xl border bg-white p-4 shadow-xs transition ${
                  isHighlighted
                    ? "border-blue-500 ring-2 ring-blue-300"
                    : "border-slate-200"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    {eq.type === "wireless_radio" ? (
                      <Radio className="h-4 w-4 text-violet-600" />
                    ) : (
                      <Cpu className="h-4 w-4 text-blue-600" />
                    )}
                    <span className="font-mono text-sm font-bold text-slate-900">
                      {eq.name}
                    </span>
                    {eq.changeStatus === "added" ? (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        Planned
                      </span>
                    ) : null}
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium uppercase text-slate-600">
                      {formatEquipmentType(eq.type)}
                    </span>
                    {eq.model ? (
                      <span className="text-xs text-slate-500">({eq.model})</span>
                    ) : null}
                    {eq.ipAddress ? (
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                        IP: {eq.ipAddress}
                        {eq.subnetMask ? ` / ${eq.subnetMask}` : ""}
                      </span>
                    ) : null}
                    {eq.gateway ? (
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                        GW: {eq.gateway}
                      </span>
                    ) : null}
                    {eq.macAddress ? (
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                        MAC: {eq.macAddress}
                      </span>
                    ) : null}
                    {eq.type === "wireless_radio" && eq.ssid ? (
                      <span className="rounded bg-violet-100 px-2 py-0.5 font-mono text-[11px] font-medium text-violet-800">
                        SSID: {eq.ssid}
                      </span>
                    ) : null}
                    {eq.type === "wireless_radio" && (eq.frequency || eq.channelWidth) ? (
                      <span className="rounded bg-violet-50 px-2 py-0.5 font-mono text-[11px] text-violet-700">
                        {[eq.frequency, eq.channelWidth, eq.antennaPower]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    ) : null}
                    {eq.type === "wireless_radio" && eq.wirelessMode ? (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                        {eq.wirelessMode}
                        {eq.encryption ? ` · ${eq.encryption}` : ""}
                        {eq.countryCode ? ` · ${eq.countryCode}` : ""}
                      </span>
                    ) : null}
                    <Link
                      href={`/sites/${eq.siteId}`}
                      className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      @ {eq.siteName}
                    </Link>
                  </div>
                  <div className="flex items-center gap-1">
                    {!isPlanningMode || eq.id < 0 ? (
                      <button
                        type="button"
                        onClick={() => openEdit(eq)}
                        aria-label={`Edit ${eq.name}`}
                        className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => handleDelete(eq)}
                      aria-label={`Delete ${eq.name}`}
                      className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Visual Faceplate Port Strip */}
                <div className="mt-3 flex flex-wrap gap-3">
                  {eq.ports.map((p) => {
                    const conn = p.connection;
                    const isConnected = Boolean(conn);
                    const dotColor =
                      conn?.strand?.splicedToColorHex ?? conn?.strand?.colorHex;
                    const tileContent = (
                      <>
                        <PortIcon
                          portType={p.portType}
                          colorHex={p.colorHex}
                          connected={isConnected}
                        />
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {p.name}
                        </span>
                        {conn ? (
                          <span className="inline-flex max-w-[180px] items-center gap-1 text-[11px] font-medium text-emerald-700">
                            {dotColor ? (
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-400"
                                style={{ backgroundColor: dotColor }}
                              />
                            ) : (
                              <Route className="h-3 w-3 shrink-0 text-blue-600" />
                            )}
                            <span className="truncate">{conn.summary}</span>
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            Free
                          </span>
                        )}
                      </>
                    );

                    return isConnected ? (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          setTraceTarget({
                            type: "port",
                            id: p.id,
                            label: `${eq.name} : ${p.name}`,
                          })
                        }
                        title={`Click to trace ${eq.name} : ${p.name}`}
                        className="flex min-w-[116px] flex-col items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-center transition hover:border-blue-400 hover:bg-blue-50/70 hover:shadow-2xs cursor-pointer"
                      >
                        {tileContent}
                      </button>
                    ) : (
                      <div
                        key={p.id}
                        className="flex min-w-[116px] flex-col items-center gap-1 rounded-lg border border-dashed border-slate-200 bg-white px-3 py-2.5 text-center"
                      >
                        {tileContent}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <TraceModal target={traceTarget} onClose={() => setTraceTarget(null)} />

      <SaveDeviceTypeModal
        pending={pendingNewType}
        onClose={() => setPendingNewType(null)}
        onSaved={refreshTemplates}
      />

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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="geq-type"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Category / Role
              </label>
              <select
                id="geq-type"
                value={type}
                onChange={(e) =>
                  handleRoleChange(e.target.value as (typeof equipmentTypes)[number])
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
            {!editing ? (
              <div>
                <label
                  htmlFor="geq-template"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Device
                </label>
                <select
                  id="geq-template"
                  value={selectedTemplateId}
                  onChange={(e) => applyTemplate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
                >
                  {templateList
                    .filter((t) => t.type === type)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                        {t.model ? ` (${t.model})` : ""} · {t.defaultPorts.length}p
                      </option>
                    ))}
                  <option value="">Other (Custom)</option>
                </select>
              </div>
            ) : (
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
                  onChange={(e) => handleSiteChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {!editing ? (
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
                onChange={(e) => handleSiteChange(e.target.value)}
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
                onChange={(e) => {
                  setName(e.target.value);
                  setNameManuallyEdited(true);
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="geq-model"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Model {!editing && selectedTemplateId !== "" ? "(locked to device)" : "(optional)"}
              </label>
              <input
                id="geq-model"
                value={model}
                readOnly={!editing && selectedTemplateId !== ""}
                onChange={(e) => setModel(e.target.value)}
                title={
                  !editing && selectedTemplateId !== ""
                    ? "Model is tied to the selected Device"
                    : undefined
                }
                className={`w-full rounded-lg border border-slate-300 px-3 py-2 text-sm ${
                  !editing && selectedTemplateId !== ""
                    ? "bg-slate-100 text-slate-500 cursor-not-allowed"
                    : ""
                }`}
              />
            </div>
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

          <WirelessConfigFields
            idPrefix="geq"
            showNetwork={addressable || type === "wireless_radio"}
            showWireless={type === "wireless_radio"}
            values={netWireless}
            onChange={(patch) =>
              setNetWireless((prev) => ({ ...prev, ...patch }))
            }
          />

          {!editing ? (
            <PortBuilder
              groups={portGroups}
              onChange={setPortGroups}
              readOnly={selectedTemplateId !== ""}
            />
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2.5">
              <div className="text-xs font-semibold text-slate-800">
                Existing Ports ({editing.ports.length})
              </div>
              <div className="max-h-56 overflow-y-auto space-y-1.5">
                {editing.ports.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center gap-2 rounded border border-slate-200 bg-white px-2 py-1.5"
                  >
                    <PortIcon
                      portType={p.portType}
                      colorHex={p.colorHex}
                      connected={Boolean(p.connection)}
                      size="sm"
                    />
                    <input
                      aria-label={`Port name ${p.name}`}
                      defaultValue={p.name}
                      onBlur={(e) => {
                        const val = e.target.value.trim();
                        if (val && val !== p.name) {
                          handleUpdatePort(p.id, { name: val });
                        }
                      }}
                      className="min-w-[80px] flex-1 rounded border border-slate-200 px-2 py-1 font-mono text-xs"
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
                    <PortColorSelect
                      ariaLabel={`Port color for ${p.name}`}
                      value={p.colorHex ?? ""}
                      onChange={(hex) =>
                        handleUpdatePort(p.id, {
                          colorHex: hex || null,
                        })
                      }
                      defaultLabel="Default color"
                    />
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
              <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-200">
                <input
                  type="text"
                  value={addPortName}
                  onChange={(e) => setAddPortName(e.target.value)}
                  placeholder="Add port (e.g. wan, sfp1)"
                  className="min-w-[120px] flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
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
                <PortColorSelect
                  ariaLabel="New port color"
                  value={addPortColorHex}
                  onChange={setAddPortColorHex}
                  defaultLabel="Default color"
                />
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
