import type { Env, GoalRow, SiteRow } from "../types";
import { resolveSession } from "../lib/auth";
import { ulid } from "../lib/ids";
import { json, jsonError, noContent } from "../lib/responses";
import { containsProfanity } from "../lib/validate";

const ALLOWED_STATUS = new Set(["tbd", "in-progress", "done"]);

async function loadOwnedSite(env: Env, userId: string, siteId: string): Promise<SiteRow | null> {
  return await env.DB.prepare(`SELECT * FROM sites WHERE id = ? AND owner_user_id = ?`)
    .bind(siteId, userId)
    .first<SiteRow>();
}

function goalOut(g: GoalRow) {
  return { id: g.id, text: g.text, status: g.status, position: g.position };
}

// GET /api/sites/:id/goals
export async function handleListGoals(env: Env, request: Request, siteId: string): Promise<Response> {
  const sess = await resolveSession(env, request);
  if (!sess) return jsonError("unauthenticated", "Sign in", 401);
  const site = await loadOwnedSite(env, sess.user.id, siteId);
  if (!site) return jsonError("not_found", "Site not found", 404);
  const goals = await env.DB.prepare(
    `SELECT * FROM goals WHERE site_id = ? ORDER BY position ASC, created_at ASC`
  )
    .bind(siteId)
    .all<GoalRow>();
  return json({ goals: (goals.results ?? []).map(goalOut) });
}

// POST /api/sites/:id/goals  { text, status?, position? }
export async function handleCreateGoal(env: Env, request: Request, siteId: string): Promise<Response> {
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
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) return jsonError("validation", "text required", 400);
  if (text.length > 200) return jsonError("validation", "text too long", 400);
  if (containsProfanity(text)) return jsonError("profane", "Goal contains language we don't allow", 400);
  const status = typeof body?.status === "string" && ALLOWED_STATUS.has(body.status) ? body.status : "tbd";
  // Default position: max+1
  const max = await env.DB.prepare(
    `SELECT COALESCE(MAX(position), 0) AS max_pos FROM goals WHERE site_id = ?`
  )
    .bind(siteId)
    .first<{ max_pos: number }>();
  const position = typeof body?.position === "number" ? body.position : (max?.max_pos ?? 0) + 1;
  const id = ulid();
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    `INSERT INTO goals (id, site_id, text, status, position, created_at) VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(id, siteId, text, status, position, now)
    .run();
  return json({ id }, { status: 201 });
}

// PATCH /api/sites/:id/goals/:goalId
export async function handleUpdateGoal(
  env: Env,
  request: Request,
  siteId: string,
  goalId: string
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
  const updates: [string, unknown][] = [];
  if (typeof body.text === "string") {
    const t = body.text.trim();
    if (!t) return jsonError("validation", "text required", 400);
    if (t.length > 200) return jsonError("validation", "text too long", 400);
    if (containsProfanity(t)) return jsonError("profane", "Goal contains language we don't allow", 400);
    updates.push(["text", t]);
  }
  if (body.status !== undefined) {
    if (typeof body.status !== "string" || !ALLOWED_STATUS.has(body.status)) {
      return jsonError("validation", "invalid status", 400);
    }
    updates.push(["status", body.status]);
  }
  if (body.position !== undefined) {
    if (typeof body.position !== "number") return jsonError("validation", "position must be a number", 400);
    updates.push(["position", body.position]);
  }
  if (updates.length === 0) return json({ ok: true, updated: 0 });
  const setClause = updates.map(([k]) => `${k} = ?`).join(", ");
  const args = [...updates.map(([, v]) => v), goalId, siteId];
  const res = await env.DB.prepare(
    `UPDATE goals SET ${setClause} WHERE id = ? AND site_id = ?`
  )
    .bind(...args)
    .run();
  if (res.meta.changes === 0) return jsonError("not_found", "Goal not found", 404);
  return json({ ok: true });
}

// DELETE /api/sites/:id/goals/:goalId
export async function handleDeleteGoal(
  env: Env,
  request: Request,
  siteId: string,
  goalId: string
): Promise<Response> {
  const sess = await resolveSession(env, request);
  if (!sess) return jsonError("unauthenticated", "Sign in", 401);
  const site = await loadOwnedSite(env, sess.user.id, siteId);
  if (!site) return jsonError("not_found", "Site not found", 404);
  await env.DB.prepare(`DELETE FROM goals WHERE id = ? AND site_id = ?`)
    .bind(goalId, siteId)
    .run();
  return noContent();
}
