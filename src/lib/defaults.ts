import type { Category } from './types';

type Def = Pick<Category, 'name' | 'icon' | 'color' | 'sort_order' | 'kind'>;

export const DEFAULT_CATEGORIES: Def[] = [
  { name: 'Restaurantes', icon: '🍽️', color: '#E4572E', sort_order: 0, kind: 'expense' },
  { name: 'Cafés', icon: '☕', color: '#8E6C4A', sort_order: 1, kind: 'expense' },
  { name: 'Bebidas', icon: '🍹', color: '#D1495B', sort_order: 2, kind: 'expense' },
  { name: 'Bares', icon: '🍺', color: '#C17817', sort_order: 3, kind: 'expense' },
  { name: 'Vida nocturna', icon: '💃', color: '#B5179E', sort_order: 4, kind: 'expense' },
  { name: 'Mercado', icon: '🛒', color: '#F3A712', sort_order: 5, kind: 'expense' },
  { name: 'Shopping', icon: '🛍️', color: '#2E86AB', sort_order: 6, kind: 'expense' },
  { name: 'Ropa', icon: '👕', color: '#4361EE', sort_order: 7, kind: 'expense' },
  { name: 'Souvenirs', icon: '🧲', color: '#F28482', sort_order: 8, kind: 'expense' },
  { name: 'Transporte', icon: '🚌', color: '#29335C', sort_order: 9, kind: 'expense' },
  { name: 'Taxis', icon: '🚕', color: '#E9C46A', sort_order: 10, kind: 'expense' },
  { name: 'Vehículo', icon: '🚗', color: '#264653', sort_order: 11, kind: 'expense' },
  { name: 'Gasolina', icon: '⛽', color: '#BC4749', sort_order: 12, kind: 'expense' },
  { name: 'Estacionamiento', icon: '🅿️', color: '#457B9D', sort_order: 13, kind: 'expense' },
  { name: 'Peajes', icon: '🛣️', color: '#6C757D', sort_order: 14, kind: 'expense' },
  { name: 'Vuelos', icon: '✈️', color: '#3F88C5', sort_order: 15, kind: 'expense' },
  { name: 'Alojamiento', icon: '🏨', color: '#669BBC', sort_order: 16, kind: 'expense' },
  { name: 'Turismo', icon: '🗺️', color: '#44AF69', sort_order: 17, kind: 'expense' },
  { name: 'Actividades', icon: '🎟️', color: '#A23B72', sort_order: 18, kind: 'expense' },
  { name: 'Entretenimiento', icon: '🎭', color: '#8E6C8A', sort_order: 19, kind: 'expense' },
  { name: 'Medicamentos', icon: '💊', color: '#2A9D8F', sort_order: 20, kind: 'expense' },
  { name: 'Salud', icon: '🏥', color: '#E63946', sort_order: 21, kind: 'expense' },
  { name: 'Servicios', icon: '💡', color: '#FFB703', sort_order: 22, kind: 'expense' },
  { name: 'Mantenimiento', icon: '🔧', color: '#7F5539', sort_order: 23, kind: 'expense' },
  { name: 'Lavandería', icon: '🧺', color: '#5DA9E9', sort_order: 24, kind: 'expense' },
  { name: 'Cargos e impuestos', icon: '🧾', color: '#6B4E71', sort_order: 25, kind: 'expense' },
  { name: 'Tasa de cambio', icon: '💱', color: '#B0A084', sort_order: 26, kind: 'expense' },
  { name: 'Misceláneas', icon: '🧩', color: '#9C89B8', sort_order: 27, kind: 'expense' },
  { name: 'Otros gastos', icon: '📦', color: '#7D7D7D', sort_order: 28, kind: 'expense' },
  { name: 'Salario', icon: '💼', color: '#2E7D32', sort_order: 100, kind: 'income' },
  { name: 'Regalo', icon: '🎁', color: '#3BB273', sort_order: 101, kind: 'income' },
  { name: 'Otros ingresos', icon: '💰', color: '#66BB6A', sort_order: 102, kind: 'income' },
];

/** Versión del juego de categorías por defecto (para actualizar cuentas existentes). */
export const CATEGORIES_VERSION = 3;

/** Nombres de la versión 1 que pasan a llamarse como en la versión 2. */
export const CATEGORY_RENAMES: Record<string, string> = {
  comida: 'Restaurantes',
  supermercado: 'Mercado',
  compras: 'Shopping',
  otros: 'Otros gastos',
};

export const CATEGORY_COLORS = [
  '#E4572E', '#F3A712', '#29335C', '#669BBC', '#A23B72', '#2E86AB', '#3BB273', '#7D7D7D', '#8E6C8A', '#D1495B',
];

export const EMOJI_SUGGESTIONS = [
  '✈️', '🏖️', '🏔️', '🏙️', '🚗', '🚆', '🛳️', '🏕️', '🎄', '🎉', '💍', '🎓', '🏠', '👨‍👩‍👧', '🍷', '⛷️', '🌴', '🗽', '🗼', '🏛️',
];
