export type ChecklistStatus = "OPEN" | "IN_PROGRESS" | "DONE" | "DISMISSED";

export interface ChecklistItem {
  id: string;
  channel: string;
  title: string;
  status: ChecklistStatus;
  assigneeId?: string | null;
  dueDate?: string | null;
  notes?: string;
}

export function carryForwardChecklist(
  previousItems: ChecklistItem[],
  passingChecks: Array<{ channel: string; title: string }>
): { carried: ChecklistItem[]; autoResolvedIds: string[] } {
  const passSet = new Set(
    passingChecks.map((c) => `${c.channel.toLowerCase()}::${c.title.trim().toLowerCase()}`)
  );

  const carried: ChecklistItem[] = [];
  const autoResolvedIds: string[] = [];

  for (const item of previousItems) {
    if (item.status === "DONE" || item.status === "DISMISSED") continue;
    const key = `${item.channel.toLowerCase()}::${item.title.trim().toLowerCase()}`;
    if (passSet.has(key)) {
      autoResolvedIds.push(item.id);
    } else {
      carried.push(item);
    }
  }

  return { carried, autoResolvedIds };
}
