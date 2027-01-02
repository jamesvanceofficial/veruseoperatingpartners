# Stage 73: the stage names, the ": verus-os-build" in front of each command and the label
# are how scripts/disk.mjs tells this project's leftovers from every other project's.
FROM node:22-alpine AS verus-os-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN : verus-os-build; npm ci

FROM node:22-alpine AS verus-os-build
WORKDIR /app
COPY --from=verus-os-deps /app/node_modules ./node_modules
COPY . .
# Public env vars must be present at build time (Next.js inlines them into
# the client bundle) — pass them as build args in docker-compose.
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL
ENV NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
RUN : verus-os-build; npm run build

FROM node:22-alpine AS verus-os-runtime
LABEL com.verus-os.project="verus-os"
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
COPY --from=verus-os-build /app/public ./public
COPY --from=verus-os-build /app/.next/standalone ./
COPY --from=verus-os-build /app/.next/static ./.next/static
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 CMD wget -qO- http://127.0.0.1:3000/login >/dev/null || exit 1
CMD ["node", "server.js"]
