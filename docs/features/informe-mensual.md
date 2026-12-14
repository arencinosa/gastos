# Informe mensual

[← Volver al README](../../README.md)

Al empezar cada mes, la app ofrece un **resumen del mes anterior**: cuánto gastaste, en qué y cómo se compara con el
mes previo. Cuenta tus gastos personales y **tu parte** de los compartidos, igual que el resumen de la página de
gastos.

## Cuándo aparece

- La primera vez que se abre la app en un mes nuevo, si el mes anterior tuvo gastos.
- Llega como notificación (canal de Android «Informe mensual») o, sin permiso, como aviso dentro de la app. Al
  tocarlo se abre el informe.
- Se ofrece **una vez por mes**, aunque uses varios dispositivos: el último mes ofrecido se guarda en las
  preferencias cifradas y se une entre dispositivos (gana el más reciente).
- Con cuenta, espera a terminar la primera sincronización, para no ofrecerlo con datos a medias.
- Se desactiva en **Ajustes → Informe mensual** (por dispositivo).

## Qué incluye

- Gastado y número de gastos, promedio diario y variación frente al mes anterior; ingresos, si los hay.
- Análisis por categoría, comercio, evento, semana y país, con desglose al tocar cada fila.
- El gasto más grande del mes.
- Flechas ‹ › para pasar a otros meses.

## Histórico

**Balances → Informes mensuales** (o **Ajustes → Ver todos los informes**) lista todos los meses con gastos,
agrupados por año, con su total y la variación frente al mes anterior. Los informes se calculan al momento con los
datos del dispositivo: siempre están al día aunque edites gastos antiguos, y no ocupan espacio aparte.

## Por correo

- **Automático**: con cuenta, la app envía el informe del mes anterior al correo de la cuenta, una vez al mes
  (**Ajustes → Informe mensual → Enviarlo también por correo**, activado por defecto). Como el servidor no puede leer
  los gastos, el texto se redacta en el dispositivo y se pasa ya escrito a la función `send-report` de Supabase,
  que lo envía con [Resend](https://resend.com) y no lo guarda. Solo envía al correo de quien llama y una vez por
  usuario y mes (tabla `report_emails`), aunque lo pidan varios dispositivos. Si falla, se reintenta al volver a
  abrir la app.
- **A mano**: el botón **✉️ Enviar por correo** del informe abre tu app de correo con el informe ya escrito, para
  enviarlo a quien quieras. Este no pasa por el servidor.

### Puesta en marcha del envío automático

1. Crea una cuenta en [resend.com](https://resend.com) y una clave en **API Keys**. Sin dominio propio, Resend solo
   entrega al correo con el que creaste la cuenta; para enviar a otras direcciones, verifica un dominio en
   **Domains**.
2. Aplica la migración y publica la función:

   ```bash
   npx supabase db push
   npx supabase functions deploy send-report
   npx supabase secrets set RESEND_API_KEY=re_...
   # opcional, con dominio verificado:
   npx supabase secrets set REPORT_FROM="Gastos <informes@tu-dominio.com>"
   ```

Mientras no esté configurada, la app no muestra ningún error: el informe sigue apareciendo en la app y el correo se
reintenta en la siguiente apertura.

## Código

- Pantallas: `src/app/report.tsx` (un mes), `src/app/reports.tsx` (histórico)
- Lógica: `src/lib/monthlyReport.ts` (cálculo, texto e histórico), `src/lib/reportWatch.ts` (cuándo avisar y envío)
- Servidor: `supabase/functions/send-report/index.ts`, `supabase/migrations/20261216000000_report_emails.sql`
