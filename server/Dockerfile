FROM mcr.microsoft.com/playwright:v1.66.0-noble

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY . .
RUN npx prisma generate && npm run build

ENV NODE_ENV=production
EXPOSE 4000
CMD ["node", "dist/index.js"]
