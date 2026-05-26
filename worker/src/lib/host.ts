import type { Env, ResolvedHost } from "../types";

// Resolve a request's Host header into one of three roles. Strips port; case-insensitive.
//
// In prod with BASE_DOMAIN=raceresults.site:
//   raceresults.site           -> apex
//   app.raceresults.site       -> app
//   jake.raceresults.site      -> tenant("jake")
//
// In local dev with BASE_DOMAIN=localhost, *.localhost resolves to 127.0.0.1 in
// every modern browser, so the same logic works:
//   localhost                  -> apex
//   app.localhost              -> app
//   jake.localhost             -> tenant("jake")
export function resolveHost(request: Request, env: Env): ResolvedHost {
  const rawHost = request.headers.get("host") ?? "";
  const host = rawHost.toLowerCase().split(":")[0] ?? "";
  const base = env.BASE_DOMAIN.toLowerCase();

  if (host === base) return { kind: "apex", subdomain: null, baseDomain: base };

  const suffix = "." + base;
  if (!host.endsWith(suffix)) {
    // Unknown host (a bare IP, a dev preview URL, etc.). Treat as apex so
    // we always have something to serve; the apex bundle has a clear message.
    return { kind: "apex", subdomain: null, baseDomain: base };
  }

  const sub = host.slice(0, -suffix.length);
  if (sub === "app") return { kind: "app", subdomain: null, baseDomain: base };
  // Disallow nested subdomains like "foo.bar.raceresults.site".
  if (sub.includes(".")) return { kind: "apex", subdomain: null, baseDomain: base };

  return { kind: "tenant", subdomain: sub, baseDomain: base };
}

export function appOrigin(env: Env, request: Request): string {
  const proto = new URL(request.url).protocol;
  return `${proto}//app.${env.BASE_DOMAIN}`;
}

export function tenantOrigin(env: Env, request: Request, subdomain: string): string {
  const proto = new URL(request.url).protocol;
  return `${proto}//${subdomain}.${env.BASE_DOMAIN}`;
}
