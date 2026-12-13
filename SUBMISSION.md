# Entrega en pey.build/portal · Xelvara Cintli

Copia y pega estos textos en los campos del Portal. Ajusta la URL de demo y la del video cuando las tengas.

---

## Nombre del proyecto

**Xelvara Cintli**

El proyecto adopta el nombre de la rama gastronómica propuesta **Xelvara Cintli** de IXTELAVAR; su subrama de cocina mexicana es **Xelvara Cocina**. Según la búsqueda preliminar que realizó el equipo en el IMPI, no se encontró un registro exacto de Xelvara Cintli. “La Esquina” en la demo es solo un puesto ficticio de muestra.

---

## Descripción (máx. 500 palabras)

**Problema.** En un puesto, una persona puede tener que tomar el pedido, confirmar el pago y avisar a cocina desde el mismo celular. En hora pico, esos cambios de contexto pueden provocar esperas, pedidos duplicados o dudas sobre si el dinero llegó. El cliente tampoco suele tener un lugar claro donde consultar el avance.

**Solución.** Xelvara Cintli conecta cliente, caja y cocina. En `/menu.html`, el cliente elige productos, cantidades y una nota. El total se calcula en el servidor desde la carta autorizada; el navegador no envía el importe a cobrar. Xelvara Cintli genera un **QR CoDi por el monto exacto** con `POST /codi/qr` de la API de pey; la caja también puede enviar un push con `POST /codi/pn`. El cliente paga desde su app bancaria y obtiene un enlace individual de seguimiento. Cuando pey confirma el pago, Xelvara Cintli valida la firma **Standard Webhooks**, asocia el evento con el cobro y verifica el monto antes de liberar la orden. Como respaldo, consulta a pey y concilia si el webhook tarda. La orden pagada aparece en `/kitchen.html`, una pantalla dedicada donde el equipo avanza la preparación con un toque.

**Uso de la API de pey.** CoDi es parte central del checkout: Xelvara Cintli crea mensajes de cobro QR o push, muestra el QR al pagador y reacciona a los eventos de pago firmados. La conciliación consulta el estado de la transacción. El flujo debe probarse con una llave de producción y un pago real pequeño antes de evaluar la demo.

**Impacto y originalidad.** Xelvara Cintli une pedido, cobro verificado y preparación para puestos y pequeños negocios de comida. El cliente no instala una app; cocina trabaja en una cola separada que recibe únicamente pagos confirmados por pey, con notas y etapa de preparación visibles. Cada avance también se refleja en el enlace de seguimiento del cliente. Así se reduce el cambio de contexto entre caja y cocina y se evita preparar pedidos basándose en comprobantes enviados por chat.

**Ejecución.** Node.js, Express y SQLite; webhooks firmados, validación de monto, protección idempotente frente a reenvíos, conciliación de respaldo y una interfaz móvil sin proceso de compilación.

---

## Instrucciones para probar (máx. 1000 palabras)

**Demo pública:** `https://xelvara-cintli.up.railway.app`

**Menú de cliente:** `https://xelvara-cintli.up.railway.app/menu.html`

**Pantalla de cocina:** `https://xelvara-cintli.up.railway.app/kitchen.html`

No requiere inicio de sesión.

1. Abre `/menu.html` o el enlace “Probar menú cliente” del panel.
2. Agrega tacos y bebida al carrito, elige recoger o mesa, captura un nombre y una nota opcional.
3. Pulsa **Continuar al pago**. Xelvara Cintli crea la orden, llama a Pey y muestra el QR CoDi por el total exacto.
4. Escanea el QR desde una app bancaria con CoDi activo y paga el importe mostrado. La pantalla espera una confirmación de Pey; no uses una captura como confirmación de pago.
5. Al confirmarse, el menú muestra el ticket y ofrece el enlace para seguir el pedido. En el panel de caja aparece la orden pagada.
6. Abre `/kitchen.html` y avanza el ticket con **Empezar preparación → Marcar listo → Marcar entregado**; observa cómo cambia el seguimiento del cliente.
7. Para comparar el flujo de caja, crea una orden manual desde la pantalla principal y genera su QR desde “Cobrar con Pey”.

**Qué observar (para el jurado):**

- El QR es **único por orden y monto**; no es un QR fijo de la tienda.
- El flujo de cliente incluye selección de productos, cantidades, nota para cocina, cobro y seguimiento sin instalar una app.
- La pantalla de cocina separa el trabajo operativo del panel de caja y solo muestra órdenes con pago confirmado.
- La confirmación llega por **webhook** a `/api/webhooks/pey`; en la sección de auditoría se ve el evento, la firma y el resultado.
- Si el webhook se retrasa, la **conciliación de respaldo** consulta a pey y confirma igual (endpoint `POST /api/orders/:id/sync`).
- La **idempotencia** evita duplicar el cumplimiento si pey reenvía el evento.
- Los datos persisten en SQLite (`DATA_DIR`).

**Notas para la prueba:**

- Usa un monto pequeño ($1.00 MXN) para que sea rápido.
- Necesitas una cuenta bancaria con CoDi activo y saldo.
- Si el pago no se refleja de inmediato, espera unos segundos: un webhook debería confirmarlo y la conciliación consulta a Pey con intervalos progresivos. También puedes pulsar **Actualizar**.
- Para una prueba sin pagar (solo ensayo local), existe `ALLOW_DEMO_SIMULATION`; en la demo pública está desactivado para que el flujo sea real.
- El QR expira en 10 minutos; si expira, la caja puede generar uno nuevo y la vista del cliente avisa que el anterior venció.

**Endpoints principales (para revisión técnica):**

| Método | Ruta | Uso |
|---|---|---|
| POST | `/api/orders` | Crear orden |
| GET | `/api/public/menu` | Carta con precios autorizados por el servidor |
| POST | `/api/public/orders` | Crear orden de cliente a partir de productos y cantidades |
| POST | `/api/orders/:id/pay/qr` | Crear/reutilizar QR CoDi en pey |
| POST | `/api/orders/:id/pay/push` | Enviar push CoDi |
| POST | `/api/webhooks/pey` | Recibir resultado de pey |
| POST | `/api/orders/:id/sync` | Conciliar pago contra pey |
| GET | `/api/public/orders/:id` | Estado para el cliente |
| GET | `/api/health` | Estado de configuración |

**Repositorio:** `https://github.com/angiraulene1-create/xelvara-cintli`

---

## Declaración de componentes previos y de terceros

- **API de pey / CoDi:** servicio de terceros del hackatón. Toda la integración (QR, push, webhook, conciliación) se construyó durante el Periodo de Construcción.
- **Node.js, Express, SQLite (`node:sqlite`), `standardwebhooks`:** librerías y runtime open source, usados bajo sus licencias.
- **Frontend vanilla (HTML/CSS/JS):** escrito para este proyecto, sin framework ni plantilla.
- **Código de la aplicación:** backend, webhook, idempotencia, conciliación, UI de caja, vista de cliente y documentación desarrollados para Xelvara Cintli durante el hackatón.
- **Herramientas de IA:** se usaron como apoyo para desarrollo y redacción, conforme a la sección 9.3 de las Reglas.
- No se reutilizó código propietario previo ni se presenta como propio material de terceros.

---

## Video de demostración (≤ 3 minutos)

Guion sugerido:

| Tiempo | Qué mostrar |
|---|---|
| 0:00–0:12 | Problema: cliente, caja y cocina coordinan pedido y pago desde canales separados. |
| 0:12–0:35 | En el menú móvil, agregar 2 tacos y una bebida; mostrar cantidades y total. |
| 0:35–0:55 | Capturar nombre y nota; continuar y mostrar el QR generado por Pey. |
| 0:55–1:25 | Pagar el monto real pequeño desde una app bancaria con CoDi. |
| 1:25–1:50 | Confirmación firmada: ticket visible en menú y orden liberada en caja/cocina. |
| 1:50–2:12 | Avanzar preparación; mostrar al cliente el progreso con su enlace. |
| 2:12–2:40 | Evidencia técnica: evento, validación de importe, idempotencia y conciliación. |
| 2:40–3:00 | Cierre: una experiencia sencilla para pedir, pagar y recoger, sin instalar app. |

Grabar en horizontal, con audio claro, mostrando la pantalla completa y el pago real. No hace falta edición profesional.

---

## Checklist antes de enviar en el Portal

- [ ] URL de demo pública funcionando (sin login).
- [ ] `/menu.html` abre el menú demostrativo y el checkout real.
- [ ] `/kitchen.html` muestra los pedidos pagados y permite avanzar su preparación.
- [ ] Pago CoDi real probado en producción.
- [ ] Video ≤ 3 min subido a YouTube/Vimeo/Drive con enlace público.
- [ ] Repositorio público con README e instrucciones.
- [ ] Descripción ≤ 500 palabras (arriba).
- [ ] Instrucciones ≤ 1000 palabras (arriba).
- [ ] Declaración de componentes previos (arriba).
- [ ] Lista de integrantes coincide con el Portal.
- [ ] Nombre del proyecto: **Xelvara Cintli** (sin “CoDi” en la marca).
- [ ] Enviar antes del **15 de diciembre de 2026, 23:59 CDMX**.
