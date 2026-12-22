# syntax=docker/dockerfile:1.7
ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-alpine AS base
WORKDIR /app

# pnpm comes from npm because corepack's signature check fails on this image.
# The major version matches pnpm-lock.yaml (lockfileVersion 9) and CI.
FROM base AS deps
RUN npm install -g pnpm@9.15.9
COPY package.json pnpm-lock.yaml .npmrc ./
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm run build

FROM deps AS prune
RUN pnpm prune --prod

FROM base AS runtime
ENV NODE_ENV=production
RUN addgroup -S app && adduser -S app -G app
COPY --from=prune --chown=app:app /app/node_modules ./node_modules
COPY --from=build --chown=app:app /app/dist ./dist
COPY --from=build --chown=app:app /app/drizzle ./drizzle
COPY --from=build --chown=app:app /app/public ./public
COPY --from=build --chown=app:app /app/data/entity-wiki-links.json ./data/entity-wiki-links.json
COPY --from=build --chown=app:app /app/data/places-geo.json ./data/places-geo.json
COPY --from=build --chown=app:app /app/package.json ./package.json
USER app
EXPOSE 8080
CMD ["node", "dist/server.js"]
