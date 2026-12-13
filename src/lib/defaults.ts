import type { Category } from './types';

export const DEFAULT_CATEGORIES: Pick<Category, 'name' | 'icon' | 'color' | 'sort_order'>[] = [
  { name: 'Comida', icon: '🍽️', color: '#E4572E', sort_order: 0 },
  { name: 'Supermercado', icon: '🛒', color: '#F3A712', sort_order: 1 },
  { name: 'Transporte', icon: '🚌', color: '#29335C', sort_order: 2 },
  { name: 'Alojamiento', icon: '🏨', color: '#669BBC', sort_order: 3 },
  { name: 'Entretenimiento', icon: '🎭', color: '#A23B72', sort_order: 4 },
  { name: 'Compras', icon: '🛍️', color: '#2E86AB', sort_order: 5 },
  { name: 'Salud', icon: '💊', color: '#3BB273', sort_order: 6 },
  { name: 'Otros', icon: '📦', color: '#7D7D7D', sort_order: 7 },
];

export const CATEGORY_COLORS = [
  '#E4572E', '#F3A712', '#29335C', '#669BBC', '#A23B72', '#2E86AB', '#3BB273', '#7D7D7D', '#8E6C8A', '#D1495B',
];
