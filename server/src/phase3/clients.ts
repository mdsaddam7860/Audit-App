export interface ClientInput {
  name: string;
  notes?: string;
  tags?: string[];
  defaultTargets?: Record<string, string>;
  competitors?: string[];
}

export interface NormalizedClient {
  name: string;
  notes: string;
  tags: string[];
  defaultTargets: Record<string, string>;
  competitors: string[];
}

export function normalizeClientInput(input: ClientInput): NormalizedClient {
  const name = input.name.trim().slice(0, 120);
  if (!name) throw new Error("Client name is required");

  const notes = (input.notes ?? "").trim().slice(0, 2000);
  const tags = Array.from(
    new Set((input.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean))
  ).slice(0, 20);

  const defaultTargets: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.defaultTargets ?? {})) {
    if (typeof v === "string" && v.trim()) {
      defaultTargets[k.toLowerCase()] = v.trim();
    }
  }

  const competitors = Array.from(
    new Set((input.competitors ?? []).map((c) => c.trim()).filter(Boolean))
  ).slice(0, 3);

  return { name, notes, tags, defaultTargets, competitors };
}
