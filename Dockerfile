# Maintenance Pro — production image (no npm dependencies needed)
FROM node:24-slim

ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/data

WORKDIR /app
COPY package.json ./
COPY server ./server
COPY admin ./admin
COPY employee ./employee
COPY shared ./shared
COPY public ./public

# Mount a persistent volume at /data: it holds the database and uploaded photos
RUN mkdir -p /data

EXPOSE 3000
CMD ["node", "server/index.js"]
