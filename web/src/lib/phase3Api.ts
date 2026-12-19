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
