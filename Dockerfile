FROM node:24-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 SPL_DATA=/data SPL_CHROMIUM=/usr/bin/chromium
WORKDIR /app
COPY --chown=node:node package.json package-lock.json *.js ./
COPY --chown=node:node public ./public
RUN --mount=type=secret,id=build_ca \
    --mount=type=tmpfs,target=/var/lib/apt/lists \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi && \
    npm ci --no-audit --no-fund --omit=dev && npm cache clean --force && \
    apt-get update && apt-get install -y --no-install-recommends chromium fonts-liberation ca-certificates && apt-get clean && \
    mkdir -p /data && chown node:node /data && chmod 700 /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=6s --start-period=12s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:3000/livez').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server.js"]
