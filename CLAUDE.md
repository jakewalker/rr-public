# CLAUDE.md

## Project Overview

**Two things coexist in this repo:**

1. **Legacy static site** at the repo root — the original single-user dashboard for Jake Walker.
   Files: `index.html`, `styles.css`, `races.json`, `manage.html`, `CNAME`, `.nojekyll`.
   Deployed via **GitHub Pages** to `raceresults.jakewalker.com`. Independent of (2). If you change root files, GitHub Pages redeploys automatically on push to `main`.

2. **Multi-tenant SaaS** (the active development target). A Cloudflare Workers service that serves three roles from a single Worker, keyed by `Host` header:
   - `raceresults.site` — apex landing + signup form
   - `app.raceresults.site` — editor SPA + authenticated API + magic-link verifier
   - `*.raceresults.site` — public read-only tenant sites at `<sub>.raceresults.site`

   Users sign up with email + a subdomain, get a magic-link email, and manage their data through the editor. Public sites are static-feeling and cached at Cloudflare's edge.

The plan is at `/Users/jake/.claude/plans/this-is-a-github-harmonic-sunrise.md`.

## Architecture (multi-tenant service)

```
┌─────────────────────────────────────────────────────────────┐
│  Cloudflare Worker (worker/src/index.ts)                    │
│  Routes:                                                    │
│    raceresults.site/*         → apex (apex/)                │
│    app.raceresults.site/*     → editor SPA (editor/)        │
│    *.raceresults.site/*       → public template (public-site/)
│                                                             │
│  Bindings:  DB (D1, "raceresults") · ASSETS (./dist)        │
│  Vars:      BASE_DOMAIN, EMAIL_FROM                         │
│  Secrets:   RESEND_API_KEY                                  │
└─────────────────────────────────────────────────────────────┘
```

- **Auth:** magic-link email only. Sessions are opaque random IDs in a `Set-Cookie: rr_session=...; HttpOnly; Secure; SameSite=Lax`. Cookie is host-only on `app.raceresults.site` so it never leaks to tenant sites. No password, no JWT, no passkey yet.
- **Email:** Resend REST API via `worker/src/lib/email.ts`. In dev (no `RESEND_API_KEY`), the magic-link URL is logged to console.
- **DB:** D1 SQLite. Schema in `worker/migrations/0001_init.sql`. Times stored as `time_sec INTEGER`; distances as `distance_km REAL`. Pace & PB flags computed on read, never stored.

## Project Structure

```
├── index.html, styles.css, races.json, manage.html, CNAME, .nojekyll
│        ← legacy GH Pages site (left alone)
├── wrangler.toml          Worker config + routes + D1 binding
├── package.json           dev scripts (wrangler, build.sh)
├── tsconfig.json
├── build.sh               assembles dist/{_apex,_app,_public}/
├── worker/
│   ├── src/
│   │   ├── index.ts                  host router entry
│   │   ├── routes/
│   │   │   ├── public.ts             GET /api/public/site
│   │   │   ├── auth.ts               signup/login/verify/logout/me
│   │   │   ├── sites.ts              site CRUD
│   │   │   ├── races.ts              race CRUD + bulk import
│   │   │   └── goals.ts              goal CRUD
│   │   ├── lib/
│   │   │   ├── host.ts               Host header → {apex,app,tenant}
│   │   │   ├── assets.ts             host-prefix asset serving + SPA fallback
│   │   │   ├── auth.ts               sessions, magic-link tokens
│   │   │   ├── email.ts              Resend wrapper
│   │   │   ├── ids.ts                ULID + base64url random token + sha256
│   │   │   ├── csv.ts                ~RFC4180 parser
│   │   │   ├── validate.ts           subdomain/date/time/color
│   │   │   └── responses.ts          json/jsonError/redirect helpers
│   │   ├── reserved.ts               reserved subdomain set
│   │   └── types.ts                  Env + row types
│   └── migrations/
│       └── 0001_init.sql
├── public-site/           tenant template (Workers Assets serves this for *.raceresults.site)
│   ├── index.html         (derived from root /index.html, fetch swapped to /api/public/site)
│   ├── styles.css         (same as root)
│   ├── app.js             (was inline JS, externalized)
│   └── 404.html
├── editor/                app.raceresults.site SPA
│   ├── index.html
│   ├── styles.css
│   └── src/
│       ├── main.js        path router + view dispatch
│       ├── api.js         fetch wrapper, ApiError, toast helper
│       └── views/
│           ├── login.js  dashboard.js  site-settings.js
│           ├── races.js  import.js     goals.js  account.js
└── apex/                  raceresults.site landing + signup form
    ├── index.html  styles.css  app.js
```

## API surface (multi-tenant service)

All JSON. `{error: {code, message}}` on failure. Session cookie only sent to `app.raceresults.site`.

**Public** (no auth; Host resolves the tenant)
- `GET /api/public/site`

**Auth** (app + apex)
- `POST /api/signup` `{email, subdomain}` — issues signup magic link
- `POST /api/login` `{email}` — issues login magic link
- `GET /auth/verify?token=...` — consumes token, sets session, 302 to `/`
- `POST /api/logout`
- `GET /api/me`

**Editor** (`app.raceresults.site`, session required)
- `GET/POST /api/sites`
- `GET/PATCH/DELETE /api/sites/:id`
- `GET/POST /api/sites/:id/races` · `PATCH/DELETE /api/sites/:id/races/:raceId` · `POST /api/sites/:id/races/import`
- `GET/POST /api/sites/:id/goals` · `PATCH/DELETE /api/sites/:id/goals/:goalId`

## Local dev

Browser auto-resolves `*.localhost` to 127.0.0.1, so wildcard subdomains work without `/etc/hosts`. Set `BASE_DOMAIN=localhost` for local dev (the entry already detects `*.localhost` correctly).

```
npm install
npm run migrate:local
npm run seed:local      # only if you've created worker/migrations/seed.sql
npm run dev             # builds dist/ then wrangler dev
```

Then visit:
- http://localhost:8787/                — apex landing
- http://app.localhost:8787/            — editor
- http://jake.localhost:8787/           — public tenant (after seeding/creating)

In dev, the magic-link URL is logged to the console because `RESEND_API_KEY` is unset.

## Code conventions

- **Worker TS:** strict; `noUncheckedIndexedAccess`. ULID for primary keys. Times in seconds, distances in km. Errors as `{error:{code,message}}` JSON. Routes are flat functions taking `(env, request, ...params)`.
- **Editor JS:** plain ES modules, no bundler, no framework. Path-based router with `window.history.pushState`. Centralized `fetch` wrapper in `editor/src/api.js`. All HTML interpolation passes user content through `escapeHtml`.
- **Public site JS:** also ES modules. Drives header text, accent color, default units, and goals from the API response.
- **CSS:** custom properties on `:root`, kebab-case classes, mobile breakpoints at ~760/540px.

## Deferred / not in v1

Passkeys, custom user domains, payments, analytics, profile pictures, theme presets, dark mode, photos/GPX/maps, public directory, social, multi-user-per-site, API tokens, Strava OAuth, webhooks, i18n, PWA. See the plan for the full list.

# userEmail
The user's email address is jake@blockleviton.com.

# currentDate
Today's date is 2026-05-26.
