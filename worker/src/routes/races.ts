import type { Env, RaceRow, SiteRow } from "../types";
import { resolveSession } from "../lib/auth";
import { csvToObjects } from "../lib/csv";
import { ulid } from "../lib/ids";
import { json, jsonError, noContent } from "../lib/responses";
import {
  coerceBool,
  containsProfanity,
  isValidIsoDate,
  kmToMiles,
  milesToKm,
  parseTimeToSeconds,
} from "../lib/validate";

interface RaceInput {
  name?: unknown;
  date?: unknown;
  distance_km?: unknown;
  distance_mi?: unknown;
  distanceKm?: unknown;
  distanceMi?: unknown;
  time?: unknown;
  time_sec?: unknown;
  race_website?: unknown;
  raceWebsite?: unknown;
  results_website?: unknown;
  resultsWebsite?: unknown;
  strava_activity?: unknown;
  stravaActivity?: unknown;
  exclude_from_pb?: unknown;
  excludeFromPB?: unknown;
}

interface NormalizedRace {
  name: string;
  date: string;
  distance_km: number;
  time_sec: number | null;
  race_website: string | null;
  results_website: string | null;
  strava_activity: string | null;
  exclude_from_pb: 0 | 1;
}

function normalizeRace(input: RaceInput, rowIndex: number): { ok: true; race: NormalizedRace } | { ok: false; message: string } {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name) return { ok: false, message: "name required" };
  if (name.length > 200) return { ok: false, message: "name too long" };
  if (containsProfanity(name)) return { ok: false, message: "name contains language we don't allow" };

  if (typeof input.date !== "string" || !isValidIsoDate(input.date)) {
    return { ok: false, message: "date must be YYYY-MM-DD" };
  }

  // Distance: accept distance_km, distance_mi, distanceKm, distanceMi. Coerce strings to numbers.
  const km = pickNumber(input.distance_km, input.distanceKm);
  const mi = pickNumber(input.distance_mi, input.distanceMi);
  let distance_km: number;
  if (km !== null) {
    if (km <= 0 || km > 500) return { ok: false, message: "distance_km out of range" };
    distance_km = km;
  } else if (mi !== null) {
    if (mi <= 0 || mi > 310) return { ok: false, message: "distance_mi out of range" };
    distance_km = milesToKm(mi);
  } else {
    return { ok: false, message: "distance_km or distance_mi required" };
  }

  // Time
  const timeInput = input.time_sec !== undefined ? input.time_sec : input.time;
  const time = parseTimeToSeconds(timeInput);
  if (time === "invalid") return { ok: false, message: "time must be H:MM:SS, MM:SS, or seconds" };

  // URLs (optional; coerce empty string to null)
  const race_website = pickString(input.race_website, input.raceWebsite);
  const results_website = pickString(input.results_website, input.resultsWebsite);
  const strava_activity = pickString(input.strava_activity, input.stravaActivity);

  const excludeRaw =
    input.exclude_from_pb !== undefined ? input.exclude_from_pb : input.excludeFromPB;
  let exclude_from_pb: 0 | 1 = 0;
  if (excludeRaw !== undefined && excludeRaw !== null && excludeRaw !== "") {
    const b = coerceBool(excludeRaw);
    if (b === "invalid") return { ok: false, message: "exclude_from_pb must be boolean" };
    exclude_from_pb = b ? 1 : 0;
  }

  return {
    ok: true,
    race: {
      name,
      date: input.date,
      distance_km,
      time_sec: time,
      race_website,
      results_website,
      strava_activity,
      exclude_from_pb,
    },
  };
}

function pickNumber(...candidates: unknown[]): number | null {
  for (const c of candidates) {
    if (c === undefined || c === null || c === "") continue;
    const n = typeof c === "number" ? c : Number(c);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function pickString(...candidates: unknown[]): string | null {
  for (const c of candidates) {
    if (typeof c === "string" && c.trim() !== "") return c.trim();
  }
  return null;
}

async function loadOwnedSite(env: Env, userId: string, siteId: string): Promise<SiteRow | null> {
  return await env.DB.prepare(`SELECT * FROM sites WHERE id = ? AND owner_user_id = ?`)
    .bind(siteId, userId)
    .first<SiteRow>();
}

function raceOut(r: RaceRow) {
  return {
    id: r.id,
    name: r.name,
    date: r.date,
    distance_km: r.distance_km,
    distance_mi: kmToMiles(r.distance_km),
    time_sec: r.time_sec,
    race_website: r.race_website ?? "",
    results_website: r.results_website ?? "",
    strava_activity: r.strava_activity ?? "",
    exclude_from_pb: !!r.exclude_from_pb,
  };
}

// GET /api/sites/:id/races
export async function handleListRaces(env: Env, request: Request, siteId: string): Promise<Response> {
  const sess = await resolveSession(env, request);
  if (!sess) return jsonError("unauthenticated", "Sign in", 401);
  const site = await loadOwnedSite(env, sess.user.id, siteId);
  if (!site) return jsonError("not_found", "Site not found", 404);
  const races = await env.DB.prepare(`SELECT * FROM races WHERE site_id = ? ORDER BY date DESC`)
    .bind(siteId)
    .all<RaceRow>();
  return json({ races: (races.results ?? []).map(raceOut) });
}

// POST /api/sites/:id/races
export async function handleCreateRace(env: Env, request: Request, siteId: string): Promise<Response> {
  const sess = await resolveSession(env, request);
  if (!sess) return jsonError("unauthenticated", "Sign in", 401);
  const site = await loadOwnedSite(env, sess.user.id, siteId);
  if (!site) return jsonError("not_found", "Site not found", 404);
  let body: any;
  try {
    body = await request.json();
  } catch {
    return jsonError("bad_json", "Invalid JSON", 400);
  }
  const norm = normalizeRace(body, 0);
  if (!norm.ok) return jsonError("validation", norm.message, 400);
  const id = ulid();
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    `INSERT INTO races (id, site_id, name, date, distance_km, time_sec, race_website, results_website, strava_activity, exclude_from_pb, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      siteId,
      norm.race.name,
      norm.race.date,
      norm.race.distance_km,
      norm.race.time_sec,
      norm.race.race_website,
      norm.race.results_website,
      norm.race.strava_activity,
      norm.race.exclude_from_pb,
      now
    )
    .run();
  return json({ id }, { status: 201 });
}

// PATCH /api/sites/:id/races/:raceId
export async function handleUpdateRace(
  env: Env,
  request: Request,
  siteId: string,
  raceId: string
): Promise<Response> {
  const sess = await resolveSession(env, request);
  if (!sess) return jsonError("unauthenticated", "Sign in", 401);
  const site = await loadOwnedSite(env, sess.user.id, siteId);
  if (!site) return jsonError("not_found", "Site not found", 404);
  const existing = await env.DB.prepare(`SELECT * FROM races WHERE id = ? AND site_id = ?`)
    .bind(raceId, siteId)
    .first<RaceRow>();
  if (!existing) return jsonError("not_found", "Race not found", 404);
  let body: any;
  try {
    body = await request.json();
  } catch {
    return jsonError("bad_json", "Invalid JSON", 400);
  }
  // Merge with existing then re-validate the whole thing — simpler than per-field handling.
  const merged: RaceInput = {
    name: body.name ?? existing.name,
    date: body.date ?? existing.date,
    distance_km: body.distance_km ?? body.distanceKm ?? existing.distance_km,
    distance_mi: body.distance_mi ?? body.distanceMi,
    time: body.time !== undefined ? body.time : undefined,
    time_sec: body.time_sec !== undefined ? body.time_sec : existing.time_sec,
    race_website: body.race_website ?? body.raceWebsite ?? existing.race_website ?? "",
    results_website: body.results_website ?? body.resultsWebsite ?? existing.results_website ?? "",
    strava_activity: body.strava_activity ?? body.stravaActivity ?? existing.strava_activity ?? "",
    exclude_from_pb:
      body.exclude_from_pb ?? body.excludeFromPB ?? !!existing.exclude_from_pb,
  };
  // If "time" was explicitly omitted from the body, keep existing time
  if (body.time === undefined && body.time_sec === undefined) {
    merged.time_sec = existing.time_sec;
    merged.time = undefined;
  }
  const norm = normalizeRace(merged, 0);
  if (!norm.ok) return jsonError("validation", norm.message, 400);
  await env.DB.prepare(
    `UPDATE races SET name = ?, date = ?, distance_km = ?, time_sec = ?, race_website = ?, results_website = ?, strava_activity = ?, exclude_from_pb = ?
     WHERE id = ? AND site_id = ?`
  )
    .bind(
      norm.race.name,
      norm.race.date,
      norm.race.distance_km,
      norm.race.time_sec,
      norm.race.race_website,
      norm.race.results_website,
      norm.race.strava_activity,
      norm.race.exclude_from_pb,
      raceId,
      siteId
    )
    .run();
  return json({ ok: true });
}

// DELETE /api/sites/:id/races/:raceId
export async function handleDeleteRace(
  env: Env,
  request: Request,
  siteId: string,
  raceId: string
): Promise<Response> {
  const sess = await resolveSession(env, request);
  if (!sess) return jsonError("unauthenticated", "Sign in", 401);
  const site = await loadOwnedSite(env, sess.user.id, siteId);
  if (!site) return jsonError("not_found", "Site not found", 404);
  await env.DB.prepare(`DELETE FROM races WHERE id = ? AND site_id = ?`)
    .bind(raceId, siteId)
    .run();
  return noContent();
}

// POST /api/sites/:id/races/import  { format: 'json'|'csv', data: '...' }
export async function handleImportRaces(
  env: Env,
  request: Request,
  siteId: string
): Promise<Response> {
  const sess = await resolveSession(env, request);
  if (!sess) return jsonError("unauthenticated", "Sign in", 401);
  const site = await loadOwnedSite(env, sess.user.id, siteId);
  if (!site) return jsonError("not_found", "Site not found", 404);
  let body: any;
  try {
    body = await request.json();
  } catch {
    return jsonError("bad_json", "Invalid JSON", 400);
  }
  const format = body?.format;
  const data = body?.data;
  if ((format !== "json" && format !== "csv") || typeof data !== "string") {
    return jsonError("validation", "format must be 'json' or 'csv', data must be a string", 400);
  }

  let rows: RaceInput[];
  try {
    if (format === "json") {
      const parsed = JSON.parse(data);
      if (!Array.isArray(parsed)) {
        return jsonError("validation", "JSON must be an array of race objects", 400);
      }
      rows = parsed as RaceInput[];
    } else {
      rows = csvToObjects(data) as unknown as RaceInput[];
    }
  } catch (err: any) {
    return jsonError("validation", `Parse failed: ${err?.message ?? "unknown"}`, 400);
  }

  if (rows.length === 0) return jsonError("validation", "No rows to import", 400);
  if (rows.length > 1000) return jsonError("validation", "Too many rows (max 1000)", 400);

  const errors: { row: number; message: string }[] = [];
  const normalized: NormalizedRace[] = [];
  for (let i = 0; i < rows.length; i++) {
    const norm = normalizeRace(rows[i]!, i);
    if (norm.ok) normalized.push(norm.race);
    else errors.push({ row: i + 1, message: norm.message });
  }
  if (errors.length > 0) {
    return json({ error: { code: "import_errors", message: "Some rows are invalid; nothing inserted." }, errors }, { status: 400 });
  }

  const now = Math.floor(Date.now() / 1000);
  const stmts = normalized.map((r) =>
    env.DB.prepare(
      `INSERT INTO races (id, site_id, name, date, distance_km, time_sec, race_website, results_website, strava_activity, exclude_from_pb, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      ulid(),
      siteId,
      r.name,
      r.date,
      r.distance_km,
      r.time_sec,
      r.race_website,
      r.results_website,
      r.strava_activity,
      r.exclude_from_pb,
      now
    )
  );
  await env.DB.batch(stmts);
  return json({ inserted: normalized.length });
}
