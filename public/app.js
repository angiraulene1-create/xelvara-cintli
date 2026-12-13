const $ = (id) => document.getElementById(id);
const healthStatus = $("healthStatus");
const statsEls = { total: $("stTotal"), paid: $("stPaid"), paymentTime: $("stPaymentTime"), revenue: $("stRevenue") };
const ordersBody = $("ordersBody");
const eventsBox = $("eventsBox");
const orderForm = $("orderForm");
const selectedOrderPill = $("selectedOrderPill");
const chargeBox = $("chargeBox");
const chargeActions = $("chargeActions");
const createQrBtn = $("createQrBtn");
const pushForm = $("pushForm");
const qrPreview = $("qrPreview");
const chargeResult = $("chargeResult");
const simulateBtn = $("simulateBtn");
const demoNote = $("demoNote");
const refreshBtn = $("refreshBtn");
const seedBtn = $("seedBtn");
const customerLink = $("customerLink");

let state = { orders: [], events: [], stats: null, selectedOrderId: null };
let lastPaidSeen = new Set();

async function api(path, options) {
  const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...options });
  const text = await res.text();
  let data; try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) throw new Error(data?.error || data?.message || `Error ${res.status}`);
  return data;
}
function esc(s) { return String(s ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;"); }
function fmtMxn(n) { return Number(n || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN" }); }
function fmtDate(iso) { if (!iso) return "-"; return new Date(iso).toLocaleString("es-MX", { dateStyle: "short", timeStyle: "short" }); }
function getSelectedOrder() { return state.orders.find(o => o.id === state.selectedOrderId) || null; }
function flash(msg) { chargeResult.className = "result"; chargeResult.innerHTML = msg; }

async function loadHealth() {
  try {
    const h = await api("/api/health");
    healthStatus.className = "status " + (h.hasApiKey && h.hasWebhookSecret ? "ok" : "bad");
    const parts = [];
    parts.push(h.hasApiKey ? "Pey API lista" : "Falta PEY_API_KEY");
    parts.push(h.hasWebhookSecret ? "webhook verificado" : "Configura la firma del webhook");
    healthStatus.textContent = parts.join(" · ");
    // En producción (ALLOW_DEMO_SIMULATION=false) no mostramos herramientas de ensayo.
    const demoEnabled = h.demoSimulation === true;
    seedBtn.classList.toggle("hidden", !demoEnabled);
    simulateBtn.classList.toggle("hidden", !demoEnabled);
    if (demoNote) demoNote.classList.toggle("hidden", !demoEnabled);
  } catch (e) { healthStatus.className = "status bad"; healthStatus.textContent = e.message; }
}

function renderStats() {
  const s = state.stats || {};
  statsEls.total.textContent = s.totalOrders ?? 0;
  statsEls.paid.textContent = s.paidOrders ?? 0;
  const seconds = s.averagePaymentSeconds;
  statsEls.paymentTime.textContent = seconds == null ? "—" : seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min`;
  statsEls.revenue.textContent = fmtMxn(s.revenueMxn ?? 0);
}

function fulfillmentButtons(o) {
  if (o.status !== "paid") return `<span class="muted small">Espera pago</span>`;
  const next = { new: "prep", prep: "ready", ready: "delivered", delivered: null }[o.fulfillmentStatus] || null;
  const label = { prep: "Preparar", ready: "Listo", delivered: "Entregar" }[next];
  return `<div class="row-actions">
    <span class="badge ${esc(o.fulfillmentStatus)}">${esc(o.fulfillmentStatus)}</span>
    ${next ? `<button class="ghost mini-btn" data-fulfill="${esc(o.id)}" data-status="${next}">${label}</button>` : `<span class="small muted">✓</span>`}
  </div>`;
}

function renderOrders() {
  if (!state.orders.length) {
    ordersBody.innerHTML = `<tr><td colspan="8" class="muted">Sin órdenes todavía. Crea una o usa “Cargar demo”.</td></tr>`;
    return;
  }
  ordersBody.innerHTML = state.orders.map(o => {
    const sel = o.id === state.selectedOrderId;
    const pay = o.paymentKind ? `${o.paymentKind.toUpperCase()}` : "-";
    const fresh = o.status === 'paid' && !lastPaidSeen.has(o.id) ? ' class="row-paid"' : '';
    return `<tr${fresh} style="${sel ? 'background:#fff6e8;' : ''}">
      <td><div><strong>${esc(o.item)}</strong></div><div class="small muted">${fmtDate(o.createdAt)} · ${esc(o.orderType)}${o.notes ? ` · ${esc(o.notes)}` : ""}</div></td>
      <td>${esc(o.customerName)}</td>
      <td><strong>${fmtMxn(o.amount)}</strong></td>
      <td class="small muted">${pay}</td>
      <td><span class="badge ${esc(o.status)}">${esc(o.status === 'paid' ? 'pagada' : 'pendiente')}</span></td>
      <td>${fulfillmentButtons(o)}</td>
      <td class="small">${o.fulfillmentCode ? `<code>${esc(o.fulfillmentCode)}</code>` : '<span class="muted">-</span>'}</td>
      <td class="row-actions"><button class="ghost mini-btn" data-select="${esc(o.id)}">${sel ? "Seleccionada" : "Cobrar"}</button></td>
    </tr>`;
  }).join("");

  ordersBody.querySelectorAll("[data-select]").forEach(btn => btn.addEventListener("click", () => selectOrder(btn.getAttribute("data-select"))));
  ordersBody.querySelectorAll("[data-fulfill]").forEach(btn => btn.addEventListener("click", async () => {
    btn.disabled = true;
    try { await api(`/api/orders/${btn.dataset.fulfill}/fulfillment`, { method: "POST", body: JSON.stringify({ status: btn.dataset.status }) }); await loadAll(); }
    catch (e) { alert(e.message); } finally { btn.disabled = false; }
  }));
}

function renderEvents() {
  if (!state.events.length) { eventsBox.textContent = "Sin eventos aún. Cuando Pey confirme un pago, aparecerá aquí."; return; }
  const lines = state.events.map(ev => {
    const p = ev.payload || {};
    const verification = ev.signatureValid ? " (firma OK)" : ev.note?.startsWith("Conciliación") ? " (consulta directa a Pey)" : " (sin firma/ensayo)";
    return `[${fmtDate(ev.receivedAt)}] ${ev.processingStatus.toUpperCase()} ${ev.eventType || ''}\n  tx:${p.transactionId || '-'} qr:${p.codiQrId || '-'} monto:${p.amount ?? '-'}\n  ${ev.note || ''}${verification}`;
  });
  eventsBox.textContent = lines.join("\n\n");
}

function renderCharge() {
  const o = getSelectedOrder();
  if (!o) {
    selectedOrderPill.textContent = "Sin orden seleccionada";
    chargeBox.classList.remove("hidden"); chargeActions.classList.add("hidden");
    chargeBox.textContent = "Selecciona una orden para cobrar.";
    return;
  }
  selectedOrderPill.textContent = `${o.item} · ${fmtMxn(o.amount)}`;
  chargeBox.classList.add("hidden"); chargeActions.classList.remove("hidden");
  const qrExpired = Boolean(o.qrExpiresAt && Date.now() >= o.qrExpiresAt);
  qrPreview.innerHTML = o.peyQrImage && !qrExpired ? `<div class="qr-wrap"><img alt="QR CoDi" src="data:image/png;base64,${esc(o.peyQrImage)}"><div class="small muted qr-cap">Escanea con tu app bancaria (CoDi)</div></div>` : "";
  customerLink.href = `/status.html?order=${encodeURIComponent(o.id)}`;

  if (o.status === "paid") {
    chargeResult.className = "result paid";
    chargeResult.innerHTML = `<strong>✅ Pago confirmado.</strong> Ticket: <code>${esc(o.fulfillmentCode || "-")}</code><div class="small muted">La cocina ya puede preparar/entregar.</div>`;
  } else if (qrExpired) {
    chargeResult.className = "result waiting";
    chargeResult.innerHTML = `<strong>El QR venció.</strong><div class="small muted">Genera otro antes de cobrar al cliente.</div>`;
  } else if (o.peyQrId || o.peyTransactionId) {
    chargeResult.className = "result waiting";
    chargeResult.innerHTML = `<strong>⏳ Esperando pago...</strong><div class="small muted">Cobro ${esc(o.paymentKind || "CoDi")} creado en Pey. Cuando el cliente pague, el webhook confirmará automáticamente.</div><div class="small">QR: <code>${esc(o.peyQrId || "-")}</code> · Tx: <code>${esc(o.peyTransactionId || "-")}</code></div>`;
  } else {
    chargeResult.className = "result muted";
    chargeResult.textContent = "Orden lista. Genera un QR o envía un push CoDi.";
  }
  createQrBtn.disabled = o.status === "paid";
  createQrBtn.textContent = qrExpired ? "Renovar QR CoDi" : o.peyQrId ? "Mostrar QR CoDi" : "Generar QR CoDi";
  pushForm.querySelector("button").disabled = o.status === "paid";
}

function selectOrder(id) { state.selectedOrderId = id; renderOrders(); renderCharge(); }

async function loadAll() {
  try {
    const data = await api("/api/orders");
    const prevPaid = new Set(state.orders.filter(o=>o.status==='paid').map(o=>o.id));
    state.orders = data.items || []; state.events = data.events || []; state.stats = data.stats || null;
    // keep track of seen paid to avoid noisy animation; mark existing paid
    state.orders.forEach(o => { if (o.status === 'paid') lastPaidSeen.add(o.id); });
    // but allow first load to not flash
    if (prevPaid.size === 0 && lastPaidSeen.size > 0 && !window.__loadedOnce) {
      // first load, suppress
    }
    window.__loadedOnce = true;
    if (state.selectedOrderId && !state.orders.some(o => o.id === state.selectedOrderId)) state.selectedOrderId = null;
    if (!state.selectedOrderId && state.orders[0]) state.selectedOrderId = state.orders[0].id;
    renderStats(); renderOrders(); renderEvents(); renderCharge();
  } catch (e) { eventsBox.textContent = `Error cargando datos: ${e.message}`; }
}

orderForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = orderForm.querySelector("button"); btn.disabled = true;
  const fd = new FormData(orderForm);
  try {
    const order = await api("/api/orders", { method: "POST", body: JSON.stringify({
      customerName: fd.get("customerName"), item: fd.get("item"), amount: Number(fd.get("amount")),
      orderType: fd.get("orderType"), notes: fd.get("notes")
    })});
    orderForm.reset(); orderForm.querySelector('[name="amount"]').value = "45.00";
    await loadAll(); selectOrder(order.id);
  } catch (err) { alert(err.message); } finally { btn.disabled = false; }
});

createQrBtn.addEventListener("click", async () => {
  const o = getSelectedOrder(); if (!o) return;
  createQrBtn.disabled = true; chargeResult.className = "result muted"; chargeResult.textContent = "Creando QR en Pey...";
  try { await api(`/api/orders/${o.id}/pay/qr`, { method: "POST", body: "{}" }); await loadAll(); selectOrder(o.id); }
  catch (err) {
    chargeResult.className = "result err";
    const msg = String(err.message || '');
    const hint = msg.toLowerCase().includes('codi enabled')
      ? `<div class="small muted" style="margin-top:8px"><strong>Cómo arreglarlo:</strong><br>1) En portal.pey.mx verifica que tu cuenta Santander esté registrada y con CoDi <em>activo</em>.<br>2) Confirma que la API key esté vinculada a esa cuenta CoDi.<br>3) Si acabas de activarla, crea una API key nueva, pégala en <code>.env</code> y reinicia <code>npm run dev</code>.</div>`
      : `<div class="small muted">Verifica PEY_API_KEY en .env y reinicia el servidor.</div>`;
    chargeResult.innerHTML = `<strong>Error:</strong> ${esc(msg)}${hint}`;
  }
  finally { createQrBtn.disabled = false; }
});

pushForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const o = getSelectedOrder(); if (!o) return;
  const phone = new FormData(pushForm).get("phoneNumber");
  if (!/^\d{10}$/.test(String(phone||""))) { alert("Ingresa un teléfono de 10 dígitos"); return; }
  const btn = pushForm.querySelector("button"); btn.disabled = true;
  chargeResult.className = "result muted"; chargeResult.textContent = "Enviando push CoDi...";
  try {
    await api(`/api/orders/${o.id}/pay/push`, { method: "POST", body: JSON.stringify({ phoneNumber: phone }) });
    await loadAll(); selectOrder(o.id);
  } catch (err) { chargeResult.className = "result err"; chargeResult.innerHTML = `<strong>Error:</strong> ${esc(err.message)}`; }
  finally { btn.disabled = false; }
});

simulateBtn.addEventListener("click", async () => {
  const o = getSelectedOrder(); if (!o) return;
  simulateBtn.disabled = true;
  try { await api(`/api/demo/simulate-webhook/${o.id}`, { method: "POST", body: "{}" }); await loadAll(); selectOrder(o.id); }
  catch (err) { chargeResult.className = "result err"; chargeResult.innerHTML = `<strong>Simulación:</strong> ${esc(err.message)}`; }
  finally { simulateBtn.disabled = false; }
});

seedBtn.addEventListener("click", async () => {
  seedBtn.disabled = true;
  try { await api('/api/demo/seed', { method:'POST', body:'{}' }); await loadAll(); }
  catch (e) { alert(e.message); }
  finally { seedBtn.disabled = false; }
});

refreshBtn.addEventListener("click", () => { loadHealth(); loadAll(); });
loadHealth(); loadAll(); setInterval(loadAll, 4000);
