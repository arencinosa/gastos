#!/usr/bin/env node
// Migraciones de Supabase (supabase/migrations/): crear una con la versión correcta y comprobar que no chocan.
//
//   npm run migracion -- <nombre>                crea supabase/migrations/<versión>_<nombre>.sql
//   npm run migraciones:comprobar                nombres válidos y sin versiones repetidas
//   node scripts/migraciones.mjs comprobar --base origin/main
//                                                además: las nuevas van después de la última de main, y
//                                                ninguna de main se ha cambiado de nombre ni borrado
//
// Supabase identifica cada migración solo por su versión (los 14 dígitos del principio), no por el nombre del
// archivo: dos ramas con la misma versión hacen que una de las dos se dé por aplicada sin aplicarse.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'supabase/migrations';
const PATRON = /^(\d{14})_([a-z0-9_]+)\.sql$/;

const version = (f) => f.slice(0, 14);
const sello = (fecha) => fecha.toISOString().replace(/\D/g, '').slice(0, 14);

function locales() {
  return readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();
}

function deRef(ref, { callado = false } = {}) {
  try {
    return execFileSync('git', ['ls-tree', '--name-only', `${ref}:${DIR}`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .split('\n')
      .filter((f) => f.endsWith('.sql'))
      .sort();
  } catch {
    if (callado) return null;
    console.error(`No encuentro ${ref}. Tráelo antes: git fetch origin main`);
    process.exit(2);
  }
}

// Un minuto después de una versión AAAAMMDDhhmmss
function siguiente(v) {
  const d = Date.UTC(+v.slice(0, 4), +v.slice(4, 6) - 1, +v.slice(6, 8), +v.slice(8, 10), +v.slice(10, 12), +v.slice(12, 14));
  return sello(new Date(d + 60_000));
}

function nueva(nombreLibre) {
  const nombre = (nombreLibre ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!nombre) {
    console.error('Uso: npm run migracion -- <nombre>   (por ejemplo: objetivos_de_ahorro)');
    process.exit(2);
  }
  // Después de la hora actual, de las de esta rama y de las de main (si se conoce)
  const todas = [...locales(), ...(deRef('origin/main', { callado: true }) ?? [])].map(version).sort();
  const ultima = todas.at(-1);
  let v = sello(new Date());
  if (ultima && v <= ultima) v = siguiente(ultima);
  const archivo = join(DIR, `${v}_${nombre}.sql`);
  if (existsSync(archivo)) {
    console.error(`Ya existe ${archivo}`);
    process.exit(1);
  }
  writeFileSync(
    archivo,
    `-- ${nombre.replace(/_/g, ' ')}\n` +
      '-- Solo añadir (tablas, columnas con NULL o DEFAULT, índices, políticas); que se pueda repetir si es fácil.\n\n',
  );
  console.log(archivo);
}

function comprobar(base) {
  const errores = [];
  const aqui = locales();
  for (const f of aqui) {
    if (!PATRON.test(f)) errores.push(`${f}: el nombre debe ser AAAAMMDDhhmmss_nombre_en_minusculas.sql`);
  }
  const porVersion = new Map();
  for (const f of aqui) porVersion.set(version(f), [...(porVersion.get(version(f)) ?? []), f]);
  for (const [v, fs] of porVersion) {
    if (fs.length > 1) errores.push(`versión ${v} repetida: ${fs.join(', ')}`);
  }
  if (base) {
    const deBase = deRef(base);
    const ultima = deBase.map(version).sort().at(-1) ?? '';
    for (const f of deBase) {
      if (!aqui.includes(f)) errores.push(`${f} está en ${base} y aquí no: falta fusionar ${base} en esta rama, o se ha renombrado o borrado (una migración ya fusionada no se toca: se hace otra)`);
    }
    for (const f of aqui.filter((x) => !deBase.includes(x))) {
      if (version(f) <= ultima) {
        errores.push(
          `${f} va antes de la última de ${base} (${ultima}): renómbrala a una versión posterior ` +
            `(git mv; npm run migracion -- x te dice cuál toca)`,
        );
      }
    }
  }
  if (errores.length) {
    console.error(`✗ Migraciones:\n  - ${errores.join('\n  - ')}`);
    process.exit(1);
  }
  console.log(`✓ Migraciones en orden (${aqui.length}${base ? `, comparadas con ${base}` : ''})`);
}

const [orden, ...resto] = process.argv.slice(2);
if (orden === 'nueva') nueva(resto.join(' '));
else if (orden === 'comprobar') {
  const i = resto.indexOf('--base');
  comprobar(i >= 0 ? resto[i + 1] : undefined);
} else {
  console.error('Uso: node scripts/migraciones.mjs nueva <nombre> | comprobar [--base origin/main]');
  process.exit(2);
}
