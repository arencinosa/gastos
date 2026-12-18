/**
 * Código ISO de un país a partir de su nombre (en español, inglés, francés o el
 * idioma local), para gastos cuyo país se escribió a mano o llegó sin código.
 */
const NAMES: Record<string, string[]> = {
  AD: ['andorra'], AE: ['emiratos arabes unidos', 'united arab emirates', 'emirats arabes unis'], AR: ['argentina', 'argentine'], AT: ['austria', 'osterreich', 'autriche'],
  AU: ['australia', 'australie'], BE: ['belgica', 'belgium', 'belgique', 'belgie'], BG: ['bulgaria', 'bulgarie'], BO: ['bolivia', 'bolivie'],
  BR: ['brasil', 'brazil', 'bresil'], CA: ['canada'], CH: ['suiza', 'switzerland', 'schweiz', 'suisse', 'svizzera'],
  CL: ['chile', 'chili'], CN: ['china', 'chine'], CO: ['colombia', 'colombie'], CR: ['costa rica'], CU: ['cuba'], CY: ['chipre', 'cyprus', 'chypre'],
  CZ: ['chequia', 'republica checa', 'czechia', 'czech republic', 'cesko', 'tchequie'], DE: ['alemania', 'germany', 'deutschland', 'allemagne'],
  DK: ['dinamarca', 'denmark', 'danmark', 'danemark'], DO: ['republica dominicana', 'dominican republic', 'republique dominicaine'], EC: ['ecuador', 'equateur'],
  EE: ['estonia', 'estonie'], EG: ['egipto', 'egypt', 'egypte'], ES: ['espana', 'spain', 'espagne'], FI: ['finlandia', 'finland', 'suomi', 'finlande'],
  FR: ['francia', 'france'], GB: ['reino unido', 'united kingdom', 'uk', 'gran bretana', 'inglaterra', 'england', 'escocia', 'scotland', 'royaume uni'],
  GR: ['grecia', 'greece', 'ellada', 'grece'], GT: ['guatemala'], HK: ['hong kong'], HR: ['croacia', 'croatia', 'hrvatska', 'croatie'],
  HU: ['hungria', 'hungary', 'magyarorszag', 'hongrie'], ID: ['indonesia', 'indonesie'], IE: ['irlanda', 'ireland', 'irlande'], IL: ['israel'],
  IN: ['india', 'inde'], IS: ['islandia', 'iceland', 'island', 'islande'], IT: ['italia', 'italy', 'italie'], JM: ['jamaica', 'jamaique'], JP: ['japon', 'japan'],
  KR: ['corea del sur', 'south korea', 'korea', 'coree du sud'], LI: ['liechtenstein'], LT: ['lituania', 'lithuania', 'lituanie'],
  LU: ['luxemburgo', 'luxembourg'], LV: ['letonia', 'latvia', 'lettonie'], MA: ['marruecos', 'morocco', 'maroc'], MC: ['monaco'],
  ME: ['montenegro'], MT: ['malta'], MX: ['mexico', 'mexique'], MY: ['malasia', 'malaysia', 'malaisie'], NL: ['paises bajos', 'holanda', 'netherlands', 'nederland', 'pays bas'],
  NO: ['noruega', 'norway', 'norge', 'norvege'], NZ: ['nueva zelanda', 'new zealand', 'nouvelle zelande'], PA: ['panama'], PE: ['peru', 'perou'],
  PH: ['filipinas', 'philippines'], PL: ['polonia', 'poland', 'polska', 'pologne'], PR: ['puerto rico'], PT: ['portugal'],
  PY: ['paraguay'], RO: ['rumania', 'romania', 'roumanie'], RS: ['serbia', 'serbie'], SE: ['suecia', 'sweden', 'sverige', 'suede'], SG: ['singapur', 'singapore', 'singapour'],
  SI: ['eslovenia', 'slovenia', 'slovenie'], SK: ['eslovaquia', 'slovakia', 'slovaquie'], SM: ['san marino'], TH: ['tailandia', 'thailand', 'thailande'],
  TR: ['turquia', 'turkey', 'turkiye', 'turquie'], US: ['estados unidos', 'united states', 'usa', 'eeuu', 'ee uu', 'united states of america', 'etats unis'],
  UY: ['uruguay'], VA: ['ciudad del vaticano', 'vaticano', 'vatican city', 'vatican'], VE: ['venezuela'], VN: ['vietnam', 'viet nam'],
  ZA: ['sudafrica', 'south africa', 'afrique du sud'],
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
