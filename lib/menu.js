export const MENU_ITEMS = [
  { id: "pastor", name: "Pastor de la casa", shortName: "Pastor", detail: "Piña tatemada, cebolla, cilantro y salsa verde.", priceCents: 2200, icon: "🌮", tag: "Favorito" },
  { id: "bistec", name: "Bistec con queso", shortName: "Bistec", detail: "Bistec a la plancha, queso fundido y guacamole.", priceCents: 3200, icon: "🧀", tag: "" },
  { id: "gringa", name: "Gringa al pastor", shortName: "Gringa", detail: "Tortilla de harina, queso Oaxaca y pastor.", priceCents: 5800, icon: "🫓", tag: "Para compartir" },
  { id: "agua", name: "Agua fresca", shortName: "Agua", detail: "Horchata o jamaica, hecha hoy.", priceCents: 2500, icon: "🥤", tag: "Natural" },
];

export function publicMenu() {
  return MENU_ITEMS.map(({ priceCents, ...item }) => ({ ...item, price: priceCents / 100 }));
}

export function priceMenuItems(requestedItems) {
  if (!Array.isArray(requestedItems) || requestedItems.length === 0 || requestedItems.length > 12) {
    throw new Error("Agrega productos válidos a tu pedido");
  }
  const quantities = new Map();
  for (const requested of requestedItems) {
    const item = MENU_ITEMS.find((product) => product.id === requested?.id);
    const quantity = Number(requested?.quantity);
    if (!item || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      throw new Error("La carta o las cantidades del pedido no son válidas");
    }
    const totalQuantity = (quantities.get(item.id) || 0) + quantity;
    if (totalQuantity > 20) throw new Error("Máximo 20 por producto en este pedido");
    quantities.set(item.id, totalQuantity);
  }
  const items = MENU_ITEMS.filter((item) => quantities.has(item.id)).map((item) => ({ ...item, quantity: quantities.get(item.id) }));
  const amountCents = items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);
  const itemDescription = items.map((item) => `${item.quantity}x ${item.shortName}`).join(", ").slice(0, 80);
  return { amount: amountCents / 100, itemDescription };
}
