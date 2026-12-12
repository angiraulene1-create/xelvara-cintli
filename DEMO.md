# Guion de demo (3 minutos) · TacoFlow CoDi

## Mensaje clave (10s)
"En un puesto de comida, cobrar y confirmar pagos manualmente causa filas y errores. TacoFlow CoDi cobra con Pey y confirma automáticamente por webhook."

## Flujo en vivo
1. **Crear orden (20s)**
   - Cliente: Ana
   - Pedido: 2 tacos al pastor + agua
   - Monto: $1.00 MXN (recomendado para demo real rápida)
2. **Generar cobro (25s)**
   - Clic en "Generar QR CoDi" (API real de Pey: `POST /codi/qr`)
   - Mostrar QR en pantalla.
3. **Pagar (45s)**
   - Escanear/pagar desde app bancaria con CoDi.
4. **Confirmación automática (35s)**
   - Pey envía webhook a `/api/webhooks/pey`
   - La orden cambia a **pagada**
   - Se genera ticket `TACO-XXXXX`
   - Cocina avanza (prep/ready/entregado)
5. **Cierre técnico (15s)**
   - Firma Standard Webhooks (cuando `PEY_WEBHOOK_SECRET` está configurado)
   - Idempotencia por `transactionId` (no duplica cumplimiento)
   - SQLite con auditoría de eventos

## Qué mostrar si falla el pago en vivo
- Abrir "Vista cliente" para mostrar tracking.
- Usar "Simular webhook (ensayo)" solo si `ALLOW_DEMO_SIMULATION=true` (aclarar que es ensayo local; la integración real ya está implementada).

## Checklist antes de grabar
- [ ] `PEY_API_KEY` configurada
- [ ] Webhook público configurado en portal Pey
- [ ] `PEY_WEBHOOK_SECRET` configurado
- [ ] Monto pequeño ($0.01-$1.00)
- [ ] URL pública funcionando
