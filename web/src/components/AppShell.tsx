"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
} from "lucide-react";
import { api } from "@/lib/api";
import { NotificationsBell } from "@/components/NotificationsBell";

const NAV_ITEMS = [
  { href: "/audits/new", label: "New Audit" },
  { href: "/audits/compare", label: "Compare" },
  { href: "/clients", label: "Clients" },
  { href: "/schedules", label: "Schedules" },
];

export interface SessionUser {
  id: string;
  email: string;
  name?: string | null;
  role: "ADMIN" | "MEMBER" | "VIEWER";
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [checking, setChecking] = useState(true);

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

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-6">
            <Link href="/audits/new" className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-sky-500/20 border border-sky-400/30 flex items-center justify-center">
                <Sparkles className="h-4 w-4 text-sky-400" />
              </div>
              <span className="font-bold text-lg text-white">VisionAudit</span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-400/30">
                Unified AI
              </span>
            </Link>

            <nav className="hidden md:flex items-center gap-1 text-sm">
              <Link
                href="/audits/new"
                className="px-3 py-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/60"
              >
                New Audit
              </Link>
              <Link
                href="/history"
                className="px-3 py-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/60 flex items-center gap-1.5"
              >
                <History className="h-4 w-4" /> History
              </Link>
              <Link
                href="/audits/compare"
                className="px-3 py-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/60 flex items-center gap-1.5"
              >
                <GitCompare className="h-4 w-4" /> Compare
              </Link>
              <Link
                href="/clients"
                className="px-3 py-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/60 flex items-center gap-1.5"
              >
                <Building2 className="h-4 w-4" /> Clients
              </Link>
              <Link
                href="/schedules"
                className="px-3 py-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/60 flex items-center gap-1.5"
              >
                <CalendarClock className="h-4 w-4" /> Schedules
              </Link>
              <Link
                href="/usage"
                className="px-3 py-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/60 flex items-center gap-1.5"
              >
                <BarChart3 className="h-4 w-4" /> Usage
              </Link>
              {user.role === "ADMIN" && (
                <>
                  <Link
                    href="/admin/users"
                    className="px-3 py-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/60 flex items-center gap-1.5"
                  >
                    <Users className="h-4 w-4" /> Users
                  </Link>
                  <Link
                    href="/admin/activity"
                    className="px-3 py-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/60 flex items-center gap-1.5"
                  >
                    <Activity className="h-4 w-4" /> Activity
                  </Link>
                  <Link
                    href="/admin/usage"
                    className="px-3 py-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/60 flex items-center gap-1.5"
                  >
                    <BarChart3 className="h-4 w-4" /> Team Usage
                  </Link>
                  <Link
                    href="/admin/settings"
                    className="px-3 py-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/60 flex items-center gap-1.5"
                  >
                    <Settings className="h-4 w-4" /> Settings
                  </Link>
                </>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <NotificationsBell />
            <div className="text-right hidden sm:block">
              <p className="text-xs font-medium text-white">
                {user.name || user.email}
              </p>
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
      </header>
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8">
        {children}
      </main>
    </div>
  );
}
