# Privacidad y cuenta

[← Volver al README](../../README.md)

Con cuenta, todo el contenido (importes, monedas, comercios, categorías, lugares, notas, eventos y fotos) se
**cifra en el dispositivo** con XChaCha20-Poly1305 antes de subirse. El servidor solo ve metadatos: id,
propietario, grupo y marcas de tiempo. Ni quien administra Supabase puede leer los gastos.

## Contraseña y clave de la cuenta

- La contraseña se procesa con **scrypt** en el dispositivo. A Supabase Auth solo llega una contraseña de acceso
  derivada, de la que no se puede obtener la clave de cifrado.
- En el móvil, scrypt se calcula en una WebView oculta y sin acceso a la red, porque el motor de JavaScript de la
  app (Hermes) tardaba un minuto o más; así tarda menos de un segundo. El resultado es el mismo, así que las
  cuentas existentes no cambian. Si la WebView no responde, se calcula como antes.
- La clave de la cuenta es aleatoria y se guarda en Supabase cifrada dos veces: con la contraseña y con un
  **código de recuperación** que se muestra una sola vez al crear la cuenta. Guárdalo.
- En cada dispositivo, la clave se guarda en el Keychain/Keystore (móvil) o en el almacenamiento del navegador
  (web). Los datos locales no se cifran aparte del cifrado del propio sistema.
- Cada usuario tiene también un par de claves **X25519** para recibir las claves de los [grupos](grupos.md).

## Bloqueo con huella o Face ID

En Ajustes → **Bloqueo de la app** se puede pedir la huella, el rostro (Face ID) o el código del dispositivo al
abrir la app. Es opcional y propio de cada dispositivo (no se sincroniza); solo existe en Android e iOS, no en la
web.

- Antes de activarlo se pide una vez, para comprobar que funciona.
- Se vuelve a pedir al regresar a la app tras el tiempo elegido fuera de ella: al momento, tras 1 minuto (por
  defecto) o tras 5 minutos.
- Si la huella o el rostro fallan varias veces, el sistema deja usar el PIN o código del dispositivo, así que
  nadie se queda fuera. Si el dispositivo deja de tener cualquier bloqueo de pantalla, el bloqueo de la app se
  desactiva solo, porque ya no protegería nada.
- Mientras la app no está en primer plano se tapa su contenido, para que no se vean los gastos al cambiar de app.
- La pantalla de bloqueo va por encima de la app, sin cerrarla: lo que se estaba haciendo (por ejemplo, un gasto a
  medias mientras se elige la foto del recibo) sigue ahí al desbloquear.
- Es una barrera para quien tenga el móvil en la mano; no cambia el cifrado de los datos.

### Entrar con huella sin escribir la contraseña

Con cuenta, la app solo pide la contraseña tras **Cerrar sesión** (o si el dispositivo pierde la clave). Para no
tener que escribirla, se puede activar **Entrar con la huella / Face ID**: en Ajustes (confirmando la contraseña una
vez) o marcando «Entrar con … la próxima vez» al iniciar sesión. Desde entonces, la pantalla de acceso muestra el
botón «Entrar con …» con el correo guardado.

- No se guarda la contraseña, sino la clave que se deriva de ella (con scrypt), en el Keychain/Keystore con
  `requireAuthentication`: el sistema solo la entrega tras pasar la huella o el rostro (aquí no vale el PIN).
- Se conserva al cerrar sesión, que es justo cuando hace falta. Se borra al desactivarlo en Ajustes.
- Si se añade o quita una huella en el sistema, el sistema invalida lo guardado; y si cambia la contraseña, deja de
  servir. En ambos casos la app lo borra y pide entrar una vez con la contraseña para volver a activarlo.
- Solo en Android e iOS, y solo con huella o rostro configurados.

## Confirmar la cuenta

Al crear la cuenta llega un correo con un enlace para confirmarla. Si caduca o no llega, **Reenviar correo de
confirmación**, en la pantalla de entrada, envía otro; solo sirve el más reciente. Por seguridad, la app no dice si ese
correo tiene cuenta o si ya estaba confirmada, y entre dos envíos hay que esperar un poco.

En el móvil, el enlace vuelve a la app, que avisa de que la cuenta está confirmada (en Supabase tiene que estar permitida
la dirección `gastos://**`, ver README). Cada enlace sirve una sola vez, y a veces lo abre antes el propio correo al
revisarlo o al mostrar una vista previa: la cuenta queda confirmada, pero al tocarlo sale como usado. Por eso el aviso
propone probar a entrar antes de pedir otro.

## Recuperar la cuenta

Si se olvida la contraseña, el enlace de restablecimiento pide el código de recuperación. **Sin contraseña ni
código, los datos no se pueden recuperar.** Si la cuenta nunca llegó a entrar (por ejemplo, porque el correo no
estaba confirmado), aún no tiene datos ni código: el campo se deja vacío y basta con la contraseña nueva.

## Seguridad del servidor

Las tablas tienen políticas de seguridad por fila (RLS): cada usuario solo puede leer y escribir lo suyo y lo de
sus grupos. Las fotos van a un almacenamiento privado, ya cifradas.

## Limitaciones conocidas

- Cambiar el correo de la cuenta exige volver a cifrar la clave y aún no está soportado.
- Como el servidor no puede leer los datos, los balances, avisos y análisis se calculan en el dispositivo.

## Código

- `src/lib/crypto.ts` (derivación, cifrado, código de recuperación), `src/lib/keystore.ts`, `src/lib/keyring.ts`
- Pantallas de acceso: `src/components/AuthScreens.tsx`
- Bloqueo con huella o Face ID: `src/lib/appLock.ts`, `src/lib/biometric.ts`, `src/components/LockScreen.tsx`, `src/lib/bioLogin.ts`
- Migraciones: `20261212010000_e2ee.sql`, `20261213000000_photos.sql`
