# syntax=docker/dockerfile:1
# Abhängigkeiten auf der Plattform des Build-Rechners installieren. Sie sind reines JavaScript
# und passen darum für amd64 und arm64.
FROM --platform=$BUILDPLATFORM node:24-alpine AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

FROM node:24-alpine
LABEL org.opencontainers.image.title="Mainstay" \
      org.opencontainers.image.description="Bekannte Störungen, Anleitungen und Rückmeldungen für den Support" \
      org.opencontainers.image.source="https://github.com/BanioX/ATL-ApplicationsEngineering"
WORKDIR /app
COPY --from=dependencies /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY public ./public

ARG APP_VERSION=entwicklung
ARG APP_REVISION=lokal
ENV NODE_ENV=production \
    PORT=8080 \
    APP_VERSION=$APP_VERSION \
    APP_REVISION=$APP_REVISION
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "src/server.js"]
