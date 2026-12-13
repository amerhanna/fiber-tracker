"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Cable,
  ChevronDown,
  ChevronRight,
  Cpu,
  GitFork,
  Pencil,
  Plus,
  Radio,
  Route,
  Trash2,
  Undo2,
  Unplug,
} from "lucide-react";
import { cableCategories, equipmentTypes, portTypes } from "@/db/schema";
import { formatCableCategory, formatEquipmentType, formatPortType, isLightHex } from "@/lib/colors";
import { suggestCableName, suggestNextEquipmentName, suggestNextSpliceBoxName } from "@/lib/naming";
import { FiberBadge } from "./FiberBadge";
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
import { SiteDetailData, SiteDiagram } from "./SiteDiagram";
import { TraceModal } from "./TraceModal";
import {
  EMPTY_WIRELESS_CONFIG,
  WirelessConfigFields,
  WirelessConfigValues,
} from "./WirelessConfigFields";

export function SiteDetailClient({
  initialDetail,
  scenarioOverrideId = null,
}: {
  initialDetail: SiteDetailData;
  scenarioOverrideId?: number | null;
}) {
  const router = useRouter();
  const [detail, setDetail] = useState<SiteDetailData>(initialDetail);

  const scenarioQuery = scenarioOverrideId
    ? `?scenario=${scenarioOverrideId}`
    : "";
  const isPlanningMode = Boolean(detail.activeScenario);
  const [activeTab, setActiveTab] = useState<"patching" | "diagram">("patching");
  const [traceTarget, setTraceTarget] = useState<
    | { type: "port"; id: number; label: string }
    | { type: "strand"; id: number; label: string }
    | { type: "cable"; id: number; label: string }
    | null
  >(null);
  const [hoveredStrandIds, setHoveredStrandIds] = useState<Set<number>>(
    () => new Set()
  );
  const [hoveredCableId, setHoveredCableId] = useState<number | null>(null);
  const [hoveredPortIds, setHoveredPortIds] = useState<Set<number>>(
    () => new Set()
  );

  // Build map from each strandId -> set of strandId + all spliced peer strandIds at this site
  const splicePeersByStrand = new Map<number, Set<number>>();
  for (const box of detail.spliceBoxes) {
    for (const sp of box.splices) {
      if (!sp.strandA || !sp.strandB) continue;
      const a = sp.strandA.id;
      const b = sp.strandB.id;
      if (!splicePeersByStrand.has(a)) splicePeersByStrand.set(a, new Set([a]));
      if (!splicePeersByStrand.has(b)) splicePeersByStrand.set(b, new Set([b]));
      splicePeersByStrand.get(a)!.add(b);
      splicePeersByStrand.get(b)!.add(a);
    }
  }

  // Build map from each cableId -> set of connected portIds at this site
  const portsByCableId = new Map<number, Set<number>>();
  for (const eq of detail.equipment) {
    for (const p of eq.ports) {
      const cId = p.connection?.cable?.id;
      if (cId !== undefined) {
        if (!portsByCableId.has(cId)) portsByCableId.set(cId, new Set());
        portsByCableId.get(cId)!.add(p.id);
      }
    }
  }

  function hoverStrand(strandId: number) {
    const group = splicePeersByStrand.get(strandId);
    setHoveredStrandIds(group ? new Set(group) : new Set([strandId]));
    setHoveredCableId(null);
    setHoveredPortIds(new Set());
  }

  function hoverCable(cableId: number) {
    setHoveredStrandIds(new Set());
    setHoveredCableId(cableId);
    const ports = portsByCableId.get(cableId);
    setHoveredPortIds(ports ? new Set(ports) : new Set());
  }

  function hoverPortConnection(port: SiteDetailData["equipment"][number]["ports"][number]) {
    const conn = port.connection;
    if (conn?.kind === "strand" && conn.strand) {
      hoverStrand(conn.strand.id);
      return;
    }
    if (conn?.kind === "cable" && conn.cable) {
      hoverCable(conn.cable.id);
      return;
    }
    if (conn?.kind === "port" && conn.peerPort) {
      setHoveredStrandIds(new Set());
      setHoveredCableId(null);
      setHoveredPortIds(new Set([port.id, conn.peerPort.id]));
      return;
    }
    setHoveredStrandIds(new Set());
    setHoveredCableId(null);
    setHoveredPortIds(new Set([port.id]));
  }

  function clearHover() {
    setHoveredStrandIds(new Set());
    setHoveredCableId(null);
    setHoveredPortIds(new Set());
  }

  // Selected ports per equipment for bulk external labeling
  const [selectedPorts, setSelectedPorts] = useState<number[]>([]);
  const [bulkExternalOpen, setBulkExternalOpen] = useState(false);
  const [bulkExternalText, setBulkExternalText] = useState("to consumer devices");

  // Modal states
  const [cableModalOpen, setCableModalOpen] = useState(false);
  const [editingCableId, setEditingCableId] = useState<number | null>(null);
  const [cableName, setCableName] = useState("");
  const [cableNameEdited, setCableNameEdited] = useState(false);
  const [cableCategory, setCableCategory] =
    useState<(typeof cableCategories)[number]>("fiber");
  const [cableRemoteSiteId, setCableRemoteSiteId] = useState<string>("");
  const [cableNotes, setCableNotes] = useState("");
  const [cablePreset, setCablePreset] = useState<
    "custom" | "pigtail" | "4-fiber" | "6-fiber" | "12-fiber"
  >("custom");
  const [customStrandsText, setCustomStrandsText] = useState(
    "red, yellow, blue, green, white"
  );

  // Bulk pigtail creation modal state
  const [bulkPigtailOpen, setBulkPigtailOpen] = useState(false);
  const [returnSpliceBox, setReturnSpliceBox] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const [pigPrefix, setPigPrefix] = useState("pigtail-");
  const [pigStart, setPigStart] = useState("1");
  const [pigCount, setPigCount] = useState("4");
  const [pigDefaultNotes, setPigDefaultNotes] = useState("");
  const [pigRows, setPigRows] = useState<
    Array<{ id: string; name: string; notes: string }>
  >([]);

  const [boxModalOpen, setBoxModalOpen] = useState(false);
  const [editingBoxId, setEditingBoxId] = useState<number | null>(null);
  const [boxName, setBoxName] = useState("");
  const [boxNotes, setBoxNotes] = useState("");

  const [spliceModalBox, setSpliceModalBox] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const [cableAId, setCableAId] = useState<string>("");
  const [strandAId, setStrandAId] = useState<string>("");
  const [cableBId, setCableBId] = useState<string>("");
  const [strandBId, setStrandBId] = useState<string>("");
  const [spliceTray, setSpliceTray] = useState("1");

  const [eqModalOpen, setEqModalOpen] = useState(false);
  const [editingEqId, setEditingEqId] = useState<number | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [eqName, setEqName] = useState("");
  const [pendingNewType, setPendingNewType] =
    useState<PendingNewDeviceType | null>(null);
  const [eqType, setEqType] =
    useState<(typeof equipmentTypes)[number]>("switch");
  const [eqModel, setEqModel] = useState("");
  const [eqAddressable, setEqAddressable] = useState(false);
  const [eqNetWireless, setEqNetWireless] = useState<WirelessConfigValues>(
    EMPTY_WIRELESS_CONFIG
  );
  const [eqNotes, setEqNotes] = useState("");

  const [wlModalOpen, setWlModalOpen] = useState(false);
  const [wlName, setWlName] = useState("");
  const [wlApId, setWlApId] = useState("");
  const [wlStationId, setWlStationId] = useState("");
  const [wlNotes, setWlNotes] = useState("");
  const [eqPortGroups, setEqPortGroups] = useState<PortGroupRow[]>(() =>
    createDefaultPortGroups()
  );

  const [editingPort, setEditingPort] = useState<{
    id: number;
    name: string;
    portType: (typeof portTypes)[number];
    colorHex: string;
    equipmentName: string;
  } | null>(null);

  const [addPortEq, setAddPortEq] = useState<{ id: number; name: string } | null>(
    null
  );
  const [addPortGroups, setAddPortGroups] = useState<PortGroupRow[]>(() => [
    {
      id: "add-1",
      mode: "names",
      prefix: "port",
      start: "1",
      end: "2",
      names: "",
      portType: "ethernet",
    },
  ]);

  const [connectPort, setConnectPort] = useState<{
    id: number;
    equipmentName: string;
    portName: string;
  } | null>(null);
  const [connKind, setConnKind] = useState<
    "strand" | "cable" | "port" | "external"
  >("strand");
  const [connStrandId, setConnStrandId] = useState("");
  const [connCableId, setConnCableId] = useState("");
  const [connPortBId, setConnPortBId] = useState("");
  const [connExternalText, setConnExternalText] = useState("to consumer devices");
  const [connLabel, setConnLabel] = useState("");

  const [addStrandCable, setAddStrandCable] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const [newStrandLabel, setNewStrandLabel] = useState("");

  const [modalError, setModalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Collapsible card & compact dot hover state
  const [expandedCableIds, setExpandedCableIds] = useState<Set<number>>(
    () => new Set()
  );
  const [pigtailsCollapsed, setPigtailsCollapsed] = useState(false);
  const [collapsedBoxIds, setCollapsedBoxIds] = useState<Set<number>>(
    () => new Set()
  );
  const [hoveredDotInfo, setHoveredDotInfo] = useState<{
    cableId: number;
    label: string;
    colorHex: string;
    targetText: string;
  } | null>(null);

  function toggleCableExpanded(cableId: number) {
    setExpandedCableIds((prev) => {
      const next = new Set(prev);
      if (next.has(cableId)) next.delete(cableId);
      else next.add(cableId);
      return next;
    });
  }

  function toggleBoxCollapsed(boxId: number) {
    setCollapsedBoxIds((prev) => {
      const next = new Set(prev);
      if (next.has(boxId)) next.delete(boxId);
      else next.add(boxId);
      return next;
    });
  }

  function suggestEqNameFor(nextType: (typeof equipmentTypes)[number]) {
    return suggestNextEquipmentName(
      nextType,
      detail.equipment.map((e) => e.name)
    );
  }

  function selectFirstEqForRole(nextType: (typeof equipmentTypes)[number]) {
    const first = detail.equipmentTemplates.find((t) => t.type === nextType);
    if (first) {
      setSelectedTemplateId(String(first.id));
      setEqModel(first.model ?? "");
      const nextAddr = first.addressable || nextType === "wireless_radio";
      setEqAddressable(nextAddr);
      if (!nextAddr) setEqNetWireless(EMPTY_WIRELESS_CONFIG);
      setEqPortGroups(portDefsToGroups(first.defaultPorts));
    } else {
      setSelectedTemplateId("");
      setEqModel("");
      const isWireless = nextType === "wireless_radio";
      setEqAddressable(isWireless);
      if (!isWireless) setEqNetWireless(EMPTY_WIRELESS_CONFIG);
      setEqPortGroups(createDefaultPortGroups());
    }
    setEqName(suggestEqNameFor(nextType));
  }

  function handleEqRoleChange(nextType: (typeof equipmentTypes)[number]) {
    setEqType(nextType);
    if (!editingEqId) {
      selectFirstEqForRole(nextType);
    } else {
      const isWireless = nextType === "wireless_radio";
      setEqAddressable(isWireless);
      if (!isWireless) setEqNetWireless(EMPTY_WIRELESS_CONFIG);
    }
  }

  function applyEqTemplate(tplIdStr: string) {
    setSelectedTemplateId(tplIdStr);
    const tpl = detail.equipmentTemplates.find((t) => String(t.id) === tplIdStr);
    if (!tpl) {
      // Preserve model, addressable, and portGroups from the previously selected Device
      // so the user can pick the closest Device and then choose "Other" to customize it.
      setEqName(suggestEqNameFor(eqType));
      return;
    }
    const tplType = tpl.type as (typeof equipmentTypes)[number];
    setEqType(tplType);
    setEqName(suggestEqNameFor(tplType));
    setEqModel(tpl.model ?? "");
    const nextAddr = tpl.addressable || tpl.type === "wireless_radio";
    setEqAddressable(nextAddr);
    if (!nextAddr) {
      setEqNetWireless(EMPTY_WIRELESS_CONFIG);
    }
    setEqPortGroups(portDefsToGroups(tpl.defaultPorts));
  }

  async function refresh(): Promise<SiteDetailData | null> {
    const res = await fetch(`/api/sites/${detail.site.id}${scenarioQuery}`);
    if (res.ok) {
      const nextDetail = (await res.json()) as SiteDetailData;
      setDetail(nextDetail);
      router.refresh();
      return nextDetail;
    }
    return null;
  }

  async function handleUndoRemoval(changeId: number) {
    if (!detail.activeScenario) return;
    const res = await fetch(
      `/api/scenarios/${detail.activeScenario.id}/changes/${changeId}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      await refresh();
    }
  }

  // Strands available at this site for splicing or port termination
  const availableStrandsHere = detail.cables
    .filter((c) => c.category === "fiber" || c.category === "pigtail")
    .flatMap((c) =>
      c.strands
        .filter((s) => s.availableHere)
        .map((s) => ({
          id: s.id,
          cableName: c.name,
          label: s.splicedToLabel
            ? `${c.name} (${s.splicedToLabel})`
            : `${c.name} - ${s.label}`,
          colorHex: s.splicedToColorHex ?? s.colorHex,
          category: c.category,
          remote: c.remoteSite?.name ?? "intra-site",
        }))
    );

  // Cables and strands eligible for splicing (excludes already-spliced pigtails)
  const spliceableCablesHere = detail.cables
    .filter((c) => c.category === "fiber" || c.category === "pigtail")
    .map((c) => {
      const strands = c.strands.filter(
        (s) =>
          s.availableHere &&
          !(
            c.category === "pigtail" &&
            s.terminationsHere.some((t) => t.kind === "splice")
          )
      );
      return {
        id: c.id,
        name: c.name,
        category: c.category as "fiber" | "pigtail",
        remote: c.remoteSite?.name ?? "intra-site",
        strands,
      };
    })
    .filter((c) => c.strands.length > 0);

  function openSpliceModal(box: { id: number; name: string }) {
    setModalError(null);
    const firstCable = spliceableCablesHere[0];
    const secondCable = spliceableCablesHere[1] ?? spliceableCablesHere[0];
    const nextCableAId = firstCable ? String(firstCable.id) : "";
    const nextStrandAId =
      firstCable &&
      (firstCable.category === "pigtail" || firstCable.strands.length === 1)
        ? String(firstCable.strands[0].id)
        : "";
    const nextCableBId = secondCable ? String(secondCable.id) : "";
    const nextStrandBId =
      secondCable &&
      (secondCable.category === "pigtail" || secondCable.strands.length === 1) &&
      String(secondCable.strands[0].id) !== nextStrandAId
        ? String(secondCable.strands[0].id)
        : "";
    setCableAId(nextCableAId);
    setStrandAId(nextStrandAId);
    setCableBId(nextCableBId);
    setStrandBId(nextStrandBId);
    setSpliceModalBox({ id: box.id, name: box.name });
  }

  function handleSpliceCableChange(side: "A" | "B", nextCableId: string) {
    const cable = spliceableCablesHere.find(
      (c) => String(c.id) === nextCableId
    );
    const otherStrandId = side === "A" ? strandBId : strandAId;
    let nextStrandId = "";
    if (
      cable &&
      (cable.category === "pigtail" || cable.strands.length === 1) &&
      cable.strands[0] &&
      String(cable.strands[0].id) !== otherStrandId
    ) {
      nextStrandId = String(cable.strands[0].id);
    }
    if (side === "A") {
      setCableAId(nextCableId);
      setStrandAId(nextStrandId);
    } else {
      setCableBId(nextCableId);
      setStrandBId(nextStrandId);
    }
  }

  // Non-fiber cables (e.g., ethernet) available for direct port connection
  const availableCablesHere = detail.cables
    .filter(
      (c) =>
        c.category !== "fiber" &&
        c.category !== "pigtail" &&
        c.availableAsCableHere
    )
    .map((c) => ({
      id: c.id,
      name: c.name,
      category: c.category,
      remote: c.remoteSite?.name ?? "intra-site",
    }));

  const freePortsHere = detail.equipment.flatMap((eq) =>
    eq.ports
      .filter((p) => !p.connection)
      .map((p) => ({
        id: p.id,
        label: `${eq.name} : ${p.name} (${p.portType})`,
      }))
  );

  async function handleCreateCable(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setModalError(null);
    try {
      if (editingCableId) {
        const res = await fetch(`/api/cables/${editingCableId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: cableName,
            category: cableCategory,
            siteBId:
              cableCategory === "pigtail"
                ? detail.site.id
                : cableRemoteSiteId
                ? Number(cableRemoteSiteId)
                : null,
            notes: cableNotes || null,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setModalError(data.error || "Failed to update cable");
          return;
        }
        setCableModalOpen(false);
        setEditingCableId(null);
        await refresh();
        return;
      }

      const strands =
        cableCategory === "fiber" && cablePreset === "custom"
          ? customStrandsText
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
              .map((label) => ({ label }))
          : undefined;
      const res = await fetch("/api/cables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cableName,
          category: cableCategory,
          siteAId: detail.site.id,
          siteBId:
            cableCategory === "pigtail"
              ? detail.site.id
              : cableRemoteSiteId
              ? Number(cableRemoteSiteId)
              : null,
          preset:
            cableCategory === "pigtail"
              ? "pigtail"
              : cableCategory === "fiber"
              ? cablePreset
              : undefined,
          strands,
          notes: cableNotes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || "Failed to create cable");
        return;
      }
      setCableModalOpen(false);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCable(cableId: number, name: string) {
    if (!confirm(`Delete cable "${name}" and all its strands and connections?`)) {
      return;
    }
    const res = await fetch(`/api/cables/${cableId}`, { method: "DELETE" });
    if (res.ok) await refresh();
  }

  function buildGeneratedPigtailRows(
    prefix: string,
    startNum: number,
    count: number,
    defaultNotes: string
  ) {
    const safeCount = Math.max(1, Math.min(64, count));
    const safeStart = Math.max(0, startNum);
    return Array.from({ length: safeCount }, (_, idx) => ({
      id: `pig-${Date.now()}-${idx}`,
      name: `${prefix}${safeStart + idx}`,
      notes: defaultNotes,
    }));
  }

  function openBulkPigtailsModal(defaultCount = 4, fromSplice = false) {
    setModalError(null);
    let maxIdx = 0;
    for (const c of detail.cables) {
      if (c.category !== "pigtail") continue;
      const m = /^pg-(\d+)$/i.exec(c.name.trim());
      if (m) maxIdx = Math.max(maxIdx, Number(m[1]));
    }
    const nextStart = maxIdx > 0 ? maxIdx + 1 : 1;
    setPigPrefix("pg-");
    setPigStart(String(nextStart));
    setPigCount(String(defaultCount));
    setPigDefaultNotes("");
    setPigRows(buildGeneratedPigtailRows("pg-", nextStart, defaultCount, ""));
    if (fromSplice && spliceModalBox) {
      setReturnSpliceBox(spliceModalBox);
      setSpliceModalBox(null);
    } else {
      setReturnSpliceBox(null);
    }
    setBulkPigtailOpen(true);
  }

  function closeBulkPigtailsModal() {
    setBulkPigtailOpen(false);
    if (returnSpliceBox) {
      setSpliceModalBox(returnSpliceBox);
      setReturnSpliceBox(null);
    }
  }

  async function handleBulkCreatePigtails(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setModalError(null);
    try {
      const items = pigRows
        .map((r) => ({ name: r.name.trim(), notes: r.notes.trim() || null }))
        .filter((r) => r.name.length > 0);
      const res = await fetch("/api/cables/pigtails/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteId: detail.site.id,
          items,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || "Failed to add pigtails");
        return;
      }
      setBulkPigtailOpen(false);
      const nextDetail = await refresh();
      if (returnSpliceBox) {
        const createdPigtailId = data.pigtails?.[0]?.id as number | undefined;
        const createdCable = createdPigtailId
          ? nextDetail?.cables.find((c) => c.id === createdPigtailId)
          : undefined;
        const createdStrandId = createdCable?.strands[0]?.id;
        if (createdCable && createdStrandId) {
          if (!strandAId) {
            setCableAId(String(createdCable.id));
            setStrandAId(String(createdStrandId));
          } else {
            setCableBId(String(createdCable.id));
            setStrandBId(String(createdStrandId));
          }
        }
        setSpliceModalBox(returnSpliceBox);
        setReturnSpliceBox(null);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleAddStrand(e: React.FormEvent) {
    e.preventDefault();
    if (!addStrandCable) return;
    setSaving(true);
    setModalError(null);
    try {
      const res = await fetch(`/api/cables/${addStrandCable.id}/strands`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: newStrandLabel }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || "Failed to add strand");
        return;
      }
      setAddStrandCable(null);
      setNewStrandLabel("");
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateBox(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setModalError(null);
    try {
      const url = editingBoxId
        ? `/api/splice-boxes/${editingBoxId}`
        : "/api/splice-boxes";
      const method = editingBoxId ? "PATCH" : "POST";
      const payload = editingBoxId
        ? { name: boxName, notes: boxNotes }
        : { siteId: detail.site.id, name: boxName, notes: boxNotes };
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || "Failed to save splice box");
        return;
      }
      setBoxModalOpen(false);
      setEditingBoxId(null);
      setBoxName("");
      setBoxNotes("");
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteBox(boxId: number, name: string) {
    if (!confirm(`Delete splice box "${name}" and all its splices?`)) return;
    const res = await fetch(`/api/splice-boxes/${boxId}`, { method: "DELETE" });
    if (res.ok) await refresh();
  }

  async function handleCreateSplice(e: React.FormEvent) {
    e.preventDefault();
    if (!spliceModalBox) return;
    setSaving(true);
    setModalError(null);
    try {
      const res = await fetch("/api/splices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          spliceBoxId: spliceModalBox.id,
          strandAId: Number(strandAId),
          strandBId: Number(strandBId),
          tray: spliceTray || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || "Failed to create splice");
        return;
      }
      setSpliceModalBox(null);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSplice(spliceId: number) {
    const res = await fetch(`/api/splices/${spliceId}`, { method: "DELETE" });
    if (res.ok) await refresh();
  }

  async function handleCreateEquipment(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setModalError(null);
    try {
      const hasNet = eqAddressable || eqType === "wireless_radio";
      const isWireless = eqType === "wireless_radio";
      const netPayload = {
        ipAddress: hasNet ? eqNetWireless.ipAddress || null : null,
        subnetMask: hasNet ? eqNetWireless.subnetMask || null : null,
        gateway: hasNet ? eqNetWireless.gateway || null : null,
        macAddress: hasNet ? eqNetWireless.macAddress || null : null,
        antennaPower: isWireless ? eqNetWireless.antennaPower || null : null,
        wirelessMode: isWireless ? eqNetWireless.wirelessMode || null : null,
        ssid: isWireless ? eqNetWireless.ssid || null : null,
        encryption: isWireless ? eqNetWireless.encryption || null : null,
        frequency: isWireless ? eqNetWireless.frequency || null : null,
        channelWidth: isWireless ? eqNetWireless.channelWidth || null : null,
        countryCode: isWireless ? eqNetWireless.countryCode || null : null,
      };
      if (editingEqId) {
        const res = await fetch(`/api/equipment/${editingEqId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: eqName,
            type: eqType,
            model: eqModel || null,
            ...netPayload,
            notes: eqNotes || null,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setModalError(data.error || "Failed to update equipment");
          return;
        }
        setEqModalOpen(false);
        setEditingEqId(null);
        await refresh();
        return;
      }

      const ports = expandPortGroups(eqPortGroups);
      const payload = {
        siteId: detail.site.id,
        name: eqName,
        type: eqType,
        model: eqModel || null,
        addressable: hasNet,
        ...netPayload,
        notes: eqNotes || null,
        ports,
      };

      const res = await fetch("/api/equipment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || "Failed to create equipment");
        return;
      }
      const createdName = eqName.trim();
      const createdModel = eqModel.trim() || null;
      const createdType = eqType;
      const createdNotes = eqNotes.trim() || null;
      const wasOther = selectedTemplateId === "";
      setEqModalOpen(false);
      setEqName("");
      setEqModel("");
      setEqAddressable(false);
      setEqNetWireless(EMPTY_WIRELESS_CONFIG);
      setEqNotes("");
      setEqPortGroups(createDefaultPortGroups());
      await refresh();
      if (wasOther && ports.length > 0) {
        setPendingNewType({
          suggestedName: createdModel || createdName,
          type: createdType,
          model: createdModel,
          addressable: hasNet,
          defaultPorts: ports.map((p) => ({
            name: p.name,
            portType: p.portType,
            colorHex: p.colorHex ?? null,
          })),
          notes: createdNotes,
        });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateWirelessLink(e: React.FormEvent) {
    e.preventDefault();
    if (!wlApId || !wlStationId) {
      setModalError("Select both AP and Station radios.");
      return;
    }
    setSaving(true);
    setModalError(null);
    try {
      const res = await fetch("/api/wireless-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: wlName,
          apEquipmentId: Number(wlApId),
          stationEquipmentId: Number(wlStationId),
          notes: wlNotes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || "Failed to create wireless link");
        return;
      }
      setWlModalOpen(false);
      setWlName("");
      setWlNotes("");
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteWirelessLink(id: number, name: string) {
    if (!confirm(`Delete wireless link "${name}"?`)) return;
    const res = await fetch(`/api/wireless-links/${id}`, { method: "DELETE" });
    if (res.ok) await refresh();
  }

  async function handleUpdatePort(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPort) return;
    setSaving(true);
    setModalError(null);
    try {
      const res = await fetch(`/api/ports/${editingPort.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editingPort.name,
          portType: editingPort.portType,
          colorHex: editingPort.colorHex || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || "Failed to update port");
        return;
      }
      setEditingPort(null);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeletePort(portId: number, label: string) {
    if (!confirm(`Delete port "${label}"?`)) return;
    const res = await fetch(`/api/ports/${portId}`, { method: "DELETE" });
    if (res.ok) await refresh();
  }

  async function handleDeleteEquipment(id: number, name: string) {
    if (!confirm(`Delete equipment "${name}" and all its ports?`)) return;
    const res = await fetch(`/api/equipment/${id}`, { method: "DELETE" });
    if (res.ok) await refresh();
  }

  async function handleAddPort(e: React.FormEvent) {
    e.preventDefault();
    if (!addPortEq) return;
    const ports = expandPortGroups(addPortGroups);
    if (ports.length === 0) {
      setModalError("Add at least one port.");
      return;
    }
    setSaving(true);
    setModalError(null);
    try {
      const res = await fetch(`/api/equipment/${addPortEq.id}/ports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ports }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || "Failed to add port");
        return;
      }
      setAddPortEq(null);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateConnection(e: React.FormEvent) {
    e.preventDefault();
    if (!connectPort) return;
    setSaving(true);
    setModalError(null);
    try {
      const res = await fetch("/api/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteId: detail.site.id,
          portAId: connectPort.id,
          kind: connKind,
          strandId: connKind === "strand" ? Number(connStrandId) : null,
          cableId: connKind === "cable" ? Number(connCableId) : null,
          portBId: connKind === "port" ? Number(connPortBId) : null,
          externalText: connKind === "external" ? connExternalText : null,
          label: connLabel || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || "Failed to create connection");
        return;
      }
      setConnectPort(null);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDisconnect(connId: number) {
    const res = await fetch(`/api/connections/${connId}`, { method: "DELETE" });
    if (res.ok) await refresh();
  }

  async function handleBulkExternal(e: React.FormEvent) {
    e.preventDefault();
    if (selectedPorts.length === 0) return;
    setSaving(true);
    setModalError(null);
    try {
      const res = await fetch("/api/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteId: detail.site.id,
          portIds: selectedPorts,
          kind: "external",
          externalText: bulkExternalText,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || "Failed to mark ports");
        return;
      }
      setSelectedPorts([]);
      setBulkExternalOpen(false);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  function togglePortSelection(portId: number) {
    setSelectedPorts((prev) =>
      prev.includes(portId)
        ? prev.filter((id) => id !== portId)
        : [...prev, portId]
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href={`/?cluster=${detail.site.clusterId}${
              scenarioOverrideId ? `&scenario=${scenarioOverrideId}` : ""
            }`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Cluster: {detail.site.clusterName}
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Site: {detail.site.name}
            </h1>
            {detail.site.changeStatus === "added" ? (
              <span className="rounded-full bg-emerald-100 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                Planned Site
              </span>
            ) : null}
            <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
              {detail.site.clusterName}
            </span>
          </div>
          {detail.site.address || detail.site.notes ? (
            <p className="mt-1 text-sm text-slate-500">
              {[detail.site.address, detail.site.notes].filter(Boolean).join(" · ")}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const defaultRemoteId = String(
                detail.allSites.find(
                  (s) =>
                    s.id !== detail.site.id &&
                    s.clusterId === detail.site.clusterId
                )?.id ?? ""
              );
              const remoteSite = defaultRemoteId
                ? detail.allSites.find((s) => String(s.id) === defaultRemoteId) ?? null
                : null;
              setModalError(null);
              setEditingCableId(null);
              setCableCategory("fiber");
              setCablePreset("custom");
              setCableName(
                suggestCableName({
                  category: "fiber",
                  siteAId: detail.site.id,
                  siteAName: detail.site.name,
                  siteBId: remoteSite ? remoteSite.id : null,
                  siteBName: remoteSite ? remoteSite.name : null,
                  existingNamesAtSiteA: detail.cables
                    .filter((c) => c.siteAId === detail.site.id)
                    .map((c) => c.name),
                  existingNamesInCluster: detail.cables.map((c) => c.name),
                })
              );
              setCableNameEdited(false);
              setCableNotes("");
              setCableRemoteSiteId(defaultRemoteId);
              setCableModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" /> Cable
          </button>
          <button
            type="button"
            onClick={() => openBulkPigtailsModal(4)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" /> Pigtails
          </button>
          <button
            type="button"
            onClick={() => {
              setModalError(null);
              setEditingBoxId(null);
              setBoxName(
                suggestNextSpliceBoxName(detail.spliceBoxes.map((b) => b.name))
              );
              setBoxNotes("");
              setBoxModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" /> Splice Box
          </button>
          <button
            type="button"
            onClick={() => {
              setModalError(null);
              setEditingEqId(null);
              const defaultType: (typeof equipmentTypes)[number] = "switch";
              setEqType(defaultType);
              setEqNetWireless(EMPTY_WIRELESS_CONFIG);
              setEqNotes("");
              selectFirstEqForRole(defaultType);
              setEqModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" /> Equipment
          </button>
        </div>
      </div>

      {isPlanningMode && (detail.plannedRemovals?.length ?? 0) > 0 ? (
        <section className="rounded-xl border border-red-200 bg-red-50/70 p-4 space-y-2">
          <div className="text-xs font-bold text-red-900">
            Planned Removals at {detail.site.name} ({detail.plannedRemovals!.length})
          </div>
          <div className="flex flex-wrap gap-2">
            {detail.plannedRemovals!.map((rem) => (
              <span
                key={rem.changeId}
                className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs text-red-900"
              >
                <span className="font-semibold">{rem.entityType}:</span>
                <span className="line-through">{rem.label}</span>
                <button
                  type="button"
                  onClick={() => void handleUndoRemoval(rem.changeId)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 hover:underline"
                >
                  <Undo2 className="h-3 w-3" />
                  Undo
                </button>
              </span>
            ))}
          </div>
        </section>
      ) : null}

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Site views"
        className="flex gap-1 border-b border-slate-200"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "patching"}
          onClick={() => setActiveTab("patching")}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
            activeTab === "patching"
              ? "border-blue-600 text-blue-700"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Cables, Splices &amp; Equipment
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "diagram"}
          onClick={() => setActiveTab("diagram")}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
            activeTab === "diagram"
              ? "border-blue-600 text-blue-700"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Visual Site Diagram
        </button>
      </div>

      {activeTab === "diagram" ? (
        <div role="tabpanel">
          <SiteDiagram
            detail={detail}
            hoveredStrandIds={hoveredStrandIds}
            hoveredCableId={hoveredCableId}
            hoveredPortIds={hoveredPortIds}
            onHoverStrand={hoverStrand}
            onHoverCable={hoverCable}
            onHoverPort={hoverPortConnection}
            onClearHover={clearHover}
            onTracePort={(id, label) =>
              setTraceTarget({ type: "port", id, label })
            }
            onTraceStrand={(id, label) =>
              setTraceTarget({ type: "strand", id, label })
            }
            onTraceCable={(id, label) =>
              setTraceTarget({ type: "cable", id, label })
            }
          />
        </div>
      ) : (
        <div role="tabpanel" className="space-y-6">
          {/* 1. Cables & Strands */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <Cable className="h-4 w-4 text-blue-600" />
                Fiber Cables &amp; Pigtails ({detail.cables.length})
              </h2>
              {detail.cables.some((c) => c.category === "fiber") ? (
                <button
                  type="button"
                  onClick={() => {
                    const fiberIds = detail.cables
                      .filter((c) => c.category === "fiber")
                      .map((c) => c.id);
                    const allExpanded = fiberIds.every((id) =>
                      expandedCableIds.has(id)
                    );
                    setExpandedCableIds(
                      allExpanded ? new Set() : new Set(fiberIds)
                    );
                  }}
                  className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  {detail.cables
                    .filter((c) => c.category === "fiber")
                    .every((c) => expandedCableIds.has(c.id))
                    ? "Collapse all cables"
                    : "Expand all cables"}
                </button>
              ) : null}
            </div>

            {detail.cables.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">
                No cables connected to {detail.site.name} yet.
              </p>
            ) : (
              (() => {
                const regularCables = detail.cables.filter(
                  (c) => c.category !== "pigtail"
                );
                const pigtailCables = detail.cables.filter(
                  (c) => c.category === "pigtail"
                );
                return (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    {regularCables.map((cable) => {
                      const isFiber = cable.category === "fiber";
                      const isExpanded = expandedCableIds.has(cable.id);
                      const sortedStrands = isFiber
                        ? [...cable.strands].sort((a, b) => {
                            const aUsed =
                              a.terminationsHere.length > 0 ||
                              Boolean(a.splicedToLabel)
                                ? 0
                                : 1;
                            const bUsed =
                              b.terminationsHere.length > 0 ||
                              Boolean(b.splicedToLabel)
                                ? 0
                                : 1;
                            if (aUsed !== bUsed) return aUsed - bUsed;
                            return a.sortOrder - b.sortOrder || a.id - b.id;
                          })
                        : cable.strands;
                      const usedCount = sortedStrands.filter(
                        (s) =>
                          s.terminationsHere.length > 0 ||
                          Boolean(s.splicedToLabel)
                      ).length;

                      return (
                        <div
                          key={cable.id}
                          className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                            <div className="flex items-start gap-2">
                              {isFiber ? (
                                <button
                                  type="button"
                                  onClick={() => toggleCableExpanded(cable.id)}
                                  aria-expanded={isExpanded}
                                  aria-label={
                                    isExpanded
                                      ? `Collapse cable ${cable.name}`
                                      : `Expand cable ${cable.name}`
                                  }
                                  className="mt-0.5 rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                                >
                                  {isExpanded ? (
                                    <ChevronDown className="h-4 w-4" />
                                  ) : (
                                    <ChevronRight className="h-4 w-4" />
                                  )}
                                </button>
                              ) : null}
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-sm font-bold text-slate-900">
                                    Cable {cable.name}
                                  </span>
                                  {cable.changeStatus === "added" ? (
                                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                      Planned
                                    </span>
                                  ) : null}
                                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                    {formatCableCategory(cable.category)}
                                  </span>
                                  {isFiber ? (
                                    <span className="text-[11px] font-medium text-slate-500">
                                      {usedCount}/{sortedStrands.length} used
                                    </span>
                                  ) : null}
                                </div>
                                {cable.notes ? (
                                  <p className="mt-1 text-xs text-slate-500">
                                    {cable.notes}
                                  </p>
                                ) : null}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              {cable.remoteSite ? (
                                <Link
                                  href={`/sites/${cable.remoteSite.id}${scenarioQuery}`}
                                  className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                                >
                                  <span>To {cable.remoteSite.name}</span>
                                  <ArrowRight className="h-3 w-3" />
                                </Link>
                              ) : (
                                <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">
                                  Intra-site ({detail.site.name})
                                </span>
                              )}
                              {isFiber ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalError(null);
                                    setNewStrandLabel("");
                                    setAddStrandCable({
                                      id: cable.id,
                                      name: cable.name,
                                    });
                                  }}
                                  className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                                >
                                  + Strand
                                </button>
                              ) : null}
                              {!isPlanningMode || cable.id < 0 ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalError(null);
                                    setEditingCableId(cable.id);
                                    setCableName(cable.name);
                                    setCableCategory(
                                      cable.category as (typeof cableCategories)[number]
                                    );
                                    setCableRemoteSiteId(
                                      cable.remoteSite
                                        ? String(cable.remoteSite.id)
                                        : ""
                                    );
                                    setCableNotes(cable.notes ?? "");
                                    setCableModalOpen(true);
                                  }}
                                  aria-label={`Edit cable ${cable.name}`}
                                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() =>
                                  handleDeleteCable(cable.id, cable.name)
                                }
                                aria-label={`Delete cable ${cable.name}`}
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {isFiber ? (
                            isExpanded ? (
                              <div className="mt-3 space-y-1.5">
                                {sortedStrands.map((st) => {
                                  const isUsed =
                                    st.terminationsHere.length > 0 ||
                                    Boolean(st.splicedToLabel);
                                  const highlighted = hoveredStrandIds.has(st.id);
                                  return (
                                    <div
                                      key={st.id}
                                      onMouseEnter={() => hoverStrand(st.id)}
                                      onMouseLeave={clearHover}
                                      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition ${
                                        highlighted
                                          ? "bg-blue-50 ring-2 ring-blue-500 shadow-xs border border-blue-500"
                                          : isUsed
                                          ? "bg-white border border-black shadow-2xs"
                                          : "bg-slate-50 border border-slate-200"
                                      }`}
                                    >
                                      <FiberBadge
                                        cableName={cable.name}
                                        strandLabel={st.label}
                                        colorHex={st.colorHex}
                                        splicedToLabel={st.splicedToLabel}
                                        splicedToColorHex={st.splicedToColorHex}
                                        compact
                                      />
                                      <div className="flex items-center gap-2">
                                        {st.terminationsHere.length > 0 ? (
                                          <span className="font-mono text-[11px] text-emerald-700">
                                            {st.terminationsHere
                                              .map((t) => t.label)
                                              .join(" · ")}
                                          </span>
                                        ) : (
                                          <span className="text-[11px] text-slate-400">
                                            spare / unterminated here
                                          </span>
                                        )}
                                        <button
                                          type="button"
                                          onFocus={() => hoverStrand(st.id)}
                                          onBlur={clearHover}
                                          onClick={() =>
                                            setTraceTarget({
                                              type: "strand",
                                              id: st.id,
                                              label: st.splicedToLabel
                                                ? `${cable.name} (${st.splicedToLabel})`
                                                : `${cable.name}-${st.label}`,
                                            })
                                          }
                                          aria-label={`Trace ${cable.name}-${st.label}`}
                                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:border-blue-300 hover:text-blue-700"
                                        >
                                          <Route className="h-3 w-3" /> Trace
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="mt-3 space-y-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  {sortedStrands.map((st) => {
                                    const isUsed =
                                      st.terminationsHere.length > 0 ||
                                      Boolean(st.splicedToLabel);
                                    const highlighted = hoveredStrandIds.has(st.id);
                                    const targetText =
                                      st.terminationsHere.length > 0
                                        ? st.terminationsHere
                                            .map((t) => t.label)
                                            .join(" · ")
                                        : "spare / unterminated here";
                                    const hoverTitle = `${cable.name}-${st.label}: ${targetText}`;
                                    return (
                                      <button
                                        key={st.id}
                                        type="button"
                                        title={hoverTitle}
                                        aria-label={hoverTitle}
                                        onMouseEnter={() => {
                                          hoverStrand(st.id);
                                          setHoveredDotInfo({
                                            cableId: cable.id,
                                            label: st.label,
                                            colorHex: st.colorHex,
                                            targetText,
                                          });
                                        }}
                                        onMouseLeave={() => {
                                          clearHover();
                                          setHoveredDotInfo((prev) =>
                                            prev?.cableId === cable.id
                                              ? null
                                              : prev
                                          );
                                        }}
                                        onFocus={() => {
                                          hoverStrand(st.id);
                                          setHoveredDotInfo({
                                            cableId: cable.id,
                                            label: st.label,
                                            colorHex: st.colorHex,
                                            targetText,
                                          });
                                        }}
                                        onBlur={() => {
                                          clearHover();
                                          setHoveredDotInfo(null);
                                        }}
                                        onClick={() =>
                                          setTraceTarget({
                                            type: "strand",
                                            id: st.id,
                                            label: `${cable.name}-${st.label}`,
                                          })
                                        }
                                        className={`inline-flex items-center justify-center rounded-md border bg-white px-2 py-1.5 transition cursor-pointer ${
                                          highlighted
                                            ? "border-blue-600 bg-blue-50 ring-2 ring-blue-300"
                                            : isUsed
                                            ? "border-black hover:bg-slate-50"
                                            : "border-slate-200 hover:border-slate-400"
                                        }`}
                                      >
                                        <span
                                          aria-hidden="true"
                                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                            isLightHex(st.colorHex)
                                              ? "border border-slate-400"
                                              : "border border-black/15"
                                          }`}
                                          style={{ backgroundColor: st.colorHex }}
                                        />
                                      </button>
                                    );
                                  })}
                                </div>
                                <div className="min-h-[18px] text-[11px] text-slate-600">
                                  {hoveredDotInfo?.cableId === cable.id ? (
                                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                                      <span
                                        className="h-2.5 w-2.5 rounded-full border border-slate-500"
                                        style={{
                                          backgroundColor:
                                            hoveredDotInfo.colorHex,
                                        }}
                                      />
                                      <span className="font-mono">
                                        {hoveredDotInfo.label}
                                      </span>
                                      <span>→</span>
                                      <span className="text-emerald-700 font-mono">
                                        {hoveredDotInfo.targetText}
                                      </span>
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">
                                      Hover dot for connection · Click to trace
                                    </span>
                                  )}
                                </div>
                              </div>
                            )
                          ) : (
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                              <span className="font-medium text-slate-700">
                                {cable.category === "ethernet"
                                  ? "Ethernet copper link (no fiber strands)"
                                  : cable.category === "fiber_patch"
                                  ? "Fiber patch cord (pre-terminated)"
                                  : "Single non-fiber link"}
                              </span>
                              <div className="flex items-center gap-2">
                                {cable.cableTerminationsHere.length > 0 ? (
                                  <span className="font-mono text-[11px] text-emerald-700">
                                    {cable.cableTerminationsHere
                                      .map((t) => t.label)
                                      .join(" · ")}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-slate-400">
                                    unterminated here
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTraceTarget({
                                      type: "cable",
                                      id: cable.id,
                                      label: `Cable ${cable.name}`,
                                    })
                                  }
                                  aria-label={`Trace cable ${cable.name}`}
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:border-blue-300 hover:text-blue-700"
                                >
                                  <Route className="h-3 w-3" /> Trace
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {pigtailCables.length > 0 ? (
                      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setPigtailsCollapsed((p) => !p)}
                              aria-expanded={!pigtailsCollapsed}
                              aria-label={
                                pigtailsCollapsed
                                  ? "Expand pigtails box"
                                  : "Collapse pigtails box"
                              }
                              className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            >
                              {pigtailsCollapsed ? (
                                <ChevronRight className="h-4 w-4" />
                              ) : (
                                <ChevronDown className="h-4 w-4" />
                              )}
                            </button>
                            <span className="font-mono text-sm font-bold text-slate-900">
                              Pigtails ({pigtailCables.length})
                            </span>
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                              Pigtails
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">
                              Intra-site ({detail.site.name})
                            </span>
                            <button
                              type="button"
                              onClick={() => openBulkPigtailsModal(4)}
                              className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                            >
                              + Pigtails
                            </button>
                          </div>
                        </div>

                        {!pigtailsCollapsed ? (
                          <div className="mt-3 space-y-1.5">
                            {pigtailCables.map((cable) => {
                              const st = cable.strands[0];
                              if (!st) return null;
                              const highlighted = hoveredStrandIds.has(st.id);
                              return (
                                <div
                                  key={cable.id}
                                  onMouseEnter={() => hoverStrand(st.id)}
                                  onMouseLeave={clearHover}
                                  className={`rounded-lg px-2.5 py-2 text-xs transition ${
                                    highlighted
                                      ? "bg-blue-50 ring-2 ring-blue-500 shadow-xs"
                                      : "bg-slate-50"
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                      <FiberBadge
                                        cableName={cable.name}
                                        strandLabel={st.label}
                                        colorHex={st.colorHex}
                                        splicedToLabel={st.splicedToLabel}
                                        splicedToColorHex={st.splicedToColorHex}
                                        compact
                                      />
                                      {cable.notes ? (
                                        <p className="mt-1 pl-1 text-[11px] text-slate-600">
                                          {cable.notes}
                                        </p>
                                      ) : null}
                                    </div>
                                  <div className="flex items-center gap-1.5">
                                    {st.terminationsHere.length > 0 ? (
                                      <span className="font-mono text-[11px] text-emerald-700 mr-1">
                                        {st.terminationsHere
                                          .map((t) => t.label)
                                          .join(" · ")}
                                      </span>
                                    ) : (
                                      <span className="text-[11px] text-slate-400 mr-1">
                                        spare / unterminated here
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      onFocus={() => hoverStrand(st.id)}
                                      onBlur={clearHover}
                                      onClick={() =>
                                        setTraceTarget({
                                          type: "strand",
                                          id: st.id,
                                          label: st.splicedToLabel
                                            ? `${cable.name} (${st.splicedToLabel})`
                                            : `${cable.name}-${st.label}`,
                                        })
                                      }
                                      aria-label={`Trace ${cable.name}`}
                                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:border-blue-300 hover:text-blue-700"
                                    >
                                      <Route className="h-3 w-3" /> Trace
                                    </button>
                                    {!isPlanningMode || cable.id < 0 ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setModalError(null);
                                          setEditingCableId(cable.id);
                                          setCableName(cable.name);
                                          setCableCategory("pigtail");
                                          setCableRemoteSiteId("");
                                          setCableNotes(cable.notes ?? "");
                                          setCableModalOpen(true);
                                        }}
                                        aria-label={`Edit pigtail ${cable.name}`}
                                        className="rounded p-1 text-slate-400 hover:bg-white hover:text-slate-700"
                                      >
                                        <Pencil className="h-3 w-3" />
                                      </button>
                                    ) : null}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleDeleteCable(cable.id, cable.name)
                                      }
                                      aria-label={`Delete pigtail ${cable.name}`}
                                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })()
            )}
          </section>

          {/* 2. Splice Boxes */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <GitFork className="h-4 w-4 text-amber-600" />
                Splice Boxes ({detail.spliceBoxes.length})
              </h2>
              {detail.spliceBoxes.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    const allIds = detail.spliceBoxes.map((b) => b.id);
                    const allCollapsed = allIds.every((id) =>
                      collapsedBoxIds.has(id)
                    );
                    setCollapsedBoxIds(
                      allCollapsed ? new Set() : new Set(allIds)
                    );
                  }}
                  className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  {detail.spliceBoxes.every((b) => collapsedBoxIds.has(b.id))
                    ? "Expand all boxes"
                    : "Collapse all boxes"}
                </button>
              ) : null}
            </div>

            {detail.spliceBoxes.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">
                No splice boxes in {detail.site.name}.
              </p>
            ) : (
              <div className="space-y-4">
                {detail.spliceBoxes.map((box) => {
                  const boxCollapsed = collapsedBoxIds.has(box.id);
                  return (
                    <div
                      key={box.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                        <div className="flex items-start gap-2">
                          <button
                            type="button"
                            onClick={() => toggleBoxCollapsed(box.id)}
                            aria-expanded={!boxCollapsed}
                            aria-label={
                              boxCollapsed
                                ? `Expand splice box ${box.name}`
                                : `Collapse splice box ${box.name}`
                            }
                            className="mt-0.5 rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            {boxCollapsed ? (
                              <ChevronRight className="h-4 w-4" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )}
                          </button>
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="font-mono text-sm font-bold text-slate-900">
                                {box.name}
                              </h3>
                              {box.changeStatus === "added" ? (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                  Planned
                                </span>
                              ) : null}
                              <span className="rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                                {box.splices.length} splice
                                {box.splices.length === 1 ? "" : "s"}
                              </span>
                            </div>
                            {box.notes ? (
                              <p className="text-xs text-slate-500">
                                {box.notes}
                              </p>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {!isPlanningMode || box.id < 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setModalError(null);
                                setEditingBoxId(box.id);
                                setBoxName(box.name);
                                setBoxNotes(box.notes ?? "");
                                setBoxModalOpen(true);
                              }}
                              aria-label={`Edit splice box ${box.name}`}
                              className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => handleDeleteBox(box.id, box.name)}
                            aria-label={`Delete splice box ${box.name}`}
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openSpliceModal(box)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                          >
                            <Plus className="h-3.5 w-3.5" /> Add Splice
                          </button>
                        </div>
                      </div>

                      {!boxCollapsed ? (
                        box.splices.length === 0 ? (
                          <p className="py-4 text-xs text-slate-500">
                            No splices recorded in {box.name}.
                          </p>
                        ) : (
                          <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <caption className="sr-only">
                            Splices inside {box.name}
                          </caption>
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-500">
                              <th scope="col" className="py-2 pr-3 font-medium">
                                Fiber A
                              </th>
                              <th scope="col" className="py-2 px-3 font-medium">
                                Splice
                              </th>
                              <th scope="col" className="py-2 px-3 font-medium">
                                Fiber B
                              </th>
                              <th scope="col" className="py-2 px-3 font-medium">
                                Tray / Note
                              </th>
                              <th
                                scope="col"
                                className="py-2 pl-3 text-right font-medium"
                              >
                                Actions
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {box.splices.map((sp) => {
                              const rowHighlighted =
                                (sp.strandA &&
                                  hoveredStrandIds.has(sp.strandA.id)) ||
                                (sp.strandB &&
                                  hoveredStrandIds.has(sp.strandB.id));
                              return (
                                <tr
                                  key={sp.id}
                                  onMouseEnter={() => {
                                    if (sp.strandA) hoverStrand(sp.strandA.id);
                                    else if (sp.strandB)
                                      hoverStrand(sp.strandB.id);
                                  }}
                                  onMouseLeave={clearHover}
                                  className={
                                    rowHighlighted
                                      ? "bg-blue-50 transition"
                                      : "transition"
                                  }
                                >
                                  <td className="py-2 pr-3">
                                    {sp.strandA ? (
                                      <span
                                        className={`inline-block rounded transition ${
                                          hoveredStrandIds.has(sp.strandA.id)
                                            ? "ring-2 ring-blue-500"
                                            : ""
                                        }`}
                                      >
                                        <FiberBadge
                                          cableName={sp.strandA.cableName}
                                          strandLabel={sp.strandA.label}
                                          colorHex={sp.strandA.colorHex}
                                          splicedToLabel={
                                            sp.strandA.splicedToLabel
                                          }
                                          splicedToColorHex={
                                            sp.strandA.splicedToColorHex
                                          }
                                        />
                                      </span>
                                    ) : (
                                      "?"
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-slate-500">
                                    {sp.colorMismatch ? (
                                      <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 border border-amber-200">
                                        <AlertTriangle className="h-3 w-3" />
                                        Cross-color
                                      </span>
                                    ) : (
                                      <span className="text-slate-400 font-mono">
                                        ↔ spliced
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3">
                                    {sp.strandB ? (
                                      <span
                                        className={`inline-block rounded transition ${
                                          hoveredStrandIds.has(sp.strandB.id)
                                            ? "ring-2 ring-blue-500"
                                            : ""
                                        }`}
                                      >
                                        <FiberBadge
                                          cableName={sp.strandB.cableName}
                                          strandLabel={sp.strandB.label}
                                          colorHex={sp.strandB.colorHex}
                                          splicedToLabel={
                                            sp.strandB.splicedToLabel
                                          }
                                          splicedToColorHex={
                                            sp.strandB.splicedToColorHex
                                          }
                                        />
                                      </span>
                                    ) : (
                                      "?"
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-slate-500">
                                    {sp.tray ? `Tray ${sp.tray}` : "—"}
                                  </td>
                                  <td className="py-2 pl-3 text-right">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteSplice(sp.id)}
                                      aria-label="Remove splice"
                                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                        )
                      ) : null}
                  </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 3. Equipment & Port Connections */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <Cpu className="h-4 w-4 text-emerald-600" />
                Equipment &amp; Ports ({detail.equipment.length})
              </h2>
              {selectedPorts.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    setBulkExternalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Mark {selectedPorts.length} Selected Port(s) as External / Consumer
                </button>
              ) : null}
            </div>

            {detail.equipment.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">
                No equipment installed at {detail.site.name}.
              </p>
            ) : (
              <div className="space-y-4">
                {detail.equipment.map((eq) => (
                  <div
                    key={eq.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        {eq.type === "wireless_radio" ? (
                          <Radio className="h-4 w-4 text-violet-600" />
                        ) : null}
                        <h3 className="font-mono text-sm font-bold text-slate-900">
                          {eq.name}
                        </h3>
                        {eq.changeStatus === "added" ? (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                            Planned
                          </span>
                        ) : null}
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium uppercase text-slate-600">
                          {formatEquipmentType(eq.type)}
                        </span>
                        {eq.model ? (
                          <span className="text-xs text-slate-500">
                            ({eq.model})
                          </span>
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
                        {eq.type === "wireless_radio" && (eq.frequency || eq.channelWidth || eq.antennaPower) ? (
                          <span className="rounded bg-violet-50 px-2 py-0.5 font-mono text-[11px] text-violet-700">
                            {[eq.frequency, eq.channelWidth, eq.antennaPower]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        ) : null}
                        {eq.type === "wireless_radio" && (eq.wirelessMode || eq.encryption || eq.countryCode) ? (
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                            {[eq.wirelessMode, eq.encryption, eq.countryCode]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setModalError(null);
                            setAddPortGroups([
                              {
                                id: `add-${Date.now()}`,
                                mode: "names",
                                prefix: "port",
                                start: "6",
                                end: "8",
                                names: "",
                                portType: "ethernet",
                              },
                            ]);
                            setAddPortEq({ id: eq.id, name: eq.name });
                          }}
                          className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          + Add Port
                        </button>
                        {!isPlanningMode || eq.id < 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null);
                              setEditingEqId(eq.id);
                              setEqName(eq.name);
                              setEqType(
                                eq.type as (typeof equipmentTypes)[number]
                              );
                              setEqModel(eq.model ?? "");
                              setEqAddressable(
                                eq.addressable || eq.type === "wireless_radio"
                              );
                              setEqNetWireless({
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
                              setEqNotes(eq.notes ?? "");
                              setEqModalOpen(true);
                            }}
                            aria-label={`Edit equipment ${eq.name}`}
                            className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => handleDeleteEquipment(eq.id, eq.name)}
                          aria-label={`Delete equipment ${eq.name}`}
                          className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Visual Faceplate Port Tiles matching Equipment View */}
                    <div className="mt-3 flex flex-wrap gap-3">
                      {eq.ports.map((port) => {
                        const connStrandId = port.connection?.strand?.id;
                        const connCableId = port.connection?.cable?.id;
                        const portHighlighted =
                          (connStrandId !== undefined &&
                            hoveredStrandIds.has(connStrandId)) ||
                          (connCableId !== undefined &&
                            hoveredCableId === connCableId) ||
                          hoveredPortIds.has(port.id);
                        const dotColor =
                          port.connection?.strand?.splicedToColorHex ??
                          port.connection?.strand?.colorHex;
                        return (
                          <div
                            key={port.id}
                            onMouseEnter={() => hoverPortConnection(port)}
                            onMouseLeave={clearHover}
                            className={`flex min-w-[132px] flex-col justify-between rounded-lg border px-2.5 py-2 transition ${
                              portHighlighted
                                ? "border-blue-500 bg-blue-50 ring-2 ring-blue-400"
                                : port.connection
                                ? "border-slate-200 bg-slate-50"
                                : "border-dashed border-slate-200 bg-white"
                            }`}
                          >
                            {/* Top utility row: select checkbox (free) + edit/delete */}
                            <div className="flex items-center justify-between gap-2 pb-1">
                              {!port.connection ? (
                                <input
                                  type="checkbox"
                                  aria-label={`Select ${eq.name} ${port.name}`}
                                  checked={selectedPorts.includes(port.id)}
                                  onChange={() => togglePortSelection(port.id)}
                                  className="rounded border-slate-300"
                                />
                              ) : (
                                <span className="w-3.5" aria-hidden="true" />
                              )}
                              <div className="inline-flex items-center gap-0.5">
                                {port.connection ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDisconnect(port.connection!.id)
                                    }
                                    aria-label={`Disconnect ${eq.name} ${port.name}`}
                                    title="Unplug"
                                    className="rounded p-1 text-red-500 hover:bg-red-50"
                                  >
                                    <Unplug className="h-3 w-3" />
                                  </button>
                                ) : null}
                                {!isPlanningMode || port.id < 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setModalError(null);
                                      setEditingPort({
                                        id: port.id,
                                        name: port.name,
                                        portType:
                                          port.portType as (typeof portTypes)[number],
                                        colorHex: port.colorHex ?? "",
                                        equipmentName: eq.name,
                                      });
                                    }}
                                    aria-label={`Edit port ${eq.name} ${port.name}`}
                                    className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                                  >
                                    <Pencil className="h-3 w-3" />
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDeletePort(
                                      port.id,
                                      `${eq.name} : ${port.name}`
                                    )
                                  }
                                  aria-label={`Delete port ${eq.name} ${port.name}`}
                                  className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>

                            {/* Center port icon + port name under it + connected cable label */}
                            {port.connection ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setTraceTarget({
                                    type: "port",
                                    id: port.id,
                                    label: `${eq.name} : ${port.name}`,
                                  })
                                }
                                title={`Click to trace ${eq.name} : ${port.name}`}
                                className="flex flex-col items-center gap-1 rounded py-1 text-center transition hover:bg-blue-50/70 cursor-pointer"
                              >
                                <PortIcon
                                  portType={port.portType}
                                  colorHex={port.colorHex}
                                  connected
                                />
                                <span className="font-mono text-xs font-bold text-slate-900">
                                  {port.name}
                                </span>
                                {port.connection.kind === "strand" &&
                                port.connection.strand ? (
                                  <span className="inline-flex max-w-[170px] items-center gap-1 text-[11px] font-medium text-emerald-700">
                                    <span
                                      className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-400"
                                      style={{
                                        backgroundColor:
                                          dotColor ?? "#64748b",
                                      }}
                                    />
                                    <span className="truncate">
                                      {port.connection.summary}
                                    </span>
                                  </span>
                                ) : port.connection.kind === "external" ? (
                                  <span className="max-w-[170px] truncate rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800">
                                    {port.connection.externalText}
                                  </span>
                                ) : (
                                  <span className="inline-flex max-w-[170px] items-center gap-1 text-[11px] font-medium text-blue-700">
                                    <Route className="h-3 w-3 shrink-0" />
                                    <span className="truncate">
                                      {port.connection.summary}
                                    </span>
                                  </span>
                                )}
                              </button>
                            ) : (
                              <div className="flex flex-col items-center gap-1.5 py-1 text-center">
                                <PortIcon
                                  portType={port.portType}
                                  colorHex={port.colorHex}
                                />
                                <span className="font-mono text-xs font-bold text-slate-900">
                                  {port.name}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalError(null);
                                    setConnKind(
                                      port.portType === "fiber" ||
                                        port.portType === "direct_fiber" ||
                                        port.portType === "fiber_pair" ||
                                        port.portType === "sfp"
                                        ? "strand"
                                        : availableCablesHere.length > 0
                                        ? "cable"
                                        : "port"
                                    );
                                    setConnStrandId(
                                      String(availableStrandsHere[0]?.id ?? "")
                                    );
                                    setConnCableId(
                                      String(availableCablesHere[0]?.id ?? "")
                                    );
                                    const firstOtherPort = freePortsHere.find(
                                      (fp) => fp.id !== port.id
                                    );
                                    setConnPortBId(
                                      String(firstOtherPort?.id ?? "")
                                    );
                                    setConnLabel("");
                                    setConnectPort({
                                      id: port.id,
                                      equipmentName: eq.name,
                                      portName: port.name,
                                    });
                                  }}
                                  className="rounded bg-blue-600 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-blue-700"
                                >
                                  Connect
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Wireless Links Section */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radio className="h-5 w-5 text-violet-600" />
                <h2 className="text-lg font-bold text-slate-900">
                  Wireless Links ({detail.wirelessLinks?.length ?? 0})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  const localRadios = detail.equipment.filter(
                    (e) => e.type === "wireless_radio"
                  );
                  const allRadios = detail.clusterWirelessRadios ?? [];
                  const firstLocal = localRadios[0];
                  const firstRemote = allRadios.find(
                    (r) => r.id !== firstLocal?.id
                  );
                  setWlApId(firstLocal ? String(firstLocal.id) : "");
                  setWlStationId(firstRemote ? String(firstRemote.id) : "");
                  setWlName(
                    firstLocal && firstRemote
                      ? `${firstLocal.name} ↔ ${firstRemote.name}`
                      : ""
                  );
                  setWlNotes("");
                  setWlModalOpen(true);
                }}
                disabled={
                  !detail.equipment.some((e) => e.type === "wireless_radio") ||
                  (detail.clusterWirelessRadios?.length ?? 0) < 2
                }
                title={
                  (detail.clusterWirelessRadios?.length ?? 0) < 2
                    ? "Add at least two Wireless Radio devices in this cluster first"
                    : "Create a PtP or PtMP wireless link"
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" /> Add Wireless Link
              </button>
            </div>

            {(detail.wirelessLinks?.length ?? 0) === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 bg-white p-5 text-sm text-slate-500">
                No wireless links connected to radios at {detail.site.name}.
              </p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {(detail.wirelessLinks ?? []).map((wl) => (
                  <div
                    key={wl.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-violet-200 bg-white p-3.5 shadow-2xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Radio className="h-4 w-4 shrink-0 text-violet-600" />
                        <span className="font-mono text-sm font-bold text-slate-900 truncate">
                          {wl.name}
                        </span>
                        {wl.changeStatus === "added" ? (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                            Planned
                          </span>
                        ) : null}
                      </div>
                      <div className="text-xs text-slate-600">
                        <span className="font-semibold text-slate-800">AP:</span>{" "}
                        {wl.apEquipmentName} ({wl.apSiteName}){" "}
                        <span className="text-slate-400">↔</span>{" "}
                        <span className="font-semibold text-slate-800">Station:</span>{" "}
                        {wl.stationEquipmentName} ({wl.stationSiteName})
                      </div>
                      {wl.ssid || wl.frequency || wl.channelWidth ? (
                        <div className="flex flex-wrap gap-1.5 text-[11px] font-mono text-violet-700">
                          {[wl.ssid ? `SSID: ${wl.ssid}` : null, wl.frequency, wl.channelWidth]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteWirelessLink(wl.id, wl.name)}
                      aria-label={`Delete wireless link ${wl.name}`}
                      className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Trace Modal */}
      <TraceModal target={traceTarget} onClose={() => setTraceTarget(null)} />

      <SaveDeviceTypeModal
        pending={pendingNewType}
        onClose={() => setPendingNewType(null)}
        onSaved={refresh}
      />

      {/* Add / Edit Cable Modal */}
      <ModalDialog
        open={cableModalOpen}
        onClose={() => setCableModalOpen(false)}
        title={
          editingCableId
            ? `Edit Cable: ${cableName}`
            : cableCategory === "pigtail"
            ? `Add Pigtail at ${detail.site.name}`
            : `Add Cable from ${detail.site.name}`
        }
      >
        <form onSubmit={handleCreateCable} className="space-y-4">
          {modalError ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
              {modalError}
            </p>
          ) : null}
          <div>
            <label
              htmlFor="site-cable-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Cable Name
            </label>
            <input
              id="site-cable-name"
              required
              autoFocus
              value={cableName}
              onChange={(e) => {
                setCableName(e.target.value);
                setCableNameEdited(true);
              }}
              placeholder={
                cableCategory === "pigtail"
                  ? "pg-1"
                  : cableCategory === "fiber_patch"
                  ? "fp-1"
                  : cableCategory === "ethernet"
                  ? "e3b-3o or ep-1"
                  : cableCategory === "other"
                  ? "c2-3 or c-1"
                  : "f2-3"
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="site-cable-cat"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Category
              </label>
              <select
                id="site-cable-cat"
                value={cableCategory}
                onChange={(e) => {
                  const nextCat = e.target.value as (typeof cableCategories)[number];
                  setCableCategory(nextCat);
                  if (!editingCableId && !cableNameEdited) {
                    const remoteSite = cableRemoteSiteId
                      ? detail.allSites.find((s) => String(s.id) === cableRemoteSiteId) ?? null
                      : null;
                    setCableName(
                      suggestCableName({
                        category: nextCat,
                        siteAId: detail.site.id,
                        siteAName: detail.site.name,
                        siteBId: remoteSite ? remoteSite.id : null,
                        siteBName: remoteSite ? remoteSite.name : null,
                        existingNamesAtSiteA: detail.cables
                          .filter((c) => c.siteAId === detail.site.id)
                          .map((c) => c.name),
                        existingNamesInCluster: detail.cables.map((c) => c.name),
                      })
                    );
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

            {cableCategory !== "pigtail" ? (
              <div>
                <label
                  htmlFor="site-cable-remote"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Remote Site
                </label>
                <select
                  id="site-cable-remote"
                  value={cableRemoteSiteId}
                  onChange={(e) => {
                    const nextRemoteId = e.target.value;
                    setCableRemoteSiteId(nextRemoteId);
                    if (!editingCableId && !cableNameEdited) {
                      const remoteSite = nextRemoteId
                        ? detail.allSites.find((s) => String(s.id) === nextRemoteId) ?? null
                        : null;
                      setCableName(
                        suggestCableName({
                          category: cableCategory,
                          siteAId: detail.site.id,
                          siteAName: detail.site.name,
                          siteBId: remoteSite ? remoteSite.id : null,
                          siteBName: remoteSite ? remoteSite.name : null,
                          existingNamesAtSiteA: detail.cables
                            .filter((c) => c.siteAId === detail.site.id)
                            .map((c) => c.name),
                          existingNamesInCluster: detail.cables.map((c) => c.name),
                        })
                      );
                    }
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Intra-site only</option>
                  {detail.allSites
                    .filter(
                      (s) =>
                        s.id !== detail.site.id &&
                        s.clusterId === detail.site.clusterId
                    )
                    .map((s) => (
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
              htmlFor="site-cable-notes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Notes (optional)
            </label>
            <input
              id="site-cable-notes"
              value={cableNotes}
              onChange={(e) => setCableNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          {!editingCableId ? (
            cableCategory === "fiber" ? (
              <>
                <div>
                  <label
                    htmlFor="site-cable-preset"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Singular Fibers (Strands)
                  </label>
                  <select
                    id="site-cable-preset"
                    value={cablePreset}
                    onChange={(e) =>
                      setCablePreset(e.target.value as typeof cablePreset)
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="custom">Custom comma-separated list</option>
                    <option value="4-fiber">4-fiber (TIA-598)</option>
                    <option value="6-fiber">6-fiber (TIA-598)</option>
                    <option value="12-fiber">12-fiber (TIA-598)</option>
                  </select>
                </div>
                {cablePreset === "custom" ? (
                  <div>
                    <label
                      htmlFor="site-cable-strands"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Strand Colors / Labels
                    </label>
                    <input
                      id="site-cable-strands"
                      value={customStrandsText}
                      onChange={(e) => setCustomStrandsText(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                ) : null}
              </>
            ) : cableCategory === "ethernet" || cableCategory === "fiber_patch" ? (
              <p className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600">
                {cableCategory === "ethernet"
                  ? "Ethernet cables represent a single copper link between sites and do not have fiber strand colors."
                  : "Fiber patch cables are pre-terminated patch cords connecting ports directly without splice strands."}
              </p>
            ) : null
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCableModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? "Saving..." : editingCableId ? "Save Changes" : "Create"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Bulk Add Pigtails Modal */}
      <ModalDialog
        open={bulkPigtailOpen}
        onClose={closeBulkPigtailsModal}
        title={`Add Pigtails to ${detail.site.name}`}
        subtitle="Pigtail names only need to be unique within this site. Comments appear under each pigtail name."
      >
        <form onSubmit={handleBulkCreatePigtails} className="space-y-4">
          {modalError ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
              {modalError}
            </p>
          ) : null}

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Quick Batch Generator
              </span>
              <div className="flex items-center gap-1">
                {[1, 4, 8, 12].map((presetNum) => (
                  <button
                    key={presetNum}
                    type="button"
                    onClick={() => {
                      setPigCount(String(presetNum));
                      setPigRows(
                        buildGeneratedPigtailRows(
                          pigPrefix,
                          Number(pigStart) || 1,
                          presetNum,
                          pigDefaultNotes
                        )
                      );
                    }}
                    className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
                      Number(pigCount) === presetNum
                        ? "border-blue-600 bg-blue-50 text-blue-700"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {presetNum}x
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label
                  htmlFor="pig-prefix"
                  className="block text-[11px] font-medium text-slate-600 mb-0.5"
                >
                  Prefix
                </label>
                <input
                  id="pig-prefix"
                  value={pigPrefix}
                  onChange={(e) => setPigPrefix(e.target.value)}
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label
                  htmlFor="pig-start"
                  className="block text-[11px] font-medium text-slate-600 mb-0.5"
                >
                  Start #
                </label>
                <input
                  id="pig-start"
                  type="number"
                  min={0}
                  value={pigStart}
                  onChange={(e) => setPigStart(e.target.value)}
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label
                  htmlFor="pig-count"
                  className="block text-[11px] font-medium text-slate-600 mb-0.5"
                >
                  Count
                </label>
                <input
                  id="pig-count"
                  type="number"
                  min={1}
                  max={64}
                  value={pigCount}
                  onChange={(e) => setPigCount(e.target.value)}
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label
                  htmlFor="pig-default-notes"
                  className="block text-[11px] font-medium text-slate-600 mb-0.5"
                >
                  Default Comment / Label (optional)
                </label>
                <input
                  id="pig-default-notes"
                  value={pigDefaultNotes}
                  onChange={(e) => setPigDefaultNotes(e.target.value)}
                  placeholder="e.g. ODF Tray 1"
                  className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  setPigRows(
                    buildGeneratedPigtailRows(
                      pigPrefix,
                      Number(pigStart) || 1,
                      Number(pigCount) || 1,
                      pigDefaultNotes
                    )
                  )
                }
                className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Generate
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                Pigtails to Create ({pigRows.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setPigRows((prev) => [
                    ...prev,
                    {
                      id: `pig-${Date.now()}-${prev.length}`,
                      name: `${pigPrefix}${(Number(pigStart) || 1) + prev.length}`,
                      notes: pigDefaultNotes,
                    },
                  ])
                }
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                + Add Row
              </button>
            </div>
            {pigRows.map((row, idx) => (
              <div key={row.id} className="flex items-center gap-2">
                <input
                  type="text"
                  required
                  aria-label={`Pigtail ${idx + 1} name`}
                  value={row.name}
                  onChange={(e) =>
                    setPigRows((prev) =>
                      prev.map((item) =>
                        item.id === row.id
                          ? { ...item, name: e.target.value }
                          : item
                      )
                    )
                  }
                  placeholder="pigtail-1"
                  className="w-36 rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                />
                <input
                  type="text"
                  aria-label={`Pigtail ${idx + 1} comment`}
                  value={row.notes}
                  onChange={(e) =>
                    setPigRows((prev) =>
                      prev.map((item) =>
                        item.id === row.id
                          ? { ...item, notes: e.target.value }
                          : item
                      )
                    )
                  }
                  placeholder="Site label / comment (optional)"
                  className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                {pigRows.length > 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setPigRows((prev) =>
                        prev.filter((item) => item.id !== row.id)
                      )
                    }
                    aria-label={`Remove pigtail row ${idx + 1}`}
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={closeBulkPigtailsModal}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || pigRows.length === 0}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {saving
                ? "Adding..."
                : `Create ${pigRows.length} Pigtail${pigRows.length === 1 ? "" : "s"}`}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Add Strand Modal */}
      <ModalDialog
        open={Boolean(addStrandCable)}
        onClose={() => setAddStrandCable(null)}
        title={
          addStrandCable
            ? `Add Strand to Cable ${addStrandCable.name}`
            : "Add Strand"
        }
      >
        <form onSubmit={handleAddStrand} className="space-y-4">
          {modalError ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
              {modalError}
            </p>
          ) : null}
          <div>
            <label
              htmlFor="new-strand-label"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Color / Strand Label
            </label>
            <input
              id="new-strand-label"
              required
              autoFocus
              value={newStrandLabel}
              onChange={(e) => setNewStrandLabel(e.target.value)}
              placeholder="e.g. orange, aqua, fiber-7"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddStrandCable(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
            >
              Add Strand
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Add / Edit Splice Box Modal */}
      <ModalDialog
        open={boxModalOpen}
        onClose={() => setBoxModalOpen(false)}
        title={
          editingBoxId
            ? `Edit Splice Box: ${boxName}`
            : `New Splice Box in ${detail.site.name}`
        }
      >
        <form onSubmit={handleCreateBox} className="space-y-4">
          {modalError ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
              {modalError}
            </p>
          ) : null}
          <div>
            <label
              htmlFor="box-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Splice Box Name
            </label>
            <input
              id="box-name"
              required
              autoFocus
              value={boxName}
              onChange={(e) => setBoxName(e.target.value)}
              placeholder="splicebox2"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="box-notes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Notes (optional)
            </label>
            <input
              id="box-notes"
              value={boxNotes}
              onChange={(e) => setBoxNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setBoxModalOpen(false)}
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
                : editingBoxId
                ? "Save Changes"
                : "Create Splice Box"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Add Splice Modal */}
      <ModalDialog
        open={Boolean(spliceModalBox)}
        onClose={() => setSpliceModalBox(null)}
        title={
          spliceModalBox
            ? `Splice Fibers in ${spliceModalBox.name}`
            : "Add Splice"
        }
        subtitle="Colors do not have to match — any two available strands at this site can be spliced."
      >
        <form onSubmit={handleCreateSplice} className="space-y-4">
          {modalError ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
              {modalError}
            </p>
          ) : null}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500">
              Need a pigtail to splice onto?
            </span>
            <button
              type="button"
              onClick={() => openBulkPigtailsModal(1, true)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3 w-3" /> Add Pigtail
            </button>
          </div>
          {spliceableCablesHere.length === 0 ? (
            <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              No unspliced fiber strands or pigtails are available at this site.
            </p>
          ) : (
            <>
              <SpliceFiberSelector
                legend="Fiber A"
                idPrefix="splice-a"
                cables={spliceableCablesHere}
                selectedCableId={cableAId}
                selectedStrandId={strandAId}
                otherStrandId={strandBId}
                onCableChange={(id) => handleSpliceCableChange("A", id)}
                onStrandChange={setStrandAId}
              />
              <SpliceFiberSelector
                legend="Fiber B"
                idPrefix="splice-b"
                cables={spliceableCablesHere}
                selectedCableId={cableBId}
                selectedStrandId={strandBId}
                otherStrandId={strandAId}
                onCableChange={(id) => handleSpliceCableChange("B", id)}
                onStrandChange={setStrandBId}
              />
            </>
          )}
          <div>
            <label
              htmlFor="splice-tray"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Tray # (optional)
            </label>
            <input
              id="splice-tray"
              name="tray"
              value={spliceTray}
              onChange={(e) => setSpliceTray(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSpliceModalBox(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || spliceableCablesHere.length === 0}
              className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              Create Splice
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Add / Edit Equipment Modal */}
      <ModalDialog
        open={eqModalOpen}
        onClose={() => setEqModalOpen(false)}
        title={
          editingEqId
            ? `Edit Equipment: ${eqName}`
            : `Add Equipment to ${detail.site.name}`
        }
      >
        <form onSubmit={handleCreateEquipment} className="space-y-4">
          {modalError ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
              {modalError}
            </p>
          ) : null}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="eq-type"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Category / Role
              </label>
              <select
                id="eq-type"
                value={eqType}
                onChange={(e) =>
                  handleEqRoleChange(e.target.value as (typeof equipmentTypes)[number])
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
            {!editingEqId ? (
              <div>
                <label
                  htmlFor="eq-template"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Device
                </label>
                <select
                  id="eq-template"
                  value={selectedTemplateId}
                  onChange={(e) => applyEqTemplate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
                >
                  {detail.equipmentTemplates
                    .filter((t) => t.type === eqType)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                        {t.model ? ` (${t.model})` : ""} · {t.defaultPorts.length}p
                      </option>
                    ))}
                  <option value="">Other (Custom)</option>
                </select>
              </div>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="eq-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Equipment Name
              </label>
              <input
                id="eq-name"
                required
                autoFocus
                value={eqName}
                onChange={(e) => {
                  setEqName(e.target.value);
                }}
                placeholder="sw1"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="eq-model"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Model {!editingEqId && selectedTemplateId !== "" ? "(locked to device)" : "(optional)"}
              </label>
              <input
                id="eq-model"
                value={eqModel}
                readOnly={!editingEqId && selectedTemplateId !== ""}
                onChange={(e) => setEqModel(e.target.value)}
                title={
                  !editingEqId && selectedTemplateId !== ""
                    ? "Model is tied to the selected Device"
                    : undefined
                }
                className={`w-full rounded-lg border border-slate-300 px-3 py-2 text-sm ${
                  !editingEqId && selectedTemplateId !== ""
                    ? "bg-slate-100 text-slate-500 cursor-not-allowed"
                    : ""
                }`}
              />
            </div>
          </div>
          <div>
            <label
              htmlFor="eq-notes"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Notes (optional)
            </label>
            <input
              id="eq-notes"
              value={eqNotes}
              onChange={(e) => setEqNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <WirelessConfigFields
            idPrefix="eq"
            showNetwork={eqAddressable || eqType === "wireless_radio"}
            showWireless={eqType === "wireless_radio"}
            values={eqNetWireless}
            onChange={(patch) =>
              setEqNetWireless((prev) => ({ ...prev, ...patch }))
            }
          />

          {!editingEqId ? (
            <PortBuilder
              groups={eqPortGroups}
              onChange={setEqPortGroups}
              readOnly={selectedTemplateId !== ""}
            />
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEqModalOpen(false)}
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
                : editingEqId
                ? "Save Changes"
                : "Add Equipment"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Edit Port Modal */}
      <ModalDialog
        open={Boolean(editingPort)}
        onClose={() => setEditingPort(null)}
        title={
          editingPort
            ? `Edit Port: ${editingPort.equipmentName} : ${editingPort.name}`
            : "Edit Port"
        }
      >
        {editingPort ? (
          <form onSubmit={handleUpdatePort} className="space-y-4">
            {modalError ? (
              <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
                {modalError}
              </p>
            ) : null}
            <div>
              <label
                htmlFor="edit-port-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Port Name
              </label>
              <input
                id="edit-port-name"
                required
                autoFocus
                value={editingPort.name}
                onChange={(e) =>
                  setEditingPort({ ...editingPort, name: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="edit-port-type"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Port Type
              </label>
              <select
                id="edit-port-type"
                value={editingPort.portType}
                onChange={(e) =>
                  setEditingPort({
                    ...editingPort,
                    portType: e.target.value as (typeof portTypes)[number],
                  })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {portTypes.map((pt) => (
                  <option key={pt} value={pt}>
                    {formatPortType(pt)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="edit-port-color"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Port Color (optional)
              </label>
              <PortColorSelect
                id="edit-port-color"
                ariaLabel="Port Color"
                value={editingPort.colorHex}
                onChange={(hex) =>
                  setEditingPort({
                    ...editingPort,
                    colorHex: hex,
                  })
                }
                defaultLabel="Default (no color)"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingPort(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
              >
                {saving ? "Saving..." : "Save Port"}
              </button>
            </div>
          </form>
        ) : null}
      </ModalDialog>

      {/* Add Ports Modal */}
      <ModalDialog
        open={Boolean(addPortEq)}
        onClose={() => setAddPortEq(null)}
        title={addPortEq ? `Add Ports to ${addPortEq.name}` : "Add Ports"}
      >
        <form onSubmit={handleAddPort} className="space-y-4">
          {modalError ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
              {modalError}
            </p>
          ) : null}
          <PortBuilder groups={addPortGroups} onChange={setAddPortGroups} />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddPortEq(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
            >
              Add Ports
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Connect Port Modal */}
      <ModalDialog
        open={Boolean(connectPort)}
        onClose={() => setConnectPort(null)}
        title={
          connectPort
            ? `Connect ${connectPort.equipmentName} : ${connectPort.portName}`
            : "Connect Port"
        }
      >
        <form onSubmit={handleCreateConnection} className="space-y-4">
          {modalError ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
              {modalError}
            </p>
          ) : null}

          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-slate-700 mb-1">
              Connection Target Type
            </legend>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {(["strand", "cable", "port", "external"] as const).map((k) => (
                <label
                  key={k}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 cursor-pointer font-medium text-center ${
                    connKind === k
                      ? "border-blue-600 bg-blue-50 text-blue-700"
                      : "border-slate-200 bg-white text-slate-700"
                  }`}
                >
                  <input
                    type="radio"
                    name="connKind"
                    checked={connKind === k}
                    onChange={() => setConnKind(k)}
                    className="sr-only"
                  />
                  <span>
                    {k === "strand"
                      ? "Fiber / Pigtail"
                      : k === "cable"
                      ? "Ethernet / Patch Cable"
                      : k === "port"
                      ? "Equipment Port"
                      : "Consumer Text"}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {connKind === "strand" ? (
            <div>
              <label
                htmlFor="conn-strand"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Fiber Strand / Pigtail
              </label>
              <select
                id="conn-strand"
                required
                value={connStrandId}
                onChange={(e) => setConnStrandId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select strand...</option>
                {availableStrandsHere.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.cableName} - {s.label} ({s.remote})
                  </option>
                ))}
              </select>
            </div>
          ) : connKind === "cable" ? (
            <div>
              <label
                htmlFor="conn-cable"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Ethernet / Fiber Patch Cable
              </label>
              <select
                id="conn-cable"
                required
                value={connCableId}
                onChange={(e) => setConnCableId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select cable...</option>
                {availableCablesHere.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.category} → {c.remote})
                  </option>
                ))}
              </select>
            </div>
          ) : connKind === "port" ? (
            <div>
              <label
                htmlFor="conn-portb"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Target Equipment Port
              </label>
              <select
                id="conn-portb"
                required
                value={connPortBId}
                onChange={(e) => setConnPortBId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select port...</option>
                {freePortsHere
                  .filter((p) => p.id !== connectPort?.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
              </select>
              {connectPort &&
              connPortBId &&
              detail.equipment.some((eq) =>
                eq.ports.some(
                  (p) => p.id === connectPort.id && p.portType === "ethernet"
                )
              ) &&
              detail.equipment.some((eq) =>
                eq.ports.some(
                  (p) =>
                    String(p.id) === connPortBId && p.portType === "ethernet"
                )
              ) ? (
                <p className="mt-1.5 text-[11px] text-blue-700">
                  An intra-site Ethernet cable (e.g. ep-1) will be created automatically between these two ports.
                </p>
              ) : null}
            </div>
          ) : (
            <div>
              <label
                htmlFor="conn-external"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Connected Device / Consumer Description
              </label>
              <input
                id="conn-external"
                required
                value={connExternalText}
                onChange={(e) => setConnExternalText(e.target.value)}
                placeholder="to consumer devices"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="conn-label"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Patch Note / Label (optional)
            </label>
            <input
              id="conn-label"
              value={connLabel}
              onChange={(e) => setConnLabel(e.target.value)}
              placeholder="Cat6 patch or SC/APC"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConnectPort(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
            >
              Connect
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Bulk External Label Modal */}
      <ModalDialog
        open={bulkExternalOpen}
        onClose={() => setBulkExternalOpen(false)}
        title={`Mark ${selectedPorts.length} Port(s) as Connected`}
      >
        <form onSubmit={handleBulkExternal} className="space-y-4">
          {modalError ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
              {modalError}
            </p>
          ) : null}
          <div>
            <label
              htmlFor="bulk-external-text"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              External Connection Text
            </label>
            <input
              id="bulk-external-text"
              required
              autoFocus
              value={bulkExternalText}
              onChange={(e) => setBulkExternalText(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setBulkExternalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white"
            >
              Apply to Selected Ports
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Add Wireless Link Modal */}
      <ModalDialog
        open={wlModalOpen}
        onClose={() => setWlModalOpen(false)}
        title="Add Wireless Link (PtP / PtMP)"
      >
        <form onSubmit={handleCreateWirelessLink} className="space-y-4">
          {modalError ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
              {modalError}
            </p>
          ) : null}
          <div>
            <label
              htmlFor="wl-name"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Link Name
            </label>
            <input
              id="wl-name"
              required
              value={wlName}
              onChange={(e) => setWlName(e.target.value)}
              placeholder="e.g. Backhaul POP-A ↔ Tower-B"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="wl-ap"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              AP / Bridge A Radio
            </label>
            <select
              id="wl-ap"
              required
              value={wlApId}
              onChange={(e) => setWlApId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">-- Select AP radio --</option>
              {(detail.clusterWirelessRadios ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} @ {r.siteName}
                  {r.model ? ` (${r.model})` : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="wl-station"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Station / Bridge B Radio
            </label>
            <select
              id="wl-station"
              required
              value={wlStationId}
              onChange={(e) => setWlStationId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">-- Select Station radio --</option>
              {(detail.clusterWirelessRadios ?? [])
                .filter((r) => String(r.id) !== wlApId)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} @ {r.siteName}
                    {r.model ? ` (${r.model})` : ""}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="wl-notes"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Notes (optional)
            </label>
            <input
              id="wl-notes"
              value={wlNotes}
              onChange={(e) => setWlNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setWlModalOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700"
            >
              {saving ? "Saving..." : "Create Wireless Link"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

interface SpliceableCable {
  id: number;
  name: string;
  category: "fiber" | "pigtail";
  remote: string;
  strands: SiteDetailData["cables"][number]["strands"];
}

/** Two-step cable + fiber color selector for the Add Splice modal. */
function SpliceFiberSelector({
  legend,
  idPrefix,
  cables,
  selectedCableId,
  selectedStrandId,
  otherStrandId,
  onCableChange,
  onStrandChange,
}: {
  legend: string;
  idPrefix: string;
  cables: SpliceableCable[];
  selectedCableId: string;
  selectedStrandId: string;
  otherStrandId: string;
  onCableChange: (cableId: string) => void;
  onStrandChange: (strandId: string) => void;
}) {
  const fiberCables = cables.filter((c) => c.category === "fiber");
  const pigtails = cables.filter((c) => c.category === "pigtail");
  const selectedCable =
    cables.find((c) => String(c.id) === selectedCableId) ?? null;
  const selectedStrand =
    selectedCable?.strands.find((s) => String(s.id) === selectedStrandId) ??
    null;
  const isSinglePigtail =
    selectedCable?.category === "pigtail" && selectedCable.strands.length === 1;

  return (
    <fieldset className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
      <legend className="flex items-center gap-2 px-1 text-xs font-semibold text-slate-700">
        <span>{legend}</span>
        {selectedCable && selectedStrand ? (
          <FiberBadge
            cableName={selectedCable.name}
            strandLabel={selectedStrand.label}
            colorHex={selectedStrand.colorHex}
            compact
          />
        ) : null}
      </legend>
      <div className="mt-1 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div>
          <label
            htmlFor={`${idPrefix}-cable`}
            className="mb-1 block text-xs font-medium text-slate-700"
          >
            Cable
          </label>
          <select
            id={`${idPrefix}-cable`}
            name={`${idPrefix}Cable`}
            required
            value={selectedCableId}
            onChange={(e) => onCableChange(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm user-invalid:border-red-500"
          >
            <option value="" disabled>
              Select cable...
            </option>
            {fiberCables.length > 0 ? (
              <optgroup label="Fiber Cables">
                {fiberCables.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.remote}) · {c.strands.length} free
                  </option>
                ))}
              </optgroup>
            ) : null}
            {pigtails.length > 0 ? (
              <optgroup label="Pigtails">
                {pigtails.map((c) => {
                  const onlyStrandId =
                    c.strands.length === 1 ? String(c.strands[0].id) : null;
                  const isUsedByOther =
                    onlyStrandId !== null && onlyStrandId === otherStrandId;
                  return (
                    <option
                      key={c.id}
                      value={c.id}
                      disabled={isUsedByOther}
                    >
                      {c.name}
                      {isUsedByOther ? " (selected on other side)" : ""}
                    </option>
                  );
                })}
              </optgroup>
            ) : null}
          </select>
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-strand`}
            className="mb-1 block text-xs font-medium text-slate-700"
          >
            Fiber color
          </label>
          <select
            id={`${idPrefix}-strand`}
            name={`${idPrefix}Strand`}
            required
            disabled={!selectedCable}
            value={selectedStrandId}
            onChange={(e) => onStrandChange(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm user-invalid:border-red-500 disabled:bg-slate-100 disabled:text-slate-500"
          >
            {!selectedCable ? (
              <option value="">Select cable first...</option>
            ) : isSinglePigtail ? (
              <option value={selectedCable.strands[0].id}>
                None (pigtail)
              </option>
            ) : (
              <>
                <option value="" disabled>
                  Select color...
                </option>
                {selectedCable.strands.map((s) => {
                  const isUsedByOther = String(s.id) === otherStrandId;
                  return (
                    <option
                      key={s.id}
                      value={s.id}
                      disabled={isUsedByOther}
                    >
                      {s.label}
                      {isUsedByOther ? " (selected on other side)" : ""}
                    </option>
                  );
                })}
              </>
            )}
          </select>
        </div>
      </div>
    </fieldset>
  );
}
