export interface CurrencyInfo {
  code: string;
  name: string;
  flag: string;
  /** El Banco Central Europeo publica su tipo de cambio (conversión automática). */
  auto: boolean;
}

/** Monedas con la bandera de un país representativo. */
export const CURRENCIES: CurrencyInfo[] = [
  { code: 'CAD', name: 'Dólar canadiense', flag: '🇨🇦', auto: true },
  { code: 'USD', name: 'Dólar estadounidense', flag: '🇺🇸', auto: true },
  { code: 'EUR', name: 'Euro', flag: '🇪🇺', auto: true },
  { code: 'GBP', name: 'Libra esterlina', flag: '🇬🇧', auto: true },
  { code: 'CHF', name: 'Franco suizo', flag: '🇨🇭', auto: true },
  { code: 'MXN', name: 'Peso mexicano', flag: '🇲🇽', auto: true },
  { code: 'CUP', name: 'Peso cubano', flag: '🇨🇺', auto: false },
  { code: 'DOP', name: 'Peso dominicano', flag: '🇩🇴', auto: false },
  { code: 'ARS', name: 'Peso argentino', flag: '🇦🇷', auto: false },
  { code: 'CLP', name: 'Peso chileno', flag: '🇨🇱', auto: false },
  { code: 'COP', name: 'Peso colombiano', flag: '🇨🇴', auto: false },
  { code: 'PEN', name: 'Sol peruano', flag: '🇵🇪', auto: false },
  { code: 'CRC', name: 'Colón costarricense', flag: '🇨🇷', auto: false },
  { code: 'BRL', name: 'Real brasileño', flag: '🇧🇷', auto: true },
  { code: 'JPY', name: 'Yen japonés', flag: '🇯🇵', auto: true },
  { code: 'CNY', name: 'Yuan chino', flag: '🇨🇳', auto: true },
  { code: 'KRW', name: 'Won surcoreano', flag: '🇰🇷', auto: true },
  { code: 'INR', name: 'Rupia india', flag: '🇮🇳', auto: true },
  { code: 'THB', name: 'Baht tailandés', flag: '🇹🇭', auto: true },
  { code: 'SGD', name: 'Dólar de Singapur', flag: '🇸🇬', auto: true },
  { code: 'HKD', name: 'Dólar de Hong Kong', flag: '🇭🇰', auto: true },
  { code: 'AUD', name: 'Dólar australiano', flag: '🇦🇺', auto: true },
  { code: 'NZD', name: 'Dólar neozelandés', flag: '🇳🇿', auto: true },
  { code: 'SEK', name: 'Corona sueca', flag: '🇸🇪', auto: true },
  { code: 'NOK', name: 'Corona noruega', flag: '🇳🇴', auto: true },
  { code: 'DKK', name: 'Corona danesa', flag: '🇩🇰', auto: true },
  { code: 'ISK', name: 'Corona islandesa', flag: '🇮🇸', auto: true },
  { code: 'PLN', name: 'Esloti polaco', flag: '🇵🇱', auto: true },
  { code: 'CZK', name: 'Corona checa', flag: '🇨🇿', auto: true },
  { code: 'HUF', name: 'Forinto húngaro', flag: '🇭🇺', auto: true },
  { code: 'RON', name: 'Leu rumano', flag: '🇷🇴', auto: true },
  { code: 'TRY', name: 'Lira turca', flag: '🇹🇷', auto: true },
  { code: 'ZAR', name: 'Rand sudafricano', flag: '🇿🇦', auto: true },
  { code: 'MAD', name: 'Dírham marroquí', flag: '🇲🇦', auto: false },
  { code: 'EGP', name: 'Libra egipcia', flag: '🇪🇬', auto: false },
  { code: 'AED', name: 'Dírham de EAU', flag: '🇦🇪', auto: false },
  { code: 'ILS', name: 'Séquel israelí', flag: '🇮🇱', auto: true },
  { code: 'PHP', name: 'Peso filipino', flag: '🇵🇭', auto: true },
  { code: 'IDR', name: 'Rupia indonesia', flag: '🇮🇩', auto: true },
  { code: 'MYR', name: 'Ringgit malayo', flag: '🇲🇾', auto: true },
  { code: 'VND', name: 'Dong vietnamita', flag: '🇻🇳', auto: false },
];

const BY_CODE = new Map(CURRENCIES.map((c) => [c.code, c]));

export function currencyInfo(code: string): CurrencyInfo {
  return BY_CODE.get(code) ?? { code, name: code, flag: '🏳️', auto: false };
}

/** Hay conversión automática (el BCE publica su tipo de cambio); si no, se escribe a mano. */
export function hasAutoRate(code: string): boolean {
  return currencyInfo(code).auto;
}

export function currencyLabel(code: string): string {
  return `${currencyInfo(code).flag} ${code}`;
}

/** Moneda habitual de un país (para proponerla al crear un evento). */
const COUNTRY_CURRENCY: Record<string, string> = {
  CA: 'CAD', US: 'USD', MX: 'MXN', CU: 'CUP', DO: 'DOP', AR: 'ARS', CL: 'CLP', CO: 'COP', PE: 'PEN', CR: 'CRC',
  BR: 'BRL', GB: 'GBP', CH: 'CHF', LI: 'CHF', JP: 'JPY', CN: 'CNY', KR: 'KRW', IN: 'INR', TH: 'THB', SG: 'SGD',
  HK: 'HKD', AU: 'AUD', NZ: 'NZD', SE: 'SEK', NO: 'NOK', DK: 'DKK', IS: 'ISK', PL: 'PLN', CZ: 'CZK', HU: 'HUF',
  RO: 'RON', TR: 'TRY', ZA: 'ZAR', MA: 'MAD', EG: 'EGP', AE: 'AED', IL: 'ILS', PH: 'PHP', ID: 'IDR', MY: 'MYR',
  VN: 'VND',
  // zona euro
  ES: 'EUR', FR: 'EUR', IT: 'EUR', DE: 'EUR', PT: 'EUR', NL: 'EUR', BE: 'EUR', AT: 'EUR', IE: 'EUR', FI: 'EUR',
  GR: 'EUR', LU: 'EUR', SK: 'EUR', SI: 'EUR', EE: 'EUR', LV: 'EUR', LT: 'EUR', MT: 'EUR', CY: 'EUR', HR: 'EUR',
  BG: 'EUR', MC: 'EUR', SM: 'EUR', VA: 'EUR', AD: 'EUR', ME: 'EUR',
};

export function currencyForCountry(code: string | null | undefined): string | null {
  return code ? (COUNTRY_CURRENCY[code.toUpperCase()] ?? null) : null;
}

/**
 * Moneda que propone el formulario de un gasto: la elegida a mano o leída del
 * recibo; si no, la del país del lugar (el elegido, el del evento o el del GPS);
 * si no, la del evento, la última usada o la principal.
 */
export function proposedCurrency(o: {
  chosen: string | null;
  placeCountry: string | null;
  eventCurrency: string | null;
  last: string | null | undefined;
  base: string;
}): string {
  return o.chosen ?? currencyForCountry(o.placeCountry) ?? o.eventCurrency ?? o.last ?? o.base;
}
