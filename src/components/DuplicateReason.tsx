import { t } from '../lib/i18n';
import type { DuplicateReason } from '../lib/duplicates';

/** Motivo de un aviso de posible duplicado, traducido. */
export function duplicateReasonText(r: DuplicateReason): string {
  if (r === 'route') return t('mismo trayecto el mismo día');
  if (r === 'time') return t('mismo comercio a la misma hora');
  return t('mismo importe y fecha cercana');
}
