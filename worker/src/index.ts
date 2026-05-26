import type { Env } from "./types";
import { resolveHost } from "./lib/host";
import { serveAsset } from "./lib/assets";
import { jsonError } from "./lib/responses";
import { REDIRECT_MAP } from "./lib/validate";

import { handlePublicSite } from "./routes/public";
import {
  handleLogin,
  handleLogout,
  handleMe,
  handleSignup,
  handleVerify,
} from "./routes/auth";
import {
  handleCreateSite,
  handleDeleteSite,
  handleGetSite,
  handleUpdateSite,
} from "./routes/sites";
import {
  handleCreateRace,
  handleDeleteRace,
  handleImportRaces,
  handleListRaces,
  handleUpdateRace,
} from "./routes/races";
import {
  handleCreateGoal,
  handleDeleteGoal,
  handleListGoals,
  handleUpdateGoal,
} from "./routes/goals";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await route(request, env);
    } catch (err: any) {
      console.error("unhandled error", err?.stack ?? err);
      return jsonError("internal", "Something went wrong", 500);
    }
  },
} satisfies ExportedHandler<Env>;

async function route(request: Request, env: Env): Promise<Response> {
  const host = resolveHost(request, env);
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  // Tenant subdomain
  if (host.kind === "tenant" && host.subdomain) {
    // Operator-configured redirects (worker/src/redirects.txt).
    // 301 to the target subdomain, preserving path + query.
    const target = REDIRECT_MAP.get(host.subdomain);
    if (target) {
      const dest = new URL(url.toString());
      const portPart = url.port ? `:${url.port}` : "";
      dest.host = `${target}.${host.baseDomain}${portPart}`;
      return new Response(null, {
        status: 301,
        headers: { location: dest.toString(), "cache-control": "public, max-age=3600" },
      });
    }
    if (path === "/api/public/site" && method === "GET") {
      return handlePublicSite(env, host.subdomain);
    }
    if (path.startsWith("/api/") || path.startsWith("/auth/")) {
      return jsonError("not_found", "Not found", 404);
    }
    return serveAsset(env, request, "tenant");
  }

  // Editor / app
  if (host.kind === "app") {
    if (path === "/auth/verify" && method === "GET") return handleVerify(env, request);

    if (path.startsWith("/api/")) {
      return appApiRoute(env, request, path, method);
    }
    return serveAsset(env, request, "app");
  }

  // Apex
  if (path === "/api/signup" && method === "POST") return handleSignup(env, request);
  if (path.startsWith("/api/") || path.startsWith("/auth/")) {
    return jsonError("not_found", "Not found", 404);
  }
  return serveAsset(env, request, "apex");
}

// Editor API dispatch. All endpoints require a session (handlers check internally).
async function appApiRoute(
  env: Env,
  request: Request,
  path: string,
  method: string
): Promise<Response> {
  // Flat endpoints first
  if (path === "/api/login" && method === "POST") return handleLogin(env, request);
  if (path === "/api/logout" && method === "POST") return handleLogout(env, request);
  if (path === "/api/me" && method === "GET") return handleMe(env, request);

  // Sites collection
  if (path === "/api/sites" && method === "POST") return handleCreateSite(env, request);

  // Per-site routes: /api/sites/:id [...]
  const parts = path.split("/").filter(Boolean); // e.g. ["api", "sites", "ABC", "races", "ID"]
  if (parts[0] === "api" && parts[1] === "sites" && parts[2]) {
    const siteId = parts[2];

    // /api/sites/:id
    if (parts.length === 3) {
      if (method === "GET") return handleGetSite(env, request, siteId);
      if (method === "PATCH") return handleUpdateSite(env, request, siteId);
      if (method === "DELETE") return handleDeleteSite(env, request, siteId);
      return jsonError("method", "Method not allowed", 405);
    }

    // /api/sites/:id/races[/...]
    if (parts[3] === "races") {
      if (parts.length === 4) {
        if (method === "GET") return handleListRaces(env, request, siteId);
        if (method === "POST") return handleCreateRace(env, request, siteId);
      }
      if (parts.length === 5 && parts[4] === "import" && method === "POST") {
        return handleImportRaces(env, request, siteId);
      }
      if (parts.length === 5 && parts[4]) {
        if (method === "PATCH") return handleUpdateRace(env, request, siteId, parts[4]);
        if (method === "DELETE") return handleDeleteRace(env, request, siteId, parts[4]);
      }
      return jsonError("method", "Method not allowed", 405);
    }

    // /api/sites/:id/goals[/...]
    if (parts[3] === "goals") {
      if (parts.length === 4) {
        if (method === "GET") return handleListGoals(env, request, siteId);
        if (method === "POST") return handleCreateGoal(env, request, siteId);
      }
      if (parts.length === 5 && parts[4]) {
        if (method === "PATCH") return handleUpdateGoal(env, request, siteId, parts[4]);
        if (method === "DELETE") return handleDeleteGoal(env, request, siteId, parts[4]);
      }
      return jsonError("method", "Method not allowed", 405);
    }
  }

  return jsonError("not_found", "Not found", 404);
}
