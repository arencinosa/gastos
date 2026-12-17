import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text, TextInput } from '../components/Text';
import { Progress, toneColor } from '../components/Budget';
import { Button, Card, colors, Muted, Row, Screen, styles } from '../components/ui';
import { budgetId, type CategoryBudgetStatus } from '../lib/budget';
import { monthCategoryBudgets, yearCategoryBudgets } from '../lib/budgetWatch';
import { setSyncedPrefs } from '../lib/prefs';
import { newId, store, useScreenStoreVersion } from '../lib/db';
import { amountInput, formatMoney, parseAmount } from '../lib/money';
import { requestNotifyPermission } from '../lib/notify';
import { CATEGORY_COLORS } from '../lib/defaults';
import type { Category, CategoryNames } from '../lib/types';
import { autoCategoryName, lang, LANGUAGES, t, type Lang } from '../lib/i18n';
import { fs } from '../lib/theme';
import { IconButton, IconChoices } from '../components/IconPicker';

export default function CategoriesScreen() {
  useScreenStoreVersion();
  const cats = store.all('categories').sort((a, b) => a.sort_order - b.sort_order);
  const [newName, setNewName] = useState('');
  const [newIcon, setNewIcon] = useState('');
  const [newPicking, setNewPicking] = useState(false);
  // traducciones de la nueva categoría a los otros idiomas
  const [newOther, setNewOther] = useState<Partial<Record<Lang, string>>>({});
  const [newTranslating, setNewTranslating] = useState(false);
  const monthly = new Map(monthCategoryBudgets().map((b) => [budgetId(b), b]));
  const yearly = new Map(yearCategoryBudgets().map((b) => [budgetId(b), b]));
  const total = store.settings.totalBudget ?? {};
  const base = store.settings.baseCurrency;
  const setTotal = (patch: { month?: number | null; year?: number | null }) => setSyncedPrefs(store, { totalBudget: { ...total, ...patch } });

  const move = (c: Category, dir: -1 | 1) => {
    const i = cats.findIndex((x) => x.id === c.id);
    const other = cats[i + dir];
    if (!other) return;
    store.update('categories', c.id, { sort_order: other.sort_order });
    store.update('categories', other.id, { sort_order: c.sort_order === other.sort_order ? c.sort_order + dir : c.sort_order });
  };

  const add = () => {
    if (!newName.trim()) return;
    // en español el nombre es `name`; en otro idioma, lo escrito es la traducción a ese idioma
    const here = lang();
    const typed: Partial<Record<Lang, string>> = { ...newOther, [here]: newName.trim() };
    store.insert('categories', {
      id: newId(),
      name: typed.es?.trim() || newName.trim(),
      names: namesOf(typed),
      icon: newIcon.trim() || null,
      color: CATEGORY_COLORS[cats.length % CATEGORY_COLORS.length],
      sort_order: (cats[cats.length - 1]?.sort_order ?? -1) + 1,
      archived: false,
    });
    setNewName('');
    setNewIcon('');
    setNewPicking(false);
    setNewOther({});
    setNewTranslating(false);
  };

  return (
    <Screen>
      <Muted style={{ marginBottom: 12 }}>{t('Las categorías archivadas no aparecen al registrar gastos, pero se mantienen en los gastos antiguos y en los balances. Las de tipo «Ingreso» (salario, regalos…) no cuentan como gasto.')}</Muted>
      <Muted style={{ marginBottom: 12 }}>
        {t('Presupuestos: cuentan tus gastos del mes o del año (tu parte de los compartidos), en total o por categoría, y avisan en los mismos umbrales que los límites de los eventos.')}
      </Muted>
      <Card>
        <Text style={{ fontWeight: '700', color: colors.text }}>{t('Todos los gastos')}</Text>
        <BudgetField
          label={t('Presupuesto mensual ({c})', { c: base })}
          value={total.month ?? null}
          onCommit={(n) => setTotal({ month: n })}
          status={monthly.get('total')}
          statusLabel={t('Este mes')}
        />
        <BudgetField
          label={t('Presupuesto anual ({c})', { c: base })}
          value={total.year ?? null}
          onCommit={(n) => setTotal({ year: n })}
          status={yearly.get('total')}
          statusLabel={t('Este año')}
        />
      </Card>
      {cats.map((c, i) => (
        <CategoryRow key={c.id} c={c} monthly={monthly.get(c.id)} yearly={yearly.get(c.id)} first={i === 0} last={i === cats.length - 1} onMove={(d) => move(c, d)} />
      ))}
      <Card>
        <Row>
          <IconButton
            emoji={newIcon || null}
            color={CATEGORY_COLORS[cats.length % CATEGORY_COLORS.length]}
            open={newPicking}
            onPress={() => setNewPicking((o) => !o)}
          />
          <TextInput
            value={newName}
            onChangeText={setNewName}
            placeholder={t('Nueva categoría')}
            placeholderTextColor={colors.muted}
            onSubmitEditing={add}
            style={[styles.input, { flex: 1 }]}
          />
        </Row>
        {newPicking ? (
          <IconChoices
            value={newIcon || null}
            color={CATEGORY_COLORS[cats.length % CATEGORY_COLORS.length]}
            onPick={(e) => {
              setNewIcon(e ?? '');
              setNewPicking(false);
            }}
          />
        ) : null}
        <TranslateToggle open={newTranslating} onPress={() => setNewTranslating((o) => !o)} />
        {newTranslating ? (
          <View>
            {otherLangs().map((l) => (
              <LangField
                key={l}
                l={l}
                value={newOther[l] ?? ''}
                placeholder={newName.trim() ? autoCategoryName(newName.trim(), l) : ''}
                onChange={(v) => setNewOther((o) => ({ ...o, [l]: v }))}
              />
            ))}
          </View>
        ) : null}
        <View style={{ height: 8 }} />
        <Button title={t('Añadir')} onPress={add} disabled={!newName.trim()} />
      </Card>
    </Screen>
  );
}

function CategoryRow({
  c,
  monthly,
  yearly,
  first,
  last,
  onMove,
}: {
  c: Category;
  monthly?: CategoryBudgetStatus;
  yearly?: CategoryBudgetStatus;
  first: boolean;
  last: boolean;
  onMove: (d: -1 | 1) => void;
}) {
  const here = lang();
  const [name, setName] = useState(nameIn(c, here));
  const [picking, setPicking] = useState(false);
  const [translating, setTranslating] = useState(false);
  const base = store.settings.baseCurrency;
  const commit = () => {
    if (!name.trim()) return setName(nameIn(c, here));
    setNameIn(c, here, name);
  };
  return (
    <Card style={{ opacity: c.archived ? 0.55 : 1 }}>
      <Row>
        <IconButton emoji={c.icon} color={c.color} open={picking} onPress={() => setPicking((o) => !o)} />
        <TextInput value={name} onChangeText={setName} onBlur={commit} onSubmitEditing={commit} style={[styles.input, { flex: 1 }]} />
      </Row>
      <TranslateToggle open={translating} onPress={() => setTranslating((o) => !o)} />
      {translating ? (
        <View>
          {otherLangs().map((l) => (
            <CategoryLangField key={l} c={c} l={l} />
          ))}
        </View>
      ) : null}
      {picking ? (
        <IconChoices
          value={c.icon}
          color={c.color}
          onPick={(e) => {
            if (e !== c.icon) store.update('categories', c.id, { icon: e });
            setPicking(false);
          }}
        />
      ) : null}
      {c.kind !== 'income' && !c.archived ? (
        <View>
          <BudgetField
            label={t('Presupuesto mensual ({c})', { c: base })}
            value={c.budget ?? null}
            onCommit={(n) => store.update('categories', c.id, { budget: n })}
            status={monthly}
            statusLabel={t('Este mes')}
          />
          <BudgetField
            label={t('Presupuesto anual ({c})', { c: base })}
            value={c.budget_year ?? null}
            onCommit={(n) => store.update('categories', c.id, { budget_year: n })}
            status={yearly}
            statusLabel={t('Este año')}
          />
        </View>
      ) : null}
      <Row style={{ marginTop: 8, flexWrap: 'wrap' }}>
        {CATEGORY_COLORS.map((col) => (
          <Pressable
            key={col}
            onPress={() => store.update('categories', c.id, { color: col })}
            style={{
              width: 22,
              height: 22,
              borderRadius: 11,
              backgroundColor: col,
              borderWidth: c.color === col ? 3 : 0,
              borderColor: colors.text,
            }}
          />
        ))}
      </Row>
      <Row style={{ marginTop: 8 }}>
        <Button small kind="secondary" icon="arrowUp" title="" accessibilityLabel={t('Subir')} onPress={() => onMove(-1)} disabled={first} />
        <Button small kind="secondary" icon="arrowDown" title="" accessibilityLabel={t('Bajar')} onPress={() => onMove(1)} disabled={last} />
        <Button
          small
          kind="secondary"
          title={c.kind === 'income' ? t('Ingreso') : t('Gasto')}
          onPress={() => store.update('categories', c.id, { kind: c.kind === 'income' ? 'expense' : 'income' })}
        />
        <Button
          small
          kind="secondary"
          title={c.archived ? t('Restaurar') : t('Archivar')}
          onPress={() => store.update('categories', c.id, { archived: !c.archived })}
        />
        <Text style={{ flex: 1 }} />
      </Row>
    </Card>
  );
}

/** Campo de un presupuesto (vacío = sin presupuesto) con su progreso debajo. */
function BudgetField({
  label,
  value,
  onCommit,
  status,
  statusLabel,
}: {
  label: string;
  value: number | null;
  onCommit: (n: number | null) => void;
  status?: CategoryBudgetStatus;
  statusLabel: string;
}) {
  const [text, setText] = useState(value ? amountInput(value) : '');
  const base = store.settings.baseCurrency;
  const commit = () => {
    const n = text.trim() ? parseAmount(text) : null;
    const next = n != null && n > 0 ? n : null;
    if (text.trim() && next == null) return setText(value ? amountInput(value) : '');
    if (next !== value) {
      onCommit(next);
      if (next && !value) void requestNotifyPermission();
    }
    if (!next) setText('');
  };
  return (
    <View style={{ marginTop: 8 }}>
      <Row>
        <Text style={{ color: colors.muted, fontSize: fs.sm, flex: 1 }}>{label}</Text>
        <TextInput
          value={text}
          onChangeText={setText}
          onBlur={commit}
          onSubmitEditing={commit}
          keyboardType="decimal-pad"
          placeholder="—"
          placeholderTextColor={colors.muted}
          accessibilityLabel={label}
          style={[styles.input, { width: 140, textAlign: 'right' }]}
        />
      </Row>
      {status ? (
        <View style={{ marginTop: 6 }}>
          <Row style={{ justifyContent: 'space-between', marginBottom: 3 }}>
            <Text style={{ color: colors.muted, fontSize: fs.sm }}>{statusLabel}</Text>
            <Text style={{ color: toneColor(status.spent, status.limit), fontSize: fs.sm, fontWeight: '600' }}>
              {formatMoney(status.spent, base)} / {formatMoney(status.limit, base)}
            </Text>
          </Row>
          <Progress spent={status.spent} limit={status.limit} height={6} />
        </View>
      ) : null}
    </View>
  );
}

const LANG_LABEL = Object.fromEntries(LANGUAGES.map((x) => [x.key, x.label])) as Record<Lang, string>;

/** Los idiomas de la app que no son el actual. */
function otherLangs(): Lang[] {
  return (['es', 'en', 'fr'] as Lang[]).filter((l) => l !== lang());
}

/** Solo las traducciones escritas (sin el español, que va en `name`); null si no hay ninguna. */
function namesOf(typed: Partial<Record<Lang, string>>): CategoryNames | null {
  const out: CategoryNames = {};
  for (const l of ['en', 'fr'] as const) if (typed[l]?.trim()) out[l] = typed[l]!.trim();
  return Object.keys(out).length ? out : null;
}

/** El nombre escrito para `l` (en español, el nombre; en otro idioma, su traducción o la automática). */
function nameIn(c: Category, l: Lang): string {
  return l === 'es' ? c.name : c.names?.[l]?.trim() || autoCategoryName(c.name, l);
}

/** Guarda el nombre en `l`. Una traducción igual a la automática no se guarda: así sigue al nombre. */
function setNameIn(c: Category, l: Lang, value: string) {
  const v = value.trim();
  if (l === 'es') {
    if (v && v !== c.name) store.update('categories', c.id, { name: v });
    return;
  }
  const current = c.names?.[l]?.trim() ?? '';
  const next = v === autoCategoryName(c.name, l) ? '' : v;
  if (next === current) return;
  store.update('categories', c.id, { names: namesOf({ ...c.names, [l]: next }) });
}

function TranslateToggle({ open, onPress }: { open: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" style={{ alignSelf: 'flex-start', marginTop: 8 }}>
      <Text style={{ color: colors.primary, fontSize: fs.sm }}>
        {open ? t('Ocultar traducciones') : t('Traducciones')}
      </Text>
    </Pressable>
  );
}

/** Campo del nombre en un idioma; vacío, muestra en gris el nombre que se usará. */
function LangField({ l, value, placeholder, onChange, onCommit }: { l: Lang; value: string; placeholder: string; onChange: (v: string) => void; onCommit?: () => void }) {
  return (
    <Row style={{ marginTop: 6 }}>
      <Text style={{ color: colors.muted, fontSize: fs.sm, width: 72 }}>{LANG_LABEL[l]}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        onBlur={onCommit}
        onSubmitEditing={onCommit}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        accessibilityLabel={t('Nombre en {lang}', { lang: LANG_LABEL[l] })}
        style={[styles.input, { flex: 1 }]}
      />
    </Row>
  );
}

function CategoryLangField({ c, l }: { c: Category; l: Lang }) {
  // en español siempre hay nombre; en los demás, vacío = traducción automática (o el nombre tal cual)
  const written = l === 'es' ? c.name : (c.names?.[l]?.trim() ?? '');
  const [value, setValue] = useState(written);
  return (
    <LangField
      l={l}
      value={value}
      placeholder={l === 'es' ? '' : autoCategoryName(c.name, l)}
      onChange={setValue}
      onCommit={() => {
        if (l === 'es' && !value.trim()) return setValue(c.name);
        setNameIn(c, l, value);
      }}
    />
  );
}
