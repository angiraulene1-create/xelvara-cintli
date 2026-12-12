import { randomUUID } from "node:crypto";
import { db } from "./db.js";

function nowIso() { return new Date().toISOString(); }

function rowToOrder(row) {
  if (!row) return null;
  return {
    id: row.id,
    customerName: row.customer_name,
    item: row.item,
    amount: row.amount,
    concept: row.concept,
    status: row.status,
    orderType: row.order_type || "pickup",
    notes: row.notes || "",
    fulfillmentStatus: row.fulfillment_status || "new",
    paymentKind: row.payment_kind,
    peyQrId: row.pey_qr_id,
    peyQrString: row.pey_qr_string,
    peyQrImage: row.pey_qr_image,
    peyTransactionId: row.pey_transaction_id,
    peyCodiId: row.pey_codi_id,
    phoneNumber: row.phone_number,
    fulfillmentCode: row.fulfillment_code,
    paidAt: row.paid_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    metadata: row.metadata_json ? JSON.parse(row.metadata_json) : null,
  };
}

function makeTicket() {
  return `TACO-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

export function createOrder({ customerName, item, amount, concept, orderType = "pickup", notes = "" }) {
  const id = randomUUID();
  const ts = nowIso();
  db.prepare(`
    INSERT INTO orders (id, customer_name, item, amount, concept, status, order_type, notes, fulfillment_status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, 'new', ?, ?)
  `).run(id, customerName, item, amount, concept, orderType, notes, ts, ts);
  return getOrder(id);
}

export function getOrder(id) {
  return rowToOrder(db.prepare("SELECT * FROM orders WHERE id = ?").get(id));
}

export function getOrderPublic(id) {
  const o = getOrder(id);
  if (!o) return null;
  return {
    id: o.id, customerName: o.customerName, item: o.item, amount: o.amount,
    status: o.status, orderType: o.orderType, fulfillmentStatus: o.fulfillmentStatus,
    fulfillmentCode: o.fulfillmentCode, paidAt: o.paidAt, createdAt: o.createdAt, updatedAt: o.updatedAt,
    paymentKind: o.paymentKind,
    peyQrImage: o.status === "pending" ? o.peyQrImage : null,
    peyQrId: o.peyQrId || null,
    concept: o.concept,
  };
}

export function listOrders(limit = 50) {
  return db.prepare("SELECT * FROM orders ORDER BY created_at DESC LIMIT ?").all(limit).map(rowToOrder);
}

export function attachQrToOrder(orderId, { qrId, qrString, qrImage, metadata }) {
  const ts = nowIso();
  db.prepare(`
    UPDATE orders SET payment_kind='qr', pey_qr_id=?, pey_qr_string=?, pey_qr_image=?, metadata_json=?, updated_at=?
    WHERE id=?
  `).run(qrId, qrString, qrImage || null, metadata ? JSON.stringify(metadata) : null, ts, orderId);
  return getOrder(orderId);
}

export function attachPushToOrder(orderId, { transactionId, codiId, phoneNumber, metadata }) {
  const ts = nowIso();
  db.prepare(`
    UPDATE orders SET payment_kind='push', pey_transaction_id=?, pey_codi_id=?, phone_number=?, metadata_json=?, updated_at=?
    WHERE id=?
  `).run(transactionId, codiId || null, phoneNumber, metadata ? JSON.stringify(metadata) : null, ts, orderId);
  return getOrder(orderId);
}

export function markOrderPaidByWebhook({ transactionId, codiQrId, amount, datePaid, orderId }) {
  let order = null;
  if (transactionId) order = rowToOrder(db.prepare("SELECT * FROM orders WHERE pey_transaction_id = ?").get(transactionId));
  if (!order && codiQrId) order = rowToOrder(db.prepare("SELECT * FROM orders WHERE pey_qr_id = ? ORDER BY created_at DESC LIMIT 1").get(codiQrId));
  if (!order && orderId) order = rowToOrder(db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId));
  if (!order) return { order: null, duplicate: false, matched: false };

  if (order.status === "paid") {
    // Same payment event (same tx) or already fulfilled order => idempotent
    if (!transactionId || (order.peyTransactionId && order.peyTransactionId === transactionId) || !order.peyTransactionId) {
      // Ensure tx is stored if we learned it now
      if (transactionId && !order.peyTransactionId) {
        db.prepare("UPDATE orders SET pey_transaction_id=?, updated_at=? WHERE id=?").run(transactionId, nowIso(), order.id);
        return { order: getOrder(order.id), duplicate: false, matched: true };
      }
      return { order, duplicate: true, matched: true };
    }
  }

  const fulfillmentCode = order.fulfillmentCode || makeTicket();
  const ts = nowIso();
  db.prepare(`
    UPDATE orders
    SET status='paid', paid_at=?, pey_transaction_id=COALESCE(?, pey_transaction_id),
        fulfillment_code=?, fulfillment_status=CASE WHEN fulfillment_status='new' THEN 'prep' ELSE fulfillment_status END,
        amount=COALESCE(?, amount), updated_at=?
    WHERE id=?
  `).run(datePaid || Math.floor(Date.now() / 1000), transactionId || null, fulfillmentCode, amount ?? null, ts, order.id);

  return { order: getOrder(order.id), duplicate: false, matched: true };
}

export function updateFulfillmentStatus(orderId, status) {
  const allowed = new Set(["new", "prep", "ready", "delivered"]);
  if (!allowed.has(status)) return null;
  const ts = nowIso();
  db.prepare(`UPDATE orders SET fulfillment_status=?, updated_at=? WHERE id=?`).run(status, ts, orderId);
  return getOrder(orderId);
}

export function recordWebhookEvent({ eventType, transactionId, codiQrId, signatureValid, rawBody, payload, processingStatus, note }) {
  db.prepare(`
    INSERT INTO webhook_events (received_at, event_type, transaction_id, codi_qr_id, signature_valid, raw_body, payload_json, processing_status, note)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(nowIso(), eventType || null, transactionId || null, codiQrId || null, signatureValid ? 1 : 0, rawBody, JSON.stringify(payload), processingStatus, note || null);
}

export function listWebhookEvents(limit = 30) {
  return db.prepare(`SELECT * FROM webhook_events ORDER BY id DESC LIMIT ?`).all(limit).map(r => ({
    id: r.id,
    receivedAt: r.received_at,
    eventType: r.event_type,
    transactionId: r.transaction_id,
    codiQrId: r.codi_qr_id,
    signatureValid: Boolean(r.signature_valid),
    processingStatus: r.processing_status,
    note: r.note,
    payload: JSON.parse(r.payload_json),
  }));
}

export function getStats() {
  const total = db.prepare("SELECT COUNT(*) c FROM orders").get().c;
  const paid = db.prepare("SELECT COUNT(*) c FROM orders WHERE status='paid'").get().c;
  const pending = db.prepare("SELECT COUNT(*) c FROM orders WHERE status='pending'").get().c;
  const revenue = db.prepare("SELECT COALESCE(SUM(amount),0) s FROM orders WHERE status='paid'").get().s;
  const events = db.prepare("SELECT COUNT(*) c FROM webhook_events").get().c;
  const ready = db.prepare("SELECT COUNT(*) c FROM orders WHERE fulfillment_status IN ('ready','delivered') AND status='paid'").get().c;
  return { totalOrders: total, paidOrders: paid, pendingOrders: pending, revenueMxn: revenue, webhookEvents: events, readyOrders: ready };
}

export function seedDemoOrders() {
  const samples = [
    { customerName: "Ana", item: "2 tacos al pastor + agua", amount: 45, orderType: "pickup", notes: "Sin cebolla" },
    { customerName: "Luis", item: "Orden de gringas", amount: 95, orderType: "mesa", notes: "Mesa 3" },
    { customerName: "Sofi", item: "Quesadilla + refresco", amount: 60, orderType: "pickup", notes: "" },
  ];
  return samples.map(s => createOrder({ ...s, concept: `TacoFlow ${s.item}`.slice(0,40) }));
}
