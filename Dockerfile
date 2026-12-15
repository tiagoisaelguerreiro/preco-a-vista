FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
COPY package.json server.mjs ./
COPY lib ./lib
COPY public ./public
COPY scripts ./scripts
COPY sources ./sources
COPY data/catalog.json data/refresh-status.json ./data/
CMD ["node", "server.mjs"]
