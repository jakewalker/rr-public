import type { Env, MagicLinkRow, SessionRow, UserRow } from "../types";
import { randomToken, sha256Hex, ulid } from "./ids";

export const SESSION_COOKIE = "rr_session";
const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days
const MAGIC_LINK_TTL_SEC = 60 * 15; // 15 minutes

export interface IssueMagicLinkArgs {
  email: string;
  purpose: "signup" | "login";
  pendingSubdomain?: string | null;
  ip?: string | null;
}

export interface IssuedMagicLink {
  token: string;       // raw token; goes in the email URL
  expiresAt: number;
}

export async function issueMagicLink(env: Env, args: IssueMagicLinkArgs): Promise<IssuedMagicLink> {
  const token = randomToken(32);
  const tokenHash = await sha256Hex(token);
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + MAGIC_LINK_TTL_SEC;
  await env.DB.prepare(
    `INSERT INTO magic_links (token_hash, email, purpose, pending_subdomain, expires_at, ip, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(tokenHash, args.email, args.purpose, args.pendingSubdomain ?? null, expiresAt, args.ip ?? null, now)
    .run();
  return { token, expiresAt };
}

// Atomically consume a magic link. Returns the row if it was consumable; null otherwise.
export async function consumeMagicLink(env: Env, token: string): Promise<MagicLinkRow | null> {
  const tokenHash = await sha256Hex(token);
  const now = Math.floor(Date.now() / 1000);
  const updated = await env.DB.prepare(
    `UPDATE magic_links SET consumed_at = ?
     WHERE token_hash = ? AND consumed_at IS NULL AND expires_at > ?`
  )
    .bind(now, tokenHash, now)
    .run();
  if (!updated.meta.changes || updated.meta.changes === 0) return null;
  return await env.DB.prepare(`SELECT * FROM magic_links WHERE token_hash = ?`)
    .bind(tokenHash)
    .first<MagicLinkRow>();
}

export async function upsertUserByEmail(env: Env, email: string, now: number): Promise<UserRow> {
  const existing = await env.DB.prepare(`SELECT * FROM users WHERE email = ?`).bind(email).first<UserRow>();
  if (existing) {
    if (!existing.email_verified_at) {
      await env.DB.prepare(`UPDATE users SET email_verified_at = ? WHERE id = ?`)
        .bind(now, existing.id)
        .run();
      existing.email_verified_at = now;
    }
    return existing;
  }
  const id = ulid();
  await env.DB.prepare(
    `INSERT INTO users (id, email, email_verified_at, created_at) VALUES (?, ?, ?, ?)`
  )
    .bind(id, email, now, now)
    .run();
  return { id, email, email_verified_at: now, created_at: now };
}

export async function createSession(env: Env, userId: string, userAgent: string | null): Promise<{ id: string; expiresAt: number }> {
  const id = randomToken(32);
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + SESSION_TTL_SEC;
  await env.DB.prepare(
    `INSERT INTO sessions (id, user_id, expires_at, created_at, user_agent) VALUES (?, ?, ?, ?, ?)`
  )
    .bind(id, userId, expiresAt, now, userAgent ?? null)
    .run();
  return { id, expiresAt };
}

export async function deleteSession(env: Env, sessionId: string): Promise<void> {
  await env.DB.prepare(`DELETE FROM sessions WHERE id = ?`).bind(sessionId).run();
}

export interface AuthedSession {
  session: SessionRow;
  user: UserRow;
}

export async function resolveSession(env: Env, request: Request): Promise<AuthedSession | null> {
  const cookieHeader = request.headers.get("cookie") ?? "";
  const id = parseCookie(cookieHeader, SESSION_COOKIE);
  if (!id) return null;
  const now = Math.floor(Date.now() / 1000);
  const session = await env.DB.prepare(
    `SELECT * FROM sessions WHERE id = ? AND expires_at > ?`
  )
    .bind(id, now)
    .first<SessionRow>();
  if (!session) return null;
  const user = await env.DB.prepare(`SELECT * FROM users WHERE id = ?`)
    .bind(session.user_id)
    .first<UserRow>();
  if (!user) return null;
  return { session, user };
}

export function sessionCookie(id: string, secure: boolean): string {
  const parts = [
    `${SESSION_COOKIE}=${id}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_TTL_SEC}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function clearSessionCookie(secure: boolean): string {
  const parts = [
    `${SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

function parseCookie(header: string, name: string): string | null {
  if (!header) return null;
  const parts = header.split(";");
  for (const p of parts) {
    const idx = p.indexOf("=");
    if (idx === -1) continue;
    const k = p.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(p.slice(idx + 1).trim());
  }
  return null;
}

export function getClientIp(request: Request): string | null {
  return (
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    null
  );
}
