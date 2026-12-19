"use client";

import React, { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
} from "@/lib/phase3Api";

export function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const list = await fetchNotifications();
        if (active) setItems(list);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Could not load notifications."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const unreadCount = items.filter((n) => !n.read).length;

  async function handleMarkRead(id: string) {
    const prev = items;
    setItems((curr) =>
      curr.map((item) => (item.id === id ? { ...item, read: true } : item))
    );
    try {
      await markNotificationRead(id);
    } catch {
      setItems(prev);
    }
  }

  async function handleMarkAllRead() {
    if (!unreadCount) return;
    const prev = items;
    setItems((curr) => curr.map((item) => ({ ...item, read: true })));
    try {
      await markAllNotificationsRead();
    } catch {
      setItems(prev);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Notifications"
        className="relative p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-sky-500 px-1 font-mono text-[10px] font-bold text-slate-950">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-800 bg-slate-950 shadow-2xl z-50 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
            <span className="text-xs font-semibold text-white">
              Notifications
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                className="text-[11px] text-sky-400 hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/70">
            {loading && (
              <p className="p-4 text-xs text-slate-400">Loading...</p>
            )}
            {error && (
              <p role="alert" className="p-4 text-xs text-rose-300">
                {error}
              </p>
            )}
            {!loading && !error && items.length === 0 && (
              <p className="p-4 text-xs text-slate-400">No notifications yet.</p>
            )}
            {items.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => void handleMarkRead(n.id)}
                className={`w-full text-left px-4 py-3 text-xs transition hover:bg-slate-900/70 ${
                  n.read ? "text-slate-400" : "text-slate-100 bg-slate-900/40"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium leading-snug">
                    {n.title || n.message}
                  </span>
                  {!n.read && (
                    <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-sky-400" />
                  )}
                </div>
                {n.title && n.message && (
                  <p className="mt-1 text-[11px] text-slate-400 line-clamp-2">
                    {n.message}
                  </p>
                )}
                {n.createdAt && (
                  <p className="mt-1 font-mono text-[10px] text-slate-500">
                    {String(n.createdAt).slice(0, 16).replace("T", " ")}
                  </p>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
