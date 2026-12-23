FROM node:24-alpine
RUN apk add --no-cache git ffmpeg
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY . .
ENV NODE_ENV=production PORT=8080 DB_PATH=/data/session.db
CMD ["node", "index.js"]
