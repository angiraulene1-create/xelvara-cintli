# Entrega en pey.build/portal · TacoFlow

Copia y pega estos textos en los campos del Portal. Ajusta la URL de demo y la del video cuando las tengas.

---

## Nombre del proyecto

**TacoFlow**

---

## Descripción (máx. 500 palabras)

**Problema.** En México, millones de puestos de comida cobran en efectivo o revisan a mano las notificaciones de transferencias. Eso provoca filas, errores de conciliación, pedidos que se preparan antes de que el pago esté confirmado y pérdidas por fraudes simples. El cliente, además, no sabe si su pago ya llegó ni cuándo estará listo su pedido.

**Solución.** TacoFlow es un punto de venta para puestos de comida que integra CoDi a través de la API de pey en el flujo real de cobro:

1. El cajero crea la orden con cliente, pedido y monto.
2. TacoFlow genera un **Mensaje de Cobro CoDi** con `POST /codi/qr` de la API de pey. Cada orden recibe su propio QR con monto y concepto, y la imagen se muestra en caja y en la vista del cliente. También soporta `POST /codi/pn` para enviar el cobro por push a un teléfono.
3. El cliente paga desde su app bancaria (Santander, BBVA, etc.) escaneando el QR.
4. pey envía el resultado al webhook `POST /api/webhooks/pey`. TacoFlow verifica la firma **Standard Webhooks**, aplica **idempotencia por `transactionId`** y marca la orden como pagada.
5. Como respaldo, si el webhook tarda, el servidor consulta `GET /transaction/codi/qr/:id` cada 5 segundos y concilia el pago igual.
6. Al confirmarse, se genera un ticket `TACO-XXXXX`, la orden entra a cocina y el cliente sigue el estado en vivo: pagado → en preparación → listo → entregado.

**Cómo usa la API de pey (explícito).** La integración es funcional y en ambiente productivo: crea cobros CoDi reales con `/codi/qr`, reacciona al resultado por webhook y, adicionalmente, por consulta de transacciones. Usa la API key de producción, no simulaciones. La demo permite pagar un monto real pequeño ($1 MXN) y ver la reacción automática del sistema.

**Impacto.** Reduce el tiempo de cobro y elimina la conciliación manual. El cajero ya no revisa el celular: el sistema le dice si el pago llegó. La cocina arranca solo con pagos confirmados. Para el cliente, el QR es inmediato y el seguimiento quita la incertidumbre. Es una solución que un puesto real puede usar el mismo día, sin hardware especial: solo un teléfono o computadora con navegador.

**Ejecución.** Node.js + Express, SQLite para órdenes y auditoría, webhook firmado, idempotencia, conciliación de respaldo y una interfaz sin build que funciona en móvil y escritorio. El código y las instrucciones están en el repositorio.

**Originalidad.** No es otro checkout genérico: está diseñado para la operación de un puesto de comida (caja, ticket, cocina y seguimiento del cliente) y convierte a CoDi en el centro del flujo, no en un botón decorativo.

---

## Instrucciones para probar (máx. 1000 palabras)

**Demo pública:** `https://tacoflow-production.up.railway.app`

No requiere inicio de sesión.

1. Abre la demo en el navegador. Verás el panel de caja con órdenes, métricas y el estado de la API.
2. En “Nueva orden”, captura:
   - Cliente: `Ana`
   - Pedido: `2 tacos al pastor + agua`
   - Monto: `1.00`
   - Tipo: `Pickup`
3. Pulsa **Crear orden**.
4. Selecciona la orden y pulsa **Generar QR CoDi**. La app llama a la API de pey (`POST /codi/qr`) y muestra el QR real.
5. Abre la **Vista cliente** (botón o `/status.html?order=ID`). Ahí aparece el mismo QR y el progreso.
6. Paga el monto desde una app bancaria con CoDi activo (Santander, BBVA, etc.) escaneando el QR.
7. En segundos, la orden cambia a **Pagada**, aparece el ticket `TACO-XXXXX` y la cocina la recibe. Puedes avanzar el estado con los botones **Preparar → Listo → Entregar**.
8. La vista del cliente se actualiza sola y muestra el progreso.

**Qué observar (para el jurado):**

- El QR es **único por orden y monto**; no es un QR fijo de la tienda.
- La confirmación llega por **webhook** a `/api/webhooks/pey`; en la sección de auditoría se ve el evento, la firma y el resultado.
- Si el webhook se retrasa, la **conciliación de respaldo** consulta a pey y confirma igual (endpoint `POST /api/orders/:id/sync`).
- La **idempotencia** evita duplicar el cumplimiento si pey reenvía el evento.
- Los datos persisten en SQLite (`DATA_DIR`).

**Notas para la prueba:**

- Usa un monto pequeño ($1.00 MXN) para que sea rápido.
- Necesitas una cuenta bancaria con CoDi activo y saldo.
- Si el pago no se refleja de inmediato, espera unos segundos: la conciliación corre cada 5 s. También puedes pulsar **Actualizar**.
- Para una prueba sin pagar (solo ensayo local), existe `ALLOW_DEMO_SIMULATION`; en la demo pública está desactivado para que el flujo sea real.
- El QR expira en 1 hora; si expira, vuelve a generarlo y TacoFlow crea uno nuevo.

**Endpoints principales (para revisión técnica):**

| Método | Ruta | Uso |
|---|---|---|
| POST | `/api/orders` | Crear orden |
| POST | `/api/orders/:id/pay/qr` | Crear/reutilizar QR CoDi en pey |
| POST | `/api/orders/:id/pay/push` | Enviar push CoDi |
| POST | `/api/webhooks/pey` | Recibir resultado de pey |
| POST | `/api/orders/:id/sync` | Conciliar pago contra pey |
| GET | `/api/public/orders/:id` | Estado para el cliente |
| GET | `/api/health` | Estado de configuración |

**Repositorio:** `https://github.com/angiraulene1-create/tacoflow-codi`

---

## Declaración de componentes previos y de terceros

- **API de pey / CoDi:** servicio de terceros del hackatón. Toda la integración (QR, push, webhook, conciliación) se construyó durante el Periodo de Construcción.
- **Node.js, Express, SQLite (`node:sqlite`), `standardwebhooks`:** librerías y runtime open source, usados bajo sus licencias.
- **Frontend vanilla (HTML/CSS/JS):** escrito para este proyecto, sin framework ni plantilla.
- **Código de la aplicación:** backend, webhook, idempotencia, conciliación, UI de caja, vista de cliente y documentación desarrollados para TacoFlow durante el hackatón.
- **Herramientas de IA:** se usaron como apoyo para desarrollo y redacción, conforme a la sección 9.3 de las Reglas.
- No se reutilizó código propietario previo ni se presenta como propio material de terceros.

---

## Video de demostración (≤ 3 minutos)

Guion sugerido:

| Tiempo | Qué mostrar |
|---|---|
| 0:00–0:12 | Problema: en un puesto se cobra y concilia a mano; filas y errores. |
| 0:12–0:25 | TacoFlow: “cobra con CoDi y confirma solo por webhook”. |
| 0:25–0:45 | Crear orden: Ana, 2 tacos + agua, $1.00. |
| 0:45–1:05 | Generar QR CoDi real (se ve la llamada a pey y el QR). |
| 1:05–1:35 | Abrir vista cliente, escanear y pagar desde la app bancaria. |
| 1:35–2:05 | La orden cambia a pagada, ticket `TACO-XXXXX`, cocina avanza. |
| 2:05–2:30 | Mostrar auditoría del webhook, firma, idempotencia y conciliación de respaldo. |
| 2:30–2:50 | Impacto: menos filas, cero conciliación manual, seguimiento para el cliente. |
| 2:50–3:00 | Cierre: repo, demo y gracias. |

Grabar en horizontal, con audio claro, mostrando la pantalla completa y el pago real. No hace falta edición profesional.

---

## Checklist antes de enviar en el Portal

- [ ] URL de demo pública funcionando (sin login).
- [ ] Pago CoDi real probado en producción.
- [ ] Video ≤ 3 min subido a YouTube/Vimeo/Drive con enlace público.
- [ ] Repositorio público con README e instrucciones.
- [ ] Descripción ≤ 500 palabras (arriba).
- [ ] Instrucciones ≤ 1000 palabras (arriba).
- [ ] Declaración de componentes previos (arriba).
- [ ] Lista de integrantes coincide con el Portal.
- [ ] Nombre del proyecto: **TacoFlow** (sin “CoDi” en la marca).
- [ ] Enviar antes del **15 de diciembre de 2026, 23:59 CDMX**.
