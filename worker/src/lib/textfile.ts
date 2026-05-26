// Tiny parsers for the curated text-file lists in worker/src/*.txt.
// Format: one entry per line. Lines starting with `#` are comments.
// Blank lines and trailing whitespace are ignored. Entries are lowercased.

export function parseList(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const lower = line.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(lower);
  }
  return out;
}

// Two whitespace-separated tokens per line: "source target".
// Same comment/blank rules as parseList.
export function parseMap(text: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;
    const source = parts[0]!.toLowerCase();
    const target = parts[1]!.toLowerCase();
    if (!source || !target) continue;
    map.set(source, target);
  }
  return map;
}
