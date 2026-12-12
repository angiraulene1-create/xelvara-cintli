FROM node:24-slim

WORKDIR /app
ENV NODE_ENV=production

# Instala solo dependencias de producción
COPY package*.json ./
RUN npm ci --omit=dev

# Copia el código
COPY . .

# Carpeta persistente para SQLite (monta un volumen aquí en producción)
RUN mkdir -p /data

# Nota: el volumen de Railway se monta como root; para que SQLite pueda
# escribir en /data el contenedor corre como root. Para producción real se
# puede añadir un entrypoint que haga chown y baje privilegios.
ENV DATA_DIR=/data
ENV PORT=3000
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["npm", "start"]
