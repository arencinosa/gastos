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
