# ──────────────────────────────────────────────────────────────────────────────
# ML Report – Build Container
#
# Provides Typst, required fonts, and Python (for pikepdf merging).
# Fonts installed:
#   Times New Roman   → ttf-mscorefonts-installer (real Microsoft font)
#   Khmer OS Siemreap → fonts-khmeros
#   Fira Code         → fonts-firacode (code listings)
# ──────────────────────────────────────────────────────────────────────────────

FROM ubuntu:24.04 AS typst-base

ENV DEBIAN_FRONTEND=noninteractive

# ── 1. Enable multiverse for msttcorefonts ─────────────────────────────────
RUN apt-get update && apt-get install -y --no-install-recommends \
    software-properties-common \
    && add-apt-repository multiverse \
    && rm -rf /var/lib/apt/lists/*

# ── 2. System packages: fonts, Python, build tools ─────────────────────────
RUN echo "ttf-mscorefonts-installer msttcorefonts/accepted-mscorefonts-eula boolean true" \
    | debconf-set-selections \
    && apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    fontconfig \
    python3 \
    python3-pip \
    xz-utils \
    ttf-mscorefonts-installer \
    fonts-khmeros \
    fonts-firacode \
    && rm -rf /var/lib/apt/lists/*

# ── 3. Install Typst compiler (pinned: the template is tested on this one) ──
ARG TYPST_VERSION=0.15.1
RUN curl -fsSL https://github.com/typst/typst/releases/download/v${TYPST_VERSION}/typst-x86_64-unknown-linux-musl.tar.xz \
    | tar xJ --strip=1 -C /usr/local/bin/ typst-x86_64-unknown-linux-musl/typst \
    && typst --version

# ── 4. Install Python deps for build.py ───────────────────────────────────
RUN pip install --break-system-packages pikepdf

# ── 5. Working directory & entrypoint ─────────────────────────────────────
WORKDIR /app
COPY . .

CMD ["python3", "build.py"]
