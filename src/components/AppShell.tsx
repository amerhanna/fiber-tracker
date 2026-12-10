"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Cable,
  Cpu,
  GitFork,
  Layers,
  LogOut,
  MapPin,
  Network,
  Route,
  UserCog,
  Users,
} from "lucide-react";

interface AppShellProps {
  user: {
    userId: number;
    username: string;
    displayName: string | null;
    isAdmin: boolean;
  };
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { href: "/", label: "Sites & Map", icon: MapPin },
  { href: "/strands", label: "Strand View", icon: Route },
  { href: "/cables", label: "Cables & Fibers", icon: Cable },
  { href: "/splice-boxes", label: "Splice Boxes", icon: GitFork },
  { href: "/equipment", label: "Equipment & Ports", icon: Cpu },
  { href: "/device-types", label: "Device Types", icon: Layers },
  { href: "/users", label: "Users", icon: Users },
  { href: "/account", label: "My Account", icon: UserCog },
];

export function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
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
              <div className="text-[11px] text-slate-500">ISP Topology & Splices</div>
            </div>
          </Link>
        </div>

        <nav
          aria-label="Primary"
          className="flex md:flex-col gap-1 overflow-x-auto p-3 flex-1"
        >
          {NAV_ITEMS.map((item) => {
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
              </Link>
            );
          })}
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

      <main className="flex-1 min-w-0 p-4 md:p-7 max-w-7xl w-full mx-auto">
        {children}
      </main>
    </div>
  );
}
