"use client";

import { useState } from "react";
import type { TemplatePortDef } from "@/db/schema";
import { formatEquipmentType } from "@/lib/colors";
import { ModalDialog } from "./ModalDialog";

export interface PendingNewDeviceType {
  suggestedName: string;
  type: string;
  model: string | null;
  addressable: boolean;
  defaultPorts: TemplatePortDef[];
  notes: string | null;
}

export function SaveDeviceTypeModal({
  pending,
  onClose,
  onSaved,
}: {
  pending: PendingNewDeviceType | null;
  onClose: () => void;
  onSaved: () => Promise<unknown> | void;
}) {
  const [templateName, setTemplateName] = useState("");
  const [prevPending, setPrevPending] = useState<PendingNewDeviceType | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (pending !== prevPending) {
    setPrevPending(pending);
    setTemplateName(pending?.suggestedName ?? "");
    setError(null);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!pending || !templateName.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/equipment-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: templateName.trim(),
          type: pending.type,
          model: pending.model,
          addressable: pending.addressable,
          defaultPorts: pending.defaultPorts,
          notes: pending.notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save device type");
        return;
      }
      await onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalDialog
      open={Boolean(pending)}
      onClose={onClose}
      title="Save as Reusable Device Type?"
      subtitle={
        pending
          ? `Role: ${formatEquipmentType(pending.type)} · ${pending.defaultPorts.length} port(s)`
          : undefined
      }
    >
      <form onSubmit={handleSave} className="space-y-4">
        {error ? (
          <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
            {error}
          </p>
        ) : null}
        <p className="text-xs text-slate-600">
          You added this equipment using <strong>Other (Custom)</strong>. Would you
          like to save its model, role, and ports as a new Device Type?
        </p>
        <div>
          <label
            htmlFor="new-device-type-name"
            className="mb-1 block text-xs font-medium text-slate-700"
          >
            Device Type Name
          </label>
          <input
            id="new-device-type-name"
            required
            autoFocus
            value={templateName}
            onChange={(e) => setTemplateName(e.target.value)}
            placeholder="e.g. MikroTik hEX S, Ubiquiti EdgeSwitch 8"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Skip
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Device Type"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
