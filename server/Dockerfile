# Se construye desde la raíz del repositorio (ver deploy/docker-compose.yml).
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY server/package.json server/package-lock.json ./server/
RUN cd server && npm ci --omit=dev && npm cache clean --force
COPY server/src ./server/src
COPY web ./web
ENV WEB_DIR=/app/web DATA_DIR=/data PORT=3000
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/api/salud || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "server/src/index.js"]
