FROM node:24-alpine AS build
RUN npm install -g pnpm@12
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY api-framework/package.json api-framework/
COPY ui-framework/package.json ui-framework/
RUN pnpm install --frozen-lockfile --filter web
COPY ui-framework ui-framework
RUN pnpm --filter web build

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY ui-framework/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/ui-framework/build/client /usr/share/nginx/html
EXPOSE 8080
