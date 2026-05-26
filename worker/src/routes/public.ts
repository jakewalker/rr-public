import type { Env, GoalRow, RaceRow, SiteRow } from "../types";
import { json, jsonError } from "../lib/responses";

// GET /api/public/site  — resolved by the subdomain from Host header.
export async function handlePublicSite(env: Env, subdomain: string): Promise<Response> {
  const site = await env.DB.prepare(
    `SELECT * FROM sites WHERE subdomain = ? AND is_published = 1`
  )
    .bind(subdomain)
    .first<SiteRow>();
  if (!site) return jsonError("not_found", "Site not found", 404);

  const races = await env.DB.prepare(
    `SELECT * FROM races WHERE site_id = ? ORDER BY date DESC`
  )
    .bind(site.id)
    .all<RaceRow>();

  const goals = await env.DB.prepare(
    `SELECT * FROM goals WHERE site_id = ? ORDER BY position ASC, created_at ASC`
  )
    .bind(site.id)
    .all<GoalRow>();

  const body = {
    site: {
      subdomain: site.subdomain,
      display_name: site.display_name,
      subtitle: site.subtitle,
      accent_color: site.accent_color,
      default_units: site.default_units,
    },
    races: (races.results ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      date: r.date,
      distance_km: r.distance_km,
      time_sec: r.time_sec,
      race_website: r.race_website ?? "",
      results_website: r.results_website ?? "",
      strava_activity: r.strava_activity ?? "",
      exclude_from_pb: !!r.exclude_from_pb,
    })),
    goals: (goals.results ?? []).map((g) => ({
      id: g.id,
      text: g.text,
      status: g.status,
    })),
  };

  return json(body, {
    headers: {
      // Cache at Cloudflare's edge for 60s; revalidate after.
      "cache-control": "public, s-maxage=60, stale-while-revalidate=300",
    },
  });
}
