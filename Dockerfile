# syntax=docker/dockerfile:1
# =============================================================================
# Sweet Web Beauty — production image (Render image-backed web service or any
# container host). Nothing is deployed by this file.
#
# Build (from the project folder, on a machine with Docker):
#   docker build --platform linux/amd64 \
#     --build-arg NEXT_PUBLIC_SITE_URL=https://<service>.onrender.com \
#     --build-arg NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co \
#     --build-arg NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key> \
#     -t sweet-web-beauty:<version> .
#
# Only PUBLIC values are build arguments (they end up in the browser code anyway).
# Every secret (SUPABASE_SECRET_KEY, STRIPE_*, RESEND_API_KEY, CRON_SECRET,
# LINK_SIGNING_SECRET…) is given by Render at runtime and never enters the image:
# .dockerignore keeps every .env file out of the build context.
# =============================================================================

ARG NODE_VERSION=26

# ---- 1. Dependencies (exact versions from package-lock.json) ----------------
FROM node:${NODE_VERSION}-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ---- 2. Build ----------------------------------------------------------------
FROM node:${NODE_VERSION}-slim AS build
WORKDIR /app
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ENV NEXT_TELEMETRY_DISABLED=1 \
    NEXT_OUTPUT=standalone \
    NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL} \
    NEXT_PUBLIC_SUPABASE_URL=${NEXT_PUBLIC_SUPABASE_URL} \
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}
RUN test -n "$NEXT_PUBLIC_SITE_URL" || (echo "Build argument NEXT_PUBLIC_SITE_URL is required (public address of the site)." >&2; exit 1)
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ---- 3. Runtime: minimal server, unprivileged user ---------------------------
FROM node:${NODE_VERSION}-slim AS run
WORKDIR /app
# APP_ENV is deliberately NOT set here: Render sets it ("preview" until the owner
# opens sales). Without it the app would consider itself in production.
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=10000
# Security (audit of 21 November 2026): latest Debian fixes (glibc, zlib…), and no package
# manager in the running image — `node server.js` never uses npm, npx or corepack, whose
# bundled modules carried known vulnerabilities (undici, brace-expansion).
RUN apt-get update \
 && apt-get -y upgrade --no-install-recommends \
 && rm -rf /var/lib/apt/lists/* \
 && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
           /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-*
RUN groupadd --system --gid 1001 nodejs && useradd --system --uid 1001 --gid nodejs nextjs
# The code belongs to root and is read-only for the server user: an intruder running as
# "nextjs" could not alter it. Only Next.js's cache folder (optimized images) is writable.
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
RUN mkdir -p .next/cache && chown nextjs:nodejs .next/cache
USER nextjs
EXPOSE 10000
# Always listen on 0.0.0.0, even if the platform sets its own HOSTNAME: bound to
# another address, Next.js turns the internal rewrite of French URLs
# (/fr/boutique → /fr/shop) into an external proxy and they loop (seen in tests).
CMD ["env", "HOSTNAME=0.0.0.0", "node", "server.js"]
