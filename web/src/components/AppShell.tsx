"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { ComponentType } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Sparkles,
  History,
  Users,
  Activity,
  BarChart3,
  Settings,
  LogOut,
  GitCompare,
  Building2,
  CalendarClock,
  PlusCircle,
  Menu,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { NotificationsBell } from "@/components/NotificationsBell";

type NavItem = {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
};

// Core workspace routes — all four must always be reachable from the shell.
const CORE_NAV: NavItem[] = [
  { href: "/audits/new", label: "New Audit", icon: PlusCircle },
  { href: "/audits/compare", label: "Compare", icon: GitCompare },
  { href: "/clients", label: "Clients", icon: Building2 },
  { href: "/schedules", label: "Schedules", icon: CalendarClock },
];

const SECONDARY_NAV: NavItem[] = [
  { href: "/history", label: "History", icon: History },
  { href: "/usage", label: "Usage", icon: BarChart3 },
];

const ADMIN_NAV: NavItem[] = [
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/activity", label: "Activity", icon: Activity },
  { href: "/admin/usage", label: "Team Usage", icon: BarChart3 },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

export interface SessionUser {
  id: string;
  email: string;
  name?: string | null;
  role: "SUPER_ADMIN" | "ADMIN" | "MEMBER" | "VIEWER";
}

function isActivePath(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  if (href === "/audits/new") return pathname === "/audits/new";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLink({
  item,
  pathname,
  compact,
  onNavigate,
}: {
  item: NavItem;
  pathname: string | null;
  compact?: boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  const active = isActivePath(pathname, item.href);
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 transition ${
        active
          ? "bg-sky-500/15 text-sky-200"
          : "text-slate-300 hover:bg-slate-800/60 hover:text-white"
      } ${compact ? "text-xs" : ""}`}
    >
      <Icon className="h-4 w-4" /> {item.label}
    </Link>
  );
}

// Guards against double-rendering the navigation when a page that wraps itself in
// <AppShell> is also placed under a layout that provides one.
const ShellContext = createContext(false);

export function AppShell({ children }: { children: React.ReactNode }) {
  const nested = useContext(ShellContext);
  if (nested) return <>{children}</>;
  return (
    <ShellContext.Provider value={true}>
      <AppShellFrame>{children}</AppShellFrame>
    </ShellContext.Provider>
  );
}

function AppShellFrame({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    api
      .get("/api/auth/me")
      .then((res) => setUser(res.data.user))
      .catch(() => router.replace("/login"))
      .finally(() => setChecking(false));
  }, [router]);

  async function handleLogout() {
    await api.post("/api/auth/logout").catch(() => {});
    router.replace("/login");
  }

  if (checking || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-400">
        Verifying session...
      </div>
    );
  }

  const isAdmin = user.role === "ADMIN" || user.role === "SUPER_ADMIN";
  const navItems = [...CORE_NAV, ...SECONDARY_NAV, ...(isAdmin ? ADMIN_NAV : [])];

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-sky-500/20 border border-sky-400/30 flex items-center justify-center">
                <Sparkles className="h-4 w-4 text-sky-400" />
              </div>
              <span className="font-bold text-lg text-white">VisionAudit</span>
              <span className="hidden sm:inline text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-400/30">
                Unified AI
              </span>
            </Link>

            <nav aria-label="Primary" className="hidden xl:flex items-center gap-1 text-sm">
              {navItems.map((item) => (
                <NavLink key={item.href} item={item} pathname={pathname} />
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <NotificationsBell />
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="md:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/70 transition"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <div className="text-right hidden sm:block">
              <p className="text-xs font-medium text-white">{user.name || user.email}</p>
              <p className="text-[11px] text-sky-400 uppercase">{user.role}</p>
            </div>
            <button
              onClick={handleLogout}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition"
              title="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Below xl: wrapping nav (no scrollbar). Below md it collapses behind the menu button. */}
        <div className={`xl:hidden border-t border-slate-800/80 ${menuOpen ? "block" : "hidden md:block"}`}>
          <nav
            aria-label="Primary (compact)"
            className="mx-auto grid max-w-7xl grid-cols-2 gap-1 px-4 py-2 text-sm sm:px-6 md:flex md:flex-wrap md:items-center"
          >
            {navItems.map((item) => (
              <NavLink key={item.href} item={item} pathname={pathname} compact onNavigate={() => setMenuOpen(false)} />
            ))}
          </nav>
        </div>
      </header>
      <main className="flex-1 min-w-0 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">{children}</main>
    </div>
  );
}
