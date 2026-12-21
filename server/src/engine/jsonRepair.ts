/**
 * jsonRepair.ts — fault-tolerant parsing of LLM JSON output.
 * Port of the Python engine's _clean_json_response / _auto_close_json /
 * _trim_and_close_json / _robust_json_loads.
 */

/** Escapes raw control characters inside JSON strings (Python's json.loads(strict=False)). */
function escapeControlChars(s: string): string {
  let out = "";
  let inString = false;
  let escape = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (escape) {
      out += ch;
      escape = false;
      continue;
    }
    if (ch === "\\") {
      out += ch;
      if (inString) escape = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      out += ch;
      continue;
    }
    if (inString && ch.charCodeAt(0) < 0x20) {
      if (ch === "\n") out += "\\n";
      else if (ch === "\r") out += "\\r";
      else if (ch === "\t") out += "\\t";
      else out += `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`;
      continue;
    }
    out += ch;
  }
  return out;
}

function tryParse(s: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(escapeControlChars(s));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function cleanJsonResponse(rawText: string): string {
  let text = rawText.trim();
  if (text.includes("```")) {
    const m = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(text);
    if (m) {
      text = m[1]!.trim();
    } else {
      text = text.replace(/^```(?:json)?\n?/i, "").replace(/\n?```$/, "").trim();
    }
  }
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first !== -1) {
    text = last !== -1 && last > first ? text.slice(first, last + 1) : text.slice(first);
  }
  return text.trim();
}

export function autoCloseJson(jsonStr: string): string {
  let s = jsonStr.trim();
  const stack: string[] = [];
  let inString = false;
  let escape = false;
  for (const ch of s) {
    if (escape) {
      escape = false;
      continue;
    }
    if (ch === "\\") {
      escape = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === "{" || ch === "[") stack.push(ch);
    else if (ch === "}" && stack[stack.length - 1] === "{") stack.pop();
    else if (ch === "]" && stack[stack.length - 1] === "[") stack.pop();
  }
  if (inString) s += '"';
  s = s.trim().replace(/,\s*$/, "");
  for (const open of [...stack].reverse()) s += open === "{" ? "}" : "]";
  return s;
}

export function trimAndCloseJson(jsonStr: string): string {
  let s = jsonStr.trim();
  for (let i = 0; i < 6; i++) {
    const lastDelim = Math.max(s.lastIndexOf(","), s.lastIndexOf("}"), s.lastIndexOf("]"));
    if (lastDelim <= Math.floor(s.length / 4)) break;
    s = s.slice(0, lastDelim).trim();
    const closed = autoCloseJson(s);
    if (tryParse(closed)) return closed;
  }
  return autoCloseJson(jsonStr);
}

export function robustJsonLoads(rawText: string): Record<string, unknown> {
  const cleaned = cleanJsonResponse(rawText);

  let parsed = tryParse(cleaned);
  if (parsed) return parsed;

  let fixed = cleaned.replace(/,\s*([}\]])/g, "$1");
  parsed = tryParse(fixed);
  if (parsed) return parsed;

  fixed = fixed.replace(/("|\d|true|false|null|\]|\})\s*\n\s*(")/g, "$1,\n$2").replace(/,\s*([}\]])/g, "$1");
  parsed = tryParse(fixed);
  if (parsed) return parsed;

  parsed = tryParse(autoCloseJson(fixed));
  if (parsed) return parsed;

  parsed = tryParse(trimAndCloseJson(fixed));
  if (parsed) return parsed;

  throw new Error("Gemini returned unparseable JSON structure.");
}
