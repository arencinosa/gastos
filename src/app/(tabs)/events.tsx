import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../components/Text';
import { Fab } from '../../components/Fab';
import { Card, Chip, ChipRow, colors, EmptyState, Muted, Screen, SectionTitle } from '../../components/ui';
import { EventThumb, THUMB } from '../../components/EventThumb';
import { formatRange, localDay } from '../../lib/dates';
import { store, useScreenStoreVersion } from '../../lib/db';
import { EVENT_KIND_LABEL, eventAmount, eventCurrency, eventKind, eventKindLabel, eventStatus, usedEventKinds, type EventStatus } from '../../lib/events';
import type { EventKind } from '../../lib/types';
import { flagFor } from '../../lib/places';
import { formatMoney, plural, round2 } from '../../lib/money';
import { t } from '../../lib/i18n';
import { fs } from '../../lib/theme';
import { EVENT_KIND_ICONS, InlineIcon } from '../../components/Icon';

const STATUS_LABEL: Record<EventStatus, string> = { active: 'En curso', upcoming: 'Próximos', past: 'Pasados' };

export default function EventsScreen() {
  useScreenStoreVersion();
  const today = localDay(new Date());
  const base = store.settings.baseCurrency;
  const totals = new Map<string, { total: number; count: number }>();
  for (const e of store.all('expenses')) {
    const ev = store.get('events', e.event_id);
    if (!ev || e.transfer_to || store.get('categories', e.category_id)?.kind === 'income') continue;
    const t = totals.get(ev.id) ?? { total: 0, count: 0 };
    t.total += eventAmount(e, ev) ?? 0;
    t.count++;
    totals.set(ev.id, t);
  }
  const [kindFilter, setKindFilter] = useState<EventKind | null>(null);
  const allEvents = store.all('events').sort((a, b) => b.start_date.localeCompare(a.start_date));
  const kinds = usedEventKinds(allEvents);
  // si el tipo elegido ya no lo usa ningún evento, se muestran todos
  const activeKind = kindFilter && kinds.includes(kindFilter) ? kindFilter : null;
  const events = activeKind ? allEvents.filter((e) => eventKind(e) === activeKind) : allEvents;
  const groups: EventStatus[] = ['active', 'upcoming', 'past'];

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        {kinds.length > 1 ? (
          <ChipRow>
            <Chip label={t('Todos')} selected={!activeKind} onPress={() => setKindFilter(null)} />
            {kinds.map((k) => (
              <Chip
                key={k}
                label={t(EVENT_KIND_LABEL[k])}
                icon={EVENT_KIND_ICONS[k]}
                selected={activeKind === k}
                onPress={() => setKindFilter(activeKind === k ? null : k)}
              />
            ))}
          </ChipRow>
        ) : null}
        {!allEvents.length ? (
          <EmptyState
            icon="luggage"
            title={t('Aún no hay eventos')}
            text={t('Crea un evento para cada viaje. Podrás asignarle gastos de antes (reservas) y de después (pagos pendientes).')}
          />
        ) : null}
        {groups.map((g) => {
          const list = events.filter((e) => eventStatus(e, today) === g);
          if (!list.length) return null;
          return (
            <View key={g}>
              <SectionTitle>{t(STATUS_LABEL[g])}</SectionTitle>
              {list.map((ev) => {
                const t = totals.get(ev.id);
                return (
                  <Pressable key={ev.id} onPress={() => router.push(`/event/${ev.id}`)} accessibilityRole="button">
                    <Card style={{ padding: 0, overflow: 'hidden', flexDirection: 'row', minHeight: THUMB }}>
                      <EventThumb ev={ev} />
                      <View style={{ flex: 1, padding: 12, gap: 4, justifyContent: 'center' }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                          <Text style={{ fontSize: fs.lg, fontWeight: '700', color: colors.text, flex: 1 }} numberOfLines={2}>
                            {ev.icon && ev.photo_id ? (
                              <>
                                <InlineIcon emoji={ev.icon} size={16} color={colors.text} />{' '}
                              </>
                            ) : null}
                            {ev.name}
                            {ev.group_id ? (
                              <>
                                {' '}
                                <InlineIcon name="users" size={15} />
                              </>
                            ) : null}
                          </Text>
                          <Text style={{ fontSize: fs.lg, fontWeight: '700', color: colors.text }}>
                            {formatMoney(round2(t?.total ?? 0), eventCurrency(ev, base))}
                          </Text>
                        </View>
                        {eventKind(ev) ? (
                          <Text style={{ color: colors.text, fontSize: fs.sm, fontWeight: '600' }}>
                            <InlineIcon name={EVENT_KIND_ICONS[eventKind(ev)!]} size={13} color={colors.text} /> {eventKindLabel(ev)}
                          </Text>
                        ) : null}
                        <Muted>
                          {formatRange(ev.start_date, ev.end_date)} · {plural(t?.count ?? 0, 'gasto', 'gastos')}
                        </Muted>
                        {(ev.places ?? []).length ? (
                          <Text style={{ color: colors.muted, fontSize: fs.sm }} numberOfLines={1}>
                            {[...new Set((ev.places ?? []).map((p) => `${flagFor(p.country_code, p.country)} ${p.name}`))].join(', ')}
                          </Text>
                        ) : null}
                      </View>
                    </Card>
                  </Pressable>
                );
              })}
            </View>
          );
        })}
      </Screen>
      <Fab a11y={t('Nuevo evento')} onPress={() => router.push('/event/new')} />
    </View>
  );
}
