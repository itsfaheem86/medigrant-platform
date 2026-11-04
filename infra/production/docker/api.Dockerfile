# Build from the repo root:  docker build -f infra/production/docker/api.Dockerfile --target api -t medigrant-api .
# Migrations:                docker build -f infra/production/docker/api.Dockerfile --target migrate -t medigrant-migrate .
#
# Stages: base (Node + pnpm) -> deps (install) -> build (compile, prune) -> api (runtime image), and deps -> migrate.
# Only the api and migrate targets are used. The CodeBuild project builds both.

# Base image: Node 22 on Alpine (small), with pnpm enabled through corepack.
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

# Copies the whole monorepo and installs every dependency from the lockfile. The lockfile makes the install reproducible.
FROM base AS deps
COPY . .
RUN pnpm install --frozen-lockfile

# Generates the Prisma client, compiles the API, and writes a production-only copy into /out.
FROM deps AS build
# Prisma reads these to generate the client, which does not connect. Placeholders only; the real values come from Kubernetes.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build DATABASE_APP_URL=postgresql://build:build@localhost:5432/build
RUN pnpm --filter @medigrant/api exec prisma generate \
 && pnpm --filter @medigrant/api build \
 && pnpm --filter @medigrant/api deploy --prod --legacy /out

# Runtime image: compiled API plus production dependencies only. No dev tools, and no source code.
FROM node:22-alpine AS api
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out ./
# Runs as the non-root "node" user.
USER node
EXPOSE 3001
CMD ["node", "dist/main.js"]

# Migration image: includes the Prisma CLI. Runs as a Kubernetes Job before each release.
# It is built from deps, so it has the full repo, and the Prisma schema and migrations are inside it.
FROM deps AS migrate
ENV NODE_ENV=production
WORKDIR /repo/apps/services/core
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]
