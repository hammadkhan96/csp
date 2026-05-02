FROM node:22-bookworm-slim AS frontend-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-bookworm-slim AS frontend-build
WORKDIR /app
COPY --from=frontend-deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS server-deps
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev

FROM node:22-bookworm-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5050
ENV SQLITE_PATH=/data/customer-portal.sqlite

COPY --from=server-deps /app/server/node_modules ./server/node_modules
COPY server ./server
COPY public ./public
COPY --from=frontend-build /app/dist ./dist

RUN mkdir -p /data

EXPOSE 5050

CMD ["node", "server/index.js"]
