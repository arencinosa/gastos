# Gastos

App para registrar los gastos del día a día y de los viajes, en Android, iOS y web, con el mismo código
(Expo + TypeScript) y Supabase como backend (Postgres, Auth).

## Fase 1: qué incluye

- **Registro rápido**: importe, moneda, categoría, comercio (con autocompletado y categoría aprendida por comercio),
  fecha, evento, lugar y nota. Reembolsos como importes negativos.
- **Ubicación automática**: país y ciudad desde el GPS, editables.
- **Varias monedas**: cada gasto guarda la moneda original y su conversión a la moneda principal (CAD por defecto)
  con el tipo de cambio de la fecha del gasto ([Frankfurter](https://frankfurter.dev), datos del BCE). Si no hay
  conexión, la conversión se completa al recuperarla. El tipo de cambio se puede corregir a mano.
- **Categorías** predefinidas y editables (nombre, icono, color, orden, archivar).
- **Eventos / viajes** con fecha de inicio y fin. Cada gasto se asigna de forma explícita, así entran reservas
  previas y pagos posteriores; la app sugiere el evento cuando la fecha cae dentro del viaje. Cada evento muestra
  el gasto antes, durante y después, por categoría y por ciudad.
- **Balances** por día, mes, evento, categoría, país, ciudad y comercio, filtrables por periodo, evento y categoría.
- **Sin conexión**: todo se guarda primero en el dispositivo y se sincroniza con Supabase al haber conexión.
- **Exportar a CSV** (todo o un evento), compatible con Excel.

El modelo de datos ya incluye usuarios, grupos y miembros, `paid_by` y `group_id` en gastos y eventos, para que
la fase 2 (gastos compartidos) se añada sin migrar datos.

## Puesta en marcha

```bash
npm install
cp .env.example .env   # opcional: otro proyecto de Supabase o modo local
npm run web            # o: npx expo start  (y abrir en Expo Go / emulador)
```

### Configurar Supabase

1. Crea un proyecto en [supabase.com](https://supabase.com/dashboard).
2. En **SQL Editor**, pega y ejecuta `supabase/migrations/20261212000000_init.sql`
   (o, con la CLI de Supabase: `supabase link` y `supabase db push`).
3. La URL y la clave *publishable* del proyecto ya están en `src/lib/supabase.ts`. Para otro proyecto, ponlas
   en `.env` (ver `.env.example`).
4. En **Authentication → URL Configuration**, añade la URL donde publiques la web.
5. Opcional: en **Authentication → Providers → Email** puedes desactivar la confirmación por correo si solo la
   usarás tú.

Nunca pongas la clave `service_role` en la app.

## Distribución (sin tiendas)

- **Web**: `npm run build:web` genera `dist/`, un sitio estático que se puede publicar gratis en Netlify,
  Vercel o Cloudflare Pages (configurando la redirección de todas las rutas a `index.html`). Las variables
  `EXPO_PUBLIC_*` se incluyen al compilar. En iPhone se usa la web ("Añadir a pantalla de inicio").
- **APK de Android**: `npx eas-cli@latest build -p android --profile preview` (requiere una cuenta gratuita de
  Expo). Al terminar, EAS da un enlace para descargar e instalar el APK.

## Desarrollo

```bash
npm run typecheck
npm run lint
npm test          # pruebas de balances, CSV, fechas, monedas y sincronización
```

### Estructura

- `src/app/`: pantallas (Expo Router). Pestañas: Gastos, Eventos, Balances, Ajustes.
- `src/lib/store.ts`: base de datos local (persistida en AsyncStorage / localStorage) con cola de cambios.
- `src/lib/sync.ts`: subida de cambios pendientes y descarga incremental por `synced_at`; gana la edición más
  reciente (`updated_at`). Los borrados son lógicos (`deleted_at`) para que también se sincronicen.
- `src/lib/balances.ts`, `csv.ts`, `events.ts`, `money.ts`: lógica pura, con pruebas en `src/lib/__tests__/`.
- `supabase/migrations/`: esquema, triggers y políticas de seguridad por fila (cada usuario ve lo suyo y lo de
  sus grupos).
