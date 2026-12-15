import { useState } from 'react';
import { View } from 'react-native';
import { GoalCard, GoalForm } from '../components/Goals';
import { Button, Muted, Screen, SectionTitle } from '../components/ui';
import { localDay } from '../lib/dates';
import { store, useScreenStoreVersion } from '../lib/db';
import { t } from '../lib/i18n';
import { sortGoals } from '../lib/savings';

export default function GoalsScreen() {
  useScreenStoreVersion();
  const goals = sortGoals(store.all('savings_goals'), localDay(new Date()));
  const active = goals.filter((g) => !g.archived);
  const archived = goals.filter((g) => g.archived);
  const [editing, setEditing] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const item = (g: (typeof goals)[number]) =>
    editing === g.id ? (
      <GoalForm key={g.id} goal={g} onDone={() => setEditing(null)} />
    ) : (
      <GoalCard key={g.id} g={g} onEdit={() => setEditing(g.id)} />
    );

  return (
    <Screen>
      <Muted style={{ marginBottom: 12 }}>
        {t('Ponte una meta y apunta lo que vas apartando. Si le pones fecha límite, la app te dice cuánto ahorrar cada mes y si vas al ritmo. Los objetivos van cifrados como el resto de tus datos.')}
      </Muted>
      {editing === 'new' ? (
        <GoalForm onDone={() => setEditing(null)} />
      ) : (
        <Button title={t('Nuevo objetivo')} kind={active.length ? 'secondary' : 'primary'} onPress={() => setEditing('new')} />
      )}
      <View style={{ height: 12 }} />
      {active.map(item)}
      {archived.length ? (
        <>
          <SectionTitle>{t('Archivados')}</SectionTitle>
          {showArchived ? (
            archived.map(item)
          ) : (
            <Button small kind="secondary" title={t('Ver archivados ({n})', { n: archived.length })} onPress={() => setShowArchived(true)} />
          )}
        </>
      ) : null}
    </Screen>
  );
}
