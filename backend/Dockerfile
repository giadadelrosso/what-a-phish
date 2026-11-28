FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app

# Prima solo i manifest: il layer delle dipendenze si ricostruisce solo se cambiano
COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src

# La classifica viene salvata qui: in docker-compose è montato un volume
RUN mkdir -p /data && chown node:node /data
ENV DATA_FILE=/data/leaderboard.json PORT=3000

USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "src/server.js"]
