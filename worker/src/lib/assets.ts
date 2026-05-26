import type { Env, HostKind } from "../types";

const PREFIX: Record<HostKind, string> = {
  apex: "/_apex",
  app: "/_app",
  tenant: "/_public",
};

const SPA_FALLBACK: Record<HostKind, string> = {
  apex: "/_apex/index.html",
  app: "/_app/index.html",
  tenant: "/_public/index.html",
};

const NOT_FOUND: Record<HostKind, string> = {
  apex: "/_apex/index.html",
  app: "/_app/index.html",
  tenant: "/_public/404.html",
};

// Serve a static asset from the appropriate host-keyed subtree.
// For SPA routes (no extension), falls back to the bundle's index.html.
// For unknown extensioned paths, returns the bundle's 404 page.
export async function serveAsset(env: Env, request: Request, kind: HostKind): Promise<Response> {
  const url = new URL(request.url);
  const prefix = PREFIX[kind];

  // Build the path we'll ask the assets binding for.
  const incomingPath = url.pathname === "/" ? "/index.html" : url.pathname;
  const assetUrl = new URL(prefix + incomingPath, url.origin);
  const assetReq = new Request(assetUrl.toString(), request);

  let res = await env.ASSETS.fetch(assetReq);
  if (res.status !== 404) return res;

  // SPA fallback: any path without a file extension (and not under /api or /auth)
  // returns the bundle's index.html.
  const hasExt = /\.[a-zA-Z0-9]+$/.test(url.pathname);
  if (!hasExt) {
    const fallbackUrl = new URL(SPA_FALLBACK[kind], url.origin);
    const fallbackRes = await env.ASSETS.fetch(new Request(fallbackUrl.toString(), request));
    if (fallbackRes.status === 200) {
      // Disable HTML caching so updates ship immediately.
      const headers = new Headers(fallbackRes.headers);
      headers.set("cache-control", "no-cache");
      return new Response(fallbackRes.body, { status: 200, headers });
    }
  }

  // 404
  const nfUrl = new URL(NOT_FOUND[kind], url.origin);
  const nfRes = await env.ASSETS.fetch(new Request(nfUrl.toString(), request));
  if (nfRes.status === 200) {
    return new Response(nfRes.body, { status: 404, headers: nfRes.headers });
  }
  return new Response("Not found", { status: 404 });
}
