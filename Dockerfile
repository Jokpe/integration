FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev && mkdir -p /data && chown -R node:node /app /data
COPY --chown=node:node . .
USER node
ENV PORT=3000 DATA_DIR=/data NODE_ENV=production
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s CMD wget -qO- http://localhost:3000/healthz || exit 1
CMD ["node", "server.js"]
