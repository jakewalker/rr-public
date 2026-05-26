export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  BASE_DOMAIN: string;
  EMAIL_FROM: string;
  RESEND_API_KEY?: string;
  // Optional: address that receives a notification email when a new signup
  // completes verification. Unset = feature off (silently skipped).
  ADMIN_NOTIFY_EMAIL?: string;
}

export type HostKind = "apex" | "app" | "tenant";

export interface ResolvedHost {
  kind: HostKind;
  subdomain: string | null;
  baseDomain: string;
}

export interface UserRow {
  id: string;
  email: string;
  email_verified_at: number | null;
  created_at: number;
}

export interface SiteRow {
  id: string;
  owner_user_id: string;
  subdomain: string;
  display_name: string;
  subtitle: string;
  accent_color: string;
  default_units: "km" | "mi";
  is_published: number;
  created_at: number;
  updated_at: number;
}

export interface RaceRow {
  id: string;
  site_id: string;
  name: string;
  date: string;
  distance_km: number;
  time_sec: number | null;
  race_website: string | null;
  results_website: string | null;
  strava_activity: string | null;
  exclude_from_pb: number;
  created_at: number;
}

export interface GoalRow {
  id: string;
  site_id: string;
  text: string;
  status: "tbd" | "in-progress" | "done";
  position: number;
  created_at: number;
}

export interface SessionRow {
  id: string;
  user_id: string;
  expires_at: number;
  created_at: number;
  user_agent: string | null;
}

export interface MagicLinkRow {
  token_hash: string;
  email: string;
  purpose: "signup" | "login";
  pending_subdomain: string | null;
  expires_at: number;
  consumed_at: number | null;
  ip: string | null;
  created_at: number;
}

export interface RaceImportInput {
  name: string;
  date: string;
  distanceKm?: number;
  distanceMi?: number;
  distance_km?: number;
  distance_mi?: number;
  time?: string | number | null;
  time_sec?: number | null;
  raceWebsite?: string;
  race_website?: string;
  resultsWebsite?: string;
  results_website?: string;
  stravaActivity?: string;
  strava_activity?: string;
  excludeFromPB?: boolean | string | number;
  exclude_from_pb?: boolean | string | number;
}
