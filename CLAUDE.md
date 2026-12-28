# Notas para trabajar en gastos

## Migraciones de Supabase (`supabase/migrations/`)

Varias ramas avanzan a la vez, y las previas web de todas ellas (`gastos-<rama>.mi-casita.ca`) comparten un
mismo proyecto de Supabase de pruebas, que aplica solo las migraciones de cada rama al construirla. Supabase
identifica cada migración únicamente por su versión (los 14 dígitos del nombre). Por eso:

- **Crea cada migración con `npm run migracion -- <nombre>`.** Le pone una versión posterior a la hora actual y
  a la última de `main`. No escribas la versión a mano.
- **Antes de abrir el PR, y cada vez que fusiones `main` en tu rama:** `git fetch origin main && node
  scripts/migraciones.mjs comprobar --base origin/main`. Si tu migración ya no va la última, renómbrala con
  `git mv` a una versión posterior (y actualiza las menciones en `docs/`). La CI lo comprueba en cada PR.
- **Nunca cambies, renombres ni borres una migración que ya está en `main`:** haz otra.
- **En una rama, solo añadir:** tablas, columnas que admiten `NULL` o tienen `DEFAULT`, índices, funciones y
  políticas nuevas. Borrar o renombrar tablas o columnas, o volver obligatoria una columna, va en una migración
  posterior, cuando ya no queda código en `main` que lo use (ampliar → cambiar el código → recortar). Así una
  rama no rompe las previas de las demás.
- **Que se pueda repetir sin error cuando sea fácil:** `create table if not exists`, `create index if not
  exists`, `create or replace function`, `drop policy if exists …` antes de `create policy`.
- Las migraciones llegan a producción solo desde `main` (README → Antes de publicar).

## APK: compilar solo cuando hace falta

Compilar un APK gasta del cupo de EAS (15 de Android al mes en el plan gratuito, con cola de hasta 90 min) o
cuelga la Lenovo (Gradle se come 6–8 GB). Por eso:

1. **Por defecto, no se compila.** Un cambio que solo toca JavaScript/TypeScript (pantallas, textos, lógica,
   estilos, `src/`, `assets/` que se cargan desde JS) **nunca** pide un APK nuevo:
   - para probarlo: la web de la previa de la rama, o `npx expo start` con el APK que ya está instalado;
   - para llevarlo a los APK instalados: EAS Update (README → Actualizaciones sin recompilar). **Solo al canal
     `preview`**; al de `production`, únicamente si te lo piden.
2. **Señales de que sí puede hacer falta** (y entonces se mira la huella, paso 3): dependencias con código
   nativo nuevas o actualizadas en `package.json` (`expo-*`, `react-native-*`, cualquiera con carpeta
   `android/` o `app.plugin.js`), `modules/`, `plugins`, permisos u opciones de `android` en `app.json`,
   `expo-build-properties`, el icono o la pantalla de arranque, y subir de versión el SDK de Expo.
   Cambiar `version` (la pone `app.config.js`) **no** cuenta.
   Ojo: **`.gitignore` sí cuenta para la huella**, aunque no sea nativo. Tocarlo deja a los APK ya instalados sin
   recibir actualizaciones: no lo cambies salvo que vaya junto con un APK nuevo (para ignorar algo mientras tanto,
   un `.gitignore` dentro de su carpeta).
3. **La huella nativa decide.** Antes de cualquier `eas build` (en la nube o `--local`):
   ```bash
   H=$(npx expo-updates fingerprint:generate --platform android | jq -r .hash)
   npx eas-cli@latest build:list --platform android --build-profile preview --status finished \
     --fingerprint-hash "$H" --limit 1 --json --non-interactive | jq -r '.[0] | "\(.id) \(.artifacts.buildUrl)"'
   ```
   - **Si sale un build:** ya existe un APK con la misma parte nativa. No compiles: usa ese (su enlace se
     instala desde el móvil, o con `adb install`) y publica lo de JavaScript con EAS Update.
   - **Si no sale nada:** di qué cambió en la parte nativa (`npx eas-cli@latest fingerprint:compare --build-id
     <id del último build preview> --environment preview --non-interactive`) y **pregunta antes de compilar**.
     Nunca lances una compilación sin que te lo confirmen.
4. **Dónde se compila: en la nube** (`npx eas-cli@latest build -p android --profile preview`), salvo que te
   pidan local. Así la firma es siempre la de EAS: un APK firmado con otra clave obliga a desinstalar la app y
   se pierden sus datos locales.
5. **Si te piden compilar en la Lenovo**, siempre `eas build --local` (nunca `npx expo run:android` para un
   APK que se va a instalar en un móvil de verdad) y con límites, para no colgarla:
   - `~/.gradle/gradle.properties` con `org.gradle.jvmargs=-Xmx3g -XX:MaxMetaspaceSize=1g`,
     `org.gradle.workers.max=2` y `org.gradle.daemon=false`;
   - `systemd-run --user --scope -p MemoryMax=6G -p MemorySwapMax=0 npx eas-cli@latest build -p android
     --profile preview --local --output builds/gastos-$H.apk`;
   - las compilaciones locales no aparecen en `build:list`: el nombre del APK lleva la huella, y antes de
     compilar en local mira también si ya existe `builds/gastos-$H.apk` (`builds/` no va a Git).
6. **Una compilación por huella:** si varias ramas comparten la misma parte nativa, todas usan el mismo APK.
   Nunca recompiles «por si acaso» ni para probar un cambio de JavaScript.
