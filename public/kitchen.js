const laneTargets = { new: "laneNew", prep: "lanePrep", ready: "laneReady" };
const nextSteps = {
  new: { status: "prep", label: "Empezar preparación" },
  prep: { status: "ready", label: "Marcar listo" },
  ready: { status: "delivered", label: "Marcar entregado" },
};
const esc = (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const money = (value) => Number(value || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const ageLabel = (value) => {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return "hace menos de 1 min";
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `hace ${minutes} min` : `hace ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};
let loading = false;

function card(order) {
  const next = nextSteps[order.fulfillmentStatus];
  return `<article class="kitchen-order ${order.fulfillmentStatus === "new" ? "kitchen-order-new" : ""}">
    <div class="order-head"><span class="order-ticket">${esc(order.fulfillmentCode || "SIN TICKET")}</span><span class="order-time">${esc(ageLabel(order.createdAt))}</span></div>
    <h3>${esc(order.item)}</h3>
    <div class="order-meta"><strong>${esc(order.customerName)}</strong><span>${order.orderType === "mesa" ? "Mesa" : "Para recoger"}</span><strong>${money(order.amount)}</strong></div>
    ${order.notes ? `<p class="order-note"><b>Nota:</b> ${esc(order.notes)}</p>` : ""}
    ${next ? `<button class="advance-order" type="button" data-order="${esc(order.id)}" data-status="${next.status}">${next.label} <span aria-hidden="true">→</span></button>` : ""}
  </article>`;
}

function render(orders) {
  const paid = orders.filter((order) => order.status === "paid");
  const sorted = paid.slice().sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  const buckets = {
    new: sorted.filter((order) => order.fulfillmentStatus === "new"),
    prep: sorted.filter((order) => order.fulfillmentStatus === "prep"),
    ready: sorted.filter((order) => order.fulfillmentStatus === "ready"),
  };
  for (const status of Object.keys(laneTargets)) {
    const lane = document.getElementById(laneTargets[status]);
    lane.innerHTML = buckets[status].map(card).join("") || '<p class="lane-empty">Sin pedidos en esta etapa.</p>';
    document.getElementById(`lane${status[0].toUpperCase()}${status.slice(1)}Count`).textContent = buckets[status].length;
  }
  document.getElementById("activeCount").textContent = buckets.new.length + buckets.prep.length + buckets.ready.length;
  document.getElementById("newCount").textContent = buckets.new.length;
  document.getElementById("readyCount").textContent = buckets.ready.length;
  document.getElementById("deliveredCount").textContent = paid.filter((order) => order.fulfillmentStatus === "delivered").length;
  document.querySelectorAll("[data-order]").forEach((button) => button.addEventListener("click", advanceOrder));
}

async function advanceOrder(event) {
  const button = event.currentTarget;
  button.disabled = true;
  button.textContent = "Actualizando…";
  try {
    const response = await fetch(`/api/orders/${encodeURIComponent(button.dataset.order)}/fulfillment`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: button.dataset.status }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Error ${response.status}`);
    await loadOrders();
  } catch (error) {
    document.getElementById("kitchenMessage").textContent = `No se pudo actualizar: ${error.message}`;
    button.disabled = false;
    button.innerHTML = `${nextSteps[button.dataset.status === "prep" ? "new" : button.dataset.status === "ready" ? "prep" : "ready"].label} <span aria-hidden="true">→</span>`;
  }
}

async function loadOrders() {
  if (loading) return;
  loading = true;
  try {
    const response = await fetch("/api/orders", { headers: { Accept: "application/json" } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Error ${response.status}`);
    render(data.items || []);
    document.getElementById("kitchenMessage").textContent = `Actualizado ${new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit" })} · ${((data.items || []).filter((order) => order.status === "paid" && order.fulfillmentStatus !== "delivered")).length} comandas activas`;
  } catch (error) {
    document.getElementById("kitchenMessage").textContent = `Sin conexión con caja: ${error.message}. Reintentando…`;
  } finally {
    loading = false;
  }
}

loadOrders();
setInterval(loadOrders, 4000);
