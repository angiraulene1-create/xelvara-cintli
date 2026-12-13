import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Webhook } from "standardwebhooks";
import { publicMenu, priceMenuItems } from "./lib/menu.js";
import {
  createOrder, getOrder, getOrderPublic, listOrders, attachQrToOrder, attachPushToOrder,
  markOrderPaidByWebhook, recordWebhookEvent, listWebhookEvents, getStats,
  updateFulfillmentStatus, seedDemoOrders
} from "./lib/orders.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = Number(process.env.PORT || 3000);
const apiKey = process.env.PEY_API_KEY;
const apiBase = (process.env.PEY_API_BASE || "https://api.pey.mx").replace(/\/$/, "");
const webhookSecret = process.env.PEY_WEBHOOK_SECRET;
const publicBaseUrl = (process.env.PUBLIC_BASE_URL || "").replace(/\/$/, "");
const syncIntervalMs = Number(process.env.PEY_SYNC_INTERVAL_MS || 5000);
const syncRetryDelaysMs = [5000, 15000, 30000, 60000, 120000, 300000, 900000];
const syncSchedule = new Map();
const requestBuckets = new Map();
let syncInProgress = false;

function requireApiKey(res) {
  if (!apiKey) {
    res.status(500).json({ error: "Falta PEY_API_KEY. Cópialo desde portal.pey.mx y ponlo en tu archivo .env" });
    return false;
  }
  return true;
}

async function peyFetch(endpoint, options = {}) {
  const response = await fetch(`${apiBase}${endpoint}`, {
    ...options,
    signal: options.signal || AbortSignal.timeout(10000),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!response.ok) {
    const msg =
      (typeof data?.message === "string" && data.message) ||
      (typeof data?.error === "string" && data.error) ||
      (typeof data?.error?.message === "string" && data.error.message) ||
      `Pey API error ${response.status}`;
    const err = new Error(msg);
    err.status = response.status;
    err.data = data;
    throw err;
  }
  return data;
}

function sanitizeConcept(s) {
  return String(s || "Xelvara Cintli").replace(/[\r\n]+/g, " ").trim().slice(0, 40) || "Xelvara Cintli";
}

// Reconciliation fallback: if the webhook is delayed, ask Pey directly whether
// the QR or push transaction was paid. This is deliberately rate limited below.
async function syncOrderPayment(orderId) {
  if (!apiKey) return { synced: false, reason: "sin_api_key" };
  const order = getOrder(orderId);
  if (!order || order.status !== "pending" || (!order.peyQrId && !order.peyTransactionId)) {
    return { synced: false, reason: "nada_que_sincronizar", order };
  }
  try {
    const data = order.peyQrId
      ? await peyFetch(`/transaction/codi/qr/${encodeURIComponent(order.peyQrId)}`)
      : await peyFetch(`/transaction/${encodeURIComponent(order.peyTransactionId)}`);
    const items = Array.isArray(data?.items) ? data.items : [];
    const paid = order.peyQrId ? items.find((t) => t?.status === "PAID") : (data?.status === "PAID" ? data : null);
    if (!paid) return { synced: true, paid: false, order };
    const result = markOrderPaidByWebhook({
      transactionId: paid.id,
      codiQrId: order.peyQrId,
      amount: paid.amount,
      datePaid: paid.datePaid,
      orderId: order.id,
    });
    if (result.amountMismatch) {
      recordWebhookEvent({
        eventType: order.peyQrId ? "codi.qr.payment_received" : "codi.pn.payment_received",
        transactionId: paid.id,
        codiQrId: order.peyQrId,
        signatureValid: false,
        rawBody: JSON.stringify(paid),
        payload: paid,
        processingStatus: "invalid",
        note: `Monto de Pey no coincide con la orden (${paid.amount} vs ${order.amount})`,
      });
      return { synced: false, paid: false, reason: "monto_no_coincide", order };
    }
    recordWebhookEvent({
      eventType: order.peyQrId ? "codi.qr.payment_received" : "codi.pn.payment_received",
      transactionId: paid.id,
      codiQrId: order.peyQrId,
      signatureValid: false,
      rawBody: JSON.stringify(paid),
      payload: paid,
      processingStatus: result.duplicate ? "duplicate" : "processed",
      note: "Conciliación por consulta a Pey (respaldo del webhook)",
    });
    console.log(`[sync] orden ${order.id} pagada por consulta directa (tx=${paid.id})`);
    return { synced: true, paid: true, order: result.order, duplicate: result.duplicate };
  } catch (error) {
    return { synced: false, reason: error.message, order };
  }
}

async function syncAllPendingOrders() {
  if (!apiKey || syncInProgress) return;
  syncInProgress = true;
  try {
    const now = Date.now();
    const pending = listOrders(50)
      .filter((o) => o.status === "pending" && (o.peyQrId || o.peyTransactionId))
      .filter((o) => !syncSchedule.has(o.id) || syncSchedule.get(o.id).nextAt <= now)
      .slice(0, 2);
    for (const order of pending) {
      const result = await syncOrderPayment(order.id);
      if (result.paid || result.order?.status === "paid") {
        syncSchedule.delete(order.id);
        continue;
      }
      const attempts = (syncSchedule.get(order.id)?.attempts || 0) + 1;
      const retryDelay = syncRetryDelaysMs[Math.min(attempts - 1, syncRetryDelaysMs.length - 1)];
      syncSchedule.set(order.id, { attempts, nextAt: Date.now() + retryDelay });
    }
  } finally {
    syncInProgress = false;
  }
}

function rateLimit({ limit, windowMs }) {
  return (req, res, next) => {
    const routeKey = req.route?.path || req.path;
    const key = `${req.ip || req.socket.remoteAddress || "unknown"}:${routeKey}`;
    const now = Date.now();
    let bucket = requestBuckets.get(key);
    if (!bucket || now - bucket.startedAt >= windowMs) {
      bucket = { startedAt: now, count: 0 };
      requestBuckets.set(key, bucket);
    }
    bucket.count += 1;
    res.set("RateLimit-Limit", String(limit));
    res.set("RateLimit-Remaining", String(Math.max(0, limit - bucket.count)));
    if (bucket.count > limit) {
      res.set("Retry-After", String(Math.ceil((bucket.startedAt + windowMs - now) / 1000)));
      return res.status(429).json({ error: "Demasiadas solicitudes. Espera un momento e inténtalo de nuevo." });
    }
    if (requestBuckets.size > 1000) {
      for (const [entryKey, entry] of requestBuckets) {
        if (now - entry.startedAt >= windowMs) requestBuckets.delete(entryKey);
      }
    }
    next();
  };
}

// Webhook must use raw body for Standard Webhooks signature verification.
app.post("/api/webhooks/pey", express.raw({ type: "application/json" }), (req, res) => {
  const rawBody = req.body.toString("utf8");
  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    recordWebhookEvent({ signatureValid: false, rawBody, payload: { raw: rawBody }, processingStatus: "invalid", note: "JSON inválido" });
    return res.status(400).json({ error: "JSON inválido" });
  }

  if (!webhookSecret) {
    recordWebhookEvent({ eventType: payload?.type, transactionId: payload?.transactionId, codiQrId: payload?.codiQrId,
      signatureValid: false, rawBody, payload, processingStatus: "invalid", note: "PEY_WEBHOOK_SECRET no está configurado" });
    return res.status(503).json({ error: "Webhook no habilitado: falta configurar la firma de Pey" });
  }
  try {
    const wh = new Webhook(webhookSecret);
    wh.verify(rawBody, {
      "webhook-id": req.headers["webhook-id"],
      "webhook-timestamp": req.headers["webhook-timestamp"],
      "webhook-signature": req.headers["webhook-signature"],
    });
  } catch (error) {
    recordWebhookEvent({
      eventType: payload?.type, transactionId: payload?.transactionId, codiQrId: payload?.codiQrId,
      signatureValid: false, rawBody, payload, processingStatus: "invalid", note: `Firma inválida: ${error.message}`
    });
    return res.status(400).json({ error: "Firma inválida" });
  }

  if (!["codi.qr.payment_received", "codi.pn.payment_received"].includes(payload?.type)) {
    recordWebhookEvent({ eventType: payload?.type, transactionId: payload?.transactionId, codiQrId: payload?.codiQrId,
      signatureValid: true, rawBody, payload, processingStatus: "ignored", note: "Tipo de evento no reconocido como pago confirmado" });
    return res.status(200).json({ ok: true, processingStatus: "ignored" });
  }

  const result = markOrderPaidByWebhook({
    transactionId: payload?.transactionId,
    codiQrId: payload?.codiQrId,
    amount: payload?.amount,
    datePaid: payload?.datePaid,
  });

  if (result.amountMismatch) {
    recordWebhookEvent({ eventType: payload?.type, transactionId: payload?.transactionId, codiQrId: payload?.codiQrId,
      signatureValid: true, rawBody, payload, processingStatus: "invalid",
      note: `Monto de Pey no coincide con la orden (${payload?.amount} vs ${result.order?.amount})` });
    return res.status(400).json({ error: "El monto confirmado no coincide con la orden" });
  }

  const { order, duplicate, matched } = result;

  const processingStatus = !matched ? "ignored" : duplicate ? "duplicate" : "processed";
  const note = !matched ? "No se encontró orden asociada"
    : result.additionalPayment ? "Pago adicional detectado para una orden ya pagada; revisar con el cliente"
      : duplicate ? "Evento duplicado/idempotente" : `Orden ${order.id} pagada y enviada a cocina`;
  recordWebhookEvent({
    eventType: payload?.type, transactionId: payload?.transactionId, codiQrId: payload?.codiQrId,
    signatureValid: true, rawBody, payload, processingStatus, note
  });

  console.log(`[webhook] ${payload?.type || "unknown"} tx=${payload?.transactionId || "-"} => ${processingStatus}`);
  res.status(200).json({ ok: true, processingStatus, orderId: order?.id || null });
});

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    hasApiKey: Boolean(apiKey),
    hasWebhookSecret: Boolean(webhookSecret),
    webhookVerified: Boolean(webhookSecret),
    apiBase,
    publicBaseUrl: publicBaseUrl || null,
    webhookPath: "/api/webhooks/pey",
    demoSimulation: process.env.ALLOW_DEMO_SIMULATION === "true",
    app: "Xelvara Cintli",
  });
});

app.get("/api/stats", (_req, res) => res.json(getStats()));
function dashboardOrder(order) {
  const { peyQrString, peyCodiId, phoneNumber, metadata, ...safeOrder } = order;
  return {
    ...safeOrder,
    // Un pedido pagado ya no necesita su imagen QR: evita mandar base64 de más en el polling.
    peyQrImage: order.status === "pending" ? order.peyQrImage : null,
    qrExpiresAt: metadata?.qrCreatedAt ? Number(metadata.qrCreatedAt) + 600000 : null,
  };
}

app.get("/api/orders", (_req, res) => res.json({ items: listOrders(50).map(dashboardOrder), events: listWebhookEvents(20), stats: getStats() }));

app.get("/api/public/menu", (_req, res) => res.json({ items: publicMenu(), currency: "MXN" }));

app.post("/api/public/orders", rateLimit({ limit: 12, windowMs: 60_000 }), (req, res) => {
  const { customerName, items, orderType, notes } = req.body || {};
  if (!customerName || String(customerName).trim().length < 2) return res.status(400).json({ error: "customerName es requerido" });
  let priced;
  try { priced = priceMenuItems(items); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  const type = ["pickup", "mesa"].includes(orderType) ? orderType : "pickup";
  const order = createOrder({
    customerName: String(customerName).trim().slice(0, 80),
    item: priced.itemDescription,
    amount: priced.amount,
    concept: sanitizeConcept(`Xelvara Cintli ${priced.itemDescription}`),
    orderType: type,
    notes: String(notes || "").trim().slice(0, 120),
  });
  res.status(201).json(order);
});

app.post("/api/orders", rateLimit({ limit: 12, windowMs: 60_000 }), (req, res) => {
  const { customerName, item, amount, concept, orderType, notes } = req.body || {};
  const amt = Number(amount);
  if (!customerName || String(customerName).trim().length < 2) return res.status(400).json({ error: "customerName es requerido" });
  if (!item || String(item).trim().length < 2) return res.status(400).json({ error: "item es requerido" });
  if (!Number.isFinite(amt) || amt <= 0 || amt > 1_000_000) return res.status(400).json({ error: "amount debe estar entre $0.01 y $1,000,000 MXN" });
  const amountCents = Math.round(amt * 100);
  if (amountCents < 1) return res.status(400).json({ error: "amount debe ser al menos $0.01 MXN" });
  const type = ["pickup", "mesa"].includes(orderType) ? orderType : "pickup";
  const order = createOrder({
    customerName: String(customerName).trim().slice(0, 80),
    item: String(item).trim().slice(0, 80),
    amount: amountCents / 100,
    concept: sanitizeConcept(concept || `Xelvara Cintli ${item}`),
    orderType: type,
    notes: String(notes || "").trim().slice(0, 120),
  });
  res.status(201).json(order);
});

app.get("/api/orders/:id", (req, res) => {
  const order = getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: "Orden no encontrada" });
  res.json(dashboardOrder(order));
});

// Public status endpoint for customer view (no secrets/QR payloads)
app.get("/api/public/orders/:id", (req, res) => {
  const order = getOrderPublic(req.params.id);
  if (!order) return res.status(404).json({ error: "Orden no encontrada" });
  res.json(order);
});

// Force a payment reconciliation against Pey (useful for the customer view and demos).
app.post("/api/orders/:id/sync", rateLimit({ limit: 6, windowMs: 60_000 }), async (req, res) => {
  const result = await syncOrderPayment(req.params.id);
  if (!result.order) return res.status(404).json({ error: "Orden no encontrada" });
  res.json(result);
});

app.post("/api/orders/:id/fulfillment", rateLimit({ limit: 30, windowMs: 60_000 }), (req, res) => {
  const status = String(req.body?.status || "");
  const updated = updateFulfillmentStatus(req.params.id, status);
  if (!updated) return res.status(400).json({ error: "Estado inválido o orden no encontrada" });
  res.json(updated);
});

app.post("/api/orders/:id/pay/qr", rateLimit({ limit: 8, windowMs: 60_000 }), async (req, res) => {
  if (!requireApiKey(res)) return;
  const order = getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: "Orden no encontrada" });
  if (order.status === "paid") return res.status(409).json({ error: "La orden ya está pagada", order });

  // Reuse the QR already created for this order (each QR is unique per order + amount).
  // Avoids creating several QRs for the same order if the cashier clicks twice.
  const force = req.body?.force === true;
  const qrCreatedAt = Number(order.metadata?.qrCreatedAt || 0);
  const qrAgeSec = qrCreatedAt ? (Date.now() - qrCreatedAt) / 1000 : Infinity;
  if (!force && order.peyQrId && order.peyQrImage && qrAgeSec < 540) {
    return res.status(200).json({ order, pey: { id: order.peyQrId, qrString: order.peyQrString, qrImage: order.peyQrImage }, reused: true });
  }

  try {
    // Keep the amount-specific QR short-lived to reduce the chance of a second
    // payment being sent to a QR after the order has already been paid.
    const expiresIn = 600;
    const data = await peyFetch("/codi/qr", {
      method: "POST",
      body: JSON.stringify({
        amount: Number(order.amount),
        concept: sanitizeConcept(order.concept),
        expiration: expiresIn,
        numRef: String(Date.now()).slice(-7),
        generateImage: true,
        metadata: { orderId: order.id, item: order.item.slice(0, 40), customer: order.customerName.slice(0, 40), type: order.orderType },
      }),
    });
    const updated = attachQrToOrder(order.id, { qrId: data.id, qrString: data.qrString, qrImage: data.qrImage, metadata: { orderId: order.id, qrCreatedAt: Date.now() } });
    res.status(201).json({ order: updated, pey: data, reused: false });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message, details: error.data });
  }
});

app.post("/api/orders/:id/pay/push", rateLimit({ limit: 4, windowMs: 60_000 }), async (req, res) => {
  if (!requireApiKey(res)) return;
  const order = getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: "Orden no encontrada" });
  if (order.status === "paid") return res.status(409).json({ error: "La orden ya está pagada", order });
  const phoneNumber = String(req.body?.phoneNumber || "").replace(/\D/g, "");
  if (!/^\d{10}$/.test(phoneNumber)) return res.status(400).json({ error: "phoneNumber debe tener 10 dígitos" });
  try {
    const data = await peyFetch("/codi/pn", {
      method: "POST",
      body: JSON.stringify({
        amount: Number(order.amount),
        phoneNumber,
        concept: sanitizeConcept(order.concept),
        expiration: 360,
        numRef: String(Date.now()).slice(-7),
        metadata: { orderId: order.id, item: order.item.slice(0, 40), customer: order.customerName.slice(0, 40), type: order.orderType },
      }),
    });
    const updated = attachPushToOrder(order.id, { transactionId: data.transactionId, codiId: data.codiId, phoneNumber, metadata: { orderId: order.id } });
    res.status(200).json({ order: updated, pey: data });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message, details: error.data });
  }
});

app.post("/api/demo/seed", (req, res) => {
  if (process.env.ALLOW_DEMO_SIMULATION !== "true") {
    return res.status(403).json({ error: "Solo disponible en modo ensayo local." });
  }
  const created = seedDemoOrders();
  res.status(201).json({ ok: true, items: created });
});

app.post("/api/demo/simulate-webhook/:id", (req, res) => {
  if (process.env.ALLOW_DEMO_SIMULATION !== "true") {
    return res.status(403).json({ error: "Simulación deshabilitada. Define ALLOW_DEMO_SIMULATION=true en .env para ensayos locales." });
  }
  const order = getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: "Orden no encontrada" });
  const payload = {
    amount: order.amount,
    apiKeyId: "demo_api_key",
    codiQrId: order.peyQrId || `demo_qr_${order.id.slice(0, 8)}`,
    concept: order.concept,
    datePaid: Math.floor(Date.now() / 1000),
    numRef: "12345",
    transactionId: order.peyTransactionId || `demo_tx_${Date.now()}`,
    type: "codi.qr.payment_received",
    metadata: { orderId: order.id },
  };
  const rawBody = JSON.stringify(payload);
  const { order: updated, duplicate, matched } = markOrderPaidByWebhook({
    transactionId: payload.transactionId, codiQrId: payload.codiQrId, amount: payload.amount, datePaid: payload.datePaid, orderId: order.id,
  });
  recordWebhookEvent({
    eventType: payload.type, transactionId: payload.transactionId, codiQrId: payload.codiQrId,
    signatureValid: false, rawBody, payload, processingStatus: matched ? (duplicate ? "duplicate" : "processed") : "ignored", note: "Simulación local",
  });
  res.json({ ok: true, order: updated, payload });
});

app.listen(port, () => {
  console.log(`Xelvara Cintli listo en http://localhost:${port}`);
  console.log(`Webhook: http://localhost:${port}/api/webhooks/pey`);
  if (!apiKey) console.log("⚠ Configura PEY_API_KEY en .env");
  if (apiKey) {
    console.log(`Conciliación de respaldo activa con reintentos progresivos (agenda ${Math.round(syncIntervalMs / 1000)}s)`);
    setInterval(() => {
      syncAllPendingOrders().catch((error) => console.error("[sync]", error.message));
    }, syncIntervalMs).unref?.();
  }
});
