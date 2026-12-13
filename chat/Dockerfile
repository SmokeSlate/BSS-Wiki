FROM node:24-alpine
RUN apk add --no-cache ffmpeg && mkdir /data && chown node:node /data
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY server.mjs media.mjs discord.mjs revisions.mjs activity.mjs resume.js resume.html ./
COPY public ./public
ENV NODE_ENV=production HOST=0.0.0.0 MEDIA_DIR=/data
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
