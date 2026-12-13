let menuItems = [];
const cart = new Map();
const menuGrid = document.getElementById("menuGrid");
const cartItems = document.getElementById("cartItems");
const cartCount = document.getElementById("cartCount");
const cartTotal = document.getElementById("cartTotal");
const checkoutForm = document.getElementById("checkoutForm");
const checkoutButton = document.getElementById("checkoutButton");
const dialog = document.getElementById("paymentDialog");
const paymentContent = document.getElementById("paymentContent");
const toast = document.getElementById("toast");
let activeOrderId = null;
let pollTimer = null;
let toastTimer = null;

const money = (value) => Number(value || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const escapeHtml = (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2300);
}

function renderMenu() {
  menuGrid.innerHTML = menuItems.map((item) => `
    <article class="menu-item">
      <div class="menu-item-top"><span class="dish-icon" aria-hidden="true">${item.icon}</span>${item.tag ? `<span class="dish-tag">${item.tag}</span>` : ""}</div>
      <h3>${item.name}</h3><p>${item.detail}</p>
      <div class="menu-item-bottom"><span class="menu-price">${money(item.price)}</span><button class="add-item" type="button" data-add="${item.id}" aria-label="Agregar ${item.name} al pedido">Agregar <span aria-hidden="true">+</span></button></div>
    </article>`).join("");
}

function renderCart() {
  const entries = [...cart.entries()].filter(([, quantity]) => quantity > 0);
  const totalItems = entries.reduce((sum, [, quantity]) => sum + quantity, 0);
  const total = entries.reduce((sum, [id, quantity]) => sum + menuItems.find((item) => item.id === id).price * quantity, 0);
  cartCount.textContent = totalItems;
  cartTotal.textContent = money(total);
  checkoutButton.disabled = totalItems === 0;
  checkoutButton.innerHTML = `${totalItems ? `Continuar al pago · ${money(total)}` : "Continuar al pago"}<span aria-hidden="true">→</span>`;

  if (!entries.length) {
    cartItems.innerHTML = '<p class="cart-empty">Agrega algo rico de la carta.</p>';
    document.getElementById("checkoutTitle").textContent = "Listo para ordenar";
    return;
  }
  document.getElementById("checkoutTitle").textContent = `${totalItems} ${totalItems === 1 ? "producto" : "productos"}`;
  cartItems.innerHTML = entries.map(([id, quantity]) => {
    const item = menuItems.find((product) => product.id === id);
    return `<div class="cart-line"><div><div class="cart-line-main"><span>${item.name}</span><strong>${money(item.price * quantity)}</strong></div><div class="quantity-controls"><button type="button" data-quantity="${id}" data-change="-1" aria-label="Quitar uno de ${item.name}">−</button><span>${quantity}</span><button type="button" data-quantity="${id}" data-change="1" aria-label="Agregar uno de ${item.name}">+</button></div></div></div>`;
  }).join("");
}

menuGrid.addEventListener("click", (event) => {
  const button = event.target.closest("[data-add]");
  if (!button) return;
  const id = button.dataset.add;
  if ((cart.get(id) || 0) >= 20) return showToast("Máximo 20 por producto en este pedido");
  cart.set(id, (cart.get(id) || 0) + 1);
  renderCart();
  showToast(`${menuItems.find((item) => item.id === id).name} agregado`);
});

cartItems.addEventListener("click", (event) => {
  const button = event.target.closest("[data-quantity]");
  if (!button) return;
  const id = button.dataset.quantity;
  const quantity = (cart.get(id) || 0) + Number(button.dataset.change);
  if (quantity > 20) return showToast("Máximo 20 por producto en este pedido");
  if (quantity <= 0) cart.delete(id); else cart.set(id, quantity);
  renderCart();
});

async function request(path, options = {}) {
  const response = await fetch(path, { headers: { "Content-Type": "application/json" }, ...options });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `No se pudo completar la solicitud (${response.status})`);
  return body;
}

function showLoading() {
  paymentContent.innerHTML = '<div class="loading-mark">X</div><p class="eyebrow">Un momento</p><h2 id="paymentTitle">Preparando tu cobro</h2><p>Estamos creando un QR único para este pedido.</p><div class="loader" aria-label="Cargando"></div>';
}

function showPayment(order, pey) {
  const image = pey?.qrImage || order.peyQrImage;
  const orderStatus = order.status === "paid";
  paymentContent.innerHTML = `
    <div class="loading-mark">${orderStatus ? "✓" : "X"}</div>
    <p class="eyebrow">${orderStatus ? "Pago recibido" : "Paga con CoDi"}</p>
    <h2 id="paymentTitle">${orderStatus ? "¡Tu pedido va a cocina!" : "Escanea y paga"}</h2>
    <p>${orderStatus ? "Pey confirmó tu pago. La cocina ya recibió tu pedido." : "Abre la app de tu banco y escanea este QR. El cobro llega directo a la cuenta del puesto."}</p>
    ${image && !orderStatus ? `<img class="payment-qr" src="data:image/png;base64,${escapeHtml(image)}" alt="Código QR CoDi para pagar ${money(order.amount)}" />` : ""}
    <div class="payment-total">${money(order.amount)}</div>
    <div class="payment-hint">Pedido ${escapeHtml(order.item)} · ${escapeHtml(order.customerName)}</div>
    <div id="paymentStatus" class="payment-status ${orderStatus ? "paid" : ""}">${orderStatus ? `Ticket ${escapeHtml(order.fulfillmentCode || "—")} · confirmado` : "Esperando confirmación segura de Pey…"}</div>
    ${orderStatus ? `<a class="payment-tracking" href="/status.html?order=${encodeURIComponent(order.id)}">Seguir mi pedido →</a>` : `<button type="button" class="payment-tracking" id="copyLink">Copiar enlace de seguimiento</button>`}
    <p class="checkout-terms">El QR vence en 10 minutos. Nunca compartas tu comprobante como confirmación: espera el estado pagado en esta pantalla.</p>`;
  document.getElementById("copyLink")?.addEventListener("click", async () => {
    const link = `${location.origin}/status.html?order=${encodeURIComponent(order.id)}`;
    try { await navigator.clipboard.writeText(link); showToast("Enlace de seguimiento copiado"); }
    catch { window.prompt("Copia este enlace para seguir tu pedido", link); }
  });
}

async function refreshPayment() {
  if (!activeOrderId) return;
  try {
    const order = await request(`/api/public/orders/${encodeURIComponent(activeOrderId)}`);
    if (order.status === "paid") {
      clearInterval(pollTimer);
      showPayment(order, null);
    } else if (order.qrExpiresAt && Date.now() >= order.qrExpiresAt) {
      clearInterval(pollTimer);
      paymentContent.innerHTML = `<div class="loading-mark">!</div><p class="eyebrow">El QR venció</p><h2 id="paymentTitle">Renovemos tu cobro</h2><p>El código dejó de estar activo. Generaremos uno nuevo para que pagues de forma segura.</p><div class="payment-total">${money(order.amount)}</div><button type="button" id="renewQr" class="payment-tracking">Generar otro QR</button>`;
      document.getElementById("renewQr").addEventListener("click", renewQr);
    }
  } catch { /* A later poll can recover from a temporary connection failure. */ }
}

async function renewQr() {
  const button = document.getElementById("renewQr");
  if (button) { button.disabled = true; button.textContent = "Generando QR…"; }
  try {
    const data = await request(`/api/orders/${encodeURIComponent(activeOrderId)}/pay/qr`, { method: "POST", body: JSON.stringify({ force: true }) });
    showPayment(data.order, data.pey);
    pollTimer = setInterval(refreshPayment, 4000);
  } catch (error) {
    if (button) { button.disabled = false; button.textContent = "Intentar de nuevo"; }
    showToast(error.message);
  }
}

checkoutForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!cart.size || checkoutButton.disabled) return;
  clearInterval(pollTimer);
  activeOrderId = null;
  checkoutButton.disabled = true;
  checkoutButton.textContent = "Creando pedido…";
  dialog.showModal();
  showLoading();
  const entries = [...cart.entries()];
  const form = new FormData(checkoutForm);
  try {
    const order = await request("/api/public/orders", { method: "POST", body: JSON.stringify({
      customerName: form.get("customerName"), items: entries.map(([id, quantity]) => ({ id, quantity })),
      orderType: form.get("orderType"), notes: form.get("notes"),
    }) });
    activeOrderId = order.id;
    const charge = await request(`/api/orders/${encodeURIComponent(order.id)}/pay/qr`, { method: "POST", body: "{}" });
    showPayment(charge.order, charge.pey);
    pollTimer = setInterval(refreshPayment, 4000);
    cart.clear();
    renderCart();
    checkoutForm.reset();
  } catch (error) {
    const retry = activeOrderId
      ? '<button type="button" id="retryCheckout" class="payment-tracking">Reintentar cobro</button>'
      : '<button type="button" id="retryCheckout" class="payment-tracking">Volver al pedido</button>';
    paymentContent.innerHTML = `<div class="loading-mark">!</div><p class="eyebrow">No se pudo crear el cobro</p><h2 id="paymentTitle">Intenta de nuevo</h2><p>${escapeHtml(error.message)}</p>${retry}`;
    document.getElementById("retryCheckout").addEventListener("click", () => {
      if (activeOrderId) renewQr(); else dialog.close();
    });
  } finally {
    checkoutButton.disabled = cart.size === 0;
    renderCart();
  }
});

dialog.addEventListener("close", () => clearInterval(pollTimer));
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});

async function loadMenu() {
  try {
    const data = await request("/api/public/menu");
    menuItems = Array.isArray(data.items) ? data.items : [];
    if (!menuItems.length) throw new Error("La carta no está disponible por ahora.");
    renderMenu();
    renderCart();
  } catch (error) {
    menuGrid.innerHTML = `<p class="cart-empty">${escapeHtml(error.message)}</p>`;
    showToast("No se pudo cargar la carta");
  }
}

renderCart();
loadMenu();
