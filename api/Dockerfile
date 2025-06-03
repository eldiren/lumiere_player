FROM node:18-alpine AS build

WORKDIR /app
COPY . .
RUN npm i -g pnpm && pnpm i
RUN pnpm run build
RUN pnpm i --prod

FROM node:18-alpine AS deploy

WORKDIR /app
RUN rm -rf ./*

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json .
COPY --from=build /app/build .

CMD ["node", "index.js"]
