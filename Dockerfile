# syntax=docker/dockerfile:1

FROM node:24-alpine AS build
WORKDIR /app
RUN npm install -g pnpm@12.23.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

# Bun sirve dist/ y el quiz en vivo (WebSocket + SQLite nativos, sin node_modules).
FROM oven/bun:1-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY server ./server
COPY src/quiz ./src/quiz
ENV PORT=80 DIST=/app/dist QUIZ_DB=/data/quiz.db
VOLUME /data
EXPOSE 80
CMD ["bun", "server/index.ts"]
