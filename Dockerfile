# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS frontend-builder
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY index.html vite.config.ts tsconfig.json ./
COPY src ./src
COPY public ./public
COPY firebase-applet-config*.json ./

ARG VITE_API_BASE_URL=""
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN npm run build

FROM node:22-bookworm-slim AS production-deps
WORKDIR /app

COPY package*.json ./
# Install production runtime dependencies plus tsx & esbuild without Electron desktop binary bloat.
RUN npm ci --omit=dev && npm install --no-save tsx@^4.21.0 esbuild@^0.25.0

FROM node:22-bookworm-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080
ENV OTEN_DATA_DIR=/tmp/oten_scratch
ENV OTEN_UPLOADS_DIR=/mnt/uploads
ENV OTEN_BACKUPS_DIR=/mnt/backups

RUN mkdir -p /tmp/oten_scratch /mnt/uploads /mnt/backups /app && chown -R node:node /tmp/oten_scratch /mnt/uploads /mnt/backups /app

COPY --from=production-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=frontend-builder --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json tsconfig.json ./
COPY --chown=node:node server.ts ./
COPY --chown=node:node server ./server
COPY --chown=node:node src/utils/slashShortcuts.ts ./src/utils/slashShortcuts.ts
COPY --chown=node:node firebase-applet-config*.json ./

USER node

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npx", "--no-install", "tsx", "server.ts"]
