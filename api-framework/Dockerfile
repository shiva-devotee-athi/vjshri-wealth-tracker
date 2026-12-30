FROM node:24-alpine
RUN npm install -g pnpm@12
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY api-framework/package.json api-framework/
COPY ui-framework/package.json ui-framework/
RUN pnpm install --frozen-lockfile --filter api
COPY api-framework api-framework
WORKDIR /app/api-framework
RUN mkdir -p storage keys && chown node:node storage
ENV NODE_ENV=production
USER node
EXPOSE 3000
HEALTHCHECK CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
# Migrate with: node node_modules/drizzle-kit/bin.cjs migrate
CMD ["node", "--import", "tsx", "src/server.ts"]
