/**
 * Nombre normalizado de un comercio para agrupar variantes:
 * "MERCADONA 1234", "Mercadona" y "mercadoná" quedan como "mercadona".
 */
export function normalizeMerchant(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[#*]\s*\d+/g, ' ')
    .replace(/\b(store|tienda|no\.?)\s*\d+\b/g, ' ')
    .replace(/\b\d{3,}\b/g, ' ')
    .replace(/[^a-z0-9&' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
