# Gastos

Gastos es una app para registrar los gastos del día a día y de los viajes, solo o con otras personas. Funciona en
Android, iOS y web con el mismo código, y guarda los datos en Supabase cifrados de extremo a extremo: ni quien
administra el servidor puede leer los importes, los comercios o los lugares.

Está pensada para anotar un gasto en pocos segundos (incluso sin conexión), en cualquier moneda, y después ver en
qué se fue el dinero: por día, mes, viaje, categoría, país, ciudad o comercio.

### Principios

- **Registrar rápido.** Lo único obligatorio es el nombre y el importe. La app propone el resto: moneda, categoría
  aprendida por comercio, lugar desde el GPS y el evento cuando la fecha cae dentro de un viaje.
- **Primero el dispositivo.** Todo se guarda en local y se sincroniza cuando hay conexión. La app funciona igual
  sin cobertura, y también sin cuenta (modo local).
- **Privacidad por diseño.** El contenido se cifra en el dispositivo antes de subirse. El servidor solo ve
  metadatos (ids, propietario, grupo y marcas de tiempo).
- **Viajes y varias monedas como caso normal.** Cada gasto guarda su moneda original y la conversión con el tipo
  de cambio de su fecha; cada evento puede tener su propia moneda principal.
- **Compartir sin perder el control.** Los gastos compartidos viven en grupos con su propia clave; tus totales
  separan lo personal de lo compartido.
- **Gratis de mantener.** Sin tiendas de aplicaciones ni servicios de pago: web estática, APK de Android y el plan
  gratuito de Supabase.

### Tech stack y características técnicas

| Capa | Tecnología |
| --- | --- |
| App | [Expo](https://expo.dev) (SDK 58), React Native 0.88, React 19, TypeScript, [Expo Router](https://docs.expo.dev/router/introduction/) |
| Web | `react-native-web`, exportada como sitio estático de una sola página |
| Backend | [Supabase](https://supabase.com): Postgres con seguridad por fila (RLS), Auth, Storage y Realtime |
| Cifrado | [`@noble/ciphers`](https://github.com/paulmillr/noble-ciphers) (XChaCha20-Poly1305), [`@noble/hashes`](https://github.com/paulmillr/noble-hashes) (scrypt), [`@noble/curves`](https://github.com/paulmillr/noble-curves) (X25519) |
| Almacenamiento local | SQLite con `expo-sqlite`, una fila por registro (móvil) / localStorage (web); claves en Keychain/Keystore con `expo-secure-store` |
| Servicios externos | [Frankfurter](https://frankfurter.dev) (tipos de cambio del BCE), OpenStreetMap ([Nominatim](https://nominatim.org) y [Photon](https://photon.komoot.io) para lugares, [Overpass](https://overpass-api.de) para el comercio de un recibo), jsDelivr (Tesseract y pdf.js para leer recibos) |
| Calidad | Vitest, ESLint (`eslint-config-expo`), `tsc`, GitHub Actions |
| Distribución | `expo export` para la web, [EAS Build](https://docs.expo.dev/build/introduction/) para el APK |

- **Local primero con sincronización incremental**: base de datos local con cola de cambios; subida de lo
  pendiente y descarga por `synced_at`. Gana la edición más reciente (`updated_at`) y los borrados son lógicos
  (`deleted_at`). Supabase Realtime avisa de cambios de otros dispositivos o miembros para sincronizar al momento.
- **Cifrado de extremo a extremo**: clave de cuenta aleatoria, protegida por la contraseña (scrypt) y por un código
  de recuperación; claves de grupo repartidas con X25519. Bloqueo opcional de la app con huella o Face ID. Ver [Privacidad y cuenta](docs/features/privacidad-y-cuenta.md).
- **Cálculos en el dispositivo**: balances, repartos, saldos y análisis son lógica pura en `src/lib/`, con pruebas.
- **Esquema versionado** en `supabase/migrations/`, con políticas RLS: cada usuario ve lo suyo y lo de sus grupos.

## Funcionalidades

Cada funcionalidad tiene su propio documento:

| Funcionalidad | Resumen |
| --- | --- |
| [Registro de gastos](docs/features/registro-de-gastos.md) | Alta rápida con autocompletado, comercios, lugar automático, reembolsos, plantillas para gastos que se repiten, gastos repartidos en varios días y fuera del promedio, papelera para recuperar borrados |
| [Gastos recurrentes](docs/features/gastos-recurrentes.md) | Alquiler, suscripciones y cuotas que se anotan solos cada semana, mes o año, con pausa, fecha de fin y cambios a las próximas repeticiones |
| [Captura de recibos](docs/features/recibos.md) | Foto, PDF o correo leídos en el dispositivo, lotes de recibos escaneados a una carpeta o al correo, recibo cifrado junto al gasto, comercios normalizados y duplicados |
| [Varias monedas](docs/features/monedas.md) | Moneda original y conversión a la principal con el tipo de cambio de la fecha |
| [Etiquetas](docs/features/etiquetas.md) | Etiquetas libres como `#deducible`, para filtrar la lista, buscar y exportar |
| [Categorías](docs/features/categorias.md) | Categorías de gasto e ingreso con íconos, editables y aprendidas por comercio |
| [Lista de gastos](docs/features/lista-de-gastos.md) | Inicio con búsqueda, resumen, orden por fecha, grupo, evento, categoría o importe, datos visibles configurables (también los del grupo) y selección de varios gastos para pasarlos a un evento o grupo |
| [Eventos y viajes](docs/features/eventos.md) | Viajes con fechas, foto, lugares, moneda propia, tarjetas de resumen, análisis y búsqueda de gastos en sus fechas |
| [Límites y avisos](docs/features/limites-y-avisos.md) | Límite por evento con límite diario automático y ajustable, ritmo, presupuestos mensuales y anuales (total y por categoría) y avisos en umbrales configurables |
| [Proyección de gastos](docs/features/proyeccion.md) | Cuánto vas a gastar hasta fin de mes o en 3, 6 o 12 meses, según tus patrones semanal, mensual o anual |
| [Balances](docs/features/balances.md) | Resúmenes por día, semana, mes, evento, categoría, país, ciudad y comercio, con desglose, y tendencias («sueles gastar…») |
| [Informe mensual](docs/features/informe-mensual.md) | Resumen automático al empezar cada mes, histórico de todos los meses y envío por correo |
| [Objetivos de ahorro](docs/features/objetivos-de-ahorro.md) | Metas con fecha límite opcional, aportes y retiradas, progreso, cuánto apartar al mes y si vas al ritmo |
| [Grupos y gastos compartidos](docs/features/grupos.md) | Invitaciones, quién pagó, repartos, saldos, mínimo de transferencias y avisos de gastos nuevos |
| [Aspecto visual](docs/features/aspecto-visual.md) | Letra Inter, escala de tamaños y espacios, iconos de línea y categorías con su color |
| [Navegación](docs/features/navegacion.md) | Menú siempre a mano (barra lateral o abajo, con nombres o solo íconos) y flecha de volver también tras recargar |
| [Sincronización y modo sin conexión](docs/features/sincronizacion.md) | Local primero, avisos en tiempo real, modo sin cuenta |
| [Privacidad y cuenta](docs/features/privacidad-y-cuenta.md) | Cifrado de extremo a extremo, código de recuperación |
| [Exportar a CSV](docs/features/exportar-csv.md) | Todos los gastos o los de un evento, compatible con Excel |
| [Idiomas](docs/features/idiomas.md) | Español, inglés y francés: idioma del dispositivo o elegido, con fechas, importes y categorías traducidos |
| [Bancos y tarjetas](docs/features/bancos-y-tarjetas.md) | Importar extractos CSV/OFX de RBC, BNC, MBNA, CIBC, Desjardins, Scotiabank y Wealthsimple, conciliarlos con los gastos ya registrados y categorizarlos con reglas que aprenden |

En desarrollo, en pull requests abiertos (se documentarán aquí al fusionarse):
[límites por evento y avisos](https://github.com/arencinosa/gastos/pull/4) y
[lectura de recibos](https://github.com/arencinosa/gastos/pull/5).

## Desarrollo y pruebas

Requisitos: Node.js 22 (el mismo que usa CI) y npm. Para el móvil, la app Expo Go o un emulador de Android/iOS.

### Copia de trabajo

```bash
git clone https://github.com/arencinosa/gastos.git
cd gastos
npm install
npm run web          # abre la app en el navegador
# o: npx expo start  (y escanear el QR con Expo Go, o pulsar a / i para el emulador)
```

Sin `.env`, la app usa el proyecto de Supabase por defecto, definido en `src/lib/supabase.ts`.

### Usar un proyecto concreto de Supabase

Para desarrollar o probar sin tocar los datos reales, usa un proyecto propio (el plan gratuito sirve).

1. Crea el proyecto en [supabase.com/dashboard](https://supabase.com/dashboard) y copia la **Project URL** y la
   clave **publishable** (o *anon*) desde **Project Settings → API**.
2. Crea `.env` en la raíz de la copia de trabajo:

   ```bash
   cp .env.example .env
   ```

   ```dotenv
   EXPO_PUBLIC_SUPABASE_URL=https://<ref-del-proyecto>.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...
   # Opcional: web publicada, para que las invitaciones incluyan un enlace
   # EXPO_PUBLIC_WEB_URL=https://tu-web
   ```

   Con `EXPO_PUBLIC_SUPABASE_URL=off` la app funciona en modo local, sin backend. Las variables `EXPO_PUBLIC_*`
   se leen al arrancar o compilar: reinicia `expo start` tras cambiarlas (con `npx expo start -c` si no se
   aplican).
3. Aplica las migraciones de `supabase/migrations/` con la [CLI de Supabase](https://supabase.com/docs/guides/cli):

   ```bash
   npx supabase login
   npx supabase link --project-ref <ref-del-proyecto>
   npx supabase db push        # aplica en orden las migraciones pendientes
   ```

   Sin la CLI, ejecuta los archivos en orden de nombre en **SQL Editor**. Ojo: `20261212010000_e2ee.sql` borra los
   datos sin cifrar que hubiera en las tablas de gastos.
4. En **Authentication → URL Configuration**, para que funcionen los enlaces de correo:
   - **Redirect URLs**: añade `gastos://**` (abre la app en el móvil), `http://localhost:8081/**` (desarrollo) y la de la
     web publicada, si la hay.
   - **Site URL**: la web publicada o, si no hay, `gastos://`. Supabase la usa cuando la dirección de vuelta no está
     permitida; el valor inicial, `http://localhost:3000`, no abre nada en el móvil.
5. Para pruebas, desactiva la confirmación por correo en **Authentication → Sign In / Providers → Email →
   Confirm email**: así puedes crear cuentas de prueba con cualquier dirección y entrar al momento. Vuelve a
   activarla en un proyecto con usuarios reales.

Nunca pongas la clave `service_role` en la app ni en `.env`: las variables `EXPO_PUBLIC_*` acaban en el código
publicado.

Varias copias de trabajo pueden apuntar a proyectos distintos, cada una con su `.env` (está en `.gitignore`).
Para cambiar de proyecto en la misma copia, cierra sesión en la app **antes** de cambiar `.env`: al cerrar sesión
se suben los cambios pendientes al proyecto actual y se borran los datos locales del dispositivo.

### Comprobaciones

```bash
npm run typecheck    # TypeScript
npm run lint         # ESLint
npm test             # Vitest: balances, repartos, CSV, fechas, monedas, cifrado, grupos y sincronización
npx vitest           # pruebas en modo observación
npx vitest run src/lib/__tests__/crypto.test.ts   # un solo archivo
```

CI (`.github/workflows/ci.yml`) ejecuta en cada pull request y en `main`: `npm ci`, `typecheck`, `eslint src`,
`npm test` y `npm run build:web`.

### Probar grupos y sincronización

- Crea dos cuentas de prueba (con la confirmación por correo desactivada) y ábrelas en dos navegadores, o en una
  ventana normal y otra privada.
- Crea un grupo con una, comparte el código de invitación y únete con la otra desde **Grupos → Unirme**.
- Los cambios de una aparecen en la otra al momento gracias a Realtime; también puedes deslizar hacia abajo en la
  lista o pulsar **Ajustes → Sincronizar ahora**.

### Estructura

- `src/app/`: pantallas (Expo Router). Pestañas: Gastos, Eventos, Grupos, Balances y Ajustes.
- `src/components/`: componentes compartidos (selectores, hojas, editor de repartos, análisis).
- `src/lib/store.ts`: base de datos local con cola de cambios; `src/lib/rowStore.ts` la guarda en SQLite (móvil) o
  en el almacén clave-valor (web).
- `src/lib/sync.ts`: sincronización y cifrado de filas; `session.tsx`: sesión, claves y avisos en tiempo real.
- `src/lib/crypto.ts`, `keyring.ts`, `keystore.ts`: derivación de claves, cifrado y custodia de claves.
- `src/lib/balances.ts`, `splits.ts`, `spread.ts`, `events.ts`, `csv.ts`, `money.ts`…: lógica pura, con pruebas
  en `src/lib/__tests__/`.
- `supabase/migrations/`: esquema, triggers y políticas RLS.

## Puesta a punto: compilar y publicar

La app se distribuye sin tiendas: una web estática (que en iPhone se instala con "Añadir a pantalla de inicio") y
un APK de Android.

### Migraciones nuevas

Créalas con `npm run migracion -- <nombre>`, que les da una versión que no choca con la de otras ramas, y sigue
las reglas de [CLAUDE.md](CLAUDE.md): en una rama, solo añadir; nunca tocar una ya fusionada. La CI rechaza un PR
con versiones repetidas o anteriores a la última de `main`.

### Antes de publicar

1. Crea `.env` con el proyecto de Supabase de producción (o déjalo sin `.env` para usar el de
   `src/lib/supabase.ts`) y, si hay web publicada, `EXPO_PUBLIC_WEB_URL`.
2. Aplica en ese proyecto las migraciones nuevas (`npx supabase db push`) **antes** de publicar la versión que las
   necesita, y publica las funciones de `supabase/functions/` (`npx supabase functions deploy`). El envío del
   informe mensual por correo necesita además el secreto `RESEND_API_KEY` (ver
   [Informe mensual](docs/features/informe-mensual.md#puesta-en-marcha-del-envío-automático)).
3. Comprueba que la confirmación por correo esté activada y que la URL de la web esté en **Authentication → URL
   Configuration**.
4. No hace falta tocar la versión: `app.config.js` la pone con la fecha y hora de cada compilación, actualización o
   exportación web y el commit (`2026.12.19.2354.f64a938`, en UTC; `APP_VERSION` la fija a mano y `APP_COMMIT` da el commit si el servidor no trae `.git` ni lo dice en una variable conocida) y se ve en Ajustes → Acerca de.
5. Pasa las comprobaciones: `npm run typecheck && npm run lint && npm test`.

### Web

```bash
npm run build:web    # genera dist/ (expo export --platform web)
npx serve dist --single   # opcional: probarla en local
```

`dist/` se publica en cualquier alojamiento estático (Netlify, Vercel, Cloudflare Pages…), con la redirección de
todas las rutas a `index.html`. Por ejemplo:

```bash
npx netlify deploy --dir dist --prod
npx wrangler pages deploy dist --project-name gastos
```

Las variables `EXPO_PUBLIC_*` se incluyen al compilar: hay que volver a compilar tras cambiarlas.

### Android (APK)

Requiere una cuenta gratuita de [Expo](https://expo.dev). El proyecto de EAS ya está en `app.json`.

```bash
npx eas-cli@latest login
npx eas-cli@latest build -p android --profile preview      # APK de distribución interna
npx eas-cli@latest build -p android --profile production   # APK de producción
```

Para compilar en tu ordenador en lugar de en los servidores de EAS (sin esperar la cola), añade `--local`. Funciona
en macOS y Linux; en Windows, dentro de WSL2. Antes, comprueba que tienes todo lo necesario (Node, Java 17, SDK de
Android, sesión de Expo) con:

```bash
bash scripts/check-local-build.sh                                        # macOS, Linux o WSL
powershell -ExecutionPolicy Bypass -File scripts\check-local-build.ps1   # Windows
```

Al terminar, EAS da un enlace para descargar e instalar el APK. Las variables de `.env` locales no se suben a EAS:
defínelas como variables de entorno del proyecto en EAS (`npx eas-cli@latest env:create`) o en `eas.json`, o la
app usará el proyecto por defecto.

El APK se compila solo para `arm64-v8a` (todos los móviles Android actuales), con R8 y sin los recursos que no se
usan (`expo-build-properties` en `app.json`). Así pesa bastante menos y compila antes. Un móvil o emulador de 32 bits
o x86 no podrá instalarlo; para eso, añade su arquitectura a `buildArchs`.

#### Actualizaciones sin recompilar (EAS Update)

Los cambios que son solo de JavaScript (pantallas, textos, lógica) no necesitan un APK nuevo: se publican con
EAS Update. Al abrirse, la app busca si hay una actualización y, si la hay, la descarga y se recarga antes de
mostrarse, así que se abre ya al día (también un APK recién instalado que sea anterior a la actualización).
Mientras, muestra «Buscando actualizaciones…» o «Descargando la actualización…»; si tarda más de 3 segundos,
deja seguir esperando o entrar ya y aplicarla la próxima vez que se abra. Sin conexión entra directamente. Solo hace
falta un APK nuevo cuando cambia la parte nativa (ver abajo).

```bash
npx eas-cli@latest update --channel preview --environment preview --message "Qué cambia"
npx eas-cli@latest update --channel production --environment production --message "Qué cambia"
```

Cada APK solo recibe las actualizaciones del canal de su perfil (`preview` o `production`) y de su misma versión
nativa (`runtimeVersion` con la política `fingerprint`). Si cambias librerías nativas, permisos o plugins de
`app.json`, la huella cambia: hay que compilar e instalar un APK nuevo, y las actualizaciones anteriores no le
llegan. El primer APK con EAS Update hay que instalarlo a mano.

### iOS

No hay build de iOS: en iPhone se usa la web. Generarla exige una cuenta de Apple Developer
(`npx eas-cli@latest build -p ios`).
