FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app

# Prima solo i manifest: il layer delle dipendenze si ricostruisce solo se cambiano
COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src

# Volume per la chiave di firma (se AUTH_SECRET non è impostata)
RUN mkdir -p /data && chown node:node /data
ENV PORT=3000 DATA_DIR=/data

USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "src/server.js"]
