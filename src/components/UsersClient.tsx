"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Pencil, Plus, ShieldCheck, Trash2, UserCog } from "lucide-react";
import {
  isAdminUsername,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
} from "@/lib/user-rules";
import { ModalDialog } from "./ModalDialog";

interface UserRow {
  id: number;
  username: string;
  displayName: string | null;
}

export function UsersClient({
  initialUsers,
  currentUserId,
  isAdmin,
}: {
  initialUsers: UserRow[];
  currentUserId: number;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [users, setUsers] = useState(initialUsers);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<UserRow | null>(null);
  const [deleting, setDeleting] = useState(false);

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
    setShowPassword(false);
    setError(null);
    setPageError(null);
    setModalOpen(true);
  }

  function openEdit(u: UserRow) {
    setEditing(u);
    setUsername(u.username);
    setDisplayName(u.displayName ?? "");
    setPassword("");
    setShowPassword(false);
    setError(null);
    setPageError(null);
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
        displayName: displayName.trim() || null,
      };
      if (!editing || !isAdminUsername(editing.username)) {
        payload.username = username;
      }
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

  async function handleConfirmDelete() {
    if (!confirmDeleteUser) return;
    setDeleting(true);
    setPageError(null);
    try {
      const res = await fetch(`/api/users/${confirmDeleteUser.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setPageError(data.error || "Failed to delete user");
        setConfirmDeleteUser(null);
        return;
      }
      setConfirmDeleteUser(null);
      await refresh();
    } finally {
      setDeleting(false);
    }
  }

  const editingAdmin = editing ? isAdminUsername(editing.username) : false;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Users
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {isAdmin
              ? "As admin, you can create users, edit accounts, reset passwords, or remove users."
              : "Only the admin user can create users, reset passwords, or remove accounts."}
          </p>
        </div>
        {isAdmin ? (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" /> New User
          </button>
        ) : (
          <Link
            href="/account"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <UserCog className="h-4 w-4" /> My Account
          </Link>
        )}
      </div>

      {pageError ? (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
        >
          {pageError}
        </div>
      ) : null}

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
            {users.map((u) => {
              const rowIsAdmin = isAdminUsername(u.username);
              const isSelf = u.id === currentUserId;

              return (
                <tr key={u.id}>
                  <th
                    scope="row"
                    className="px-4 py-3 font-mono font-bold text-slate-900"
                  >
                    {u.username}
                    {rowIsAdmin ? (
                      <span className="ml-2 inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 font-sans text-[11px] font-medium text-amber-800">
                        <ShieldCheck className="h-3 w-3" />
                        admin
                      </span>
                    ) : null}
                    {isSelf ? (
                      <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 font-sans text-[11px] font-medium text-blue-700">
                        you
                      </span>
                    ) : null}
                  </th>
                  <td className="px-4 py-3 text-slate-600">
                    {u.displayName || "—"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {isAdmin ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(u)}
                          aria-label={`Edit user or reset password for ${u.username}`}
                          className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        {!isSelf && !rowIsAdmin ? (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteUser(u)}
                            aria-label={`Delete user ${u.username}`}
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ) : null}
                      </div>
                    ) : isSelf ? (
                      <Link
                        href="/account"
                        className="text-xs font-medium text-blue-600 hover:underline"
                      >
                        Edit my profile
                      </Link>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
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
            <p
              role="alert"
              className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700"
            >
              {error}
            </p>
          ) : null}
          <div>
            <label
              htmlFor="u-username"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Username <span aria-hidden="true">*</span>
            </label>
            <input
              id="u-username"
              name="username"
              type="text"
              required
              disabled={editingAdmin}
              autoFocus={!editingAdmin}
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="ft-input w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500"
            />
            {editingAdmin ? (
              <p className="mt-1 text-xs text-slate-500">
                The admin username cannot be changed.
              </p>
            ) : null}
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
              name="displayName"
              type="text"
              autoComplete="name"
              maxLength={128}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="ft-input w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="u-password"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              {editing ? "Reset Password (leave blank to keep)" : "Password"}
              {!editing ? <span aria-hidden="true"> *</span> : null}
            </label>
            <p id="u-password-hint" className="mb-1.5 text-xs text-slate-500">
              At least {MIN_PASSWORD_LENGTH} characters.
            </p>
            <div className="relative">
              <input
                id="u-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required={!editing}
                minLength={
                  !editing || password.length > 0
                    ? MIN_PASSWORD_LENGTH
                    : undefined
                }
                maxLength={MAX_PASSWORD_LENGTH}
                aria-describedby="u-password-hint"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="ft-input w-full rounded-lg border border-slate-300 py-2 pl-3 pr-10 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-pressed={showPassword}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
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
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? "Saving..." : editing ? "Save Changes" : "Create User"}
            </button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={confirmDeleteUser !== null}
        onClose={() => setConfirmDeleteUser(null)}
        title="Delete User"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Delete user{" "}
            <span className="font-mono font-semibold text-slate-900">
              {confirmDeleteUser?.username}
            </span>
            ? They will immediately lose access.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteUser(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              disabled={deleting}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {deleting ? "Deleting..." : "Delete User"}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
