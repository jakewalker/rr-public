# raceresults.site

Multi-tenant race-results dashboards. Anyone can sign up for `yourname.raceresults.site`, log races, and share a clean public page.

Built on Cloudflare Workers + D1 + Workers Assets. One Worker handles the apex landing, the editor SPA, and every tenant's public site. Magic-link email auth via Resend. No passwords.

## One-time setup

You'll need:
- A Cloudflare account with `raceresults.site` already on Cloudflare DNS (you have this).
- A Resend account (free tier is plenty).
- Node 20+ and `npm`.

### 1. Install dependencies

```bash
npm install
```

This installs `wrangler` and TypeScript locally.

### 2. Authenticate wrangler

```bash
npx wrangler login
```

Opens a browser window to authorize Wrangler against your Cloudflare account.

### 3. Create the D1 database

```bash
npx wrangler d1 create raceresults
```

The output contains a `database_id`. **Copy it into `wrangler.toml`** (replace the `PLACEHOLDER_RUN_WRANGLER_D1_CREATE` value).

### 4. Apply migrations

```bash
npm run migrate:local     # for local dev
npm run migrate:remote    # for production
```

### 5. Set up Resend

1. Sign up at https://resend.com.
2. Add `raceresults.site` as a sending domain.
3. Add the DKIM, SPF, and DMARC DNS records Resend shows you. (They're a few `TXT` and `MX` records.)
4. Wait for Resend to mark the domain as verified.
5. Create an API key with the **Send** scope.
6. Set it as a Worker secret:

```bash
npx wrangler secret put RESEND_API_KEY
```

Paste the key when prompted.

#### Optional: signup notifications

If you want an email every time someone new completes signup, set an admin address as a secret:

```bash
npx wrangler secret put ADMIN_NOTIFY_EMAIL
```

It's silently skipped if unset. Notifications fire only on successful verification, not on every form submission, so typos and bots don't generate noise.

### 6. Cloudflare DNS

In the Cloudflare dashboard for `raceresults.site`:

| Type  | Name | Target              | Proxied |
|-------|------|---------------------|---------|
| A     | `@`  | `192.0.2.1` (dummy) | Proxied |
| CNAME | `app`| `raceresults.site`  | Proxied |
| CNAME | `*`  | `raceresults.site`  | Proxied |

The dummy A record is so the proxy has somewhere to attach; the Worker routes intercept everything before it would hit that IP.

### 7. Verify wildcard SSL (do this before deploying)

In Cloudflare → SSL/TLS → Edge Certificates, confirm Universal SSL is enabled. The wildcard `*.raceresults.site` is covered by the free Universal cert (one level deep). To sanity-check: after the DNS records above propagate, visit `https://anything-random.raceresults.site` in a browser — you should get a valid-cert TLS handshake (the response will 404 from the proxy until the Worker is deployed, but TLS should succeed). If TLS fails, stop and investigate before continuing.

### 8. Deploy

```bash
npm run deploy
```

This runs `build.sh` to assemble `dist/`, then `wrangler deploy`. Wrangler will pick up the routes from `wrangler.toml` and attach them to your zone.

Visit:
- `https://raceresults.site/` — landing + signup
- `https://app.raceresults.site/login` — sign-in form
- `https://<your-test-name>.raceresults.site/` — after you sign up for one

## Local development

```bash
npm run migrate:local    # one-time, or after schema changes
npm run dev
```

Open:
- `http://localhost:8787/` — apex
- `http://app.localhost:8787/` — editor (modern browsers resolve `*.localhost` to 127.0.0.1)
- `http://<sub>.localhost:8787/` — tenant site (after signing up)

`BASE_DOMAIN` is `raceresults.site` in prod (set in `wrangler.toml`), but the host parser falls back to `.localhost` in dev automatically. To force `localhost` mode without code changes, add to a `.dev.vars` file:

```
BASE_DOMAIN=localhost
EMAIL_FROM=noreply@localhost
```

Without a `RESEND_API_KEY` set, the Worker logs magic-link URLs to the console (`wrangler dev` output) instead of sending email.

### Seed data for local testing (optional)

Create `worker/migrations/seed.sql`:

```sql
INSERT INTO users (id, email, email_verified_at, created_at) VALUES
  ('01TESTUSER0000000000000000', 'test@example.com', strftime('%s','now'), strftime('%s','now'));

INSERT INTO sites (id, owner_user_id, subdomain, display_name, subtitle, accent_color, default_units, is_published, created_at, updated_at) VALUES
  ('01TESTSITE0000000000000000', '01TESTUSER0000000000000000', 'jake', 'Jake Walker', 'Race Results & Personal Bests', '#0f766e', 'mi', 1, strftime('%s','now'), strftime('%s','now'));
```

Then:

```bash
npm run seed:local
```

(The file is gitignored so you can keep personal data locally.)

## Day-to-day commands

```bash
npm run build         # assemble dist/ from apex/, editor/, public-site/
npm run dev           # build + wrangler dev (local)
npm run deploy        # build + wrangler deploy (remote)
npm run typecheck     # tsc --noEmit
npm run migrate:local # apply pending migrations to local D1
npm run migrate:remote
```

## Editable text files

Three plain-text files in `worker/src/` control list-style policy without touching code. Edit, run `npm run deploy`, done. Format for all three: one entry per line, `#` for comments, blank lines ignored.

- **`reserved.txt`** — subdomains nobody can claim (`www`, `app`, `api`, etc.).
- **`profanity.txt`** — words that get rejected from subdomains, display names, subtitles, race names, and goal text. Word-boundary case-insensitive match — `Bass` doesn't trip `ass`. Curated short, not exhaustive; expand by appending.
- **`redirects.txt`** — `<source>  <target>` per line. Visiting `<source>.raceresults.site/<path>` 301s to `<target>.raceresults.site/<path>`. Source subdomains are automatically reserved, so a redirect can't be claimed out from under itself.

## Adding a migration

1. Create `worker/migrations/0002_<name>.sql` (forward-only — never edit applied migrations).
2. `npm run migrate:local` to apply locally.
3. `npm run migrate:remote` after deploying (the GH Actions workflow does this if configured).

## Optional: GitHub Actions deploy

Create `.github/workflows/deploy.yml`:

```yaml
name: deploy
on:
  push:
    branches: [main]
    paths-ignore:
      - 'README.md'
      - 'CLAUDE.md'
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: npm ci
      - run: npm run build
      - uses: cloudflare/wrangler-action@v3
        with:
          apiToken: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          accountId: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
          command: d1 migrations apply raceresults --remote
      - uses: cloudflare/wrangler-action@v3
        with:
          apiToken: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          accountId: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
          command: deploy
```

In repo settings → Secrets, add `CLOUDFLARE_API_TOKEN` (a token with **Workers Scripts: Edit**, **D1: Edit**, **Account: Read**) and `CLOUDFLARE_ACCOUNT_ID`.

## Tradeoffs / scope

This is a hobby project, not a startup. v1 intentionally **does not** include passkeys, custom user domains, payments, analytics, theme presets, photos, GPX maps, public directory, social features, multi-user-per-site, API tokens, Strava sync, or i18n. See `CLAUDE.md` and `/Users/jake/.claude/plans/this-is-a-github-harmonic-sunrise.md` for the full deferred list.

## License

Personal project; no license declared. Ask if you'd like to reuse anything.
