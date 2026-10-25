# Build from the repo root:  docker build -f deploy/docker/api.Dockerfile --target api -t medigrant-api .
# Migrations:                docker build -f deploy/docker/api.Dockerfile --target migrate -t medigrant-migrate .

FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS deps
COPY . .
RUN pnpm install --frozen-lockfile

FROM deps AS build
RUN pnpm --filter @medigrant/api exec prisma generate \
 && pnpm --filter @medigrant/api build \
 && pnpm --filter @medigrant/api deploy --prod --legacy /out

# Runtime image: compiled API plus production dependencies only.
FROM node:22-alpine AS api
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out ./
USER node
EXPOSE 3001
CMD ["node", "dist/main.js"]

# Migration image: includes the Prisma CLI. Runs as a Kubernetes Job before each release.
FROM deps AS migrate
ENV NODE_ENV=production
WORKDIR /repo/packages/api
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]
