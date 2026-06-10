FROM node:22-bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY bin/ ./bin/
COPY src/ ./src/
COPY deploy/entrypoint.sh ./deploy/entrypoint.sh
RUN chmod +x ./deploy/entrypoint.sh
# L'enfant fusionné (avec son fusion.json) vit sur un volume inscriptible monté en /work/child.
# Les parents upstream sont clonés à la demande par fuse (parent-ref).
ENTRYPOINT ["/app/deploy/entrypoint.sh"]
CMD ["watch", "--due", "--child", "/work/child"]
