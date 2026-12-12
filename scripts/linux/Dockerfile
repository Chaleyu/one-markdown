FROM node:22-bookworm-slim
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends xvfb xauth libgtk-3-0 libasound2 libnss3 libxss1 libgbm1 libxshmfence1 libxkbfile1 libsecret-1-0 libnotify4 libxtst6 libdrm2 libx11-xcb1 libxcomposite1 libxdamage1 libxrandr2 libatk-bridge2.0-0 libcurl4 ca-certificates fonts-dejavu-core unzip && rm -rf /var/lib/apt/lists/*
USER node
WORKDIR /home/node
