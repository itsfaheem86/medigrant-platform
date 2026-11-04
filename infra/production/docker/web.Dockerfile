# Builds the admin portal and the patient site.
# Admin:   docker build -f infra/production/docker/web.Dockerfile --target admin --build-arg VITE_API_URL=https://api.example.com/api -t medigrant-admin .
# Patient: docker build -f infra/production/docker/web.Dockerfile --target patient --build-arg NEXT_PUBLIC_API_URL=https://api.example.com/api -t medigrant-patient .
#
# The two frontends are built separately, from one shared install stage. The API URL is a build argument, because Vite and
# Next.js copy it into the JavaScript at build time. Changing it later needs a rebuild.
# Note: the production deploy hosts these on Cloudflare Pages (see k8s/deployed/README.md), so these images are for local
# runs or other hosts.

# Base image: Node 22 on Alpine, with pnpm through corepack.
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

# Installs every dependency for both apps from the lockfile.
FROM base AS deps
COPY . .
RUN pnpm install --frozen-lockfile

# Admin is a static bundle served by nginx.
# Vite reads VITE_API_URL at build time and writes it into the bundle.
FROM deps AS admin-build
ARG VITE_API_URL
ENV VITE_API_URL=$VITE_API_URL
RUN pnpm --filter @medigrant/admin build

# Serves the built files with nginx on port 8080 (non-root friendly), using the SPA fallback config.
FROM nginx:1.27-alpine AS admin
COPY infra/production/docker/nginx-spa.conf /etc/nginx/conf.d/default.conf
COPY --from=admin-build /repo/apps/client/admin/dist /usr/share/nginx/html
EXPOSE 8080

# Patient is a Next.js server, so it runs next start with production dependencies.
# NEXT_PUBLIC_API_URL is baked in at build time, the same as VITE_API_URL above.
FROM deps AS patient-build
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
RUN pnpm --filter @medigrant/patient build \
 && pnpm --filter @medigrant/patient deploy --prod --legacy /out

# Runtime image: the production dependencies and the built .next folder, run as the non-root node user.
FROM node:22-alpine AS patient
ENV NODE_ENV=production
WORKDIR /app
COPY --from=patient-build /out ./
COPY --from=patient-build /repo/apps/client/patient/.next ./.next
USER node
EXPOSE 4000
CMD ["node_modules/.bin/next", "start", "--port", "4000"]
