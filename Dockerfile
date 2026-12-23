FROM node:24-bookworm-slim AS driver
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --ignore-scripts --no-audit --no-fund --no-save --package-lock=false pg@8 \
    && node --input-type=module -e "import pg from 'pg'; if (typeof pg.Pool !== 'function') process.exit(1)"

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4310
COPY --from=driver /app/node_modules ./node_modules
COPY package.json ./
COPY config/defaults.json ./config/
COPY db/*.sql ./db/
COPY src/*.mjs ./src/
COPY public/ ./public/
USER node
EXPOSE 4310
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD ["node","-e","const {PORT,PUBLIC_ORIGIN}=process.env;const req=require('node:http').get({host:'127.0.0.1',port:PORT,path:'/healthz',headers:{Host:new URL(PUBLIC_ORIGIN).host}},res=>{res.resume();process.exitCode=res.statusCode===200?0:1});req.on('error',()=>process.exit(1))"]
CMD ["node","src/server.mjs"]
