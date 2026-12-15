# syntax=docker/dockerfile:1

# Production image for the pnpm workspace: shared -> backend -> frontend.
# Debian slim is required here: ONLYOFFICE's x2t/docbuilder and onnxruntime-node
# (local embeddings) are glibc binaries and do not run under Alpine/musl.
FROM node:22-bookworm-slim AS base

# pnpm is pinned by the "packageManager" field in the root package.json.
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    NEXT_TELEMETRY_DISABLED=1 \
    HF_HOME=/app/.cache/huggingface \
    DOCBUILDER_PATH=/opt/onlyoffice/documentbuilder-9.4/docbuilder \
    DOCBUILDER_LIB_DIR=/opt/onlyoffice/documentbuilder-9.4 \
    X2T_PATH=/opt/onlyoffice/documentbuilder-9.4/x2t \
    LD_LIBRARY_PATH=/opt/onlyoffice/documentbuilder-9.4

RUN npm install -g pnpm@10.33.2

# poppler-utils provides pdftotext. Fonts are used by docbuilder/x2t when
# rendering DOCX to PDF. binutils/tar/xz-utils unpack the .deb.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      binutils \
      ca-certificates \
      fontconfig \
      fonts-crosextra-carlito \
      fonts-liberation \
      fonts-noto-core \
      libgcc-s1 \
      libstdc++6 \
      openssl \
      poppler-utils \
      tar \
      tzdata \
      xz-utils \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

FROM base AS deps

# Native modules (better-sqlite3, sharp, Prisma engines) need a toolchain only
# while installing. NODE_ENV must stay non-production here or pnpm skips the
# devDependencies that contain prisma, tsup and typescript.
RUN apt-get update \
 && apt-get install -y --no-install-recommends g++ make pkg-config python3 \
 && rm -rf /var/lib/apt/lists/*

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY shared/package.json ./shared/
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/

RUN pnpm install --frozen-lockfile

FROM deps AS build

# The Next.js API rewrite destination is baked into the build, and all of its
# uses are server-side, so the internal Compose service name is safe here.
ARG NEXT_PUBLIC_API_URL=http://backend:5000
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    DATABASE_URL=postgresql://build:build@localhost:5432/build \
    NODE_OPTIONS=--max-old-space-size=4096

COPY . .

RUN pnpm --filter shared build \
 && pnpm --filter backend exec prisma generate \
 && pnpm --filter frontend build \
 && cp -a /app/frontend/.next/standalone /app/_standalone \
 && cp -a /app/frontend/.next/static /app/_static \
 && rm -rf /app/frontend/node_modules /app/frontend/.next /app/docker \
 && mkdir -p /app/frontend/.next \
 && cp -a /app/_standalone/node_modules /app/frontend/node_modules \
 && cp -a /app/_standalone/frontend/. /app/frontend/ \
 && cp -a /app/_static /app/frontend/.next/static \
 && rm -rf /app/_standalone /app/_static

FROM base AS runtime

ENV NODE_ENV=production \
    PORT=5000 \
    HOST=0.0.0.0

RUN useradd -m -u 10001 -s /bin/sh appuser

# --chown avoids a second full copy of /app (a plain chown -R would duplicate
# the whole node_modules layer in the image).
COPY --chown=appuser:appuser --from=build /app /app

# Prod template uploads (docker/uploads/, gitignored data + tracked .gitkeep):
# baked in so a fresh uploads volume seeds with production files on first boot.
COPY --chown=appuser:appuser docker/uploads/ /app/backend/uploads/

# ONLYOFFICE DocumentBuilder 9.4 fills DOCX templates and converts DOCX to PDF
# through x2t. Its postinst regenerates the font index, so reproduce that step
# here (the .deb metadata is not registered with dpkg).
COPY docker/vendor/cspc-documentbuilder_9.4.0-1_amd64.deb /tmp/docbuilder.deb
RUN cd /tmp \
 && ar x docbuilder.deb \
 && tar -xf data.tar.* -C / \
 && TREE=/opt/onlyoffice/documentbuilder-9.4 \
 && LD_LIBRARY_PATH="$TREE" "$TREE/allfontsgen" \
      --input="$TREE/fonts" \
      --allfonts="$TREE/sdkjs/common/AllFonts.js" \
      --selection="$TREE/sdkjs/common/font_selection.bin" \
      --use-system=true \
 && cp "$TREE/sdkjs/common/font_selection.bin" "$TREE/font_selection.bin" \
 && rm -rf /tmp/*

COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh \
 && install -d -o appuser -g appuser \
      /app/backend/uploads/templates \
      /app/backend/public \
      /app/.cache/huggingface

USER appuser

EXPOSE 3000 5000

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
