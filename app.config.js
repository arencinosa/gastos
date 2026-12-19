// Configuración de Expo: toma app.json y le pone a la app una versión basada en la fecha y hora en que se construye
// (`2026.12.19.1845`), la que se ve en Ajustes → Acerca de. Se calcula al compilar el APK, al publicar una
// actualización con EAS Update y al exportar la web, así que cada una muestra la suya.
//
// `version` no cuenta para el `runtimeVersion` (política `fingerprint`): cambiarla no corta las actualizaciones a
// los APK ya instalados.

/** Zona horaria de la fecha de la versión (los servidores de EAS y de la web van en UTC). */
const ZONA = process.env.APP_VERSION_TZ || 'America/Toronto';

/** `AAAA.MM.DD.HHMM` en la zona dada. */
function versionPorFecha(fecha = new Date(), zona = ZONA) {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: zona,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(fecha)
      .map((p) => [p.type, p.value]),
  );
  return `${partes.year}.${partes.month}.${partes.day}.${partes.hour}${partes.minute}`;
}

module.exports = ({ config }) => ({
  ...config,
  // APP_VERSION permite fijarla a mano (p. ej. para repetir una compilación)
  version: process.env.APP_VERSION || versionPorFecha(),
});

module.exports.versionPorFecha = versionPorFecha;
