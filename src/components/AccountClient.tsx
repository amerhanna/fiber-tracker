"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff, KeyRound, ShieldCheck, User } from "lucide-react";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/user-rules";

interface AccountUser {
  id: number;
  username: string;
  displayName: string | null;
  isAdmin: boolean;
}

export function AccountClient({ initialUser }: { initialUser: AccountUser }) {
  const router = useRouter();
  const [user, setUser] = useState(initialUser);

  // Profile / Display Name form state
  const [displayName, setDisplayName] = useState(initialUser.displayName ?? "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  async function handleProfileSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setProfileError(null);
    setProfileSuccess(null);

    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: displayName.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setProfileError(data.error || "Failed to update display name.");
        return;
      }
      setUser(data.user);
      setDisplayName(data.user.displayName ?? "");
      setProfileSuccess("Your display name has been updated.");
      router.refresh();
    } catch {
      setProfileError("Network error while updating profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSavingPassword(true);
    setPasswordError(null);
    setPasswordSuccess(null);

    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPasswordError(data.error || "Failed to update password.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setPasswordSuccess("Your password has been updated.");
      router.refresh();
    } catch {
      setPasswordError("Network error while updating password.");
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              My Account
            </h1>
            {user.isAdmin ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                <ShieldCheck className="h-3.5 w-3.5" />
                Admin
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                Operator
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Update your own display name and password.
            {user.isAdmin ? (
              <>
                {" "}
                To create users or reset another account&apos;s password, go to{" "}
                <Link
                  href="/users"
                  className="font-medium text-blue-600 hover:underline"
                >
                  Users
                </Link>
                .
              </>
            ) : null}
          </p>
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-2 mb-4">
          <User className="h-4 w-4 text-slate-500" />
          <h2
            id="profile-heading"
            className="text-base font-semibold text-slate-900"
          >
            Profile Details
          </h2>
        </div>

        <form
          onSubmit={handleProfileSubmit}
          aria-labelledby="profile-heading"
          className="space-y-4"
        >
          {profileError ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
            >
              {profileError}
            </div>
          ) : null}

          {profileSuccess ? (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"
            >
              {profileSuccess}
            </div>
          ) : null}

          <div>
            <label
              htmlFor="account-username"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Username
            </label>
            <input
              id="account-username"
              name="username"
              type="text"
              value={user.username}
              readOnly
              aria-describedby="account-username-help"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-600"
            />
            <p
              id="account-username-help"
              className="mt-1 text-xs text-slate-500"
            >
              {user.isAdmin
                ? "The admin username is fixed and cannot be changed."
                : "Login usernames are managed by the admin user."}
            </p>
          </div>

          <div>
            <label
              htmlFor="account-display-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Display Name
            </label>
            <input
              id="account-display-name"
              name="displayName"
              type="text"
              autoComplete="name"
              maxLength={128}
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                setProfileError(null);
                setProfileSuccess(null);
              }}
              placeholder="Your name"
              className="ft-input w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {savingProfile ? "Saving..." : "Save Name"}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-2 mb-4">
          <KeyRound className="h-4 w-4 text-slate-500" />
          <h2
            id="password-heading"
            className="text-base font-semibold text-slate-900"
          >
            Change Password
          </h2>
        </div>

        <form
          onSubmit={handlePasswordSubmit}
          aria-labelledby="password-heading"
          className="space-y-4"
        >
          {passwordError ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
            >
              {passwordError}
            </div>
          ) : null}

          {passwordSuccess ? (
            <div
              role="status"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"
            >
              {passwordSuccess}
            </div>
          ) : null}

          <div>
            <label
              htmlFor="account-current-password"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Current Password <span aria-hidden="true">*</span>
            </label>
            <div className="relative">
              <input
                id="account-current-password"
                name="currentPassword"
                type={showCurrentPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  setPasswordError(null);
                  setPasswordSuccess(null);
                }}
                className="ft-input w-full rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-10 text-sm text-slate-900"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPassword((v) => !v)}
                aria-pressed={showCurrentPassword}
                aria-label={
                  showCurrentPassword
                    ? "Hide current password"
                    : "Show current password"
                }
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                {showCurrentPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="account-new-password"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              New Password <span aria-hidden="true">*</span>
            </label>
            <p
              id="account-new-password-hint"
              className="mb-1.5 text-xs text-slate-500"
            >
              At least {MIN_PASSWORD_LENGTH} characters.
            </p>
            <div className="relative">
              <input
                id="account-new-password"
                name="newPassword"
                type={showNewPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={MIN_PASSWORD_LENGTH}
                maxLength={MAX_PASSWORD_LENGTH}
                aria-describedby="account-new-password-hint"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setPasswordError(null);
                  setPasswordSuccess(null);
                }}
                className="ft-input w-full rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-10 text-sm text-slate-900"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((v) => !v)}
                aria-pressed={showNewPassword}
                aria-label={
                  showNewPassword ? "Hide new password" : "Show new password"
                }
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                {showNewPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPassword}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {savingPassword ? "Updating..." : "Update Password"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
