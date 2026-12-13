/**
 * Código ISO de un país a partir de su nombre (en español, inglés o el
 * idioma local), para gastos cuyo país se escribió a mano o llegó sin código.
 */
const NAMES: Record<string, string[]> = {
  AD: ['andorra'], AE: ['emiratos arabes unidos', 'united arab emirates'], AR: ['argentina'], AT: ['austria', 'osterreich'],
  AU: ['australia'], BE: ['belgica', 'belgium', 'belgique', 'belgie'], BG: ['bulgaria'], BO: ['bolivia'],
  BR: ['brasil', 'brazil'], CA: ['canada'], CH: ['suiza', 'switzerland', 'schweiz', 'suisse', 'svizzera'],
  CL: ['chile'], CN: ['china'], CO: ['colombia'], CR: ['costa rica'], CU: ['cuba'], CY: ['chipre', 'cyprus'],
  CZ: ['chequia', 'republica checa', 'czechia', 'czech republic', 'cesko'], DE: ['alemania', 'germany', 'deutschland'],
  DK: ['dinamarca', 'denmark', 'danmark'], DO: ['republica dominicana', 'dominican republic'], EC: ['ecuador'],
  EE: ['estonia'], EG: ['egipto', 'egypt'], ES: ['espana', 'spain'], FI: ['finlandia', 'finland', 'suomi'],
  FR: ['francia', 'france'], GB: ['reino unido', 'united kingdom', 'uk', 'gran bretana', 'inglaterra', 'england', 'escocia', 'scotland'],
  GR: ['grecia', 'greece', 'ellada'], GT: ['guatemala'], HK: ['hong kong'], HR: ['croacia', 'croatia', 'hrvatska'],
  HU: ['hungria', 'hungary', 'magyarorszag'], ID: ['indonesia'], IE: ['irlanda', 'ireland'], IL: ['israel'],
  IN: ['india'], IS: ['islandia', 'iceland', 'island'], IT: ['italia', 'italy'], JM: ['jamaica'], JP: ['japon', 'japan'],
  KR: ['corea del sur', 'south korea', 'korea'], LI: ['liechtenstein'], LT: ['lituania', 'lithuania'],
  LU: ['luxemburgo', 'luxembourg'], LV: ['letonia', 'latvia'], MA: ['marruecos', 'morocco', 'maroc'], MC: ['monaco'],
  ME: ['montenegro'], MT: ['malta'], MX: ['mexico'], MY: ['malasia', 'malaysia'], NL: ['paises bajos', 'holanda', 'netherlands', 'nederland'],
  NO: ['noruega', 'norway', 'norge'], NZ: ['nueva zelanda', 'new zealand'], PA: ['panama'], PE: ['peru'],
  PH: ['filipinas', 'philippines'], PL: ['polonia', 'poland', 'polska'], PR: ['puerto rico'], PT: ['portugal'],
  PY: ['paraguay'], RO: ['rumania', 'romania'], RS: ['serbia'], SE: ['suecia', 'sweden', 'sverige'], SG: ['singapur', 'singapore'],
  SI: ['eslovenia', 'slovenia'], SK: ['eslovaquia', 'slovakia'], SM: ['san marino'], TH: ['tailandia', 'thailand'],
  TR: ['turquia', 'turkey', 'turkiye'], US: ['estados unidos', 'united states', 'usa', 'eeuu', 'ee uu', 'united states of america'],
  UY: ['uruguay'], VA: ['ciudad del vaticano', 'vaticano', 'vatican city'], VE: ['venezuela'], VN: ['vietnam'],
  ZA: ['sudafrica', 'south africa'],
};

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const BY_NAME = new Map<string, string>();
for (const [code, names] of Object.entries(NAMES)) for (const n of names) BY_NAME.set(norm(n), code);

export function countryCodeFor(name: string | null | undefined): string | null {
  if (!name) return null;
  return BY_NAME.get(norm(name)) ?? null;
}

/** El código guardado o, si falta, el deducido del nombre. */
export function resolveCountryCode(code: string | null | undefined, name: string | null | undefined): string | null {
  return code ? code.toUpperCase() : countryCodeFor(name);
}
