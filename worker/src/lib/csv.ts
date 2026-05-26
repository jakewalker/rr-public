// Minimal RFC4180-ish CSV parser. Handles quoted fields, escaped quotes ("")
// inside quoted fields, CR/LF/CRLF line endings, and trailing newlines.
// Returns rows as string arrays. The caller maps header row -> objects.

export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let i = 0;
  let inQuotes = false;
  const len = input.length;

  while (i < len) {
    const ch = input[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === ",") {
      row.push(field);
      field = "";
      i++;
      continue;
    }
    if (ch === "\r") {
      // Treat \r or \r\n as one line ending
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
      i++;
      if (input[i] === "\n") i++;
      continue;
    }
    if (ch === "\n") {
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
      i++;
      continue;
    }
    field += ch;
    i++;
  }

  // Flush trailing field/row (only if there was any content)
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  // Drop a final empty row produced by a trailing newline
  if (rows.length > 0 && rows[rows.length - 1]!.length === 1 && rows[rows.length - 1]![0] === "") {
    rows.pop();
  }
  return rows;
}

export function csvToObjects(input: string): Record<string, string>[] {
  const rows = parseCsv(input);
  if (rows.length === 0) return [];
  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const out: Record<string, string>[] = [];
  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r]!;
    const obj: Record<string, string> = {};
    for (let c = 0; c < header.length; c++) {
      obj[header[c]!] = (cells[c] ?? "").trim();
    }
    out.push(obj);
  }
  return out;
}
