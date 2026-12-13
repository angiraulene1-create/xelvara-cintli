# Xelvara Cintli · Hackatón México 2026

El proyecto adopta el nombre de la rama gastronómica propuesta **Xelvara Cintli** de IXTELAVAR; su subrama de cocina mexicana es **Xelvara Cocina**. El cliente arma su pedido desde un menú móvil y paga con CoDi; la pantalla de cocina solo recibe la orden cuando Pey confirma el cobro. El servidor calcula el total desde su propia carta, crea el QR, procesa el **webhook firmado**, concilia como respaldo y entrega al cliente un enlace de seguimiento.

> Demo de caja: https://xelvara-cintli.up.railway.app · Menú cliente: https://xelvara-cintli.up.railway.app/menu.html · Repo: https://github.com/angiraulene1-create/xelvara-cintli · Video: _agrega aquí tu video de ≤3 min_

## Problema

En un puesto de comida, cobrar y confirmar pagos es manual: el cajero revisa notificaciones, concilia a ojo y la cocina recibe pedidos tarde o mal. Resultado: filas, errores y entregas lentas.

## Solución

1. El cliente abre `/menu.html`, elige productos y arma su pedido desde el celular.
2. Xelvara Cintli guarda el pedido y genera un **QR CoDi por el monto exacto** con Pey (`POST /codi/qr`). Caja también puede enviar un push (`POST /codi/pn`).
3. El cliente paga desde su app bancaria y puede copiar un enlace para volver al seguimiento.
4. Pey notifica al webhook (`/api/webhooks/pey`); Xelvara Cintli verifica Standard Webhooks, el identificador del cobro y el monto.
5. La orden pasa a **pagada**, recibe ticket `XEL-XXXXX` y aparece en la pantalla de cocina `/kitchen.html`.
6. El cliente sigue el estado desde `/status.html?order=...`.

## Por qué destaca

- **Integración Pey real** en producción: QR y push CoDi.
- **Webhook firmado obligatorio** antes de aceptar una confirmación; idempotencia por `transactionId` y verificación del importe esperado.
- **Ritmo de solicitudes acotado** en rutas de cobro y conciliación progresiva para evitar llamadas repetidas a la API.
- **Conciliación de respaldo**: si el webhook tarda, el servidor consulta el estado con reintentos progresivos para cuidar el límite de llamadas de la API.
- **QR único por pedido**: monto y concepto propios; vence en 10 minutos y se renueva desde caja para evitar dejar cobros abiertos.
- **Persistencia** en SQLite con auditoría de eventos (sin servicios externos).
- **Caso claro y demostrable** en 3 minutos, diseñado para reducir la revisión manual de pagos durante horas pico.
- **Menú de cliente listo para probar**: carta, carrito, notas a cocina, QR real y seguimiento en el mismo recorrido móvil.
- **Importe calculado en el servidor**: el checkout envía productos y cantidades; el backend usa su carta autorizada para calcular el total del QR.
- **Impacto visible en datos**: tiempo medio observado entre crear la orden y confirmar su pago, calculado desde SQLite.
- **Operación completa**: estados de cocina `new → prep → ready → delivered`.
- **Pantalla de cocina dedicada**: cola por etapa, pedidos nuevos al frente, notas visibles y avance del ticket con un toque.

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

Para ensayar sin pagar: `ALLOW_DEMO_SIMULATION=true` y usa “Cargar demo” / “Simular webhook”. Para la demo real y el jurado: `false`, con `PEY_WEBHOOK_SECRET` configurado.

## Variables de entorno

| Variable | Requerida | Descripción |
|---|---|---|
| `PEY_API_KEY` | Sí | API key con CoDi habilitado |
| `PEY_WEBHOOK_SECRET` | Sí, para pagos | Secreto requerido para verificar el webhook; sin él, el webhook no libera órdenes |
| `PEY_API_BASE` | No | Default `https://api.pey.mx` |
| `PORT` | No | Default `3000` (los hosts lo inyectan) |
| `PUBLIC_BASE_URL` | Recomendada | URL pública, ej. `https://xelvara-cintli.up.railway.app` |
| `DATA_DIR` | En producción | Carpeta del volumen para SQLite, ej. `/data` |
| `PEY_SYNC_INTERVAL_MS` | No | Frecuencia con que se revisa la agenda de conciliación (default 5000); cada pedido usa reintentos progresivos |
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
docker build -t xelvara-cintli .
docker run -d --name xelvara-cintli \
  -p 3000:3000 \
  -v xelvara-cintli-data:/data \
  -e PEY_API_KEY=sk_live_... \
  -e PEY_WEBHOOK_SECRET=whsec_... \
  -e PUBLIC_BASE_URL=https://TU-DOMINIO \
  -e ALLOW_DEMO_SIMULATION=false \
  xelvara-cintli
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
| GET | `/menu.html` | Menú y checkout del cliente |
| GET | `/kitchen.html` | Pantalla de cocina en tiempo real |
| GET | `/api/public/menu` | Carta vigente y precios del servidor |
| POST | `/api/public/orders` | Crear pedido desde producto y cantidades de la carta |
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
5. **40s — Magia:** llega el webhook, la orden pasa a pagada, aparece ticket `XEL-XXXXX` y entra a `/kitchen.html`.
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
