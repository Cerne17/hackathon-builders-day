#!/bin/sh
# Vercel build for apps/web (vercel.json → buildCommand).
#
# Production deploys apply pending Drizzle migrations to Neon before building,
# so merged schema changes can never reach production without their tables.
# If a migration fails, the build fails and the previous deploy keeps serving.
#
# Preview deploys do NOT migrate: they share the database credentials, and an
# unreviewed PR must not change the production schema.
set -eu
cd "$(dirname "$0")/.."   # apps/web, wherever this is called from

if [ "${VERCEL_ENV:-}" = "production" ]; then
  echo "[build] VERCEL_ENV=production: applying database migrations"
  pnpm --filter @repo/db db:migrate
else
  echo "[build] VERCEL_ENV=${VERCEL_ENV:-local}: skipping migrations (production only)"
fi

exec pnpm exec next build
