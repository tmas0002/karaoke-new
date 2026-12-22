FROM node:20-alpine
RUN apk add --no-cache ffmpeg chromium nss freetype harfbuzz ca-certificates font-noto-cjk
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser
WORKDIR /app
COPY package.json ./
RUN npm install --production puppeteer-core
COPY *.js ./
COPY public ./public
EXPOSE 3000
CMD ["npm","start"]
