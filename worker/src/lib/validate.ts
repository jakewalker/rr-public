import reservedText from "../reserved.txt";
import profanityText from "../profanity.txt";
import redirectsText from "../redirects.txt";
import { parseList, parseMap } from "./textfile";

const SUBDOMAIN_RE = /^[a-z0-9]([a-z0-9-]{0,30}[a-z0-9])?$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const HMS_RE = /^(\d+):([0-5]\d):([0-5]\d)$/;
const MS_RE = /^(\d+):([0-5]\d)$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Reserved subdomains: union of the curated reserved.txt list with every
// source subdomain in redirects.txt. That way editing a redirect implicitly
// blocks signups for the source name — no separate reservation edit needed.
export const REDIRECT_MAP: ReadonlyMap<string, string> = parseMap(redirectsText);
const RESERVED: ReadonlySet<string> = new Set([
  ...parseList(reservedText),
  ...REDIRECT_MAP.keys(),
]);

// Profanity wordlist. Word-boundary, case-insensitive. Curated short, not
// exhaustive — false positives are a worse problem than misses for a
// hobby-scale running site.
const PROFANITY = parseList(profanityText);
const PROFANITY_RE: RegExp | null =
  PROFANITY.length === 0
    ? null
    : new RegExp(`\\b(?:${PROFANITY.map(escapeRe).join("|")})\\b`, "i");

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function containsProfanity(s: unknown): boolean {
  if (typeof s !== "string" || s.length === 0 || PROFANITY_RE === null) return false;
  return PROFANITY_RE.test(s);
}

export function isValidEmail(s: unknown): s is string {
  return typeof s === "string" && s.length <= 254 && EMAIL_RE.test(s);
}

export type SubdomainCheck =
  | { ok: true; value: string }
  | { ok: false; code: "format" | "reserved" | "profane" };

export function checkSubdomain(input: unknown): SubdomainCheck {
  if (typeof input !== "string") return { ok: false, code: "format" };
  const lower = input.trim().toLowerCase();
  if (!SUBDOMAIN_RE.test(lower) || lower.length > 32) return { ok: false, code: "format" };
  if (RESERVED.has(lower)) return { ok: false, code: "reserved" };
  if (containsProfanity(lower)) return { ok: false, code: "profane" };
  return { ok: true, value: lower };
}

export function isValidIsoDate(s: unknown): s is string {
  if (typeof s !== "string" || !ISO_DATE_RE.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return false;
  return d.toISOString().startsWith(s);
}

export function isHexColor(s: unknown): s is string {
  return typeof s === "string" && HEX_COLOR_RE.test(s);
}

// Parse a time string into seconds. Accepts:
//   "H:MM:SS"  -> hours, minutes, seconds
//   "MM:SS"    -> minutes, seconds
//   123        -> raw seconds (number or numeric string)
//   "" / null / undefined -> null (upcoming race)
export function parseTimeToSeconds(input: unknown): number | null | "invalid" {
  if (input === null || input === undefined || input === "") return null;
  if (typeof input === "number" && Number.isFinite(input) && input >= 0) {
    return Math.round(input);
  }
  if (typeof input !== "string") return "invalid";
  const trimmed = input.trim();
  if (trimmed === "") return null;
  const hms = HMS_RE.exec(trimmed);
  if (hms) {
    return Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3]);
  }
  const ms = MS_RE.exec(trimmed);
  if (ms) {
    return Number(ms[1]) * 60 + Number(ms[2]);
  }
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return "invalid";
}

export function formatSecondsHMS(sec: number | null | undefined): string {
  if (sec === null || sec === undefined) return "";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.round(sec % 60);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

const KM_PER_MILE = 1.60934;

export function milesToKm(mi: number): number {
  return Math.round(mi * KM_PER_MILE * 1000) / 1000;
}

export function kmToMiles(km: number): number {
  return Math.round((km / KM_PER_MILE) * 1000) / 1000;
}

export function coerceBool(input: unknown): boolean | "invalid" {
  if (typeof input === "boolean") return input;
  if (typeof input === "number") return input !== 0;
  if (typeof input !== "string") return "invalid";
  const v = input.trim().toLowerCase();
  if (["true", "1", "yes", "y"].includes(v)) return true;
  if (["false", "0", "no", "n", ""].includes(v)) return false;
  return "invalid";
}
