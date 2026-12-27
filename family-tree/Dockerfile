FROM node:22-alpine
WORKDIR /app
RUN apk add --no-cache ffmpeg
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY server.js social.js extra.js more.js store.js s3.js smtp.js webpush.js mailtext.js v4.js v5.js v6.js v7.js v8.js v9.js v10.js v11.js v14.js v15.js v16.js v17.js v18.js names.js servertr.js images.js videos.js backup.js migrate-to-pg.js ./
COPY public ./public
COPY static-data ./static-data
ENV PORT=8080 DATA_DIR=/data NODE_ENV=production
VOLUME /data
EXPOSE 8080
USER node
CMD ["node", "server.js"]
