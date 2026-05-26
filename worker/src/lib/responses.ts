export function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...(init.headers ?? {}),
    },
  });
}

export function jsonError(
  code: string,
  message: string,
  status = 400,
  extra: Record<string, unknown> = {}
): Response {
  return json({ error: { code, message, ...extra } }, { status });
}

export function noContent(): Response {
  return new Response(null, { status: 204 });
}

export function redirect(location: string, status: 302 | 303 = 302, init: ResponseInit = {}): Response {
  return new Response(null, {
    ...init,
    status,
    headers: { location, ...(init.headers ?? {}) },
  });
}
