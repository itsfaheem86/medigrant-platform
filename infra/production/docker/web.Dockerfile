# Builds the admin portal and the patient site.
# Admin:   docker build -f infra/production/docker/web.Dockerfile --target admin --build-arg VITE_API_URL=https://api.example.com/api -t medigrant-admin .
# Patient: docker build -f infra/production/docker/web.Dockerfile --target patient --build-arg NEXT_PUBLIC_API_URL=https://api.example.com/api -t medigrant-patient .

FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS deps
COPY . .
RUN pnpm install --frozen-lockfile

# Admin is a static bundle served by nginx.
FROM deps AS admin-build
ARG VITE_API_URL
ENV VITE_API_URL=$VITE_API_URL
RUN pnpm --filter @medigrant/admin build

FROM nginx:1.27-alpine AS admin
COPY infra/production/docker/nginx-spa.conf /etc/nginx/conf.d/default.conf
COPY --from=admin-build /repo/apps/client/admin/dist /usr/share/nginx/html
EXPOSE 8080

# Patient is a Next.js server, so it runs next start with production dependencies.
FROM deps AS patient-build
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
RUN pnpm --filter @medigrant/patient build \
 && pnpm --filter @medigrant/patient deploy --prod --legacy /out

FROM node:22-alpine AS patient
ENV NODE_ENV=production
WORKDIR /app
COPY --from=patient-build /out ./
COPY --from=patient-build /repo/apps/client/patient/.next ./.next
USER node
EXPOSE 4000
CMD ["node_modules/.bin/next", "start", "--port", "4000"]
