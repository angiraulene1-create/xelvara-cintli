# Guion de demo (3 minutos) · Xelvara Cintli

## Mensaje clave (10s)
"En un puesto de comida, cobrar y confirmar pagos manualmente causa filas y errores. Xelvara Cintli cobra con Pey y confirma automáticamente por webhook."

## Flujo en vivo
1. **Armar el pedido (20s)**
   - Abrir `/menu.html`, agregar dos tacos y una bebida.
   - Capturar nombre, modalidad y una nota para cocina.
2. **Crear el cobro (25s)**
   - Pulsar "Continuar al pago".
   - Mostrar el total y el QR CoDi real creado con Pey (`POST /codi/qr`).
3. **Pagar (45s)**
   - Escanear/pagar desde app bancaria con CoDi.
4. **Confirmación y entrega (35s)**
   - Pey envía webhook a `/api/webhooks/pey`
   - La orden cambia a **pagada**
   - Se genera ticket `XEL-XXXXX`
   - Abrir `/kitchen.html`; cocina avanza (preparación/listo/entregado) y cliente ve el cambio en seguimiento
5. **Cierre técnico (15s)**
   - Firma Standard Webhooks obligatoria (`PEY_WEBHOOK_SECRET`)
   - Idempotencia por `transactionId` (no duplica cumplimiento)
   - Validación de monto, límites de solicitudes y auditoría de eventos en SQLite

## Qué mostrar si falla el pago en vivo
- Abrir "Vista cliente" para mostrar tracking.
- Usar "Simular webhook (ensayo)" solo si `ALLOW_DEMO_SIMULATION=true` (aclarar que es ensayo local; la integración real ya está implementada).

## Checklist antes de grabar
- [ ] `PEY_API_KEY` configurada
- [ ] Webhook público configurado en portal Pey
- [ ] `PEY_WEBHOOK_SECRET` configurado
- [ ] Monto pequeño ($0.01-$1.00)
- [ ] URL pública funcionando

El menú público `/menu.html` usa el backend real. No uses la simulación local para representar un pago real; si el pago no puede completarse en vivo, explica la incidencia y vuelve a grabar cuando el flujo esté disponible.
