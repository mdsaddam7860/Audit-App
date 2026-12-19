"use client";

import { apiFetch } from "@/lib/apiClient";
import type { ChecklistRow } from "@/components/ChecklistPanel";

export interface ShareLinkResponse {
  url: string;
  token?: string;
  expiresAt?: string;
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
