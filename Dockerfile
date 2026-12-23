FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY *.js *.mjs *.css index.html ./
COPY assets ./assets
RUN npm test && npm run build

FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates python3-venv \
    && python3 -m venv /opt/youtube \
    && /opt/youtube/bin/pip install --no-cache-dir 'yt-dlp[default]' \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV PATH="/opt/youtube/bin:${PATH}" HOST=0.0.0.0 PORT=4317
COPY package.json server.js access.js youtube-server.js media.js ./
COPY --from=build /app/node_modules/jose ./node_modules/jose
COPY --from=build /app/dist/index.html ./dist/index.html
USER node
EXPOSE 4317
CMD ["node", "server.js"]
