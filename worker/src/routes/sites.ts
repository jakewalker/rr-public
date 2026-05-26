import type { Env, SiteRow } from "../types";
import { resolveSession } from "../lib/auth";
import { ulid } from "../lib/ids";
import { json, jsonError, noContent } from "../lib/responses";
import { checkSubdomain, containsProfanity, isHexColor } from "../lib/validate";

function subdomainErrorFor(code: "format" | "reserved" | "profane"): { code: string; message: string } {
  if (code === "reserved") return { code: "subdomain_reserved", message: "That subdomain is reserved" };
  if (code === "profane") return { code: "subdomain_profane", message: "That name isn't allowed — pick another" };
  return { code: "subdomain_format", message: "Invalid subdomain format" };
}

async function loadOwnedSite(env: Env, userId: string, siteId: string): Promise<SiteRow | null> {
  return await env.DB.prepare(`SELECT * FROM sites WHERE id = ? AND owner_user_id = ?`)
    .bind(siteId, userId)
    .first<SiteRow>();
}

// POST /api/sites  { subdomain }  — claim an additional site for an already-verified user.
export async function handleCreateSite(env: Env, request: Request): Promise<Response> {
  const sess = await resolveSession(env, request);
  if (!sess) return jsonError("unauthenticated", "Sign in", 401);
  let body: any;
  try {
    body = await request.json();
  } catch {
    return jsonError("bad_json", "Invalid JSON", 400);
  }
  const sub = checkSubdomain(body?.subdomain);
  if (!sub.ok) {
    const { code, message } = subdomainErrorFor(sub.code);
    return jsonError(code, message, 400);
  }
  const taken = await env.DB.prepare(`SELECT id FROM sites WHERE subdomain = ?`)
    .bind(sub.value)
    .first<{ id: string }>();
  if (taken) return jsonError("subdomain_taken", "That subdomain is already taken", 409);

  const id = ulid();
  const now = Math.floor(Date.now() / 1000);
  try {
    await env.DB.prepare(
      `INSERT INTO sites (id, owner_user_id, subdomain, display_name, subtitle, accent_color, default_units, is_published, created_at, updated_at)
       VALUES (?, ?, ?, '', '', '#0f766e', 'mi', 1, ?, ?)`
    )
      .bind(id, sess.user.id, sub.value, now, now)
      .run();
  } catch (err: any) {
    if (String(err?.message ?? "").includes("UNIQUE")) {
      return jsonError("subdomain_taken", "That subdomain was just claimed", 409);
    }
    throw err;
  }
  return json({ id, subdomain: sub.value }, { status: 201 });
}

// GET /api/sites/:id
export async function handleGetSite(env: Env, request: Request, siteId: string): Promise<Response> {
  const sess = await resolveSession(env, request);
  if (!sess) return jsonError("unauthenticated", "Sign in", 401);
  const site = await loadOwnedSite(env, sess.user.id, siteId);
  if (!site) return jsonError("not_found", "Site not found", 404);
  return json({
    site: {
      id: site.id,
      subdomain: site.subdomain,
      display_name: site.display_name,
      subtitle: site.subtitle,
      accent_color: site.accent_color,
      default_units: site.default_units,
      is_published: !!site.is_published,
    },
  });
}

// PATCH /api/sites/:id
export async function handleUpdateSite(env: Env, request: Request, siteId: string): Promise<Response> {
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
  if (typeof body.display_name === "string") {
    if (body.display_name.length > 80) return jsonError("validation", "display_name too long", 400);
    if (containsProfanity(body.display_name)) {
      return jsonError("profane", "That display name isn't allowed", 400);
    }
    updates.push(["display_name", body.display_name]);
  }
  if (typeof body.subtitle === "string") {
    if (body.subtitle.length > 120) return jsonError("validation", "subtitle too long", 400);
    if (containsProfanity(body.subtitle)) {
      return jsonError("profane", "That subtitle isn't allowed", 400);
    }
    updates.push(["subtitle", body.subtitle]);
  }
  if (body.accent_color !== undefined) {
    if (!isHexColor(body.accent_color)) return jsonError("validation", "accent_color must be #RRGGBB", 400);
    updates.push(["accent_color", body.accent_color.toLowerCase()]);
  }
  if (body.default_units !== undefined) {
    if (body.default_units !== "km" && body.default_units !== "mi") {
      return jsonError("validation", "default_units must be 'km' or 'mi'", 400);
    }
    updates.push(["default_units", body.default_units]);
  }
  if (updates.length === 0) return json({ ok: true, updated: 0 });

  const now = Math.floor(Date.now() / 1000);
  const setClause = updates.map(([k]) => `${k} = ?`).join(", ") + ", updated_at = ?";
  const args = [...updates.map(([, v]) => v), now, siteId];
  await env.DB.prepare(`UPDATE sites SET ${setClause} WHERE id = ?`)
    .bind(...args)
    .run();
  return json({ ok: true, updated: updates.length });
}

// DELETE /api/sites/:id
export async function handleDeleteSite(env: Env, request: Request, siteId: string): Promise<Response> {
  const sess = await resolveSession(env, request);
  if (!sess) return jsonError("unauthenticated", "Sign in", 401);
  const site = await loadOwnedSite(env, sess.user.id, siteId);
  if (!site) return jsonError("not_found", "Site not found", 404);
  await env.DB.prepare(`DELETE FROM sites WHERE id = ?`).bind(siteId).run();
  return noContent();
}
