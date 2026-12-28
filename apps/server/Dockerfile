# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0

FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
RUN pnpm install --frozen-lockfile --filter @capetown/server
COPY apps/server apps/server
RUN pnpm --filter @capetown/server build && pnpm deploy --filter @capetown/server --prod --legacy /out
# The version this node shows in the list of nodes: the newest heading of the changelog.
COPY CHANGELOG.md ./
RUN sed -n 's/^## \([0-9][0-9.]*\).*/\1/p' CHANGELOG.md | head -1 > /out/VERSION

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /out .
# Encrypted attachment blobs, and what the monitor remembers (named volumes).
RUN mkdir -p /data/attachments /state && chown node:node /data/attachments /state
USER node
EXPOSE 8080
CMD ["node", "dist/index.js"]
