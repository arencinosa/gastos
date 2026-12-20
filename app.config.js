// Configuración de Expo: toma app.json y le pone a la app una versión con la fecha y hora (UTC) en que se construye
// y el commit del que sale (`2026.12.19.2354.f64a938`), la que se ve en Ajustes → Acerca de. Se calcula al compilar
// el APK, al publicar una actualización con EAS Update y al exportar la web, así que cada una muestra la suya. Si se
// construye con cambios sin commit, el commit lleva un `+` detrás (`…f64a938+`): esa copia no está en el repositorio.
//
// `version` no cuenta para el `runtimeVersion` (política `fingerprint`): cambiarla no corta las actualizaciones a
// los APK ya instalados.

/* global __dirname */
const { execSync } = require('node:child_process');

/** `AAAA.MM.DD.HHMM` en UTC, la misma hora en cualquier lugar donde se construya. */
function versionPorFecha(fecha = new Date()) {
  const iso = fecha.toISOString(); // 2026-12-19T23:54:00.000Z
  return `${iso.slice(0, 4)}.${iso.slice(5, 7)}.${iso.slice(8, 10)}.${iso.slice(11, 13)}${iso.slice(14, 16)}`;
}

function git(args) {
  try {
    return execSync(`git ${args}`, { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
}

/** Commit corto (7 caracteres), o null si no se sabe. */
function commitCorto() {
  // los servidores de EAS Build y de la web no siempre traen la carpeta .git, pero dicen el commit
  const env = process.env.EAS_BUILD_GIT_COMMIT_HASH || process.env.CF_PAGES_COMMIT_SHA || process.env.GITHUB_SHA;
  if (env) return env.slice(0, 7);
  const sha = git('rev-parse --short=7 HEAD');
  if (!sha) return null;
  return git('status --porcelain --untracked-files=no') ? `${sha}+` : sha;
}

function version() {
  const commit = commitCorto();
  return commit ? `${versionPorFecha()}.${commit}` : versionPorFecha();
}

module.exports = ({ config }) => {
  // APP_VERSION permite fijarla a mano (p. ej. para repetir una compilación)
  const v = process.env.APP_VERSION || version();
  // en la web, Metro guarda en su caché la configuración que mete en el código y una exportación nueva podía mostrar
  // la versión de la anterior; las variables EXPO_PUBLIC_ sí se leen en cada exportación
  process.env.EXPO_PUBLIC_APP_VERSION = v;
  return { ...config, version: v };
};

module.exports.versionPorFecha = versionPorFecha;
