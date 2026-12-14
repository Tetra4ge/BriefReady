# One image for the API, the realtime service and the workers.
# Each service starts with its own command in compose.prod.yaml.
FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production

# Dependencies first, so a code change does not reinstall them.
COPY package.json package-lock.json ./
COPY backend ./backend
COPY shared ./shared
COPY tooling ./tooling
COPY eval/package.json ./eval/package.json
COPY infra/package.json ./infra/package.json
COPY frontend/web/package.json ./frontend/web/package.json
RUN npm ci --include=dev \
      --workspace=@briefready/api \
      --workspace=@briefready/realtime \
      --workspace=@briefready/workers \
      --include-workspace-root \
 && npm cache clean --force

USER node
