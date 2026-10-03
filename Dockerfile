# Production image: the built site plus the /api server. Configure with environment
# variables (ANTHROPIC_API_KEY, INVITE_CODES, DAILY_AI_LIMIT). Mount /app/data on a
# persistent volume, or the usage log, events and feedback are lost on redeploy.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Optional, for Google Calendar sync: docker build --build-arg VITE_GOOGLE_CLIENT_ID=... .
ARG VITE_GOOGLE_CLIENT_ID=
ENV VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID
RUN npm run build:all

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
COPY scripts ./scripts
VOLUME /app/data
EXPOSE 3000
CMD ["node", "dist-server/prod.js"]
