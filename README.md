# Gastos

App para registrar los gastos del día a día y de los viajes, en Android, iOS y web, con el mismo código
(Expo + TypeScript) y Supabase como backend (Postgres, Auth).

## Fase 1: qué incluye

- **Registro rápido**: nombre del gasto (lo principal en las listas, con autocompletado), importe, moneda
  (selector con banderas), categoría, comercio (con autocompletado y categoría aprendida por comercio),
  fecha, evento, lugar y nota. Reembolsos como importes negativos.
- **Ubicación automática**: país y ciudad desde el GPS, editables.
- **Varias monedas**: cada gasto guarda la moneda original y su conversión a la moneda principal (CAD por defecto)
  con el tipo de cambio de la fecha del gasto ([Frankfurter](https://frankfurter.dev), datos del BCE). Si no hay
  conexión, la conversión se completa al recuperarla. El tipo de cambio se puede corregir a mano.
- **Categorías** predefinidas con íconos (restaurantes, cafés, bebidas, mercado, shopping, transporte, vuelos,
  alojamiento, turismo, actividades, entretenimiento, lavandería, cargos e impuestos, tasa de cambio, otros) y
  de **ingresos** (salario, regalo, otros), que no cuentan como gasto. Todas editables.
- **Selectores**: calendario del sistema para fechas y horas, búsqueda de lugares (OpenStreetMap) o ubicación
  actual.
- **Eventos / viajes** con ícono, foto (cifrada), lugares (países, regiones y ciudades, con sugerencias a partir
  de los gastos), resumen de duración y moneda principal propia: se propone al añadir gastos y el total del
  evento se calcula en ella. Fecha de inicio y fin. Cada gasto se asigna de forma explícita, así entran reservas
  previas y pagos posteriores; la app sugiere el evento cuando la fecha cae dentro del viaje. Cada evento muestra
  el gasto antes, durante y después, por categoría y por ciudad.
- **Balances** por día, mes, evento, categoría, país, ciudad y comercio, filtrables por periodo, evento y categoría.
- **Sin conexión**: todo se guarda primero en el dispositivo y se sincroniza con Supabase al haber conexión.
- **Exportar a CSV** (todo o un evento), compatible con Excel.

## Fase 2: gastos compartidos

- **Grupos** (familia, viaje con amigos) en la pestaña Grupos, con su propia moneda para las deudas.
- **Invitación por código o enlace**, que se comparte por correo, WhatsApp, etc. Caduca a los 14 días y se puede
  anular. Quien la recibe pega el código en Grupos › Unirme (o abre el enlace).
- **Eventos compartidos**: un evento puede pertenecer a un grupo; sus gastos nuevos se reparten en ese grupo.
- En cada gasto compartido: **quién pagó** y **reparto** a partes iguales, por porcentaje o por importes exactos.
- **Saldos del grupo**: cuánto pagó cada uno, cuánto le corresponde, quién debe a quién y el **mínimo de
  transferencias** para saldar. Cada transferencia se puede **marcar como pagada** (y borrar si fue un error).
- **Totales separados**: Inicio y Balances muestran por defecto tus gastos personales más tu parte de los
  compartidos; en Balances se puede ver también el total de cada grupo. El CSV añade grupo, quién pagó y tu parte.
- **Cifrado**: el nombre del grupo, sus eventos, gastos y fotos se cifran con una clave del grupo que se crea en el
  dispositivo. Cada miembro guarda su copia cifrada con su propia clave de cuenta; la invitación guarda otra copia
  cifrada con una clave derivada del código, y el servidor solo conoce un resumen del código para encontrarla.
  Lo único en claro es el nombre que eliges en Ajustes para que te reconozcan los demás miembros.
- Requiere ejecutar la migración `20261214000000_groups.sql`.
- Limitaciones: al quitar a alguien de un grupo, sus copias locales ya descargadas no se pueden borrar a distancia
  y la clave del grupo no se rota. Las categorías y comercios siguen siendo personales: en los gastos compartidos
  se guarda una copia del nombre para que los demás los vean.

## Fase 3: límites y avisos

- **Límite por evento**, en la moneda del evento (al crearlo o editarlo, o con «Poner límite»). Cuenta todo lo del
  evento, también reservas previas y pagos posteriores.
- **Límite diario automático**: a lo que queda tras las reservas, los pagos fuera de las fechas y los gastos
  excluidos del promedio se le llama «día a día», y se reparte por igual entre los días del evento. Los gastos
  repartidos en varios días cuentan su parte en cada día.
- **Ajuste por día**: en «Por día › Ajustar límites» se cambia el límite de cualquier día; los demás se reparten lo
  que quede. Cada día puede volver al reparto automático.
- **Ritmo**: mientras el viaje está en curso, cuánto se puede gastar cada día que queda para no pasarse del total.
- **Avisos** al llegar al 80 % y al 100 % del límite del evento y del de hoy: notificación del sistema en el móvil
  (expo-notifications, funciona en Expo Go) y del navegador en la web, una sola vez por nivel. En Inicio, una
  tarjeta muestra el progreso de los viajes en curso. Se pueden desactivar en Ajustes.
- Como los datos están cifrados, los avisos se calculan en cada dispositivo: llegan cuando la app está abierta o
  se abre (también por cambios sincronizados de otros miembros del grupo). En un evento compartido, el límite es
  del grupo y cuenta el total del evento.
- No necesita migración: el límite viaja cifrado dentro del evento.

## Fase 4: captura de recibos

- **Escanear un recibo** al crear un gasto (o con el botón 📷 de la lista): cámara, galería, o «PDF o correo». La
  app lee el importe, la moneda, la fecha y hora, el comercio, la ciudad y el país, y sugiere la categoría. Los
  datos se rellenan en el formulario y tú los revisas antes de guardar.
- **Lectura en el dispositivo (por defecto, gratis y privada)**: el texto de la foto se saca con OCR
  ([Tesseract](https://github.com/naptha/tesseract.js), inglés, francés y español) y el de los PDF con
  [pdf.js](https://mozilla.github.io/pdf.js/) (si el PDF es escaneado, también con OCR). Luego unas reglas buscan
  el total (la línea «Total», «Montant», «Importe»…, sin subtotales ni impuestos), la fecha en varios formatos, la
  hora, el comercio (primeras líneas que no son dirección ni teléfono; en correos, el remitente), la moneda y el
  país (códigos postales, TPS/TVQ, símbolos), y adivinan la categoría por palabras clave. En el móvil corre en una
  WebView oculta, así que funciona en Expo Go; en la web, en un iframe oculto. La primera vez descarga el lector
  y los idiomas de jsDelivr (unos 6 MB) y después funciona sin conexión. El recibo no sale del dispositivo.
- **Con Claude (opcional)**: en Ajustes › Lectura de recibos se puede cambiar a Claude, más preciso con fotos
  difíciles y que sugiere también el nombre. Usa una clave de API propia de Anthropic
  ([console.anthropic.com](https://console.anthropic.com/settings/keys)) y el modelo elegido (Opus 5.5 o Haiku
  5.5). La llamada va directa del dispositivo a Anthropic; el servidor de la app nunca ve el recibo. La clave se
  sincroniza cifrada entre tus dispositivos.
- **Recibos por correo**: se guarda el correo como `.eml` (o el PDF del recibo) y se elige con «PDF o correo». La
  app extrae el texto, el remitente, el asunto, la fecha y los PDF adjuntos, y los lee igual que un recibo. El
  asunto va a la nota.
- **El recibo se guarda con el gasto** (foto, PDF o texto del correo), cifrado con la misma clave que el gasto (la
  del grupo si es compartido) en el almacenamiento de fotos. Se ve con «Ver recibo»; en la lista, los gastos con
  recibo llevan 🧾. Sin conexión se guarda en el dispositivo y se sube al sincronizar.
- **Comercios normalizados**: «MERCADONA 1234» pasa a «Mercadona», y si ya tienes un comercio equivalente se usa el
  tuyo, con su categoría.
- **Duplicados**: al crear un gasto (o al escanear), si hay otro con el mismo importe y moneda, fecha cercana y el
  mismo comercio, se avisa con un enlace al existente.
- En un gasto ya guardado, escanear el recibo solo lo adjunta y completa lo que faltaba (comercio, categoría,
  nombre), sin tocar el importe ni la fecha.
- No necesita migración: los campos nuevos viajan cifrados dentro del gasto y el recibo usa el almacenamiento de
  fotos de la fase 1.

## Privacidad: cifrado de extremo a extremo

Con cuenta, todo el contenido (importes, monedas, comercios, categorías, lugares, notas, viajes) se cifra en el
dispositivo con XChaCha20-Poly1305 antes de subirse. El servidor solo ve metadatos: id, propietario, grupo y
marcas de tiempo. Ni quien administra Supabase puede leer los gastos.

- La contraseña se procesa con scrypt en el dispositivo. A Supabase Auth solo llega una contraseña de acceso
  derivada, de la que no se puede obtener la clave de cifrado.
- La clave de la cuenta es aleatoria y se guarda en Supabase cifrada dos veces: con la contraseña y con un
  **código de recuperación** que se muestra una sola vez al crear la cuenta.
- Si se olvida la contraseña, el enlace de restablecimiento pide el código de recuperación. Sin contraseña ni
  código, los datos no se pueden recuperar.
- En cada dispositivo la clave se guarda en el Keychain/Keystore (móvil) o en el almacenamiento del navegador
  (web). Los datos locales del dispositivo no están cifrados aparte del cifrado del propio sistema.
- Cada usuario tiene también un par de claves X25519 para recibir las claves de los grupos compartidos (fase 2).
- Limitaciones conocidas: cambiar el correo de la cuenta exige volver a cifrar la clave (aún no está soportado).
  Los balances se calculan en el dispositivo, así que los avisos de límites y anomalías (fases 3 y 6) también se
  calcularán en el dispositivo.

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
2. En **SQL Editor**, ejecuta en orden los archivos de `supabase/migrations/`:
   `20261212000000_init.sql`, `20261212010000_e2ee.sql`, `20261213000000_photos.sql`,
   `20261213010000_prefs.sql` y `20261213020000_realtime.sql` (o, con la CLI de
   Supabase: `supabase link` y `supabase db push`). El segundo borra los datos sin cifrar que hubiera en las
   tablas de gastos; el tercero crea el almacenamiento privado de fotos cifradas.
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
npm test          # pruebas de balances, CSV, fechas, monedas, cifrado y sincronización
```

### Estructura

- `src/app/`: pantallas (Expo Router). Pestañas: Gastos, Eventos, Balances, Ajustes.
- `src/lib/store.ts`: base de datos local (persistida en AsyncStorage / localStorage) con cola de cambios.
- `src/lib/sync.ts`: subida de cambios pendientes y descarga incremental por `synced_at`; gana la edición más
  reciente (`updated_at`). Los borrados son lógicos (`deleted_at`) para que también se sincronicen.
- `src/lib/balances.ts`, `csv.ts`, `events.ts`, `money.ts`: lógica pura, con pruebas en `src/lib/__tests__/`.
- `src/lib/crypto.ts`: derivación de claves, cifrado y código de recuperación.
- `supabase/migrations/`: esquema, triggers y políticas de seguridad por fila (cada usuario ve lo suyo y lo de
  sus grupos).
