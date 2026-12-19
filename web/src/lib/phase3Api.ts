"use client";

import { apiFetch } from "@/lib/apiClient";
import type { ChecklistRow } from "@/components/ChecklistPanel";

export interface ShareLinkResponse {
  url: string;
  token?: string;
  expiresAt?: string;
}

export interface NotificationItem {
  id: string;
  title?: string;
  message: string;
  read: boolean;
  createdAt?: string | null;
}

export interface ClientRecord {
  id: string;
  name: string;
  notes?: string;
  tags?: string[];
  competitors?: string[];
  defaultTargets?: Record<string, string>;
  createdAt?: string;
}

export interface ScheduleRecord {
  id: string;
  clientId: string;
  frequency: "weekly" | "monthly" | "custom";
  cronExpression: string;
  timezone: string;
  paused: boolean;
  lastRunAt?: string | null;
  createdAt?: string;
}

export interface CompareAuditRecord {
  id: string;
  status: string;
  overallScore?: number | null;
  inputs?: Record<string, unknown>;
  resultJson?: Record<string, unknown>;
  createdAt?: string;
  completedAt?: string | null;
}

export async function createShareLink(auditId: string): Promise<ShareLinkResponse> {
  return apiFetch<ShareLinkResponse>(
    `/audits/${encodeURIComponent(auditId)}/share`,
    { method: "POST" }
  );
}

export async function fetchChecklist(auditId: string): Promise<ChecklistRow[]> {
  const res = await apiFetch<{ items?: ChecklistRow[]; checklist?: ChecklistRow[] }>(
    `/audits/${encodeURIComponent(auditId)}/checklist`
  );
  return res.items ?? res.checklist ?? [];
}

export async function updateChecklistItem(
  auditId: string,
  itemId: string,
  status: ChecklistRow["status"]
): Promise<void> {
  await apiFetch(
    `/audits/${encodeURIComponent(auditId)}/checklist/${encodeURIComponent(itemId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }
  );
}

export async function fetchNotifications(): Promise<NotificationItem[]> {
  const res = await apiFetch<{
    items?: NotificationItem[];
    notifications?: NotificationItem[];
  }>("/notifications");
  return res.items ?? res.notifications ?? [];
}

export async function markNotificationRead(id: string): Promise<void> {
  await apiFetch(`/notifications/${encodeURIComponent(id)}/read`, {
    method: "PATCH",
  });
}

export async function markAllNotificationsRead(): Promise<void> {
  await apiFetch("/notifications/read-all", {
    method: "POST",
  });
}

export async function fetchClients(): Promise<ClientRecord[]> {
  const res = await apiFetch<{ clients?: ClientRecord[] }>("/clients");
  return res.clients ?? [];
}

export async function createClient(payload: {
  name: string;
  notes?: string;
  tags?: string[];
  competitors?: string[];
}): Promise<ClientRecord> {
  const res = await apiFetch<{ client: ClientRecord }>("/clients", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return res.client;
}

export async function fetchSchedules(): Promise<ScheduleRecord[]> {
  const res = await apiFetch<{ schedules?: ScheduleRecord[] }>("/schedules");
  return res.schedules ?? [];
}

export async function createSchedule(payload: {
  clientId: string;
  frequency: "weekly" | "monthly" | "custom";
  cronExpression?: string;
  timezone: string;
  paused?: boolean;
}): Promise<ScheduleRecord> {
  const res = await apiFetch<{ schedule: ScheduleRecord }>("/schedules", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return res.schedule;
}

export async function fetchAuditCompare(ids: string[]): Promise<CompareAuditRecord[]> {
  const clean = Array.from(new Set(ids.map((s) => s.trim()).filter(Boolean)));
  if (!clean.length) return [];
  const res = await apiFetch<{ audits?: CompareAuditRecord[] }>(
    `/audits/compare?ids=${encodeURIComponent(clean.join(","))}`
  );
  return res.audits ?? [];
}
