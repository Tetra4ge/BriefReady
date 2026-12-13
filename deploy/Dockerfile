# One image per Node service: docker build --build-arg SERVICE=api -f deploy/Dockerfile .
# SERVICE is the folder under backend/ (api, realtime or workers).
FROM node:24-slim
ARG SERVICE
ENV SERVICE=${SERVICE}
WORKDIR /app
COPY . .
RUN npm ci --workspace=@briefready/${SERVICE} --include-workspace-root --no-audit --no-fund \
 && npm install -g tsx@4.23.15 --no-audit --no-fund
ENV NODE_ENV=production
WORKDIR /app/backend/${SERVICE}
# the entry file differs: workers start from index.ts, the others from server.ts
CMD ["sh", "-c", "if [ -f src/server.ts ]; then exec tsx src/server.ts; else exec tsx src/index.ts; fi"]
