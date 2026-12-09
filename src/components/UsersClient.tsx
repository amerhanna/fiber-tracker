"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { ModalDialog } from "./ModalDialog";

interface UserRow {
  id: number;
  username: string;
  displayName: string | null;
}

export function UsersClient({
  initialUsers,
  currentUserId,
}: {
  initialUsers: UserRow[];
  currentUserId: number;
}) {
  const router = useRouter();
  const [users, setUsers] = useState(initialUsers);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function refresh() {
    const res = await fetch("/api/users");
    if (res.ok) {
      const json = await res.json();
      setUsers(json.users);
      router.refresh();
    }
  }

  function openCreate() {
    setEditing(null);
    setUsername("");
    setDisplayName("");
    setPassword("");
    setError(null);
    setModalOpen(true);
  }

  function openEdit(u: UserRow) {
    setEditing(u);
    setUsername(u.username);
    setDisplayName(u.displayName ?? "");
    setPassword("");
    setError(null);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const url = editing ? `/api/users/${editing.id}` : "/api/users";
      const method = editing ? "PATCH" : "POST";
      const payload: Record<string, unknown> = {
        username,
        displayName: displayName || null,
      };
      if (!editing || password.trim().length > 0) {
        payload.password = password;
      }

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save user");
        return;
      }
      setModalOpen(false);
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(u: UserRow) {
    if (!confirm(`Delete user "${u.username}"?`)) return;
    const res = await fetch(`/api/users/${u.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || "Failed to delete user");
      return;
    }
    await refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Users
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Any signed-in operator can create, edit, reset passwords for, or remove accounts.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" /> New User
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Operator user accounts</caption>
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">
                Username
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Display Name
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => (
              <tr key={u.id}>
                <th scope="row" className="px-4 py-3 font-mono font-bold text-slate-900">
                  {u.username}
                  {u.id === currentUserId ? (
                    <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 font-sans text-[11px] font-medium text-blue-700">
                      you
                    </span>
                  ) : null}
                </th>
                <td className="px-4 py-3 text-slate-600">
                  {u.displayName || "—"}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(u)}
                      aria-label={`Edit user ${u.username}`}
                      className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    {u.id !== currentUserId ? (
                      <button
                        type="button"
                        onClick={() => handleDelete(u)}
                        aria-label={`Delete user ${u.username}`}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    ) : null}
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
        title={editing ? `Edit User: ${editing.username}` : "Create User"}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {error ? (
            <p className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700">
              {error}
            </p>
          ) : null}
          <div>
            <label
              htmlFor="u-username"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Username
            </label>
            <input
              id="u-username"
              required
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="u-display"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Display Name (optional)
            </label>
            <input
              id="u-display"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="u-password"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              {editing ? "New Password (leave blank to keep)" : "Password"}
            </label>
            <input
              id="u-password"
              type="password"
              required={!editing}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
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
              {saving ? "Saving..." : editing ? "Save Changes" : "Create User"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
