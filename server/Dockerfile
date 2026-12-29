FROM node:22-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY server/package.json ./server/
COPY client/package.json ./client/

RUN npm ci --no-audit --no-fund

COPY server ./server
# Generated here for the TypeScript types the build needs; the runtime stage regenerates
# it so the engine binary matches the runtime image's OpenSSL.
RUN npm run db:generate -w server && npm run build -w server

FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY server/package.json ./server/
COPY client/package.json ./client/

RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/server/prisma ./server/prisma

# The query engine must be generated inside the runtime image: Prisma picks the binary
# for the OpenSSL version present at generate time, and copying one built elsewhere
# fails with "could not locate the Query Engine for runtime debian-openssl-3.0.x".
RUN npx --yes prisma@5.22.0 generate --schema server/prisma/schema.prisma

USER node

EXPOSE 3000
CMD ["node", "server/dist/main.js"]
