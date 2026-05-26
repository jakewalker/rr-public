import type { Env, SiteRow, UserRow } from "../types";
import {
  clearSessionCookie,
  consumeMagicLink,
  createSession,
  deleteSession,
  getClientIp,
  issueMagicLink,
  resolveSession,
  sessionCookie,
  upsertUserByEmail,
} from "../lib/auth";
import { magicLinkEmail, sendEmail, signupNotificationEmail } from "../lib/email";
import { ulid } from "../lib/ids";
import { json, jsonError, redirect } from "../lib/responses";
import { checkSubdomain, isValidEmail } from "../lib/validate";
import { appOrigin } from "../lib/host";

function subdomainErrorFor(code: "format" | "reserved" | "profane"): { code: string; message: string } {
  if (code === "reserved") {
    return { code: "subdomain_reserved", message: "That subdomain is reserved" };
  }
  if (code === "profane") {
    return { code: "subdomain_profane", message: "That name isn't allowed — pick another" };
  }
  return {
    code: "subdomain_format",
    message: "Subdomain must be 2–32 chars, letters/digits/hyphens, not starting or ending with a hyphen",
  };
}

// POST /api/signup  { email, subdomain }
export async function handleSignup(env: Env, request: Request): Promise<Response> {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return jsonError("bad_json", "Invalid JSON", 400);
  }
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!isValidEmail(email)) return jsonError("invalid_email", "Enter a valid email address", 400);
  const sub = checkSubdomain(body?.subdomain);
  if (!sub.ok) {
    const { code, message } = subdomainErrorFor(sub.code);
    return jsonError(code, message, 400);
  }

  // Soft check: if the subdomain is already taken AND verified, surface a clear error.
  const taken = await env.DB.prepare(
    `SELECT id, is_published FROM sites WHERE subdomain = ?`
  )
    .bind(sub.value)
    .first<{ id: string; is_published: number }>();
  if (taken) {
    return jsonError("subdomain_taken", "That subdomain is already taken", 409);
  }

  const { token } = await issueMagicLink(env, {
    email,
    purpose: "signup",
    pendingSubdomain: sub.value,
    ip: getClientIp(request),
  });
  const url = `${appOrigin(env, request)}/auth/verify?token=${encodeURIComponent(token)}`;
  const mail = magicLinkEmail({
    url,
    purpose: "signup",
    subdomain: sub.value,
    baseDomain: env.BASE_DOMAIN,
  });
  await sendEmail(env, { to: email, subject: mail.subject, text: mail.text, html: mail.html });
  return json({ ok: true });
}

// POST /api/login  { email }
export async function handleLogin(env: Env, request: Request): Promise<Response> {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return jsonError("bad_json", "Invalid JSON", 400);
  }
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!isValidEmail(email)) return jsonError("invalid_email", "Enter a valid email address", 400);

  // Always issue (200 either way to avoid leaking which emails exist).
  const exists = await env.DB.prepare(`SELECT id FROM users WHERE email = ?`)
    .bind(email)
    .first<{ id: string }>();
  if (exists) {
    const { token } = await issueMagicLink(env, {
      email,
      purpose: "login",
      ip: getClientIp(request),
    });
    const url = `${appOrigin(env, request)}/auth/verify?token=${encodeURIComponent(token)}`;
    const mail = magicLinkEmail({ url, purpose: "login", baseDomain: env.BASE_DOMAIN });
    await sendEmail(env, { to: email, subject: mail.subject, text: mail.text, html: mail.html });
  }
  return json({ ok: true });
}

// GET /auth/verify?token=...
export async function handleVerify(env: Env, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  if (!token) return verifyHtml("Missing token", "Try requesting a new link.");
  const link = await consumeMagicLink(env, token);
  if (!link) {
    return verifyHtml(
      "Link expired or already used",
      "Magic links expire after 15 minutes and can only be used once. Request a new one."
    );
  }
  const now = Math.floor(Date.now() / 1000);
  const user = await upsertUserByEmail(env, link.email, now);
  const secure = url.protocol === "https:";

  let siteCreated = false;
  if (link.purpose === "signup" && link.pending_subdomain) {
    // Atomically insert the site. UNIQUE on subdomain resolves races.
    const siteId = ulid();
    try {
      await env.DB.prepare(
        `INSERT INTO sites (id, owner_user_id, subdomain, display_name, subtitle, accent_color, default_units, is_published, created_at, updated_at)
         VALUES (?, ?, ?, ?, '', '#0f766e', 'mi', 1, ?, ?)`
      )
        .bind(siteId, user.id, link.pending_subdomain, link.email.split("@")[0] ?? "", now, now)
        .run();
      siteCreated = true;
    } catch (err: any) {
      const msg = String(err?.message ?? err);
      if (msg.includes("UNIQUE") || msg.includes("constraint")) {
        // Subdomain got claimed between signup and click. User is verified now, so log them in
        // and they can pick another from the dashboard.
        // (Fall through: create session below.)
      } else {
        console.error("verify signup insert failed", err);
        return verifyHtml(
          "Something went wrong",
          "We couldn't create your site. Try signing up again."
        );
      }
    }
  }

  // Fire the admin notification on the happy signup path. Failures are
  // logged but never break the user's signup flow.
  if (siteCreated && env.ADMIN_NOTIFY_EMAIL && link.pending_subdomain) {
    try {
      const note = signupNotificationEmail({
        email: link.email,
        subdomain: link.pending_subdomain,
        baseDomain: env.BASE_DOMAIN,
      });
      await sendEmail(env, {
        to: env.ADMIN_NOTIFY_EMAIL,
        subject: note.subject,
        text: note.text,
        html: note.html,
      });
    } catch (err) {
      console.error("admin notification failed", err);
    }
  }

  const sess = await createSession(env, user.id, request.headers.get("user-agent"));
  return new Response(null, {
    status: 302,
    headers: {
      location: "/",
      "set-cookie": sessionCookie(sess.id, secure),
    },
  });
}

function verifyHtml(title: string, body: string): Response {
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
<style>body{font-family:-apple-system,sans-serif;max-width:480px;margin:80px auto;padding:0 24px;color:#0f172a}
h1{font-size:20px;font-weight:600;letter-spacing:-0.01em;margin:0 0 12px}
p{margin:0 0 16px;line-height:1.55;color:#475569}
a{color:#0f766e}</style></head><body>
<h1>${title}</h1><p>${body}</p>
<p><a href="/">Go to app.raceresults.site</a></p>
</body></html>`;
  return new Response(html, { status: 400, headers: { "content-type": "text/html; charset=utf-8" } });
}

// POST /api/logout
export async function handleLogout(env: Env, request: Request): Promise<Response> {
  const sess = await resolveSession(env, request);
  if (sess) await deleteSession(env, sess.session.id);
  const secure = new URL(request.url).protocol === "https:";
  return new Response(null, {
    status: 204,
    headers: { "set-cookie": clearSessionCookie(secure) },
  });
}

// GET /api/me
export async function handleMe(env: Env, request: Request): Promise<Response> {
  const sess = await resolveSession(env, request);
  if (!sess) return jsonError("unauthenticated", "Not signed in", 401);
  const sites = await env.DB.prepare(
    `SELECT id, subdomain, display_name, is_published FROM sites WHERE owner_user_id = ? ORDER BY created_at ASC`
  )
    .bind(sess.user.id)
    .all<SiteRow>();
  return json({
    user: { email: sess.user.email },
    sites: (sites.results ?? []).map((s) => ({
      id: s.id,
      subdomain: s.subdomain,
      display_name: s.display_name,
      is_published: !!s.is_published,
    })),
  });
}
