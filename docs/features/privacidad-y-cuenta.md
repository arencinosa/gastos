# Privacidad y cuenta

[← Volver al README](../../README.md)

Con cuenta, todo el contenido (importes, monedas, comercios, categorías, lugares, notas, eventos y fotos) se
**cifra en el dispositivo** con XChaCha20-Poly1305 antes de subirse. El servidor solo ve metadatos: id,
propietario, grupo y marcas de tiempo. Ni quien administra Supabase puede leer los gastos.

## Contraseña y clave de la cuenta

- La contraseña se procesa con **scrypt** en el dispositivo. A Supabase Auth solo llega una contraseña de acceso
  derivada, de la que no se puede obtener la clave de cifrado.
- La clave de la cuenta es aleatoria y se guarda en Supabase cifrada dos veces: con la contraseña y con un
  **código de recuperación** que se muestra una sola vez al crear la cuenta. Guárdalo.
- En cada dispositivo, la clave se guarda en el Keychain/Keystore (móvil) o en el almacenamiento del navegador
  (web). Los datos locales no se cifran aparte del cifrado del propio sistema.
- Cada usuario tiene también un par de claves **X25519** para recibir las claves de los [grupos](grupos.md).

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
- Migraciones: `20261212010000_e2ee.sql`, `20261213000000_photos.sql`
