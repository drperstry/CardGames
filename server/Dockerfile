# Majlis Cards relay — tiny stateless WebSocket forwarder.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
# Locked, audited versions only (no install scripts).
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY relay.js ./
USER node
ENV PORT=8787
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:${PORT}/healthz || exit 1
CMD ["node", "relay.js"]
