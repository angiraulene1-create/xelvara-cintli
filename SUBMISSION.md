# Entrega en pey.build/portal · Xelvara Cintli

Copia y pega estos textos en los campos del Portal. Ajusta la URL del video cuando la tengas.

---

## Campos reales del Portal

El Portal tiene dos pasos y **no** tiene campos separados para descripción larga, video, repo ni declaración. La descripción va en el proyecto y el resto dentro de las instrucciones.

**Paso 1 · Nuevo proyecto / Editar** (Título máx. 100 caracteres, Descripción máx. 2000):

- **Título:** `Xelvara Cintli`
- **Descripción:** el bloque “Descripción” de abajo (1 540 caracteres).

**Paso 2 · Enviar proyecto** (solo tres campos):

| Campo | Valor exacto |
|---|---|
| `product` | `https://xelvara-cintli.up.railway.app` |
| `demo` | `https://xelvara-cintli.up.railway.app/menu.html` |
| `Instrucciones para probarlo` (opcional) | el bloque “Instrucciones para el Portal” de abajo |

Ambos campos de URL exigen `https://`. El video y el repositorio se escriben dentro de las instrucciones, porque el Portal no los pide por separado. Se puede **reenviar** mientras el hackatón siga abierto: envía ahora y reenvía cuando tengas el video.

---

## Nombre del proyecto

**Xelvara Cintli**

El proyecto adopta el nombre de la rama gastronómica propuesta **Xelvara Cintli** de IXTELAVAR; su subrama de cocina mexicana es **Xelvara Cocina**. Según la búsqueda preliminar que realizó el equipo en el IMPI, no se encontró un registro exacto de Xelvara Cintli. “La Esquina” en la demo es solo un puesto ficticio de muestra.

---

## Descripción (pegar en el proyecto; 1 540 caracteres)

Problema. En un puesto de comida, una persona toma el pedido, cobra y avisa a cocina desde el mismo celular. En hora pico eso provoca filas, errores y pedidos preparados sin pago confirmado. El cliente tampoco sabe si su pago llegó ni cuándo estará listo.

Solución. Xelvara Cintli conecta menú, caja y cocina. El cliente arma su pedido en /menu.html; el servidor calcula el total con su carta autorizada (el navegador no envía el monto). La caja genera un Mensaje de Cobro CoDi con POST /codi/qr de la API de pey, con monto y concepto propios, o envía un push con POST /codi/pn. El cliente paga desde su app bancaria y recibe un enlace de seguimiento.

Cuando pey confirma, el webhook /api/webhooks/pey valida la firma Standard Webhooks, asocia el cobro y verifica el importe antes de liberar la orden. Si el webhook tarda, la conciliación consulta GET /transaction/codi/qr/:id como respaldo. La orden pasa a pagada, recibe ticket XEL-XXXXX y aparece en /kitchen.html, donde se avanza new → prep → ready → delivered. La idempotencia por transactionId evita duplicados.

Uso de la API de pey. La integración es funcional y en producción: crea cobros CoDi reales, reacciona a su resultado por webhook firmado y concilia por consulta. No usa simulaciones en la demo pública.

Impacto. Menos filas, cero conciliación manual y cocina que solo trabaja con pagos confirmados. El cliente sigue su pedido sin instalar app.

Ejecución. Node.js, Express y SQLite; frontend vanilla sin build; rate limiting, validación de monto y auditoría de eventos.

---

## Instrucciones para el Portal (pegar en “Instrucciones para probarlo”)

> Reemplaza `{{VIDEO}}` por el enlace del video cuando lo tengas. Si aún no existe, envía el proyecto sin esa línea y reenvíalo después; el Portal permite reenviar hasta el cierre. Queda en ~1 300 caracteres.

```
Demo: https://xelvara-cintli.up.railway.app
Menú cliente: https://xelvara-cintli.up.railway.app/menu.html
Cocina: https://xelvara-cintli.up.railway.app/kitchen.html
Video (≤3 min): {{VIDEO}}
Repo: https://github.com/angiraulene1-create/xelvara-cintli
No requiere inicio de sesión.

1. Abre el menú, agrega productos y elige recoger o mesa.
2. Pulsa "Continuar al pago": se crea la orden y aparece el QR CoDi por el total exacto.
3. Paga desde una app bancaria con CoDi activo (monto sugerido: $1 MXN).
4. Al confirmarse verás el ticket XEL-XXXXX y el enlace de seguimiento; la orden pasa a caja.
5. Abre Cocina y avanza: Empezar preparación → Marcar listo → Marcar entregado.

Qué observar: QR único por orden y monto (no un QR fijo); confirmación por webhook firmado en /api/webhooks/pey con auditoría; conciliación de respaldo por consulta si el webhook tarda; idempotencia por transactionId; persistencia en SQLite.

Notas: el QR vence en 10 min y la caja puede renovarlo. La demo pública tiene ALLOW_DEMO_SIMULATION=false, así que no hay simulaciones.

Terceros: API de pey/CoDi (servicio del hackatón), Node.js, Express, SQLite (node:sqlite) y standardwebhooks (open source). El resto del código y la UI se desarrollaron durante el hackatón, con apoyo de herramientas de IA.
```

Video y repositorio van aquí porque el Portal no tiene campos propios para ellos. La declaración de componentes queda en el párrafo “Terceros” de estas instrucciones.

---

## Anexo técnico (no pegar en el Portal)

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
