#!/usr/bin/env bash
# Assembles dist/ for the Workers Assets binding.
# Layout: dist/_apex/, dist/_app/, dist/_public/  — the Worker rewrites
# the URL path with the right prefix based on Host before delegating to ASSETS.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
DIST="$ROOT/dist"

rm -rf "$DIST"
mkdir -p "$DIST/_apex" "$DIST/_app" "$DIST/_public"

# Apex landing page (raceresults.site)
cp -R "$ROOT/apex/." "$DIST/_apex/"

# Editor SPA (app.raceresults.site)
cp -R "$ROOT/editor/." "$DIST/_app/"

# Public tenant template (*.raceresults.site)
cp -R "$ROOT/public-site/." "$DIST/_public/"

echo "Built $DIST"
