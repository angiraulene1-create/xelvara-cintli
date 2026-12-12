# TacoFlow · Hackatón México 2026

Cobro CoDi para puestos de comida. Crea la orden, genera un **QR CoDi único por pedido y monto** con la API de Pey, y confirma el pago automáticamente por **webhook** (con conciliación de respaldo). La cocina recibe el pedido al instante y el cliente sigue su estado en vivo.

> Demo: https://tacoflow-production.up.railway.app · Video: _agrega aquí tu video de ≤3 min_

## Problema

En un puesto de comida, cobrar y confirmar pagos es manual: el cajero revisa notificaciones, concilia a ojo y la cocina recibe pedidos tarde o mal. Resultado: filas, errores y entregas lentas.

## Solución

1. La caja crea la orden (cliente, pedido, monto).
2. Se genera un **QR CoDi único** con Pey (`POST /codi/qr`) o un push (`POST /codi/pn`).
3. El cliente paga desde su app bancaria.
4. Pey notifica al webhook (`/api/webhooks/pey`) y se verifica la firma Standard Webhooks.
5. La orden pasa a **pagada**, se genera ticket `TACO-XXXXX` y entra a cocina.
6. El cliente ve el progreso en `/status.html?order=...`.

## Por qué destaca

- **Integración Pey real** en producción: QR y push CoDi.
- **Webhook funcional** con firma + **idempotencia** por `transactionId`.
- **Conciliación de respaldo**: si el webhook tarda, el servidor consulta a Pey cada 5 s y confirma igual.
- **QR único por pedido**: monto y concepto propios; se reutiliza mientras esté vigente y se renueva al expirar.
- **Persistencia** en SQLite con auditoría de eventos (sin servicios externos).
- **Caso claro y demostrable** en 3 minutos, con impacto medible (menos filas y cero conciliación manual).
- **Operación completa**: estados de cocina `new → prep → ready → delivered`.

## Arquitectura

```text
Cliente / Cajero                Servidor (Node + Express)                   Pey
     |                                  |                                    |
     |-- POST /api/orders ------------> | SQLite (orden pendiente)           |
     |-- POST /api/orders/:id/pay/qr -> |-- POST /codi/qr -----------------> |
     |<------- QR (imagen + id) ------- |<------- qrId + qrImage ----------- |
     |-- paga en app bancaria ---------------------------------------------> |
     |                                  |<---- POST /api/webhooks/pey ------ |
     |                                  | verifica firma + idempotencia      |
     |                                  | marca pagada + ticket + cocina     |
     |<-- GET /api/public/orders/:id -- |                                    |
     |                                  |-- GET /transaction/codi/qr/:id --> | (respaldo)
```

## Stack

- Node.js 22.5+ / Express
- SQLite built-in (`node:sqlite`)
- `standardwebhooks`
- Frontend vanilla (HTML/CSS/JS, sin build)

## Setup local

```bash
cp .env.example .env
# agrega PEY_API_KEY desde https://portal.pey.mx
npm install
npm run dev
```

Abre `http://localhost:3000`.

Para ensayar sin pagar: `ALLOW_DEMO_SIMULATION=true` y usa “Cargar demo” / “Simular webhook”. Para la demo real y el jurado: `false`.

## Variables de entorno

| Variable | Requerida | Descripción |
|---|---|---|
| `PEY_API_KEY` | Sí | API key con CoDi habilitado |
| `PEY_WEBHOOK_SECRET` | Recomendada | Secreto para verificar la firma del webhook |
| `PEY_API_BASE` | No | Default `https://api.pey.mx` |
| `PORT` | No | Default `3000` (los hosts lo inyectan) |
| `PUBLIC_BASE_URL` | Recomendada | URL pública, ej. `https://tacoflow.up.railway.app` |
| `DATA_DIR` | En producción | Carpeta del volumen para SQLite, ej. `/data` |
| `PEY_SYNC_INTERVAL_MS` | No | Frecuencia de conciliación de respaldo (default 5000) |
| `ALLOW_DEMO_SIMULATION` | No | `true` solo en ensayo local; `false` en público |

## Publicar en producción

### Opción A — Railway (recomendada, la más rápida)

1. Sube el proyecto a GitHub (sin `.env`).
2. En [railway.app](https://railway.app): **New Project → Deploy from GitHub repo**.
3. Railway detecta el `Dockerfile` automáticamente.
4. Agrega un **Volume** montado en `/data`.
5. Configura las variables:
   - `PEY_API_KEY`
   - `PEY_WEBHOOK_SECRET`
   - `PUBLIC_BASE_URL=https://TU-DOMINIO`
   - `DATA_DIR=/data`
   - `ALLOW_DEMO_SIMULATION=false`
6. **Settings → Networking → Generate Domain** y copia la URL.
7. En [portal.pey.mx](https://portal.pey.mx) configura el webhook:
   ```text
   https://TU-DOMINIO/api/webhooks/pey
   ```
8. Guarda el secreto que te dé Pey en `PEY_WEBHOOK_SECRET` y redeploy.

Alternativa por CLI:

```bash
npm i -g @railway/cli
railway login
railway init
railway up
railway domain
```

### Opción B — Render

1. Sube el proyecto a GitHub.
2. En [render.com](https://render.com): **New → Web Service** y conecta el repo.
3. Render toma `render.yaml` (Docker + disco persistente en `/data`).
4. Captura `PEY_API_KEY`, `PEY_WEBHOOK_SECRET` y `PUBLIC_BASE_URL` cuando te los pida.
5. Configura el webhook en Pey con la URL de Render.

> El plan gratuito de Render no incluye disco persistente y se duerme por inactividad; para el jurado conviene el plan con disco o Railway.

### Opción C — Docker en cualquier VPS

```bash
docker build -t tacoflow-codi .
docker run -d --name tacoflow \
  -p 3000:3000 \
  -v tacoflow-data:/data \
  -e PEY_API_KEY=sk_live_... \
  -e PEY_WEBHOOK_SECRET=whsec_... \
  -e PUBLIC_BASE_URL=https://TU-DOMINIO \
  -e ALLOW_DEMO_SIMULATION=false \
  tacoflow-codi
```

Pon Nginx/Caddy enfrente con HTTPS y apunta el webhook a `https://TU-DOMINIO/api/webhooks/pey`.

### Opción D — Túnel temporal (solo para probar hoy)

```bash
cloudflared tunnel --url http://127.0.0.1:3000
```

Copia la URL `https://...trycloudflare.com`, ponla en `PUBLIC_BASE_URL` y en el webhook de Pey. **La URL cambia si reinicias el túnel**, así que no la uses para la entrega final.

## Endpoints

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/health` | Estado y configuración |
| GET | `/api/stats` | Métricas |
| GET | `/api/orders` | Órdenes, eventos y stats |
| POST | `/api/orders` | Crear orden |
| GET | `/api/orders/:id` | Detalle de orden |
| GET | `/api/public/orders/:id` | Vista pública para el cliente (sin secretos) |
| POST | `/api/orders/:id/pay/qr` | Crear/reutilizar QR CoDi en Pey (`force:true` renueva) |
| POST | `/api/orders/:id/pay/push` | Enviar push CoDi en Pey |
| POST | `/api/orders/:id/sync` | Conciliar pago contra Pey ahora |
| POST | `/api/orders/:id/fulfillment` | Cambiar estado de cocina |
| POST | `/api/webhooks/pey` | Recibir webhook de Pey |
| POST | `/api/demo/seed` | Cargar órdenes demo (solo ensayo) |
| POST | `/api/demo/simulate-webhook/:id` | Simular webhook (solo ensayo) |

## Guion de demo (3 minutos)

1. **20s — Problema:** confirmar pagos manualmente en un puesto causa filas y errores.
2. **20s — Crear orden:** “2 tacos al pastor + agua”, $1.00, cliente Ana.
3. **35s — Cobrar con Pey:** generar QR CoDi real desde la app.
4. **45s — Pago real:** pagar desde la app bancaria.
5. **40s — Magia:** llega el webhook, la orden pasa a pagada, aparece ticket `TACO-XXXXX` y cocina avanza.
6. **20s — Técnico:** firma Standard Webhooks, idempotencia, conciliación de respaldo, SQLite.

## Checklist para entrega

- [ ] Integración funcional con Pey (QR/push real en producción).
- [ ] Webhook recibiendo y confirmando pago.
- [ ] Demo pública con URL accesible.
- [ ] Video ≤ 3 min mostrando el flujo completo CoDi.
- [ ] Repo con instrucciones y sin secretos.
- [ ] Componentes previos/terceros declarados.

## Componentes previos y terceros

- **Pey API / CoDi** (servicio de terceros del hackatón).
- **Node.js, Express, SQLite (`node:sqlite`), standardwebhooks** (librerías open source).
- Código de la aplicación (backend, UI, webhook, conciliación y demo) desarrollado para este proyecto.

## Seguridad y producción

- No subir `.env` ni secretos (ya está en `.gitignore`).
- Configurar `PEY_WEBHOOK_SECRET` en la demo pública.
- Mantener idempotencia por `transactionId`.
- `ALLOW_DEMO_SIMULATION=false` en público.
- Rotar las API keys que se hayan compartido por chat.
- Para escalar: DB gestionada, cola de trabajos, auth y observabilidad.
