# Build from the repo root:  docker build -f infra/production/docker/notifications.Dockerfile --target notifications -t medigrant-notifications .
# Migrations:                docker build -f infra/production/docker/notifications.Dockerfile --target migrate -t medigrant-notifications-migrate .
#
# Same shape as api.Dockerfile, for the notifications worker. Stages: base -> deps -> build -> notifications (runtime),
# and deps -> migrate.

# Base image: Node 22 on Alpine, with pnpm through corepack.
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

# Installs every dependency from the lockfile.
FROM base AS deps
COPY . .
RUN pnpm install --frozen-lockfile

# Builds the worker and writes a production-only copy into /out.
FROM deps AS build
# Prisma reads these to generate the client, which does not connect. Placeholders only; the real values come from Kubernetes.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build DATABASE_APP_URL=postgresql://build:build@localhost:5432/build
RUN pnpm --filter @medigrant/notifications exec prisma generate \
 && pnpm --filter @medigrant/notifications build \
 && pnpm --filter @medigrant/notifications deploy --prod --legacy /out

# Runtime image: the compiled worker plus production dependencies. It serves no HTTP port.
FROM node:22-alpine AS notifications
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out ./
USER node
CMD ["node", "dist/main.js"]

# Migration image: includes the Prisma CLI. Runs as a Kubernetes Job before each release.
FROM deps AS migrate
ENV NODE_ENV=production
WORKDIR /repo/apps/services/notifications
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]
